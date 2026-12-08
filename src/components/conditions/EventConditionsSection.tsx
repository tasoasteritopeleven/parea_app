import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { CloudSun } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { eventSetting } from '../../lib/conditions/setting';
import type { Event } from '../../types';
import { EventConditionsDeck } from './EventConditionsDeck';

/** The event page's «Πριν πας» card. Online events have neither weather nor a trip, so they get nothing. */
export function EventConditionsSection({ event }: { event: Event }) {
  const { t } = useLanguage();
  const { hash } = useLocation();
  // Links from the weather sheet and plan cards land here.
  useEffect(() => {
    if (hash !== '#conditions') return;
    const id = window.setTimeout(() => document.getElementById('conditions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    return () => window.clearTimeout(id);
  }, [hash]);
  if (eventSetting(event) === 'online') return null;
  return (
    <section id="conditions" aria-labelledby="conditions-title" className="scroll-mt-28">
      <EventConditionsDeck
        event={event}
        headerLeft={
          <h2 id="conditions-title" className="flex items-center gap-2 text-sm font-bold">
            <CloudSun className="h-4 w-4 text-accent" aria-hidden />
            {t('Πριν πας', 'Before you go')}
          </h2>
        }
      />
    </section>
  );
}
