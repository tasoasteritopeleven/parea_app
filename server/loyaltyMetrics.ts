/**
 * Loyalty metrics on the server (Φ29): counters only. Every ping adds to
 * (day, cohort, metric) totals; nothing about a device, an IP or a person is
 * kept. The report hides any cohort under LOYALTY_PRIVACY_FLOOR installs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runtimeDir } from './runtimeDir.ts';
import {
  LOYALTY_ACTIONS,
  LOYALTY_PRIVACY_FLOOR,
  daysBetween,
  type LoyaltyAction,
  type LoyaltyPing,
} from '../src/lib/loyaltyCore.ts';

export function openMetricsDb(file = path.join(runtimeDir(), 'loyalty-metrics.db')): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS metric_counters (
      day TEXT NOT NULL,
      cohort TEXT NOT NULL,
      metric TEXT NOT NULL,
      n INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, cohort, metric)
    );
  `);
  return db;
}

const today = (now: Date) => now.toISOString().slice(0, 10);

/** Adds a ping to the counters. Days far from today (clock errors, replays) are ignored. */
export function recordPing(db: DatabaseSync, ping: LoyaltyPing, now = new Date()): number {
  const t = today(now);
  const add = db.prepare(
    `INSERT INTO metric_counters (day, cohort, metric, n) VALUES (?, ?, ?, ?)
     ON CONFLICT (day, cohort, metric) DO UPDATE SET n = n + excluded.n`,
  );
  let kept = 0;
  db.exec('BEGIN');
  try {
    for (const d of ping.days) {
      const age = daysBetween(d.day, t);
      if (age < -1 || age > 30) continue;
      for (const e of d.events) add.run(d.day, ping.cohort, `event:${e}`, 1);
      for (const [a, n] of Object.entries(d.actions)) add.run(d.day, ping.cohort, `action:${a}`, n as number);
      kept++;
    }
    // Counters older than about 13 months are not needed for any report.
    db.prepare('DELETE FROM metric_counters WHERE day < ?').run(new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return kept;
}

export interface CohortRow {
  cohort: string;
  installs: number;
  /** null below the privacy floor. */
  d1: number | null;
  w1: number | null;
  w2_4: number | null;
}

export interface LoyaltyReport {
  cohorts: CohortRow[];
  daily: { day: string; active: number }[];
  actions30: Record<LoyaltyAction, number>;
  activeDays30: number;
  privacyFloor: number;
}

export function buildReport(db: DatabaseSync, now = new Date()): LoyaltyReport {
  const sum = (metric: string, where = '', ...args: (string | number)[]) =>
    db.prepare(`SELECT cohort, SUM(n) AS n FROM metric_counters WHERE metric = ? ${where} GROUP BY cohort`).all(metric, ...args) as {
      cohort: string;
      n: number;
    }[];
  const byCohort = (rows: { cohort: string; n: number }[]) => new Map(rows.map((r) => [r.cohort, Number(r.n)]));
  const installs = byCohort(sum('event:install'));
  const d1 = byCohort(sum('event:returned_d1'));
  const w1 = byCohort(sum('event:returned_w1'));
  const w24 = byCohort(sum('event:returned_w2_4'));
  const pct = (n: number | undefined, base: number) => (base >= LOYALTY_PRIVACY_FLOOR ? Math.round(((n ?? 0) / base) * 1000) / 10 : null);
  const cohorts = [...installs.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 12)
    .map(([cohort, base]) => ({ cohort, installs: base, d1: pct(d1.get(cohort), base), w1: pct(w1.get(cohort), base), w2_4: pct(w24.get(cohort), base) }));

  const since = new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  const daily = (
    db.prepare(`SELECT day, SUM(n) AS n FROM metric_counters WHERE metric = 'event:active' AND day >= ? GROUP BY day ORDER BY day`).all(since) as {
      day: string;
      n: number;
    }[]
  ).map((r) => ({ day: r.day, active: Number(r.n) }));
  const actions30 = Object.fromEntries(LOYALTY_ACTIONS.map((a) => [a, 0])) as Record<LoyaltyAction, number>;
  for (const r of db
    .prepare(`SELECT metric, SUM(n) AS n FROM metric_counters WHERE metric LIKE 'action:%' AND day >= ? GROUP BY metric`)
    .all(since) as { metric: string; n: number }[]) {
    const a = r.metric.slice('action:'.length) as LoyaltyAction;
    if (a in actions30) actions30[a] = Number(r.n);
  }
  return { cohorts, daily, actions30, activeDays30: daily.reduce((s, d) => s + d.active, 0), privacyFloor: LOYALTY_PRIVACY_FLOOR };
}
