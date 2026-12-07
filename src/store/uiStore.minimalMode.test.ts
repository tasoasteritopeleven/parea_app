import { beforeEach, describe, expect, it } from 'vitest';
import { useUIStore } from './uiStore';

describe('useUIStore minimalMode', () => {
  beforeEach(() => {
    useUIStore.setState({ minimalMode: false });
  });

  it('defaults minimalMode to false', () => {
    expect(useUIStore.getState().minimalMode).toBe(false);
  });

  it('toggles and explicitly sets minimalMode without altering other preferences', () => {
    const beforeCardConditions = useUIStore.getState().cardConditions;

    useUIStore.getState().toggleMinimalMode();
    expect(useUIStore.getState().minimalMode).toBe(true);
    expect(useUIStore.getState().cardConditions).toBe(beforeCardConditions);

    useUIStore.getState().toggleMinimalMode();
    expect(useUIStore.getState().minimalMode).toBe(false);

    useUIStore.getState().setMinimalMode(true);
    expect(useUIStore.getState().minimalMode).toBe(true);
  });
});
