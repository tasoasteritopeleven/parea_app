import { describe, expect, it } from 'vitest';
import { isOverlayFocusable } from './useOverlayBehavior';

describe('isOverlayFocusable', () => {
  it('skips descendants of inert so a clipped pane stays out of the Tab trap', () => {
    const wrap = document.createElement('div');
    const inertPane = document.createElement('div');
    inertPane.setAttribute('inert', '');
    const hidden = document.createElement('button');
    hidden.textContent = 'hidden';
    inertPane.appendChild(hidden);
    const visible = document.createElement('button');
    visible.textContent = 'visible';
    wrap.append(visible, inertPane);
    document.body.appendChild(wrap);
    expect(isOverlayFocusable(hidden, hidden)).toBe(false);
    expect(isOverlayFocusable(visible, visible)).toBe(true);
    wrap.remove();
  });
});
