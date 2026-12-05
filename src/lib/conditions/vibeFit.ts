import type { Event, Group } from '../../types';
import type { VibeProfile } from '../../types/outings';

export type SocialEnergyLevel = 1 | 2 | 3; // 1 chill · 2 lively social · 3 loud / big crowd
export type PhysicalEffortLevel = 1 | 2 | 3; // 1 relaxed/seated · 2 light movement · 3 active/demanding
export type SoloFriendliness = 'ideal' | 'easy' | 'better_with_group';

export interface EventVibeEnergy {
  socialLevel: SocialEnergyLevel;
  socialLabelEl: string;
  socialLabelEn: string;
  crowdNoteEl: string;
  crowdNoteEn: string;
  soloFit: SoloFriendliness;
  soloLabelEl: string;
  soloLabelEn: string;
  physicalLevel: PhysicalEffortLevel;
  physicalLabelEl: string;
  physicalLabelEn: string;
  /** Short 1-line summary for compact comparison cells. */
  summaryEl: string;
  summaryEn: string;
}

export interface PersonalVibeMatch {
  fit: 'great' | 'good' | 'stretch';
  labelEl: string;
  labelEn: string;
}

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const LOUD_HIGH_ENERGY_PATTERN =
  /(?:concert|live music|συναυλ|club|dj|party|παρτι|nightlife|festival|φεστιβαλ|rave|bar crawl|rock|techno|μπουζουκ)/;

const CHILL_CONVERSATION_PATTERN =
  /(?:coffee|καφε|book|βιβλ|board|επιτραπεζ|cinema|σινεμα|movie|ταινι|museum|μουσει|gallery|εκθεσ|dinner|δειπν|wine|κρασ|brunch|tea|meditation|διαλογισμ|jazz|acoustic|ακουστικ|θεατρ|theater|theatre)/;

const HIGH_PHYSICAL_PATTERN =
  /(?:hiking|hike|πεζοπορ|mountain|βουνο|μονοπατ|trail|running|τρεξιμ|marathon|padel|tennis|football|ποδοσφαιρ|basketball|μπασκετ|volleyball|βολεϊ|cycling|ποδηλατ|climb|αναρριχ|kayak|swim|κολυμπ|bootcamp|crossfit|fitness)/;

const MODERATE_PHYSICAL_PATTERN =
  /(?:walk|βολτα|περιπατ|yoga|γιογκα|pilates|πιλατες|dance|χορ|photo|φωτογραφ|picnic|πικνικ|park|παρκο|beach|παραλι|bowling|μπουλινγκ|escape|tour|ξεναγ|εκδρομ|daytrip)/;

const SOLO_IDEAL_PATTERN =
  /(?:workshop|εργαστηρ|board|επιτραπεζ|book|βιβλ|coffee|καφε|hiking|πεζοπορ|yoga|γιογκα|pilates|πιλατες|walk|βολτα|photo|φωτογραφ|cooking|μαγειρικ|pottery|κεραμικ|language|γλωσσ|study|tour|ξεναγ)/;

/**
 * Infers an objective, transparent Vibe & Energy profile from real event data:
 * social intensity / crowd scale, solo/first-timer friendliness, and physical effort.
 */
