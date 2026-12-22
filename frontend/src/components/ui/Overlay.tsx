import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLockBody } from '@/hooks/ui';
import { cn } from '@/utils/format';

export function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, onClose]);
}

/** Keep keyboard focus inside the dialog and restore it on close. */
export function useFocusTrap(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])') ?? []);
    setTimeout(() => (focusables()[0] ?? el)?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el?.addEventListener('keydown', onKey);
    return () => {
      el?.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open]);
  return ref;
}

export function Modal({ open, onClose, title, children, className, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; className?: string; wide?: boolean }) {
  const { t } = useTranslation();
  useLockBody(open);
  useEscape(open, onClose);
  const ref = useFocusTrap(open);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
          <motion.div className="absolute inset-0 bg-ink/60 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            className={cn('relative max-h-[92dvh] w-full overflow-y-auto rounded-t-xl bg-surface shadow-2xl outline-none sm:rounded-lg', wide ? 'sm:max-w-4xl' : 'sm:max-w-lg', className)}
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: 'spring', damping: 30, stiffness: 340 }}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
              <h2 className="text-lg font-bold">{title}</h2>
              <button onClick={onClose} className="focus-ring -me-2 grid size-9 place-items-center rounded-md text-muted hover:bg-mist hover:text-text" aria-label={t('nav.close')}>
                <X className="size-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, children, footer, side = 'end', className, padded }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; side?: 'start' | 'end'; className?: string; padded?: boolean }) {
  const { t, i18n } = useTranslation();
  useLockBody(open);
  useEscape(open, onClose);
  const ref = useFocusTrap(open);
  const rtl = i18n.language === 'ar';
  // "end" is the right edge in LTR and the left edge in RTL.
  const fromRight = (side === 'end') !== rtl;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80]">
          <motion.div className="absolute inset-0 bg-ink/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            ref={ref}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            className={cn('absolute top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-2xl outline-none', fromRight ? 'right-0' : 'left-0', className)}
            initial={{ x: fromRight ? '100%' : '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: fromRight ? '100%' : '-100%' }}
            transition={{ type: 'spring', damping: 34, stiffness: 320 }}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-2xl font-bold italic uppercase">{title}</h2>
              <button onClick={onClose} className="focus-ring -me-2 grid size-10 place-items-center rounded-md text-muted hover:bg-mist hover:text-text" aria-label={t('nav.close')}>
                <X className="size-5" />
              </button>
            </div>
            <div className={cn('flex-1 overflow-y-auto', padded && 'p-6')}>{children}</div>
            {footer && <div className="border-t border-line p-5">{footer}</div>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
