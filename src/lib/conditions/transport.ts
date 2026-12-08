import type { Event } from '../../types';
import { rainDelayMinutes } from './advice';
import { estimateTravel, trafficLevel, type TrafficLevel, type TravelEstimate } from './traffic';

export type ParkingDifficulty = 'easy' | 'moderate' | 'hard';

export interface ParkingAssessment {
  difficulty: ParkingDifficulty;
  /** Typical extra minutes needed to find a spot and walk to the entrance. */
  extraMinutes: number;
  labelEl: string;
  labelEn: string;
  noteEl: string;
  noteEn: string;
}

export type TransportChoiceMode = 'drive' | 'transit' | 'walk';

export interface TransportModeOption {
  mode: TransportChoiceMode;
  available: boolean;
  /** Door-to-door estimated minutes (for drive, includes parking hunt cushion). */
  minutes: number;
  /** Driving time on the road alone, excluding parking cushion. */
  roadMinutes?: number;
  km: number;
  recommended: boolean;
  noteEl: string;
  noteEn: string;
  directionsHref: string | null;
}

export interface TransportComparison {
  parking: ParkingAssessment;
  options: TransportModeOption[];
  recommendedMode: TransportChoiceMode;
  verdictEl: string;
  verdictEn: string;
  traffic: TrafficLevel;
  carpoolSuggested: boolean;
}

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const HARD_PARKING_PATTERN =
  /(?:κολωνακ|kolonaki|εξαρχει|exarch|θησει|thisio|thissio|ψυρρ|psyr|μοναστηρακ|monastiraki|πλακα|plaka|συνταγμ|syntagma|κεντρο|center|downtown|γκαζ|gazi|κεραμεικ|kerameikos|κουκακ|koukaki|παγκρατ|pangrati|πετραλων|petralona|κυψελ|kypseli|αμπελοκηπ|ampelokip|βικτωρι|victoria|νεος κοσμ|neos kosmos|bios|ακροπολ|acropolis|κυκλαδικ|cycladic)/;

const EASY_PARKING_PATTERN =
  /(?:παρνηθ|parnitha|υμηττ|hymettus|πεντελ|penteli|κπισν|snfcc|σνφ|snf|νιαρχ|niarchos|οακα|oaka|τριτση|tritsis|φλοισβ|flisvos|ελληνικ|elliniko|βουλιαγμεν|vouliagmeni|βαρκιζ|varkiza|μαραθων|marathon|λαυρι|lavrio|τατοι|tatoi|αιγιν|aegina|πεζοπορ|hiking|βουνο|mountain|μονοπατ|trail)/;

const REMOTE_NO_TRANSIT_PATTERN =
  /(?:παρνηθ|parnitha|υμηττ|hymettus|πεντελ|penteli|βουνο|mountain|μονοπατ|trailhead|αιγιν|aegina)/;

/**
 * Estimates parking difficulty and realistic search/walk cushion based on
 * the venue's neighborhood, venue type, and event time of day.
 */
export function assessVenueParking(event: Event, start: Date | null): ParkingAssessment {
  const blob = normalize(
    [event.locationArea, event.exactLocation, event.title, event.category, ...(event.tags ?? [])]
      .filter(Boolean)
      .join(' '),
  );

  const hour = start ? start.getHours() : 19;
  const isEveningPeak = hour >= 18 && hour <= 23;

  if (EASY_PARKING_PATTERN.test(blob)) {
    return {
      difficulty: 'easy',
      extraMinutes: 2,
      labelEl: 'Εύκολο πάρκινγκ',
      labelEn: 'Easy parking',
      noteEl: 'Χώρος στάθμευσης κοντά στην είσοδο',
      noteEn: 'Parking available near the spot',
    };
  }

  if (HARD_PARKING_PATTERN.test(blob)) {
    return {
      difficulty: 'hard',
      extraMinutes: isEveningPeak ? 14 : 10,
      labelEl: 'Δύσκολο πάρκινγκ',
      labelEn: 'Hard parking',
      noteEl: isEveningPeak
        ? 'Πυκνή ζώνη βράδυ — υπολόγισε +14′ ή ιδιωτικό πάρκινγκ'
        : 'Περιορισμένες θέσεις στο κέντρο (+10′)',
      noteEn: isEveningPeak
        ? 'Busy central evening — allow +14m or a garage'
        : 'Tight central street parking (+10m)',
    };
  }

  return {
    difficulty: 'moderate',
    extraMinutes: isEveningPeak ? 7 : 5,
    labelEl: 'Μέτριο πάρκινγκ',
    labelEn: 'Moderate parking',
    noteEl: isEveningPeak
      ? 'Λίγος χρόνος εύρεσης θέσης το βράδυ (+7′)'
      : 'Συνήθως βρίσκεται θέση σε 5′',
    noteEn: isEveningPeak
      ? 'Allow ~7m to find a spot in the evening'
      : 'Usually ~5m to park nearby',
  };
}

