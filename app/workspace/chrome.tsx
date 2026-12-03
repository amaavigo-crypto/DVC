'use client';

import type { ComponentType, ReactNode } from 'react';

type Icon = ComponentType<{ size?: number }>;
export type Tone = 'violet' | 'green' | 'blue' | 'amber' | 'rose';

/** Page title with an optional subtitle and actions, used at the top of each main screen. */
export function HeroCard({ title, subtitle, actions }: { icon?: Icon; title: ReactNode; badge?: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return <div className="page-heading">
    <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>;
}

export function KpiGrid({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 }) {
  return <div className={`kpi-grid cols-${cols}`}>{children}</div>;
}

export function KpiCard({ label, value, hint, tone = 'violet', onClick }: { icon?: Icon; label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; onClick?: () => void }) {
  const body = <span className="kpi-text"><small>{label}</small><strong>{value}</strong>{hint && <em>{hint}</em>}</span>;
  return onClick ? <button type="button" className={`kpi ${tone} clickable`} onClick={onClick}>{body}</button> : <div className={`kpi ${tone}`}>{body}</div>;
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: { value: T; label: ReactNode; badge?: number }[] }) {
  return <div role="tablist" className="tabs">
    {options.map((option) => <button key={option.value} type="button" role="tab" aria-selected={option.value === value} className={option.value === value ? 'on' : ''} onClick={() => onChange(option.value)}>
      {option.label}{!!option.badge && <span className="tab-count">{option.badge}</span>}</button>)}
  </div>;
}

export function Chip({ tone = 'slate', children }: { tone?: Tone | 'slate'; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{children}</span>;
}

export function Progress({ value, tone = 'violet' }: { value: number; tone?: Tone }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span className={tone} style={{ width: `${pct}%` }}/><b>{pct}%</b></div>;
}

export function Pagination({ page, pageSize, total, onPage, noun = 'items' }: { page: number; pageSize: number; total: number; onPage: (page: number) => void; noun?: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return <div className="pagination">
    <span>Showing {(page - 1) * pageSize + 1} – {Math.min(total, page * pageSize)} of {total} {noun}</span>
    <div>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  </div>;
}
