import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Compass,
  Euro,
  Footprints,
  Layers,
  ListChecks,
  MapPin,
  Navigation,
  Scale,
  ShieldAlert,
  Sparkles,
  Thermometer,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import { APP_ROUTES } from '../../ai/routes';
import { isOrganizerUser, isPlatformAdmin } from '../../lib/roles';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import {
  buildEventEntitySmartRef,
  buildGroupEntitySmartRef,
  buildMultiEventSmartRef,
  buildPlanBSmartRef,
  buildRouteSmartRef,
  buildSmartRefForEventAspect,
  SMART_LINK_ASPECTS,
} from '../../lib/smartLinks';
import type { Event } from '../../types';
import type { ChatSmartRef, ChatSmartRefKind } from '../../types/chat';

export type SmartLinkTab = 'conditions' | 'multi' | 'entities' | 'pages';

interface SmartLinkPaletteProps {
  open: boolean;
  onClose: () => void;
  /** External query (from `/` typing) when active; otherwise internal search input is shown. */
  slashQuery?: string | null;
  contextEvent?: Event | null;
  allowPollAction?: boolean;
  onSelectRef: (ref: ChatSmartRef) => void;
  onSendDatePoll?: (event: Event) => void;
  className?: string;
}

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function iconForSmartRefKind(kind: ChatSmartRefKind) {
  switch (kind) {
    case 'conditions_weather':
      return Thermometer;
    case 'conditions_traffic':
      return Navigation;
    case 'conditions_route':
      return MapPin;
    case 'conditions_transport':
      return Footprints;
    case 'conditions_cost':
      return Euro;
    case 'conditions_checklist':
      return ListChecks;
    case 'conditions_vibe':
      return Sparkles;
    case 'conditions_attendance':
      return Users;
    case 'conditions_dates':
      return CalendarClock;
    case 'compare':
      return Scale;
    case 'day_combo':
      return Layers;
    case 'plan_b':
      return ShieldAlert;
    case 'route':
    case 'group':
    case 'event':
    case 'conditions_card':
    default:
      return Compass;
  }
}

