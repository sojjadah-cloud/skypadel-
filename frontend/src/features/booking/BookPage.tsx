import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Check, Clock3, CreditCard, Phone, ShieldCheck, Timer, Users } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { useMe, useSettings } from '@/hooks/data';
import { useCountdown, useDocumentMeta, useLang } from '@/hooks/ui';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Form';
import { Alert, EmptyState, ErrorState, Loader, Skeleton } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';
import { BookingCalendar } from './Calendar';
import { SlotGrid, SlotLegend, nextSelection } from './SlotGrid';
import { cn, formatDate, formatOMR, formatTime, telHref, tl } from '@/utils/format';
import { optionalEmail, phoneSchema, rememberToken } from '@/utils/validation';
import type { Booking, CourtAvailability, Slot } from '@/types/api';

type Hold = { booking: Booking; holdToken: string };
type Quote = { subtotalBaisa: number; discountBaisa: number; totalBaisa: number; promotion: { nameEn: string; nameAr: string; code: string | null } | null };

function Stepper({ step }: { step: number }) {
  const { t } = useTranslation();
  const steps = [t('booking.stepDate'), t('booking.stepDetails'), t('booking.stepSummary')];
  return (
    <ol className="flex items-center gap-2 sm:gap-4" aria-label={t('booking.progress')}>
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2 sm:gap-4" aria-current={i === step ? 'step' : undefined}>
          <span className={cn('flex items-center gap-2 text-[13px] font-semibold transition-colors', i <= step ? 'text-navy' : 'text-muted/60')}>
            <span className={cn('grid size-7 place-items-center rounded-full text-[12px] transition-colors', i < step ? 'bg-teal text-white' : i === step ? 'bg-navy text-white' : 'bg-mist text-muted')}>
              {i < step ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={i === step ? 'inline' : 'hidden sm:inline'}>{s}</span>
          </span>
          {i < steps.length - 1 && <span className={cn('h-px w-6 sm:w-12', i < step ? 'bg-teal' : 'bg-line')} />}
        </li>
      ))}
    </ol>
  );
}

function HoldTimer({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const { t } = useTranslation();
  const c = useCountdown(expiresAt);
  useEffect(() => {
    if (c && c.ms === 0) onExpire();
  }, [c, onExpire]);
  if (!c) return null;
  const urgent = c.ms < 60_000;
  return (
    <div className={cn('flex items-center gap-3 rounded-md px-4 py-3 text-sm', urgent ? 'bg-danger/10 text-danger' : 'bg-sky-soft/50 text-ink')} role="timer" aria-live="off">
      <Timer className="size-4 shrink-0" aria-hidden />
      <span className="font-semibold">{t('booking.holdNotice')}</span>
      <span className="ms-auto tabular-nums">{t('booking.holdExpiresIn', { time: c.label })}</span>
      {/* Announce once per minute during the last two minutes instead of every second. */}
      <span className="sr-only" aria-live="polite">
        {c.ms <= 120_000 ? t('booking.holdExpiresIn', { time: `${Math.ceil(c.ms / 60_000)}:00` }) : ''}
      </span>
    </div>
  );
}

function SelectionSummary({ slots, date }: { slots: Slot[]; date: string }) {
  const lang = useLang();
  const { t } = useTranslation();
  if (!slots.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] text-muted">{formatDate(date, lang, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
      <span className="font-display text-2xl font-bold italic tabular-nums text-navy">
        <span className="ltr-nums">
          {formatTime(slots[0].startAt, lang)} – {formatTime(slots[slots.length - 1].endAt, lang)}
        </span>
      </span>
      <span className="text-[13px] text-muted">{t('booking.selection', { count: slots.length })}</span>
    </div>
  );
}

