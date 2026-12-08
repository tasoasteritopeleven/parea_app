import React, { ReactNode, Suspense, lazy, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useUIStore } from '../../store/uiStore';
import { Toaster, toast } from 'sonner';
import { STORAGE_FULL_EVENT } from '../../lib/safeStorage';
import {
  Compass, CalendarCheck, ShieldCheck, Menu, Bell,
  Grid, Hash, TrendingUp, Bookmark, History, Flag, Library,
  Users, UserPlus, Settings, HelpCircle, Plus, User, X, MapPin, Calendar, PlusSquare, CreditCard, BadgeCheck, Terminal, Search, MessageSquare, Newspaper,
  Trophy, Zap, ChevronsLeft, ChevronsRight, ChevronDown, BookOpen, Minimize2, Maximize2
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useStore } from '../../store';
import { useThemeStyles } from '../../hooks/useThemeStyles';
import { UserMenu } from './UserMenu';
import { PlansFormingSidebarReopenTab } from '../buddySeek/PlansFormingSidebarReopenTab';
import { isPlansRailRoute } from '../../lib/plansFormingRail';
import { pageTitleForPath } from '../../lib/pageTitle';
import { tierLabelEl, tierLabelEn } from '../../lib/trust';
import { PlansFormingSheetGate } from '../buddySeek/PlansFormingSheetGate';
import { PlansFormingHeaderButton, PlansFormingMobileFab } from '../buddySeek/PlansFormingMobileFab';
import { MobileDock } from './MobileDock';
import { BottomNav } from './BottomNav';
import { MinimalMenuOverlay } from './MinimalMenuOverlay';
import { prefetchPath } from '../../lib/routeLoaders';
import { PopupChatRoot } from '../chat/PopupChatRoot';
import { DemoModeBanner } from '../common/DemoModeBanner';
import { useRealtimeChat } from '../../hooks/useRealtimeChat';
import { useFirebaseAuth } from '../../hooks/useFirebaseAuth';
import { CopilotLauncher } from '../copilot/CopilotLauncher';
import { useCopilotStore } from '../../store/copilotStore';
import { isOrganizerUser, isPlatformAdmin } from '../../lib/roles';

