import { useEffect } from 'react';
import { useStore } from '../store';
import { countAction, flushLoyalty, markActive } from '../lib/loyaltyMetrics';

/**
 * Φ29 — anonymous return statistics: today counts as active, and what is
 * pending is sent a moment after start and whenever the app goes to the
 * background. Nothing happens when the person opted out or the browser asks
 * not to be tracked (src/lib/loyaltyMetrics.ts).
 */
export function useLoyaltyMetrics(): void {
  const signedIn = useStore((s) => Boolean(s.currentUser));
  useEffect(() => {
    if (!signedIn) return;
    markActive();
    const timer = window.setTimeout(() => void flushLoyalty(), 4000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flushLoyalty();
      else markActive(); // back after midnight: a new day
    };
    document.addEventListener('visibilitychange', onHide);
    // Joining a group and sending feedback are counted from the store's own
    // changes, so every way in (page, AI, notification) counts the same.
    const groupsOf = (s: ReturnType<typeof useStore.getState>) =>
      new Set(s.groups.filter((g) => s.currentUser && g.members.includes(s.currentUser.id)).map((g) => g.id));
    let prevGroups = groupsOf(useStore.getState());
    let prevFeedback = new Set(Object.keys(useStore.getState().feedbackSubmitted));
    const unsubscribe = useStore.subscribe((s) => {
      const groups = groupsOf(s);
      for (const id of groups) if (!prevGroups.has(id)) countAction('group_joined');
      const feedback = new Set(Object.keys(s.feedbackSubmitted));
      for (const id of feedback) if (!prevFeedback.has(id)) countAction('feedback_sent');
      prevGroups = groups;
      prevFeedback = feedback;
    });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHide);
      unsubscribe();
    };
  }, [signedIn]);
}
