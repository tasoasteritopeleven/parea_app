import { describe, expect, it } from 'vitest';
import {
  applySlashSelection,
  buildDatePollFromEvent,
  buildMultiEventSmartRef,
  buildPlanBSmartRef,
  buildSmartRefForEventAspect,
  computeSmartRefSnapshot,
  detectSlashQuery,
  detectSmartNudge,
  encodeSmartRefToken,
  parseRichSegments,
  stripSmartRefMarkup,
} from './smartLinks';
import { planLocal, type LocalEngineContext } from '../ai/localEngine';
import type { Event, Group, User } from '../types';
import type { Forecast } from './conditions/weather';
import type { ChatSmartRefKind } from '../types/chat';

const SELF_USER: User = {
  id: 'u1',
  name: 'Alex',
  ageRange: '25-34',
  city: 'Athens',
  interests: ['Music', 'Hiking', 'Photography'],
  trustTier: '2_confirmed',
  reliabilityScore: 95,
  badges: [],
  emailVerified: true,
  phoneVerified: true,
  paymentVerified: true,
  idVerified: false,
  isOrganizer: false,
};

const FUTURE_DATE = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

const EVENT_OUTDOOR: Event = {
  id: 'ev1',
  title: 'Photography Walk: Hidden Athens',
  category: 'Photography',
  description: 'Walk through Psyrri alleys with small-group prompts.',
  date: FUTURE_DATE,
  time: '17:00',
  duration: '2h',
  locationArea: 'Psyrri, Athens',
  exactLocation: 'Plateia Iroon',
  lat: 37.9781,
  lng: 23.7245,
  isPaid: false,
  price: 0,
  organizerId: 'u2',
  safetyLevel: 'low',
  minTrustTierAccess: '1_explorer',
  maxParticipants: 8,
  tags: ['outdoor', 'walk'],
};

const EVENT_INDOOR: Event = {
  id: 'ev2',
  title: 'Specialty Coffee Tasting Workshop',
  category: 'Food & Drinks',
  description: 'Indoor tasting bar session in Koukaki.',
  date: FUTURE_DATE,
  time: '19:30',
  duration: '2h',
  locationArea: 'Koukaki, Athens',
  exactLocation: 'Veikou 42',
  lat: 37.9642,
  lng: 23.7231,
  isPaid: true,
  price: 14,
  organizerId: 'u3',
  safetyLevel: 'low',
  minTrustTierAccess: '1_explorer',
  maxParticipants: 6,
  tags: ['indoor', 'workshop'],
};

const GROUPS: Group[] = [
  {
    id: 'g1',
    eventId: 'ev1',
    members: ['u1', 'u2'],
    pendingMembers: [],
    targetSize: 6,
    status: 'confirmed',
    discountUnlocked: false,
    meetingPoint: 'Plateia Iroon',
  },
];

const FORECAST: Forecast = {
  lat: 37.9781,
  lng: 23.7245,
  fetchedAt: Date.now(),
  current: {
    time: `${FUTURE_DATE}T17:00`,
    tempC: 18,
    feelsC: 17,
    rainChance: 15,
    rainMm: 0,
    code: 2,
    windKmh: 12,
    isDay: true,
  },
  hours: [
    {
      time: `${FUTURE_DATE}T17:00`,
      tempC: 18,
      feelsC: 17,
      rainChance: 15,
      rainMm: 0,
      code: 2,
      windKmh: 12,
      isDay: true,
    },
  ],
  days: [
    {
      date: FUTURE_DATE,
      code: 2,
      maxC: 21,
      minC: 12,
      rainChance: 15,
    },
  ],
};

