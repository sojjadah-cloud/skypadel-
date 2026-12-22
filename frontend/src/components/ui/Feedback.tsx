import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/utils/format';
import { Button, ButtonLink } from './Button';
import { ApiError } from '@/services/api';

/** Brand loader: a ball bouncing over a net line. */
export function Loader({ label, className }: { label?: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col items-center justify-center gap-4 py-16 text-muted', className)}>
      <div className="relative h-10 w-16">
        <motion.span
          className="absolute start-1/2 top-0 size-3 -translate-x-1/2 rounded-full bg-teal"
          animate={{ y: [0, 26, 0] }}
          transition={{ duration: 0.8, repeat: Infinity, ease: ['easeIn', 'easeOut'] }}
        />
        <span className="absolute inset-x-0 bottom-0 h-px bg-current opacity-40" />
      </div>
      <span className="text-sm">{label ?? t('common.loading')}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton', className)} />;
}

export function EmptyState({ title, body, action, icon, className }: { title: string; body?: string; action?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-16 text-center', className)}>
      <div className="grid size-14 place-items-center rounded-full bg-mist/60 text-navy">{icon ?? <Inbox className="size-6" aria-hidden />}</div>
      <h3 className="text-lg font-bold">{title}</h3>
      {body && <p className="max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className, homeLink }: { error?: unknown; onRetry?: () => void; className?: string; homeLink?: boolean }) {
  const { t } = useTranslation();
  const msg = error instanceof ApiError && error.status < 500 ? error.message : t('common.errorBody');
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-6 py-16 text-center', className)}>
      <div className="grid size-14 place-items-center rounded-full bg-danger/10 text-danger">
        <AlertTriangle className="size-6" aria-hidden />
      </div>
      <h3 className="text-lg font-bold">{t('common.errorTitle')}</h3>
      <p className="max-w-sm text-sm text-muted">{msg}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} icon={<RotateCw className="size-4" />}>
            {t('common.retry')}
          </Button>
        )}
        {/* Page-level errors always offer a way out instead of a dead end. */}
        {homeLink && (
          <ButtonLink to="/" variant={onRetry ? 'ghost' : 'outline'} size="sm">
            {t('common.goHome')}
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

export function Alert({ tone = 'info', children, className, icon }: { tone?: 'info' | 'success' | 'warning' | 'danger'; children: ReactNode; className?: string; icon?: ReactNode }) {
  const tones = {
    info: 'border-sky/40 bg-sky-soft/40 text-ink',
    success: 'border-success/30 bg-success/8 text-success',
    warning: 'border-warning/30 bg-warning/10 text-[#7a4f0f]',
    danger: 'border-danger/30 bg-danger/8 text-danger',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-3 rounded-md border px-4 py-3 text-sm leading-relaxed', tones[tone], className)}>
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const GOOD = 'bg-success/12 text-success-ink';
const WAIT = 'bg-warning/15 text-warning-ink';
const INFO = 'bg-sky/20 text-teal-ink';
const BAD = 'bg-danger/10 text-danger-ink';
const IDLE = 'bg-mist text-muted-ink';
const STATUS_TONE: Record<string, string> = {
  CONFIRMED: GOOD, PAID: GOOD, ACTIVE: GOOD,
  COMPLETED: 'bg-navy/10 text-navy',
  PENDING: WAIT,
  HELD: INFO, PROCESSING: INFO, READY_FOR_PICKUP: INFO, OUT_FOR_DELIVERY: INFO,
  UNPAID: IDLE, DRAFT: IDLE, EXPIRED: IDLE, ARCHIVED: IDLE, REFUNDED: IDLE,
  CANCELLED: BAD, FAILED: BAD, NO_SHOW: BAD, REFUND_DUE: BAD,
};
/** On dark surfaces tinted fills are unreadable: use a white pill with a coloured status dot. */
const DOT: Record<string, string> = {
  CONFIRMED: 'bg-success', PAID: 'bg-success', ACTIVE: 'bg-success', COMPLETED: 'bg-navy',
  PENDING: 'bg-warning', HELD: 'bg-sky', PROCESSING: 'bg-sky', READY_FOR_PICKUP: 'bg-sky', OUT_FOR_DELIVERY: 'bg-sky',
  CANCELLED: 'bg-danger', FAILED: 'bg-danger', NO_SHOW: 'bg-danger', REFUND_DUE: 'bg-danger',
};

export function Badge({ children, tone, className, onDark }: { children: ReactNode; tone?: string; className?: string; onDark?: boolean }) {
  if (onDark) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[12px] font-semibold text-ink', className)}>
        <span aria-hidden className={cn('size-1.5 rounded-full', (tone && DOT[tone]) ?? 'bg-muted')} />
        {children}
      </span>
    );
  }
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', tone ? STATUS_TONE[tone] ?? IDLE : 'bg-mist text-navy', className)}>
      {children}
    </span>
  );
}
