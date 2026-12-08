import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDays, countAction, flushLoyalty, localDay, markActive, metricsAllowed } from './loyaltyMetrics';
import { useUIStore } from '../store/uiStore';

const KEY = 'nakamas-loyalty-v1';
const at = (day: string) => new Date(`${day}T12:00:00`);

describe('loyalty metrics on the device (Φ29)', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ metricsOptOut: false });
    vi.restoreAllMocks();
  });

  it('reports milestones once, a day as active once, and never an identifier', () => {
    const state = { firstDay: '2026-11-24', sent: {}, pending: { '2026-11-24': { group_joined: 1 }, '2026-11-25': {}, '2026-12-03': { invite_created: 2 } } };
    const { days, milestones } = buildDays(state);
    expect(days).toEqual([
      { day: '2026-11-24', events: ['active', 'install'], actions: { group_joined: 1 } },
      { day: '2026-11-25', events: ['active', 'returned_d1', 'returned_w1'], actions: {} },
      { day: '2026-12-03', events: ['active', 'returned_w2_4'], actions: { invite_created: 2 } },
    ]);
    expect(milestones).toEqual(['install', 'returned_d1', 'returned_w1', 'returned_w2_4']);
    // Today already counted as active: only new actions go out.
    expect(buildDays({ ...state, sent: { install: true }, pending: { '2026-11-24': { feedback_sent: 1 } }, activeSent: '2026-11-24' }).days).toEqual([
      { day: '2026-11-24', events: [], actions: { feedback_sent: 1 } },
    ]);
    expect(JSON.stringify(days)).not.toMatch(/u\d|@|path|event_id/);
  });

  it('sends without any id, clears what was accepted, and does not count the same day twice', async () => {
    const calls: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)));
      return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    markActive(at('2026-12-01'));
    countAction('invite_created', at('2026-12-01'));
    expect(await flushLoyalty(at('2026-12-01'))).toBe(true);
    expect(calls[0]).toEqual({ cohort: '2026-W49', days: [{ day: '2026-12-01', events: ['active', 'install'], actions: { invite_created: 1 } }] });
    // Nothing new: nothing sent.
    expect(await flushLoyalty(at('2026-12-01'))).toBe(false);
    countAction('call_joined', at('2026-12-01'));
    await flushLoyalty(at('2026-12-01'));
    expect(calls[1]).toEqual({ cohort: '2026-W49', days: [{ day: '2026-12-01', events: [], actions: { call_joined: 1 } }] });
    // The next day is a return.
    markActive(at('2026-12-02'));
    await flushLoyalty(at('2026-12-02'));
    expect(calls[2]).toEqual({ cohort: '2026-W49', days: [{ day: '2026-12-02', events: ['active', 'returned_d1', 'returned_w1'], actions: {} }] });
    vi.unstubAllGlobals();
  });

  it('stays off when the person opts out or the browser asks not to be tracked', () => {
    expect(metricsAllowed()).toBe(true);
    useUIStore.setState({ metricsOptOut: true });
    markActive(at('2026-12-01'));
    expect(localStorage.getItem(KEY)).toBeNull();
    useUIStore.setState({ metricsOptOut: false });
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
    expect(metricsAllowed()).toBe(false);
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    expect(metricsAllowed()).toBe(true);
    expect(localDay(at('2026-12-01'))).toBe('2026-12-01');
  });
});
