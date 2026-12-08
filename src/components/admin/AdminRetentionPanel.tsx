import { useEffect, useState } from 'react';
import { Repeat } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { softCall } from '../../services/softApi';
import { authHeaders } from '../../lib/authToken';
import type { LoyaltyAction } from '../../lib/loyaltyCore';

interface Report {
  cohorts: { cohort: string; installs: number; d1: number | null; w1: number | null; w2_4: number | null }[];
  daily: { day: string; active: number }[];
  actions30: Record<LoyaltyAction, number>;
  activeDays30: number;
  privacyFloor: number;
}

const ACTION_LABELS: Record<LoyaltyAction, { el: string; en: string }> = {
  group_joined: { el: 'Μπήκαν σε ομάδα', en: 'Joined a group' },
  invite_created: { el: 'Έφτιαξαν πρόσκληση', en: 'Created an invite' },
  invite_answered: { el: 'Απαντήσεις σε προσκλήσεις', en: 'Invite answers' },
  checked_in: { el: 'Check-in στην πόρτα', en: 'Door check-ins' },
  feedback_sent: { el: 'Αξιολογήσεις', en: 'Feedback sent' },
  see_again_sent: { el: '«Ξανά μαζί» στάλθηκαν', en: '«Again together» sent' },
  see_again_match: { el: '«Ξανά μαζί» ταίριαξαν', en: '«Again together» matches' },
  call_joined: { el: 'Κλήσεις με σύνδεση', en: 'Connected calls' },
  venue_hold_requested: { el: 'Κρατήσεις από χώρο', en: 'Venue holds asked' },
};

/**
 * Admin › «Επιστροφές» (Φ29): do people come back? Built from anonymous
 * counters only (src/lib/loyaltyCore.ts) — no person can be singled out, and
 * cohorts under the privacy floor show no percentage.
 */
export function AdminRetentionPanel() {
  const { t } = useLanguage();
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void authHeaders()
      .then((headers) => softCall('/api/metrics/report', { headers }))
      .then((res) => alive && setReport(res?.status === 200 ? (res.body as Report) : null));
    return () => {
      alive = false;
    };
  }, []);

  const pct = (v: number | null) => (v === null ? t('λίγα δεδομένα', 'too few') : `${v}%`);
  const latest = report?.cohorts.find((c) => c.d1 !== null);
  const avgDaily = report && report.daily.length ? Math.round(report.activeDays30 / report.daily.length) : 0;
  const maxDaily = report ? Math.max(1, ...report.daily.map((d) => d.active)) : 1;

  return (
    <section aria-labelledby="admin-retention-title" className="space-y-3 rounded-2xl border border-border bg-surface-raised p-4">
      <h2 id="admin-retention-title" className="flex items-center gap-2 text-sm font-bold text-ink">
        <Repeat className="h-4 w-4" aria-hidden /> {t('Επιστροφές', 'Coming back')}
      </h2>
      {report === undefined ? (
        <p className="text-xs font-medium text-ink-muted" role="status">
          {t('Φόρτωση…', 'Loading…')}
        </p>
      ) : report === null ? (
        <p className="text-xs font-medium text-ink-muted">
          {t('Δεν υπάρχει server μετρήσεων εδώ (στατική φιλοξενία).', 'No metrics server here (static hosting).')}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: t('Επόμενη μέρα', 'Next day'), value: latest ? pct(latest.d1) : '—' },
              { label: t('1η εβδομάδα', 'First week'), value: latest ? pct(latest.w1) : '—' },
              { label: t('Εβδομάδες 2–4', 'Weeks 2–4'), value: latest ? pct(latest.w2_4) : '—' },
              { label: t('Ενεργές συσκευές / μέρα', 'Active devices / day'), value: String(avgDaily) },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-border p-3">
                <p className="text-xs font-bold text-ink-muted">{k.label}</p>
                <p className="mt-1 text-base font-bold text-ink">{k.value}</p>
              </div>
            ))}
          </div>
          {report.daily.length > 0 && (
            <div aria-label={t('Ενεργές συσκευές ανά μέρα, 30 μέρες', 'Active devices per day, 30 days')} role="img" className="flex h-16 items-end gap-0.5">
              {report.daily.map((d) => (
                <span key={d.day} title={`${d.day}: ${d.active}`} className="flex-1 rounded-t bg-accent/70" style={{ height: `${Math.max(4, (d.active / maxDaily) * 100)}%` }} />
              ))}
            </div>
          )}
          {report.cohorts.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">{t('Επιστροφές ανά εβδομάδα πρώτης χρήσης', 'Return by first-use week')}</caption>
                <thead>
                  <tr className="text-ink-muted">
                    <th className="py-1 pr-3 font-bold">{t('Εβδομάδα', 'Week')}</th>
                    <th className="py-1 pr-3 font-bold">{t('Νέες', 'New')}</th>
                    <th className="py-1 pr-3 font-bold">{t('Επόμενη μέρα', 'Next day')}</th>
                    <th className="py-1 pr-3 font-bold">{t('1η εβδ.', 'Week 1')}</th>
                    <th className="py-1 font-bold">{t('Εβδ. 2–4', 'Weeks 2–4')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.cohorts.map((c) => (
                    <tr key={c.cohort} className="border-t border-border font-semibold text-ink">
                      <td className="py-1 pr-3">{c.cohort}</td>
                      <td className="py-1 pr-3">{c.installs}</td>
                      <td className="py-1 pr-3">{pct(c.d1)}</td>
                      <td className="py-1 pr-3">{pct(c.w1)}</td>
                      <td className="py-1">{pct(c.w2_4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
            {(Object.keys(ACTION_LABELS) as LoyaltyAction[]).map((a) => (
              <li key={a} className="flex justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 font-semibold text-ink">
                <span>{t(ACTION_LABELS[a].el, ACTION_LABELS[a].en)}</span>
                <span>{report.actions30[a] ?? 0}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs font-medium text-ink-muted">
            {t(
              `Τελευταίες 30 μέρες. Ανώνυμοι μετρητές χωρίς αναγνωριστικό· εβδομάδες με λιγότερες από ${report.privacyFloor} νέες συσκευές δεν δείχνουν ποσοστά.`,
              `Last 30 days. Anonymous counters with no identifier; weeks with fewer than ${report.privacyFloor} new devices show no percentages.`,
            )}
          </p>
        </>
      )}
    </section>
  );
}
