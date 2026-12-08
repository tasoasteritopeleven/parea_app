// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildReport, openMetricsDb, recordPing } from './loyaltyMetrics';
import { isoWeek, sanitizePing } from '../src/lib/loyaltyCore';

const NOW = new Date('2026-12-01T12:00:00Z');

describe('loyalty metrics — counters only (Φ29)', () => {
  it('accepts only the allowlisted shape', () => {
    expect(sanitizePing({ cohort: '2026-W49', days: [{ day: '2026-12-01', events: ['active', 'hack'], actions: { invite_created: 2, x: 9, call_joined: 999 } }] })).toEqual({
      cohort: '2026-W49',
      days: [{ day: '2026-12-01', events: ['active'], actions: { invite_created: 2, call_joined: 50 } }],
    });
    expect(sanitizePing({ cohort: 'me@example.com', days: [] })).toBeNull();
    expect(sanitizePing({ cohort: '2026-W49', days: [{ day: 'yesterday' }] })).toBeNull();
    expect(isoWeek('2026-12-01')).toBe('2026-W49');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
  });

  it('turns milestones into cohort retention, hiding small cohorts', () => {
    const db = openMetricsDb(':memory:');
    // 10 devices first opened the app in W48; 6 came back the next day, 7 in the first week, 3 in weeks 2–4.
    for (let i = 0; i < 10; i++) {
      recordPing(db, { cohort: '2026-W48', days: [{ day: '2026-11-24', events: ['install', 'active'], actions: { group_joined: 1 } }] }, NOW);
      if (i < 6) recordPing(db, { cohort: '2026-W48', days: [{ day: '2026-11-25', events: ['active', 'returned_d1', 'returned_w1'], actions: {} }] }, NOW);
      if (i === 6) recordPing(db, { cohort: '2026-W48', days: [{ day: '2026-11-28', events: ['active', 'returned_w1'], actions: {} }] }, NOW);
      if (i < 3) recordPing(db, { cohort: '2026-W48', days: [{ day: '2026-12-01', events: ['active', 'returned_w2_4'], actions: { invite_created: 2 } }] }, NOW);
    }
    // Two devices in W49: too few to show percentages.
    recordPing(db, { cohort: '2026-W49', days: [{ day: '2026-12-01', events: ['install', 'active', 'returned_d1'], actions: {} }] }, NOW);
    recordPing(db, { cohort: '2026-W49', days: [{ day: '2026-12-01', events: ['install', 'active'], actions: {} }] }, NOW);
    // Far-off days (clock errors, replays) are ignored.
    expect(recordPing(db, { cohort: '2026-W10', days: [{ day: '2026-03-01', events: ['install'], actions: {} }] }, NOW)).toBe(0);

    const report = buildReport(db, NOW);
    expect(report.cohorts).toEqual([
      { cohort: '2026-W49', installs: 2, d1: null, w1: null, w2_4: null },
      { cohort: '2026-W48', installs: 10, d1: 60, w1: 70, w2_4: 30 },
    ]);
    expect(report.actions30.group_joined).toBe(10);
    expect(report.actions30.invite_created).toBe(6);
    expect(report.daily.find((d) => d.day === '2026-12-01')?.active).toBe(5);
    expect(report.privacyFloor).toBe(5);
  });
});