export function inferEventVibeEnergy(event: Event, groups: Group[] = []): EventVibeEnergy {
  const blob = normalize(
    [event.category, event.title, event.description, ...(event.tags ?? [])]
      .filter(Boolean)
      .join(' '),
  );

  const activeGroups = groups.filter((g) => g.eventId === event.id && g.status !== 'cancelled');
  const typicalGroupSize =
    activeGroups.length > 0
      ? Math.round(
          activeGroups.reduce((sum, g) => sum + (g.targetSize || g.members.length || 4), 0) /
            activeGroups.length,
        )
      : null;

  const cap = event.maxParticipants || 0;
  const isSmallCap = (cap > 0 && cap <= 10) || event.kind === 'mini_outing' || event.series === 'nakamas_nights';
  const isBigCrowd = cap >= 40;

  // 1. Social intensity & crowd atmosphere
  let socialLevel: SocialEnergyLevel = 2;
  if (LOUD_HIGH_ENERGY_PATTERN.test(blob) || (isBigCrowd && !CHILL_CONVERSATION_PATTERN.test(blob))) {
    socialLevel = 3;
  } else if (CHILL_CONVERSATION_PATTERN.test(blob) || isSmallCap) {
    socialLevel = 1;
  }

  const groupSizeLabelEl = typicalGroupSize
    ? `παρέες ~${typicalGroupSize} ατόμων`
    : cap > 0
      ? cap >= 40
        ? `${cap}+ άτομα`
        : `έως ${cap} άτομα`
      : 'μικρή παρέα';
  const groupSizeLabelEn = typicalGroupSize
    ? `groups of ~${typicalGroupSize}`
    : cap > 0
      ? cap >= 40
        ? `${cap}+ people`
        : `up to ${cap} people`
      : 'small group';

  const socialMeta =
    socialLevel === 1
      ? {
          el: 'Χαλαρή κουβέντα',
          en: 'Chill conversation',
          crowdEl: `Ήρεμο κλίμα · ${groupSizeLabelEl}`,
          crowdEn: `Relaxed pace · ${groupSizeLabelEn}`,
        }
      : socialLevel === 3
        ? {
            el: 'Δυνατή ενέργεια',
            en: 'High-energy crowd',
            crowdEl: `Ζωηρή μουσική / κόσμος · ${cap >= 40 ? `${cap}+ άτομα` : groupSizeLabelEl}`,
            crowdEn: `Lively music / crowd · ${cap >= 40 ? `${cap}+ people` : groupSizeLabelEn}`,
          }
        : {
            el: 'Ζωντανή παρέα',
            en: 'Lively social',
            crowdEl: `Εύκολη κοινωνικοποίηση · ${groupSizeLabelEl}`,
            crowdEn: `Easy socializing · ${groupSizeLabelEn}`,
          };

  // 2. Physical effort
  let physicalLevel: PhysicalEffortLevel = 1;
  if (event.route || HIGH_PHYSICAL_PATTERN.test(blob)) {
    physicalLevel = 3;
  } else if (MODERATE_PHYSICAL_PATTERN.test(blob) || socialLevel === 3) {
    physicalLevel = 2;
  }

  const physicalMeta =
    physicalLevel === 1
      ? { el: 'Χαλαρό (καθιστό)', en: 'Relaxed (seated)' }
      : physicalLevel === 2
        ? { el: 'Μέτρια κίνηση', en: 'Light movement' }
        : { el: 'Έντονη άσκηση', en: 'Physically active' };

  // 3. Solo / First-Timer Friendliness
  let soloFit: SoloFriendliness = 'easy';
  if (
    SOLO_IDEAL_PATTERN.test(blob) ||
    event.series === 'nakamas_nights' ||
    event.kind === 'mini_outing' ||
    (isSmallCap && socialLevel <= 2)
  ) {
    soloFit = 'ideal';
  } else if (socialLevel === 3 && cap >= 40) {
    soloFit = 'better_with_group';
  }

  const soloMeta =
    soloFit === 'ideal'
      ? { el: 'Ιδανικό για 1η φορά / σόλο', en: 'Ideal for first-timers / solo' }
      : soloFit === 'easy'
        ? { el: 'Άνετο και μόνο/η σου', en: 'Comfortable solo' }
        : { el: 'Καλύτερα με παρέα', en: 'Better with a group' };

  return {
    socialLevel,
    socialLabelEl: socialMeta.el,
    socialLabelEn: socialMeta.en,
    crowdNoteEl: socialMeta.crowdEl,
    crowdNoteEn: socialMeta.crowdEn,
    soloFit,
    soloLabelEl: soloMeta.el,
    soloLabelEn: soloMeta.en,
    physicalLevel,
    physicalLabelEl: physicalMeta.el,
    physicalLabelEn: physicalMeta.en,
    summaryEl: `${socialMeta.el} · ${physicalMeta.el}`,
    summaryEn: `${socialMeta.en} · ${physicalMeta.en}`,
  };
}

/**
 * Compares an event's inferred Vibe & Energy profile against a member's saved
 * VibeProfile (`pace`, `noise`) to give a transparent personal-fit note.
 */
export function matchUserVibeProfile(
  eventVibe: EventVibeEnergy,
  userVibe?: VibeProfile | null,
): PersonalVibeMatch | null {
  if (!userVibe) return null;

  const noiseDiff = Math.abs(eventVibe.socialLevel - userVibe.noise);
  const paceDiff = Math.abs(eventVibe.physicalLevel - userVibe.pace);
  const totalDiff = noiseDiff + paceDiff;

  if (totalDiff <= 1) {
    return {
      fit: 'great',
      labelEl: 'Ταιριάζει απόλυτα στο στυλ παρέας σου',
      labelEn: 'Great match for your group vibe',
    };
  }
  if (totalDiff === 2) {
    return {
      fit: 'good',
      labelEl: 'Κοντά στο σύνηθες στυλ παρέας σου',
      labelEn: 'Close to your usual group vibe',
    };
  }

  const louder = eventVibe.socialLevel > userVibe.noise;
  const harder = eventVibe.physicalLevel > userVibe.pace;
  return {
    fit: 'stretch',
    labelEl: louder
      ? 'Πιο ζωηρό / θορυβώδες από το σύνηθες στυλ σου'
      : harder
        ? 'Πιο απαιτητικό σωματικά από το σύνηθες στυλ σου'
        : 'Πιο χαλαρός ρυθμός από το σύνηθες στυλ σου',
    labelEn: louder
      ? 'Livelier / louder than your usual vibe'
      : harder
        ? 'More physically active than your usual pace'
        : 'More low-key than your usual pace',
  };
}
