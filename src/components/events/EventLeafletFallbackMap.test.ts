// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { observeLeafletContainerSize } from './EventLeafletFallbackMap';

describe('OSM fallback map size', () => {
  it('invalidates Leaflet when the map container resizes', () => {
    const el = document.createElement('div');
    let callback: ResizeObserverCallback | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          callback = cb;
        }
        observe(target: Element) {
          expect(target).toBe(el);
        }
        disconnect() {}
        unobserve() {}
      },
    );
    const invalidateSize = vi.fn();
    const stop = observeLeafletContainerSize({ getContainer: () => el, invalidateSize });
    callback?.([] as unknown as ResizeObserverEntry[], {} as ResizeObserver);
    expect(invalidateSize).toHaveBeenCalledTimes(1);
    stop();
    vi.unstubAllGlobals();
  });
});
