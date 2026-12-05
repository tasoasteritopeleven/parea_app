import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSun, Moon, Snowflake, Sun } from 'lucide-react';
import type { WeatherKind } from '../../lib/conditions/weather';
import { cn } from '../../lib/utils';

const ICONS = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: Snowflake,
  storm: CloudLightning,
} as const;

/** One icon per kind of weather; clear nights get the moon. Decorative: the text beside it says the same. */
export function WeatherIcon({ kind, isDay = true, className }: { kind: WeatherKind; isDay?: boolean; className?: string }) {
  const Icon = kind === 'clear' && !isDay ? Moon : ICONS[kind];
  const tone =
    kind === 'clear' || kind === 'partly'
      ? isDay
        ? 'text-amber-500'
        : 'text-indigo-400'
      : kind === 'rain' || kind === 'drizzle' || kind === 'storm'
        ? 'text-sky-600 dark:text-sky-400'
        : 'text-ink-muted';
  return <Icon className={cn('shrink-0', tone, className)} aria-hidden />;
}