describe('smartLinks slash trigger & token parsing', () => {
  it('detects `/` at start or after space while ignoring URLs and dates', () => {
    expect(detectSlashQuery('/καιρ')).toEqual({ query: 'καιρ', startIndex: 0, endIndex: 5 });
    expect(detectSlashQuery('Δες /cost')).toEqual({ query: 'cost', startIndex: 4, endIndex: 9 });
    expect(detectSlashQuery('https://example.com/path')).toBeNull();
    expect(detectSlashQuery('ραντεβού 12/05')).toBeNull();
    expect(detectSlashQuery('φύγε 18/05 στις 19:00', 11)).toBeNull();
  });

  it('applies slash selection cleanly into text and restores remainder', () => {
    const ref = buildSmartRefForEventAspect(EVENT_OUTDOOR, 'conditions_weather');
    const token = encodeSmartRefToken(ref, true);
    const match = detectSlashQuery('Τσέκαρε /καιρ παρακαλώ', 13);
    const { nextText } = applySlashSelection('Τσέκαρε /καιρ παρακαλώ', match, token);
    expect(nextText).toContain(token);
    expect(nextText).toContain('παρακαλώ');
    expect(stripSmartRefMarkup(nextText)).toBe(`Τσέκαρε ${ref.labelEl} παρακαλώ`);
  });

  it('parses mixed @mentions, #tags, and [[ref:...]] tokens without raw markup leakage', () => {
    const ref = buildSmartRefForEventAspect(EVENT_OUTDOOR, 'conditions_cost');
    const token = encodeSmartRefToken(ref, true);
    const text = `Ρίξε μια ματιά @alex στο ${token} #athens`;
    const segs = parseRichSegments(text, [ref]);
    expect(segs.some((s) => s.type === 'mention' && s.value === '@alex')).toBe(true);
    expect(segs.some((s) => s.type === 'tag' && s.value === '#athens')).toBe(true);
    const refSeg = segs.find((s) => s.type === 'ref');
    expect(refSeg?.smartRef?.id).toBe(ref.id);
    expect(refSeg?.label).toBe(ref.labelEl);
  });
});

describe('smartLinks contextual nudge detection', () => {
  it('detects context nudges in Greek & English and respects already attached kinds', () => {
    const nudge = detectSmartNudge('Τι παίζει με το πάρκινγκ στο Ψυρρή;', true);
    expect(nudge?.kind).toBe('conditions_transport');

    const skip = detectSmartNudge('Τι παίζει με το πάρκινγκ;', true, new Set<ChatSmartRefKind>(['conditions_transport']));
    expect(skip).toBeNull();

    const noContextConditions = detectSmartNudge('Θα βρέξει άραγε;', false);
    expect(noContextConditions).toBeNull();

    const noContextCompare = detectSmartNudge('Να κάνουμε σύγκριση;', false);
    expect(noContextCompare?.kind).toBe('compare');
  });
});

