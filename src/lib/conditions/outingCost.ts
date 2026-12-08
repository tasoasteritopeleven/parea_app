import type { Event, Group, User } from '../../types';
import { getEventCarpoolOffers } from './carpool';
import { type TrafficLevel, type TravelEstimate } from './traffic';
import { compareTransportModes } from './transport';

export type TransportCostBasis = 'auto' | 'walk' | 'transit' | 'drive' | 'carpool';
export type ResolvedCommuteMode = 'walk' | 'transit' | 'drive' | 'carpool';
export type OutingCostTier = 'free_or_tiny' | 'budget' | 'moderate' | 'premium';

export interface CostLineItem {
  id: 'ticket' | 'commute' | 'venue';
  labelEl: string;
  labelEn: string;
  detailEl: string;
  detailEn: string;
  min: number;
  max: number;
  included?: boolean;
}

export interface OutingCostBreakdown {
  ticketEur: number;
  groupDiscountPercent: number | null;
  groupDiscountMinSize: number | null;
  groupDiscountTicketEur: number | null;
  commuteMode: ResolvedCommuteMode;
  availableCommuteModes: ResolvedCommuteMode[];
  parkingFeePossible: boolean;
  traffic: TrafficLevel;
  ticket: CostLineItem;
  commute: CostLineItem;
  venueSpend: CostLineItem;
  items: CostLineItem[];
  totalMin: number;
  totalMax: number;
  totalMid: number;
  tier: OutingCostTier;
}

const normalizeText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const REMOTE_NO_TRANSIT_PATTERN =
  /(?:παρνηθ|parnitha|υμηττ|hymettus|πεντελ|penteli|βουνο|mountain|μονοπατ|trailhead|αιγιν|aegina)/;

/** Formats an integer euro range concisely (`Δωρεάν` / `Free`, `€15`, `€0–4`, `~€12–18`). */
export function formatEuroRange(min: number, max: number, isGreek: boolean): string {
  const lo = Math.max(0, Math.round(min));
  const hi = Math.max(lo, Math.round(max));
  if (hi === 0) return isGreek ? 'Δωρεάν' : 'Free';
  if (lo === hi) return `€${lo}`;
  if (lo === 0) return `€0–${hi}`;
  return `~€${lo}–${hi}`;
}

