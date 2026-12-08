import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Bell, ChevronDown, Lock, Eye, Globe, CreditCard, LogOut, Smartphone, Download, Laptop, Info, Palette, LayoutGrid, Image as ImageIcon, Ban, Newspaper, Bot, MessageCircle, Search, CloudSun, Activity, Layers, Minimize2, SlidersHorizontal } from 'lucide-react';
import { clearLoyaltyData } from '../../lib/loyaltyMetrics';
import { useUIStore } from '../../store/uiStore';
import { HomeHeroModeSetting } from './HomeHeroModeSetting';
import { ConditionsCoverThemeSetting } from './ConditionsCoverThemeSetting';
import { conditionsCoverThemeLabel } from '../../lib/conditionsCoverThemes';
import { DiscoverCardImagePicker } from '../home/DiscoverCardImagePicker';
import { useDiscoverCardImageDepth } from '../../hooks/useDiscoverCardImageDepth';
import { EventCard } from '../events/EventCard';
import { CARD_IMAGE_DEPTH_LABELS } from '../../lib/discoverCardImagePreview';
import { BuddySeekPrivacySettings } from '../buddySeek/BuddySeekPrivacySettings';
import { ChatPrivacySettingsPanel } from '../chat/ChatPrivacySettingsPanel';
import { ChatHatSettingsPanel } from '../chat/ChatHatSettingsPanel';
import { chatHatById } from '../../lib/chatHatStyles';
import { Card } from '../common/Card';
import { Button } from '../common/Button';
import { Badge } from '../common/Badge';
import { useStore } from '../../store';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { pressable } from '../../lib/a11y';
import { ThemePicker } from '../common/ThemePicker';
import { THEME_LABELS, type ThemeId } from '../../lib/themes';
import { usePageContrast } from '../../hooks/usePageContrast';
import { toast } from 'sonner';
import { Modal } from '../common/Modal';
import { APP_TYPO } from '../../lib/typographyTokens';
import { usePublishPageSnapshot } from '../../hooks/usePublishPageSnapshot';
import { resolveProfileAudience } from '../../lib/profilePrivacy';
import { audienceLabel } from '../wall/wallText';
import { useWallStore } from '../../store/wallStore';
import { wallPrivacyOf } from '../../lib/audience';
import {
  scheduleFromCoarseAvailability,
  serializeHomeSchedule,
  writeStoredHomeSchedule,
} from '../../lib/homeScheduleFilter';
import { APP_VERSION } from '../../lib/appVersion';
import { formatLocationArea } from '../../lib/eventDisplay';

const CATEGORY_KEYS = ['liveMusic', 'theater', 'hiking', 'cinema', 'boardGames', 'wellness', 'festivals', 'workshops'] as const;

const NOTIF_MAP: Record<string, keyof import('../../store').UserSettings['notificationPrefs']> = {
  pushMessages: 'messages',
  pushReminders: 'reminders',
  pushGroupUpdates: 'matches',
  pushNewEvents: 'matches',
  emailMarketing: 'promos',
  emailUpdates: 'reminders',
  pushSocial: 'social',
};

