import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Bookmark,
  BookOpen,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Compass,
  CreditCard,
  Flag,
  Grid,
  Hash,
  HelpCircle,
  History,
  LayoutGrid,
  Library,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Newspaper,
  PlusSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingUp,
  Trophy,
  User,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../lib/i18n';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { useWallUnreadCount } from '../../hooks/useWallUnreadCount';
import { useNextNight } from '../../hooks/useNextNight';
import { isOrganizerUser, isPlatformAdmin } from '../../lib/roles';
import { prefetchPath } from '../../lib/routeLoaders';
import { APP_VERSION } from '../../lib/appVersion';
import { formatPlanWhen } from '../../lib/dateLocale';
import { formatCountdown } from '../../lib/countdown';
import { eventStartMs } from '../../store/outingsSlice';
import { PersonAvatar } from '../wall/PersonAvatar';

interface MinimalMenuOverlayProps {
  open: boolean;
  onClose: () => void;
}

interface MenuLinkDef {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  el: string;
  en: string;
  badge?: number;
}

export function MinimalMenuOverlay({ open, onClose }: MinimalMenuOverlayProps) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const currentUser = useStore((s) => s.currentUser);
  const logout = useStore((s) => s.logout);
  const users = useStore((s) => s.users);
  const notifications = useStore((s) => s.notifications);
  const conversations = useChatStore((s) => s.conversations);
  const wallUnread = useWallUnreadCount();
  const nextNight = useNextNight();
  const [moreOpen, setMoreOpen] = useState(false);

  const isAdmin = isPlatformAdmin(currentUser);
  const isOrganizer = isOrganizerUser(currentUser);

  const unreadNotifications = useMemo(() => {
    const uid = currentUser?.id ?? null;
    return (
      notifications.filter((n) => !n.read && (!n.forUserId || n.forUserId === uid)).length +
      wallUnread
    );
  }, [notifications, currentUser?.id, wallUnread]);

  const unreadChats = useMemo(
    () =>
      conversations.reduce(
        (sum, c) => sum + (c.status === 'archived' ? 0 : c.unreadCount),
        0,
      ),
    [conversations],
  );

  const nextNightCrew = useMemo(() => {
    if (!nextNight?.group) return [];
    const memberIds = nextNight.group.members.filter((id) => id !== currentUser?.id);
    return memberIds
      .map((id) => users.find((u) => u.id === id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .slice(0, 3);
  }, [nextNight, users, currentUser?.id]);

  // Reset disclosure when menu closes
  useEffect(() => {
    if (!open) setMoreOpen(false);
  }, [open]);

  if (!open) return null;

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const primaryRows: MenuLinkDef[] = [
    { to: '/buddy-seek', icon: UserPlus, el: 'Βρες Nakamas', en: 'Find Nakamas' },
    { to: '/chats', icon: MessageSquare, el: 'Συνομιλίες', en: 'Chats', badge: unreadChats },
    { to: '/wall', icon: Newspaper, el: 'Τοίχος Nakamas', en: 'Nakamas Wall' },
    { to: '/plans', icon: CalendarCheck, el: 'Τα Σχέδιά μου', en: 'My Plans' },
    {
      to: '/notifications',
      icon: Bell,
      el: 'Ειδοποιήσεις',
      en: 'Notifications',
      badge: unreadNotifications,
    },
    { to: '/settings', icon: Settings, el: 'Ρυθμίσεις & απόρρητο', en: 'Settings & Privacy' },
  ];

  const moreRows: MenuLinkDef[] = [
    { to: '/', icon: Compass, el: 'Ανακάλυψη εκδηλώσεων', en: 'Discover Events' },
    { to: '/categories', icon: Grid, el: 'Κατηγορίες', en: 'Categories' },
    { to: '/tags', icon: Hash, el: 'Ετικέτες', en: 'Tags' },
    { to: '/collections', icon: Library, el: 'Συλλογές', en: 'Collections' },
    { to: '/nearby', icon: MapPin, el: 'Τοπικές ομάδες', en: 'Local Groups' },
    { to: '/agenda', icon: Calendar, el: 'Το Ημερολόγιό μου', en: 'My Calendar' },
    { to: '/saved', icon: Bookmark, el: 'Αποθηκευμένες', en: 'Saved' },
    { to: '/history', icon: History, el: 'Ιστορικό', en: 'History' },
    { to: '/connections', icon: Users, el: 'Οι Nakamas μου', en: 'My Nakamas' },
    { to: '/leaderboard', icon: Trophy, el: 'Κατάταξη', en: 'Leaderboard' },
    { to: '/challenges', icon: Zap, el: 'Προκλήσεις', en: 'Challenges' },
    ...(isOrganizer
      ? [{ to: '/manage', icon: TrendingUp, el: 'Πίνακας διοργανωτή', en: 'Organizer Dashboard' }]
      : []),
    { to: '/create', icon: PlusSquare, el: 'Δημιουργία εκδήλωσης', en: 'Create Event' },
    { to: '/wallet', icon: CreditCard, el: 'Πορτοφόλι & έσοδα', en: 'Wallet & Earnings' },
    { to: '/profile', icon: User, el: 'Το Προφίλ μου', en: 'My Profile' },
    { to: '/verification', icon: BadgeCheck, el: 'Επαλήθευση', en: 'Verification' },
    ...(isAdmin
      ? [{ to: '/admin', icon: Terminal, el: 'Διαχείριση & έλεγχος', en: 'Admin & Moderation' }]
      : []),
    { to: '/help', icon: HelpCircle, el: 'Κέντρο βοήθειας', en: 'Help Center' },
    { to: '/report', icon: Flag, el: 'Αναφορά', en: 'Report' },
    { to: '/onboarding', icon: BookOpen, el: 'Οδηγός εισαγωγής', en: 'Onboarding' },
  ];

  const isRouteActive = (to: string) =>
    to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);

  const nextNightStart = nextNight ? eventStartMs(nextNight.event) : null;
  const nextNightCountdown =
    nextNightStart === null
      ? t('Σύντομα', 'Soon')
      : formatCountdown(nextNightStart, Date.now(), language);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Μενού πλοήγησης', 'Navigation menu')}
      className="fixed inset-0 z-modal flex flex-col overflow-hidden animate-in fade-in duration-200"
    >
      {/* Atmospheric frosted backdrop with subtle ambient glow */}
      <div
        className="fixed inset-0 backdrop-blur-xl transition-opacity"
        style={{ backgroundColor: 'var(--minimal-menu-backdrop)' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-56 opacity-80"
        style={{
          background:
            'radial-gradient(60% 70% at 22% 14%, var(--minimal-menu-glow), transparent 72%), radial-gradient(48% 65% at 78% 12%, var(--minimal-menu-glow), transparent 74%)',
        }}
      />

      {/* Scrollable centered container */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(2rem,env(safe-area-inset-bottom,0px))]">
        <div className="mx-auto w-full max-w-md space-y-4">
          {/* Header: centered title + circular frosted X */}
          <div className="relative flex h-12 items-center justify-center">
            <h2 className="text-base font-bold tracking-tight text-ink">
              {t('Μενού', 'Menu')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Κλείσιμο μενού', 'Close menu')}
              style={{
                backgroundColor: 'var(--minimal-menu-close-bg)',
                borderColor: 'var(--minimal-rim)',
              }}
              className="absolute right-0 flex h-10 w-10 items-center justify-center rounded-full border text-ink hover:opacity-85 transition-opacity"
            >
              <X className="h-[18px] w-[18px] stroke-[1.6]" aria-hidden />
            </button>
          </div>

          {/* 1. Atmospheric Hero Highlight Card (contextual: Next Night or Discover) */}
          {nextNight ? (
            <button
              type="button"
              onMouseEnter={() => prefetchPath(nextNight.path)}
              onClick={() => go(nextNight.path)}
              className="minimal-hero-surface group flex w-full items-center gap-3.5 rounded-3xl px-4 py-3.5 text-left transition-all hover:opacity-95"
            >
              {nextNightCrew.length > 0 ? (
                <div className="flex -space-x-2 shrink-0">
                  {nextNightCrew.map((u) => (
                    <PersonAvatar
                      key={u.id}
                      user={u}
                      size="sm"
                      className="h-7 w-7 ring-2 ring-surface-raised"
                    />
                  ))}
                </div>
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                  <Sparkles className="h-4 w-4 stroke-[1.6]" aria-hidden />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink truncate">
                  {t('Επόμενη βραδιά', 'Next outing')} · {nextNightCountdown}
                </p>
                <p className="mt-0.5 text-xs font-medium text-ink-muted truncate">
                  {nextNight.event.title} ·{' '}
                  {formatPlanWhen(nextNight.event.date, nextNight.event.time, language)}
                </p>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-accent transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          ) : (
            <button
              type="button"
              onMouseEnter={() => prefetchPath('/')}
              onClick={() => go('/')}
              className="minimal-hero-surface group flex w-full items-center gap-3.5 rounded-3xl px-4 py-3.5 text-left transition-all hover:opacity-95"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <Sparkles className="h-4 w-4 stroke-[1.6]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">
                  {t('Ανακαλύπτω', 'Discover')}
                </p>
                <p className="mt-0.5 text-xs font-medium text-ink-muted truncate">
                  {t('Παρέες, εξόδοι & προτάσεις κοντά σου', 'Groups, outings & picks nearby')}
                </p>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-accent transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          )}

          {/* 2. Single Unified Rim-Bordered Container with Inset Hairline Dividers */}
          <div
            className="rounded-3xl border overflow-hidden backdrop-blur-md"
            style={{
              backgroundColor: 'var(--minimal-menu-panel)',
              borderColor: 'var(--minimal-rim)',
            }}
          >
            <div className="minimal-inset-list">
              {primaryRows.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.to);
                const label = t(item.el, item.en);
                return (
                  <button
                    key={item.to}
                    type="button"
                    onMouseEnter={() => prefetchPath(item.to)}
                    onFocus={() => prefetchPath(item.to)}
                    onClick={() => go(item.to)}
                    className={cn(
                      'group flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.04]',
                      active && 'bg-accent/[0.06]',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <Icon className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                      <span className={cn('text-sm truncate', active ? 'font-bold text-ink' : 'font-semibold text-ink')}>
                        {label}
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className="minimal-attention-badge inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-count font-bold leading-none tabular-nums"
                          aria-label={`${item.badge}`}
                        >
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-accent/80 transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </button>
                );
              })}

              {/* Collapsible «Περισσότερα» holding 100% of secondary routes */}
              <div>
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-expanded={moreOpen}
                  aria-controls="minimal-menu-more-list"
                  className="group flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.04]"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <LayoutGrid className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                    <span className="text-sm font-semibold text-ink">
                      {t('Περισσότερα', 'More')}
                    </span>
                  </div>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 shrink-0 text-accent/80 transition-transform duration-200',
                      moreOpen && 'rotate-180',
                    )}
                    aria-hidden
                  />
                </button>

                {moreOpen && (
                  <div
                    id="minimal-menu-more-list"
                    className="minimal-inset-list bg-ink/[0.02] px-2 pb-1.5"
                  >
                    {moreRows.map((item) => {
                      const Icon = item.icon;
                      const active = isRouteActive(item.to);
                      return (
                        <button
                          key={item.to}
                          type="button"
                          onMouseEnter={() => prefetchPath(item.to)}
                          onFocus={() => prefetchPath(item.to)}
                          onClick={() => go(item.to)}
                          className={cn(
                            'group flex w-full min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-ink/[0.04]',
                            active && 'bg-accent/[0.07]',
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0 text-accent/85 stroke-[1.6]" aria-hidden />
                            <span className={cn('text-xs truncate', active ? 'font-bold text-ink' : 'font-medium text-ink')}>
                              {t(item.el, item.en)}
                            </span>
                          </div>
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0 text-ink-muted group-hover:text-accent transition-colors"
                            aria-hidden
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Trust & safety anchor */}
              <button
                type="button"
                onMouseEnter={() => prefetchPath('/trust')}
                onFocus={() => prefetchPath('/trust')}
                onClick={() => go('/trust')}
                className={cn(
                  'group flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.04]',
                  isRouteActive('/trust') && 'bg-accent/[0.06]',
                )}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                  <span className="text-sm font-semibold text-ink truncate">
                    {t('Ασφάλεια & αξιοπιστία', 'Safety & Reliability')}
                  </span>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-accent/80 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </button>
            </div>

            {/* Quiet centered Auth action + version stamp */}
            <div className="flex flex-col items-center gap-2.5 px-4 pt-5 pb-5">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    logout();
                    navigate('/login');
                  }}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent hover:bg-accent/[0.08] transition-colors"
                >
                  <LogOut className="h-4 w-4 stroke-[1.6]" aria-hidden />
                  <span>{t('Αποσύνδεση', 'Log out')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => go('/login')}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent hover:bg-accent/[0.08] transition-colors"
                >
                  <LogIn className="h-4 w-4 stroke-[1.6]" aria-hidden />
                  <span>{t('Σύνδεση', 'Log in')}</span>
                </button>
              )}
              <p className="text-xs font-medium text-ink-muted tabular-nums">
                {t(`Nakamas έκδ. ${APP_VERSION}`, `Nakamas v${APP_VERSION}`)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
