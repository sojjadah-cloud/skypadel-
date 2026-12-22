import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/utils/format';

export function Field({ label, error, hint, children, className, htmlFor, optional }: { label: ReactNode; error?: string; hint?: ReactNode; children: ReactNode; className?: string; htmlFor?: string; optional?: string }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-text">
        {label}
        {optional && <span className="ms-1.5 font-normal text-muted">({optional})</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; error?: string; hint?: ReactNode; optional?: string; wrapClassName?: string };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, error, hint, optional, wrapClassName, className, id, ...rest }, ref) {
  const auto = useId();
  const inputId = id ?? auto;
  const el = (
    <input
      ref={ref}
      id={inputId}
      aria-invalid={!!error || undefined}
      className={cn('input-base', error && 'border-danger focus:border-danger focus:ring-danger/30', className)}
      {...rest}
    />
  );
  if (!label) return el;
  return (
    <Field label={label} error={error} hint={hint} htmlFor={inputId} optional={optional} className={wrapClassName}>
      {el}
    </Field>
  );
});

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; error?: string; optional?: string; wrapClassName?: string; dir?: string };

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ label, error, optional, wrapClassName, className, id, ...rest }, ref) {
  const auto = useId();
  const tid = id ?? auto;
  const el = <textarea ref={ref} id={tid} className={cn('input-base h-auto min-h-24 py-3 leading-relaxed', className)} {...rest} />;
  if (!label) return el;
  return (
    <Field label={label} error={error} htmlFor={tid} optional={optional} className={wrapClassName}>
      {el}
    </Field>
  );
});

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label?: ReactNode; error?: string; wrapClassName?: string };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ label, error, wrapClassName, className, id, children, ...rest }, ref) {
  const auto = useId();
  const sid = id ?? auto;
  const el = (
    <select ref={ref} id={sid} className={cn('input-base appearance-none bg-[length:16px] bg-[position:right_14px_center] bg-no-repeat pe-10 rtl:bg-[position:left_14px_center]', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23536a7c' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>
      {children}
    </select>
  );
  if (!label) return el;
  return (
    <Field label={label} error={error} htmlFor={sid} className={wrapClassName}>
      {el}
    </Field>
  );
});

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }>(function Checkbox({ label, className, ...rest }, ref) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2.5 text-sm', className)}>
      <input ref={ref} type="checkbox" className="size-4.5 accent-navy" {...rest} />
      <span>{label}</span>
    </label>
  );
});

/** Segmented choice (radio group) used for fulfilment / payment / players. */
export function Segmented<T extends string | number>({ value, onChange, options, name, className, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; description?: ReactNode; disabled?: boolean }[]; name: string; className?: string; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-2', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <label
            key={String(o.value)}
            className={cn(
              'relative flex cursor-pointer flex-col gap-0.5 rounded-md border px-4 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal has-[:focus-visible]:ring-offset-2',
              active ? 'border-navy bg-navy/[0.04] ring-1 ring-navy' : 'border-line bg-surface hover:border-muted/50',
              o.disabled && 'pointer-events-none opacity-40',
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={active} disabled={o.disabled} onChange={() => onChange(o.value)} />
            <span className="text-sm font-semibold">{o.label}</span>
            {o.description && <span className="text-[13px] leading-snug text-muted">{o.description}</span>}
          </label>
        );
      })}
    </div>
  );
}
