import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { Minus, Plus } from 'lucide-react';
import gsap from 'gsap';
import { useTranslation } from 'react-i18next';
import { cn, formatOMR } from '@/utils/format';
import { useLang, useReducedMotionPref } from '@/hooks/ui';

/** The official logo, used unmodified (it ships on its own white roundel). */
export function Logo({ className, withWordmark = true, tone = 'dark' }: { className?: string; withWordmark?: boolean; tone?: 'dark' | 'light' }) {
  return (
    <Link to="/" className={cn('focus-ring group inline-flex items-center gap-3 rounded-full', className)} aria-label="SKY PADEL — home">
      <img src="/brand/logo.png" alt="" width={156} height={165} className="size-11 shrink-0 rounded-full object-contain transition-transform duration-500 group-hover:rotate-[-8deg]" />
      {withWordmark && (
        <span className={cn('font-display text-[22px] font-extrabold italic uppercase leading-none tracking-wide whitespace-nowrap', tone === 'light' ? 'text-white' : 'text-navy')} style={{ fontFamily: "'Barlow Condensed', sans-serif", fontStyle: 'italic' }}>
          Sky <span className={tone === 'light' ? 'text-sky' : 'text-teal'}>Padel</span>
        </span>
      )}
    </Link>
  );
}

/**
 * Signature visual: padel court markings (20 × 10 m: back walls, service lines at 6.95 m,
 * centre service line, net) drawn in perspective with a GSAP timeline, and a ball arcing over the net.
 */
export function CourtArt({ className }: { className?: string }) {
  const root = useRef<SVGSVGElement>(null);
  const reduce = useReducedMotionPref();
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const lines = el.querySelectorAll<SVGGeometryElement>('[data-draw]');
    const ball = el.querySelector('[data-ball]');
    const ctx = gsap.context(() => {
      lines.forEach((l) => {
        const len = l.getTotalLength();
        gsap.set(l, { strokeDasharray: len, strokeDashoffset: reduce ? 0 : len });
      });
      if (reduce) return;
      const tl = gsap.timeline({ delay: 0.3 });
      tl.to(lines, { strokeDashoffset: 0, duration: 1.6, ease: 'power3.inOut', stagger: 0.12 });
      tl.fromTo(el.querySelector('[data-net]'), { opacity: 0 }, { opacity: 1, duration: 0.6 }, '-=0.6');
      if (ball) {
        gsap.set(ball, { opacity: 0 });
        tl.to(ball, { opacity: 1, duration: 0.2 }, '-=0.2');
        tl.to(ball, {
          keyframes: [
            { x: 0, y: 0, duration: 0 },
            { x: 120, y: -140, duration: 0.6, ease: 'power1.out' },
            { x: 240, y: 30, duration: 0.6, ease: 'power1.in' },
            { x: 330, y: -60, duration: 0.45, ease: 'power1.out' },
            { x: 410, y: 70, duration: 0.45, ease: 'power1.in' },
          ],
          repeat: -1,
          repeatDelay: 1.8,
          yoyo: true,
        });
      }
    }, el);
    return () => ctx.revert();
  }, [reduce]);

  return (
    <div className={cn('pointer-events-none select-none [perspective:1100px]', className)} aria-hidden>
      <svg ref={root} viewBox="0 0 1000 520" className="h-full w-full origin-bottom [transform:rotateX(58deg)_rotateZ(-14deg)]" fill="none">
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          {/* outer court 20 x 10 m (scaled 50px/m) */}
          <rect data-draw x="0" y="10" width="1000" height="500" rx="2" />
          {/* service lines at 6.95 m from the net (net at 10 m) */}
          <line data-draw x1="152.5" y1="10" x2="152.5" y2="510" />
          <line data-draw x1="847.5" y1="10" x2="847.5" y2="510" />
          {/* centre service line */}
          <line data-draw x1="152.5" y1="260" x2="847.5" y2="260" />
        </g>
        <g data-net>
          <line x1="500" y1="-6" x2="500" y2="526" stroke="currentColor" strokeWidth="6" opacity="0.9" />
          <line x1="500" y1="-6" x2="500" y2="526" stroke="var(--color-sky)" strokeWidth="14" opacity="0.18" />
        </g>
        <circle data-ball cx="300" cy="330" r="11" fill="var(--color-sky)" />
      </svg>
    </div>
  );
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
  const btn = cn('grid place-items-center text-navy transition-colors hover:bg-mist disabled:opacity-30 focus-ring', size === 'sm' ? 'size-8' : 'size-11');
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

/** Branded placeholder when no photo has been uploaded yet — never a stock image. */
export function ImageFallback({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn('relative grid place-items-center overflow-hidden bg-ink text-sky/70', className)}>
      <svg viewBox="0 0 200 100" className="absolute inset-0 size-full opacity-25" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <g stroke="currentColor" strokeWidth="0.6" fill="none">
          <rect x="10" y="10" width="180" height="80" />
          <line x1="37" y1="10" x2="37" y2="90" />
          <line x1="163" y1="10" x2="163" y2="90" />
          <line x1="37" y1="50" x2="163" y2="50" />
          <line x1="100" y1="6" x2="100" y2="94" strokeWidth="1.4" />
        </g>
      </svg>
      <img src="/brand/logo.png" alt="" className="relative size-16 rounded-full opacity-90" />
      {label && <span className="absolute bottom-3 start-4 text-[11px] font-semibold uppercase tracking-label text-white/50">{label}</span>}
    </div>
  );
}