function inferVenueSpend(event: Event): CostLineItem {
  const blob = normalizeText(
    [event.category, event.title, event.description, ...(event.tags ?? [])].filter(Boolean).join(' '),
  );

  // 1. Check perks already explicitly included in the event ticket / free meetup
  const hasIncludedComplimentaryDrink =
    /(?:\bcomplimentary\b.*\bdrink\b|κερασμενο ποτο|περιλαμβανει ποτο)/.test(blob);
  const hasIncludedFoodOrMeal =
    /(?:\b(?:free pizza|eat your creations|lunch included|dinner included|breakfast included)\b|snacks,\s*drinks[^.]*included|δωρεαν πιτσα|περιλαμβανει φαγητ|περιλαμβανει γευμα)/.test(
      blob,
    );
  const hasCheeseWinePairing =
    /(?:\bcheese pairing included\b|\bwine tasting\b|οινογευσι)/.test(blob) &&
    /\bincluded\b|περιλαμβαν/.test(blob);

  if (hasIncludedFoodOrMeal) {
    return {
      id: 'venue',
      labelEl: 'Στον χώρο',
      labelEn: 'At venue',
      detailEl: 'Φαγητό & ποτό περιλαμβάνονται',
      detailEn: 'Food & drinks included',
      min: 0,
      max: 0,
      included: true,
    };
  }

  if (hasCheeseWinePairing) {
    return {
      id: 'venue',
      labelEl: 'Στον χώρο',
      labelEn: 'At venue',
      detailEl: 'Περιλαμβάνεται γευσιγνωσία (προαιρ. εξτρά ποτήρι)',
      detailEn: 'Pairing included (optional extra glass)',
      min: 0,
      max: 6,
      included: true,
    };
  }

  if (hasIncludedComplimentaryDrink) {
    return {
      id: 'venue',
      labelEl: 'Στον χώρο',
      labelEn: 'At venue',
      detailEl: '1ο ποτό κερασμένο (προαιρ. 2ο)',
      detailEn: '1st drink included (optional 2nd)',
      min: 0,
      max: 8,
      included: true,
    };
  }

  // 2. Street food / culinary fairs where entry fee does not cover portions
  if (/(?:\bstreet food\b|\bfood festival\b|\bfood market\b|φαγητο|γευσιγνωσ)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Φαγητό & ποτό',
      labelEn: 'Food & drink',
      detailEl: 'Μερίδες & αναψυκτικό στον χώρο',
      detailEn: 'Street food plates & drink',
      min: 10,
      max: 18,
    };
  }

  // 3. Jazz / dinner club / wine bar / cocktail / nightlife
  if (/(?:\bjazz\b|\bdinner\b|\bwine\b|\bcocktail\b|\bnightlife\b|\bclub\b|\bbar\b|κρασ|κοκτειλ|μπαρ)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Ποτό / σνακ',
      labelEn: 'Drinks / bite',
      detailEl: 'Ποτό ή συνοδευτικό στο μαγαζί',
      detailEn: 'Drink or light bite at venue',
      min: 8,
      max: 16,
    };
  }

  // 4. Long music festivals / concerts
  if (/(?:\b(?:festival|concert|electronic|techno|live music)\b|φεστιβαλ|συναυλ)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Ποτό & σνακ',
      labelEn: 'Drinks & snacks',
      detailEl: 'Νερό, ποτό ή σνακ στον χώρο',
      detailEn: 'Drinks, water or snack inside',
      min: 6,
      max: 14,
    };
  }

  // 5. Cinema / theater / stand-up comedy
  if (/(?:\b(?:cinema|movie|film)\b|σινεμ|κινηματογραφ)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Αναψυκτικό / σνακ',
      labelEn: 'Snack / drink',
      detailEl: 'Ποπ κορν ή αναψυκτικό',
      detailEn: 'Popcorn or drink',
      min: 3,
      max: 7,
    };
  }
  if (/(?:\b(?:stand-up|comedy|theater|theatre|opera|ballet)\b|θεατρ|κωμωδ)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Ποτό / καφές',
      labelEn: 'Drink / coffee',
      detailEl: 'Ποτό στο διάλειμμα ή μετά',
      detailEn: 'Intermission drink or coffee',
      min: 5,
      max: 10,
    };
  }

  // 6. Café meetups / board games / language exchange / book club / escape room
  if (
    /(?:\b(?:board game|board games|language exchange|book club|trivia|cafe|coffee|brunch|escape room)\b|επιτραπεζ|καφε|βιβλι|ανταλλαγη γλωσσ)/.test(
      blob,
    )
  ) {
    return {
      id: 'venue',
      labelEl: 'Καφές / ποτό',
      labelEn: 'Coffee / drink',
      detailEl: 'Καφές ή ποτό κατά τη συνάντηση',
      detailEn: 'Coffee or drink during meetup',
      min: 4,
      max: 8,
    };
  }

  // 7. Picnic in a park
  if (/(?:\bpicnic\b|πικνικ|πικ νικ)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Σνακ & ποτά',
      labelEn: 'Picnic snacks',
      detailEl: 'Κρύο ποτό ή σνακ για το πικνίκ',
      detailEn: 'Drinks or snacks to share',
      min: 4,
      max: 9,
    };
  }

  // 8. Hiking / beach / day-trip outdoor
  if (/(?:\b(?:hiking|hike|trail|mountain|beach|swim|sailing|kayak|daytrip|day trip)\b|πεζοπορ|παραλι|βουνο)/.test(blob)) {
    return {
      id: 'venue',
      labelEl: 'Νερό / σνακ',
      labelEn: 'Water / snack',
      detailEl: 'Νερό, καφές ή ελαφρύ σνακ',
      detailEn: 'Water, coffee or trail snack',
      min: 2,
      max: 6,
    };
  }

  // 9. Yoga / running / walking / photo walk / museum / volunteer cleanup
  if (
    /(?:\b(?:yoga|pilates|run|running|marathon|volunteer|cleanup|walk|walking|photography|museum|art|gallery|workshop|meetup)\b|γιογκα|τρεξιμ|εθελοντ|καθαρισμ|περπατημ|φωτογραφ|μουσει|εκθεσ)/.test(
      blob,
    )
  ) {
    return {
      id: 'venue',
      labelEl: 'Νερό / καφές',
      labelEn: 'Water / coffee',
      detailEl: 'Προαιρετικός καφές ή νερό',
      detailEn: 'Optional coffee or water',
      min: 0,
      max: 4,
    };
  }

  return {
    id: 'venue',
    labelEl: 'Καφές / αναψυκτικό',
    labelEn: 'Coffee / drink',
    detailEl: 'Ενδεικτικός καφές ή ποτό',
    detailEn: 'Typical coffee or drink',
    min: 3,
    max: 7,
  };
}

/**
 * Estimates the real total outing cost per person (ticket + round-trip commute/parking +
 * realistic venue coffee/food/drinks), factoring in included perks and group carpooling.
 */
