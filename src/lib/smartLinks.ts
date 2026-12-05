import type { Event, Group, User } from '../types';
import type {
  ChatPoll,
  ChatSmartRef,
  ChatSmartRefKind,
  ConditionsSectionId,
} from '../types/chat';
import type { ConditionsDeepLinkTarget } from '../store/uiStore';
import { getEventDateRange } from './eventCalendarExport';
import { isLiveCatalogEvent } from './eventDisplay';
import { parseDurationHours } from './miniOutings';
import { cachedForecast, dayOf, weatherKind, WEATHER_LABEL, worstHourBetween, type Forecast } from './conditions/weather';
import { eventSetting } from './conditions/setting';
import {
  estimateTravel,
  leaveBy,
  TRAFFIC_LABEL,
  trafficLevel,
  type TravelEstimate,
} from './conditions/traffic';
import { computeEventReadiness, trafficWindowPoints } from './conditions/readiness';
import { compareTransportModes, pickNonCarAlternative } from './conditions/transport';
import { getEventCarpoolOffers, summarizeCarpool } from './conditions/carpool';
import { estimateOutingCost, formatEuroRange } from './conditions/outingCost';
import { buildEventChecklist, loadEventChecklistState } from './conditions/checklist';
import { inferEventVibeEnergy, matchUserVibeProfile } from './conditions/vibeFit';
import { eventAttendance } from './conditions/attendance';
import { suggestSlots } from './conditions/reschedule';
import { buildEventComparison, MAX_COMPARE_EVENTS } from './conditions/compare';
import { buildDayComboPlan, formatCompactMinutes } from './conditions/comboPlanner';
import { detectPlanBTrigger, findBackupEvents, selectPlanBCompareEvents } from './conditions/backupPlan';
import type { AppRoute } from '../ai/routes';

export interface SmartLinkAspectMeta {
  kind: ChatSmartRefKind;
  category: 'conditions' | 'multi';
  el: string;
  en: string;
  shortEl: string;
  shortEn: string;
  descEl: string;
  descEn: string;
  sectionId?: ConditionsSectionId;
  pane?: 0 | 1;
  multiTab?: 'compare' | 'combo';
  slashAliases: string[];
}

export const SMART_LINK_ASPECTS: SmartLinkAspectMeta[] = [
  {
    kind: 'conditions_card',
    category: 'conditions',
    el: 'Πριν πας (Ετοιμότητα)',
    en: 'Before you go (Readiness)',
    shortEl: 'Πριν πας',
    shortEn: 'Readiness',
    descEl: 'Συνολικός δείκτης, καιρός, πρόσβαση & παρέα',
    descEn: 'Overall score, weather, commute & group',
    sectionId: 'readiness',
    pane: 0,
    slashAliases: ['πριν πας', 'ετοιμοτητα', 'widget', 'card', 'readiness', 'before you go'],
  },
  {
    kind: 'conditions_weather',
    category: 'conditions',
    el: 'Καιρός & Θερμοκρασία',
    en: 'Weather & Temperature',
    shortEl: 'Καιρός',
    shortEn: 'Weather',
    descEl: 'Θερμοκρασία, αίσθηση, βροχή, άνεμος & ωριαία πορεία',
    descEn: 'Temperature, feels like, rain, wind & hourly forecast',
    sectionId: 'weather',
    pane: 1,
    slashAliases: ['καιρος', 'θερμοκρασια', 'βροχη', 'ωριαιος', 'weather', 'temp', 'rain'],
  },
  {
    kind: 'conditions_traffic',
    category: 'conditions',
    el: 'Κίνηση στους δρόμους',
    en: 'Road Traffic',
    shortEl: 'Κίνηση',
    shortEn: 'Traffic',
    descEl: 'Κίνηση 1 ώρα πριν, στην αναχώρηση & στην έναρξη',
    descEn: 'Traffic 1h before, at departure & at start',
    sectionId: 'traffic',
    pane: 1,
    slashAliases: ['κινηση', 'δρόμοι', 'αιχμη', 'traffic', 'roads', 'rush'],
  },
  {
    kind: 'conditions_route',
    category: 'conditions',
    el: 'Διαδρομή & Χάρτης',
    en: 'Route & Map',
    shortEl: 'Διαδρομή',
    shortEn: 'Route',
    descEl: 'Ιδιωτικός χρόνος διαδρομής + 1-tap άνοιγμα σε χάρτη',
    descEn: 'Private commute estimate + 1-tap map directions',
    sectionId: 'commute',
    pane: 1,
    slashAliases: ['διαδρομη', 'χαρτης', 'ωρα αναχωρησης', 'route', 'map', 'directions', 'leave'],
  },
  {
    kind: 'conditions_transport',
    category: 'conditions',
    el: 'Μέσο, Πάρκινγκ & Carpool',
    en: 'Transport, Parking & Carpool',
    shortEl: 'Μετακίνηση',
    shortEn: 'Transport',
    descEl: 'Αυτοκίνητο vs ΜΜΜ vs Περπάτημα, πάρκινγκ & carpool',
    descEn: 'Drive vs transit vs walk, parking & carpool seats',
    sectionId: 'transport',
    pane: 1,
    slashAliases: ['μεσο', 'παρκινγκ', 'carpool', 'μμμ', 'μετρο', 'transport', 'parking', 'transit'],
  },
  {
    kind: 'conditions_cost',
    category: 'conditions',
    el: 'Πραγματικό Συνολικό Κόστος',
    en: 'Real Total Outing Cost',
    shortEl: 'Κόστος',
    shortEn: 'Cost',
    descEl: 'Εισιτήριο + καφές/φαγητό + μετακίνηση ρεαλιστικά',
    descEn: 'Ticket + drinks/food + realistic commute spend',
    sectionId: 'cost',
    pane: 1,
    slashAliases: ['κοστος', 'τιμη', 'εισιτηριο', 'εξοδα', 'budget', 'cost', 'price'],
  },
  {
    kind: 'conditions_checklist',
    category: 'conditions',
    el: 'Λίστα Προετοιμασίας',
    en: 'Prep Checklist',
    shortEl: 'Εξοπλισμός',
    shortEn: 'Checklist',
    descEl: 'Τι εξοπλισμό χρειάζεται & ποιος φέρνει τι',
    descEn: 'Essential gear & who brings shared items',
    sectionId: 'checklist',
    pane: 1,
    slashAliases: ['εξοπλισμος', 'λιστα', 'προετοιμασια', 'checklist', 'gear', 'pack'],
  },
  {
    kind: 'conditions_vibe',
    category: 'conditions',
    el: 'Κοινωνική Ενέργεια & Ύφος',
    en: 'Social Energy & Vibe',
    shortEl: 'Vibe & Ύφος',
    shortEn: 'Vibe Fit',
    descEl: 'Μέγεθος παρέας, φιλικότητα σόλο & σωματική κούραση',
    descEn: 'Crowd energy, solo-friendliness & physical effort',
    sectionId: 'vibe',
    pane: 1,
    slashAliases: ['vibe', 'ενεργεια', 'υφος', 'σολο', 'energy', 'solo', 'crowd'],
  },
  {
    kind: 'conditions_attendance',
    category: 'conditions',
    el: 'Ζωντανή Συμμετοχή & Θέσεις',
    en: 'Live Attendance & Seats',
    shortEl: 'Συμμετοχή',
    shortEn: 'Attendance',
    descEl: 'Πόσοι πάνε, ελεύθερες θέσεις & παρέες σε σχηματισμό',
    descEn: 'Going count, seats left & forming groups',
    sectionId: 'attendance',
    pane: 1,
    slashAliases: ['συμμετοχη', 'θεσεις', 'παρεες', 'attendance', 'seats', 'going'],
  },
  {
    kind: 'conditions_dates',
    category: 'conditions',
    el: 'Εναλλακτικές Ημερομηνίες / Poll',
    en: 'Alternative Dates / Poll',
    shortEl: 'Ημερομηνίες',
    shortEn: 'Alt Dates',
    descEl: 'Top 3 μέρες με βάση καιρό & κίνηση + αποστολή ως Poll',
    descEn: 'Top 3 slots by weather & traffic + 1-tap Poll',
    sectionId: 'dates',
    pane: 1,
    slashAliases: ['ημερομηνιες', 'εναλλακτικες', 'poll', 'ψηφοφορια', 'dates', 'reschedule'],
  },
  {
    kind: 'compare',
    category: 'multi',
    el: 'Σύγκριση Εκδηλώσεων (2–4)',
    en: 'Compare Events (2–4)',
    shortEl: 'Σύγκριση',
    shortEn: 'Compare',
    descEl: 'Σύγκριση σε καιρό, πρόσβαση, κόστος & εξοπλισμό',
    descEn: 'Side-by-side comparison across weather, access, cost & prep',
    multiTab: 'compare',
    slashAliases: ['συγκριση', 'συγκρινε', 'compare', 'vs'],
  },
  {
    kind: 'day_combo',
    category: 'multi',
    el: 'Πλάνο Ημέρας (Combo 2–4)',
    en: 'Day Combo Plan (2–4)',
    shortEl: 'Πλάνο Ημέρας',
    shortEn: 'Day Combo',
    descEl: 'Χρονοδιάγραμμα, μετακίνηση μεταξύ στάσεων & κόστος ημέρας',
    descEn: 'Timeline, stop-to-stop transit & combined day budget',
    multiTab: 'combo',
    slashAliases: ['πλανο ημερας', 'συνδυασμος', 'combo', 'day plan', 'itinerary'],
  },
  {
    kind: 'plan_b',
    category: 'multi',
    el: 'Πλάνο Β (Backup Switch)',
    en: 'Plan B (Backup Switch)',
    shortEl: 'Πλάνο Β',
    shortEn: 'Plan B',
    descEl: 'Έτοιμες εσωτερικές/κοντινές εναλλακτικές για βροχή ή ακύρωση',
    descEn: 'Ready indoor/nearby alternatives for rain or cancellation',
    sectionId: 'plan_b',
    pane: 1,
    slashAliases: ['πλανο β', 'εναλλακτικη', 'backup', 'plan b'],
  },
];

