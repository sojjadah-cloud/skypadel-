/**
 * SKY PADEL art system — illustration and motion in place of photography.
 *
 * The club has not supplied photos yet, and stock images of other venues would mislead visitors,
 * so every visual here is drawn from the real geometry of a padel court (20 × 10 m, service lines
 * 6.95 m from the net, glass back walls) and the brand palette. Built on `motion` only.
 */
import { useEffect, useId, useMemo, type CSSProperties } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { cn } from '@/utils/format';

const EASE = [0.16, 1, 0.3, 1] as const;
const DRAW = [0.65, 0, 0.35, 1] as const;

/* ───────────────────────── Court scene (hero) ───────────────────────── */

/**
 * A padel court in 3D perspective: lines draw themselves in, glass walls rise, the net settles,
 * floodlight glow pools on the surface and a ball arcs across. Follows the pointer with a gentle
 * tilt on fine-pointer devices.
 */
export function CourtScene({ className, interactive = false, tone }: { className?: string; interactive?: boolean; tone?: 'teal' | 'sky' | 'white' }) {
  const reduce = useReducedMotion();
  const id = useId().replace(/:/g, '');
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18 });
  const sy = useSpring(my, { stiffness: 60, damping: 18 });
  const rotZ = useTransform(sx, [-1, 1], [-18, -10]);
  const rotX = useTransform(sy, [-1, 1], [62, 54]);

  useEffect(() => {
    if (!interactive || reduce || !window.matchMedia('(pointer: fine)').matches) return;
    const onMove = (e: PointerEvent) => {
      mx.set((e.clientX / window.innerWidth) * 2 - 1);
      my.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [interactive, reduce, mx, my]);

  const stroke = tone === 'sky' ? 'var(--color-sky)' : tone === 'white' ? '#fff' : tone === 'teal' ? 'var(--color-teal-2)' : 'currentColor';
  const line = (d: number) => ({
    initial: reduce ? false : { pathLength: 0, opacity: 0 },
    animate: { pathLength: 1, opacity: 1 },
    transition: { pathLength: { duration: 1.6, delay: 0.25 + d, ease: DRAW }, opacity: { duration: 0.2, delay: 0.25 + d } },
  });

  return (
    <div className={cn('pointer-events-none select-none [perspective:1200px]', className)} aria-hidden>
      <motion.div
        className="relative size-full origin-[50%_70%] [transform-style:preserve-3d]"
        style={{ rotateX: interactive ? rotX : 58, rotateZ: interactive ? rotZ : -14 }}
      >
        <svg viewBox="-40 -60 1080 640" className="size-full overflow-visible" fill="none">
          <defs>
            <radialGradient id={`pool-${id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--color-sky)" stopOpacity="0.32" />
              <stop offset="60%" stopColor="var(--color-teal)" stopOpacity="0.08" />
              <stop offset="100%" stopColor="var(--color-teal)" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`glass-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-sky)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--color-sky)" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={`sweep-${id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#fff" stopOpacity="0" />
              <stop offset="50%" stopColor="#fff" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`court-${id}`}>
              <rect x="0" y="10" width="1000" height="500" />
            </clipPath>
          </defs>

          {/* floodlight pools on the playing surface */}
          <motion.g initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 2, delay: 0.6 }}>
            <ellipse cx="260" cy="260" rx="340" ry="230" fill={`url(#pool-${id})`} />
            <ellipse cx="740" cy="260" rx="340" ry="230" fill={`url(#pool-${id})`} />
          </motion.g>

          {/* artificial turf texture: faint lengthwise stripes */}
          <g clipPath={`url(#court-${id})`} opacity="0.12">
            {Array.from({ length: 10 }, (_, i) => (
              <rect key={i} x={i * 100} y="10" width="50" height="500" fill={stroke} opacity="0.35" />
            ))}
            {/* light sweep across the court */}
            {!reduce && (
              <motion.rect
                y="10"
                width="260"
                height="500"
                fill={`url(#sweep-${id})`}
                initial={{ x: -300 }}
                animate={{ x: 1100 }}
                transition={{ duration: 3.2, delay: 2.4, repeat: Infinity, repeatDelay: 5, ease: 'easeInOut' }}
              />
            )}
          </g>

          {/* court markings */}
          <g stroke={stroke} strokeWidth="3" strokeLinecap="round">
            <motion.rect x="0" y="10" width="1000" height="500" rx="2" {...line(0)} />
            <motion.line x1="152.5" y1="10" x2="152.5" y2="510" {...line(0.18)} />
            <motion.line x1="847.5" y1="10" x2="847.5" y2="510" {...line(0.18)} />
            <motion.line x1="152.5" y1="260" x2="847.5" y2="260" {...line(0.36)} />
          </g>

          {/* glass back walls (3 m) rising from each baseline, with mesh side panels */}
          {[0, 1000].map((x, k) => (
            <motion.g
              key={x}
              initial={reduce ? false : { opacity: 0, scaleX: 0 }}
              animate={{ opacity: 1, scaleX: 1 }}
              transition={{ duration: 1.1, delay: 1.1 + k * 0.1, ease: EASE }}
              style={{ originX: `${x}px`, transformBox: 'view-box' } as CSSProperties}
            >
              <polygon points={k === 0 ? '0,10 -38,-40 -38,560 0,510' : '1000,10 1038,-40 1038,560 1000,510'} fill={`url(#glass-${id})`} stroke={stroke} strokeOpacity="0.5" strokeWidth="1.5" />
              {[110, 210, 310, 410].map((y) => (
                <line key={y} x1={x} y1={y} x2={k === 0 ? -38 : 1038} y2={y - 8} stroke={stroke} strokeOpacity="0.18" strokeWidth="1" />
              ))}
            </motion.g>
          ))}

          {/* the net, with a soft glow */}
          <motion.g initial={reduce ? false : { opacity: 0, scaleY: 0 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.9, delay: 1.4, ease: EASE }} style={{ originY: '260px', transformBox: 'view-box' } as CSSProperties}>
            <line x1="500" y1="-6" x2="500" y2="526" stroke="var(--color-sky)" strokeWidth="18" opacity="0.14" />
            <line x1="500" y1="-6" x2="500" y2="526" stroke={stroke} strokeWidth="5" />
            {Array.from({ length: 12 }, (_, i) => (
              <line key={i} x1="494" y1={i * 44 + 8} x2="506" y2={i * 44 + 8} stroke={stroke} strokeWidth="1" opacity="0.5" />
            ))}
          </motion.g>

          {/* ball rally: a lob over the net, a bounce, a return */}
          {!reduce && (
            <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2 }}>
              <motion.circle
                cx={240}
                cy={340}
                r="11"
                fill="var(--color-sky)"
                initial={{ cx: 240, cy: 340 }}
                animate={{ cx: [240, 420, 610, 720, 610, 420, 240], cy: [340, 170, 300, 210, 140, 300, 340] }}
                transition={{ duration: 4.2, delay: 2, repeat: Infinity, ease: 'easeInOut', times: [0, 0.18, 0.34, 0.5, 0.66, 0.84, 1] }}
              />
              <motion.ellipse
                cx={240}
                cy={352}
                rx="14"
                ry="5"
                fill="#000"
                opacity="0.25"
                initial={{ cx: 240, cy: 352 }}
                animate={{ cx: [240, 420, 610, 720, 610, 420, 240], cy: [352, 330, 312, 300, 312, 330, 352] }}
                transition={{ duration: 4.2, delay: 2, repeat: Infinity, ease: 'easeInOut', times: [0, 0.18, 0.34, 0.5, 0.66, 0.84, 1] }}
              />
            </motion.g>
          )}
        </svg>
      </motion.div>
    </div>
  );
}

