import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Circle } from 'lucide-react';
import { api } from '@/services/api';
import { useMe, useSettings } from '@/hooks/data';
import { useLang } from '@/hooks/ui';
import { Badge, ErrorState, Loader } from '@/components/ui/Feedback';
import { Card, PageHeader } from './shared';
import { formatDate, formatDateTime, formatNumber, formatOMR } from '@/utils/format';
import type { BookingStatus, FulfillmentStatus, PaymentStatus, Product } from '@/types/api';

interface Dash {
  bookings: { total: number; today: number; upcoming: number; pending: number; paidRevenueBaisa: number };
  orders: { total: number; pending: number; paidRevenueBaisa: number; unitsSoldPaid: number };
  customers: { total: number };
  popularProducts: { productId: string | null; nameEn: string; nameAr: string; units: number; revenueBaisa: number }[];
  occupancy: { last7: { bookedHours: number; totalHours: number; rate: number }; next7: { bookedHours: number; totalHours: number; rate: number } };
  bookingsPerDay: { date: string; count: number }[];
  refundDue?: { bookings: number; orders: number };
  lowStock: { variantId: string; sku: string; size: string | null; product: { nameEn: string; nameAr: string; slug: string }; quantity: number }[];
  recentBookings: { id: string; reference: string; status: BookingStatus; court: { nameEn: string; nameAr: string }; customer: { name: string; phone: string } | null; startAt: string; totalBaisa: number; paymentStatus: PaymentStatus }[];
  recentOrders: { id: string; orderNumber: string; contactName: string; totalBaisa: number; status: FulfillmentStatus; paymentStatus: PaymentStatus; createdAt: string }[];
}

function Stat({ label, value, sub, to, delay = 0 }: { label: string; value: string; sub?: string; to?: string; delay?: number }) {
  const body = (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }} className="admin-card h-full p-5 transition-colors hover:border-navy/30">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-2 text-[28px] font-bold leading-none tracking-tight text-ink tabular-nums">{value}</div>
      {sub && <div className="mt-2 text-[12px] text-muted">{sub}</div>}
    </motion.div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function Occupancy({ label, data }: { label: string; data: { bookedHours: number; totalHours: number; rate: number } }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <div>
      <div className="mb-2 flex justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-bold tabular-nums">{formatNumber(data.rate, lang, { style: 'percent', maximumFractionDigits: 0 })}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-mist">
        <motion.div className="h-full rounded-full bg-teal" initial={{ width: 0 }} animate={{ width: `${Math.round(data.rate * 100)}%` }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
      </div>
      <div className="mt-1.5 text-[12px] text-muted">{t('admin.dash.hoursBooked', { booked: data.bookedHours, total: data.totalHours })}</div>
    </div>
  );
}