function buildDirectionsUrl(
  event: Event,
  mode: TransportChoiceMode,
  origin: { lat: number; lng: number } | null,
): string | null {
  if (typeof event.lat !== 'number' || typeof event.lng !== 'number') return null;
  const travelmode = mode === 'walk' ? 'walking' : mode === 'transit' ? 'transit' : 'driving';
  const originParam = origin ? `&origin=${origin.lat},${origin.lng}` : '';
  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${event.lat},${event.lng}&travelmode=${travelmode}`;
}

/**
 * Compares Drive (+ parking cushion), Public Transit (ΜΜΜ), and Walking
 * side-by-side from the user's rounded location to an event venue.
 */
export function compareTransportModes(opts: {
  event: Event;
  origin: { lat: number; lng: number } | null;
  travel: TravelEstimate | null;
  start: Date | null;
  wet?: boolean;
}): TransportComparison {
  const { event, origin, travel, start, wet = false } = opts;
  const parking = assessVenueParking(event, start);
  const dest =
    typeof event.lat === 'number' && typeof event.lng === 'number'
      ? { lat: event.lat, lng: event.lng }
      : null;

  const baseEstimate =
    travel ?? (origin && dest && start ? estimateTravel(origin, dest, start) : null);

  // If no user location yet, return parking-only assessment cleanly without fabricated minutes.
  if (!baseEstimate) {
    const recommendedMode: TransportChoiceMode =
      parking.difficulty === 'hard' ? 'transit' : 'drive';
    return {
      parking,
      options: [],
      recommendedMode,
      verdictEl:
        parking.difficulty === 'hard'
          ? `Δύσκολο πάρκινγκ (${event.locationArea || 'κέντρο'}) — προτίμησε ΜΜΜ αν βολεύει.`
          : parking.difficulty === 'easy'
            ? 'Εύκολη στάθμευση στην περιοχή — άνετη πρόσβαση με αυτοκίνητο.'
            : 'Μέτρια διαθεσιμότητα πάρκινγκ — άνοιξε τοποθεσία για σύγκριση χρόνων.',
      verdictEn:
        parking.difficulty === 'hard'
          ? `Tight parking (${event.locationArea || 'central'}) — public transit is often easier.`
          : parking.difficulty === 'easy'
            ? 'Easy parking nearby — straightforward drive.'
            : 'Moderate parking — enable location to compare exact times.',
      traffic: 'moderate',
      carpoolSuggested: false,
    };
  }

  const km = baseEstimate.km;
  const traffic = trafficLevel(baseEstimate.trafficFactor);
  const rainExtra = rainDelayMinutes(baseEstimate, wet);

  // 1. Driving (road time + rain + realistic parking hunt)
  const rawDriveRoad =
    baseEstimate.mode === 'drive'
      ? baseEstimate.minutes + rainExtra
      : Math.max(5, Math.round((km / 24) * 60 * baseEstimate.trafficFactor) + rainExtra);
  const driveTotal = rawDriveRoad + parking.extraMinutes;

  // 2. Public Transit (ΜΜΜ) — realistic urban speed + wait/transfer buffer; limited at remote trailheads
  const blob = normalize([event.locationArea, event.exactLocation, event.title].filter(Boolean).join(' '));
  const remoteNoTransit = REMOTE_NO_TRANSIT_PATTERN.test(blob);
  const transitMinutes = remoteNoTransit
    ? 0
    : Math.max(12, Math.round((km / 17.5) * 60 + 11));

  // 3. Walking (4.8 km/h average pace, shown as practical up to 5.5 km)
  const walkMinutes = Math.max(4, Math.round((km / 4.8) * 60));
  const walkPractical = km <= 5.5;

  // Objective recommended mode
  let recommendedMode: TransportChoiceMode = 'drive';
  let verdictEl = 'Άνετη πρόσβαση με αυτοκίνητο.';
  let verdictEn = 'Driving is the quickest option.';

  if (walkPractical && walkMinutes <= 22 && !wet) {
    recommendedMode = 'walk';
    verdictEl = `Περπάτημα — μόλις ${walkMinutes}′ χωρίς άγχος πάρκινγκ.`;
    verdictEn = `Walk — just ${walkMinutes}m door-to-door with zero parking hassle.`;
  } else if (
    !remoteNoTransit &&
    parking.difficulty === 'hard' &&
    transitMinutes <= driveTotal + 12
  ) {
    recommendedMode = 'transit';
    verdictEl = `Προτίμησε ΜΜΜ — δύσκολο πάρκινγκ (+${parking.extraMinutes}′ με αυτοκίνητο).`;
    verdictEn = `Take transit — hard parking adds ~${parking.extraMinutes}m by car.`;
  } else if (
    !remoteNoTransit &&
    traffic === 'heavy' &&
    transitMinutes + 4 < driveTotal
  ) {
    recommendedMode = 'transit';
    verdictEl = `Πιο γρήγορα με ΜΜΜ (~${transitMinutes}′) λόγω αυξημένης κίνησης.`;
    verdictEn = `Transit is faster (~${transitMinutes}m) during heavy road traffic.`;
  } else if (parking.difficulty === 'easy') {
    recommendedMode = 'drive';
    verdictEl = `Αυτοκίνητο (~${driveTotal}′) με εύκολο πάρκινγκ στην περιοχή.`;
    verdictEn = `Drive (~${driveTotal}m) with easy parking near the venue.`;
  } else {
    recommendedMode = 'drive';
    verdictEl = `Αυτοκίνητο (~${driveTotal}′ μαζί με ~${parking.extraMinutes}′ πάρκινγκ).`;
    verdictEn = `Drive (~${driveTotal}m including ~${parking.extraMinutes}m to park).`;
  }

  const options: TransportModeOption[] = [
    {
      mode: 'drive',
      available: true,
      minutes: driveTotal,
      roadMinutes: rawDriveRoad,
      km,
      recommended: recommendedMode === 'drive',
      noteEl: `+${parking.extraMinutes}′ πάρκινγκ`,
      noteEn: `+${parking.extraMinutes}m parking`,
      directionsHref: buildDirectionsUrl(event, 'drive', origin),
    },
    {
      mode: 'transit',
      available: !remoteNoTransit,
      minutes: transitMinutes,
      km,
      recommended: recommendedMode === 'transit',
      noteEl: remoteNoTransit ? 'Περιορισμένη πρόσβαση' : 'Μετρό / Λεωφορείο',
      noteEn: remoteNoTransit ? 'Limited access' : 'Metro / Bus',
      directionsHref: remoteNoTransit ? null : buildDirectionsUrl(event, 'transit', origin),
    },
    {
      mode: 'walk',
      available: walkPractical,
      minutes: walkMinutes,
      km,
      recommended: recommendedMode === 'walk',
      noteEl: walkPractical ? 'Χωρίς πάρκινγκ' : `${km.toFixed(1)} km (μακριά)`,
      noteEn: walkPractical ? 'Zero parking' : `${km.toFixed(1)} km (far)`,
      directionsHref: walkPractical ? buildDirectionsUrl(event, 'walk', origin) : null,
    },
  ];

  return {
    parking,
    options,
    recommendedMode,
    verdictEl,
    verdictEn,
    traffic,
    carpoolSuggested: recommendedMode === 'drive' && km >= 5,
  };
}

/**
 * Picks the single most useful non-car alternative (Walk when short & practical,
 * otherwise Public Transit when available) for compact inline display beside driving time.
 */
export function pickNonCarAlternative(
  comparison: TransportComparison,
): TransportModeOption | null {
  const walk = comparison.options.find((o) => o.mode === 'walk' && o.available);
  if (walk && walk.minutes <= 25) return walk;
  const transit = comparison.options.find((o) => o.mode === 'transit' && o.available);
  if (transit) return transit;
  return walk ?? null;
}

