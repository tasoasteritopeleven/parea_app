import { NavLink, useLocation } from 'react-router-dom';
import { CalendarCheck, Compass, MessageSquare, Plus, User } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../lib/i18n';
import { useThemeStyles } from '../../hooks/useThemeStyles';
import { useBottomSwipeQuickNav } from '../../hooks/useBottomSwipeQuickNav';
import { useQuickNavLayout } from '../../hooks/useQuickNavLayout';
import { barCaption } from '../../lib/quickNavLayout';
import { quickNavIcon } from '../../lib/quickNavIcons';
import { prefetchPath } from '../../lib/routeLoaders';
import { BottomSwipeQuickNav } from './BottomSwipeQuickNav';
import { useUIStore } from '../../store/uiStore';
import { useChatStore } from '../../store/chatStore';
import type { QuickNavTileDef } from '../../lib/quickNavLayout';

const MINIMAL_TABS = [
  { path: '/', icon: Compass, el: 'Ανακάλυψη', en: 'Discover' },
  { path: '/plans', icon: CalendarCheck, el: 'Πλάνα', en: 'Plans' },
  { path: '/chats', icon: MessageSquare, el: 'Συνομιλίες', en: 'Chats' },
  { path: '/profile', icon: User, el: 'Προφίλ', en: 'Profile' },
] as const;

function BarLink({ tile }: { tile: QuickNavTileDef }) {
  const { t } = useLanguage();
  const tok = useThemeStyles();
  const Icon = quickNavIcon(tile.id);
  const caption = barCaption(tile);
  const label = t(caption.el, caption.en);
  return (
    <NavLink
      to={tile.path}
      onTouchStart={() => prefetchPath(tile.path)}
      onFocus={() => prefetchPath(tile.path)}
      className={({ isActive }) =>
        cn(
          'flex flex-col items-center justify-center gap-1 min-w-[60px] min-h-11 px-1 rounded-2xl transition-colors',
          isActive ? 'font-semibold' : tok.navInactive,
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-full transition-colors',
              isActive && tok.navActive,
            )}
          >
            <Icon className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className={cn('text-xs font-medium leading-none', isActive && (tok.isDark ? 'text-white' : 'text-ink'))}>
            {label}
          </span>
        </>
      )}
    </NavLink>
  );
}

export function BottomNav() {
  const tok = useThemeStyles();
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const minimalMode = useUIStore((s) => s.minimalMode);
  const conversations = useChatStore((s) => s.conversations);
  const unreadChats = conversations.reduce(
    (sum, c) => sum + (c.status === 'archived' ? 0 : c.unreadCount),
    0,
  );
  const swipe = useBottomSwipeQuickNav();
  const { bar } = useQuickNavLayout();
  if (pathname.startsWith('/chat/')) return null;

  if (minimalMode) {
    return (
      <nav
        aria-label={t('Κύρια πλοήγηση', 'Primary navigation')}
        className={cn(
          'md:hidden fixed bottom-0 left-0 w-full backdrop-blur-md border-t border-border/80 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pt-1.5 flex items-center justify-around z-bottomnav select-none',
          tok.bottomNav,
        )}
      >
        {MINIMAL_TABS.map(({ path, icon: Icon, el, en }) => {
          const showBadge = path === '/chats' && unreadChats > 0;
          return (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              onTouchStart={() => prefetchPath(path)}
              onFocus={() => prefetchPath(path)}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 min-w-[68px] min-h-11 px-2 py-1 rounded-xl transition-colors',
                  isActive ? 'text-accent font-semibold' : 'text-ink-muted hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative inline-flex">
                    <Icon className={cn('h-[18px] w-[18px]', isActive && 'stroke-[2.2]')} aria-hidden />
                    {showBadge && (
                      <span className="minimal-attention-badge absolute -right-2 -top-1 min-w-[16px] h-4 px-1 rounded-full text-count font-bold leading-none flex items-center justify-center tabular-nums">
                        {unreadChats > 9 ? '9+' : unreadChats}
                      </span>
                    )}
                  </span>
                  <span className="text-xs font-medium leading-none">{t(el, en)}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    );
  }

  const leftCount = Math.floor(bar.length / 2);
  const left = bar.slice(0, leftCount);
  const right = bar.slice(leftCount);

  return (
    <>
      <div
        ref={swipe.navRef}
        data-bottom-swipe-origin=""
        className={cn(
          'md:hidden fixed bottom-0 left-0 w-full backdrop-blur-md border-t px-2 pb-4 pt-3 flex items-center justify-around shadow-soft-up-lg z-bottomnav touch-none select-none [&_a]:[user-drag:none]',
          tok.bottomNav,
        )}
      >
        {left.map((tile) => (
          <BarLink key={tile.id} tile={tile} />
        ))}
        <div className="flex flex-col items-center justify-center -mt-4">
          <NavLink
            to="/create"
            aria-label={t('Δημιουργία εκδήλωσης', 'Create event')}
            className={cn('w-11 h-11 rounded-full flex items-center justify-center transition-colors border-2 border-white shadow-round', tok.fab)}
          >
            <Plus className="h-[20px] w-[20px] icon-emphasis" aria-hidden />
          </NavLink>
          <span aria-hidden className={cn('text-xs font-medium mt-1', tok.muted)}>
            {t('Δημιουργία', 'Create')}
          </span>
        </div>
        {right.map((tile) => (
          <BarLink key={tile.id} tile={tile} />
        ))}
      </div>
      {swipe.open && <BottomSwipeQuickNav onClose={swipe.close} />}
    </>
  );
}
