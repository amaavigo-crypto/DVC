'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

type Icon = ComponentType<{ size?: number }>;
export type Tone = 'violet' | 'green' | 'blue' | 'amber' | 'rose';

/** Large title card with a document illustration, used at the top of each main screen. */
export function HeroCard({ icon: Icon, title, badge, subtitle, actions }: { icon: Icon; title: ReactNode; badge?: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return <div className="hero-card">
    <div className="hero-copy">
      <div className="hero-title"><h1>{title}</h1>{badge && <span className="pill">{badge}</span>}</div>
      {subtitle && <p>{subtitle}</p>}
    </div>
    <div className="hero-side">
      <div className="hero-art" aria-hidden="true">
        <svg viewBox="0 0 150 120"><g transform="rotate(-8 60 60)"><rect x="20" y="14" width="78" height="96" rx="9" fill="#ede9fe" stroke="#ddd6fe"/>
          <rect x="30" y="26" width="58" height="9" rx="4" fill="#c4b5fd" opacity=".7"/><rect x="30" y="44" width="58" height="5" rx="2.5" fill="#c4b5fd" opacity=".55"/>
          <rect x="30" y="56" width="46" height="5" rx="2.5" fill="#c4b5fd" opacity=".55"/><rect x="30" y="68" width="52" height="5" rx="2.5" fill="#c4b5fd" opacity=".55"/></g>
          <circle cx="104" cy="82" r="22" fill="#5a43bd"/></svg>
        <span><Icon size={24}/></span>
      </div>
      {actions && <div className="inline-actions">{actions}</div>}
    </div>
  </div>;
}

export function KpiGrid({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 }) {
  return <div className={`kpi-grid cols-${cols}`}>{children}</div>;
}

export function KpiCard({ icon: Icon, label, value, hint, tone = 'violet', onClick }: { icon: Icon; label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; onClick?: () => void }) {
  const body = <><span className={`kpi-icon ${tone}`}><Icon size={20}/></span>
    <span className="kpi-text"><small>{label}</small><strong>{value}</strong>{hint && <em>{hint}</em>}</span></>;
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
  const numbers = Array.from({ length: pages }, (_, index) => index + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return <div className="pagination">
    <span>Showing {(page - 1) * pageSize + 1} – {Math.min(total, page * pageSize)} of {total} {noun}</span>
    <div>
      <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16}/></button>
      {numbers.map((n, index) => <span key={n} className="page-part">{index > 0 && n - numbers[index - 1] > 1 && <i>…</i>}
        <button type="button" aria-current={n === page ? 'page' : undefined} className={n === page ? 'on' : ''} onClick={() => onPage(n)}>{n}</button></span>)}
      <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight size={16}/></button>
    </div>
  </div>;
}
