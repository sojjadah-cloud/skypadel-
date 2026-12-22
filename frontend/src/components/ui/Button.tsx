import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { ArrowRight, Loader2 } from 'lucide-react';
import { cn } from '@/utils/format';

type Variant = 'primary' | 'accent' | 'outline' | 'ghost' | 'light' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const base =
  'group relative inline-flex items-center justify-center gap-2 overflow-hidden whitespace-nowrap font-semibold transition-[background-color,color,border-color,transform] duration-300 ease-[var(--ease-out-expo)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 focus-ring';
const variants: Record<Variant, string> = {
  primary: 'sheen bg-navy text-white hover:bg-ink',
  accent: 'sheen bg-sky text-ink shadow-[0_10px_40px_-12px_rgba(79,195,209,.7)] hover:bg-white',
  outline: 'border border-current text-current hover:bg-current/5',
  ghost: 'text-current hover:bg-current/5',
  light: 'bg-white text-ink hover:bg-mist',
  danger: 'bg-danger text-white hover:bg-danger/90',
};
const sizes: Record<Size, string> = {
  sm: 'h-9 rounded-md px-3.5 text-sm',
  md: 'h-11 rounded-md px-5 text-[15px]',
  lg: 'h-14 rounded-md px-7 text-base',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  arrow?: boolean;
  icon?: ReactNode;
}

function Inner({ children, arrow, icon, loading }: { children: ReactNode; arrow?: boolean; icon?: ReactNode; loading?: boolean }) {
  return (
    <>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      <span>{children}</span>
      {arrow && (
        <ArrowRight aria-hidden className="flip-rtl size-4 transition-transform duration-300 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
      )}
    </>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, arrow, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cn(base, variants[variant], sizes[size], className)} {...rest}>
      <Inner arrow={arrow} icon={icon} loading={loading}>
        {children}
      </Inner>
    </button>
  );
});

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  arrow,
  icon,
  className,
  children,
  ...rest
}: LinkProps & { variant?: Variant; size?: Size; arrow?: boolean; icon?: ReactNode; children: ReactNode }) {
  return (
    <Link className={cn(base, variants[variant], sizes[size], className)} {...rest}>
      <Inner arrow={arrow} icon={icon}>
        {children}
      </Inner>
    </Link>
  );
}
