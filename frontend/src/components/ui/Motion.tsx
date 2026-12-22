import type { ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type Variants } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from '@/utils/format';

const EASE = [0.16, 1, 0.3, 1] as const;

/** Fade/slide a block in when it scrolls into view. */
export function Reveal({ children, delay = 0, y = 28, className, as = 'div' }: { children: ReactNode; delay?: number; y?: number; className?: string; as?: 'div' | 'section' | 'li' }) {
  const reduce = useReducedMotion();
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-8% 0px' }}
      transition={{ duration: 0.9, delay, ease: EASE }}
    >
      {children}
    </Comp>
  );
}

/** Stagger children that use <StaggerItem>. */
export function Stagger({ children, className, stagger = 0.08 }: { children: ReactNode; className?: string; stagger?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : 'hidden'} whileInView="show" viewport={{ once: true, margin: '-8% 0px' }} variants={{ show: { transition: { staggerChildren: stagger } } }}>
      {children}
    </motion.div>
  );
}

const item: Variants = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: EASE } } };
export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}

/** Headline that rises line by line from behind a mask. */
export function MaskedLines({ lines, className, lineClassName, lastLineClassName, delay = 0 }: { lines: string[]; className?: string; lineClassName?: string; lastLineClassName?: string; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <span className={cn('block', className)}>
      {lines.map((line, i) => (
        <span key={i} className="mask-line block overflow-hidden pb-[0.06em]">
          <motion.span
            className={cn('block', lineClassName, i === lines.length - 1 && lines.length > 1 && lastLineClassName)}
            initial={reduce ? false : { y: '110%', rotate: 2 }}
            animate={{ y: '0%', rotate: 0 }}
            transition={{ duration: 1.1, delay: delay + i * 0.12, ease: EASE }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/** Image revealed by a clip-path wipe when scrolled into view. */
export function ImageReveal({ src, alt, className, imgClassName }: { src: string; alt: string; className?: string; imgClassName?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn('overflow-hidden', className)}
      initial={reduce ? false : { clipPath: 'inset(100% 0% 0% 0%)' }}
      whileInView={{ clipPath: 'inset(0% 0% 0% 0%)' }}
      viewport={{ once: true, margin: '-10% 0px' }}
      transition={{ duration: 1.2, ease: [0.76, 0, 0.24, 1] }}
    >
      <motion.img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={cn('size-full object-cover', imgClassName)}
        initial={reduce ? false : { scale: 1.2 }}
        whileInView={{ scale: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.6, ease: EASE }}
      />
    </motion.div>
  );
}

export function PageTransition({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/**
 * Route change: a brand-coloured curtain sweeps across (in reading direction) while the new page
 * rises into place. The curtain is decorative and never blocks input for more than ~0.6 s.
 */
export function RouteTransition({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  // Only a real route change (not a re-render on the first page) plays the transition.
  const [initialKey] = useState(routeKey);
  const navigated = useRef(false);
  if (routeKey !== initialKey) navigated.current = true;
  const isFirst = !navigated.current;
  if (reduce) return <>{children}</>;
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  return (
    <>
      <motion.div
        key={routeKey}
        initial={isFirst ? false : { opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.85, delay: isFirst ? 0 : 0.3, ease: EASE }}
      >
        {children}
      </motion.div>
      {!isFirst && (
        <motion.div
          key={`curtain-${routeKey}`}
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[70] bg-ink"
          initial={{ x: '0%' }}
          animate={{ x: rtl ? '-101%' : '101%' }}
          transition={{ duration: 0.8, ease: [0.76, 0, 0.24, 1] }}
        >
          <div className="absolute inset-y-0 start-0 w-[3px] bg-sky shadow-[0_0_48px_10px_rgba(79,195,209,.45)]" />
          <img src="/brand/logo.png" alt="" className="absolute start-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-90 rtl:translate-x-1/2" />
        </motion.div>
      )}
    </>
  );
}

/** Parallax: children drift against the scroll by `distance` px. */
export function Parallax({ children, distance = 80, className }: { children: ReactNode; distance?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useSpring(useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [distance, -distance]), { stiffness: 80, damping: 20, mass: 0.4 });
  return (
    <motion.div ref={ref} style={{ y }} className={className}>
      {children}
    </motion.div>
  );
}

/** A thin progress bar at the top of the viewport tracking page scroll. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.3 });
  return <motion.div aria-hidden style={{ scaleX }} className="fixed inset-x-0 top-0 z-[60] h-[2px] origin-[0%] bg-gradient-to-r from-teal via-sky to-sky-soft rtl:origin-[100%]" />;
}

/** Wraps an element so it tilts toward the pointer in 3D (fine pointers only). */
export function Tilt({ children, className, max = 8 }: { children: ReactNode; className?: string; max?: number }) {
  const reduce = useReducedMotion();
  const rx = useSpring(0, { stiffness: 150, damping: 15 });
  const ry = useSpring(0, { stiffness: 150, damping: 15 });
  return (
    <motion.div
      className={cn('[transform-style:preserve-3d]', className)}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        ry.set(((e.clientX - r.left) / r.width - 0.5) * max * 2);
        rx.set(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
      }}
      onPointerLeave={() => {
        rx.set(0);
        ry.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}
