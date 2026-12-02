'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { states, type Person, type Role, type Status } from '@/lib/model';

export function Modal({ title, subtitle, close, children }: { title: string; subtitle?: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); close(); }} className="modal">
    <div className="modal-head"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
    <button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>
    <div className="modal-content">{children}</div>
  </dialog>;
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge ${status.toLowerCase()}`}>{states[status]}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

export const labels: Record<Role, string> = { admin: 'Company Admin', author: 'Author', reviewer: 'Reviewer', publisher: 'Publisher', reader: 'Reader' };
export const dateLabel = (date: string) => date
  ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(date)) : '—';
export const findPerson = (people: Person[], id: string) => people.find((p) => p._id === id)?.name || 'Former member';
export const short = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

export function InviteResult({ result }: { result: { sent?: boolean } }) {
  return <div className={result.sent ? 'success' : 'notice'} role="status">
    {result.sent ? 'Clerk sent the invitation email.' : 'Clerk could not send the invitation. Use Resend invitation to try again.'}
  </div>;
}

export function exportCsv(name: string, rows: (string | number)[][]) {
  const quote = (value: string | number) => {
    const str = String(value);
    return `"${(/^[\s]*[=+@-]/.test(str) ? "'" + str : str).replaceAll('"', '""')}"`;
  };
  const blob = new Blob([rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
