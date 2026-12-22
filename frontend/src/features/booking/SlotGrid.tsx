import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import { Moon } from 'lucide-react';
import { useLang } from '@/hooks/ui';
import { cn, formatOMR, formatTime, pick } from '@/utils/format';
import type { CourtAvailability, Slot } from '@/types/api';

export function SlotLegend() {
  const { t } = useTranslation();
  const items = [
    ['bg-surface border border-line', t('booking.legendAvailable')],
    ['bg-navy', t('booking.legendSelected')],
    ['bg-sky/30 border border-sky', t('booking.legendHeld')],
    ['bg-mist [background-image:repeating-linear-gradient(135deg,transparent_0_4px,rgba(0,52,90,.15)_4px_5px)]', t('booking.legendReserved')],
    ['bg-paper border border-dashed border-line', t('booking.legendUnavailable')],
  ] as const;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-muted">
      {items.map(([cls, label]) => (
        <li key={label} className="inline-flex items-center gap-2">
          <span className={cn('size-3.5 rounded-[4px]', cls)} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Next selection after clicking a slot: extend/shrink a contiguous run, or start a new one. */
export function nextSelection(current: Slot[], clicked: Slot, max: number): Slot[] {
  if (current.length && current[0].courtId !== clicked.courtId) return [clicked];
  const idx = current.findIndex((s) => s.startAt === clicked.startAt);
  if (idx >= 0) {
    if (current.length === 1) return [];
    if (idx === 0) return current.slice(1);
    if (idx === current.length - 1) return current.slice(0, -1);
    return current.slice(0, idx + 1);
  }
  const first = current[0];
  const last = current[current.length - 1];
  if (last && clicked.startAt === last.endAt && current.length < max) return [...current, clicked];
  if (first && clicked.endAt === first.startAt && current.length < max) return [clicked, ...current];
  return [clicked];
}

export function SlotGrid({ court, selected, onToggle, showPrice }: { court: CourtAvailability; selected: Slot[]; onToggle: (s: Slot) => void; showPrice: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const label = (s: Slot) =>
    s.status === 'reserved' ? t('booking.legendReserved') : s.status === 'held' ? t('booking.legendHeld') : s.status !== 'available' ? t('booking.legendUnavailable') : t('booking.legendAvailable');

  return (
    <div>
      <h4 className="eyebrow mb-3 text-teal">
        {t('booking.court')} · {pick(court as unknown as Record<string, unknown>, 'name', lang)}
      </h4>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
        {court.slots.map((s, i) => {
          const isSel = selected.some((x) => x.startAt === s.startAt);
          const ok = s.status === 'available';
          const firstAfterMidnight = s.minuteOfDay >= 1440 && (i === 0 || court.slots[i - 1].minuteOfDay < 1440);
          return (
            <Fragment key={s.startAt}>
              {firstAfterMidnight && (
                <div className="col-span-full mt-2 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <Moon className="size-3.5" aria-hidden />
                  {t('booking.pastMidnight')}
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <motion.button
                type="button"
                layout
                whileTap={ok ? { scale: 0.95 } : undefined}
                disabled={!ok && !isSel}
                aria-pressed={isSel}
                aria-label={`${formatTime(s.startAt, lang)} – ${formatTime(s.endAt, lang)}, ${label(s)}`}
                onClick={() => onToggle(s)}
                className={cn(
                  'focus-ring relative flex h-16 flex-col items-start justify-center rounded-md px-3 text-start transition-colors duration-200',
                  isSel && 'bg-navy text-white shadow-md shadow-navy/20',
                  !isSel && ok && 'border border-line bg-surface text-text hover:border-navy',
                  s.status === 'held' && 'cursor-not-allowed border border-sky bg-sky/20 text-teal',
                  s.status === 'reserved' && 'cursor-not-allowed bg-mist text-muted/70 [background-image:repeating-linear-gradient(135deg,transparent_0_6px,rgba(0,52,90,.08)_6px_7px)]',
                  (s.status === 'unavailable' || s.status === 'past') && 'cursor-not-allowed border border-dashed border-line bg-transparent text-muted/40',
                )}
              >
                <span className="text-[15px] font-bold tabular-nums ltr-nums">{formatTime(s.startAt, lang)}</span>
                <span className={cn('text-[11px]', isSel ? 'text-white/70' : 'text-muted')}>
                  {s.status === 'available' || isSel ? (showPrice ? formatOMR(s.priceBaisa, lang) : label(s)) : label(s)}
                </span>
              </motion.button>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
