import { useState } from 'react';
import { CloudSun } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { weatherKind, WEATHER_LABEL } from '../../lib/conditions/weather';
import { useForecast, useMyLocation } from '../../hooks/useConditions';
import { WeatherIcon } from '../conditions/WeatherIcon';
import { WeatherSheet } from '../conditions/WeatherSheet';

const ATHENS = { lat: 37.9838, lng: 23.7275 };

/**
 * Round live-weather button in the Home hero (44–48px, same as before). It
 * shows a temperature only when one was actually measured: offline it shows
 * the icon alone. A tap opens the full weather sheet.
 */
export function HomeWeatherBadge({
  size = 'md',
  className,
}: {
  size?: 'sm' | 'md';
  className?: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const location = useMyLocation();
  const place = location.position ?? ATHENS;
  const { forecast } = useForecast(place.lat, place.lng);
  const now = forecast?.current ?? null;
  const kind = now ? weatherKind(now.code) : null;
  const where = location.status === 'on' ? t('Κοντά σου', 'Near you') : t('Αθήνα', 'Athens');
  const label = now && kind
    ? `${where} · ${now.tempC}°C · ${t(WEATHER_LABEL[kind].el, WEATHER_LABEL[kind].en)}. ${t('Άνοιγμα καιρού', 'Open weather')}`
    : t('Καιρός', 'Weather');

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        aria-haspopup="dialog"
        title={label}
        data-weather-badge=""
        className={cn(
          'rounded-full border border-white/25 bg-white/15 backdrop-blur-sm text-white flex flex-col items-center justify-center shadow-round shrink-0 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
          size === 'sm' ? 'w-11 h-11' : 'w-12 h-12',
          className,
        )}
      >
        {now && kind ? (
          <>
            <WeatherIcon
              kind={kind}
              isDay={now.isDay}
              className={cn(size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4', now.isDay && (kind === 'clear' || kind === 'partly') ? '!text-amber-300' : '!text-cyan-200')}
            />
            <span className="text-count font-extrabold tabular-nums leading-none mt-0.5">{now.tempC}°</span>
          </>
        ) : (
          <CloudSun className={cn(size === 'sm' ? 'w-4 h-4' : 'w-5 h-5', 'text-cyan-100')} aria-hidden />
        )}
      </button>
      {open && <WeatherSheet open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