/* ───────────────────────── Atmosphere ───────────────────────── */

/** Slow-drifting pools of brand-coloured light behind dark sections. CSS-only animation. */
export function Aurora({ className, intensity = 1 }: { className?: string; intensity?: number }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)} style={{ opacity: intensity }}>
      <div className="aurora-blob start-[-10%] top-[-20%] size-[60vmax] bg-[radial-gradient(circle,#0a4673_0%,transparent_65%)]" />
      <div className="aurora-blob aurora-b end-[-15%] top-[10%] size-[55vmax] bg-[radial-gradient(circle,rgba(20,112,127,.55)_0%,transparent_65%)]" />
      <div className="aurora-blob aurora-c bottom-[-30%] start-[25%] size-[50vmax] bg-[radial-gradient(circle,rgba(79,195,209,.22)_0%,transparent_60%)]" />
    </div>
  );
}

/** Floodlight beams fanning down from above — used at the top of dark heroes. */
export function Floodlights({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 -z-10 h-[80%] overflow-hidden', className)}>
      {[18, 50, 82].map((left, i) => (
        <motion.div
          key={left}
          className="absolute top-[-10%] h-[120%] w-[38%] origin-top -translate-x-1/2 bg-[conic-gradient(from_180deg_at_50%_0%,transparent_160deg,rgba(191,234,240,.10)_175deg,rgba(191,234,240,.16)_180deg,rgba(191,234,240,.10)_185deg,transparent_200deg)] blur-[2px]"
          style={{ left: `${left}%` }}
          initial={reduce ? false : { opacity: 0, scaleY: 0.6 }}
          animate={{ opacity: [0, 1, 0.75, 1], scaleY: 1 }}
          transition={{ duration: 1.6, delay: 0.2 + i * 0.18, ease: EASE, opacity: { duration: 1.2, delay: 0.2 + i * 0.18, times: [0, 0.4, 0.55, 1] } }}
        />
      ))}
    </div>
  );
}

