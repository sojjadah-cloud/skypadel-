import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { LogOut } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { useAuthActions, useMe } from '@/hooks/data';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Badge, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Input } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { cn, formatDate, formatDateTime, formatOMR, formatTime } from '@/utils/format';
import type { Booking, Order } from '@/types/api';

type Tab = 'bookings' | 'orders' | 'profile';

export default function AccountPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const toast = useToast();
  const { data: me, isLoading } = useMe();
  const { logout } = useAuthActions();
  const [tab, setTab] = useState<Tab>('bookings');
  useDocumentMeta({ title: `${t('account.title')} | SKY PADEL` });

  const bookings = useQuery({ queryKey: ['my-bookings'], enabled: !!me, queryFn: () => api.get<{ bookings: Booking[] }>('/api/bookings/my-bookings') });
  const orders = useQuery({ queryKey: ['my-orders'], enabled: !!me && tab === 'orders', queryFn: () => api.get<{ orders: Order[] }>('/api/orders/my-orders') });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const changePw = useMutation({
    mutationFn: () => api.post('/api/auth/change-password', pw),
    onSuccess: () => {
      toast(t('common.saved'));
      setPw({ currentPassword: '', newPassword: '' });
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error'),
  });

  if (isLoading) return <Loader className="min-h-[70vh]" />;
  if (!me) return <Navigate to="/login?next=/account" replace />;

  const now = new Date().toISOString();
  const upcoming = bookings.data?.bookings.filter((b) => b.endAt > now && b.status !== 'CANCELLED') ?? [];
  const past = bookings.data?.bookings.filter((b) => !(b.endAt > now && b.status !== 'CANCELLED')) ?? [];

  const BookingRow = ({ b }: { b: Booking }) => (
    <Link to={`/booking/${b.reference}`} className="group grid grid-cols-[1fr_auto] items-center gap-4 border-b border-line py-5 sm:grid-cols-[160px_1fr_auto_auto]">
      <span className="font-display text-2xl font-bold italic text-navy">
        <span className="ltr-nums">{formatTime(b.startAt, lang)}</span>
      </span>
      <span className="col-span-2 row-start-2 text-sm text-muted sm:col-span-1 sm:row-start-auto">
        {formatDate(b.date, lang)} · {lang === 'ar' ? b.court.nameAr : b.court.nameEn} · <span className="ltr-nums">{b.reference}</span>
      </span>
      <Badge tone={b.status}>{t(`booking.statuses.${b.status}`)}</Badge>
      <span className="hidden text-sm font-semibold text-teal group-hover:underline sm:block">{t('account.view')}</span>
    </Link>
  );

  return (
    <div className="container-x pb-24 pt-12">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="eyebrow mb-3 text-teal">{t('account.title')}</p>
          <h1 className="display-lg text-5xl text-navy sm:text-6xl">{me.name}</h1>
        </div>
        <div className="flex gap-3">
          {me.role !== 'CUSTOMER' && <ButtonLink to="/admin" variant="outline" className="text-navy">{t('nav.admin')}</ButtonLink>}
          <Button variant="ghost" icon={<LogOut className="size-4" />} onClick={() => logout.mutate()}>
            {t('nav.signOut')}
          </Button>
        </div>
      </div>

      <div role="tablist" className="mb-8 flex gap-6 border-b border-line">
        {(['bookings', 'orders', 'profile'] as Tab[]).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('relative pb-3 text-sm font-semibold', tab === k ? 'text-navy' : 'text-muted hover:text-navy')}>
            {t(`account.${k}`)}
            {tab === k && <motion.span layoutId="acct-tab" className="absolute inset-x-0 -bottom-px h-0.5 bg-navy" />}
          </button>
        ))}
      </div>

      {tab === 'bookings' &&
        (bookings.isLoading ? (
          <Loader />
        ) : bookings.isError ? (
          <ErrorState error={bookings.error} onRetry={() => bookings.refetch()} />
        ) : !bookings.data?.bookings.length ? (
          <EmptyState title={t('account.noBookings')} action={<ButtonLink to="/book" arrow>{t('nav.book')}</ButtonLink>} />
        ) : (
          <div className="flex flex-col gap-12">
            {upcoming.length > 0 && (
              <section>
                <h2 className="eyebrow mb-2 text-teal">{t('account.upcoming')}</h2>
                {upcoming.map((b) => <BookingRow key={b.id} b={b} />)}
              </section>
            )}
            {past.length > 0 && (
              <section className="opacity-80">
                <h2 className="eyebrow mb-2 text-muted">{t('account.past')}</h2>
                {past.map((b) => <BookingRow key={b.id} b={b} />)}
              </section>
            )}
          </div>
        ))}

      {tab === 'orders' &&
        (orders.isLoading ? (
          <Loader />
        ) : orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
        ) : !orders.data?.orders.length ? (
          <EmptyState title={t('account.noOrders')} action={<ButtonLink to="/store" arrow>{t('nav.store')}</ButtonLink>} />
        ) : (
          <ul>
            {orders.data.orders.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.orderNumber}`} className="flex flex-wrap items-center justify-between gap-4 border-b border-line py-5">
                  <span className="ltr-nums font-semibold">{o.orderNumber}</span>
                  <span className="text-sm text-muted">{formatDateTime(o.createdAt, lang)}</span>
                  <Badge tone={o.status}>{t(`checkout.statuses.${o.status}`)}</Badge>
                  <span className="font-semibold tabular-nums">{formatOMR(o.totalBaisa, lang)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === 'profile' && (
        <div className="grid max-w-3xl gap-10 sm:grid-cols-2">
          <dl className="flex flex-col gap-4 text-sm">
            <div><dt className="text-muted">{t('auth.email')}</dt><dd className="font-semibold">{me.email}</dd></div>
            <div><dt className="text-muted">{t('auth.phone')}</dt><dd className="ltr-nums font-semibold">{me.phone ?? '—'}</dd></div>
          </dl>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              changePw.mutate();
            }}
          >
            <h2 className="font-bold">{t('account.changePassword')}</h2>
            <Input label={t('account.currentPassword')} type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            <Input label={t('auth.newPassword')} type="password" autoComplete="new-password" hint={t('auth.passwordHint')} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            <Button type="submit" loading={changePw.isPending} disabled={!pw.currentPassword || pw.newPassword.length < 10} className="w-fit">
              {t('common.save')}
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
