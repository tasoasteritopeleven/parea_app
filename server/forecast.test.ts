import { afterEach, describe, expect, it, vi } from 'vitest';
import { cachedForecastBody, parseForecastQuery, upstreamUrl } from './forecast';

describe('forecast proxy', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rounds the place to ~1 km and rejects nonsense', () => {
    expect(parseForecastQuery({ lat: '37.97551', lng: '23.73481' })).toEqual({ lat: 37.98, lng: 23.73 });
    expect(parseForecastQuery({ lat: '95', lng: '0' })).toBeNull();
    expect(parseForecastQuery({ lat: 'x' })).toBeNull();
  });

  it('uses the commercial endpoint when a key is set', () => {
    expect(upstreamUrl(37.98, 23.73, {})).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=37\.98/);
    expect(upstreamUrl(37.98, 23.73, { OPEN_METEO_API_KEY: 'k' })).toMatch(/^https:\/\/customer-api\.open-meteo\.com\/.*&apikey=k$/);
  });

  it('serves repeat requests for the same area from its cache', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('{"current":{}}'));
    vi.stubGlobal('fetch', fetchMock);
    expect(await cachedForecastBody(10.11, 20.22, {}, 1000)).toBe('{"current":{}}');
    expect(await cachedForecastBody(10.11, 20.22, {}, 2000)).toBe('{"current":{}}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
