import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Forecast } from '../lib/conditions/weather';
import * as weather from '../lib/conditions/weather';
import { useForecast } from './useConditions';

function stubForecast(lat: number, lng: number): Forecast {
  return { lat, lng, fetchedAt: Date.now(), current: null, hours: [], days: [] };
}

function Probe({ lat, lng }: { lat?: number; lng?: number }) {
  const { forecast, status } = useForecast(lat, lng);
  return (
    <span
      data-status={status}
      data-has={forecast ? '1' : '0'}
      data-lat={forecast ? String(forecast.lat) : ''}
    />
  );
}

describe('useForecast', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('returns no forecast when coordinates are missing, even after a place was loaded', () => {
    vi.spyOn(weather, 'cachedForecast').mockImplementation((lat, lng) => stubForecast(lat, lng));
    vi.spyOn(weather, 'loadForecast').mockImplementation(async (lat, lng) => stubForecast(lat, lng));

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() => root.render(<Probe lat={37.97} lng={23.72} />));
    expect(container.querySelector('[data-has]')?.getAttribute('data-has')).toBe('1');
    expect(container.querySelector('[data-lat]')?.getAttribute('data-lat')).toBe('37.97');

    flushSync(() => root.render(<Probe />));
    expect(container.querySelector('[data-has]')?.getAttribute('data-has')).toBe('0');
    expect(container.querySelector('[data-status]')?.getAttribute('data-status')).toBe('unavailable');
    expect(container.querySelector('[data-lat]')?.getAttribute('data-lat')).toBe('');
    flushSync(() => root.unmount());
  });

  it('does not keep another venue’s forecast while the requested grid is loading', () => {
    vi.spyOn(weather, 'cachedForecast').mockImplementation(() => stubForecast(37.97, 23.72));
    vi.spyOn(weather, 'loadForecast').mockImplementation(async () => stubForecast(37.97, 23.72));

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() => root.render(<Probe lat={37.99} lng={23.74} />));
    expect(container.querySelector('[data-has]')?.getAttribute('data-has')).toBe('0');
    expect(container.querySelector('[data-lat]')?.getAttribute('data-lat')).toBe('');
    flushSync(() => root.unmount());
  });
});