export default function SettingsPageContent() {
  const { t, tu, language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const a = usePageContrast();

  const theme = useStore((s) => s.theme);
  const logout = useStore((s) => s.logout);
  const userSettings = useStore((s) => s.userSettings);
  const updateUserSettings = useStore((s) => s.updateUserSettings);
  const currentUser = useStore((s) => s.currentUser);
  const users = useStore((s) => s.users);
  const blockedUserIds = useStore((s) => s.blockedUserIds);
  const currentUserId = useStore((s) => s.currentUser?.id);
  const audienceLists = useWallStore((s) => s.lists);
  const wallPrivacyByUser = useWallStore((s) => s.privacyByUser);
  const unblockUser = useStore((s) => s.unblockUser);

  const [show2FASetup, setShow2FASetup] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showHomeLayout, setShowHomeLayout] = useState(false);
  const [showCoverTheme, setShowCoverTheme] = useState(false);
  const [showCardImage, setShowCardImage] = useState(false);
  const cardImage = useDiscoverCardImageDepth();
  const cardConditions = useUIStore((st) => st.cardConditions);
  const setCardConditions = useUIStore((st) => st.setCardConditions);
  const previewEvent = useStore((state) => state.events.find((e) => Boolean(e.imageUrl)) ?? state.events[0]);
  const [showAvailability, setShowAvailability] = useState(false);
  const [showBlockedUsers, setShowBlockedUsers] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [advancedOpenInMinimal, setAdvancedOpenInMinimal] = useState(false);
  const homeHeroMode = useStore((s) => s.homeHeroMode);
  const conditionsCoverTheme = useStore((s) => s.conditionsCoverTheme);
  const aiHintsHidden = useUIStore((s) => s.aiHintsHidden);
  const setAiHintsHidden = useUIStore((s) => s.setAiHintsHidden);
  const minimalMode = useUIStore((s) => s.minimalMode);
  const toggleMinimalMode = useUIStore((s) => s.toggleMinimalMode);
  const metricsOptOut = useUIStore((s) => s.metricsOptOut);
  const setMetricsOptOut = useUIStore((s) => s.setMetricsOptOut);
  const privacySignal = typeof navigator !== 'undefined' && ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true || navigator.doNotTrack === '1');
  const themePanelRef = useRef<HTMLDivElement>(null);
  const homeLayoutPanelRef = useRef<HTMLDivElement>(null);
  const coverThemePanelRef = useRef<HTMLDivElement>(null);
  const availabilityPanelRef = useRef<HTMLDivElement>(null);
  const buddySeekSectionRef = useRef<HTMLDivElement>(null);
  const chatPrivacySectionRef = useRef<HTMLDivElement>(null);
  const chatHatSectionRef = useRef<HTMLDivElement>(null);
  const chatHatStyle = useUIStore((s) => s.chatHatStyle);
  const customChatHats = useUIStore((s) => s.customChatHats);
  const currentChatHat = chatHatById(chatHatStyle, customChatHats);

  // Keep the expandable panels next to the row that opened them (not below the fold).
  useEffect(() => {
    if (!showThemePicker) return;
    themePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showThemePicker]);
  useEffect(() => {
    if (!showHomeLayout) return;
    homeLayoutPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showHomeLayout]);
  useEffect(() => {
    if (!showCoverTheme) return;
    coverThemePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showCoverTheme]);

  // Deep-links: ?availability=1 / ?section=buddy-seek / ?section=chat / ?section=chat-icon
  useEffect(() => {
    const openAvailability =
      searchParams.get('availability') === '1' || searchParams.get('section') === 'availability';
    const openBuddySeek = searchParams.get('section') === 'buddy-seek';
    const openChat = searchParams.get('section') === 'chat';
    const openChatIcon = searchParams.get('section') === 'chat-icon';
    if (!openAvailability && !openBuddySeek && !openChat && !openChatIcon) return;

    setAdvancedOpenInMinimal(true);
    if (openAvailability) {
      setShowAvailability(true);
      requestAnimationFrame(() => {
        availabilityPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if (openBuddySeek) {
      requestAnimationFrame(() => {
        buddySeekSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if (openChat) {
      requestAnimationFrame(() => {
        chatPrivacySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if (openChatIcon) {
      requestAnimationFrame(() => {
        chatHatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    const next = new URLSearchParams(searchParams);
    next.delete('availability');
    if (openBuddySeek || openAvailability || openChat || openChatIcon) next.delete('section');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const twoFactorEnabled = userSettings.twoFactorEnabled;

  const notificationPrefs = {
    pushMessages: userSettings.notificationPrefs.messages,
    pushReminders: userSettings.notificationPrefs.reminders,
    pushGroupUpdates: userSettings.notificationPrefs.matches,
    pushNewEvents: userSettings.notificationPrefs.matches,
    emailMarketing: userSettings.notificationPrefs.promos,
    emailUpdates: userSettings.notificationPrefs.reminders,
    pushSocial: userSettings.notificationPrefs.social !== false,
  };

  const categoryPrefs = Object.fromEntries(
    CATEGORY_KEYS.map((key) => [key, userSettings.categoryPrefs.includes(key)]),
  ) as Record<(typeof CATEGORY_KEYS)[number], boolean>;

  const handleTogglePref = (key: keyof typeof notificationPrefs) => {
    const storeKey = NOTIF_MAP[key];
    updateUserSettings({
      notificationPrefs: {
        ...userSettings.notificationPrefs,
        [storeKey]: !userSettings.notificationPrefs[storeKey],
      },
    });
    toast.success(t('Οι προτιμήσεις αποθηκεύτηκαν', 'Preferences saved'));
  };

  const handleToggleCategory = (key: (typeof CATEGORY_KEYS)[number]) => {
    const next = categoryPrefs[key]
      ? userSettings.categoryPrefs.filter((c) => c !== key)
      : [...userSettings.categoryPrefs, key];
    updateUserSettings({ categoryPrefs: next });
    toast.success(t('Οι προτιμήσεις κατηγοριών αποθηκεύτηκαν', 'Category preferences saved'));
  };

  const toggleAvailability = (slot: string) => {
    const next = userSettings.availability.includes(slot)
      ? userSettings.availability.filter((s) => s !== slot)
      : [...userSettings.availability, slot];
    updateUserSettings({ availability: next });
    toast.success(t('Η διαθεσιμότητα ενημερώθηκε', 'Availability updated'));
  };

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      user: currentUser,
      settings: userSettings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'parea-data-export.json';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('Η εξαγωγή ξεκίνησε', 'Export started'));
  };

  /** Stub rows stay visible; toast points to an existing useful surface meanwhile. */
  const handleComingSoon = (
    label: string,
    bridge: { path: string; actionLabel: string; hintEl: string; hintEn: string },
  ) => {
    toast.message(t(`${label} — σύντομα διαθέσιμο`, `${label} — coming soon`), {
      description: t(bridge.hintEl, bridge.hintEn),
      action: {
        label: bridge.actionLabel,
        onClick: () => navigate(bridge.path),
      },
    });
  };

  const fineProfileAudience = resolveProfileAudience(userSettings.privacy);
  const visibilityLabel = fineProfileAudience
    ? audienceLabel(fineProfileAudience, t, audienceLists)
    : userSettings.privacy.profileVisibility === 'public'
      ? t('Δημόσιο', 'Public')
      : userSettings.privacy.profileVisibility === 'connections'
        ? t('Nakamas μου', 'My Nakamas')
        : t('Ιδιωτικό', 'Private');
  const myWallPrivacy = wallPrivacyOf(wallPrivacyByUser, currentUserId ?? '');

  const sections = [
    {
      title: t('Ρυθμίσεις λογαριασμού', 'Account Settings'),
      items: [
        {
          icon: Globe,
          label: t('Γλώσσα', 'Language'),
          value: language === 'el' ? 'Ελληνικά' : 'English',
          onClick: () => {
            const next = language === 'el' ? 'en' : 'el';
            setLanguage(next);
          },
        },
        { icon: Palette, label: t('Εμφάνιση & θέμα', 'Appearance & Theme'), value: language === 'el' ? THEME_LABELS[theme as ThemeId]?.el : THEME_LABELS[theme as ThemeId]?.en, onClick: () => setShowThemePicker(!showThemePicker) },
        {
          icon: Minimize2,
          label: t('Μινιμαλιστική προβολή', 'Minimalist view'),
          value: minimalMode ? t('Ενεργή', 'On') : t('Πλήρης', 'Full'),
          onClick: () => {
            toggleMinimalMode();
            toast.message(
              minimalMode
                ? t('Ενεργοποιήθηκε η πλήρης προβολή', 'Full view enabled')
                : t('Ενεργοποιήθηκε η μινιμαλιστική προβολή', 'Minimalist view enabled'),
            );
          },
        },
        { icon: LayoutGrid, label: t('Προβολή αρχικής', 'Home layout'), value: homeHeroMode === 'light' ? t('Σύντομο', 'Compact') : homeHeroMode === 'rich' ? t('Πλήρες', 'Full') : t('Ισορροπημένο', 'Balanced'), onClick: () => setShowHomeLayout(!showHomeLayout) },
        { icon: Layers, label: t('Εξώφυλλο greeting / Πριν πας', 'Greeting / Before you go cover'), value: t(...conditionsCoverThemeLabel(conditionsCoverTheme)), onClick: () => setShowCoverTheme(!showCoverTheme) },
        { icon: ImageIcon, label: t('Εικόνα κάρτας εκδήλωσης', 'Event card photo'), value: t(...CARD_IMAGE_DEPTH_LABELS[cardImage.depth]), onClick: () => setShowCardImage(!showCardImage) },
        {
          icon: CloudSun,
          label: t('«Πριν πας» στις κάρτες', '“Before you go” on cards'),
          value:
            cardConditions === 'always'
              ? t('Σε κάθε εκδήλωση', 'On every event')
              : cardConditions === 'off'
                ? t('Κρυφό', 'Hidden')
                : t('Όταν υπάρχει πρόγνωση', 'When there is a forecast'),
          // One tap moves to the next choice, like Language.
          onClick: () => setCardConditions(cardConditions === 'forecast' ? 'always' : cardConditions === 'always' ? 'off' : 'forecast'),
        },
        {
          icon: MessageCircle,
          label: t('Εικονίδιο συνομιλιών', 'Chat icon'),
          value: currentChatHat ? t(currentChatHat.labelEl, currentChatHat.labelEn) : t('Σκίτσο κάτοψη', 'Drawn plan view'),
          onClick: () => {
            chatHatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
        },
        {
          icon: Bot,
          label: t('Προτάσεις Nakamas AI στις σελίδες', 'Nakamas AI suggestions on pages'),
          value: aiHintsHidden ? t('Κρυμμένες', 'Hidden') : t('Ορατές', 'Shown'),
          onClick: () => {
            setAiHintsHidden(!aiHintsHidden);
            toast.message(aiHintsHidden ? t('Οι προτάσεις AI εμφανίζονται ξανά', 'AI suggestions are shown again') : t('Οι προτάσεις AI κρύφτηκαν', 'AI suggestions hidden'));
          },
        },
        {
          // Φ29 — anonymous counters only (no id, no pages, no names): see src/lib/loyaltyCore.ts.
          icon: Activity,
          label: t('Ανώνυμα στατιστικά επιστροφής', 'Anonymous return statistics'),
          value: privacySignal
            ? t('Ανενεργά (ο browser ζητά απόρρητο)', 'Off (your browser asks for privacy)')
            : metricsOptOut
              ? t('Ανενεργά', 'Off')
              : t('Ενεργά — χωρίς αναγνωριστικό', 'On — no identifier'),
          onClick: () => {
            if (privacySignal) {
              toast.message(t('Ο browser σου στέλνει σήμα απορρήτου (GPC/DNT): δεν στέλνουμε τίποτα.', 'Your browser sends a privacy signal (GPC/DNT): we send nothing.'));
              return;
            }
            const next = !metricsOptOut;
            setMetricsOptOut(next);
            if (next) clearLoyaltyData();
            toast.message(
              next
                ? t('Δεν στέλνεται πια τίποτα — και σβήστηκε ό,τι κρατούσε η συσκευή.', 'Nothing is sent any more — and what this device kept was erased.')
                : t('Στέλνονται μόνο: ενεργή μέρα, εβδομάδα πρώτης χρήσης και πλήθος βασικών ενεργειών. Κανένα όνομα ή αναγνωριστικό.', 'Only sent: active day, first-use week and counts of key actions. No name or identifier.'),
            );
          },
        },
        {
          icon: CreditCard,
          label: t('Μέθοδοι πληρωμής', 'Payment Methods'),
          value: t('Σύντομα', 'Soon'),
          onClick: () =>
            handleComingSoon(t('Μέθοδοι πληρωμής', 'Payment Methods'), {
              path: '/wallet',
              actionLabel: t('Πορτοφόλι', 'Wallet'),
              hintEl: 'Εν τω μεταξύ δες το πορτοφόλι και τις κινήσεις σου.',
              hintEn: 'Meanwhile, open your wallet and activity.',
            }),
        },
      ],
    },
    {
      title: t('Απόρρητο & ασφάλεια', 'Privacy & Security'),
      items: [
        { icon: Eye, label: t('Ορατότητα προφίλ', 'Profile Visibility'), value: visibilityLabel, onClick: () => navigate('/profile?tab=privacy') },
        {
          icon: Newspaper,
          label: t('Τοίχος & κοινό δημοσιεύσεων', 'Wall & post audience'),
          value: audienceLabel(myWallPrivacy.defaultAudience, t, audienceLists),
          onClick: () => navigate('/profile?tab=privacy#wall-privacy'),
        },
        {
          icon: Ban,
          label: t('Μπλοκαρισμένοι', 'Blocked Users'),
          value:
            blockedUserIds.length === 0
              ? t('Κανένας', 'None')
              : String(blockedUserIds.length),
          onClick: () => setShowBlockedUsers(true),
        },
        { icon: Lock, label: t('2FA', '2FA'), value: twoFactorEnabled ? t('Ενεργό', 'Active') : t('Ανενεργό', 'Inactive'), onClick: () => setShow2FASetup(!show2FASetup) },
      ],
    },
    {
      title: t('Ειδοποιήσεις', 'Notifications'),
      items: [
        { icon: Bell, label: t('Προτιμήσεις ειδοποιήσεων', 'Notification Preferences'), value: t('Προσαρμοσμένες', 'Custom'), onClick: () => setShowNotifications(!showNotifications) },
      ],
    },
  ];

  usePublishPageSnapshot({
    titleEl: 'Ρυθμίσεις & απόρρητο',
    titleEn: 'Settings & Privacy',
    summaryEl: 'Θέμα, απόρρητο, ειδοποιήσεις, διαθεσιμότητα',
    summaryEn: 'Theme, privacy, notifications, availability',
  });

  const isSearching = settingsSearch.trim().length > 0;
  const hideAdvancedInMinimal = minimalMode && !isSearching && !advancedOpenInMinimal;

  const essentialMinimalItems = [
    sections[0].items[2], // Μινιμαλιστική προβολή
    sections[0].items[0], // Γλώσσα
    sections[0].items[1], // Εμφάνιση & θέμα
    sections[2].items[0], // Προτιμήσεις ειδοποιήσεων
    sections[1].items[0], // Ορατότητα προφίλ
  ];

  return (
    <div className={cn('max-w-full mx-auto animate-in slide-in-from-bottom-4 duration-500 fade-in pb-24 md:pb-10', minimalMode ? 'space-y-6' : 'space-y-4')}>
      <div className="mb-2">
        <h1 className={cn(APP_TYPO.pageTitle, a.head)}>{t('Ρυθμίσεις & απόρρητο', 'Settings & Privacy')}</h1>
      </div>

      <div className="relative">
        <Search className={cn('absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none', a.muted)} aria-hidden />
        <input
          type="search"
          value={settingsSearch}
          onChange={(e) => setSettingsSearch(e.target.value)}
          placeholder={t('Αναζήτηση ρύθμισης…', 'Search settings…')}
          aria-label={t('Αναζήτηση ρύθμισης', 'Search settings')}
          className={cn('search-control w-full h-9 pl-9 pr-3 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand/40', a.inputBg)}
        />
      </div>

      {minimalMode && !isSearching ? (
        <div className="space-y-5">
          <div className="minimal-group-card overflow-hidden">
            <div className="minimal-inset-list">
              {essentialMinimalItems.map((item, i) => {
                const Icon = item.icon;
                return (
                  <div
                    key={i}
                    {...(item.onClick ? pressable<HTMLDivElement>(() => item.onClick!()) : {})}
                    className="group flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 transition-colors cursor-pointer hover:bg-ink/[0.03]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <Icon className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                      <span className={cn('text-sm font-medium truncate', a.head)}>{item.label}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={cn('card-copy font-medium', a.sub)}>{item.value}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-accent/75 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setAdvancedOpenInMinimal((v) => !v)}
                aria-expanded={advancedOpenInMinimal}
                className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.03]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <SlidersHorizontal className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                  <span className={cn('text-sm font-medium truncate', a.head)}>
                    {t('Προχωρημένες ρυθμίσεις & απόρρητο', 'Advanced settings & privacy')}
                  </span>
                </div>
                <ChevronDown
                  className={cn('h-4 w-4 shrink-0 text-accent/75 transition-transform duration-200', advancedOpenInMinimal && 'rotate-180')}
                  aria-hidden
                />
              </button>
            </div>
          </div>

          {showThemePicker && !advancedOpenInMinimal && (
            <div ref={themePanelRef} className="scroll-mt-24">
              <div className="minimal-group-card p-5">
                <h3 className={cn('font-bold text-sm mb-3', a.head)}>{t('Επιλογή θέματος', 'Choose Theme')}</h3>
                <ThemePicker variant="grid" />
              </div>
            </div>
          )}
        </div>
      ) : null}

      {!hideAdvancedInMinimal && sections.map((section, idx) => {
        const items = settingsSearch.trim()
          ? section.items.filter((item) =>
              item.label.toLowerCase().includes(settingsSearch.trim().toLowerCase()),
            )
          : section.items;
        if (items.length === 0) return null;
        return (
        <div key={idx} className="space-y-3">
          <h2 className={cn("text-xs font-bold tracking-wider mb-3", a.sectionHead)}>{section.title}</h2>
          <Card className={a.divider}>
            <div className={cn("divide-y", a.divider)}>
              {items.map((item, i) => {
                const Icon = item.icon;
                return (
                  <div key={i} {...(item.onClick ? pressable<HTMLDivElement>(() => item.onClick!()) : {})} className={cn("flex items-center justify-between p-4 transition-colors", cn("cursor-pointer", a.itemHover))}>
                    <div className="flex items-center gap-3">
                      <Icon className={cn("w-4 h-4", a.muted)} />
                      <span className={cn("text-sm font-medium", a.head)}>{item.label}</span>
                    </div>
                    <span className={cn("card-copy font-medium", a.sub)}>{item.value}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Expandables sit under Account Settings so theme/layout are visible on first tap. */}
          {idx === 0 && showThemePicker && (
            <div ref={themePanelRef} className="scroll-mt-24">
              <Card className="p-5">
                <h3 className={cn("font-bold text-sm mb-3", a.head)}>{t('Επιλογή θέματος', 'Choose Theme')}</h3>
                <ThemePicker variant="grid" />
              </Card>
            </div>
          )}
          {idx === 0 && showHomeLayout && (
            <div ref={homeLayoutPanelRef} className="scroll-mt-24">
              <Card className="p-5">
                <h3 className={cn("font-bold text-sm mb-3", a.head)}>{t('Προβολή αρχικής', 'Home layout')}</h3>
                <HomeHeroModeSetting />
              </Card>
            </div>
          )}
          {idx === 0 && showCoverTheme && (
            <div ref={coverThemePanelRef} className="scroll-mt-24">
              <Card className="p-5">
                <h3 className={cn("font-bold text-sm mb-3", a.head)}>{t('Εξώφυλλο greeting / Πριν πας', 'Greeting / Before you go cover')}</h3>
                <ConditionsCoverThemeSetting />
              </Card>
            </div>
          )}
          {idx === 0 && showCardImage && (
            <div className="scroll-mt-24">
              <Card className="p-5">
                <h3 className={cn("font-bold text-sm mb-3", a.head)}>{t('Εικόνα κάρτας εκδήλωσης', 'Event card photo')}</h3>
                <DiscoverCardImagePicker expanded depth={cardImage.depth} options={cardImage.options} onChange={cardImage.setDepth} />
                {/* One place for this choice: a real card shows the result while you pick. */}
                {previewEvent && (
                  <div className="mt-3 max-w-sm" data-card-image-preview="" aria-label={t('Προεπισκόπηση κάρτας', 'Card preview')} role="group">
                    <p className={cn('mb-2 text-xs font-bold', a.sub)}>{t('Προεπισκόπηση', 'Preview')}</p>
                    <div inert className="pointer-events-none">
                      <EventCard event={previewEvent} imageDepth={cardImage.depth} />
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}
          {idx === 0 && (
            <div ref={chatHatSectionRef} className="scroll-mt-24">
              <Card className="p-5">
                <ChatHatSettingsPanel />
              </Card>
            </div>
          )}
        </div>
        );
      })}

      {!hideAdvancedInMinimal && (
        <>
          <div ref={buddySeekSectionRef}>
            <BuddySeekPrivacySettings />
          </div>
          <div ref={chatPrivacySectionRef} className="scroll-mt-24">
            <ChatPrivacySettingsPanel />
          </div>
        </>
      )}

      <Modal
        open={showBlockedUsers}
        onClose={() => setShowBlockedUsers(false)}
        title={t('Μπλοκαρισμένοι χρήστες', 'Blocked users')}
        size="md"
      >
        {blockedUserIds.length === 0 ? (
          <p className={cn('card-copy', a.sub)}>
            {t(
              'Δεν έχεις αποκλείσει κανέναν. Από τις συνδέσεις μπορείς να αποκλείσεις χρήστες.',
              'You have not blocked anyone. You can block users from Connections.',
            )}
          </p>
        ) : (
          <ul className="space-y-2">
            {blockedUserIds.map((id) => {
              const u = users.find((x) => x.id === id);
              return (
                <li
                  key={id}
                  className={cn(
                    'flex items-center justify-between gap-3 rounded-xl border px-3 py-2',
                    a.divider,
                  )}
                >
                  <div className="min-w-0">
                    <p className={cn('text-sm font-bold truncate', a.head)}>{u?.name ?? id}</p>
                    {u?.city && <p className={cn('text-xs', a.sub)}>{formatLocationArea(u.city, language)}</p>}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      unblockUser(id);
                      toast.success(
                        t(
                          `Ξεκλείδωσε ο/η ${u?.name ?? id}`,
                          `Unblocked ${u?.name ?? id}`,
                        ),
                      );
                    }}
                  >
                    {t('Ξεκλείδωμα', 'Unblock')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => setShowBlockedUsers(false)}>
            {t('Κλείσιμο', 'Close')}
          </Button>
        </div>
      </Modal>

      {/* 2FA Setup / Disable */}
      {show2FASetup && (
        <Card className={cn("p-5 border", a.twofaBg)}>
          <h3 className={cn("font-bold text-sm mb-2", a.head)}>
            {twoFactorEnabled ? t('Διαχείριση 2FA', 'Manage 2FA') : t('Ρύθμιση 2FA', 'Setup 2FA')}
          </h3>
          <p className={cn("card-copy mb-4", a.sub)}>
            {twoFactorEnabled
              ? t('Το 2FA είναι ενεργό. Μπορείς να το απενεργοποιήσεις αν χρειαστεί.', '2FA is active. You can disable it if needed.')
              : t('Πρόσθεσε ένα επιπλέον επίπεδο ασφάλειας', 'Add an extra layer of security')}
          </p>
          {twoFactorEnabled ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                updateUserSettings({ twoFactorEnabled: false });
                setShow2FASetup(false);
                toast.success(t('Το 2FA απενεργοποιήθηκε', '2FA disabled'));
              }}
            >
              {t('Απενεργοποίηση', 'Disable')}
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => {
                updateUserSettings({ twoFactorEnabled: true });
                setShow2FASetup(false);
                toast.success(t('Το 2FA ενεργοποιήθηκε', '2FA enabled'));
              }}
            >
              {t('Ενεργοποίηση', 'Enable')}
            </Button>
          )}
        </Card>
      )}

      {/* Notifications Prefs */}
      {showNotifications && (
        <div className="space-y-4">
          <Card className="p-5">
            <h3 className={cn("font-bold text-sm mb-4", a.head)}>{t('Γενικές ειδοποιήσεις', 'General Notifications')}</h3>
            <div className="space-y-3">
              {[
                { key: 'pushMessages', label: t('Μηνύματα ομάδας', 'Group messages') },
                { key: 'pushSocial', label: t('Δραστηριότητα τοίχου (σχόλια, αντιδράσεις, ετικέτες)', 'Wall activity (comments, reactions, tags)') },
                { key: 'pushReminders', label: t('Υπενθυμίσεις', 'Event reminders') },
                { key: 'pushGroupUpdates', label: t('Ενημερώσεις ομάδας', 'Group updates') },
                { key: 'pushNewEvents', label: t('Νέες εκδηλώσεις', 'New events nearby') },
                { key: 'emailMarketing', label: t('Email προωθητικά', 'Promotional emails') },
                { key: 'emailUpdates', label: t('Email ενημερώσεις', 'Email updates') },
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between">
                  <span className={cn("text-sm font-medium", a.sub)}>{label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationPrefs[key as keyof typeof notificationPrefs]}
                    aria-label={label}
                    className={cn("relative w-9 h-5 rounded-full transition-colors cursor-pointer", notificationPrefs[key as keyof typeof notificationPrefs] ? a.toggleOn : (a.isDark ? 'bg-gray-700' : 'bg-gray-300'))}
                    onClick={() => handleTogglePref(key as keyof typeof notificationPrefs)}
                  >
                    <div className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform", notificationPrefs[key as keyof typeof notificationPrefs] ? 'translate-x-4' : 'translate-x-0.5')} />
                  </button>
                </label>
              ))}
            </div>
            <div className="mt-4 border-t border-border pt-3">
              <p className={cn('mb-2 text-xs font-bold', a.head)}>{t('Σύνοψη', 'Digest')}</p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['morning', 'Πρωί', 'Morning'],
                    ['afternoon', 'Απόγευμα', 'Afternoon'],
                    ['off', 'Όλες μία-μία', 'Every item'],
                  ] as const
                ).map(([key, el, en]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={(userSettings.notificationPrefs.digest ?? 'morning') === key}
                    onClick={() => {
                      updateUserSettings({
                        notificationPrefs: { ...userSettings.notificationPrefs, digest: key },
                      });
                      toast.success(t('Οι προτιμήσεις αποθηκεύτηκαν', 'Preferences saved'));
                    }}
                    className={cn(
                      'filter-chip inline-flex h-[1.75rem] items-center rounded-full border px-3 text-xs font-bold leading-none',
                      (userSettings.notificationPrefs.digest ?? 'morning') === key
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border bg-surface-raised text-ink',
                    )}
                  >
                    {t(el, en)}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className={cn("font-bold text-sm mb-1", a.head)}>{t('Κατηγορίες', 'Categories')}</h3>
            <p className={cn("text-xs mb-4", a.muted)}>{t('Ειδοποίηση μόνο για αυτές τις κατηγορίες', 'Get notified for these categories only')}</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { key: 'liveMusic', label: t('Μουσική', 'Live Music') },
                { key: 'theater', label: t('Θέατρο', 'Theater') },
                { key: 'hiking', label: t('Πεζοπορία', 'Hiking') },
                { key: 'cinema', label: t('Σινεμά', 'Cinema') },
                { key: 'boardGames', label: t('Επιτραπέζια', 'Board Games') },
                { key: 'wellness', label: t('Ευεξία', 'Wellness') },
                { key: 'festivals', label: t('Φεστιβάλ', 'Festivals') },
                { key: 'workshops', label: t('Εργαστήρια', 'Workshops') },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => handleToggleCategory(key as (typeof CATEGORY_KEYS)[number])}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-bold border transition-colors",
                    categoryPrefs[key as keyof typeof categoryPrefs] ? a.catOn : a.catOff
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {!hideAdvancedInMinimal && (
      <div ref={availabilityPanelRef}>
        <h2 className={cn("text-xs font-bold tracking-wider mb-3", a.sectionHead)}>{tu('Διαθεσιμότητα', 'Availability')}</h2>
        <Card className={a.divider}>
          <div
            className={cn("flex items-center justify-between p-4 cursor-pointer transition-colors", a.itemHover)}
            {...pressable<HTMLDivElement>(() => setShowAvailability(!showAvailability))}
            aria-expanded={showAvailability}
          >
            <span className={cn("text-sm font-medium", a.head)}>{t('Η διαθεσιμότητά σου', 'When you are available')}</span>
            <Badge variant="neutral">{userSettings.availability.length} {t('χρονοθήκες', 'slots')}</Badge>
          </div>
          {showAvailability && (
            <div className={cn("px-4 pb-4 flex flex-wrap gap-2 border-t pt-4", a.divider)}>
              {[
                { id: 'weekends', label: t('Σαββατοκύριακα', 'Weekends') },
                { id: 'weekday_evenings', label: t('Βράδια καθημερινών', 'Weekday evenings') },
                { id: 'weekday_mornings', label: t('Πρωινά καθημερινών', 'Weekday mornings') },
              ].map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => toggleAvailability(slot.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors',
                    userSettings.availability.includes(slot.id) ? a.catOn : a.catOff,
                  )}
                >
                  {slot.label}
                </button>
              ))}
              <div className="basis-full pt-2 space-y-1.5">
                <button
                  type="button"
                  disabled={userSettings.availability.length === 0}
                  onClick={() => {
                    const next = scheduleFromCoarseAvailability(userSettings.availability);
                    writeStoredHomeSchedule(next, currentUser?.id);
                    const encoded = serializeHomeSchedule(next);
                    const params = new URLSearchParams();
                    if (encoded.wd) params.set('wd', encoded.wd);
                    if (encoded.tw) params.set('tw', encoded.tw);
                    if (encoded.hrs) params.set('hrs', encoded.hrs);
                    if (encoded.on) params.set('on', encoded.on);
                    navigate(params.toString() ? `/?${params.toString()}` : '/');
                    toast.success(
                      t('Εφαρμόστηκε στην ανακάλυψη', 'Applied to Discover'),
                    );
                  }}
                  className="text-xs font-bold text-accent min-h-8 disabled:opacity-40"
                >
                  {t('Εφαρμογή στην ανακάλυψη', 'Apply to Discover')}
                </button>
              </div>
            </div>
          )}
        </Card>
      </div>
      )}

      {!hideAdvancedInMinimal && (
      <div>
        <h2 className={cn("text-xs font-bold tracking-wider mb-3", a.sectionHead)}>{tu('Ενεργές Συνεδρίες', 'Active Sessions')}</h2>
        <Card>
          <div className={cn("divide-y", a.divider)}>
            <div className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                <Smartphone className={cn("w-4 h-4", a.iconColor)} />
                <div>
                  <span className={cn("text-sm font-medium", a.head)}>{t('iPhone 15 Pro (demo)', 'iPhone 15 Pro (demo)')}</span>
                  <p className={cn("text-xs font-medium", a.muted)}>{t('Αθήνα, GR', 'Athens, GR')} • {t('Τώρα', 'Now')}</p>
                </div>
              </div>
              <span className={cn("text-2xs font-bold px-2 py-0.5 rounded-full", a.sessionBadge)}>{t('Τρέχουσα', 'Current')}</span>
            </div>
            <div className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                <Laptop className={cn("w-4 h-4", a.muted)} />
                <div>
                  <span className={cn("text-sm font-medium", a.head)}>{t('Chrome • Windows (demo)', 'Chrome • Windows (demo)')}</span>
                  <p className={cn("text-xs font-medium", a.muted)}>{t('Αθήνα · πριν από 2 ώρες', 'Athens, GR • 2h ago')}</p>
                </div>
              </div>
              <button
                type="button"
                className="tap-area-y text-2xs font-bold text-red-500 hover:text-red-700"
                onClick={() => toast.success(t('Η συνεδρία τερματίστηκε (demo)', 'Session ended (demo)'))}
              >
                {t('Αποσύνδεση', 'Log out')}
              </button>
            </div>
          </div>
        </Card>
      </div>
      )}

      {!hideAdvancedInMinimal && (
      <div>
        <h2 className={cn("text-xs font-bold tracking-wider mb-3", a.sectionHead)}>{tu('Δεδομένα', 'Data')}</h2>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Download className={cn("w-4 h-4", a.muted)} />
              <div>
                <span className={cn("text-sm font-medium", a.head)}>{t('Εξαγωγή δεδομένων', 'Export your data')}</span>
                <p className={cn("text-xs font-medium", a.muted)}>{t('Κατέβασε αντίγραφο', 'Download a copy of your data')}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" className="text-xs" onClick={handleExportData}>{t('Λήψη', 'Download')}</Button>
          </div>
        </Card>
      </div>
      )}

      {/* Logout / Delete */}
      {minimalMode ? (
        <div className="pt-2 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => { logout(); navigate('/login'); }}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent hover:bg-accent/[0.08] transition-colors"
          >
            <LogOut className="h-4 w-4 stroke-[1.6]" aria-hidden />
            <span>{t('Αποσύνδεση', 'Log out')}</span>
          </button>
          <button
            type="button"
            className={cn('text-xs font-medium transition-colors py-1.5', a.isDark ? 'text-red-400/75 hover:text-red-300' : 'text-red-500/80 hover:text-red-600')}
            onClick={() => setShowDeleteModal(true)}
          >
            {t('Διαγραφή λογαριασμού', 'Delete account')}
          </button>
        </div>
      ) : (
        <div className="pt-4 space-y-3">
          <Button
            variant="outline"
            className={cn("w-full", a.isDark ? "text-red-400 border-red-800/40 hover:bg-red-900/10" : "text-red-600 border-red-200 hover:bg-red-50")}
            onClick={() => { logout(); navigate('/login'); }}
          >
            <LogOut className="w-4 h-4 mr-2" /> {t('Αποσύνδεση', 'Log out')}
          </Button>
          <button
            type="button"
            className={cn("w-full text-sm font-medium transition-colors py-2", a.isDark ? "text-red-500/70 hover:text-red-400" : "text-red-400 hover:text-red-600")}
            onClick={() => setShowDeleteModal(true)}
          >
            {t('Διαγραφή λογαριασμού', 'Delete account')}
          </button>
        </div>
      )}

      <Modal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title={t('Διαγραφή λογαριασμού;', 'Delete account?')}
        size="md"
      >
        <p className="card-copy mb-4 text-ink-muted">
          {t('Αυτή είναι demo ροή — καμία πραγματική διαγραφή δεν γίνεται.', 'This is a demo flow — no real deletion occurs.')}
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => setShowDeleteModal(false)}>{t('Ακύρωση', 'Cancel')}</Button>
          <Button
            variant="outline"
            className="text-red-600 border-red-200"
            data-autofocus
            onClick={() => {
              setShowDeleteModal(false);
              toast.info(t('Η διαγραφή ακυρώθηκε (demo)', 'Deletion cancelled (demo)'));
            }}
          >
            {t('Επιβεβαίωση demo', 'Confirm demo')}
          </Button>
        </div>
      </Modal>

      {/* Version — bilingual label; build stamp stays technical */}
      <div className="text-center pt-2 pb-4">
        <div
          className={cn(
            "flex items-center justify-center gap-1 text-xs font-medium",
            minimalMode ? "text-ink-muted" : a.isDark ? "text-gray-600" : "text-gray-300",
          )}
        >
          <Info className="w-3 h-3" aria-hidden />
          <span>{t(`Nakamas έκδ. ${APP_VERSION}`, `Nakamas v${APP_VERSION}`)}</span>
        </div>
      </div>
    </div>
  );
}
