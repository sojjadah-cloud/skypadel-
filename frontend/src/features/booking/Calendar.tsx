import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { CLUB_TZ, cn, todayInClub } from '@/utils/format';
import type { CalendarDay } from '@/types/api';

/**
 * Month calendar. Day states (open / full / closed / past / beyond booking window) come from
 * the server so disabled days always match what the API will accept.
 */
export function BookingCalendar({ value, onChange, maxAdvanceDays }: { value: string | null; onChange: (date: string) => void; maxAdvanceDays: number }) {
  const lang = useLang();
  const { t } = useTranslation();
  const today = todayInClub();
  const [month, setMonth] = useState(() => DateTime.fromISO(value ?? today, { zone: CLUB_TZ }).startOf('month'));
  const [dir, setDir] = useState(1);
  const lastDay = DateTime.fromISO(today, { zone: CLUB_TZ }).plus({ days: maxAdvanceDays });
  const loc = lang === 'ar' ? 'ar-OM' : 'en-GB';

  // Week starts on Sunday (the Omani working week starts Sunday).
  const gridStart = month.minus({ days: month.weekday % 7 });
  const cells = useMemo(() => Array.from({ length: 42 }, (_, i) => gridStart.plus({ days: i })), [gridStart]);
  const from = month.toISODate()!;
  const to = month.endOf('month').toISODate()!;

  const { data, isLoading } = useQuery({
    queryKey: ['calendar', from],
    queryFn: () => api.get<{ days: CalendarDay[] }>('/api/bookings/calendar', { from, to }),
    staleTime: 30_000,
  });
  const states = new Map((data?.days ?? []).map((d) => [d.date, d]));
  const canPrev = month > DateTime.fromISO(today, { zone: CLUB_TZ }).startOf('month');
  const canNext = month.plus({ months: 1 }) <= lastDay;
  const weekdays = Array.from({ length: 7 }, (_, i) => DateTime.fromObject({ year: 2024, month: 9, day: 1 + i }).setLocale(loc).toFormat('ccc'));

  const go = (n: number) => {
    setDir(n);
    setMonth((m) => m.plus({ months: n }));
  };

  return (
    <div className="select-none">
      <div className="mb-5 flex items-center justify-between">
        <h3 className="font-display text-3xl font-bold italic uppercase text-navy" aria-live="polite">
          {month.setLocale(loc).toFormat('LLLL yyyy')}
        </h3>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => go(-1)} disabled={!canPrev} className="focus-ring grid size-10 place-items-center rounded-md border border-line hover:bg-mist disabled:opacity-30" aria-label={t('a11y.prevMonth')}>
            <ChevronLeft className="flip-rtl size-5" />
          </button>
          <button type="button" onClick={() => go(1)} disabled={!canNext} className="focus-ring grid size-10 place-items-center rounded-md border border-line hover:bg-mist disabled:opacity-30" aria-label={t('a11y.nextMonth')}>
            <ChevronRight className="flip-rtl size-5" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 pb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-muted">
        {weekdays.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="relative overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={from}
            custom={dir}
            initial={{ opacity: 0, x: (lang === 'ar' ? -1 : 1) * dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: (lang === 'ar' ? 1 : -1) * dir * 40 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-7 gap-1"
            role="grid"
          >
            {cells.map((d) => {
              const iso = d.toISODate()!;
              const inMonth = d.month === month.month;
              const st = states.get(iso);
              const state = st?.state ?? (iso < today ? 'past' : 'closed');
              const selectable = inMonth && state === 'open';
              const selected = value === iso;
              const isToday = iso === today;
              return (
                <button
                  key={iso}
                  type="button"
                  role="gridcell"
                  disabled={!selectable}
                  aria-selected={selected}
                  aria-label={`${d.setLocale(loc).toLocaleString(DateTime.DATE_HUGE)}${state === 'full' ? ` — ${t('booking.legendReserved')}` : ''}`}
                  onClick={() => onChange(iso)}
                  className={cn(
                    'focus-ring relative flex aspect-square flex-col items-center justify-center rounded-md text-[15px] font-semibold tabular-nums transition-all duration-200',
                    !inMonth && 'invisible',
                    selectable && !selected && 'bg-surface text-navy hover:bg-navy hover:text-white',
                    selected && 'scale-[1.04] bg-navy text-white shadow-lg shadow-navy/25',
                    !selectable && 'cursor-not-allowed text-muted/40',
                    state === 'full' && inMonth && 'text-muted/60 line-through',
                    isLoading && inMonth && 'animate-pulse',
                  )}
                >
                  {d.setLocale(loc).toFormat('d')}
                  {isToday && <span className={cn('absolute bottom-1.5 size-1 rounded-full', selected ? 'bg-sky' : 'bg-teal')} aria-hidden />}
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
