import React, { useState } from 'react';
import {
  Bot,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  MapPin,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { APP_TYPO } from '../../lib/typographyTokens';
import { formatEur } from '../../lib/money';
import { Button } from '../common/Button';
import { AppSelect } from '../common/AppSelect';
import { MapPinPicker } from '../common/MapPinPicker';

interface CreateEventMinimalProps {
  isEdit: boolean;
  prefilledByAi: boolean;
  aiDraftFilled: boolean;
  onDismissAiDraft: () => void;
  title: string;
  setTitle: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
  categoryLabels: Record<string, string>;
  description: string;
  setDescription: (v: string) => void;
  aiWriting: boolean;
  onWriteDescriptionWithAi: () => void;
  imagePreview: string | null;
  onRemoveImage: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  date: string;
  setDate: (v: string) => void;
  time: string;
  setTime: (v: string) => void;
  duration: string;
  setDuration: (v: string) => void;
  location: string;
  setLocation: (v: string) => void;
  coordinates: { lat: number; lng: number };
  setCoordinates: (v: { lat: number; lng: number }) => void;
  visibility: 'public' | 'private';
  setVisibility: (v: 'public' | 'private') => void;
  maxAttendees: number;
  setMaxAttendees: (v: number) => void;
  isPaid: boolean;
  setIsPaid: (v: boolean) => void;
  price: number;
  setPrice: (v: number) => void;
  onSubmit: () => void;
}

/**
 * Luma-inspired 3-step calm event creation wizard in Minimalist Mode:
 * 1) What & When · 2) Where · 3) Crew & Publish
 * Keeps 100% of fields and AI drafting intact with zero visual overload.
 */
export function CreateEventMinimal({
  isEdit,
  prefilledByAi,
  aiDraftFilled,
  onDismissAiDraft,
  title,
  setTitle,
  category,
  setCategory,
  categoryLabels,
  description,
  setDescription,
  aiWriting,
  onWriteDescriptionWithAi,
  imagePreview,
  onRemoveImage,
  fileInputRef,
  onImageUpload,
  date,
  setDate,
  time,
  setTime,
  duration,
  setDuration,
  location,
  setLocation,
  coordinates,
  setCoordinates,
  visibility,
  setVisibility,
  maxAttendees,
  setMaxAttendees,
  isPaid,
  setIsPaid,
  price,
  setPrice,
  onSubmit,
}: CreateEventMinimalProps) {
  const { t, language } = useLanguage();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const stepLabels = [
    t('1. Τι & Πότε', '1. What & When'),
    t('2. Πού', '2. Where'),
    t('3. Παρέα & Δημοσίευση', '3. Crew & Publish'),
  ];

  const fieldCls =
    'w-full rounded-2xl border border-border bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';

  return (
    <div className="mx-auto max-w-2xl space-y-6 sm:space-y-7 pb-24 md:pb-10">
      {(prefilledByAi || aiDraftFilled) && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-accent/30 bg-accent-soft px-3.5 py-2.5 text-xs font-medium text-ink"
        >
          <Bot className="h-4 w-4 shrink-0 text-accent" aria-hidden />
          <span className="flex-1">
            {t(
              'Το Nakamas AI προσυμπλήρωσε τα βασικά στοιχεία.',
              'Nakamas AI pre-filled the key fields.',
            )}
          </span>
          {aiDraftFilled && (
            <button type="button" onClick={onDismissAiDraft} className="font-semibold underline shrink-0">
              {t('Απόκρυψη', 'Dismiss')}
            </button>
          )}
        </p>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className={cn(APP_TYPO.pageTitle, 'text-ink')}>
            {isEdit ? t('Επεξεργασία εκδήλωσης', 'Edit Event') : t('Νέα εκδήλωση', 'New Event')}
          </h1>
          <span className="text-xs font-medium text-ink-muted tabular-nums">
            {step} / 3
          </span>
        </div>

        {/* Calm segmented 3-step indicator */}
        <div className="grid grid-cols-3 gap-2">
          {stepLabels.map((lbl, idx) => {
            const n = (idx + 1) as 1 | 2 | 3;
            const active = step === n;
            const done = step > n;
            return (
              <button
                key={lbl}
                type="button"
                onClick={() => {
                  if (n <= step || (n === 2 && title && category) || (n === 3 && title && category && location)) {
                    setStep(n);
                  }
                }}
                className={cn(
                  'rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors border',
                  active
                    ? 'border-accent bg-accent-soft text-accent-strong font-semibold'
                    : done
                      ? 'border-border bg-surface-raised text-ink'
                      : 'border-border/60 bg-surface text-ink-muted',
                )}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-3xl border border-border/80 bg-surface-raised p-5 sm:p-6 shadow-soft space-y-6">
        {step === 1 && (
          <>
            <div>
              <label htmlFor="min-create-title" className="block text-xs font-semibold text-ink-muted mb-1.5">
                {t('Τίτλος εκδήλωσης', 'Event title')}
              </label>
              <input
                id="min-create-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('π.χ. Απογευματινός καφές & περίπατος', 'e.g. Sunset coffee & walk')}
                className={fieldCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="min-create-category" className="block text-xs font-semibold text-ink-muted mb-1.5">
                  {t('Κατηγορία', 'Category')}
                </label>
                <AppSelect
                  id="min-create-category"
                  ariaLabel={t('Κατηγορία', 'Category')}
                  value={category}
                  onValueChange={setCategory}
                  placeholder={t('Επίλεξε…', 'Select…')}
                  className={cn(fieldCls, 'bg-surface')}
                  options={[
                    { value: '', label: t('Επίλεξε…', 'Select…') },
                    ...Object.entries(categoryLabels)
                      .filter(([k]) => k !== 'All')
                      .map(([k, lbl]) => ({ value: k, label: lbl })),
                    ...(category && !(category in categoryLabels) ? [{ value: category, label: category }] : []),
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="min-create-date" className="flex items-center gap-1 text-xs font-semibold text-ink-muted mb-1.5">
                    <Calendar className="h-3.5 w-3.5" aria-hidden />
                    {t('Ημερομηνία', 'Date')}
                  </label>
                  <input
                    id="min-create-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label htmlFor="min-create-time" className="flex items-center gap-1 text-xs font-semibold text-ink-muted mb-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden />
                    {t('Ώρα', 'Time')}
                  </label>
                  <input
                    id="min-create-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className={fieldCls}
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="min-create-desc" className="text-xs font-semibold text-ink-muted">
                  {t('Περιγραφή (προαιρετικό)', 'Description (optional)')}
                </label>
                <button
                  type="button"
                  onClick={onWriteDescriptionWithAi}
                  disabled={aiWriting}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 text-xs font-semibold text-accent-strong hover:bg-accent/15 disabled:opacity-60"
                >
                  <Bot className="h-3.5 w-3.5" aria-hidden />
                  {aiWriting ? t('Γράφω…', 'Writing…') : t('Γράψε με AI', 'Write with AI')}
                </button>
              </div>
              <textarea
                id="min-create-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('Με 1–2 προτάσεις, τι θα κάνουμε;', 'In 1–2 lines, what is the plan?')}
                className={cn(fieldCls, 'resize-none')}
              />
            </div>

            {/* Optional cover upload collapsed gracefully */}
            <div>
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/jpeg, image/png"
                onChange={onImageUpload}
              />
              {imagePreview ? (
                <div className="relative h-32 w-full overflow-hidden rounded-2xl border border-border">
                  <img src={imagePreview} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={onRemoveImage}
                    className="absolute right-2.5 top-2.5 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white hover:bg-black/80"
                  >
                    {t('Αφαίρεση', 'Remove')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-dashed border-border px-3.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-border-strong transition-colors"
                >
                  <Camera className="h-4 w-4" aria-hidden />
                  {t('Προσθήκη φωτογραφίας (προαιρετικό)', 'Add cover photo (optional)')}
                </button>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <Button
                onClick={() => setStep(2)}
                disabled={!title.trim() || !category}
                className="w-full sm:w-auto sm:min-w-[180px] rounded-2xl"
              >
                {t('Επόμενο: Πού →', 'Next: Where →')}
              </Button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <label htmlFor="min-create-loc" className="block text-xs font-semibold text-ink-muted mb-1.5">
                {t('Περιοχή ή σημείο συνάντησης', 'Area or meeting spot')}
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" aria-hidden />
                <input
                  id="min-create-loc"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t('π.χ. ΚΠΙΣΝ, Καλλιθέα ή Μοναστηράκι', 'e.g. SNFCC, Kallithea or Monastiraki')}
                  className={cn(fieldCls, 'pl-10')}
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-ink-muted mb-2">
                {t('Σημείο στον χάρτη (προαιρετικό)', 'Pin on map (optional)')}
              </p>
              <MapPinPicker location={coordinates} onChange={setCoordinates} height="200px" />
            </div>

            <div>
              <label htmlFor="min-create-dur" className="block text-xs font-semibold text-ink-muted mb-1.5">
                {t('Εκτιμώμενη διάρκεια', 'Estimated duration')}
              </label>
              <AppSelect
                id="min-create-dur"
                ariaLabel={t('Διάρκεια', 'Duration')}
                value={duration}
                onValueChange={setDuration}
                className={cn(fieldCls, 'bg-surface')}
                options={[
                  { value: '1h', label: `1 ${t('ώρα', 'hour')}` },
                  { value: '2h', label: `2 ${t('ώρες', 'hours')}` },
                  { value: '3h', label: `3 ${t('ώρες', 'hours')}` },
                  { value: '4+h', label: `4+ ${t('ώρες', 'hours')}` },
                ]}
              />
            </div>

            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(1)} className="flex-1 rounded-2xl">
                {t('Πίσω', 'Back')}
              </Button>
              <Button
                onClick={() => setStep(3)}
                disabled={!location.trim()}
                className="flex-[2] rounded-2xl"
              >
                {t('Επόμενο: Παρέα →', 'Next: Crew →')}
              </Button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="min-create-max" className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted mb-1.5">
                  <Users className="h-3.5 w-3.5" aria-hidden />
                  {t('Μέγιστο μέγεθος παρέας', 'Max group size')}
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    id="min-create-max"
                    type="number"
                    min="2"
                    max="50"
                    value={maxAttendees}
                    onChange={(e) => setMaxAttendees(Number(e.target.value))}
                    className={cn(fieldCls, 'w-24 text-center')}
                  />
                  <span className="text-xs text-ink-muted">{t('άτομα', 'people')}</span>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-ink-muted mb-1.5">{t('Κόστος', 'Cost')}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPaid(false)}
                    className={cn(
                      'flex-1 h-10 rounded-xl border text-xs font-semibold transition-colors',
                      !isPaid ? 'border-accent bg-accent-soft text-accent-strong' : 'border-border text-ink-muted',
                    )}
                  >
                    {t('Δωρεάν', 'Free')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPaid(true)}
                    className={cn(
                      'flex-1 h-10 rounded-xl border text-xs font-semibold transition-colors',
                      isPaid ? 'border-accent bg-accent-soft text-accent-strong' : 'border-border text-ink-muted',
                    )}
                  >
                    {t('Εισιτήριο', 'Paid')}
                  </button>
                </div>
                {isPaid && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink">€</span>
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={price}
                      onChange={(e) => setPrice(Number(e.target.value))}
                      className={cn(fieldCls, 'w-28 text-center py-1.5')}
                      aria-label={t('Τιμή σε ευρώ', 'Price in euros')}
                    />
                  </div>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-ink-muted mb-1.5">{t('Ορατότητα', 'Visibility')}</p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={cn(
                    'flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors',
                    visibility === 'public' ? 'border-accent bg-accent-soft text-accent-strong' : 'border-border text-ink-muted',
                  )}
                >
                  <Globe className="h-4 w-4 shrink-0" aria-hidden />
                  {t('Δημόσια', 'Public')}
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={cn(
                    'flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors',
                    visibility === 'private' ? 'border-accent bg-accent-soft text-accent-strong' : 'border-border text-ink-muted',
                  )}
                >
                  <Lock className="h-4 w-4 shrink-0" aria-hidden />
                  {t('Με πρόσκληση', 'Invite only')}
                </button>
              </div>
            </div>

            {/* Clean pre-publish recap */}
            <div className="rounded-2xl border border-border/70 bg-surface px-4 py-3 text-xs space-y-1 text-ink-muted">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden />
                <span className="truncate">{title || t('Νέα εκδήλωση', 'New event')}</span>
              </div>
              <p>
                {date || t('Ημερομηνία TBD', 'Date TBD')} · {time || '18:00'} · {location || 'Athens'} ·{' '}
                {isPaid ? formatEur(Math.max(0, Number(price) || 0), language) : t('Δωρεάν', 'Free')} ·{' '}
                {maxAttendees} {t('άτομα', 'people')}
              </p>
            </div>

            <div className="flex gap-3 pt-1">
              <Button variant="outline" onClick={() => setStep(2)} className="flex-1 rounded-2xl">
                {t('Πίσω', 'Back')}
              </Button>
              <Button onClick={onSubmit} className="flex-[2] rounded-2xl bg-accent text-accent-fg hover:bg-accent-strong">
                {isEdit ? t('Αποθήκευση', 'Save changes') : t('Δημοσίευση', 'Publish')}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