export function aspectMetaByKind(kind: ChatSmartRefKind): SmartLinkAspectMeta | undefined {
  return SMART_LINK_ASPECTS.find((a) => a.kind === kind);
}

/** Token markup inserted cleanly into message text & parsed back as inline links. */
const REF_TOKEN_GLOBAL = /\[\[ref:([^|\]]+)\|([^\]]+)\]\]/g;

export function encodeSmartRefToken(ref: Pick<ChatSmartRef, 'id' | 'labelEl' | 'labelEn'>, isGreek: boolean): string {
  const rawLabel = (isGreek ? ref.labelEl : ref.labelEn).replace(/[\]|[\]]/g, ' ').trim();
  const safeId = ref.id.replace(/[\]|[\]]/g, '');
  return `[[ref:${safeId}|${rawLabel || 'Link'}]]`;
}

export function stripSmartRefMarkup(text: string): string {
  if (!text) return '';
  return text.replace(REF_TOKEN_GLOBAL, (_m, _id, label: string) => label);
}

export interface ParsedRichSegment {
  type: 'text' | 'mention' | 'tag' | 'ref';
  value: string;
  refId?: string;
  label?: string;
  smartRef?: ChatSmartRef;
}

/** Splits text into plain spans, `@mentions`, `#tags`, and `[[ref:id|label]]` without raw HTML. */
export function parseRichSegments(text: string, smartRefs?: ChatSmartRef[]): ParsedRichSegment[] {
  if (!text) return [];
  const refMap = new Map<string, ChatSmartRef>();
  for (const r of smartRefs ?? []) refMap.set(r.id, r);

  const combined = /(\[\[ref:[^|\]]+\|[^\]]+\]\]|@[A-Za-zΑ-Ωα-ωΆ-Ώά-ώ0-9_.-]+|#[A-Za-zΑ-Ωα-ωΆ-Ώά-ώ0-9_-]+)/g;
  const out: ParsedRichSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = combined.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('[[ref:')) {
      const inner = raw.slice(6, -2);
      const sep = inner.indexOf('|');
      const refId = sep >= 0 ? inner.slice(0, sep) : inner;
      const label = sep >= 0 ? inner.slice(sep + 1) : inner;
      out.push({
        type: 'ref',
        value: raw,
        refId,
        label,
        smartRef: refMap.get(refId),
      });
    } else if (raw.startsWith('@')) {
      out.push({ type: 'mention', value: raw });
    } else if (raw.startsWith('#')) {
      out.push({ type: 'tag', value: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    out.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return out;
}

export interface SlashTriggerMatch {
  query: string;
  startIndex: number;
  endIndex: number;
}

/**
 * Detects an active `/` quick-insert query either at start of string or right after
 * whitespace. Ignores URLs (`http://`, `https://`), numeric dates (`12/05`), and prose `/`.
 */
export function detectSlashQuery(text: string, cursorPos = text.length): SlashTriggerMatch | null {
  const safeCursor = Math.max(0, Math.min(text.length, cursorPos));
  const slice = text.slice(0, safeCursor);
  const m = /(?:^|\s)(\/[^\s/]{0,24})$/.exec(slice);
  if (!m) return null;
  const slashPart = m[1];
  const startIndex = slice.length - slashPart.length;
  return {
    query: slashPart.slice(1),
    startIndex,
    endIndex: safeCursor,
  };
}

export function applySlashSelection(
  text: string,
  slashMatch: SlashTriggerMatch | null,
  token: string,
): { nextText: string; nextCursor: number } {
  if (!slashMatch) {
    const trimmedRight = text.length > 0 && !/\s$/.test(text) ? `${text} ` : text;
    const nextText = `${trimmedRight}${token} `;
    return { nextText, nextCursor: nextText.length };
  }
  const before = text.slice(0, slashMatch.startIndex);
  const after = text.slice(slashMatch.endIndex).replace(/^\s+/, '');
  const spacer = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
  const inserted = `${before}${spacer}${token} `;
  return {
    nextText: after ? `${inserted}${after}` : inserted,
    nextCursor: inserted.length,
  };
}

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export interface SmartNudgeSuggestion {
  kind: ChatSmartRefKind;
  labelEl: string;
  labelEn: string;
}

const NUDGE_RULES: Array<{ kind: ChatSmartRefKind; re: RegExp; el: string; en: string }> = [
  { kind: 'compare', re: /(?:συγκρισ|ποιο απο τα δυο|μεταξυ|compare|\bvs\b)/, el: 'Κάρτα Σύγκρισης', en: 'Comparison card' },
  { kind: 'day_combo', re: /(?:συνδυασ|πλανο ημερας|μετα να παμε|combo|both events)/, el: 'Πλάνο Ημέρας', en: 'Day Combo card' },
  { kind: 'plan_b', re: /(?:πλανο β|αν βρεξει|ακυρωθ|plan b|backup plan)/, el: 'Κάρτα Πλάνο Β', en: 'Plan B card' },
  { kind: 'conditions_dates', re: /(?:εναλλακτικ.*ημερ|αλλη μερα|ποτε αλλοτε|ψηφοφορ|\bpoll\b|reschedule|other date)/, el: 'Ημερομηνίες / Poll', en: 'Alt dates / Poll' },
  { kind: 'conditions_traffic', re: /(?:κινησ|μποτιλιαρ|ωρα αιχμ|traffic|rush hour)/, el: 'Κάρτα Κίνησης', en: 'Traffic card' },
  { kind: 'conditions_weather', re: /(?:καιρο|βροχ|θερμοκρασ|αερα|ομπρελ|weather|rain|forecast)/, el: 'Κάρτα Καιρού', en: 'Weather card' },
  { kind: 'conditions_route', re: /(?:διαδρομ|χαρτ|οδηγι|ποτε να φυγ|\broute\b|directions|google maps|leave by)/, el: 'Διαδρομή & Χάρτης', en: 'Route & Map' },
  { kind: 'conditions_transport', re: /(?:παρκινγκ|carpool|μετρο|λεωφορ|\bμμμ\b|parking|transit|drive)/, el: 'Μέσο & Πάρκινγκ', en: 'Transport & Parking' },
  { kind: 'conditions_cost', re: /(?:κοστος|κοστιζ|τιμη|εισιτηρ|εξοδ|λεφτα|\bcost\b|\bbudget\b|\bprice\b)/, el: 'Πραγματικό Κόστος', en: 'Total Cost card' },
  { kind: 'conditions_checklist', re: /(?:εξοπλισμ|checklist|τι να παρ|ποιος φερν|κουβερτ|μποτακ|\bgear\b|pack)/, el: 'Λίστα Προετοιμασίας', en: 'Prep Checklist' },
  { kind: 'conditions_vibe', re: /(?:vibe|ενεργει|υφος|σολο|πρωτη φορα|πολυ κοσμο|\bsolo\b|crowd)/, el: 'Κοινωνική Ενέργεια', en: 'Vibe & Energy' },
  { kind: 'conditions_attendance', re: /(?:συμμετοχ|ποσοι παν|ελευθερες θεσεις|\bgoing\b|seats left)/, el: 'Ζωντανή Συμμετοχή', en: 'Attendance card' },
];

/** Quiet contextual suggestion when the user types domain phrases without using `/`. */
export function detectSmartNudge(
  text: string,
  hasContextEvent: boolean,
  alreadyAttachedKinds: Set<ChatSmartRefKind> = new Set(),
): SmartNudgeSuggestion | null {
  if (!text || text.trim().length < 4) return null;
  const norm = normalize(stripSmartRefMarkup(text));
  for (const rule of NUDGE_RULES) {
    if (alreadyAttachedKinds.has(rule.kind)) continue;
    if (!hasContextEvent && rule.kind.startsWith('conditions_')) continue;
    if (rule.re.test(norm)) {
      return {
        kind: rule.kind,
        labelEl: rule.el,
        labelEn: rule.en,
      };
    }
  }
  return null;
}

function makeRefId(prefix: string): string {
  return `sr_${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function shortEventTitle(event: Event): string {
  return event.title.length > 34 ? `${event.title.slice(0, 32)}…` : event.title;
}

export function buildSmartRefForEventAspect(event: Event, kind: ChatSmartRefKind): ChatSmartRef {
  const meta = aspectMetaByKind(kind);
  const shortTitle = shortEventTitle(event);
  return {
    id: makeRefId(kind),
    kind,
    eventId: event.id,
    sectionId: meta?.sectionId,
    labelEl: meta ? `${meta.shortEl} · ${shortTitle}` : shortTitle,
    labelEn: meta ? `${meta.shortEn} · ${shortTitle}` : shortTitle,
  };
}

export function buildMultiEventSmartRef(
  events: Event[],
  kind: 'compare' | 'day_combo',
): ChatSmartRef {
  const picks = events.slice(0, MAX_COMPARE_EVENTS);
  const titles = picks.map((e) => (e.title.length > 18 ? `${e.title.slice(0, 16)}…` : e.title)).join(' vs ');
  const prefixEl = kind === 'compare' ? 'Σύγκριση' : 'Πλάνο Ημέρας';
  const prefixEn = kind === 'compare' ? 'Compare' : 'Day Combo';
  return {
    id: makeRefId(kind),
    kind,
    eventId: picks[0]?.id,
    eventIds: picks.map((e) => e.id),
    labelEl: `${prefixEl}: ${titles}`,
    labelEn: `${prefixEn}: ${titles}`,
  };
}

export function buildPlanBSmartRef(anchor: Event, backups: Event[] = []): ChatSmartRef {
  const ids = [anchor.id, ...backups.filter((b) => b.id !== anchor.id).slice(0, 3).map((b) => b.id)];
  return {
    id: makeRefId('plan_b'),
    kind: 'plan_b',
    eventId: anchor.id,
    eventIds: ids,
    sectionId: 'plan_b',
    labelEl: `Πλάνο Β · ${shortEventTitle(anchor)}`,
    labelEn: `Plan B · ${shortEventTitle(anchor)}`,
  };
}

export function buildEventEntitySmartRef(event: Event): ChatSmartRef {
  return {
    id: makeRefId('event'),
    kind: 'event',
    eventId: event.id,
    labelEl: shortEventTitle(event),
    labelEn: shortEventTitle(event),
  };
}

export function buildGroupEntitySmartRef(group: Group, eventTitle?: string): ChatSmartRef {
  const display = eventTitle || group.meetingPoint || group.id;
  return {
    id: makeRefId('group'),
    kind: 'group',
    groupId: group.id,
    eventId: group.eventId,
    labelEl: `Παρέα · ${display}`,
    labelEn: `Group · ${display}`,
  };
}

export function buildRouteSmartRef(route: AppRoute): ChatSmartRef {
  return {
    id: makeRefId('route'),
    kind: 'route',
    routePath: route.path,
    labelEl: route.labelEl,
    labelEn: route.labelEn,
  };
}

function formatSlotShort(d: Date, isGreek: boolean): string {
  const weekday = d.toLocaleDateString(isGreek ? 'el-GR' : 'en-GB', { weekday: 'short' });
  const dayNum = d.getDate();
  const month = d.toLocaleDateString(isGreek ? 'el-GR' : 'en-GB', { month: 'short' });
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${weekday} ${dayNum} ${month} · ${hh}:${mm}`;
}

export function buildDatePollFromEvent(opts: {
  event: Event;
  forecast: Forecast | null;
  isGreek: boolean;
  people?: (string[] | undefined)[];
  busy?: { start: Date; end: Date }[];
}): {
  poll: ChatPoll;
  body: string;
  slots: Array<{ labelEl: string; labelEn: string; startIso: string }>;
} {
  const { event, forecast, isGreek, people = [], busy = [] } = opts;
  const range = getEventDateRange(event);
  const start = range?.start ?? new Date(Date.now() + 2 * 86_400_000);
  const durationHours = parseDurationHours(event.duration);
  const setting = eventSetting(event);

  const suggestions = suggestSlots({
    start,
    durationHours,
    setting,
    forecast,
    people,
    busy,
    count: 3,
  });

  const slots = suggestions.map((s) => {
    const reasonEl = s.reasons.slice(0, 2).map((r) => r.el).join(' · ');
    const reasonEn = s.reasons.slice(0, 2).map((r) => r.en).join(' · ');
    const labelEl = reasonEl ? `${formatSlotShort(s.start, true)} (${reasonEl})` : formatSlotShort(s.start, true);
    const labelEn = reasonEn ? `${formatSlotShort(s.start, false)} (${reasonEn})` : formatSlotShort(s.start, false);
    return {
      labelEl,
      labelEn,
      startIso: s.start.toISOString(),
    };
  });

  // Safety fallback if suggestSlots produced fewer than 2 options
  while (slots.length < 2) {
    const next = new Date(start.getTime() + (slots.length + 2) * 86_400_000);
    slots.push({
      labelEl: formatSlotShort(next, true),
      labelEn: formatSlotShort(next, false),
      startIso: next.toISOString(),
    });
  }

  const question = isGreek
    ? `Ποια εναλλακτική μέρα μας βολεύει για «${event.title}»;`
    : `Which alternative date works best for “${event.title}”?`;

  const options = [
    ...slots.map((s) => ({
      id: `opt_${Math.random().toString(36).slice(2, 7)}`,
      label: isGreek ? s.labelEl : s.labelEn,
      voterIds: [],
    })),
    {
      id: `opt_${Math.random().toString(36).slice(2, 7)}`,
      label: isGreek ? 'Μένουμε στην αρχική ημερομηνία' : 'Keep original date',
      voterIds: [],
    },
  ];

  const poll: ChatPoll = {
    id: `poll_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    question,
    options,
  };

  const body = isGreek
    ? `Προτάσεις εναλλακτικών ημερομηνιών για «${event.title}» — ψηφίστε:`
    : `Alternative date options for “${event.title}” — vote below:`;

  return { poll, body, slots };
}

export interface SmartRefSnapshot {
  title: string;
  subtitle: string;
  headline: string;
  bullets: string[];
  accentTone: 'neutral' | 'good' | 'warn' | 'bad';
  primaryActionLabel: string;
  secondaryAction?: {
    type: 'maps' | 'create_poll' | 'event_page' | 'route';
    label: string;
    href?: string;
  };
  deepLinkTarget?: Omit<ConditionsDeepLinkTarget, 'requestId'>;
  navPath?: string;
}

function fmtTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function computeSmartRefSnapshot(opts: {
  ref: ChatSmartRef;
  events: Event[];
  groups: Group[];
  users: User[];
  selfUser: User | null;
  forecast: Forecast | null;
  origin: { lat: number; lng: number } | null;
  travel: TravelEstimate | null;
  isGreek: boolean;
}): SmartRefSnapshot {
  const { ref, events, groups, users, selfUser, forecast, origin, travel, isGreek } = opts;

  // 1. Route / site page link
  if (ref.kind === 'route') {
    const path = ref.routePath || '/';
    return {
      title: isGreek ? ref.labelEl : ref.labelEn,
      subtitle: isGreek ? 'Σελίδα πλατφόρμας Parea' : 'Parea platform page',
      headline: path,
      bullets: [isGreek ? 'Άμεση μετάβαση στη σελίδα' : 'Direct link to this section'],
      accentTone: 'neutral',
      primaryActionLabel: isGreek ? 'Μετάβαση' : 'Open page',
      navPath: path,
    };
  }

  // 2. Group entity link
  if (ref.kind === 'group') {
    const group = groups.find((g) => g.id === ref.groupId);
    const ev = events.find((e) => e.id === (group?.eventId ?? ref.eventId));
    const membersCount = group?.members.length ?? 0;
    const cap = group?.targetSize ?? ev?.maxParticipants ?? 0;
    return {
      title: ev?.title ?? group?.meetingPoint ?? (isGreek ? ref.labelEl : ref.labelEn),
      subtitle: group?.meetingPoint
        ? `${isGreek ? 'Παρέα' : 'Group'} · ${group.meetingPoint}`
        : (isGreek ? 'Παρέα Parea' : 'Parea group'),
      headline: cap > 0
        ? isGreek ? `${membersCount}/${cap} μέλη` : `${membersCount}/${cap} members`
        : isGreek ? `${membersCount} μέλη` : `${membersCount} members`,
      bullets: [
        group?.meetingPoint ? (isGreek ? `Σημείο: ${group.meetingPoint}` : `Spot: ${group.meetingPoint}`) : '',
        group?.status === 'confirmed'
          ? (isGreek ? 'Επιβεβαιωμένη παρέα' : 'Confirmed group')
          : (isGreek ? 'Ανοιχτή παρέα' : 'Open group'),
      ].filter(Boolean),
      accentTone: 'neutral',
      primaryActionLabel: ev ? (isGreek ? 'Άνοιγμα εκδήλωσης' : 'Open event') : (isGreek ? 'Προβολή' : 'Open'),
      navPath: ev ? `/events/${ev.id}` : '/chats',
    };
  }

  // 3. Multi-event Compare
  if (ref.kind === 'compare') {
    const selected = (ref.eventIds ?? [])
      .map((id) => events.find((e) => e.id === id))
      .filter((e): e is Event => Boolean(e));
    if (selected.length < 2) {
      return {
        title: isGreek ? ref.labelEl : ref.labelEn,
        subtitle: isGreek ? 'Σύγκριση εκδηλώσεων' : 'Event comparison',
        headline: isGreek ? 'Επίλεξε 2+ εκδηλώσεις' : 'Select 2+ events',
        bullets: [],
        accentTone: 'neutral',
        primaryActionLabel: isGreek ? 'Άνοιγμα σύγκρισης' : 'Open compare',
        deepLinkTarget: { compareIds: selected.map((e) => e.id), multiTab: 'compare' },
      };
    }

    const inputs = selected.map((ev) => {
      const hasCoords = typeof ev.lat === 'number' && typeof ev.lng === 'number';
      const evForecast = (hasCoords ? cachedForecast(ev.lat!, ev.lng!) : null) ?? (ev.id === ref.eventId ? forecast : null);
      const r = getEventDateRange(ev);
      const evTravel = origin && hasCoords && r?.start
        ? estimateTravel(origin, { lat: ev.lat!, lng: ev.lng! }, r.start)
        : null;
      return { event: ev, forecast: evForecast, travel: evTravel, groups };
    });
    const summary = buildEventComparison(inputs, 'balanced', { origin, users, selfUserId: selfUser?.id ?? null });
    const winner = summary.items.find((i) => i.event.id === summary.winnerId) ?? summary.items[0];
    const priceLine = summary.items
      .map((i) => `${i.event.title.split(' ')[0]} ${formatEuroRange(i.outingCost.totalMin, i.outingCost.totalMax, isGreek)}`)
      .join(' · ');
    return {
      title: isGreek ? `Σύγκριση ${selected.length} εκδηλώσεων` : `Compare ${selected.length} events`,
      subtitle: selected.map((e) => e.title).join(' vs '),
      headline: winner
        ? isGreek ? `Προβάδισμα: ${winner.event.title} (${winner.scores.overall}/100)` : `Top pick: ${winner.event.title} (${winner.scores.overall}/100)`
        : selected.map((e) => e.title).join(' vs '),
      bullets: [
        summary.schedule.hasOverlap
          ? (isGreek ? 'Ίδια ώρα — επίλεξε ποιο προτιμάτε' : 'Overlapping schedule — pick one')
          : summary.schedule.sameDay
            ? (isGreek ? 'Ίδια μέρα · χωράνε ή σύγκριση' : 'Same day · compare or combine')
            : (isGreek ? 'Διαφορετικές ώρες/ημέρες' : 'Different dates or times'),
        priceLine,
      ],
      accentTone: 'good',
      primaryActionLabel: isGreek ? 'Άνοιγμα Σύγκρισης' : 'Open Compare Studio',
      deepLinkTarget: { compareIds: selected.map((e) => e.id), multiTab: 'compare' },
    };
  }

  // 4. Multi-event Day Combo
  if (ref.kind === 'day_combo') {
    const selected = (ref.eventIds ?? [])
      .map((id) => events.find((e) => e.id === id))
      .filter((e): e is Event => Boolean(e));
    if (selected.length < 2) {
      return {
        title: isGreek ? ref.labelEl : ref.labelEn,
        subtitle: isGreek ? 'Πλάνο Ημέρας' : 'Day Combo Plan',
        headline: isGreek ? 'Συνδυασμός εκδηλώσεων' : 'Combine events',
        bullets: [],
        accentTone: 'neutral',
        primaryActionLabel: isGreek ? 'Άνοιγμα Πλάνου Ημέρας' : 'Open Day Combo',
        deepLinkTarget: { compareIds: selected.map((e) => e.id), multiTab: 'combo' },
      };
    }

    const stops = selected.map((ev) => ({
      event: ev,
      forecast: (typeof ev.lat === 'number' && typeof ev.lng === 'number'
        ? cachedForecast(ev.lat, ev.lng)
        : null) ?? (ev.id === ref.eventId ? forecast : null),
    }));
    const combo = buildDayComboPlan(stops);
    const totalCostLabel = formatEuroRange(combo.estimatedTotalMinEur, combo.estimatedTotalMaxEur, isGreek);
    return {
      title: isGreek ? `Πλάνο Ημέρας · ${combo.stops.length} στάσεις` : `Day Combo · ${combo.stops.length} stops`,
      subtitle: combo.stops.map((s) => `${fmtTime(s.start)} ${s.event.title}`).join(' → '),
      headline: isGreek ? combo.headlineEl : combo.headlineEn,
      bullets: [
        isGreek ? combo.detailEl : combo.detailEn,
        isGreek
          ? `Μετακίνηση ~${formatCompactMinutes(combo.totalTransitMinutes, true)} · Εκτ. έξοδοι ${totalCostLabel}`
          : `Transit ~${formatCompactMinutes(combo.totalTransitMinutes, false)} · Est. spend ${totalCostLabel}`,
      ],
      accentTone: combo.overallStatus === 'overlap' ? 'bad' : combo.overallStatus === 'tight' ? 'warn' : 'good',
      primaryActionLabel: isGreek ? 'Άνοιγμα Πλάνου Ημέρας' : 'Open Day Combo',
      deepLinkTarget: { compareIds: selected.map((e) => e.id), multiTab: 'combo' },
    };
  }

  // Remaining kinds target a primary event
  const event = events.find((e) => e.id === ref.eventId) ?? events[0];
  if (!event) {
    return {
      title: isGreek ? ref.labelEl : ref.labelEn,
      subtitle: isGreek ? 'Αναφορά Parea' : 'Parea reference',
      headline: isGreek ? 'Η εκδήλωση δεν βρέθηκε' : 'Event not found',
      bullets: [],
      accentTone: 'neutral',
      primaryActionLabel: isGreek ? 'Ανακάλυψη' : 'Discover',
      navPath: '/',
    };
  }

  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const durationHours = parseDurationHours(event.duration);
  const end = range?.end ?? (start ? new Date(start.getTime() + durationHours * 3_600_000) : null);
  const setting = eventSetting(event);
  const cancelled = !isLiveCatalogEvent(event);
  const hasCoords = typeof event.lat === 'number' && typeof event.lng === 'number';
  const liveForecast = forecast ?? (hasCoords ? cachedForecast(event.lat!, event.lng!) : null);
  const hour = start && end ? worstHourBetween(liveForecast, start, end) : liveForecast?.current ?? null;
  const computedTravel =
    travel ??
    (origin && hasCoords && start ? estimateTravel(origin, { lat: event.lat!, lng: event.lng! }, start) : null);
  const leaveAt = start && computedTravel ? leaveBy(start, computedTravel.minutes) : null;
  const attendance = eventAttendance(event, groups);
  const meta = aspectMetaByKind(ref.kind);

  const mapsHref = hasCoords
    ? `https://www.google.com/maps/dir/?api=1${origin ? `&origin=${origin.lat},${origin.lng}` : ''}&destination=${event.lat},${event.lng}&travelmode=${computedTravel?.mode === 'walk' ? 'walking' : 'driving'}`
    : undefined;

  if (ref.kind === 'event') {
    return {
      title: event.title,
      subtitle: `${event.date}${event.time ? ` · ${event.time}` : ''} · ${event.locationArea}`,
      headline: event.isPaid ? `€${event.price ?? 0}` : isGreek ? 'Δωρεάν' : 'Free',
      bullets: [
        isGreek
          ? `${attendance.going} συμμετέχοντες${attendance.seatsLeft !== null ? ` · ${attendance.seatsLeft} θέσεις` : ''}`
          : `${attendance.going} going${attendance.seatsLeft !== null ? ` · ${attendance.seatsLeft} seats left` : ''}`,
        event.category,
      ],
      accentTone: cancelled ? 'bad' : 'good',
      primaryActionLabel: isGreek ? 'Προβολή εκδήλωσης' : 'View event',
      navPath: `/events/${event.id}`,
    };
  }

  if (ref.kind === 'conditions_weather') {
    const kind = hour ? weatherKind(hour.code) : null;
    const day = start ? dayOf(liveForecast, start) : null;
    return {
      title: isGreek ? `Καιρός · ${event.title}` : `Weather · ${event.title}`,
      subtitle: `${event.locationArea}${start ? ` · ${fmtTime(start)}` : ''}`,
      headline: hour && kind
        ? `${hour.tempC}°C · ${isGreek ? WEATHER_LABEL[kind].el : WEATHER_LABEL[kind].en}`
        : isGreek ? 'Δες πρόγνωση στο «Πριν πας»' : 'Open forecast in «Before you go»',
      bullets: hour
        ? [
            isGreek ? `Αίσθηση ${hour.feelsC}°C · Βροχή ${hour.rainChance}% · Άνεμος ${hour.windKmh} km/h` : `Feels ${hour.feelsC}°C · Rain ${hour.rainChance}% · Wind ${hour.windKmh} km/h`,
            day ? `${day.minC}° / ${day.maxC}°C` : '',
          ].filter(Boolean)
        : [isGreek ? 'Η ωριαία πρόγνωση ανοίγει με 1 πάτημα' : '1-tap to load hourly forecast'],
      accentTone: hour && hour.rainChance >= 45 ? 'warn' : hour ? 'good' : 'neutral',
      primaryActionLabel: isGreek ? 'Καρτέλα Καιρού' : 'Open Weather',
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'weather' },
    };
  }

  if (ref.kind === 'conditions_traffic') {
    const pts = start ? trafficWindowPoints(start, leaveAt) : [];
    const dep = pts.find((p) => p.id === 'depart') ?? pts[pts.length - 1];
    return {
      title: isGreek ? `Κίνηση · ${event.title}` : `Traffic · ${event.title}`,
      subtitle: `${event.locationArea}${start ? ` · ${fmtTime(start)}` : ''}`,
      headline: dep
        ? `${fmtTime(dep.time)} · ${isGreek ? TRAFFIC_LABEL[dep.level].el : TRAFFIC_LABEL[dep.level].en}`
        : isGreek ? 'Καμπύλη κίνησης ώρας' : 'Typical hour curve',
      bullets: pts.map((p) => `${fmtTime(p.time)} ${isGreek ? p.labelEl : p.labelEn}: ${isGreek ? TRAFFIC_LABEL[p.level].el : TRAFFIC_LABEL[p.level].en}`),
      accentTone: dep?.level === 'heavy' ? 'bad' : dep?.level === 'moderate' ? 'warn' : 'good',
      primaryActionLabel: isGreek ? 'Άνοιγμα Κίνησης' : 'Open Traffic',
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'traffic' },
    };
  }

  if (ref.kind === 'conditions_route') {
    return {
      title: isGreek ? `Διαδρομή · ${event.title}` : `Route · ${event.title}`,
      subtitle: event.exactLocation ? `${event.locationArea} · ${event.exactLocation}` : event.locationArea,
      headline: computedTravel && leaveAt
        ? isGreek
          ? `~${computedTravel.minutes}′ (${computedTravel.km.toFixed(1)} km) · Φύγε ${fmtTime(leaveAt)}`
          : `~${computedTravel.minutes}m (${computedTravel.km.toFixed(1)} km) · Leave ${fmtTime(leaveAt)}`
        : isGreek ? 'Ιδιωτικός υπολογισμός από το σημείο σου' : 'Private estimate from your spot',
      bullets: [
        isGreek
          ? 'Κάθε μέλος βλέπει τον δικό του χρόνο χωρίς να μοιράζεται θέση'
          : 'Each viewer sees their own commute without sharing location',
      ],
      accentTone: 'good',
      primaryActionLabel: isGreek ? 'Υπολογισμός στο «Πριν πας»' : 'Open Route Widget',
      secondaryAction: mapsHref
        ? { type: 'maps', label: isGreek ? 'Χάρτης Maps' : 'Open Maps', href: mapsHref }
        : undefined,
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'commute' },
    };
  }

  if (ref.kind === 'conditions_transport') {
    const cmp = compareTransportModes({ event, origin, travel: computedTravel, start });
    const carpool = getEventCarpoolOffers({ event, groups, users, selfUserId: selfUser?.id ?? null });
    const cp = summarizeCarpool(carpool);
    const alt = pickNonCarAlternative(cmp);
    const drive = cmp.options.find((o) => o.mode === 'drive');
    return {
      title: isGreek ? `Μέσο & Πάρκινγκ · ${event.title}` : `Transport & Parking · ${event.title}`,
      subtitle: isGreek ? cmp.parking.labelEl : cmp.parking.labelEn,
      headline: isGreek ? cmp.verdictEl : cmp.verdictEn,
      bullets: [
        drive ? (isGreek ? `Αυτοκίνητο ~${drive.minutes}′ (${drive.noteEl})` : `Drive ~${drive.minutes}m (${drive.noteEn})`) : (isGreek ? cmp.parking.noteEl : cmp.parking.noteEn),
        alt ? (isGreek ? `Εναλλακτική ${alt.mode === 'walk' ? 'Περπάτημα' : 'ΜΜΜ'} ~${alt.minutes}′` : `Alternative ${alt.mode === 'walk' ? 'Walk' : 'Transit'} ~${alt.minutes}m`) : '',
        cp.driverCount > 0
          ? (isGreek ? `Carpool: ${cp.totalFreeSeats} θέσεις (${cp.firstDriverName})` : `Carpool: ${cp.totalFreeSeats} seats (${cp.firstDriverName})`)
          : (isGreek ? 'Χωρίς δηλωμένο carpool ακόμη' : 'No carpool offers yet'),
      ].filter(Boolean),
      accentTone: cmp.parking.difficulty === 'hard' ? 'warn' : 'good',
      primaryActionLabel: isGreek ? 'Μέσο & Carpool' : 'Open Transport',
      secondaryAction: mapsHref
        ? { type: 'maps', label: isGreek ? 'Οδηγίες Maps' : 'Maps', href: mapsHref }
        : undefined,
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'transport' },
    };
  }

  if (ref.kind === 'conditions_cost') {
    const cost = estimateOutingCost({ event, origin, travel: computedTravel, start, groups, users, selfUserId: selfUser?.id ?? null });
    return {
      title: isGreek ? `Πραγματικό Κόστος · ${event.title}` : `Real Outing Cost · ${event.title}`,
      subtitle: isGreek ? 'Εισιτήριο + στον χώρο + μετακίνηση' : 'Ticket + venue spend + commute',
      headline: isGreek
        ? `Σύνολο ${formatEuroRange(cost.totalMin, cost.totalMax, true)}`
        : `Total ${formatEuroRange(cost.totalMin, cost.totalMax, false)}`,
      bullets: cost.items.map(
        (i) => `${isGreek ? i.labelEl : i.labelEn}: ${formatEuroRange(i.min, i.max, isGreek)}`,
      ),
      accentTone: cost.totalMid <= 15 ? 'good' : 'neutral',
      primaryActionLabel: isGreek ? 'Ανάλυση Κόστους' : 'Cost Breakdown',
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'cost' },
    };
  }

  if (ref.kind === 'conditions_checklist') {
    const state = loadEventChecklistState(event.id);
    const items = buildEventChecklist(event, setting, hour, state.customItems);
    const doneCount = items.filter((i) => state.checkedIds.includes(i.id)).length;
    const previewItems = items.slice(0, 3).map((i) => isGreek ? i.el : i.en);
    return {
      title: isGreek ? `Προετοιμασία · ${event.title}` : `Checklist · ${event.title}`,
      subtitle: isGreek ? `${doneCount}/${items.length} έτοιμα · ${state.claimedByMeIds.length} για την παρέα` : `${doneCount}/${items.length} packed · ${state.claimedByMeIds.length} shared`,
      headline: isGreek ? `${items.length} απαραίτητα είδη` : `${items.length} checklist items`,
      bullets: previewItems,
      accentTone: doneCount === items.length && items.length > 0 ? 'good' : 'neutral',
      primaryActionLabel: isGreek ? 'Άνοιγμα Λίστας' : 'Open Checklist',
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'checklist' },
    };
  }

  if (ref.kind === 'conditions_vibe') {
    const vibe = inferEventVibeEnergy(event, groups);
    const match = matchUserVibeProfile(vibe, selfUser?.vibe ?? null);
    return {
      title: isGreek ? `Ύφος & Ενέργεια · ${event.title}` : `Vibe & Energy · ${event.title}`,
      subtitle: isGreek ? vibe.crowdNoteEl : vibe.crowdNoteEn,
      headline: isGreek ? vibe.summaryEl : vibe.summaryEn,
      bullets: [
        isGreek ? vibe.soloLabelEl : vibe.soloLabelEn,
        match ? (isGreek ? match.labelEl : match.labelEn) : '',
      ].filter(Boolean),
      accentTone: vibe.soloFit === 'ideal' ? 'good' : 'neutral',
      primaryActionLabel: isGreek ? 'Κάρτα Vibe' : 'Open Vibe Card',
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'vibe' },
    };
  }

  if (ref.kind === 'conditions_attendance') {
    return {
      title: isGreek ? `Συμμετοχή · ${event.title}` : `Attendance · ${event.title}`,
      subtitle: isGreek ? `${attendance.groups} ενεργές παρέες` : `${attendance.groups} active groups`,
      headline: isGreek ? `${attendance.going} συμμετέχοντες` : `${attendance.going} going`,
      bullets: [
        attendance.seatsLeft !== null
          ? (isGreek ? `${attendance.seatsLeft} διαθέσιμες θέσεις` : `${attendance.seatsLeft} seats available`)
          : (isGreek ? 'Ανοιχτή χωρητικότητα' : 'Open capacity'),
        attendance.groupsShort > 0
          ? (isGreek ? `${attendance.groupsShort} παρέες ψάχνουν άτομα` : `${attendance.groupsShort} groups still forming`)
          : (isGreek ? 'Επιβεβαιωμένες παρέες' : 'Confirmed groups ready'),
      ],
      accentTone: attendance.seatsLeft === 0 ? 'warn' : 'good',
      primaryActionLabel: isGreek ? 'Ζωντανή Συμμετοχή' : 'Live Attendance',
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'attendance' },
    };
  }

  if (ref.kind === 'conditions_dates') {
    const built = buildDatePollFromEvent({ event, forecast: liveForecast, isGreek });
    return {
      title: isGreek ? `Εναλλακτικές Ημερομηνίες · ${event.title}` : `Alternative Dates · ${event.title}`,
      subtitle: isGreek ? 'Top 3 ημερομηνίες βάσει καιρού & κίνησης' : 'Top 3 dates scored on weather & traffic',
      headline: built.slots[0] ? (isGreek ? built.slots[0].labelEl : built.slots[0].labelEn) : event.date,
      bullets: built.slots.slice(0, 3).map((s, idx) => `${idx + 1}. ${isGreek ? s.labelEl : s.labelEn}`),
      accentTone: 'neutral',
      primaryActionLabel: isGreek ? 'Όλες οι ημερομηνίες' : 'See Alt Dates',
      secondaryAction: {
        type: 'create_poll',
        label: isGreek ? 'Στείλε Poll' : 'Send Poll',
      },
      deepLinkTarget: { eventId: event.id, pane: 1, sectionId: 'dates' },
    };
  }

  if (ref.kind === 'plan_b') {
    const trigger = detectPlanBTrigger({ event, setting, hour }) ?? 'proactive';
    const backups = findBackupEvents({ anchor: event, allEvents: events, groups, origin, limit: 3 });
    const compareEvents = selectPlanBCompareEvents(event, backups, trigger);
    return {
      title: isGreek ? `Πλάνο Β · ${event.title}` : `Plan B · ${event.title}`,
      subtitle:
        trigger === 'cancelled'
          ? (isGreek ? 'Εκδήλωση ακυρώθηκε · προτεινόμενες εναλλακτικές' : 'Event cancelled · suggested backups')
          : trigger === 'weather'
            ? (isGreek ? 'Κίνδυνος βροχής · κλειστές εναλλακτικές' : 'Weather risk · indoor alternatives')
            : (isGreek ? 'Έτοιμες εναλλακτικές ίδιας μέρας/ώρας' : 'Ready same-slot backups'),
      headline: backups[0]
        ? `${backups[0].event.title}`
        : isGreek ? 'Άνοιξε το Πλάνο Β στο «Πριν πας»' : 'Open Plan B in «Before you go»',
      bullets: backups.slice(0, 3).map(
        (b, idx) => `${idx + 1}. ${b.event.title} · ${isGreek ? b.reasonEl : b.reasonEn}`,
      ),
      accentTone: trigger === 'weather' || trigger === 'cancelled' ? 'warn' : 'good',
      primaryActionLabel: backups.length > 0
        ? (isGreek ? 'Σύγκριση Πλάνο Β' : 'Compare Plan B')
        : (isGreek ? 'Άνοιγμα Πλάνο Β' : 'Open Plan B'),
      deepLinkTarget: backups.length > 0
        ? { eventId: event.id, compareIds: compareEvents.map((e) => e.id), planB: true }
        : { eventId: event.id, pane: 1, sectionId: 'plan_b' },
    };
  }

  // Default: full conditions_card
  const readiness = start
    ? computeEventReadiness({
        cancelled,
        setting,
        hour,
        originHour: null,
        travel: computedTravel,
        attendance,
        start,
      })
    : null;
  const cost = estimateOutingCost({ event, origin, travel: computedTravel, start, groups, users, selfUserId: selfUser?.id ?? null });
  const toneFromBand: SmartRefSnapshot['accentTone'] =
    readiness?.band === 'high'
      ? 'good'
      : readiness?.band === 'moderate'
        ? 'warn'
        : readiness?.band === 'low'
          ? 'bad'
          : 'neutral';
  const bandLabel = readiness
    ? readiness.band === 'high'
      ? (isGreek ? 'Υψηλή ετοιμότητα' : 'High readiness')
      : readiness.band === 'moderate'
        ? (isGreek ? 'Μέτρια ετοιμότητα' : 'Moderate readiness')
        : (isGreek ? 'Χαμηλή ετοιμότητα' : 'Low readiness')
    : '';
  return {
    title: isGreek ? `Πριν πας · ${event.title}` : `Before you go · ${event.title}`,
    subtitle: `${event.date}${event.time ? ` · ${event.time}` : ''} · ${event.locationArea}`,
    headline: readiness
      ? `${readiness.overall}% · ${bandLabel}`
      : isGreek ? 'Πλήρης κάρτα ετοιμότητας' : 'Full readiness card',
    bullets: [
      hour ? `${hour.tempC}°C · ${hour.rainChance}% ${isGreek ? 'βροχή' : 'rain'}` : '',
      leaveAt ? (isGreek ? `Αναχώρηση ~${fmtTime(leaveAt)}` : `Leave ~${fmtTime(leaveAt)}`) : '',
      isGreek ? `Κόστος ${formatEuroRange(cost.totalMin, cost.totalMax, true)} · ${attendance.going} άτομα` : `Cost ${formatEuroRange(cost.totalMin, cost.totalMax, false)} · ${attendance.going} going`,
    ].filter(Boolean),
    accentTone: toneFromBand,
    primaryActionLabel: isGreek ? (meta?.shortEl ? `Άνοιγμα «${meta.shortEl}»` : 'Άνοιγμα «Πριν πας»') : 'Open «Before you go»',
    deepLinkTarget: { eventId: event.id, pane: 0, sectionId: 'readiness' },
  };
}

/** Builds clean structured text for Gemini / LocalEngine from any attached SmartRefs. */
export function formatSmartRefContextForAi(opts: {
  refs: ChatSmartRef[];
  events: Event[];
  groups: Group[];
  users: User[];
  selfUser: User | null;
  origin: { lat: number; lng: number } | null;
  isGreek: boolean;
}): string {
  const { refs, events, groups, users, selfUser, origin, isGreek } = opts;
  if (!refs.length) return '';
  return refs
    .map((ref) => {
      const ev = events.find((e) => e.id === ref.eventId);
      const forecast =
        ev && typeof ev.lat === 'number' && typeof ev.lng === 'number'
          ? cachedForecast(ev.lat, ev.lng)
          : null;
      const snap = computeSmartRefSnapshot({
        ref,
        events,
        groups,
        users,
        selfUser,
        forecast,
        origin,
        travel: null,
        isGreek,
      });
      return `[SmartRef ${ref.kind}${ref.eventId ? ` eventId=${ref.eventId}` : ''}${ref.eventIds ? ` eventIds=${ref.eventIds.join(',')}` : ''}] ${snap.title}: ${snap.headline}${snap.bullets.length ? ` | ${snap.bullets.join(' · ')}` : ''}`;
    })
    .join('\n');
}
