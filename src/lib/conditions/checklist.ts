import type { Event } from '../../types';
import { isWet } from './advice';
import { inferEventPrepProfile } from './compare';
import type { EventSetting } from './setting';
import type { WeatherHour } from './weather';

export type ChecklistScope = 'personal' | 'group';

export interface ChecklistItem {
  id: string;
  el: string;
  en: string;
  scope: ChecklistScope;
  custom?: boolean;
}

export interface PersistedEventChecklist {
  checkedIds: string[];
  claimedByMeIds: string[];
  customItems: ChecklistItem[];
  /** Reminder lead time in minutes before start (e.g. 60, 120), or null when off. */
  reminderLeadMinutes: number | null;
}

const STORAGE_KEY = 'nakamas.prep-checklist.v1';

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const EMPTY_STATE: PersistedEventChecklist = {
  checkedIds: [],
  claimedByMeIds: [],
  customItems: [],
  reminderLeadMinutes: null,
};

function readAll(): Record<string, PersistedEventChecklist> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PersistedEventChecklist>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadEventChecklistState(eventId: string): PersistedEventChecklist {
  const all = readAll();
  const hit = all[eventId];
  if (!hit) return { ...EMPTY_STATE };
  return {
    checkedIds: Array.isArray(hit.checkedIds) ? hit.checkedIds : [],
    claimedByMeIds: Array.isArray(hit.claimedByMeIds) ? hit.claimedByMeIds : [],
    customItems: Array.isArray(hit.customItems) ? hit.customItems : [],
    reminderLeadMinutes: typeof hit.reminderLeadMinutes === 'number' ? hit.reminderLeadMinutes : null,
  };
}

export function saveEventChecklistState(eventId: string, state: PersistedEventChecklist): void {
  try {
    const all = readAll();
    all[eventId] = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* ignore quota errors */
  }
}

/**
 * Builds the complete interactive pre-event checklist for an event, combining
 * inferred personal props/gear, live weather gear, context-aware shareable
 * group items («Ποιος φέρνει τι;»), and any user-added custom items.
 */
