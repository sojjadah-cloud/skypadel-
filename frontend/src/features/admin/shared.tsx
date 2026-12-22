import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from 'lucide-react';
import { api, ApiError } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import { Input, Textarea } from '@/components/ui/Form';
import { cn, omrInput, parseOMR } from '@/utils/format';
import type { L10n } from '@/types/api';

export function PageHeader({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {children}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className, actions }: { title?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={cn('admin-card p-5', className)}>
      {(title || actions) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[15px] font-bold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="admin-card overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-line bg-paper text-start text-[12px] uppercase tracking-wide text-muted">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 text-start font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-end gap-3 text-sm">
      <span className="text-muted tabular-nums">
        {page} / {pages}
      </span>
      <button className="focus-ring grid size-11 place-items-center rounded-md border border-line disabled:opacity-30" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('a11y.prevPage')}>
        <ChevronLeft className="flip-rtl size-4" />
      </button>
      <button className="focus-ring grid size-11 place-items-center rounded-md border border-line disabled:opacity-30" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('a11y.nextPage')}>
        <ChevronRight className="flip-rtl size-4" />
      </button>
    </div>
  );
}

/** Mutation helper: shows success / error toasts and refreshes the given queries. */
export function useAdminMutation<TVars, TRes = unknown>(fn: (v: TVars) => Promise<TRes>, invalidate: QueryKey[], onDone?: (r: TRes) => void) {
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      toast(t('common.saved'));
      invalidate.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      onDone?.(r);
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error'),
  });
}

/** Money input that edits integer baisa as a 3-decimal OMR string (no floating-point maths). */
export function OmrInput({ label, value, onChange, allowEmpty, hint }: { label: string; value: number | null; onChange: (baisa: number | null) => void; allowEmpty?: boolean; hint?: string }) {
  const [text, setText] = useState(omrInput(value));
  const [err, setErr] = useState<string>();
  return (
    <Input
      label={label}
      inputMode="decimal"
      dir="ltr"
      value={text}
      hint={hint}
      error={err}
      onChange={(e) => {
        setText(e.target.value);
        const b = parseOMR(e.target.value);
        if (b === null) {
          setErr(allowEmpty ? undefined : 'Required');
          if (allowEmpty) onChange(null);
        } else if (Number.isNaN(b)) setErr('0.000');
        else {
          setErr(undefined);
          onChange(b);
        }
      }}
    />
  );
}

/** Side-by-side English / Arabic inputs for a bilingual field. */
export function L10nField({ label, value, onChange, multiline, rows = 3 }: { label: string; value: L10n; onChange: (v: L10n) => void; multiline?: boolean; rows?: number }) {
  const { t } = useTranslation();
  const C = multiline ? Textarea : Input;
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1.5 text-[13px] font-semibold">{label}</legend>
      <C label={<span className="text-[12px] font-normal text-muted">{t('admin.content.en')}</span>} dir="ltr" lang="en" value={value.en} rows={rows} onChange={(e: { target: { value: string } }) => onChange({ ...value, en: e.target.value })} />
      <C label={<span className="text-[12px] font-normal text-muted">{t('admin.content.ar')}</span>} dir="rtl" lang="ar" value={value.ar} rows={rows} onChange={(e: { target: { value: string } }) => onChange({ ...value, ar: e.target.value })} />
    </fieldset>
  );
}

export function ImageUploader({ images, onChange, max = 10 }: { images: string[]; onChange: (urls: string[]) => void; max?: number }) {
  const { t } = useTranslation();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap gap-3">
      {images.map((url, i) => (
        <div key={url + i} className="group relative size-24 overflow-hidden rounded-md border border-line bg-mist">
          <img src={url} alt="" className="size-full object-cover" />
          <button type="button" onClick={() => onChange(images.filter((_, n) => n !== i))} className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-ink/80 text-white" aria-label={t('common.remove')}>
            <X className="size-3.5" />
          </button>
          {i === 0 && <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-0.5 text-center text-[10px] text-white">1</span>}
        </div>
      ))}
      {images.length < max && (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="focus-ring grid size-24 place-items-center rounded-md border border-dashed border-muted/50 text-muted hover:border-navy hover:text-navy"
        >
          {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
          <span className="sr-only">{t('admin.products.upload')}</span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            const { url } = await api.upload(f);
            onChange([...images, url]);
          } catch (err) {
            toast(err instanceof ApiError ? err.message : t('common.errorBody'), 'error');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn('flex cursor-pointer items-center justify-between gap-4 py-2 text-sm', disabled && 'cursor-not-allowed opacity-50')}>
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-teal' : 'bg-line')}
      >
        <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'start-[22px]' : 'start-0.5')} />
      </button>
    </label>
  );
}

/** Time-of-day picker for business-day minutes; values ≥ 1440 mean "next day". */
export function MinuteSelect({ value, onChange, label, from = 0, to = 2880 }: { value: number; onChange: (m: number) => void; label: string; from?: number; to?: number }) {
  const { t } = useTranslation();
  const opts = [];
  for (let m = from; m <= to; m += 60) opts.push(m);
  return (
    <label className="flex flex-col gap-1 text-[12px] text-muted">
      {label}
      <select className="input-base h-10 text-sm" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {opts.map((m) => (
          <option key={m} value={m}>
            {String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:00 {m >= 1440 ? t('admin.courts.nextDay') : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