export default function BookPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: settings, isLoading: sLoading } = useSettings();
  const { data: me } = useMe();
  useDocumentMeta({ title: t('meta.bookTitle'), description: t('meta.bookDesc') });

  const [date, setDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<Slot[]>([]);
  const [slotError, setSlotError] = useState<string | null>(null);
  useEffect(() => {
    if (selected.length) setSlotError(null);
  }, [selected.length]);
  const [hold, setHold] = useState<Hold | null>(null);
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState<DetailsValues | null>(null);
  const [promo, setPromo] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);

  const cfg = settings?.booking;
  const showPrice = !!settings?.courts.some((c) => c.hourlyRateBaisa > 0);

  const avail = useQuery({
    queryKey: ['availability', date],
    enabled: !!date,
    queryFn: () => api.get<{ courts: CourtAvailability[] }>('/api/bookings/availability', { date: date! }),
    refetchInterval: step === 0 ? 30_000 : false,
  });

  // Drop any selected hour that became unavailable on refresh.
  useEffect(() => {
    if (!avail.data || hold) return;
    const ok = new Set(avail.data.courts.flatMap((c) => c.slots).filter((s) => s.status === 'available').map((s) => s.startAt));
    setSelected((sel) => (sel.every((s) => ok.has(s.startAt)) ? sel : []));
  }, [avail.data, hold]);

  const releaseHold = async (h: Hold | null) => {
    if (!h) return;
    await api.del(`/api/bookings/holds/${h.booking.id}`, { holdToken: h.holdToken }).catch(() => undefined);
  };

  // Release an unconfirmed hold when the customer leaves the flow (route change, tab close or
  // reload), so the court is freed for others straight away instead of after the hold timer.
  const pendingHold = useRef<Hold | null>(null);
  useEffect(() => {
    pendingHold.current = hold;
  }, [hold]);
  useEffect(() => {
    const release = () => {
      const h = pendingHold.current;
      if (!h) return;
      pendingHold.current = null;
      api.keepalive('DELETE', `/api/bookings/holds/${h.booking.id}`, { holdToken: h.holdToken });
    };
    window.addEventListener('pagehide', release);
    return () => {
      window.removeEventListener('pagehide', release);
      release();
    };
  }, []);

  const holdMut = useMutation({
    mutationFn: () => api.post<Hold>('/api/bookings/holds', { courtId: selected[0].courtId, date, startTimes: selected.map((s) => s.startAt) }),
    onSuccess: (h) => {
      setHold(h);
      setQuote({ subtotalBaisa: h.booking.subtotalBaisa, discountBaisa: 0, totalBaisa: h.booking.totalBaisa, promotion: null });
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      // Show any automatic offer straight away.
      api.post<Quote>(`/api/bookings/holds/${h.booking.id}/quote`, { holdToken: h.holdToken }).then(setQuote).catch(() => undefined);
    },
    onError: (e) => {
      // Shown inline above the grid (not only as a toast) until the visitor picks new times.
      setSlotError(e instanceof ApiError ? t(`booking.errors.${e.code}`, { defaultValue: e.message }) : t('common.errorBody'));
      setSelected([]);
      void qc.invalidateQueries({ queryKey: ['availability', date] });
    },
  });

  const quoteMut = useMutation({
    mutationFn: (code: string) => api.post<Quote>(`/api/bookings/holds/${hold!.booking.id}/quote`, { holdToken: hold!.holdToken, promoCode: code || null }),
    onSuccess: setQuote,
    onError: (e) => toast(e instanceof ApiError ? t(`booking.errors.${e.code}`, { defaultValue: e.message }) : t('common.errorBody'), 'error'),
  });

  const confirmMut = useMutation({
    mutationFn: () =>
      api.post<{ booking: Booking; accessToken: string; paymentUrl: string | null }>('/api/bookings', {
        holdId: hold!.booking.id,
        holdToken: hold!.holdToken,
        ...details,
        email: details?.email || null,
        promoCode: quote?.promotion?.code ?? null,
      }),
    onSuccess: (r) => {
      pendingHold.current = null; // confirmed: never release it
      rememberToken('booking', r.booking.reference, r.accessToken);
      void qc.invalidateQueries({ queryKey: ['availability'] });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      if (r.paymentUrl) window.location.assign(r.paymentUrl);
      else nav(`/booking/${r.booking.reference}?t=${encodeURIComponent(r.accessToken)}&new=1`);
    },
    onError: (e) => {
      toast(e instanceof ApiError ? t(`booking.errors.${e.code}`, { defaultValue: e.message }) : t('common.errorBody'), 'error');
      if (e instanceof ApiError && ['HOLD_EXPIRED', 'NOT_FOUND', 'SLOT_TAKEN'].includes(e.code)) onExpired();
    },
  });

  const onExpired = () => {
    toast(t('booking.holdExpired'), 'error');
    setHold(null);
    setSelected([]);
    setStep(0);
    void qc.invalidateQueries({ queryKey: ['availability', date] });
  };

  const backToTime = async () => {
    await releaseHold(hold);
    setHold(null);
    setStep(0);
    void qc.invalidateQueries({ queryKey: ['availability', date] });
  };

  if (sLoading) return <Loader className="min-h-[70vh]" />;
  if (!settings || !cfg) return <ErrorState />;

  return (
    <div className="pb-24">
      <section className="relative overflow-hidden border-b border-line bg-surface">
        <div className="container-x flex flex-col gap-6 py-12 sm:py-16 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="eyebrow mb-4 text-teal">{tl(settings.contact.address, lang)}</p>
            <h1 className="display-lg text-5xl text-navy sm:text-7xl">{t('booking.title')}</h1>
            <p className="mt-4 max-w-xl text-muted">{t('booking.subtitle')}</p>
          </div>
          <Stepper step={step} />
        </div>
      </section>

      {!cfg.enabled ? (
        <div className="container-x py-16">
          <EmptyState
            title={t('booking.disabled')}
            body={t('booking.disabledBody')}
            action={
              <a href={telHref(settings.contact.phone)} className="inline-flex items-center gap-2 font-semibold text-teal">
                <Phone className="size-4" /> <span className="ltr-nums">{settings.contact.phone}</span>
              </a>
            }
          />
        </div>
      ) : (
        <div className="container-x pt-10">
          <AnimatePresence mode="wait">
            {step === 0 && (
              <motion.div key="s0" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.4 }} className="grid gap-10 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <div className="rounded-lg border border-line bg-paper p-5 sm:p-6">
                    <p className="eyebrow mb-4 flex items-center gap-2 text-teal">
                      <CalendarDays className="size-3.5" /> {t('booking.selectDate')}
                    </p>
                    <BookingCalendar
                      value={date}
                      maxAdvanceDays={cfg.maxAdvanceDays}
                      onChange={(d) => {
                        setDate(d);
                        setSelected([]);
                      }}
                    />
                  </div>
                </div>
                <div className="lg:col-span-7">
                  <p className="eyebrow mb-2 flex items-center gap-2 text-teal">
                    <Clock3 className="size-3.5" /> {t('booking.selectTime')}
                  </p>
                  <p className="mb-5 text-sm text-muted">{t('booking.selectTimeHint', { count: cfg.maxSlotsPerBooking })}</p>
                  {!date ? (
                    <div className="grid min-h-64 place-items-center rounded-lg border border-dashed border-line text-center text-muted">
                      <div className="flex flex-col items-center gap-3 p-8">
                        <CalendarDays className="size-8 text-mist" />
                        <span>{t('booking.selectDate')}</span>
                      </div>
                    </div>
                  ) : avail.isLoading ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                      {Array.from({ length: 10 }, (_, i) => (
                        <Skeleton key={i} className="h-16" />
                      ))}
                    </div>
                  ) : avail.isError ? (
                    <ErrorState error={avail.error} onRetry={() => avail.refetch()} />
                  ) : !avail.data?.courts.some((c) => c.slots.length) ? (
                    <EmptyState title={t('booking.noSlots')} body={t('booking.noSlotsBody')} />
                  ) : (
                    <div className="flex flex-col gap-8">
                      {slotError && <Alert tone="danger">{slotError}</Alert>}
                      <SlotLegend />
                      {avail.data.courts.map((c) => (
                        <SlotGrid key={c.id} court={c} selected={selected} showPrice={showPrice} onToggle={(s) => setSelected((cur) => nextSelection(cur, s, cfg.maxSlotsPerBooking))} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Sticky action bar */}
                <AnimatePresence>
                  {selected.length > 0 && date && (
                    <motion.div
                      initial={{ y: 120 }}
                      animate={{ y: 0 }}
                      exit={{ y: 120 }}
                      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
                      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
                    >
                      <div className="container-x flex items-center justify-between gap-4 py-4">
                        <div className="flex min-w-0 flex-col">
                          <SelectionSummary slots={selected} date={date} />
                          {showPrice && <span className="text-sm font-bold tabular-nums sm:hidden">{formatOMR(selected.reduce((a, s) => a + s.priceBaisa, 0), lang)}</span>}
                        </div>
                        <div className="flex shrink-0 items-center gap-4">
                          {showPrice && (
                            <span className="hidden text-lg font-bold tabular-nums sm:block">{formatOMR(selected.reduce((a, s) => a + s.priceBaisa, 0), lang)}</span>
                          )}
                          <Button size="lg" arrow loading={holdMut.isPending} onClick={() => holdMut.mutate()} className="max-sm:h-12 max-sm:px-5">
                            {t('booking.reserveCta')}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}

            {step === 1 && hold && (
              <motion.div key="s1" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.4 }} className="grid gap-10 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <HoldTimer expiresAt={hold.booking.holdExpiresAt!} onExpire={onExpired} />
                  <DetailsForm
                    defaultValues={details ?? { name: me?.name ?? '', phone: me?.phone ?? '', email: me?.email ?? '', players: Math.min(4, cfg.maxPlayers), notes: '' }}
                    minPlayers={cfg.minPlayers}
                    maxPlayers={cfg.maxPlayers}
                    requireEmail={cfg.requireEmail}
                    onBack={backToTime}
                    onSubmit={(v) => {
                      setDetails(v);
                      setStep(2);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                </div>
                <aside className="lg:col-span-5">
                  <SummaryCard hold={hold} quote={quote} showPrice={showPrice} />
                </aside>
              </motion.div>
            )}

            {step === 2 && hold && details && (
              <motion.div key="s2" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.4 }} className="grid gap-10 lg:grid-cols-12">
                <div className="flex flex-col gap-6 lg:col-span-7">
                  <HoldTimer expiresAt={hold.booking.holdExpiresAt!} onExpire={onExpired} />
                  <div className="rounded-lg border border-line bg-surface p-6">
                    <h2 className="mb-4 text-lg font-bold">{t('booking.detailsTitle')}</h2>
                    <dl className="grid gap-3 text-sm sm:grid-cols-2">
                      <div><dt className="text-muted">{t('booking.name')}</dt><dd className="font-semibold">{details.name}</dd></div>
                      <div><dt className="text-muted">{t('booking.phone')}</dt><dd className="font-semibold"><span className="ltr-nums">{details.phone}</span></dd></div>
                      {details.email && <div><dt className="text-muted">{t('booking.email')}</dt><dd className="font-semibold">{details.email}</dd></div>}
                      <div><dt className="text-muted">{t('booking.players')}</dt><dd className="font-semibold">{details.players}</dd></div>
                      {details.notes && <div className="sm:col-span-2"><dt className="text-muted">{t('booking.notes')}</dt><dd>{details.notes}</dd></div>}
                    </dl>
                    <button type="button" onClick={() => setStep(1)} className="mt-4 text-sm font-semibold text-teal hover:underline">
                      {t('common.edit')}
                    </button>
                  </div>

                  <div className="rounded-lg border border-line bg-surface p-6">
                    <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                      <CreditCard className="size-5 text-teal" /> {t('booking.payment')}
                    </h2>
                    <p className="font-semibold">
                      {cfg.paymentMode === 'PAY_AT_VENUE' ? t('booking.payAtVenue') : cfg.paymentMode === 'ONLINE' ? t('booking.payOnline') : t('booking.pendingConfirmation')}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {cfg.paymentMode === 'PAY_AT_VENUE' ? t('booking.payAtVenueBody') : cfg.paymentMode === 'ONLINE' ? t('booking.payOnlineBody') : t('booking.pendingConfirmationBody')}
                    </p>
                  </div>

                  <div className="rounded-lg border border-line bg-surface p-6">
                    <h2 className="mb-2 flex items-center gap-2 text-lg font-bold">
                      <ShieldCheck className="size-5 text-teal" /> {t('booking.policy')}
                    </h2>
                    <p className="text-sm leading-relaxed text-muted">{tl(cfg.policy, lang)}</p>
                  </div>

                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                    <Button variant="ghost" onClick={() => setStep(1)}>
                      {t('common.back')}
                    </Button>
                    <Button size="lg" arrow loading={confirmMut.isPending} onClick={() => confirmMut.mutate()}>
                      {cfg.paymentMode === 'ONLINE' ? t('booking.payCta') : t('booking.confirmCta')}
                    </Button>
                  </div>
                  <p className="text-[12px] text-muted">
                    {t('booking.agree')}{' '}
                    <a href="/terms" target="_blank" className="underline">
                      {t('booking.terms')}
                    </a>
                    .
                  </p>
                </div>
                <aside className="flex flex-col gap-4 max-lg:order-first lg:col-span-5">
                  <SummaryCard hold={hold} quote={quote} showPrice={showPrice} />
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      quoteMut.mutate(promo.trim());
                    }}
                  >
                    <Input placeholder={t('booking.promo')} aria-label={t('booking.promo')} value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} className="uppercase" />
                    <Button type="submit" variant="outline" className="h-12 text-navy" loading={quoteMut.isPending} disabled={!promo.trim()}>
                      {t('booking.apply')}
                    </Button>
                  </form>
                </aside>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ hold, quote, showPrice }: { hold: Hold; quote: Quote | null; showPrice: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const b = hold.booking;
  const rows: [string, React.ReactNode][] = [
    [t('booking.date'), formatDate(b.date, lang)],
    [t('booking.court'), lang === 'ar' ? b.court.nameAr : b.court.nameEn],
    [t('booking.start'), <span className="ltr-nums">{formatTime(b.startAt, lang)}</span>],
    [t('booking.end'), <span className="ltr-nums">{formatTime(b.endAt, lang)}</span>],
    [t('booking.duration'), t('booking.hours', { count: b.durationMinutes / 60 })],
  ];
  const total = quote?.totalBaisa ?? b.totalBaisa;
  return (
    <div className="grain relative overflow-hidden rounded-lg bg-ink p-6 text-white sm:p-8 lg:sticky lg:top-24">
      <p className="eyebrow mb-6 text-sky">{t('booking.summaryTitle')}</p>
      <dl className="flex flex-col gap-3 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-white/55">{k}</dt>
            <dd className="text-end font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="my-6 h-px bg-white/10" />
      {showPrice || total > 0 ? (
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-white/55">{t('booking.price')}</dt>
            <dd className="tabular-nums">{formatOMR(quote?.subtotalBaisa ?? b.subtotalBaisa, lang)}</dd>
          </div>
          {!!quote?.discountBaisa && (
            <div className="flex justify-between text-sky">
              <dt>
                {t('booking.discount')} {quote.promotion && `· ${lang === 'ar' ? quote.promotion.nameAr : quote.promotion.nameEn}`}
              </dt>
              <dd className="tabular-nums">−{formatOMR(quote.discountBaisa, lang)}</dd>
            </div>
          )}
          <div className="mt-3 flex items-baseline justify-between">
            <dt className="font-semibold">{t('booking.total')}</dt>
            <dd className="font-display text-4xl font-bold italic tabular-nums">{formatOMR(total, lang)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-white/70">{t('common.priceTbc')}</p>
      )}
    </div>
  );
}

type DetailsValues = { name: string; phone: string; email?: string; players: number; notes?: string };

function DetailsForm({
  defaultValues,
  onSubmit,
  onBack,
  minPlayers,
  maxPlayers,
  requireEmail,
}: {
  defaultValues: DetailsValues;
  onSubmit: (v: DetailsValues) => void;
  onBack: () => void;
  minPlayers: number;
  maxPlayers: number;
  requireEmail: boolean;
}) {
  const { t } = useTranslation();
  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(2, t('validation.min')).max(80),
        phone: phoneSchema(t),
        email: requireEmail ? z.string().trim().email(t('validation.email')) : optionalEmail(t),
        players: z.number().int().min(minPlayers).max(maxPlayers),
        notes: z.string().max(500).optional(),
      }),
    [t, requireEmail, minPlayers, maxPlayers],
  );
  const { register, handleSubmit, formState, watch, setValue } = useForm<DetailsValues>({ resolver: zodResolver(schema) as never, defaultValues });
  const players = watch('players');
  const options = Array.from({ length: maxPlayers - minPlayers + 1 }, (_, i) => minPlayers + i);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-6 flex flex-col gap-5 rounded-lg border border-line bg-surface p-6 sm:p-8" noValidate>
      <h2 className="font-display text-3xl font-bold italic uppercase text-navy">{t('booking.detailsTitle')}</h2>
      <Input label={t('booking.name')} autoComplete="name" {...register('name')} error={formState.errors.name?.message} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Input label={t('booking.phone')} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" hint={t('booking.phoneHint')} {...register('phone')} error={formState.errors.phone?.message} />
        <Input label={t('booking.email')} optional={requireEmail ? undefined : t('common.optional')} type="email" autoComplete="email" dir="ltr" {...register('email')} error={formState.errors.email?.message} />
      </div>
      <div>
        <span className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
          <Users className="size-4 text-teal" /> {t('booking.players')}
        </span>
        <div className="flex gap-2" role="radiogroup" aria-label={t('booking.players')}>
          {options.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={players === n}
              onClick={() => setValue('players', n)}
              className={cn('focus-ring h-12 min-w-12 flex-1 rounded-md border text-base font-bold transition-colors sm:flex-none', players === n ? 'border-navy bg-navy text-white' : 'border-line hover:border-navy')}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <Textarea label={t('booking.notes')} optional={t('common.optional')} placeholder={t('booking.notesPlaceholder')} {...register('notes')} />
      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-between">
        <Button variant="ghost" onClick={onBack}>
          {t('common.back')}
        </Button>
        <Button type="submit" size="lg" arrow>
          {t('common.continue')}
        </Button>
      </div>
      {formState.errors.players && <Alert tone="danger">{t('validation.required')}</Alert>}
    </form>
  );
}