function SetupChecklist() {
  const { t } = useTranslation();
  const { data: settings } = useSettings();
  const { data: me } = useMe();
  const samples = useQuery({ queryKey: ['products', 'sample-check'], queryFn: () => api.get<{ products: Product[] }>('/api/products', { pageSize: 50 }) });
  if (!settings || me?.role !== 'ADMIN') return null;
  const items = [
    { done: settings.courts.every((c) => c.hourlyRateBaisa > 0), label: t('admin.dash.setupPrice'), to: '/admin/courts' },
    { done: !samples.data?.products.some((p) => p.isSample), label: t('admin.dash.setupSamples'), to: '/admin/products' },
    { done: false, label: t('admin.dash.setupPolicy'), to: '/admin/settings', optional: true },
    { done: settings.payments.onlineConfigured, label: t('admin.dash.setupPayment'), to: '/admin/settings', info: true },
    { done: me.email !== 'admin@skypadel.local', label: t('admin.dash.setupPassword'), to: '/account' },
  ];
  if (items.filter((i) => !i.optional && !i.info).every((i) => i.done)) return null;
  return (
    <Card title={t('admin.dash.setup')} className="border-warning/40 bg-warning/[0.04]">
      <ul className="flex flex-col gap-2.5 text-sm">
        {items.map((i) => (
          <li key={i.label}>
            <Link to={i.to} className="flex items-center gap-3 hover:underline">
              {i.done ? <CheckCircle2 className="size-4 text-success" /> : i.info ? <AlertTriangle className="size-4 text-warning" /> : <Circle className="size-4 text-muted" />}
              <span className={i.done ? 'text-muted line-through' : ''}>{i.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function DashboardPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const q = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => api.get<Dash>('/api/admin/dashboard'), refetchInterval: 60_000 });
  if (q.isLoading) return <Loader />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const max = Math.max(1, ...d.bookingsPerDay.map((x) => x.count));
  const n = (v: number) => formatNumber(v, lang);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('admin.nav.dashboard')}>
        <p className="mt-1 text-sm text-muted">{formatDate(new Date().toISOString(), lang)}</p>
      </PageHeader>
      <SetupChecklist />
      {d.refundDue && d.refundDue.bookings + d.refundDue.orders > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/5 px-5 py-4 text-sm">
          <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden />
          <p className="flex-1 font-medium text-text">{t('admin.dash.refundDue', { bookings: d.refundDue.bookings, orders: d.refundDue.orders })}</p>
          {d.refundDue.orders > 0 && (
            <Link to="/admin/orders?payment=REFUND_DUE" className="font-semibold text-danger underline-offset-4 hover:underline">
              {t('admin.nav.orders')}
            </Link>
          )}
          {d.refundDue.bookings > 0 && (
            <Link to="/admin/bookings" className="font-semibold text-danger underline-offset-4 hover:underline">
              {t('admin.nav.bookings')}
            </Link>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('admin.dash.today')} value={n(d.bookings.today)} to="/admin/bookings" />
        <Stat label={t('admin.dash.upcoming')} value={n(d.bookings.upcoming)} to="/admin/bookings" delay={0.04} />
        <Stat label={t('admin.dash.pending')} value={n(d.bookings.pending)} to="/admin/bookings?status=PENDING" delay={0.08} />
        <Stat label={t('admin.dash.totalBookings')} value={n(d.bookings.total)} delay={0.12} />
        <Stat label={t('admin.dash.bookingRevenue')} value={formatOMR(d.bookings.paidRevenueBaisa, lang)} delay={0.16} />
        <Stat label={t('admin.dash.orderRevenue')} value={formatOMR(d.orders.paidRevenueBaisa, lang)} delay={0.2} />
        <Stat label={t('admin.dash.totalOrders')} value={n(d.orders.total)} sub={`${t('admin.dash.unitsSold')}: ${n(d.orders.unitsSoldPaid)}`} to="/admin/orders" delay={0.24} />
        <Stat label={t('admin.dash.customers')} value={n(d.customers.total)} to="/admin/customers" delay={0.28} />
      </div>
      <p className="-mt-2 text-[12px] text-muted">{t('admin.dash.revenueNote')}</p>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={t('admin.dash.perDay')} className="lg:col-span-2">
          <div className="flex h-44 items-end gap-3" role="img" aria-label={d.bookingsPerDay.map((x) => `${x.date}: ${x.count}`).join(', ')}>
            {d.bookingsPerDay.map((x, i) => (
              <div key={x.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <span className="text-[12px] font-semibold tabular-nums">{x.count}</span>
                <motion.div className="w-full rounded-t-[4px] bg-navy" initial={{ height: 0 }} animate={{ height: `${(x.count / max) * 100}%` }} transition={{ delay: i * 0.05, duration: 0.6 }} style={{ minHeight: 2 }} />
                <span className="text-[11px] text-muted">{formatDate(x.date, lang, { weekday: 'short' })}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title={t('admin.dash.occupancy')}>
          <div className="flex flex-col gap-6">
            <Occupancy label={t('admin.dash.last7')} data={d.occupancy.last7} />
            <Occupancy label={t('admin.dash.next7')} data={d.occupancy.next7} />
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t('admin.dash.recentBookings')} actions={<Link to="/admin/bookings" className="text-[13px] font-semibold text-teal">{t('common.viewAll')}</Link>}>
          {d.recentBookings.length === 0 ? (
            <p className="text-sm text-muted">{t('admin.dash.none')}</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.recentBookings.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{b.customer?.name ?? '—'} <span className="ltr-nums font-normal text-muted">· {b.reference}</span></div>
                    <div className="text-[12px] text-muted">{formatDateTime(b.startAt, lang)} · {lang === 'ar' ? b.court.nameAr : b.court.nameEn}</div>
                  </div>
                  <Badge tone={b.status}>{t(`booking.statuses.${b.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t('admin.dash.recentOrders')} actions={<Link to="/admin/orders" className="text-[13px] font-semibold text-teal">{t('common.viewAll')}</Link>}>
          {d.recentOrders.length === 0 ? (
            <p className="text-sm text-muted">{t('admin.dash.none')}</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.recentOrders.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <div className="font-semibold">{o.contactName} <span className="ltr-nums font-normal text-muted">· {o.orderNumber}</span></div>
                    <div className="text-[12px] text-muted">{formatDateTime(o.createdAt, lang)} · {formatOMR(o.totalBaisa, lang)}</div>
                  </div>
                  <Badge tone={o.status}>{t(`checkout.statuses.${o.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t('admin.dash.popular')}>
          {d.popularProducts.length === 0 ? (
            <p className="text-sm text-muted">{t('admin.dash.none')}</p>
          ) : (
            <ol className="flex flex-col gap-2 text-sm">
              {d.popularProducts.map((p, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span><span className="me-2 text-muted tabular-nums">{i + 1}.</span>{lang === 'ar' ? p.nameAr : p.nameEn}</span>
                  <span className="tabular-nums text-muted">{n(p.units)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card title={t('admin.dash.lowStock')} actions={<Link to="/admin/products" className="text-[13px] font-semibold text-teal">{t('admin.nav.products')}</Link>}>
          {d.lowStock.length === 0 ? (
            <p className="text-sm text-muted">{t('admin.dash.none')}</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {d.lowStock.map((s) => (
                <li key={s.variantId} className="flex justify-between gap-3">
                  <span>
                    {lang === 'ar' ? s.product.nameAr : s.product.nameEn} {s.size && <span className="text-muted">· {s.size}</span>}
                  </span>
                  <Badge tone={s.quantity === 0 ? 'CANCELLED' : 'PENDING'}>{s.quantity}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