export function estimateOutingCost(opts: {
  event: Event;
  travel?: TravelEstimate | null;
  origin?: { lat: number; lng: number } | null;
  start?: Date | null;
  groups?: Group[];
  users?: User[];
  selfUserId?: string | null;
  modeOverride?: TransportCostBasis;
  includeOptionalVenueSpend?: boolean;
}): OutingCostBreakdown {
  const {
    event,
    travel = null,
    origin = null,
    start = null,
    groups = [],
    users = [],
    selfUserId = null,
    modeOverride = 'auto',
    includeOptionalVenueSpend = true,
  } = opts;

  const ticketEur = event.isPaid ? Math.max(0, Math.round((Number(event.price) || 0) * 10) / 10) : 0;
  const ticketRounded = Math.round(ticketEur);
  const groupDiscountPercent = event.groupDiscount?.percentage ?? null;
  const groupDiscountMinSize = event.groupDiscount?.minSize ?? null;
  const groupDiscountTicketEur =
    ticketEur > 0 && groupDiscountPercent
      ? Math.round(ticketEur * (1 - groupDiscountPercent / 100) * 10) / 10
      : null;

  const modeCmp = compareTransportModes({ event, origin, travel, start });
  const carpoolOffers = getEventCarpoolOffers({ event, groups, users, selfUserId });
  const isCarpoolRider = Boolean(selfUserId && carpoolOffers.some((o) => o.riderIds.includes(selfUserId)));
  const blob = normalizeText([event.locationArea, event.exactLocation, event.title].filter(Boolean).join(' '));
  const remoteNoTransit = REMOTE_NO_TRANSIT_PATTERN.test(blob);

  const availableSet = new Set<ResolvedCommuteMode>(['drive']);
  if (modeCmp.options.length > 0) {
    if (modeCmp.options.find((o) => o.mode === 'transit')?.available) availableSet.add('transit');
    if (modeCmp.options.find((o) => o.mode === 'walk')?.available) availableSet.add('walk');
  } else if (!remoteNoTransit) {
    availableSet.add('transit');
  }
  if (carpoolOffers.length > 0 || modeCmp.carpoolSuggested || modeCmp.parking.difficulty === 'easy') {
    availableSet.add('carpool');
  }

  const orderedModes: ResolvedCommuteMode[] = (['transit', 'walk', 'drive', 'carpool'] as ResolvedCommuteMode[]).filter(
    (m) => availableSet.has(m),
  );

  let commuteMode: ResolvedCommuteMode;
  if (modeOverride !== 'auto' && availableSet.has(modeOverride)) {
    commuteMode = modeOverride;
  } else if (isCarpoolRider && availableSet.has('carpool')) {
    commuteMode = 'carpool';
  } else if (modeCmp.options.length > 0) {
    commuteMode = modeCmp.recommendedMode;
  } else if (remoteNoTransit) {
    commuteMode = 'drive';
  } else {
    commuteMode = 'transit';
  }

  const km = travel?.km ?? modeCmp.options.find((o) => o.mode === 'drive')?.km ?? null;
  const fuelMin = km !== null ? Math.max(1, Math.floor(km * 2 * 0.12)) : remoteNoTransit ? 5 : 2;
  const fuelMax = km !== null ? Math.max(fuelMin + 1, Math.ceil(km * 2 * 0.16)) : remoteNoTransit ? 8 : 4;
  const parkingMax =
    modeCmp.parking.difficulty === 'hard' ? 8 : modeCmp.parking.difficulty === 'moderate' ? 3 : 0;

  let commute: CostLineItem;
  if (commuteMode === 'walk') {
    commute = {
      id: 'commute',
      labelEl: 'Μετακίνηση',
      labelEn: 'Commute',
      detailEl: 'Περπάτημα (πήγαινε-έλα)',
      detailEn: 'On foot (round-trip)',
      min: 0,
      max: 0,
    };
  } else if (commuteMode === 'transit') {
    commute = {
      id: 'commute',
      labelEl: 'Μετακίνηση (ΜΜΜ)',
      labelEn: 'Transit (round-trip)',
      detailEl: 'Εισιτήριο ΜΜΜ πήγαινε-έλα',
      detailEn: 'Round-trip metro / bus fare',
      min: 2,
      max: 3,
    };
  } else if (commuteMode === 'carpool') {
    const splitMin = Math.max(1, Math.round(fuelMin / 3));
    const splitMax = Math.max(splitMin + 1, Math.round((fuelMax + parkingMax) / 2));
    commute = {
      id: 'commute',
      labelEl: 'Carpool παρέας',
      labelEn: 'Shared carpool',
      detailEl:
        carpoolOffers.length > 0
          ? `Μοιρασμένα καύσιμα (${carpoolOffers[0].driverName})`
          : 'Μοιρασμένα καύσιμα διαδρομής',
      detailEn:
        carpoolOffers.length > 0
          ? `Shared fuel with ${carpoolOffers[0].driverName}`
          : 'Shared ride fuel split',
      min: splitMin,
      max: splitMax,
    };
  } else {
    commute = {
      id: 'commute',
      labelEl: 'Αυτοκίνητο',
      labelEn: 'Driving',
      detailEl:
        parkingMax > 0
          ? modeCmp.parking.difficulty === 'hard'
            ? 'Καύσιμα + πιθανό πάρκινγκ'
            : 'Καύσιμα + στάθμευση'
          : 'Καύσιμα πήγαινε-έλα (δωρεάν πάρκινγκ)',
      detailEn:
        parkingMax > 0
          ? modeCmp.parking.difficulty === 'hard'
            ? 'Round-trip fuel + garage parking'
            : 'Round-trip fuel + parking'
          : 'Round-trip fuel (free parking)',
      min: fuelMin,
      max: fuelMax + parkingMax,
    };
  }

  const ticket: CostLineItem = {
    id: 'ticket',
    labelEl: 'Είσοδος / εισιτήριο',
    labelEn: 'Ticket / entry',
    detailEl: ticketEur === 0 ? 'Δωρεάν συμμετοχή' : 'Τιμή εισόδου εκδήλωσης',
    detailEn: ticketEur === 0 ? 'Free admission' : 'Event admission price',
    min: ticketRounded,
    max: ticketRounded,
  };

  const inferredVenue = inferVenueSpend(event);
  const venueSpend: CostLineItem = includeOptionalVenueSpend
    ? inferredVenue
    : {
        ...inferredVenue,
        min: 0,
        max: 0,
        detailEl: inferredVenue.included
          ? inferredVenue.detailEl
          : 'Εξαιρέθηκαν προαιρετικά έξοδα',
        detailEn: inferredVenue.included
          ? inferredVenue.detailEn
          : 'Optional extras excluded',
      };

  const totalMin = ticket.min + commute.min + venueSpend.min;
  const totalMax = ticket.max + commute.max + venueSpend.max;
  const totalMid = Math.round(((totalMin + totalMax) / 2) * 10) / 10;

  const tier: OutingCostTier =
    totalMid <= 8
      ? 'free_or_tiny'
      : totalMid <= 20
        ? 'budget'
        : totalMid <= 40
          ? 'moderate'
          : 'premium';

  return {
    ticketEur,
    groupDiscountPercent,
    groupDiscountMinSize,
    groupDiscountTicketEur,
    commuteMode,
    availableCommuteModes: orderedModes,
    parkingFeePossible: commuteMode === 'drive' && parkingMax > 0,
    traffic: modeCmp.traffic,
    ticket,
    commute,
    venueSpend,
    items: [ticket, commute, venueSpend],
    totalMin,
    totalMax,
    totalMid,
    tier,
  };
}

