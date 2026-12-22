import { Link } from 'react-router';
import { Minus, Plus } from 'lucide-react';
import { ArtTile, CourtScene } from '@/components/art/Art';
import { useTranslation } from 'react-i18next';
import { cn, formatOMR } from '@/utils/format';
import { useLang } from '@/hooks/ui';

/** The official logo, used unmodified (it ships on its own white roundel). */
export function Logo({ className, withWordmark = true, tone = 'dark' }: { className?: string; withWordmark?: boolean; tone?: 'dark' | 'light' }) {
  const { t } = useTranslation();
  return (
    <Link to="/" className={cn('focus-ring group inline-flex items-center gap-3 rounded-full', className)} aria-label={t('a11y.home')}>
      <img src="/brand/logo.png" alt="" width={156} height={165} className="size-11 shrink-0 rounded-full object-contain transition-transform duration-500 group-hover:rotate-[-8deg]" />
      {withWordmark && (
        <span className={cn('font-display text-[22px] font-extrabold italic uppercase leading-none tracking-wide whitespace-nowrap', tone === 'light' ? 'text-white' : 'text-navy')} style={{ fontFamily: "'Barlow Condensed', sans-serif", fontStyle: 'italic' }}>
          Sky <span className={tone === 'light' ? 'text-sky' : 'text-teal'}>Padel</span>
        </span>
      )}
    </Link>
  );
}

/** Signature visual — now drawn by the art system (motion-based 3D court). */
export function CourtArt({ className, interactive }: { className?: string; interactive?: boolean }) {
  return <CourtScene className={cn('aspect-[2/1]', className)} interactive={interactive} />;
}

export function Price({ baisa, compareAt, className, from }: { baisa: number; compareAt?: number | null; className?: string; from?: boolean }) {
  const lang = useLang();
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2', className)}>
      {from && <span className="text-[0.8em] font-normal text-muted">{t('store.from')}</span>}
      <span className="font-semibold tabular-nums">{formatOMR(baisa, lang)}</span>
      {compareAt != null && compareAt > baisa && <s className="text-[0.85em] text-muted tabular-nums">{formatOMR(compareAt, lang)}</s>}
    </span>
  );
}

export function QuantitySelector({ value, onChange, min = 1, max = 20, disabled, size = 'md' }: { value: number; onChange: (n: number) => void; min?: number; max?: number; disabled?: boolean; size?: 'sm' | 'md' }) {
  const { t } = useTranslation();
  const btn = cn('grid place-items-center text-navy transition-colors hover:bg-mist disabled:opacity-30 focus-ring', size === 'sm' ? 'size-10' : 'size-11');
  return (
    <div className={cn('inline-flex items-center rounded-md border border-line bg-surface', disabled && 'opacity-50')} role="group" aria-label={t('store.quantity')}>
      <button type="button" className={btn} onClick={() => onChange(Math.max(min, value - 1))} disabled={disabled || value <= min} aria-label="−">
        <Minus className="size-4" />
      </button>
      <span className={cn('text-center font-semibold tabular-nums', size === 'sm' ? 'w-7 text-sm' : 'w-10')} aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={disabled || value >= max} aria-label="+">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const row = [...items, ...items, ...items, ...items];
  return (
    <div className={cn('relative flex overflow-hidden', className)} aria-hidden dir="ltr">
      <div className="flex shrink-0 animate-marquee items-center gap-10 pe-10 motion-reduce:animate-none">
        {[...row, ...row].map((w, i) => (
          <span key={i} className="flex items-center gap-10 whitespace-nowrap">
            <span>{w}</span>
            <span className="size-2.5 rounded-full bg-sky" />
          </span>
        ))}
      </div>
    </div>
  );
}

/** Branded illustration when no photo has been uploaded yet — never a stock image. */
export function ImageFallback({ label, className, seed }: { label?: string; className?: string; seed?: string }) {
  return <ArtTile seed={seed ?? label ?? 'sky'} label={label} className={className} />;
}
