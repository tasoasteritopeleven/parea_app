import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTravelQuery, routingConfigured, travelTime } from './travelTime';

const NOW = new Date('2026-12-02T12:00:00Z').getTime();

describe('travel time endpoint', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('accepts rounded coordinates and a near date, nothing else', () => {
    const q = parseTravelQuery({ from: '37.975512,23.734811', to: '37.9358,23.6865', at: '2026-12-05T19:00:00Z' }, NOW);
    expect(q?.from).toEqual({ lat: 37.976, lng: 23.735 });
    expect(parseTravelQuery({ from: '91,0', to: '37.9,23.6', at: '2026-12-05T19:00:00Z' }, NOW)).toBeNull();
    expect(parseTravelQuery({ from: '37.9,23.7', to: '37.9,23.6', at: '2027-06-01T19:00:00Z' }, NOW)).toBeNull();
    expect(parseTravelQuery({ from: '37.9,23.7', to: 'x', at: 'y' }, NOW)).toBeNull();
  });

  it('is off until a provider is configured', () => {
    expect(routingConfigured({})).toBe(false);
    expect(routingConfigured({ ROUTING_OSRM_URL: 'https://osrm.example' })).toBe(true);
  });

  it('uses OSRM route time times the usual traffic of that hour', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ routes: [{ duration: 1200, distance: 9000 }] })));
    vi.stubGlobal('fetch', fetchMock);
    const q = parseTravelQuery({ from: '37.975,23.734', to: '37.9358,23.6865', at: '2026-12-02T16:30:00Z' }, NOW)!;
    const a = await travelTime(q, { ROUTING_OSRM_URL: 'https://osrm.example/' }, NOW);
    expect(fetchMock.mock.calls[0][0]).toContain('https://osrm.example/route/v1/driving/23.734,37.975;23.687,37.936');
    expect(a?.source).toBe('typical_traffic');
    expect(a?.km).toBe(9);
    expect(a!.minutes).toBeGreaterThanOrEqual(25);
  });

  it('prefers TomTom traffic and calls it live close to the start', async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      new Response(JSON.stringify({ routes: [{ summary: { travelTimeInSeconds: 1800, lengthInMeters: 12000, trafficDelayInSeconds: 600 } }] })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const q = parseTravelQuery({ from: '37.99,23.70', to: '37.9358,23.6865', at: '2026-12-02T13:00:00Z' }, NOW)!;
    const a = await travelTime(q, { TOMTOM_API_KEY: 'k' }, NOW);
    expect(String(fetchMock.mock.calls[0][0])).toContain('departAt=now');
    expect(a).toMatchObject({ minutes: 35, km: 12, source: 'live_traffic' });
    expect(a!.trafficFactor).toBeCloseTo(1.5);
  });
});
