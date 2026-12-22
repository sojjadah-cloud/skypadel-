import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { useCart, useMe, useSettings } from '@/hooks/data';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Button } from '@/components/ui/Button';
import { Input, Segmented, Select, Textarea } from '@/components/ui/Form';
import { Alert, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';
import { CartLine } from './CartDrawer';
import { formatOMR, tl } from '@/utils/format';
import { optionalEmail, phoneSchema, rememberToken } from '@/utils/validation';
import type { Order } from '@/types/api';

type Fulfil = 'PICKUP' | 'DELIVERY';
type Pay = 'PAY_AT_PICKUP' | 'CASH_ON_DELIVERY' | 'ONLINE';
type Quote = { subtotalBaisa: number; deliveryFeeBaisa: number; discountBaisa: number; totalBaisa: number; promotion: { code: string | null; nameEn: string; nameAr: string } | null };

export default function CheckoutPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: cart, isLoading, isError, error, refetch } = useCart();
  const { data: settings } = useSettings();
  const { data: me } = useMe();
  useDocumentMeta({ title: `${t('checkout.title')} | SKY PADEL` });

  const store = settings?.store;
  const [fulfil, setFulfil] = useState<Fulfil>('PICKUP');
  const [pay, setPay] = useState<Pay>('PAY_AT_PICKUP');
  const [promo, setPromo] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  // One idempotency key per checkout visit: a double-click or retry cannot create two orders.
  const [idemKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!store) return;
    if (!store.pickupEnabled && store.deliveryEnabled) setFulfil('DELIVERY');
  }, [store]);
  useEffect(() => {
    if (!store) return;
    const allowed: Pay[] = [
      ...(fulfil === 'PICKUP' && store.payAtPickup ? (['PAY_AT_PICKUP'] as Pay[]) : []),
      ...(fulfil === 'DELIVERY' && store.cashOnDelivery ? (['CASH_ON_DELIVERY'] as Pay[]) : []),
      ...(store.onlinePayment ? (['ONLINE'] as Pay[]) : []),
    ];
    if (!allowed.includes(pay)) setPay(allowed[0] ?? 'PAY_AT_PICKUP');
  }, [fulfil, store, pay]);

  const quote = useQuery({
    queryKey: ['order-quote', fulfil, appliedPromo, cart?.subtotalBaisa, cart?.count],
    enabled: !!cart?.items.length,
    queryFn: () => api.post<Quote>('/api/orders/quote', { fulfillmentMethod: fulfil, promoCode: appliedPromo }),
    retry: false,
  });
  useEffect(() => {
    if (quote.error instanceof ApiError && quote.error.code === 'INVALID_PROMO') {
      toast(t('booking.errors.INVALID_PROMO'), 'error');
      setAppliedPromo(null);
    }
  }, [quote.error, t, toast]);

  const schema = useMemo(
    () =>
      z
        .object({
          name: z.string().trim().min(2, t('validation.min')),
          phone: phoneSchema(t),
          email: optionalEmail(t),
          addressLine: z.string().trim().max(250).optional(),
          city: z.string().trim().max(60).optional(),
          notes: z.string().max(500).optional(),
        })
        .superRefine((v, ctx) => {
          if (fulfil === 'DELIVERY') {
            if (!v.addressLine) ctx.addIssue({ code: 'custom', path: ['addressLine'], message: t('validation.required') });
            if (!v.city) ctx.addIssue({ code: 'custom', path: ['city'], message: t('validation.required') });
          }
        }),
    [t, fulfil],
  );
  type Values = z.infer<typeof schema>;
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema) as never,
    values: { name: me?.name ?? '', phone: me?.phone ?? '', email: me?.email ?? '', addressLine: '', city: store?.deliveryCities[0] ?? '', notes: '' },
    resetOptions: { keepDirtyValues: true },
  });

  const place = useMutation({
    mutationFn: (v: Values) =>
      api.post<{ order: Order; accessToken: string | null; paymentUrl: string | null }>('/api/orders', {
        ...v,
        email: v.email || null,
        idempotencyKey: idemKey,
        fulfillmentMethod: fulfil,
        paymentMethod: pay,
        promoCode: appliedPromo,
      }),
    onSuccess: (r) => {
      rememberToken('order', r.order.orderNumber, r.accessToken);
      void qc.invalidateQueries({ queryKey: ['cart'] });
      void qc.invalidateQueries({ queryKey: ['products'] });
      if (r.paymentUrl) window.location.assign(r.paymentUrl);
      else {
        const q = new URLSearchParams({ new: '1' });
        if (r.accessToken) q.set('t', r.accessToken);
        nav(`/orders/${r.order.orderNumber}?${q}`);
      }
    },
    onError: (e) => {
      toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error');
      void refetch();
    },
  });

  if (isLoading || !settings) return <Loader className="min-h-[70vh]" />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!cart || cart.items.length === 0)
    return (
      <EmptyState
        className="min-h-[60vh]"
        icon={<ShoppingBag className="size-6" />}
        title={t('cart.empty')}
        body={t('cart.emptyBody')}
        action={
          <Link to="/store" className="font-semibold text-teal underline">
            {t('cart.shop')}
          </Link>
        }
      />
    );

  const s = store!;
  const problems = cart.items.some((i) => i.problem);
  const payOptions = [
    { value: 'PAY_AT_PICKUP' as Pay, label: t('checkout.payPickup'), disabled: fulfil !== 'PICKUP' || !s.payAtPickup },
    { value: 'CASH_ON_DELIVERY' as Pay, label: t('checkout.cod'), disabled: fulfil !== 'DELIVERY' || !s.cashOnDelivery },
    ...(s.onlinePayment ? [{ value: 'ONLINE' as Pay, label: t('checkout.online') }] : []),
  ].filter((o) => !o.disabled);
  const qd = quote.data;
  const quoteFailed = quote.isError && !(quote.error instanceof ApiError && quote.error.code === 'INVALID_PROMO');

  return (
    <div className="container-x pb-24 pt-10">
      <h1 className="display-lg mb-10 text-5xl text-navy sm:text-6xl">{t('checkout.title')}</h1>
      {!s.enabled ? (
        <Alert tone="warning">{t('checkout.storeClosed')}</Alert>
      ) : (
        <form onSubmit={handleSubmit((v) => place.mutate(v))} noValidate className="grid gap-10 lg:grid-cols-12">
          <div className="flex flex-col gap-8 lg:col-span-7">
            <fieldset className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-6">
              <legend className="mb-1 px-1 text-lg font-bold">{t('checkout.contact')}</legend>
              <Input label={t('booking.name')} autoComplete="name" {...register('name')} error={formState.errors.name?.message} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label={t('booking.phone')} type="tel" dir="ltr" autoComplete="tel" hint={t('booking.phoneHint')} {...register('phone')} error={formState.errors.phone?.message} />
                <Input label={t('booking.email')} optional={t('common.optional')} type="email" dir="ltr" autoComplete="email" {...register('email')} error={formState.errors.email?.message} />
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-6">
              <legend className="mb-1 px-1 text-lg font-bold">{t('checkout.fulfilment')}</legend>
              <Segmented
                name="fulfil"
                label={t('checkout.fulfilment')}
                value={fulfil}
                onChange={setFulfil}
                className="sm:grid-cols-2"
                options={[
                  { value: 'PICKUP', label: t('checkout.pickup'), description: tl(s.pickupNote, lang), disabled: !s.pickupEnabled },
                  {
                    value: 'DELIVERY',
                    label: t('checkout.deliveryOpt'),
                    description: s.deliveryEnabled ? `${t('checkout.deliveryTo', { cities: s.deliveryCities.join(', ') })} · ${cart.fulfillment.deliveryFeeBaisa ? formatOMR(cart.fulfillment.deliveryFeeBaisa, lang) : t('checkout.free')}` : '—',
                    disabled: !s.deliveryEnabled,
                  },
                ]}
              />
              {fulfil === 'DELIVERY' && (
                <div className="grid gap-5 sm:grid-cols-3">
                  <Input wrapClassName="sm:col-span-2" label={t('checkout.address')} placeholder={t('checkout.addressPlaceholder')} autoComplete="street-address" {...register('addressLine')} error={formState.errors.addressLine?.message} />
                  {s.deliveryCities.length ? (
                    <Select label={t('checkout.city')} {...register('city')} error={formState.errors.city?.message}>
                      {s.deliveryCities.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input label={t('checkout.city')} {...register('city')} error={formState.errors.city?.message} />
                  )}
                </div>
              )}
              <Textarea label={t('checkout.notes')} optional={t('common.optional')} {...register('notes')} />
            </fieldset>

            <fieldset className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-6">
              <legend className="mb-1 px-1 text-lg font-bold">{t('checkout.payment')}</legend>
              {payOptions.length ? <Segmented name="pay" label={t('checkout.payment')} value={pay} onChange={setPay} className="sm:grid-cols-2" options={payOptions} /> : <Alert tone="warning">{t('checkout.storeClosed')}</Alert>}
            </fieldset>
          </div>

          <aside className="lg:col-span-5">
            <div className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-6 lg:sticky lg:top-24">
              <h2 className="font-display text-2xl font-bold italic uppercase text-navy">{t('checkout.summary')}</h2>
              <div className="divide-y divide-line">
                {cart.items.map((i) => (
                  <CartLine key={i.id} item={i} />
                ))}
              </div>
              {problems && <Alert tone="danger">{t('cart.fixProblems')}</Alert>}
              <div className="flex gap-2">
                <Input
                  placeholder={t('booking.promo')}
                  aria-label={t('booking.promo')}
                  value={promo}
                  onChange={(e) => setPromo(e.target.value.toUpperCase())}
                  // Enter applies the code; it must never submit (place) the order.
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (promo.trim()) setAppliedPromo(promo.trim());
                    }
                  }}
                  enterKeyHint="done"
                  className="uppercase"
                />
                <Button type="button" variant="outline" className="h-12 text-navy" disabled={!promo.trim()} onClick={() => setAppliedPromo(promo.trim())}>
                  {t('booking.apply')}
                </Button>
              </div>
              <dl className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
                <div className="flex justify-between"><dt className="text-muted">{t('cart.subtotal')}</dt><dd className="tabular-nums">{formatOMR(qd?.subtotalBaisa ?? cart.subtotalBaisa, lang)}</dd></div>
                {fulfil === 'DELIVERY' && (
                  <div className="flex justify-between"><dt className="text-muted">{t('cart.delivery')}</dt><dd className="tabular-nums">{qd ? (qd.deliveryFeeBaisa ? formatOMR(qd.deliveryFeeBaisa, lang) : t('checkout.free')) : '…'}</dd></div>
                )}
                {!!qd?.discountBaisa && (
                  <div className="flex justify-between text-teal"><dt>{t('cart.discount')} {qd.promotion && `· ${lang === 'ar' ? qd.promotion.nameAr : qd.promotion.nameEn}`}</dt><dd className="tabular-nums">−{formatOMR(qd.discountBaisa, lang)}</dd></div>
                )}
                <div className="mt-2 flex items-baseline justify-between">
                  <dt className="font-semibold">{t('cart.total')}</dt>
                  {/* Never show the bare subtotal as the total: it would hide the delivery fee. */}
                  <dd className="font-display text-3xl font-bold italic tabular-nums text-navy" aria-busy={!qd}>{qd ? formatOMR(qd.totalBaisa, lang) : '…'}</dd>
                </div>
              </dl>
              {quoteFailed && (
                <Alert tone="danger">
                  <span>{t('checkout.quoteFailed')}</span>{' '}
                  <button type="button" className="font-semibold underline" onClick={() => quote.refetch()}>{t('common.retry')}</button>
                </Alert>
              )}
              <Button type="submit" size="lg" arrow loading={place.isPending} disabled={problems || !payOptions.length || !qd}>
                {pay === 'ONLINE' ? t('booking.payCta') : t('checkout.placeOrder')}
              </Button>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
}