export function SmartLinkPalette({
  open,
  onClose,
  slashQuery = null,
  contextEvent = null,
  allowPollAction = false,
  onSelectRef,
  onSendDatePoll,
  className,
}: SmartLinkPaletteProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const events = useStore((s) => s.events);
  const groups = useStore((s) => s.groups);
  const me = useStore((s) => s.currentUser);
  const isAdmin = isPlatformAdmin(me);
  const isOrganizer = isOrganizerUser(me);

  const liveEvents = useMemo(
    () =>
      events
        .filter((e) => isLiveCatalogEvent(e))
        .slice(0, 18),
    [events],
  );

  const [tab, setTab] = useState<SmartLinkTab>('conditions');
  const [localSearch, setLocalSearch] = useState('');
  const [targetEventId, setTargetEventId] = useState<string>(
    contextEvent?.id ?? liveEvents[0]?.id ?? '',
  );
  const [multiMode, setMultiMode] = useState<'compare' | 'day_combo'>('compare');
  const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>(
    contextEvent ? [contextEvent.id] : [],
  );
  const [highlightIdx, setHighlightIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    if (contextEvent) {
      setTargetEventId(contextEvent.id);
      setSelectedMultiIds([contextEvent.id]);
    } else if (!targetEventId && liveEvents[0]) {
      setTargetEventId(liveEvents[0].id);
    }
    setHighlightIdx(0);
  }, [open, contextEvent, liveEvents, targetEventId]);

  const effectiveQuery = normalize(slashQuery !== null ? slashQuery : localSearch);
  const targetEvent =
    events.find((e) => e.id === targetEventId) ?? contextEvent ?? liveEvents[0] ?? null;

  const visibleRoutes = useMemo(
    () =>
      APP_ROUTES.filter((r) => {
        if (r.adminOnly && !isAdmin) return false;
        if (r.organizerOnly && !isOrganizer) return false;
        return true;
      }),
    [isAdmin, isOrganizer],
  );

  // Unified flat list for `/` live search or current tab
  const quickItems = useMemo(() => {
    const out: Array<{
      id: string;
      kind: ChatSmartRefKind;
      label: string;
      desc: string;
      build: () => ChatSmartRef;
      isDates?: boolean;
    }> = [];

    const addConditionsAspects = (ev: Event | null) => {
      if (!ev) return;
      for (const a of SMART_LINK_ASPECTS) {
        if (a.category === 'conditions' || a.kind === 'plan_b') {
          out.push({
            id: `${a.kind}:${ev.id}`,
            kind: a.kind,
            label: isGreek ? a.el : a.en,
            desc: isGreek ? `${a.descEl} · ${ev.title}` : `${a.descEn} · ${ev.title}`,
            isDates: a.kind === 'conditions_dates',
            build: () =>
              a.kind === 'plan_b'
                ? buildPlanBSmartRef(ev)
                : buildSmartRefForEventAspect(ev, a.kind),
          });
        }
      }
    };

    if (effectiveQuery.length > 0) {
      addConditionsAspects(targetEvent);
      for (const ev of liveEvents) {
        out.push({
          id: `event:${ev.id}`,
          kind: 'event',
          label: ev.title,
          desc: `${ev.date}${ev.time ? ` · ${ev.time}` : ''} · ${ev.locationArea}`,
          build: () => buildEventEntitySmartRef(ev),
        });
      }
      for (const g of groups.filter((x) => x.status !== 'cancelled').slice(0, 10)) {
        const ev = events.find((e) => e.id === g.eventId);
        out.push({
          id: `group:${g.id}`,
          kind: 'group',
          label: ev ? `${ev.title} (${g.members.length}/${g.targetSize})` : g.meetingPoint || g.id,
          desc: g.meetingPoint || (isGreek ? 'Παρέα εκδήλωσης' : 'Event group'),
          build: () => buildGroupEntitySmartRef(g, ev?.title),
        });
      }
      for (const r of visibleRoutes) {
        out.push({
          id: `route:${r.id}`,
          kind: 'route',
          label: isGreek ? r.labelEl : r.labelEn,
          desc: r.path,
          build: () => buildRouteSmartRef(r),
        });
      }
      return out.filter((item) => {
        const hay = normalize(`${item.label} ${item.desc} ${item.id}`);
        if (hay.includes(effectiveQuery)) return true;
        const aspect = SMART_LINK_ASPECTS.find((a) => a.kind === item.kind);
        return aspect ? aspect.slashAliases.some((al) => normalize(al).includes(effectiveQuery)) : false;
      });
    }

    if (tab === 'conditions') {
      addConditionsAspects(targetEvent);
    } else if (tab === 'entities') {
      for (const ev of liveEvents) {
        out.push({
          id: `event:${ev.id}`,
          kind: 'event',
          label: ev.title,
          desc: `${ev.date}${ev.time ? ` · ${ev.time}` : ''} · ${ev.locationArea}`,
          build: () => buildEventEntitySmartRef(ev),
        });
      }
      for (const g of groups.filter((x) => x.status !== 'cancelled').slice(0, 8)) {
        const ev = events.find((e) => e.id === g.eventId);
        out.push({
          id: `group:${g.id}`,
          kind: 'group',
          label: ev ? `${ev.title} (${g.members.length}/${g.targetSize})` : g.meetingPoint || g.id,
          desc: g.meetingPoint || (isGreek ? 'Ενεργή παρέα' : 'Active group'),
          build: () => buildGroupEntitySmartRef(g, ev?.title),
        });
      }
    } else if (tab === 'pages') {
      for (const r of visibleRoutes) {
        out.push({
          id: `route:${r.id}`,
          kind: 'route',
          label: isGreek ? r.labelEl : r.labelEn,
          desc: r.path,
          build: () => buildRouteSmartRef(r),
        });
      }
    }
    return out;
  }, [effectiveQuery, tab, targetEvent, liveEvents, groups, visibleRoutes, isGreek]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [effectiveQuery, tab]);

  // Keyboard navigation when opened
  useEffect(() => {
    if (!open || (tab === 'multi' && !effectiveQuery)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (quickItems.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((i) => (i + 1) % quickItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((i) => (i - 1 + quickItems.length) % quickItems.length);
      } else if ((e.key === 'Enter' || e.key === 'Tab') && slashQuery !== null) {
        e.preventDefault();
        const item = quickItems[highlightIdx];
        if (item) onSelectRef(item.build());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, tab, effectiveQuery, quickItems, highlightIdx, slashQuery, onSelectRef, onClose]);

  if (!open) return null;

  const toggleMultiEvent = (id: string) => {
    setSelectedMultiIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const commitMultiSelection = () => {
    const picked = selectedMultiIds
      .map((id) => events.find((e) => e.id === id))
      .filter((e): e is Event => Boolean(e));
    if (picked.length < 2) return;
    onSelectRef(buildMultiEventSmartRef(picked, multiMode));
  };

  return (
    <div
      role="dialog"
      aria-label={t('Εισαγωγή έξυπνης κάρτας', 'Insert Smart Link card')}
      className={cn(
        'mb-2 overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-soft-lg',
        className,
      )}
    >
      {/* Header + search when opened manually */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Compass className="h-4 w-4 shrink-0 text-accent" aria-hidden />
          <span className="truncate text-xs font-bold text-ink">
            {t('Έξυπνες κάρτες & σύνδεσμοι', 'Smart cards & links')}
          </span>
          <span className="hidden text-2xs font-medium text-ink-muted sm:inline">
            · {t('Συντόμευση /', 'Shortcut /')}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Κλείσιμο επιλογέα', 'Close picker')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {slashQuery === null && (
        <div className="border-b border-border px-3 py-2">
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('Αναζήτηση κάρτας, καιρού, κόστους, σελίδας…', 'Search widget card, cost, route, page…')}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>
      )}

      {/* Segmented filter tabs (hidden while filtering directly via query) */}
      {effectiveQuery.length === 0 && (
        <div className="flex items-center gap-1 overflow-x-auto border-b border-border bg-surface/60 px-2 py-1.5 scrollbar-hide">
          {(
            [
              { id: 'conditions', label: t('Πριν πας', 'Before you go') },
              { id: 'multi', label: t('Σύγκριση & Πλάνο', 'Compare & Combo') },
              { id: 'entities', label: t('Εκδηλώσεις & Παρέες', 'Events & Groups') },
              { id: 'pages', label: t('Σελίδες', 'Pages') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'min-h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-2xs font-semibold transition-colors',
                tab === item.id
                  ? 'bg-surface-raised text-ink shadow-soft'
                  : 'text-ink-muted hover:text-ink',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Target event switcher when on Conditions tab and no explicit query */}
      {effectiveQuery.length === 0 && tab === 'conditions' && liveEvents.length > 0 && (
        <div className="flex items-center gap-2 border-b border-border/70 bg-surface/35 px-3 py-1.5">
          <label htmlFor="smart-link-event-select" className="shrink-0 text-2xs font-medium text-ink-muted">
            {t('Εκδήλωση:', 'Event:')}
          </label>
          <select
            id="smart-link-event-select"
            value={targetEvent?.id ?? ''}
            onChange={(e) => setTargetEventId(e.target.value)}
            className="min-w-0 flex-1 truncate rounded-lg border border-border bg-surface-raised px-2 py-1 text-2xs font-semibold text-ink focus:border-accent focus:outline-none"
          >
            {liveEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title} ({ev.date})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Body */}
      <div className="max-h-64 overflow-y-auto p-1.5">
        {effectiveQuery.length === 0 && tab === 'multi' ? (
          <div className="space-y-2.5 p-1.5">
            <div className="flex items-center gap-1 rounded-xl bg-surface p-1">
              <button
                type="button"
                onClick={() => setMultiMode('compare')}
                className={cn(
                  'min-h-9 flex-1 rounded-lg px-2.5 text-xs font-semibold transition-colors',
                  multiMode === 'compare' ? 'bg-surface-raised text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
                )}
              >
                {t('Σύγκριση (2–4)', 'Compare (2–4)')}
              </button>
              <button
                type="button"
                onClick={() => setMultiMode('day_combo')}
                className={cn(
                  'min-h-9 flex-1 rounded-lg px-2.5 text-xs font-semibold transition-colors',
                  multiMode === 'day_combo' ? 'bg-surface-raised text-ink shadow-soft' : 'text-ink-muted hover:text-ink',
                )}
              >
                {t('Πλάνο Ημέρας (Combo)', 'Day Combo')}
              </button>
            </div>

            <div className="max-h-36 space-y-1 overflow-y-auto">
              {liveEvents.slice(0, 12).map((ev) => {
                const checked = selectedMultiIds.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => toggleMultiEvent(ev.id)}
                    className={cn(
                      'flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors',
                      checked ? 'bg-accent-soft/60 text-ink' : 'hover:bg-surface',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-white',
                        checked ? 'border-accent bg-accent' : 'border-border bg-surface-raised',
                      )}
                      aria-hidden
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{ev.title}</p>
                      <p className="truncate text-2xs text-ink-muted">
                        {ev.date}{ev.time ? ` · ${ev.time}` : ''} · {ev.locationArea}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={selectedMultiIds.length < 2}
              onClick={commitMultiSelection}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong disabled:opacity-45"
            >
              {multiMode === 'compare'
                ? t(`Εισαγωγή Σύγκρισης (${selectedMultiIds.length})`, `Insert Comparison (${selectedMultiIds.length})`)
                : t(`Εισαγωγή Πλάνου Ημέρας (${selectedMultiIds.length})`, `Insert Day Combo (${selectedMultiIds.length})`)}
            </button>
          </div>
        ) : quickItems.length === 0 ? (
          <p className="px-3 py-5 text-center text-xs text-ink-muted">
            {t('Δεν βρέθηκε αντίστοιχη κάρτα ή σελίδα.', 'No matching Smart Link found.')}
          </p>
        ) : (
          <div className="space-y-0.5">
            {quickItems.map((item, idx) => {
              const Icon = iconForSmartRefKind(item.kind);
              const active = idx === highlightIdx;
              return (
                <div
                  key={item.id}
                  className={cn(
                    'flex min-h-[44px] items-center gap-2 rounded-xl px-2 py-1 transition-colors',
                    active ? 'bg-accent-soft/55' : 'hover:bg-surface',
                  )}
                >
                  <button
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => onSelectRef(item.build())}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-accent">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-ink">
                        {item.label}
                      </span>
                      <span className="block truncate text-2xs text-ink-muted">
                        {item.desc}
                      </span>
                    </span>
                  </button>

                  {item.isDates && allowPollAction && onSendDatePoll && targetEvent && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendDatePoll(targetEvent);
                      }}
                      className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-surface-raised px-2.5 text-2xs font-bold text-accent-strong hover:border-accent"
                    >
                      <Vote className="h-3.5 w-3.5" aria-hidden />
                      {t('Στείλε Poll', 'Send Poll')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
