import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '@/services/api';
import { useAuthActions } from '@/hooks/data';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Form';
import { Alert } from '@/components/ui/Feedback';
import { CourtArt } from '@/components/ui/Brand';
import { phoneSchema } from '@/utils/validation';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-[calc(100svh-var(--header-h))] lg:grid-cols-2">
      <div className="grain relative hidden overflow-hidden bg-ink lg:block">
        <CourtArt className="absolute inset-x-[-10%] bottom-[10%] text-sky/40" />
        <div className="absolute bottom-12 start-12 font-display text-8xl font-extrabold italic uppercase leading-[0.85] text-white/90">
          Sky
          <br />
          <span className="text-sky">Padel</span>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-16">
        <div className="w-full max-w-md">
          <h1 className="display-lg mb-3 text-5xl text-navy">{title}</h1>
          {subtitle && <p className="mb-8 text-muted">{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

export default function AuthPages({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? null;
  const { login, register: reg } = useAuthActions();
  const [done, setDone] = useState(false);
  useDocumentMeta({ title: `${t(mode === 'register' ? 'auth.registerTitle' : mode === 'login' ? 'auth.signInTitle' : 'auth.forgotTitle')} | SKY PADEL` });

  const schema = useMemo(() => {
    const email = z.string().trim().email(t('validation.email'));
    const pw = z.string().min(10, t('validation.password'));
    if (mode === 'login') return z.object({ email, password: z.string().min(1, t('validation.required')) });
    if (mode === 'register') return z.object({ name: z.string().trim().min(2, t('validation.min')), email, phone: phoneSchema(t).optional().or(z.literal('')), password: pw });
    if (mode === 'forgot') return z.object({ email });
    return z.object({ password: pw });
  }, [mode, t]);
  type V = { email?: string; password?: string; name?: string; phone?: string };
  const { register, handleSubmit, formState } = useForm<V>({ resolver: zodResolver(schema as never) as never });
  const err = formState.errors;

  const forgot = useMutation({ mutationFn: (v: V) => api.post('/api/auth/forgot-password', v), onSuccess: () => setDone(true) });
  const reset = useMutation({ mutationFn: (v: V) => api.post('/api/auth/reset-password', { token: params.get('token'), password: v.password }), onSuccess: () => setDone(true) });

  const afterAuth = (role: string) => nav(next ?? (role === 'CUSTOMER' ? '/account' : '/admin'), { replace: true });
  const active = mode === 'login' ? login : mode === 'register' ? reg : mode === 'forgot' ? forgot : reset;
  const errorMsg = active.error ? (active.error instanceof ApiError ? active.error.message : t('common.errorBody')) : null;

  const onSubmit = (v: V) => {
    if (mode === 'login') login.mutate(v as { email: string; password: string }, { onSuccess: (r) => afterAuth(r.user.role) });
    else if (mode === 'register') reg.mutate({ ...(v as { name: string; email: string; password: string }), phone: v.phone || undefined, locale: lang }, { onSuccess: (r) => afterAuth(r.user.role) });
    else if (mode === 'forgot') forgot.mutate(v);
    else reset.mutate(v);
  };

  const titles: Record<Mode, [string, string]> = {
    login: [t('auth.signInTitle'), t('auth.signInSubtitle')],
    register: [t('auth.registerTitle'), t('auth.registerSubtitle')],
    forgot: [t('auth.forgotTitle'), t('auth.forgotBody')],
    reset: [t('auth.resetTitle'), ''],
  };

  return (
    <Shell title={titles[mode][0]} subtitle={titles[mode][1]}>
      {done ? (
        <Alert tone="success">
          {mode === 'forgot' ? t('auth.linkSent') : t('auth.resetDone')}
          {mode === 'reset' && (
            <Link to="/login" className="mt-2 block font-semibold underline">
              {t('auth.signIn')}
            </Link>
          )}
        </Alert>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
          {errorMsg && <Alert tone="danger">{errorMsg}</Alert>}
          {mode === 'register' && <Input label={t('auth.name')} autoComplete="name" {...register('name')} error={err.name?.message} />}
          {mode !== 'reset' && <Input label={t('auth.email')} type="email" dir="ltr" autoComplete="email" {...register('email')} error={err.email?.message} />}
          {mode === 'register' && <Input label={t('auth.phone')} optional={t('common.optional')} type="tel" dir="ltr" autoComplete="tel" {...register('phone')} error={err.phone?.message} />}
          {(mode === 'login' || mode === 'register' || mode === 'reset') && (
            <Input
              label={mode === 'reset' ? t('auth.newPassword') : t('auth.password')}
              type="password"
              dir="ltr"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              hint={mode !== 'login' ? t('auth.passwordHint') : undefined}
              {...register('password')}
              error={err.password?.message}
            />
          )}
          {mode === 'login' && (
            <Link to="/forgot-password" className="-mt-2 w-fit text-sm font-semibold text-teal hover:underline">
              {t('auth.forgot')}
            </Link>
          )}
          <Button type="submit" size="lg" arrow loading={active.isPending}>
            {mode === 'login' ? t('auth.signIn') : mode === 'register' ? t('auth.register') : mode === 'forgot' ? t('auth.sendLink') : t('auth.resetCta')}
          </Button>
          <p className="text-sm text-muted">
            {mode === 'login' ? (
              <>
                {t('auth.noAccount')}{' '}
                <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-teal hover:underline">
                  {t('auth.register')}
                </Link>
              </>
            ) : (
              <>
                {t('auth.haveAccount')}{' '}
                <Link to="/login" className="font-semibold text-teal hover:underline">
                  {t('auth.signIn')}
                </Link>
              </>
            )}
          </p>
        </form>
      )}
    </Shell>
  );
}