const CopilotPanel = lazy(() =>
  import('../copilot/CopilotPanel').then((m) => ({ default: m.CopilotPanel })),
);
const PlansFormingSidebar = lazy(() => import('../buddySeek/PlansFormingSidebar').then((m) => ({ default: m.PlansFormingSidebar })));
const GlobalWeatherSheet = lazy(() =>
  import('../conditions/WeatherSheet').then((m) => ({ default: m.WeatherSheet })),
);
import { DESKTOP_DOCK_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { useWallUnreadCount } from '../../hooks/useWallUnreadCount';
import { useLiveCatalogDates } from '../../hooks/useLiveCatalogDates';
import { useSeeAgainSync } from '../../hooks/useSeeAgainSync';
import { useLoyaltyMetrics } from '../../hooks/useLoyaltyMetrics';
import { useEnsurePendingFeedbackNotification } from '../../hooks/useEnsurePendingFeedbackNotification';
import { useConditionsAlerts } from '../../hooks/useConditionsAlerts';
import { useNotificationsToggle } from '../../hooks/useNotificationsToggle';

function useUnreadCount() {
  const notifications = useStore(state => state.notifications);
  const userId = useStore(state => state.currentUser?.id ?? null);
  const wallUnread = useWallUnreadCount();
  // The bell covers wall activity too (comments, reactions, tags) — one place to look.
  return notifications.filter(n => !n.read && (!n.forUserId || n.forUserId === userId)).length + wallUnread;
}
import { useLanguage } from '../../lib/i18n';
import { isActiveBuddiesTheme, isDarkTheme } from '../../lib/themes';
import { PhotoOrInitials } from '../common/PhotoOrInitials';
import { StrawHatMark } from '../illustrations/StrawHatMark';
import { APP_VERSION } from '../../lib/appVersion';

// ─────────────────────────────────────────────
// NakamasLogo — SVG ψάθινο καπέλο με αχυρωτό στέλεχος
// ─────────────────────────────────────────────
function NakamasLogo({
  className,
  compact = false,
  onClick,
}: {
  className?: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const { t } = useLanguage();
  const theme = useStore((state) => state.theme);
  const logoTextColor = theme === 'activebuddies' ? 'text-[hsl(220_14%_12%)]' : theme === 'activebuddies-dark' ? 'text-[hsl(210_20%_92%)]' : theme === 'vibrant' ? 'text-fuchsia-700' : theme === 'vibrant-dark' ? 'text-fuchsia-500' : 'text-accent';
  return (
    <Link
      to="/"
      onClick={onClick}
      aria-label={t('Αρχική', 'Home')}
      className={cn("nakamas-logo tap-area flex items-baseline font-extrabold tracking-tight font-['Poppins']", logoTextColor, className)}
    >
      <div className="relative inline-block">
        <StrawHatMark
          variant="threeQuarter"
          className="absolute -top-[0.83em] -left-[0.55em] w-[1.8em] h-[1.8em] origin-center -rotate-[8deg] z-10 pointer-events-none drop-shadow"
        />
        <span className="relative z-0 leading-none">N</span>
      </div>
      <span className={cn("leading-none", compact && "hidden")}>akamas</span>
    </Link>
  );
}

// ─────────────────────────────────────────────
// NavItem
// ─────────────────────────────────────────────
interface NavItemProps {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  compact?: boolean;
  /** Icon-only rail σε όλα τα widths (collapsed sidebar). */
  rail?: boolean;
  /** Unread count shown next to the label (or as a dot on the icon rail). */
  badge?: number;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}

function NavItem({
  to,
  icon: Icon,
  label,
  compact = false,
  rail = false,
  badge = 0,
  onClick,
}: NavItemProps) {
  const tok = useThemeStyles();
  const containerClass = rail
    ? 'justify-center px-0 py-3'
    : compact
      ? 'justify-center px-0 py-3 lg:justify-start lg:px-3 lg:py-2'
      : 'justify-start px-3 py-2';
  const iconClass = rail
    ? 'h-[22px] w-[22px] shrink-0'
    : compact
      ? 'h-[22px] w-[22px] lg:h-4 lg:w-4 shrink-0'
      : 'h-4 w-4 shrink-0';
  const textClass = rail ? 'hidden' : compact ? 'hidden lg:block' : 'block';

  return (
    <NavLink
      to={to}
      title={badge > 0 ? `${label} (${badge})` : label}
      aria-label={badge > 0 ? `${label} (${badge})` : undefined}
      // Start loading the page while the pointer or focus is on its link.
      onClick={onClick}
      onMouseEnter={() => prefetchPath(to)}
      onFocus={() => prefetchPath(to)}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-xl lg:rounded-lg text-sm font-medium transition-colors group min-h-11',
          containerClass,
          isActive ? tok.navActive : tok.navInactive
        )
      }
    >
      <span className="relative inline-flex">
        <Icon className={iconClass} />
        {badge > 0 && (rail || compact) && (
          <span className={cn('absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--color-surface-raised)] bg-accent', !rail && 'lg:hidden')} aria-hidden />
        )}
      </span>
      <span className={textClass}>{label}</span>
      {badge > 0 && !rail && (
        <span className={cn('ml-auto rounded-full bg-accent px-1.5 py-0.5 text-count font-bold leading-none text-accent-fg tabular-nums', compact && 'hidden lg:inline')} aria-hidden>
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </NavLink>
  );
}

// ─────────────────────────────────────────────
// NavSection
// ─────────────────────────────────────────────
interface NavSectionProps {
  /** Stable id (persisted collapse state). */
  id: string;
  title: string;
  /** Routes inside the section — the section auto-opens when one is active. */
  paths: string[];
  children: ReactNode;
  compact?: boolean;
  rail?: boolean;
}

function NavSection({ id, title, paths, children, compact = false, rail = false }: NavSectionProps) {
  const theme = useStore((state) => state.theme);
  const { pathname } = useLocation();
  const collapsedIds = useUIStore((s) => s.navCollapsed);
  const toggle = useUIStore((s) => s.toggleNavSection);
  const isDark = isDarkTheme(theme);
  const isAB = isActiveBuddiesTheme(theme);
  const containsActive = paths.some((p) => (p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`)));
  const collapsed = collapsedIds.includes(id) && !containsActive;
  const listId = `nav-section-${id}`;
  const count = Array.isArray(children) ? children.filter(Boolean).length : 1;
  // Collapsing only applies where titles are visible (full drawer, or lg+ when not a rail).
  const listHidden = rail ? '' : compact ? (collapsed ? 'lg:hidden' : '') : collapsed ? 'hidden' : '';
  return (
    <div className="mb-2 lg:mb-4">
      {(compact || rail) && <div className={cn("h-px my-4 mx-4", rail ? "block" : "block lg:hidden", isDark ? "bg-gray-700" : "bg-gray-200")} />}
      <h3 className={cn('mb-1', rail ? 'hidden' : compact ? 'hidden lg:block' : 'block')}>
        <button
          type="button"
          onClick={() => toggle(id)}
          aria-expanded={!collapsed}
          aria-controls={listId}
          disabled={containsActive}
          title={containsActive ? undefined : collapsed ? title : undefined}
          className={cn(
            'w-full flex items-center justify-between gap-2 px-3 py-1.5 min-h-9 rounded-lg text-xs font-bold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default',
            isDark ? 'text-gray-400 hover:text-gray-200 hover:bg-white/5' : isAB ? 'text-[hsl(220_11%_34%)] hover:bg-gray-100/70' : 'text-[#6B7280] hover:text-gray-900 hover:bg-gray-50',
          )}
        >
          <span className="truncate text-left">{title}</span>
          <span className="flex items-center gap-1.5 shrink-0">
            {collapsed && <span className="text-count font-semibold tabular-nums opacity-70">{count}</span>}
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200 motion-reduce:transition-none', collapsed ? '-rotate-90' : 'rotate-0', containsActive && 'opacity-40')} aria-hidden />
          </span>
        </button>
      </h3>
      <div id={listId} className={cn("space-y-1.5 lg:space-y-0.5", listHidden)}>{children}</div>
    </div>
  );
}

// ─────────────────────────────────────────────
// NavLinks
// ─────────────────────────────────────────────
function NavLinks({ compact = false, rail = false }: { compact?: boolean; rail?: boolean }) {
  const { t, tu } = useLanguage();
  const { toggle: toggleNotifications } = useNotificationsToggle();
  const currentUser = useStore((s) => s.currentUser);
  // Same predicate as CommandPalette and the copilot (lib/roles.ts).
  const isAdmin = isPlatformAdmin(currentUser);
  const isOrganizer = isOrganizerUser(currentUser);

  return (
    <>
      <NavSection id="explore" paths={['/', '/categories', '/tags', '/collections', '/nearby']} title={tu('Εξερεύνηση & ανακάλυψη', 'Explore & Discover')} compact={compact} rail={rail}>
        <NavItem to="/" icon={Compass} label={t('Ανακάλυψη εκδηλώσεων', 'Discover Events')} compact={compact} rail={rail} />
        <NavItem to="/categories" icon={Grid} label={t('Κατηγορίες', 'Categories')} compact={compact} rail={rail} />
        <NavItem to="/tags" icon={Hash} label={t('Ετικέτες', 'Tags')} compact={compact} rail={rail} />
        <NavItem to="/collections" icon={Library} label={t('Συλλογές', 'Collections')} compact={compact} rail={rail} />
        <NavItem to="/nearby" icon={MapPin} label={t('Τοπικές ομάδες', 'Local Groups')} compact={compact} rail={rail} />
      </NavSection>

      <NavSection id="experience" paths={['/agenda', '/plans', '/night', '/buddy-seek', '/saved', '/history']} title={tu('Η Εμπειρία μου', 'My Experience')} compact={compact} rail={rail}>
        <NavItem to="/agenda" icon={Calendar} label={t('Το Ημερολόγιό μου', 'My Calendar')} compact={compact} rail={rail} />
        <NavItem to="/plans" icon={CalendarCheck} label={t('Τα Σχέδιά μου', 'My Plans')} compact={compact} rail={rail} />
        <NavItem to="/buddy-seek" icon={UserPlus} label={t('Βρες Nakamas', 'Find Nakamas')} compact={compact} rail={rail} />
        <NavItem to="/saved" icon={Bookmark} label={t('Αποθηκευμένες', 'Saved')} compact={compact} rail={rail} />
        <NavItem to="/history" icon={History} label={t('Ιστορικό', 'History')} compact={compact} rail={rail} />
      </NavSection>

      <NavSection id="community" paths={['/wall', '/connections', '/chats', '/chat', '/leaderboard', '/challenges', '/achievements', '/u']} title={tu('Κοινότητα', 'Community')} compact={compact} rail={rail}>
        <NavItem to="/wall" icon={Newspaper} label={t('Τοίχος Nakamas', 'Nakamas Wall')} compact={compact} rail={rail} />
        <NavItem to="/connections" icon={Users} label={t('Οι Nakamas μου', 'My Nakamas')} compact={compact} rail={rail} />
        <NavItem to="/chats" icon={MessageSquare} label={t('Συνομιλίες', 'Chats')} compact={compact} rail={rail} />
        <NavItem to="/leaderboard" icon={Trophy} label={t('Κατάταξη', 'Leaderboard')} compact={compact} rail={rail} />
        <NavItem to="/challenges" icon={Zap} label={t('Προκλήσεις', 'Challenges')} compact={compact} rail={rail} />
      </NavSection>

      <NavSection id="host" paths={['/manage', '/create', '/wallet']} title={tu('Διοργάνωση', 'Host')} compact={compact} rail={rail}>
        {isOrganizer && (
          <NavItem to="/manage" icon={TrendingUp} label={t('Πίνακας διοργανωτή', 'Organizer Dashboard')} compact={compact} rail={rail} />
        )}
        <NavItem to="/create" icon={PlusSquare} label={t('Δημιουργία εκδήλωσης', 'Create Event')} compact={compact} rail={rail} />
        <NavItem to="/wallet" icon={CreditCard} label={t('Πορτοφόλι & έσοδα', 'Wallet & Earnings')} compact={compact} rail={rail} />
      </NavSection>

      <NavSection id="account" paths={['/profile', '/verification', '/trust', '/notifications', '/settings', '/admin']} title={tu('Λογαριασμός', 'Account')} compact={compact} rail={rail}>
        <NavItem to="/profile" icon={User} label={t('Το Προφίλ μου', 'My Profile')} compact={compact} rail={rail} />
        <NavItem to="/verification" icon={BadgeCheck} label={t('Επαλήθευση', 'Verification')} compact={compact} rail={rail} />
        <NavItem to="/trust" icon={ShieldCheck} label={t('Αξιοπιστία', 'Reliability')} compact={compact} rail={rail} />
        <NavItem to="/notifications" icon={Bell} label={t('Ειδοποιήσεις', 'Notifications')} compact={compact} rail={rail} onClick={toggleNotifications} />
        <NavItem to="/settings" icon={Settings} label={t('Ρυθμίσεις & απόρρητο', 'Settings & Privacy')} compact={compact} rail={rail} />
        {isAdmin && (
          <NavItem to="/admin" icon={Terminal} label={t('Διαχείριση & έλεγχος', 'Admin & Moderation')} compact={compact} rail={rail} />
        )}
      </NavSection>

      <NavSection id="support" paths={['/help', '/report', '/onboarding']} title={tu('Υποστήριξη', 'Support')} compact={compact} rail={rail}>
        <NavItem to="/help" icon={HelpCircle} label={t('Κέντρο βοήθειας', 'Help Center')} compact={compact} rail={rail} />
        <NavItem to="/report" icon={Flag} label={t('Αναφορά', 'Report')} compact={compact} rail={rail} />
        <NavItem to="/onboarding" icon={BookOpen} label={t('Οδηγός εισαγωγής', 'Onboarding')} compact={compact} rail={rail} />
      </NavSection>
    </>
  );
}

// ─────────────────────────────────────────────
// SideNav
// ─────────────────────────────────────────────
export function SideNav() {
  const tok = useThemeStyles();
  const { t } = useLanguage();
  const collapsed = useStore((s) => s.sidebarCollapsed);
  const setCollapsed = useStore((s) => s.setSidebarCollapsed);
  return (
    <aside className={cn("h-full flex-col shrink-0 hidden md:flex transition-all duration-300 z-sidenav border-r", collapsed ? "w-[88px]" : "w-[88px] lg:w-64", tok.sideNav)}>
      <div className={cn("h-header flex items-center border-b shrink-0", collapsed ? "justify-center" : "justify-center lg:justify-start lg:px-4", tok.sideNavBorder)}>
        <NakamasLogo compact={collapsed} className={collapsed ? undefined : "nakamas-logo--lg"} />
      </div>
      <div className="flex-1 overflow-y-auto py-4 lg:py-4 px-2 lg:px-3">
        <NavLinks compact={!collapsed} rail={collapsed} />
      </div>
      {/* Collapse toggle — ορατό μόνο σε lg+ (σε md το sidebar είναι ήδη rail) */}
      <div className={cn("hidden lg:flex border-t p-3 shrink-0", collapsed ? "justify-center" : "justify-end", tok.sideNavBorder)}>
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('Επέκταση πλοήγησης', 'Expand sidebar') : t('Σύμπτυξη πλοήγησης', 'Collapse sidebar')}
          title={collapsed ? t('Επέκταση πλοήγησης', 'Expand sidebar') : t('Σύμπτυξη πλοήγησης', 'Collapse sidebar')}
          className={cn("p-2 rounded-lg transition-colors min-h-8 min-w-8 flex items-center justify-center", tok.chipButton)}
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
}

// ─────────────────────────────────────────────
// TopNav
// ─────────────────────────────────────────────
export function TopNav({ onMenuClick }: { onMenuClick?: () => void }) {
  const isDesktopDock = useMediaQuery(DESKTOP_DOCK_QUERY);
  const navigate = useNavigate();
  const { pathname: currentPath } = useLocation();
  const pageTitle = pageTitleForPath(currentPath);
  const { t } = useLanguage();
  const currentUser = useStore((state) => state.currentUser);
  const theme = useStore((state) => state.theme);
  const tok = useThemeStyles();
  const unreadNotificationCount = useUnreadCount();
  const { isOpen: notificationsOpen, toggle: toggleNotifications } = useNotificationsToggle();
  const [searchValue, setSearchValue] = useState('');
  const minimalMode = useUIStore((s) => s.minimalMode);
  const toggleMinimalMode = useUIStore((s) => s.toggleMinimalMode);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  // While Nakamas AI is docked the main column is narrower: secondary chrome waits for 2xl.
  const copilotDocked = useCopilotStore((s) => s.open) && isDesktopDock;

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchValue.trim()) {
      navigate(`/?search=${encodeURIComponent(searchValue.trim())}`);
    }
  };

  if (minimalMode) {
    const minimalLinks = [
      { to: '/', el: 'Ανακάλυψη', en: 'Discover' },
      { to: '/plans', el: 'Πλάνα', en: 'Plans' },
      { to: '/chats', el: 'Συνομιλίες', en: 'Chats' },
      { to: '/profile', el: 'Προφίλ', en: 'Profile' },
    ];
    return (
      <nav
        aria-label={t('Μινιμαλιστική πλοήγηση', 'Minimalist navigation')}
        className={cn(
          'relative z-topnav flex items-center justify-between gap-2 px-4 lg:px-6 h-14 border-b border-border/80 shrink-0',
          tok.topNav,
        )}
      >
        <div className="flex items-center gap-6 min-w-0">
          <NakamasLogo />
          <div className="hidden md:flex items-center gap-1">
            {minimalLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onMouseEnter={() => prefetchPath(item.to)}
                onFocus={() => prefetchPath(item.to)}
                className={({ isActive }) =>
                  cn(
                    'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'text-ink bg-ink/[0.06] font-semibold'
                      : 'text-ink-muted hover:text-ink hover:bg-ink/[0.04]',
                  )
                }
              >
                {t(item.el, item.en)}
              </NavLink>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label={t('Γρήγορη αναζήτηση', 'Quick search')}
            title={t('Γρήγορη αναζήτηση (⌘K)', 'Quick search (⌘K)')}
            className="tap-area hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-ink/[0.05] transition-colors"
          >
            <Search className="h-[18px] w-[18px]" aria-hidden />
          </button>

          <button
            type="button"
            onClick={() => navigate('/create')}
            aria-label={t('Δημιουργία εκδήλωσης', 'Create event')}
            title={t('Δημιουργία εκδήλωσης', 'Create event')}
            className="tap-area inline-flex h-8 w-8 sm:h-9 sm:w-auto sm:px-3 items-center justify-center gap-1.5 rounded-full bg-accent text-xs font-semibold text-accent-fg hover:bg-accent-strong transition-colors"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden />
            <span className="hidden lg:inline">{t('Νέο', 'New')}</span>
          </button>

          <CopilotLauncher quiet />

          <button
            type="button"
            aria-pressed={notificationsOpen}
            aria-label={unreadNotificationCount > 0 ? `${t('Ειδοποιήσεις', 'Notifications')} (${unreadNotificationCount})` : t('Ειδοποιήσεις', 'Notifications')}
            onMouseEnter={() => prefetchPath('/notifications')}
            onClick={() => toggleNotifications()}
            className={cn(
              'tap-area relative inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full transition-colors',
              notificationsOpen ? 'bg-ink/[0.07] text-accent' : 'text-ink-muted hover:text-ink hover:bg-ink/[0.05]',
            )}
          >
            <Bell className="h-[18px] w-[18px]" aria-hidden />
            {unreadNotificationCount > 0 && (
              <span className="minimal-attention-dot absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-surface-raised" aria-hidden />
            )}
          </button>

          <button
            type="button"
            data-minimal-mode-toggle
            aria-pressed={true}
            onClick={toggleMinimalMode}
            title={t('Επιστροφή στην πλήρη προβολή', 'Return to full view')}
            aria-label={t('Επιστροφή στην πλήρη προβολή', 'Return to full view')}
            className="tap-area inline-flex h-8 sm:h-9 items-center gap-1 rounded-full border border-accent/35 bg-accent-soft px-2.5 sm:px-3 text-xs font-semibold text-accent-strong hover:bg-accent/15 transition-colors"
          >
            <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{t('Πλήρης', 'Full')}</span>
          </button>

          <button
            type="button"
            onClick={onMenuClick}
            aria-label={t('Όλες οι σελίδες', 'All pages')}
            title={t('Όλες οι σελίδες', 'All pages')}
            className="tap-area inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-ink/[0.05] transition-colors"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </nav>
    );
  }

  return (
    <nav className={cn("relative z-topnav flex items-center justify-between px-4 lg:px-4 py-[10px] border-b h-header shrink-0 overflow-visible", tok.topNav)}>
      <div className="flex items-center space-x-5">
        <div className="md:hidden">
          <NakamasLogo />
        </div>
        <div className={cn("hidden whitespace-nowrap", copilotDocked ? "2xl:block" : "md:block")}>
          <span className={cn("text-sm font-bold tracking-wide", tok.isDark ? "text-white" : tok.isAB ? "text-[hsl(220_14%_12%)] tracking-tight" : "text-gray-400")}>{t(pageTitle.el, pageTitle.en)}</span>
        </div>
      </div>
      <div className="flex items-center space-x-3 relative z-raised overflow-visible">
        <PlansFormingHeaderButton />
        {/* Home has its own, richer search in the hero — one search box per screen (declutter, Φ28). */}
        <div className={cn("relative hidden", currentPath === '/' ? '' : copilotDocked ? "2xl:block" : "lg:block")}>
          <input
            type="text"
            value={searchValue}
            onChange={e => setSearchValue(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={t('Αναζήτηση εκδηλώσεων...', 'Search events...')}
            className={cn("search-control w-44 xl:w-64 h-9 py-1.5 pl-8 pr-7 border outline-none transition-colors", tok.searchInput)}
          />
          <Search className={cn("absolute w-3.5 h-3.5 left-2.5 top-1/2 -translate-y-1/2", tok.isDark ? "text-gray-400" : "text-gray-400")} />
          {searchValue && (
            <button
              type="button"
              onClick={() => setSearchValue('')}
              aria-label={t('Καθαρισμός αναζήτησης', 'Clear search')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-9 min-w-9 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>
          )}
        </div>

        {/* Nakamas AI — the copilot that can act anywhere in the app (Φ24) */}
        <CopilotLauncher />

        {/* 1-tap switch to refined Minimalist Mode */}
        <button
          type="button"
          data-minimal-mode-toggle
          aria-pressed={false}
          onClick={toggleMinimalMode}
          aria-label={t('Απλή (μινιμαλιστική) προβολή', 'Simple (minimalist) view')}
          title={t('Απλή (μινιμαλιστική) προβολή', 'Simple (minimalist) view')}
          className={cn(
            'tap-area inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-semibold transition-colors',
            tok.muted,
            'hover:text-ink hover:bg-black/5 dark:hover:bg-white/10',
          )}
        >
          <Minimize2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="hidden sm:inline">{t('Απλή', 'Simple')}</span>
        </button>

        {/* Settings — one tap from every screen */}
        <button
          type="button"
          onClick={() => navigate('/settings')}
          aria-label={t('Ρυθμίσεις', 'Settings')}
          title={t('Ρυθμίσεις', 'Settings')}
          className={cn(
            'tap-area relative flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            currentPath === '/settings' ? 'text-accent' : tok.muted,
            'hover:bg-black/5 dark:hover:bg-white/10',
          )}
        >
          <Settings className="h-[18px] w-[18px]" aria-hidden />
        </button>

        {/* Quick action — create an event */}
        <button
          onClick={() => navigate('/create')}
          aria-label={t('Δημιουργία εκδήλωσης', 'Create event')}
          title={t('Δημιουργία εκδήλωσης', 'Create event')}
          className={cn(
            "hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold rounded-full transition-colors duration-150 px-3 py-1.5 min-h-8",
            theme === 'activebuddies' ? 'bg-[hsl(220_14%_12%)] text-white hover:bg-black'
              : theme === 'activebuddies-dark' ? 'bg-[hsl(0_0%_95%)] text-[hsl(220_14%_12%)] hover:bg-white'
              : theme === 'vibrant' || theme === 'vibrant-dark' ? 'bg-fuchsia-600 text-white hover:bg-fuchsia-700'
              : theme === 'bento' || theme === 'bento-dark' ? 'bg-indigo-600 text-white hover:bg-indigo-700'
              : theme === 'neon' || theme === 'neon-dark' ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : theme === 'classic-dark' ? 'bg-teal-700 text-white hover:bg-teal-600'
              : 'bg-brand text-white hover:bg-[#0b6d6f]',
          )}
        >
          <Plus className="w-4 h-4 icon-emphasis" />
          <span className="hidden xl:inline">{t('Δημιουργία', 'Create')}</span>
        </button>

        <button
          type="button"
          aria-pressed={notificationsOpen}
          aria-label={unreadNotificationCount > 0 ? `${t('Ειδοποιήσεις','Notifications')} (${unreadNotificationCount})` : t('Ειδοποιήσεις','Notifications')}
          onMouseEnter={() => prefetchPath('/notifications')}
          onFocus={() => prefetchPath('/notifications')}
          onClick={() => toggleNotifications()}
          className={cn(
            'tap-area relative inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg transition-colors',
            notificationsOpen
              ? tok.navActive
              : theme === 'activebuddies-dark'
                ? 'text-white hover:text-gray-300'
                : theme === 'activebuddies'
                  ? 'text-[hsl(220_11%_34%)] hover:text-[hsl(220_14%_12%)]'
                  : theme === 'bento-dark' || theme === 'neon-dark'
                    ? 'text-white hover:text-emerald-400'
                    : theme === 'vibrant-dark'
                      ? 'text-white hover:text-fuchsia-400'
                      : theme === 'classic-dark'
                        ? 'text-white hover:text-teal-300'
                      : theme === 'vibrant'
                        ? 'text-gray-500 hover:text-fuchsia-600'
                        : theme === 'bento'
                          ? 'text-gray-500 hover:text-indigo-600'
                          : theme === 'neon'
                            ? 'text-gray-500 hover:text-emerald-600'
                            : 'text-gray-500 hover:text-brand',
          )}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unreadNotificationCount > 0 && (
            <span className={cn("absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full text-xs font-bold border", theme === 'activebuddies' ? 'bg-[hsl(220_14%_12%)] text-white border-white' : theme === 'activebuddies-dark' ? 'bg-[hsl(0_0%_95%)] text-[hsl(220_14%_12%)] border-[hsl(220_16%_8%)]' : 'bg-accent text-white border-white')}>
              {unreadNotificationCount}
            </span>
          )}
        </button>

        <div className="flex items-center space-x-2">
          {currentUser ? (
            <UserMenu
              label={t(`Μενού λογαριασμού: ${currentUser.name}`, `Account menu: ${currentUser.name}`)}
              showAccountLinks
              header={
                <>
                  <p className={cn("text-sm font-bold truncate", tok.head)}>{currentUser.name}</p>
                  <p className={cn("text-xs font-medium truncate", tok.muted)}>{t(tierLabelEl(currentUser.trustTier), tierLabelEn(currentUser.trustTier))}</p>
                </>
              }
            >
              <div className={cn("hidden flex-col items-end", copilotDocked ? "2xl:flex" : "lg:flex")}>
                <span className={cn("text-xs font-bold", isDarkTheme(theme) ? "text-white" : "text-ink")}>{currentUser.name}</span>
              </div>
              <div className={cn("w-[28px] h-[28px] rounded-full flex items-center justify-center font-bold text-xs overflow-hidden border", theme === "activebuddies-dark" ? "bg-gray-700/50 border-gray-600 text-gray-200" : theme === "activebuddies" ? "bg-[hsl(220_14%_96%)] border-[hsl(220_13%_92%)] text-[hsl(220_14%_12%)]" : theme === "vibrant-dark" ? "bg-white/10 border-white/15 text-gray-300" : theme === "bento-dark" || theme === "neon-dark" ? "bg-emerald-900/30 border-emerald-700 text-emerald-400" : theme === "classic-dark" ? "bg-teal-900/30 border-teal-700 text-teal-300" : theme === "vibrant" ? "bg-gray-100 border-gray-200 text-gray-600" : theme === "bento" ? "bg-indigo-100 border-indigo-200 text-indigo-700" : theme === "neon" ? "bg-emerald-100 border-emerald-200 text-emerald-700" : "bg-cyan-100 border-cyan-200 text-brand")}>
                <PhotoOrInitials src={currentUser.photoUrl} name={currentUser.name} />
              </div>
            </UserMenu>
          ) : (
            <>
            <UserMenu label={t('Γλώσσα και εμφάνιση', 'Language and appearance')} />
            <button
              onClick={() => navigate('/login')}
              className={cn("text-xs font-bold text-white px-3 py-1.5 rounded-full transition-colors", theme === 'activebuddies' ? 'bg-[hsl(220_14%_12%)] hover:bg-black' : theme === 'activebuddies-dark' ? 'bg-[hsl(0_0%_95%)] text-[hsl(220_14%_12%)] hover:bg-white' : 'bg-cyan-600 hover:bg-cyan-700')}
            >
              {t('Σύνδεση', 'Login')}
            </button>
            </>
          )}
        </div>

        <button onClick={onMenuClick} aria-label={t('Άνοιγμα μενού','Open menu')} className={cn("tap-area md:hidden", isDarkTheme(theme) ? "text-gray-300 hover:text-white" : "text-gray-500 hover:text-ink")}>
          <Menu className="h-[22px] w-[22px]" />
        </button>
      </div>
    </nav>
  );
}

// ─────────────────────────────────────────────
// AppShell
// ─────────────────────────────────────────────
export function AppShell({ children }: { children: ReactNode }) {
  useLiveCatalogDates();
  useSeeAgainSync();
  useLoyaltyMetrics();
  useEnsurePendingFeedbackNotification();
  // Weather heads-up for your own plans in the next 48 hours, in the bell.
  useConditionsAlerts();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { t } = useLanguage();
  const theme = useStore((s) => s.theme);
  const currentUser = useStore((s) => s.currentUser);
  const tok = useThemeStyles();
  const copilotOpen = useCopilotStore((s) => s.open);
  const plansSidebarOpen = useStore((s) => s.plansFormingSidebarOpen);
  const minimalMode = useUIStore((s) => s.minimalMode);
  const isWideDesktop = useMediaQuery('(min-width: 1280px)');
  const maintenanceMode = useStore((s) => s.adminSafeguards.maintenanceMode);
  const { pathname } = useLocation();
  // Any store that cannot save (device storage full) says so once, wherever you are.
  useEffect(() => {
    const onFull = () =>
      toast.error(
        t('Ο χώρος της συσκευής γέμισε. Η τελευταία αλλαγή δεν αποθηκεύτηκε.', 'Device storage is full. The last change was not saved.'),
        { id: 'storage-full' },
      );
    window.addEventListener(STORAGE_FULL_EVENT, onFull);
    return () => window.removeEventListener(STORAGE_FULL_EVENT, onFull);
  }, [t]);
  // Escape closes the mobile menu (it had no keyboard way out).
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMobileMenuOpen]);

  // Browser chrome (mobile address bar) follows the app theme, not the OS setting.
  const shellRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keep CSS `[data-theme]` remaps available for portals (menus, sheets, toasts).
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    const el = shellRef.current;
    if (!meta || !el) return;
    const bg = getComputedStyle(el).backgroundColor;
    const usable = bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)';
    meta.setAttribute('content', usable ? bg : theme.endsWith('-dark') ? '#0f1419' : '#ffffff');
  }, [theme]);
  // The plans rail is contextual to discovery screens (lib/plansFormingRail.ts).
  const showPlansRail = isWideDesktop && !copilotOpen && isPlansRailRoute(pathname);

  useRealtimeChat(currentUser?.id);
  useFirebaseAuth();

  return (
    <div
      ref={shellRef}
      data-theme={theme}
      data-minimal={minimalMode ? 'true' : undefined}
      className={cn("flex flex-col h-screen w-full font-sans antialiased overflow-hidden", tok.shell)}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-toast focus:px-4 focus:py-1.5 focus:min-h-8 focus:bg-brand focus:text-brand-fg focus:rounded-xl focus:text-xs focus:font-semibold focus:shadow-soft"
      >
        {t('Μετάβαση στο περιεχόμενο', 'Skip to content')}
      </a>
      {/* In the layout flow (not fixed), so it never covers the logo, header or rails. */}
      {!minimalMode && <DemoModeBanner />}
      <div className="flex flex-1 min-h-0 w-full">
      {!minimalMode && <SideNav />}
      {isMobileMenuOpen && minimalMode && (
        <MinimalMenuOverlay open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />
      )}
      {isMobileMenuOpen && !minimalMode && (
        <div className="fixed inset-0 z-modal flex md:hidden">
          <button type="button" tabIndex={-1} aria-hidden="true" className="fixed inset-0 bg-black/50 cursor-default" onClick={() => setIsMobileMenuOpen(false)} />
          <div className={cn("relative w-64 max-w-sm h-full shadow-soft-lg flex flex-col z-modal", tok.sideNav)}>
            <div className="h-header flex items-center justify-between px-4 border-b border-[#E5E7EB] shrink-0">
              <NakamasLogo onClick={() => setIsMobileMenuOpen(false)} />
              <button onClick={() => setIsMobileMenuOpen(false)} aria-label={t('Κλείσιμο μενού', 'Close menu')} className={cn(tok.isDark ? "text-white hover:text-white" : "text-gray-500 hover:text-ink")}>
                <X className="h-6 w-6" />
              </button>
            </div>
            {/* Delegation: a click (or Enter, which fires click) on any nav link closes the menu. */}
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
            <div className="flex-1 overflow-y-auto py-4 px-3" onClick={() => setIsMobileMenuOpen(false)}>
              <NavLinks />
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-1 h-full overflow-hidden min-w-0">
        <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden">
          <TopNav onMenuClick={() => setIsMobileMenuOpen(true)} />
          <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto relative flex flex-col min-w-0 outline-none [scroll-padding-bottom:calc(var(--safe-bottom)+env(safe-area-inset-bottom,0px))]">
            <div
              className={cn(
                'mx-auto w-full max-w-full flex-1',
                pathname.startsWith('/chat/')
                  ? 'p-0 md:p-4 min-h-0 flex flex-col'
                  /* Do not use `p-4` with `pb-safe`: same-specificity shorthand
                     can wipe the dock clearance and bury the last card. */
                  : minimalMode
                    ? 'px-4 pt-6 pb-safe md:px-6 md:py-7'
                    : 'px-4 pt-4 pb-safe md:px-5 md:py-4',
              )}
            >
              {maintenanceMode && (
                <p role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <Settings className="h-4 w-4 shrink-0" aria-hidden />
                  {t('Γίνεται προγραμματισμένη συντήρηση — κάποιες λειτουργίες μπορεί να καθυστερούν.', 'Scheduled maintenance in progress — some features may be slower.')}
                </p>
              )}
              {children}
            </div>
          </main>
        {!minimalMode && (
        <footer className="hidden md:flex h-8 px-4 border-t border-border bg-surface text-xs text-ink-muted items-center justify-between shrink-0">
          <div className="flex space-x-4">
            <span>{t(`Nakamas έκδ. ${APP_VERSION}`, `Nakamas v${APP_VERSION}`)}</span>
            <span className="flex items-center">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full mr-2" />
              {t('Το σύστημα λειτουργεί', 'All systems working')}
            </span>
          </div>
          <div className="hidden sm:flex space-x-4">
            <Link to="/settings" className="hover:text-ink transition-colors">{t('Πολιτική απορρήτου', 'Privacy Policy')}</Link>
            <Link to="/report" className="hover:text-ink transition-colors">{t('Αναφορά προβλήματος', 'Report an Issue')}</Link>
            <Link to="/trust" className="hover:text-ink transition-colors">{t('Πώς λειτουργεί η αξιοπιστία', 'How trust works')}</Link>
          </div>
        </footer>
        )}
          <BottomNav />
          {!minimalMode && <PlansFormingMobileFab />}
          {!minimalMode && <MobileDock />}
        </div>
        {/* The docked copilot replaces the plans-forming rail while open (both live on the right edge). */}
        {!minimalMode && showPlansRail && plansSidebarOpen && (
          <Suspense fallback={<div aria-hidden className="hidden xl:block w-[300px] 2xl:w-[340px] shrink-0" />}>
            <PlansFormingSidebar />
          </Suspense>
        )}
        {!minimalMode && showPlansRail && <PlansFormingSidebarReopenTab />}
        {copilotOpen && (
          <Suspense fallback={null}>
            <CopilotPanel />
          </Suspense>
        )}
      </div>
      </div>
      <PlansFormingSheetGate />
      <PopupChatRoot />
      <GlobalConditionsSheetGate />
      <Toaster position="top-right" richColors closeButton />
    </div>
  );
}

function GlobalConditionsSheetGate() {
  const target = useUIStore((s) => s.conditionsDeepLink);
  const clear = useUIStore((s) => s.clearConditionsDeepLink);
  if (!target) return null;
  return (
    <Suspense fallback={null}>
      <GlobalWeatherSheet open={Boolean(target)} onClose={clear} initialTarget={target} />
    </Suspense>
  );
}
