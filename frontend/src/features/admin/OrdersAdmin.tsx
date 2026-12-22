import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { Select } from '@/components/ui/Form';
import { Badge, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { Drawer } from '@/components/ui/Overlay';
import { PageHeader, Pagination, Table, useAdminMutation } from './shared';
import { formatDateTime, formatOMR } from '@/utils/format';
import type { FulfillmentStatus, Order, PaymentStatus } from '@/types/api';

const FLOW: FulfillmentStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'COMPLETED', 'CANCELLED'];
const PAY: PaymentStatus[] = ['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUND_DUE', 'REFUNDED'];

function OrderDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const q = useQuery({ queryKey: ['admin', 'order', id], queryFn: () => api.get<{ order: Order; customerHistory: { id: string; orderNumber: string; totalBaisa: number; createdAt: string; status: FulfillmentStatus }[] }>(`/api/admin/orders/${id}`) });
  const upd = useAdminMutation((body: object) => api.patch(`/api/admin/orders/${id}/status`, body), [['admin', 'orders'], ['admin', 'order', id], ['admin', 'dashboard']]);
  const o = q.data?.order;
  return (
    <Drawer padded open onClose={onClose} title={o ? <span className="ltr-nums">{o.orderNumber}</span> : t('admin.orders.detail')} className="sm:max-w-xl">
      {!o ? (
        <Loader />
      ) : (
        <div className="flex flex-col gap-6 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={t('admin.orders.updateStatus')} value={o.status} disabled={upd.isPending} onChange={(e) => upd.mutate({ status: e.target.value })}>
              {FLOW.filter((s) => (o.fulfillmentMethod === 'PICKUP' ? s !== 'OUT_FOR_DELIVERY' : s !== 'READY_FOR_PICKUP')).map((s) => (
                <option key={s} value={s}>{t(`checkout.statuses.${s}`)}</option>
              ))}
            </Select>
            <Select label={t('admin.orders.updatePayment')} value={o.paymentStatus} disabled={upd.isPending} onChange={(e) => upd.mutate({ paymentStatus: e.target.value })}>
              {PAY.map((p) => <option key={p} value={p}>{t(`booking.paymentStatuses.${p}`)}</option>)}
            </Select>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <div><dt className="text-muted">{t('admin.table.customer')}</dt><dd className="font-semibold">{o.contactName}</dd></div>
            <div><dt className="text-muted">{t('admin.table.phone')}</dt><dd className="ltr-nums font-semibold"><a href={`tel:${o.contactPhone}`}>{o.contactPhone}</a></dd></div>
            {o.contactEmail && <div><dt className="text-muted">{t('admin.table.email')}</dt><dd>{o.contactEmail}</dd></div>}
            <div><dt className="text-muted">{t('admin.orders.fulfilment')}</dt><dd className="font-semibold">{o.fulfillmentMethod === 'PICKUP' ? t('checkout.pickup') : t('checkout.deliveryOpt')}</dd></div>
            <div><dt className="text-muted">{t('checkout.payment')}</dt><dd>{o.paymentMethod === 'ONLINE' ? t('checkout.online') : o.paymentMethod === 'CASH_ON_DELIVERY' ? t('checkout.cod') : t('checkout.payPickup')}</dd></div>
            <div><dt className="text-muted">{t('admin.table.created')}</dt><dd>{formatDateTime(o.createdAt, lang)}</dd></div>
            {o.addressLine && <div className="col-span-2"><dt className="text-muted">{t('admin.orders.address')}</dt><dd>{o.addressLine}, {o.city}</dd></div>}
            {o.notes && <div className="col-span-2"><dt className="text-muted">{t('admin.orders.notes')}</dt><dd>{o.notes}</dd></div>}
          </dl>
          <div className="border-t border-line pt-4">
            <ul className="divide-y divide-line">
              {o.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-2">
                  <span>{lang === 'ar' ? i.nameAr : i.nameEn} {i.variantLabel && <span className="text-muted">· {i.variantLabel}</span>} <span className="text-muted">× {i.quantity}</span> <span className="ltr-nums text-[11px] text-muted">{i.sku}</span></span>
                  <span className="tabular-nums">{formatOMR(i.lineTotalBaisa, lang)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-between border-t border-line pt-3 font-bold"><span>{t('cart.total')}</span><span>{formatOMR(o.totalBaisa, lang)}</span></div>
            {o.discountBaisa > 0 && <p className="text-[12px] text-teal">{t('cart.discount')}: −{formatOMR(o.discountBaisa, lang)} {o.promotion?.code && `(${o.promotion.code})`}</p>}
          </div>
          {!!q.data?.customerHistory.length && (
            <div className="border-t border-line pt-4">
              <h3 className="mb-2 font-bold">{t('admin.orders.customerHistory')}</h3>
              <ul className="flex flex-col gap-1 text-[13px]">
                {q.data.customerHistory.map((h) => (
                  <li key={h.id} className="flex justify-between"><span className="ltr-nums">{h.orderNumber}</span><span className="text-muted">{formatDateTime(h.createdAt, lang)} · {formatOMR(h.totalBaisa, lang)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

export default function OrdersAdmin() {
  const { t } = useTranslation();
  const lang = useLang();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [pay, setPay] = useState(() => new URLSearchParams(window.location.search).get('payment') ?? '');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['admin', 'orders', { q, status, pay, page }],
    placeholderData: keepPreviousData,
    queryFn: () => api.get<{ orders: Order[]; total: number; pageSize: number }>('/api/admin/orders', { q: q || undefined, status: status || undefined, paymentStatus: pay || undefined, page, pageSize: 25 }),
  });
  return (
    <div>
      <PageHeader title={t('admin.nav.orders')} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input-base h-10 ps-10 text-sm" placeholder={t('admin.filters.searchOrders')} aria-label={t('admin.filters.searchOrders')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <select className="input-base h-10 w-auto text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={t('admin.table.status')}>
          <option value="">{t('admin.filters.anyStatus')}</option>
          {FLOW.map((s) => <option key={s} value={s}>{t(`checkout.statuses.${s}`)}</option>)}
        </select>
        <select className="input-base h-10 w-auto text-sm" value={pay} onChange={(e) => { setPay(e.target.value); setPage(1); }} aria-label={t('admin.table.payment')}>
          <option value="">{t('admin.table.payment')}</option>
          {PAY.map((p) => <option key={p} value={p}>{t(`booking.paymentStatuses.${p}`)}</option>)}
        </select>
      </div>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <>
          <Table
            head={[t('admin.table.order'), t('admin.table.customer'), t('admin.table.created'), t('admin.table.items'), t('admin.table.status'), t('admin.table.payment'), t('admin.table.total')]}
            empty={list.isLoading ? <Loader /> : list.data && !list.data.orders.length ? <EmptyState title={t('admin.dash.none')} /> : null}
          >
            {list.data?.orders.map((o) => (
              <tr key={o.id} className="cursor-pointer hover:bg-paper" onClick={() => setOpenId(o.id)}>
                <td className="ltr-nums px-4 py-3 font-semibold text-navy"><button type="button" className="focus-ring">{o.orderNumber}</button></td>
                <td className="px-4 py-3"><div>{o.contactName}</div><div className="ltr-nums text-[12px] text-muted">{o.contactPhone}</div></td>
                <td className="px-4 py-3">{formatDateTime(o.createdAt, lang)}</td>
                <td className="px-4 py-3 tabular-nums">{o.items.reduce((s, i) => s + i.quantity, 0)}</td>
                <td className="px-4 py-3"><Badge tone={o.status}>{t(`checkout.statuses.${o.status}`)}</Badge></td>
                <td className="px-4 py-3"><Badge tone={o.paymentStatus}>{t(`booking.paymentStatuses.${o.paymentStatus}`)}</Badge></td>
                <td className="px-4 py-3 tabular-nums">{formatOMR(o.totalBaisa, lang)}</td>
              </tr>
            ))}
          </Table>
          {list.data && <Pagination page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
        </>
      )}
      {openId && <OrderDetail id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
