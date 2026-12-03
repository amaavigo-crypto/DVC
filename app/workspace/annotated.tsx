'use client';
// Document viewer with comments anchored to selected passages (Word, text and Markdown).
// Highlights use the browser's CSS Highlight API, so the rendered document is never modified.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MessageSquarePlus } from 'lucide-react';
import { request } from '@/lib/client';
import { locate, makeAnchor, type Anchor } from '@/lib/anchor';
import { offsetOf, rangeAt, textNodes } from '@/lib/dom-text';
import type { Comment } from '@/lib/model';
import { dateLabel } from './ui';

type Registry = { set(name: string, value: unknown): void; delete(name: string): void };
const highlights = (): Registry | null => (typeof CSS !== 'undefined' && 'highlights' in CSS ? (CSS as unknown as { highlights: Registry }).highlights : null);

export function AnnotatedViewer({ versionId, name, kind, comments, canComment, onAdd, onResolve, busy }: {
  versionId: string; name: string; kind: 'word' | 'text'; comments: Comment[]; canComment: boolean; busy: boolean;
  onAdd: (anchor: Anchor, body: string) => Promise<void>; onResolve: (id: string, resolved: boolean) => Promise<void>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState('');
  const [pending, setPending] = useState<Anchor | null>(null);
  const [body, setBody] = useState('');
  const [active, setActive] = useState('');
  const [placed, setPlaced] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let cancelled = false;
    setReady(false); setFailed('');
    (async () => {
      try {
        const response = await request(`/api/files/${versionId}`);
        const blob = await response.blob();
        if (cancelled || !host.current) return;
        host.current.replaceChildren();
        if (kind === 'word') {
          const { renderAsync } = await import('docx-preview');
          await renderAsync(blob, host.current, undefined, { inWrapper: true, ignoreWidth: true, ignoreHeight: true, breakPages: false });
        } else {
          const pre = document.createElement('div');
          pre.className = 'whitespace-pre-wrap break-words p-5 text-sm leading-relaxed text-slate-800';
          pre.textContent = await blob.text();
          host.current.append(pre);
        }
        if (!cancelled) setReady(true);
      } catch { if (!cancelled) setFailed('This document could not be opened. Download it instead.'); }
    })();
    return () => { cancelled = true; };
  }, [versionId, kind]);

  const anchored = useMemo(() => comments.filter((item) => item.anchor), [comments]);

  // Paint highlights for every open comment; remember which ones could still be found in the text.
  useLayoutEffect(() => {
    const registry = highlights();
    if (!ready || !host.current) return;
    const { nodes, full } = textNodes(host.current);
    const found: Record<string, boolean> = {};
    const normal: Range[] = [];
    const current: Range[] = [];
    for (const item of anchored) {
      const at = item.anchor && locate(full, item.anchor);
      found[item._id] = !!at;
      const range = at && rangeAt(nodes, at.start, at.end);
      if (range && !item.resolved) (item._id === active ? current : normal).push(range);
    }
    setPlaced((previous) => (JSON.stringify(previous) === JSON.stringify(found) ? previous : found));
    if (registry) {
      const Highlight = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
      if (Highlight) { registry.set('dvc-comment', new Highlight(...normal)); registry.set('dvc-comment-active', new Highlight(...current)); }
    }
    return () => { registry?.delete('dvc-comment'); registry?.delete('dvc-comment-active'); };
  }, [ready, anchored, active]);

  const select = useCallback(() => {
    if (!canComment || !host.current) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!host.current.contains(range.commonAncestorContainer)) return;
    const { nodes, full } = textNodes(host.current);
    const anchor = makeAnchor(full, offsetOf(nodes, range.startContainer, range.startOffset), offsetOf(nodes, range.endContainer, range.endOffset));
    if (anchor) { setPending(anchor); setProblem(''); } else setProblem('Select a shorter passage (up to 500 characters).');
  }, [canComment]);

  function jump(item: Comment) {
    setActive(item._id);
    if (!host.current || !item.anchor) return;
    const { nodes, full } = textNodes(host.current);
    const at = locate(full, item.anchor);
    const range = at && rangeAt(nodes, at.start, at.end);
    (range?.startContainer.parentElement || null)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function post(event: React.FormEvent) {
    event.preventDefault();
    if (!pending) return;
    setSaving(true); setProblem('');
    try { await onAdd(pending, body); setPending(null); setBody(''); window.getSelection()?.removeAllRanges(); }
    catch (error) { setProblem(error instanceof Error ? error.message : 'The comment could not be saved.'); }
    finally { setSaving(false); }
  }

  return <div className="grid grid-cols-1 gap-4 text-left lg:grid-cols-[minmax(0,1fr)_300px]">
    <div>
      {canComment && <div className="mb-3 flex items-start space-x-2 rounded-xl border border-brand-200 bg-brand-50/80 p-3 text-xs text-slate-800">
        <MessageSquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-[#6050D0]" />
        <span><b>Inline comments:</b> select any passage with your mouse to attach a comment to it. The author sees the highlight next to your note.</span></div>}
      {failed ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">{failed}</div>
        : !ready && <div className="py-12 text-center text-xs text-slate-500"><Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-[#6050D0]" />Opening {name}…</div>}
      <div ref={host} onMouseUp={select} onKeyUp={select} aria-label={`${name} with comments`}
        className="max-h-[65vh] overflow-auto rounded-2xl border border-slate-200 bg-white" style={{ display: failed ? 'none' : undefined }} />
    </div>
    <aside className="space-y-3" aria-label="Comments on passages">
      <h4 className="m-0 text-xs font-black uppercase tracking-wider text-slate-600">Comments on passages ({anchored.length})</h4>
      {pending && <form onSubmit={post} className="space-y-2 rounded-2xl border border-[#6050D0]/40 bg-white p-3 shadow-sm">
        <blockquote className="m-0 max-h-24 overflow-auto rounded-lg border-l-4 border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs italic text-slate-700">“{pending.quote}”</blockquote>
        <textarea required rows={3} maxLength={3000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="What should change here?"
          className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
        {problem && <div role="alert" className="text-xs font-medium text-rose-700">{problem}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700" onClick={() => { setPending(null); setBody(''); setProblem(''); }}>Cancel</button>
          <button className="rounded-lg bg-[#6050D0] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60" disabled={saving || busy || !body.trim()}>{saving ? 'Saving…' : 'Add comment'}</button>
        </div>
      </form>}
      {!pending && problem && <div role="alert" className="text-xs font-medium text-rose-700">{problem}</div>}
      {anchored.length === 0 && !pending && <p className="m-0 rounded-xl bg-white p-3 text-xs text-slate-500">No comments on passages yet.</p>}
      {anchored.map((item) => <article key={item._id} className={`rounded-2xl border p-3 text-xs ${item.resolved ? 'border-slate-200 bg-slate-50 opacity-70' : active === item._id ? 'border-[#6050D0] bg-brand-50/60' : 'border-slate-200 bg-white'}`}>
        <button type="button" onClick={() => jump(item)} className="mb-1.5 block w-full cursor-pointer rounded-lg border-0 border-l-4 border-amber-300 bg-amber-50 px-2 py-1 text-left text-[11px] italic text-slate-700">
          “{item.anchor!.quote.length > 140 ? `${item.anchor!.quote.slice(0, 140)}…` : item.anchor!.quote}”</button>
        <p className="m-0 whitespace-pre-wrap text-slate-800">{item.body}</p>
        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
          <span>{item.authorName} · {dateLabel(item.at)}</span>
          {item.resolved && <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Resolved</span>}
        </div>
        {placed[item._id] === false && <p className="m-0 mt-1 flex items-center gap-1 text-[10px] font-medium text-amber-700"><AlertTriangle className="h-3 w-3" /> This passage could not be found in the document.</p>}
        {canComment && <button type="button" disabled={busy} className="mt-1.5 cursor-pointer border-0 bg-transparent p-0 text-[11px] font-bold text-[#6050D0] disabled:opacity-50"
          onClick={() => void onResolve(item._id, !item.resolved)}>{item.resolved ? 'Reopen' : 'Mark resolved'}</button>}
      </article>)}
    </aside>
  </div>;
}
