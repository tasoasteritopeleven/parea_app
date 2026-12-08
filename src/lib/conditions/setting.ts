import type { Event } from '../../types';

/** Where the event happens, as far as weather is concerned. */
export type EventSetting = 'outdoor' | 'indoor' | 'online' | 'unknown';

const ONLINE = /\b(online|zoom|virtual|remote|webinar)\b|διαδικτυακ/i;
const OUTDOOR_CATEGORIES = ['hiking', 'nearby escapes', 'sports', 'walking tours', 'festivals', 'outdoor'];
const OUTDOOR_WORDS =
  /outdoor|open[- ]air|summer cinema|θεριν|υπαίθρ|beach|παραλί|picnic|πικνίκ|sunset|ηλιοβασίλ|hike|πεζοπορ|kayak|sail|ιστιοπλο|island|νησ|run\b|τρέξιμο|walk|βόλτα|cleanup|festival|φεστιβάλ|plateia|πλατεία/i;
const INDOOR_CATEGORIES = ['theatre', 'theater', 'cinema', 'museums', 'workshops', 'board games', 'stand-up', 'comedy', 'food & drink', 'nightlife', 'tech'];
const INDOOR_WORDS =
  /theat|θέατρ|cinema(?! under)|σινεμά|museum|μουσεί|workshop|εργαστήρ|board game|επιτραπέζ|stand-?up|comedy|bar\b|μπαρ|restaurant|εστιατόρ|wine tasting|οινογνωσ|meetup|hall|αίθουσα|studio|στούντιο|café|cafe|καφέ/i;

function blob(event: Pick<Event, 'title' | 'category' | 'tags' | 'locationArea' | 'exactLocation' | 'description'>): string {
  return [event.title, event.category, ...(event.tags ?? []), event.locationArea, event.exactLocation ?? '', event.description].join(' ');
}

/**
 * Outdoor events can be rained off; indoor ones only make the trip harder;
 * online ones have no weather or traffic at all. Unknown counts as «could be either».
 */
export function eventSetting(
  event: Pick<Event, 'title' | 'category' | 'tags' | 'locationArea' | 'exactLocation' | 'description' | 'route' | 'lat' | 'lng'>,
): EventSetting {
  const text = blob(event);
  if (ONLINE.test(text) && event.lat === undefined) return 'online';
  if (event.route) return 'outdoor';
  const category = event.category.toLowerCase();
  const tags = (event.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('outdoor') || OUTDOOR_CATEGORIES.includes(category)) return 'outdoor';
  if (INDOOR_CATEGORIES.includes(category)) return OUTDOOR_WORDS.test(`${event.title} ${event.exactLocation ?? ''}`) ? 'outdoor' : 'indoor';
  if (OUTDOOR_WORDS.test(text)) return 'outdoor';
  if (INDOOR_WORDS.test(text)) return 'indoor';
  return 'unknown';
}

export const SETTING_LABEL: Record<EventSetting, { el: string; en: string }> = {
  outdoor: { el: 'Σε ανοιχτό χώρο', en: 'Outdoors' },
  indoor: { el: 'Σε κλειστό χώρο', en: 'Indoors' },
  online: { el: 'Διαδικτυακά', en: 'Online' },
  unknown: { el: 'Ο χώρος δεν έχει δηλωθεί', en: 'Venue type not stated' },
};
