import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { CalendarPlus, CheckCircle2, Clock, Copy, Phone, XCircle } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { useSettings } from '@/hooks/data';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Alert, Badge, ErrorState, Loader } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Overlay';
import { Textarea } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { CourtArt } from '@/components/ui/Brand';
import { formatDate, formatOMR, formatTime, telHref, tl } from '@/utils/format';
import { recallToken, rememberToken } from '@/utils/validation';
import type { Booking, L10n } from '@/types/api';

function icsFor(b: Booking) {
  const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const body = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SKY PADEL//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${b.reference}@skypadel`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(b.startAt)}`,
    `DTEND:${stamp(b.endAt)}`,
    `SUMMARY:Padel — SKY PADEL (${b.court.nameEn})`,
    `DESCRIPTION:Booking ${b.reference}`,
    'LOCATION:SKY PADEL\\, Sohar\\, Oman',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `sky-padel-${b.reference}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BookingDetailPage() {
  const { reference = '' } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const lang = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const token = params.get('t') ?? recallToken('booking', reference) ?? '';
  if (params.get('t')) rememberToken('booking', reference, params.get('t'));
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  useDocumentMeta({ title: `${reference} — SKY PADEL` });

  const q = useQuery({
    queryKey: ['booking', reference],
    queryFn: () => api.get<{ booking: Booking; policy: L10n; cutoffHours: number }>(`/api/bookings/${reference}`, { t: token }),
  });
  const cancel = useMutation({
    mutationFn: () => api.patch<{ booking: Booking }>(`/api/bookings/${reference}/cancel`, { token, reason: reason || undefined }),
    onSuccess: () => {
      toast(t('booking.cancelled'));
      setCancelOpen(false);
      void qc.invalidateQueries({ queryKey: ['booking', reference] });
      void qc.invalidateQueries({ queryKey: ['availability'] });
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error'),
  });

  if (q.isLoading) return <Loader className="min-h-[70vh]" />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} homeLink className="min-h-[60vh]" />;
  const b = q.data.booking;
  const confirmed = b.status === 'CONFIRMED' || b.status === 'COMPLETED';
  const cancelled = b.status === 'CANCELLED' || b.status === 'EXPIRED';
  const isNew = params.get('new') === '1';
  const paid = params.get('paid');

  return (
    <div className="pb-24">
      <section className="grain relative overflow-hidden bg-ink text-white">
        <CourtArt className="absolute -end-[25%] -bottom-[40%] w-[90%] text-sky/20 lg:w-[60%]" />
        <div className="container-x relative py-16 sm:py-24">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 14, stiffness: 180 }} className="mb-8">
            {cancelled ? <XCircle className="size-14 text-white/40" /> : confirmed ? <CheckCircle2 className="size-14 text-sky" /> : <Clock className="size-14 text-sky" />}
          </motion.div>
          <h1 className="display-xl text-[clamp(3rem,9vw,7rem)]">
            {cancelled ? t(`booking.statuses.${b.status}`) : confirmed ? t('booking.confirmedTitle') : t('booking.pendingTitle')}
          </h1>
          <div className="mt-8 flex flex-wrap items-center gap-x-10 gap-y-4">
            <div>
              <p className="eyebrow text-white/50">{t('booking.reference')}</p>
              <p className="ltr-nums font-display text-4xl font-bold italic tracking-wide text-sky">{b.reference}</p>
            </div>
            <div>
              <p className="eyebrow mb-1.5 text-white/50">{t('booking.status')}</p>
              <Badge tone={b.status} onDark>{t(`booking.statuses.${b.status}`)}</Badge>
            </div>
          </div>
        </div>
      </section>

      <div className="container-x grid gap-10 pt-12 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          {paid === '1' && <Alert tone="success">{t('booking.paidReturn')}</Alert>}
          {paid === '0' && <Alert tone="warning">{t('booking.unpaidReturn')}</Alert>}
          {isNew && b.status === 'PENDING' && <Alert>{t('booking.pendingConfirmationBody')}</Alert>}
          {isNew && b.status === 'CONFIRMED' && b.paymentMethod === 'PAY_AT_VENUE' && <Alert tone="success">{t('booking.payAtVenueBody')}</Alert>}

          <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
            {[
              [t('booking.date'), formatDate(b.date, lang)],
              [t('booking.court'), lang === 'ar' ? b.court.nameAr : b.court.nameEn],
              [t('booking.start'), <span className="ltr-nums">{formatTime(b.startAt, lang)}</span>],
              [t('booking.end'), <span className="ltr-nums">{formatTime(b.endAt, lang)}</span>],
              [t('booking.duration'), t('booking.hours', { count: b.durationMinutes / 60 })],
              [t('booking.players'), b.players],
              [t('booking.name'), b.customer?.name],
              [t('booking.payment'), t(`booking.paymentStatuses.${b.paymentStatus}`)],
            ].map(([k, v], i) => (
              <div key={i} className="bg-surface p-5">
                <dt className="text-[13px] text-muted">{k}</dt>
                <dd className="mt-1 text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {b.totalBaisa > 0 && (
            <div className="flex items-baseline justify-between rounded-lg border border-line bg-surface p-5">
              <span className="text-muted">
                {t('booking.total')}
                {b.discountBaisa > 0 && <span className="ms-2 text-[13px] text-teal">(−{formatOMR(b.discountBaisa, lang)})</span>}
              </span>
              <span className="font-display text-3xl font-bold italic tabular-nums text-navy">{formatOMR(b.totalBaisa, lang)}</span>
            </div>
          )}
          {b.cancelReason && cancelled && <p className="text-sm text-muted">{b.cancelReason}</p>}
        </div>

        <aside className="flex flex-col gap-4 lg:col-span-5">
          <p className="text-sm text-muted">{t('booking.saveLink')}</p>
          <div className="flex flex-wrap gap-2">
            {!cancelled && (
              <Button variant="outline" className="text-navy" icon={<CalendarPlus className="size-4" />} onClick={() => icsFor(b)}>
                {t('booking.addToCalendar')}
              </Button>
            )}
            <Button
              variant="outline"
              className="text-navy"
              icon={<Copy className="size-4" />}
              onClick={() => {
                const u = new URL(location.href);
                u.searchParams.delete('new');
                u.searchParams.delete('paid');
                void navigator.clipboard?.writeText(u.href).then(() => toast(t('common.copied')));
              }}
            >
              {t('common.copy')}
            </Button>
          </div>
          {(b.status === 'PENDING' || b.status === 'CONFIRMED') && (
            <div className="mt-4 rounded-lg border border-line bg-surface p-5">
              <h2 className="mb-2 font-bold">{t('booking.policy')}</h2>
              <p className="mb-4 text-sm text-muted">{tl(q.data.policy, lang)}</p>
              {b.cancellable ? (
                <Button variant="danger" onClick={() => setCancelOpen(true)}>
                  {t('booking.cancelBooking')}
                </Button>
              ) : (
                <Alert tone="warning">
                  {t('booking.cancelClosed')}
                  {settings && (
                    <a href={telHref(settings.contact.phone)} className="mt-2 flex items-center gap-2 font-semibold">
                      <Phone className="size-4" /> <span className="ltr-nums">{settings.contact.phone}</span>
                    </a>
                  )}
                </Alert>
              )}
            </div>
          )}
          <ButtonLink to="/book" arrow className="mt-2 w-fit">
            {t('booking.bookAnother')}
          </ButtonLink>
        </aside>
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title={t('booking.cancelBooking')}>
        <p className="mb-4 text-sm text-muted">{t('booking.cancelConfirm')}</p>
        <Textarea label={t('booking.cancelReason')} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>
            {t('common.back')}
          </Button>
          <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
            {t('booking.cancelBooking')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
