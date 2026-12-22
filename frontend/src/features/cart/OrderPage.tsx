import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { PackageCheck } from 'lucide-react';
import { api } from '@/services/api';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Alert, Badge, ErrorState, Loader } from '@/components/ui/Feedback';
import { ButtonLink } from '@/components/ui/Button';
import { formatDateTime, formatOMR } from '@/utils/format';
import { recallToken } from '@/utils/validation';
import type { FulfillmentStatus, Order } from '@/types/api';

const FLOW: FulfillmentStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING'];

export default function OrderPage() {
  const { orderNumber = '' } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const lang = useLang();
  const token = params.get('t') ?? recallToken('order', orderNumber) ?? '';
  useDocumentMeta({ title: `${orderNumber} — SKY PADEL` });
  const q = useQuery({ queryKey: ['order', orderNumber], queryFn: () => api.get<{ order: Order }>(`/api/orders/${orderNumber}`, { t: token }) });

  if (q.isLoading) return <Loader className="min-h-[70vh]" />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} homeLink className="min-h-[60vh]" />;
  const o = q.data.order;
  const steps: FulfillmentStatus[] = [...FLOW, o.fulfillmentMethod === 'PICKUP' ? 'READY_FOR_PICKUP' : 'OUT_FOR_DELIVERY', 'COMPLETED'];
  const at = steps.indexOf(o.status);

  return (
    <div className="container-x pb-24 pt-12">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-10">
        <PackageCheck className="mb-6 size-12 text-teal" />
        <h1 className="display-lg text-5xl text-navy sm:text-6xl">{params.get('new') ? t('checkout.thanks') : t('checkout.orderNumber')}</h1>
        <p className="ltr-nums mt-4 font-display text-3xl font-bold italic text-teal">{o.orderNumber}</p>
      </motion.div>
      {params.get('paid') === '1' && <Alert tone="success" className="mb-6">{t('booking.paidReturn')}</Alert>}
      {params.get('paid') === '0' && <Alert tone="warning" className="mb-6">{t('booking.unpaidReturn')}</Alert>}

      <div className="grid gap-10 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          {o.status !== 'CANCELLED' ? (
            <ol className="grid grid-cols-5 gap-2">
              {steps.map((s, i) => (
                <li key={s} className="flex flex-col gap-2">
                  <span className={`h-1.5 rounded-full ${i <= at ? 'bg-teal' : 'bg-line'}`} />
                  <span className={`text-[11px] leading-tight sm:text-[12px] ${i === at ? 'font-bold text-navy' : 'text-muted'}`}>{t(`checkout.statuses.${s}`)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <Badge tone="CANCELLED">{t('checkout.statuses.CANCELLED')}</Badge>
          )}
          <div className="rounded-lg border border-line bg-surface p-6">
            <h2 className="mb-4 font-bold">{t('checkout.items')}</h2>
            <ul className="divide-y divide-line">
              {o.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-4 py-3 text-sm">
                  <span>
                    <span className="font-semibold">{lang === 'ar' ? i.nameAr : i.nameEn}</span>
                    {i.variantLabel && <span className="text-muted"> · {i.variantLabel}</span>}
                    <span className="text-muted"> × {i.quantity}</span>
                  </span>
                  <span className="tabular-nums">{formatOMR(i.lineTotalBaisa, lang)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 flex flex-col gap-1.5 border-t border-line pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted">{t('cart.subtotal')}</dt><dd>{formatOMR(o.subtotalBaisa, lang)}</dd></div>
              {o.fulfillmentMethod === 'DELIVERY' && <div className="flex justify-between"><dt className="text-muted">{t('cart.delivery')}</dt><dd>{o.deliveryFeeBaisa ? formatOMR(o.deliveryFeeBaisa, lang) : t('checkout.free')}</dd></div>}
              {o.discountBaisa > 0 && <div className="flex justify-between text-teal"><dt>{t('cart.discount')}</dt><dd>−{formatOMR(o.discountBaisa, lang)}</dd></div>}
              <div className="mt-1 flex justify-between text-base font-bold"><dt>{t('cart.total')}</dt><dd>{formatOMR(o.totalBaisa, lang)}</dd></div>
            </dl>
          </div>
        </div>
        <aside className="flex flex-col gap-4 text-sm lg:col-span-5">
          <dl className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-6">
            <div className="flex justify-between"><dt className="text-muted">{t('checkout.orderStatus')}</dt><dd><Badge tone={o.status}>{t(`checkout.statuses.${o.status}`)}</Badge></dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('checkout.paymentStatus')}</dt><dd><Badge tone={o.paymentStatus}>{t(`booking.paymentStatuses.${o.paymentStatus}`)}</Badge></dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('checkout.fulfilment')}</dt><dd>{o.fulfillmentMethod === 'PICKUP' ? t('checkout.pickup') : `${o.addressLine}, ${o.city}`}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('admin.table.date')}</dt><dd>{formatDateTime(o.createdAt, lang)}</dd></div>
          </dl>
          <p className="text-muted">{t('checkout.saveLink')}</p>
          <ButtonLink to="/store" variant="outline" className="w-fit text-navy">{t('cart.continueShopping')}</ButtonLink>
        </aside>
      </div>
    </div>
  );
}
