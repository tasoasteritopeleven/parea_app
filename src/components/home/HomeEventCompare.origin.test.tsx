import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { HOME_COMPARE_ORIGIN } from '../../lib/homeEventCompare';
import type { Event } from '../../types';
import { mockEvents } from '../../data/mockEvents';

const { forecastSpy } = vi.hoisted(() => ({
  forecastSpy: { calls: [] as Array<{ lat?: number; lng?: number }> },
}));

vi.mock('../../hooks/useConditions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useConditions')>();
  return {
    ...actual,
    useMyLocation: () => ({ status: 'off' as const, position: null }),
    useForecast: (lat?: number, lng?: number) => {
      forecastSpy.calls.push({ lat, lng });
      return { forecast: null, status: 'unavailable' as const };
    },
    useTravelTime: () => null,
  };
});

import { HomeEventCompareStrip } from './HomeEventCompare';

function outing(id: string, title: string, lat: number, lng: number): Event {
  return {
    ...mockEvents[0],
    id,
    title,
    date: '2026-12-06',
    time: '19:00',
    duration: '2h',
    lat,
    lng,
  };
}

describe('HomeEventCompare origin forecast', () => {
  afterEach(() => {
    forecastSpy.calls = [];
    document.body.replaceChildren();
  });

  it('requests the Athens grid when location is off so local rain still buffers leave-by', () => {
    const a = outing('near', 'SNFCC yoga', 37.94, 23.6877);
    const b = outing('far', 'Parnitha hike', 38.155, 23.717);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() =>
      root.render(
        <LanguageProvider>
          <HomeEventCompareStrip
            compare={{
              pinned: [a, b],
              addMode: false,
              onBeginAdd: () => undefined,
              onRemove: () => undefined,
              onOpen: () => undefined,
            }}
          />
        </LanguageProvider>,
      ),
    );

    expect(container.querySelector('[data-compare-origin="athens"]')).toBeTruthy();
    expect(
      forecastSpy.calls.some(
        (call) => call.lat === HOME_COMPARE_ORIGIN.lat && call.lng === HOME_COMPARE_ORIGIN.lng,
      ),
    ).toBe(true);

    flushSync(() => root.unmount());
    container.remove();
  });
});
