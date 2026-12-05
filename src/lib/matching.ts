import type { Event, Group, User } from '../types';
import { sameInterest } from './interests';

/**
 * What this event shares with the user's interests: its tags that are among them,
 * and its category when that is one of them. Nothing else counts, so an empty
 * list means no real match.
 */
export function sharedInterestsWith(user: User, event: Event): string[] {
  const interests = user.interests ?? [];
  const shared: string[] = [];
  for (const tag of event.tags ?? []) {
    if (interests.some((i) => sameInterest(i, tag)) && !shared.some((s) => sameInterest(s, tag))) shared.push(tag);
  }
  const category = event.category;
  if (
    category &&
    interests.some((i) => sameInterest(i, category)) &&
    !shared.some((s) => sameInterest(s, category))
  ) {
    shared.push(category);
  }
  return shared;
}

/**
 * Share of the event's tags and category that are among the user's interests,
 * 0 to 100. No base score and no bonus for the user's own verification level:
 * 0 means nothing in common.
 */
export function computeMatchScore(user: User, event: Event): number {
  const shared = sharedInterestsWith(user, event).length;
  if (shared === 0) return 0;
  const aspects: string[] = [];
  for (const value of [...(event.tags ?? []), event.category].filter(Boolean)) {
    if (!aspects.some((a) => sameInterest(a, value))) aspects.push(value);
  }
  return Math.min(100, Math.round((shared / Math.max(aspects.length, 1)) * 100));
}

export function getMatchingPreview(
  event: Event,
  groups: Group[],
  users: User[],
  currentUser: User | null,
): { count: number; labelEl: string; labelEn: string } | null {
  if (!currentUser) return null;

  const eventGroups = groups.filter((g) => g.eventId === event.id);
  const openGroups = eventGroups.filter(
    (g) => g.members.length < g.targetSize && g.status !== 'cancelled',
  );
  if (openGroups.length === 0) return null;

  const candidateIds = new Set<string>();
  for (const g of openGroups) {
    for (const uid of g.members) {
      if (uid !== currentUser.id) candidateIds.add(uid);
    }
  }

  const sharedInterestCount = [...candidateIds].filter((uid) => {
    const u = users.find((x) => x.id === uid);
    if (!u) return false;
    return (u.interests ?? []).some((i) =>
      (event.tags ?? []).some((t) => sameInterest(t, i)),
    );
  }).length;

  const count = Math.max(sharedInterestCount, Math.min(3, candidateIds.size));
  if (count === 0) return null;

  return {
    count,
    labelEl: `${count} ${count === 1 ? 'άτομο με κοινά ενδιαφέροντα ψάχνει' : 'άτομα με κοινά ενδιαφέροντα ψάχνουν'} Nakamas`,
    labelEn: `${count} ${count === 1 ? 'person' : 'people'} with shared interests ${count === 1 ? 'is' : 'are'} looking for Nakamas`,
  };
}