export function buildEventChecklist(
  event: Event,
  setting: EventSetting,
  hour: WeatherHour | null,
  customItems: ChecklistItem[] = [],
): ChecklistItem[] {
  const base = inferEventPrepProfile(event, setting, hour);
  const text = normalize(
    [event.category, event.title, event.description, ...(event.tags ?? [])].filter(Boolean).join(' '),
  );

  const items: ChecklistItem[] = [];
  const push = (item: ChecklistItem) => {
    if (!items.some((x) => x.id === item.id)) items.push(item);
  };

  // Convert base inferred items with smart scope classification
  const GROUP_DEFAULT_IDS = new Set(['blanket', 'snacks']);
  for (const p of base.items) {
    if (p.id === 'casual' && base.items.length > 1) continue;
    push({
      id: p.id,
      el: p.el,
      en: p.en,
      scope: GROUP_DEFAULT_IDS.has(p.id) ? 'group' : 'personal',
    });
  }

  // Enrich with practical shareable group items so friends avoid bringing duplicates
  if (/(?:picnic|πικνικ|πικ νικ|park|παρκο)/.test(text)) {
    push({ id: 'blanket', el: 'Κουβέρτα / ψάθα', en: 'Picnic blanket', scope: 'group' });
    push({ id: 'snacks', el: 'Σνακ για τη μέση', en: 'Snacks to share', scope: 'group' });
    push({ id: 'group_drinks', el: 'Νερά & ποτά', en: 'Water & drinks', scope: 'group' });
    push({ id: 'group_cups', el: 'Ποτήρια / χαρτοπετσέτες', en: 'Cups & napkins', scope: 'group' });
  } else if (/(?:hiking|hike|trail|mountain|trek|πεζοπορ|βουνο|μονοπατ|παρνηθ|υμηττ|πεντελ)/.test(text)) {
    push({ id: 'group_firstaid', el: 'Μικρό φαρμακείο / powerbank', en: 'Mini first-aid / powerbank', scope: 'group' });
    push({ id: 'group_trail_snacks', el: 'Ξηροί καρποί / σνακ στάσης', en: 'Trail snacks for the break', scope: 'group' });
  } else if (/(?:yoga|pilates|wellness|γιογκα|πιλατες)/.test(text)) {
    push({ id: 'group_extra_mat', el: 'Έξτρα στρώμα (αν έχει κάποιος)', en: 'Spare mat (if someone has one)', scope: 'group' });
  } else if (/(?:beach|swim|island|daytrip|day trip|παραλι|μπανι|νησι|αιγιν)/.test(text)) {
    push({ id: 'group_umbrella_beach', el: 'Ομπρέλα θαλάσσης / ψάθα', en: 'Beach umbrella / mat', scope: 'group' });
    push({ id: 'group_water_cool', el: 'Νερά & φρούτα / σνακ', en: 'Cold water & fruit/snacks', scope: 'group' });
  } else if (/(?:board|boardgame|επιτραπεζ)/.test(text)) {
    push({ id: 'group_boardgame', el: 'Επιτραπέζιο από το σπίτι', en: 'Board game from home', scope: 'group' });
  } else if (/(?:sports|football|basketball|volleyball|tennis|padel|running|marathon|ποδοσφαιρ|μπασκετ|βολεϊ|τρεξιμ)/.test(text)) {
    push({ id: 'group_ball_gear', el: 'Μπάλα / κοινός εξοπλισμός', en: 'Ball / shared gear', scope: 'group' });
  } else if (event.isPaid && !items.some((x) => x.id === 'ticket')) {
    push({ id: 'ticket', el: 'Εισιτήριο στο κινητό', en: 'Ticket on phone', scope: 'personal' });
  }

  // Ensure wet-weather umbrella is present if missed
  if (hour && isWet(hour) && !items.some((x) => x.id === 'rain_gear' || x.id === 'umbrella')) {
    push({
      id: 'umbrella',
      el: 'Ομπρέλα / αδιάβροχο',
      en: 'Umbrella / rain jacket',
      scope: 'personal',
    });
  }

  // Remove generic "no special gear" if real items were added
  const cleaned =
    items.length > 1 ? items.filter((i) => i.id !== 'casual') : items;

  // Append custom items
  for (const c of customItems) {
    if (!cleaned.some((x) => x.id === c.id)) cleaned.push(c);
  }

  return cleaned;
}

/**
 * Formats a clean, self-explanatory group-chat checklist message showing
 * which shared items the current user claimed and which are still open.
 */
export function formatGroupChecklistChatMessage(opts: {
  eventTitle: string;
  items: ChecklistItem[];
  claimedByMeIds: string[];
  myName: string;
  isGreek: boolean;
}): { body: string; pollQuestion: string; pollOptions: string[] } {
  const { eventTitle, items, claimedByMeIds, myName, isGreek } = opts;
  const claimedSet = new Set(claimedByMeIds);
  const groupItems = items.filter((i) => i.scope === 'group');
  const targetItems = groupItems.length > 0 ? groupItems : items.slice(0, 4);

  const header = isGreek
    ? `Λίστα προετοιμασίας για «${eventTitle}» — ποιος φέρνει τι;`
    : `Prep checklist for “${eventTitle}” — who’s bringing what?`;

  const lines = targetItems.map((item) => {
    const label = isGreek ? item.el : item.en;
    if (claimedSet.has(item.id)) {
      return isGreek ? `✓ ${label} — φέρνω εγώ (${myName})` : `✓ ${label} — I've got this (${myName})`;
    }
    return isGreek ? `○ ${label} — ελεύθερο` : `○ ${label} — open`;
  });

  const unclaimedOptions = targetItems
    .filter((i) => !claimedSet.has(i.id))
    .map((i) => (isGreek ? i.el : i.en));

  const pollQuestion = isGreek
    ? `Ποιος φέρνει τι για «${eventTitle}»;`
    : `Who can bring what for “${eventTitle}”?`;

  const pollOptions =
    unclaimedOptions.length >= 2
      ? unclaimedOptions.slice(0, 5)
      : targetItems.map((i) => (isGreek ? i.el : i.en)).slice(0, 5);

  return {
    body: `${header}\n${lines.join('\n')}`,
    pollQuestion,
    pollOptions,
  };
}
