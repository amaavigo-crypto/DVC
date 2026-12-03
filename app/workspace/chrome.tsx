'use client';

import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { Fragment, type ComponentType, type ReactNode } from 'react';

/**
 * The shared page look, ported from the HR portal (src/components/common/pageChrome.tsx): hero card, pastel number cards,
 * tabs, quiet tables, chips and paging. Every DVC screen uses these so the whole app reads the same.
 */
type Icon = ComponentType<{ className?: string; size?: number }>;
export type Tone = 'violet' | 'green' | 'blue' | 'amber' | 'rose';

export function PageHeader({ icon: I = FileText, title, subtitle, actions, badge }: { icon?: Icon; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; badge?: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
    <div className="flex min-w-0 items-center gap-4">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-violet-100 bg-violet-50 text-[#6d4cf0] shadow-[0_1px_2px_rgba(109,76,240,0.08)]"><I className="h-6 w-6"/></span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h1 className="!text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>{badge}</div>
        {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>;
}

/** Big header card: title, small badge, a line of text, the document illustration and the main actions. */
export function HeroCard({ icon: I = FileText, title, badge, subtitle, actions }: { icon?: Icon; title: ReactNode; badge?: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return <div className="relative flex flex-col gap-5 overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-r from-white via-white to-violet-50 p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] lg:flex-row lg:items-center lg:justify-between">
    <div className="relative z-10 min-w-0 max-w-2xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="!text-3xl !leading-tight font-extrabold tracking-tight text-slate-900">{title}</h1>
        {badge && <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-700">{badge}</span>}
      </div>
      {subtitle && <p className="mt-2 text-sm text-slate-600">{subtitle}</p>}
    </div>
    <div className="relative z-10 flex flex-wrap items-center gap-3 lg:ml-auto">
      <div className="relative hidden h-28 w-36 shrink-0 xl:block">
        <svg aria-hidden="true" viewBox="0 0 150 120" className="h-full w-full">
          <g transform="rotate(-8 60 60)">
            <rect x="20" y="14" width="78" height="96" rx="9" fill="#ede9fe" stroke="#ddd6fe"/>
            <rect x="30" y="26" width="58" height="9" rx="4" fill="#c4b5fd" opacity=".7"/>
            <rect x="30" y="44" width="58" height="5" rx="2.5" fill="#c4b5fd" opacity=".55"/>
            <rect x="30" y="56" width="46" height="5" rx="2.5" fill="#c4b5fd" opacity=".55"/>
            <rect x="30" y="68" width="52" height="5" rx="2.5" fill="#c4b5fd" opacity=".55"/>
          </g>
          <circle cx="104" cy="82" r="22" fill="#6d4cf0"/>
        </svg>
        <span className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-white" style={{ left: '69.3%', top: '68.3%' }}><I className="h-6 w-6"/></span>
      </div>
      {actions}
    </div>
  </div>;
}

const TONES: Record<Tone, { card: string; circle: string }> = {
  violet: { card: 'bg-gradient-to-br from-violet-50 to-white border-violet-100', circle: 'bg-violet-100 text-violet-600' },
  green: { card: 'bg-gradient-to-br from-emerald-50 to-white border-emerald-100', circle: 'bg-emerald-100 text-emerald-600' },
  amber: { card: 'bg-gradient-to-br from-brand-50 to-white border-brand-100', circle: 'bg-brand-100 text-brand-500' },
  rose: { card: 'bg-gradient-to-br from-rose-50 to-white border-rose-100', circle: 'bg-rose-100 text-rose-500' },
  blue: { card: 'bg-gradient-to-br from-sky-50 to-white border-sky-100', circle: 'bg-sky-100 text-sky-600' },
};

/** A number with an icon in a soft circle: label on top, big value, optional line underneath. */
export function KpiCard({ icon: I = FileText, label, value, hint, tone = 'violet', onClick }: { icon?: Icon; label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; onClick?: () => void }) {
  const t = TONES[tone];
  const body = <>
    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${t.circle}`}><I className="h-5 w-5"/></span>
    <span className="min-w-0 text-left">
      <span className="block truncate text-[13px] font-semibold text-slate-600">{label}</span>
      <span className="block text-3xl font-extrabold leading-tight text-slate-900">{value}</span>
      {hint && <span className="block truncate text-xs text-slate-500">{hint}</span>}
    </span>
  </>;
  const cls = `flex items-center gap-4 rounded-2xl border px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${t.card}`;
  return onClick ? <button type="button" onClick={onClick} className={`${cls} w-full cursor-pointer transition-shadow hover:shadow-md`}>{body}</button> : <div className={cls}>{body}</div>;
}

export function KpiGrid({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 }) {
  return <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${cols === 5 ? 'lg:grid-cols-5' : cols === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>{children}</div>;
}

/** Tabs with a violet underline under the open one and an optional count bubble. */
export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: { value: T; label: ReactNode; badge?: number }[] }) {
  return <div role="tablist" className="flex items-center gap-6 overflow-x-auto border-b border-slate-200">
    {options.map((option) => {
      const on = option.value === value;
      return <button key={option.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(option.value)}
        className={`relative flex items-center gap-2 whitespace-nowrap py-3 text-sm font-bold ${on ? 'text-[#6d4cf0]' : 'text-slate-700 hover:text-slate-900'}`}>
        {option.label}
        {!!option.badge && <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#6d4cf0] px-1.5 text-[11px] font-bold text-white">{option.badge}</span>}
        {on && <span className="absolute -bottom-px left-0 right-0 h-0.5 rounded-full bg-[#6d4cf0]"/>}
      </button>;
    })}
  </div>;
}

/** The small pill toggle used inside cards (for example "Employee roster view / Policy matrix view"). */
export function PillTabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: ReactNode; icon?: Icon; badge?: number }[]; label?: string }) {
  return <div role="tablist" aria-label={label} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
    {options.map(({ value: key, label: text, icon: I, badge }) => {
      const on = key === value;
      return <button key={key} type="button" role="tab" aria-selected={on} onClick={() => onChange(key)}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${on ? 'bg-[#6d4cf0] text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
        {I && <I className="h-3.5 w-3.5"/>}{text}{!!badge && <span className={`flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] ${on ? 'bg-white/25 text-white' : 'bg-violet-100 text-violet-700'}`}>{badge}</span>}
      </button>;
    })}
  </div>;
}

/** A soft tinted pill for versions, statuses and categories. */
export function Chip({ tone = 'slate', children }: { tone?: Tone | 'slate'; children: ReactNode }) {
  const c = { violet: 'bg-violet-100 text-violet-700', green: 'bg-emerald-100 text-emerald-700', amber: 'bg-brand-100 text-brand-700', rose: 'bg-rose-100 text-rose-700', blue: 'bg-sky-100 text-sky-700', slate: 'bg-slate-100 text-slate-700' }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${c}`}>{children}</span>;
}

/** The purple monospace chip used for document ids (for example AMA-HR-POL-013). */
export function IdChip({ children }: { children: ReactNode }) {
  return <span className="inline-block whitespace-nowrap rounded-md border border-violet-100 bg-violet-50 px-2 py-1 font-mono text-[11px] font-bold tracking-tight text-violet-700">{children}</span>;
}

export function Progress({ value, tone = 'violet', label }: { value: number; tone?: Tone; label?: ReactNode }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const fill = { violet: 'bg-[#6d4cf0]', green: 'bg-emerald-500', blue: 'bg-sky-500', amber: 'bg-amber-500', rose: 'bg-rose-500' }[tone];
  return <div className="flex min-w-28 items-center gap-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${fill}`} style={{ width: `${pct}%` }}/></span>
    <b className="text-xs font-bold text-slate-700">{label ?? `${pct}%`}</b>
  </div>;
}

export const Pagination = ({ page, pageSize, total, onPage, noun = 'items' }: { page: number; pageSize: number; total: number; onPage: (page: number) => void; noun?: string }) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  const btn = 'flex h-8 min-w-[2rem] items-center justify-center rounded-lg border px-2 text-sm font-bold disabled:cursor-default disabled:opacity-40';
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
    <span>Showing {(page - 1) * pageSize + 1} – {Math.min(total, page * pageSize)} of {total} {noun}</span>
    <div className="flex items-center gap-1.5">
      <button type="button" className={`${btn} border-slate-200 bg-white text-slate-600`} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4"/></button>
      {nums.map((n, i) => <Fragment key={n}>
        {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-slate-400">…</span>}
        <button type="button" className={`${btn} ${n === page ? 'border-[#6d4cf0] bg-[#6d4cf0] text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>
      </Fragment>)}
      <button type="button" className={`${btn} border-slate-200 bg-white text-slate-600`} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4"/></button>
    </div>
  </div>;
};

/** Class names for a table in the shared look: tinted header, quiet dividers, roomy rows. */
export const tbl = {
  wrap: 'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]',
  scroll: 'overflow-x-auto',
  table: 'w-full border-collapse text-left text-sm',
  headRow: 'bg-violet-50/60 text-xs font-bold text-slate-700',
  th: 'whitespace-nowrap px-4 py-3.5',
  body: 'divide-y divide-slate-100',
  row: 'transition-colors hover:bg-slate-50/70',
  td: 'px-4 py-3.5 align-middle',
};

/** A labelled select / date field in the filter row (icon, label, bold value). */
export function FilterField({ icon: I, label, children }: { icon: Icon; label: string; children: ReactNode }) {
  return <label className="flex h-11 flex-row items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-normal text-slate-600 focus-within:border-[#6d4cf0]">
    <I className="h-4 w-4 text-slate-500"/><span className="whitespace-nowrap">{label}</span>{children}
  </label>;
}
export const filterCard = 'flex flex-col items-stretch gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] lg:flex-row lg:items-center';
export const searchInput = 'h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-[#6d4cf0] focus:outline-hidden focus:ring-2 focus:ring-[#6d4cf0]/25';
export const bareSelect = 'h-auto min-w-0 flex-1 appearance-none border-0 bg-transparent py-0 pl-1 pr-6 text-sm font-bold text-slate-900 outline-none focus:ring-0';

/** Round initials avatar used in tables. */
export function Avatar({ name, tone = 'violet' }: { name: string; tone?: 'violet' | 'slate' }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';
  return <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${tone === 'violet' ? 'bg-violet-100 text-violet-700' : 'bg-slate-100 text-slate-600'}`}>{initials}</span>;
}
