'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { states, type Person, type Role, type Status } from '@/lib/model';

export function Modal({ title, subtitle, close, children, wide }: { title: string; subtitle?: string; close: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); close(); }} className={`modal${wide ? ' wide' : ''}`}>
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
  ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(date)) : '—';
export const findPerson = (people: Person[], id: string) => people.find((p) => p._id === id)?.name || 'Former member';
export const short = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

export function InviteResult({ result }: { result: { sent?: boolean; link?: string; unavailable?: boolean } }) {
  const [copied, setCopied] = useState(false);
  return <div className={result.sent ? 'success' : 'notice'} role="status">
    {result.sent ? 'The invitation email was sent.' : result.link ? <>
      <p>The invitation email was unavailable. Share this password setup link privately with the recipient.</p>
      <label>Invitation link<input value={result.link} readOnly onFocus={(e) => e.currentTarget.select()}/></label>
      <button type="button" className="button secondary" onClick={() => navigator.clipboard.writeText(result.link!).then(() => setCopied(true)).catch(() => undefined)}>{copied ? 'Copied' : 'Copy link'}</button>
    </> : 'The account was created. The recipient can use Forgot password on the DVC sign-in page.'}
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
