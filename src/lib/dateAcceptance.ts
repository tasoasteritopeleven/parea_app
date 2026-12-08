type DateRoundGroup = {
  eventId: string;
  status: string;
  dateAcceptedBy?: string[];
  dateReconfirm?: boolean;
};

function startDateRound<G extends DateRoundGroup>(group: G, reconfirm: boolean): G {
  const next = { ...group, status: 'pending', dateAcceptedBy: [] as string[] };
  if (reconfirm) return { ...next, dateReconfirm: true } as G;
  const { dateReconfirm: _cleared, ...rest } = next;
  return rest as G;
}

/** Start a fresh acceptance list for every live group on this event. */
export function groupsAfterReschedule<G extends DateRoundGroup>(groups: G[], eventId: string): G[] {
  return groups.map((group) => {
    if (group.eventId !== eventId || group.status === 'completed') return group;
    const reconfirm = group.status === 'confirmed' || group.status === 'cancelled' || Boolean(group.dateReconfirm);
    return startDateRound(group, reconfirm);
  });
}

/** Drop a leaver’s vote so they must accept again if they rejoin. */
export function withoutMemberVote<T extends { dateAcceptedBy?: string[] }>(group: T, userId: string): T {
  if (!group.dateAcceptedBy) return group;
  return { ...group, dateAcceptedBy: group.dateAcceptedBy.filter((id) => id !== userId) };
}

/** After a date move: confirm only when everyone accepted — and forming groups still have to fill. */
export function withDateAcceptance<
  T extends {
    members: string[];
    dateAcceptedBy?: string[];
    status: string;
    targetSize?: number;
    dateReconfirm?: boolean;
  },
>(group: T): T {
  if (group.status !== 'pending' || !group.dateAcceptedBy || group.members.length === 0) return group;
  const allIn = group.members.every((id) => group.dateAcceptedBy!.includes(id));
  if (!allIn) return group;
  if (!group.dateReconfirm && group.members.length < (group.targetSize ?? 0)) return group;
  const { dateReconfirm: _done, ...rest } = group;
  return { ...rest, status: 'confirmed' } as T;
}

/** Other devices only see the new catalog date — start a local date round, including groups still forming. */
export function reopenGroupsForMovedEvents<
  G extends DateRoundGroup,
  E extends { id: string; date: string; time?: string; scheduleOverride?: boolean },
>(groups: G[], priorEvents: E[], nextEvents: E[]): G[] {
  const priorById = new Map(priorEvents.map((event) => [event.id, event]));
  const moved = new Set(
    nextEvents
      .filter((event) => event.scheduleOverride)
      .filter((event) => {
        const prev = priorById.get(event.id);
        return !prev || prev.date !== event.date || prev.time !== event.time;
      })
      .map((event) => event.id),
  );
  if (moved.size === 0) return groups;
  return groups.map((group) => {
    if (!moved.has(group.eventId) || group.status === 'cancelled' || group.status === 'completed') return group;
    return startDateRound(group, group.status === 'confirmed' || Boolean(group.dateReconfirm));
  });
}
