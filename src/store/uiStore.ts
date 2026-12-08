import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { STORAGE_FULL_EVENT, safeStorage } from '../lib/safeStorage';
import {
  DEFAULT_QUICK_NAV_LAYOUT,
  type QuickNavLayout,
} from '../lib/quickNavLayout';
import { isChatHatAnchor, type ChatHatAnchor } from '../lib/chatHatPosition';
import {
  DEFAULT_CHAT_HAT_STYLE,
  isCustomChatHat,
  visibleChatHats,
  type ChatHatStyle,
} from '../lib/chatHatStyles';
import { MAX_CUSTOM_CHAT_HATS, MAX_CUSTOM_HAT_DATA_URL_CHARS } from '../lib/prepareChatHatImage';
import type { ConditionsSectionId } from '../types/chat';

export interface ConditionsDeepLinkTarget {
  requestId: number;
  eventId?: string;
  compareIds?: string[];
  multiTab?: 'compare' | 'combo';
  planB?: boolean;
  pane?: 0 | 1;
  sectionId?: ConditionsSectionId;
}

interface UIState {
  sideNavCollapsed: boolean;
  commandPaletteOpen: boolean;
  minimalMode: boolean;
  setSideNavCollapsed: (v: boolean) => void;
  toggleSideNav: () => void;
  setCommandPaletteOpen: (v: boolean) => void;
  toggleCommandPalette: () => void;
  setMinimalMode: (v: boolean) => void;
  toggleMinimalMode: () => void;
  /** Φ25 (port from nakamas): ids of side-nav sections the user collapsed. */
  navCollapsed: string[];
  toggleNavSection: (id: string) => void;
  /** Declutter: hide the page-level «Πες στο Nakamas AI» cards (the AI button stays in the header). */
  aiHintsHidden: boolean;
  setAiHintsHidden: (v: boolean) => void;
  /** Φ29 — no anonymous return statistics from this browser (Settings → Privacy). */
  metricsOptOut: boolean;
  setMetricsOptOut: (v: boolean) => void;
  /** «Πριν πας» chip on event cards: only with a forecast, on every in-person event, or off. */
  cardConditions: 'forecast' | 'always' | 'off';
  setCardConditions: (v: 'forecast' | 'always' | 'off') => void;
  /** Mobile bottom bar + swipe-up shortcuts the user arranged. */
  quickNavLayout: QuickNavLayout;
  setQuickNavLayout: (layout: QuickNavLayout) => void;
  resetQuickNavLayout: () => void;
  /** Which straw-hat photo/sketch is the chat FAB. */
  chatHatStyle: string;
  dismissedChatHats: string[];
  customChatHats: ChatHatStyle[];
  setChatHatStyle: (id: string) => void;
  dismissChatHat: (id: string) => void;
  restoreChatHats: () => void;
  addCustomChatHat: (hat: ChatHatStyle) => boolean;
  removeCustomChatHat: (id: string) => void;
  /** Normalized chat-hat screen position. Null keeps the default corner. */
  chatHatPos: ChatHatAnchor | null;
  setChatHatPos: (pos: ChatHatAnchor | null) => void;
  /** Runtime deep-link request to open the global «Πριν πας» / Compare sheet to an exact section. */
  conditionsDeepLink: ConditionsDeepLinkTarget | null;
  openConditionsDeepLink: (target: Omit<ConditionsDeepLinkTarget, 'requestId'>) => void;
  clearConditionsDeepLink: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      sideNavCollapsed: false,
      commandPaletteOpen: false,
      minimalMode: false,
      setSideNavCollapsed: (sideNavCollapsed) => set({ sideNavCollapsed }),
      toggleSideNav: () => set((s) => ({ sideNavCollapsed: !s.sideNavCollapsed })),
      setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
      toggleCommandPalette: () => set((s) => ({ commandPaletteOpen: !s.commandPaletteOpen })),
      setMinimalMode: (minimalMode) => set({ minimalMode }),
      toggleMinimalMode: () => set((s) => ({ minimalMode: !s.minimalMode })),
      // Less frequent destinations start collapsed; the active section always opens.
      navCollapsed: ['community', 'host', 'account', 'trust', 'support'],
      toggleNavSection: (id) =>
        set((s) => ({
          navCollapsed: s.navCollapsed.includes(id) ? s.navCollapsed.filter((x) => x !== id) : [...s.navCollapsed, id],
        })),
      aiHintsHidden: false,
      setAiHintsHidden: (aiHintsHidden) => set({ aiHintsHidden }),
      metricsOptOut: false,
      setMetricsOptOut: (metricsOptOut) => set({ metricsOptOut }),
      cardConditions: 'forecast',
      setCardConditions: (cardConditions) => set({ cardConditions }),
      quickNavLayout: DEFAULT_QUICK_NAV_LAYOUT,
      setQuickNavLayout: (quickNavLayout) => set({ quickNavLayout }),
      resetQuickNavLayout: () => set({ quickNavLayout: DEFAULT_QUICK_NAV_LAYOUT }),
      chatHatStyle: DEFAULT_CHAT_HAT_STYLE,
      dismissedChatHats: [],
      customChatHats: [],
      chatHatPos: null,
      setChatHatPos: (chatHatPos) =>
        set({ chatHatPos: chatHatPos && isChatHatAnchor(chatHatPos) ? chatHatPos : null }),
      conditionsDeepLink: null,
      openConditionsDeepLink: (target) =>
        set({
          conditionsDeepLink: {
            ...target,
            requestId: Date.now() + Math.random(),
          },
        }),
      clearConditionsDeepLink: () => set({ conditionsDeepLink: null }),
      setChatHatStyle: (chatHatStyle) =>
        set((s) => ({
          chatHatStyle,
          dismissedChatHats: s.dismissedChatHats.filter((id) => id !== chatHatStyle),
        })),
      restoreChatHats: () => set({ dismissedChatHats: [] }),
      dismissChatHat: (id) =>
        set((s) => {
          if (s.customChatHats.some((h) => h.id === id)) return s;
          const remainingNow = visibleChatHats(s.customChatHats, s.dismissedChatHats);
          if (remainingNow.length <= 1 && remainingNow[0]?.id === id) return s;
          const dismissed = s.dismissedChatHats.includes(id)
            ? s.dismissedChatHats
            : [...s.dismissedChatHats, id];
          const remaining = visibleChatHats(s.customChatHats, dismissed);
          const nextStyle =
            s.chatHatStyle === id
              ? (remaining[0]?.id ?? DEFAULT_CHAT_HAT_STYLE)
              : s.chatHatStyle;
          return { dismissedChatHats: dismissed, chatHatStyle: nextStyle };
        }),
      addCustomChatHat: (hat) => {
        let added = false;
        const previousStyle = get().chatHatStyle;
        let storageFull = false;
        const markFull = () => {
          storageFull = true;
        };
        if (typeof window !== 'undefined') window.addEventListener(STORAGE_FULL_EVENT, markFull);
        set((s) => {
          if (!isCustomChatHat(hat) || s.customChatHats.length >= MAX_CUSTOM_CHAT_HATS) return s;
          if ((hat.src?.length ?? 0) > MAX_CUSTOM_HAT_DATA_URL_CHARS) return s;
          if (s.customChatHats.some((h) => h.id === hat.id)) return s;
          added = true;
          return {
            customChatHats: [...s.customChatHats, { ...hat, custom: true }],
            chatHatStyle: hat.id,
            dismissedChatHats: s.dismissedChatHats.filter((id) => id !== hat.id),
          };
        });
        if (typeof window !== 'undefined') window.removeEventListener(STORAGE_FULL_EVENT, markFull);
        if (added && storageFull) {
          set((s) => ({
            customChatHats: s.customChatHats.filter((h) => h.id !== hat.id),
            chatHatStyle: previousStyle,
          }));
          return false;
        }
        return added;
      },
      removeCustomChatHat: (id) =>
        set((s) => {
          if (!s.customChatHats.some((h) => h.id === id)) return s;
          const remainingNow = visibleChatHats(s.customChatHats, s.dismissedChatHats);
          if (remainingNow.length <= 1 && remainingNow[0]?.id === id) return s;
          const customChatHats = s.customChatHats.filter((h) => h.id !== id);
          const remaining = visibleChatHats(customChatHats, s.dismissedChatHats);
          const nextStyle =
            s.chatHatStyle === id
              ? (remaining[0]?.id ?? DEFAULT_CHAT_HAT_STYLE)
              : s.chatHatStyle;
          return { customChatHats, chatHatStyle: nextStyle };
        }),
    }),
    {
      name: 'nakamas-ui',
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        sideNavCollapsed: s.sideNavCollapsed,
        minimalMode: s.minimalMode,
        navCollapsed: s.navCollapsed,
        quickNavLayout: s.quickNavLayout,
        aiHintsHidden: s.aiHintsHidden,
        metricsOptOut: s.metricsOptOut,
        cardConditions: s.cardConditions,
        chatHatStyle: s.chatHatStyle,
        dismissedChatHats: s.dismissedChatHats,
        customChatHats: s.customChatHats.filter(isCustomChatHat).slice(0, MAX_CUSTOM_CHAT_HATS),
        chatHatPos: s.chatHatPos,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<UIState>;
        const custom = Array.isArray(p.customChatHats)
          ? p.customChatHats.filter(isCustomChatHat).slice(0, MAX_CUSTOM_CHAT_HATS)
          : [];
        return { ...current, ...p, customChatHats: custom };
      },
    },
  ),
);