describe('smartLinks live snapshot hydration & date polls', () => {
  it('hydrates all major widget SmartRef kinds with privacy-safe route handling', () => {
    const origin = { lat: 37.9838, lng: 23.7275 };
    const kinds: ChatSmartRefKind[] = [
      'conditions_card',
      'conditions_weather',
      'conditions_traffic',
      'conditions_route',
      'conditions_transport',
      'conditions_cost',
      'conditions_checklist',
      'conditions_vibe',
      'conditions_attendance',
      'conditions_dates',
    ];

    for (const kind of kinds) {
      const ref = buildSmartRefForEventAspect(EVENT_OUTDOOR, kind);
      const snap = computeSmartRefSnapshot({
        ref,
        events: [EVENT_OUTDOOR, EVENT_INDOOR],
        groups: GROUPS,
        users: [SELF_USER],
        selfUser: SELF_USER,
        forecast: FORECAST,
        origin,
        travel: null,
        isGreek: true,
      });
      expect(snap.title.length).toBeGreaterThan(2);
      expect(snap.headline.length).toBeGreaterThan(2);
      expect(snap.deepLinkTarget?.eventId).toBe('ev1');

      if (kind === 'conditions_route') {
        expect(snap.secondaryAction?.type).toBe('maps');
        expect(snap.secondaryAction?.href).toContain('destination=37.9781,23.7245');
        // Never leak sender GPS coordinates inside the stored ChatSmartRef object itself
        expect(JSON.stringify(ref)).not.toContain('37.9838');
      }
      if (kind === 'conditions_dates') {
        expect(snap.secondaryAction?.type).toBe('create_poll');
      }
    }
  });

  it('hydrates compare, day_combo, and plan_b cards', () => {
    const compareRef = buildMultiEventSmartRef([EVENT_OUTDOOR, EVENT_INDOOR], 'compare');
    const compareSnap = computeSmartRefSnapshot({
      ref: compareRef,
      events: [EVENT_OUTDOOR, EVENT_INDOOR],
      groups: GROUPS,
      users: [SELF_USER],
      selfUser: SELF_USER,
      forecast: FORECAST,
      origin: null,
      travel: null,
      isGreek: false,
    });
    expect(compareSnap.deepLinkTarget?.multiTab).toBe('compare');
    expect(compareSnap.deepLinkTarget?.compareIds).toEqual(['ev1', 'ev2']);

    const comboRef = buildMultiEventSmartRef([EVENT_OUTDOOR, EVENT_INDOOR], 'day_combo');
    const comboSnap = computeSmartRefSnapshot({
      ref: comboRef,
      events: [EVENT_OUTDOOR, EVENT_INDOOR],
      groups: GROUPS,
      users: [SELF_USER],
      selfUser: SELF_USER,
      forecast: FORECAST,
      origin: null,
      travel: null,
      isGreek: true,
    });
    expect(comboSnap.deepLinkTarget?.multiTab).toBe('combo');

    const planBRef = buildPlanBSmartRef(EVENT_OUTDOOR, [EVENT_INDOOR]);
    const planBSnap = computeSmartRefSnapshot({
      ref: planBRef,
      events: [EVENT_OUTDOOR, EVENT_INDOOR],
      groups: GROUPS,
      users: [SELF_USER],
      selfUser: SELF_USER,
      forecast: FORECAST,
      origin: null,
      travel: null,
      isGreek: true,
    });
    expect(planBSnap.deepLinkTarget?.planB).toBe(true);
  });

  it('builds a bilingual alternative date ChatPoll with options', () => {
    const built = buildDatePollFromEvent({
      event: EVENT_OUTDOOR,
      forecast: FORECAST,
      isGreek: true,
    });
    expect(built.poll.options.length).toBeGreaterThanOrEqual(3);
    expect(built.poll.question).toContain(EVENT_OUTDOOR.title);
  });
});

describe('Nakamas AI localEngine SmartRef intents', () => {
  const ctx: LocalEngineContext = {
    isAdmin: false,
    areas: ['Psyrri, Athens', 'Koukaki, Athens'],
    userNames: ['Alex'],
    lastEventIds: ['ev1', 'ev2'],
    currentEventId: 'ev1',
  };

  it('routes slash widget commands and natural language questions to inspect_widget_ref', () => {
    const p1 = planLocal('/καιρος', ctx);
    expect(p1.calls[0]).toMatchObject({
      name: 'inspect_widget_ref',
      args: { kind: 'conditions_weather', event: 'ev1' },
    });

    const p2 = planLocal('Πόσο είναι το συνολικό κόστος;', ctx);
    expect(p2.calls[0]).toMatchObject({
      name: 'inspect_widget_ref',
      args: { kind: 'conditions_cost', event: 'ev1' },
    });

    const p3 = planLocal('Άνοιξε τη σύγκριση', ctx);
    expect(p3.calls[0]).toMatchObject({
      name: 'inspect_widget_ref',
      args: { kind: 'compare', openWidget: true },
    });
  });

  it('falls back to attachedRefs when the user submits a SmartRef without extra keywords', () => {
    const attached = buildSmartRefForEventAspect(EVENT_INDOOR, 'conditions_transport');
    const p = planLocal(encodeSmartRefToken(attached, true), {
      ...ctx,
      attachedRefs: [attached],
    });
    expect(p.calls[0]).toMatchObject({
      name: 'inspect_widget_ref',
      args: { kind: 'conditions_transport', event: 'ev2' },
    });
  });
});
