import { useEffect, useState } from 'react';
import { eventCoverUrl } from '../lib/eventCover';
import { toneFromRgba, type CoverTone } from '../lib/coverTone';
import type { Event } from '../types';

export function useCoverTone(event: Pick<Event, 'id' | 'imageUrl' | 'kind' | 'tags'> | null | undefined): CoverTone {
  const [tone, setTone] = useState<CoverTone>('dark');
  const url = event ? eventCoverUrl(event) : null;

  useEffect(() => {
    if (!url) {
      setTone('dark');
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (!cancelled) setTone('dark');
          return;
        }
        ctx.drawImage(img, 0, 0, 16, 16);
        const next = toneFromRgba(ctx.getImageData(0, 0, 16, 16).data);
        if (!cancelled) setTone(next);
      } catch {
        if (!cancelled) setTone('dark');
      }
    };
    img.onerror = () => {
      if (!cancelled) setTone('dark');
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url]);

  return tone;
}