/**
 * Computes realistic combined outing spend across multiple chronological combo stops,
 * avoiding triple-counting separate return home commutes on single-day chains.
 */
export function estimateComboOutingCost(opts: {
  events: Event[];
  legTravels: Array<TravelEstimate | null>;
}): {
  ticketsTotalEur: number;
  totalMin: number;
  totalMax: number;
} {
  const { events, legTravels } = opts;
  if (events.length === 0) return { ticketsTotalEur: 0, totalMin: 0, totalMax: 0 };

  let ticketsTotalEur = 0;
  let venueMin = 0;
  let venueMax = 0;

  for (const ev of events) {
    const ticket = ev.isPaid ? Math.max(0, Math.round(Number(ev.price) || 0)) : 0;
    ticketsTotalEur += ticket;
    const venue = inferVenueSpend(ev);
    venueMin += venue.min;
    venueMax += venue.max;
  }

  // Commute for a single day combo: baseline €2–3 home-and-back transit + modest extra for non-walkable legs
  const nonWalkLegs = legTravels.filter((t) => t && t.mode !== 'walk').length;
  const anyRemote = events.some((ev) =>
    REMOTE_NO_TRANSIT_PATTERN.test(normalizeText([ev.locationArea, ev.title].filter(Boolean).join(' '))),
  );
  const transitMin = anyRemote ? 5 : events.length >= 2 ? 2 : 0;
  const transitMax = (anyRemote ? 8 : 3) + Math.min(4, nonWalkLegs * 2);

  return {
    ticketsTotalEur,
    totalMin: ticketsTotalEur + transitMin + venueMin,
    totalMax: ticketsTotalEur + transitMax + venueMax,
  };
}
