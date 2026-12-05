import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../common/Modal';
import { useLanguage } from '../../lib/i18n';
import {
  selectPlanBCompareEvents,
  type BackupEventSuggestion,
  type PlanBTrigger,
} from '../../lib/conditions/backupPlan';
import type { Event } from '../../types';
import { EventComparePanel } from './EventComparePanel';

interface PlanBCompareModalProps {
  open: boolean;
  onClose: () => void;
  anchorEvent: Event;
  backups: BackupEventSuggestion[];
  trigger: PlanBTrigger;
  rainChance?: number | null;
}

/**
 * Focused Plan B comparison modal: compares the 2–3 best same-day/time
 * indoor or nearby alternatives side-by-side and lets the group send a
 * 1-tap «Αλλαγή πλάνου» poll straight to their group chat.
 */
export function PlanBCompareModal({
  open,
  onClose,
  anchorEvent,
  backups,
  trigger,
  rainChance,
}: PlanBCompareModalProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [comparedEvents, setComparedEvents] = useState<Event[]>(() =>
    selectPlanBCompareEvents(anchorEvent, backups, trigger),
  );

  useEffect(() => {
    if (open) {
      setComparedEvents(selectPlanBCompareEvents(anchorEvent, backups, trigger));
    }
  }, [open, anchorEvent, backups, trigger]);

  if (!open || comparedEvents.length < 2) return null;

  const handleRemove = (eventId: string) => {
    setComparedEvents((prev) => {
      const next = prev.filter((e) => e.id !== eventId);
      if (next.length < 2) {
        onClose();
        return prev;
      }
      return next;
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Πλάνο Β · Σύγκριση εναλλακτικών', 'Plan B · Compare backups')}
      size="lg"
      className="sm:max-w-2xl"
    >
      <EventComparePanel
        events={comparedEvents}
        onRemove={handleRemove}
        onFocusSingle={(id) => {
          onClose();
          navigate(`/events/${id}#conditions`);
        }}
        onOpenEvent={(id) => {
          onClose();
          navigate(`/events/${id}#conditions`);
        }}
        onNavigateChat={onClose}
        planBContext={{
          anchorEvent,
          trigger,
          rainChance,
          backups,
          onBackToOriginal: onClose,
        }}
      />
    </Modal>
  );
}