/* ───────────────────────── Art tiles (instead of photos) ───────────────────────── */

type Variant = 'court' | 'rally' | 'glass' | 'ball' | 'racket';
const VARIANTS: Variant[] = ['court', 'rally', 'glass', 'ball', 'racket'];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

/**
 * A branded illustration that fills an image slot until the club uploads a real photo.
 * `seed` picks the composition so neighbouring tiles differ; it animates gently on hover.
 */
export function ArtTile({ seed = 'sky', label, className, variant }: { seed?: string; label?: string; className?: string; variant?: Variant }) {
  const id = useId().replace(/:/g, '');
  const h = useMemo(() => hash(seed), [seed]);
  const v = variant ?? VARIANTS[h % VARIANTS.length];
  const hue = h % 3; // 0 navy, 1 teal, 2 ink
  const bg = ['from-navy via-ink-2 to-ink', 'from-teal via-navy to-ink', 'from-ink-2 via-ink to-navy'][hue];
  const flip = (h >> 3) % 2 === 0;

  return (
    <div className={cn('group/art relative isolate overflow-hidden bg-gradient-to-br text-sky', bg, className)} aria-hidden={!label} role={label ? 'img' : undefined} aria-label={label}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_30%_20%,rgba(79,195,209,.25),transparent_70%)] transition-transform duration-[1.4s] ease-[var(--ease-out-expo)] group-hover/art:scale-125" />
      <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" className={cn('absolute inset-0 size-full transition-transform duration-[1.4s] ease-[var(--ease-out-expo)] group-hover/art:scale-[1.06]', flip && '-scale-x-100 group-hover/art:-scale-x-[1.06]')} fill="none">
        <defs>
          <radialGradient id={`b-${id}`} cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#e9fbfd" />
            <stop offset="55%" stopColor="var(--color-sky)" />
            <stop offset="100%" stopColor="var(--color-teal)" />
          </radialGradient>
          <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {v === 'court' && (
          <g stroke="currentColor" strokeLinecap="round" opacity="0.55">
            <g transform="translate(200 260) rotate(-24) scale(1.25)">
              <rect x="-100" y="-200" width="200" height="400" strokeWidth="2" />
              <line x1="-100" y1="-139" x2="100" y2="-139" strokeWidth="1.5" />
              <line x1="-100" y1="139" x2="100" y2="139" strokeWidth="1.5" />
              <line x1="0" y1="-139" x2="0" y2="139" strokeWidth="1.5" />
              <line x1="-112" y1="0" x2="112" y2="0" strokeWidth="4" stroke="var(--color-sky)" />
            </g>
            <circle cx="268" cy="150" r="13" fill={`url(#b-${id})`} stroke="none" />
          </g>
        )}

        {v === 'rally' && (
          <g>
            <path d="M-20 420 Q 120 60 230 260 T 440 120" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 10" strokeLinecap="round" opacity="0.6" />
            <path d="M-20 460 Q 160 140 260 320 T 440 220" stroke="currentColor" strokeWidth="1" strokeDasharray="1 12" strokeLinecap="round" opacity="0.3" />
            <circle cx="230" cy="260" r="26" fill={`url(#b-${id})`} />
            <circle cx="230" cy="260" r="60" stroke="currentColor" opacity="0.18" />
            <circle cx="230" cy="260" r="110" stroke="currentColor" opacity="0.08" />
          </g>
        )}

        {v === 'glass' && (
          <g>
            {Array.from({ length: 5 }, (_, i) => (
              <rect key={i} x={-40 + i * 96} y="-20" width="88" height="540" fill={`url(#g-${id})`} stroke="currentColor" strokeOpacity="0.25" />
            ))}
            {Array.from({ length: 12 }, (_, i) => (
              <line key={i} x1="-40" y1={i * 44} x2="440" y2={i * 44 + 30} stroke="currentColor" strokeOpacity="0.08" />
            ))}
            <circle cx="290" cy="340" r="18" fill={`url(#b-${id})`} />
            <ellipse cx="290" cy="372" rx="22" ry="5" fill="#000" opacity="0.3" />
          </g>
        )}

        {v === 'ball' && (
          <g>
            <circle cx="200" cy="250" r="120" fill={`url(#b-${id})`} />
            <path d="M95 190 C 170 230, 170 270, 95 310" stroke="#fff" strokeWidth="5" opacity="0.85" />
            <path d="M305 190 C 230 230, 230 270, 305 310" stroke="#fff" strokeWidth="5" opacity="0.85" />
            <circle cx="200" cy="250" r="170" stroke="currentColor" opacity="0.15" />
            <circle cx="200" cy="250" r="220" stroke="currentColor" opacity="0.08" />
          </g>
        )}

        {v === 'racket' && (
          <g transform="translate(200 230) rotate(-28)">
            {/* padel racket: solid perforated face, no strings */}
            <path d="M0 -170 C 95 -170 120 -80 120 -10 C 120 70 60 110 22 120 L 14 200 L -14 200 L -22 120 C -60 110 -120 70 -120 -10 C -120 -80 -95 -170 0 -170 Z" stroke="currentColor" strokeWidth="3" fill="rgba(79,195,209,.08)" />
            {Array.from({ length: 7 }, (_, r) =>
              Array.from({ length: 7 }, (_, c) => {
                const x = -72 + c * 24;
                const y = -120 + r * 26;
                return x * x / 110 ** 2 + (y + 15) ** 2 / 140 ** 2 < 0.8 ? <circle key={`${r}-${c}`} cx={x} cy={y} r="4.5" fill="currentColor" opacity="0.45" /> : null;
              }),
            )}
            <rect x="-14" y="200" width="28" height="90" rx="6" fill="currentColor" opacity="0.5" />
            <circle cx="150" cy="-150" r="18" fill={`url(#b-${id})`} />
          </g>
        )}
      </svg>
      <div className="grain absolute inset-0" />
      <img src="/brand/logo.png" alt="" className="absolute bottom-4 end-4 size-8 rounded-full opacity-80" loading="lazy" />
      {label && <span className="absolute bottom-5 start-4 text-[11px] font-semibold uppercase tracking-label text-white/60">{label}</span>}
    </div>
  );
}
