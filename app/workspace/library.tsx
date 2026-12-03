'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Archive, CheckCircle2, Download, FileText, MessageSquare, PenLine, Plus, Search, ShieldCheck, UploadCloud } from 'lucide-react';
import { command, request, upload } from '@/lib/client';
import { audience, categories, can, nextStatus, states, workflow, type DocumentRecord, type Version, type WorkflowAction, type WorkspaceData } from '@/lib/model';
import { Chip, Pagination, Tabs } from './chrome';
import { dateLabel, Empty, findPerson, Modal, StatusBadge } from './ui';
import { documentFileTypes, type LibraryFile } from '@/lib/library-model';
import { LibraryPicker } from './file-library';
import { ReviewPanel } from './review';
import { AnnotatedViewer } from './annotated';
import { anchorable, type Anchor } from '@/lib/anchor';

export type Act = <T = Record<string, unknown>>(action: string, data?: Record<string, unknown>) => Promise<T>;

const actionLabels: Record<WorkflowAction, string> = {
  submit: 'Submit for review', approve: 'Approve', revise: 'Request revision', reject: 'Reject',
  publish: 'Publish', withdraw: 'Withdraw', expire: 'Mark expired', archiveVersion: 'Archive version',
};

const fileTag = (name: string) => /\.pdf$/i.test(name) ? 'PDF' : /\.docx?$/i.test(name) ? 'DOC' : (name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase();
const field = 'h-10 rounded-lg border border-gray-300 bg-white pl-3.5 pr-9 text-sm text-gray-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100';
const pageSize = 8;

export function Library({ data, open }: { data: WorkspaceData; open: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [owner, setOwner] = useState('');
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState('');
  const lookup = new Map(data.versions.map((version) => [version._id, version]));
  const today = new Date().toISOString().slice(0, 10);
  const matching = data.documents.flatMap((doc) => {
    const version = lookup.get(doc.latestId) || (doc.publishedId ? lookup.get(doc.publishedId) : undefined);
    if (doc.archived !== archived || !(!category || doc.category === category) || (owner && doc.ownerId !== owner) ||
        (status && version && version.status !== status) ||
        !`${doc.title} ${doc.code} ${doc.description}`.toLowerCase().includes(query.trim().toLowerCase())) return [];
    return [{ doc, version }];
  });
  const reset = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };
  const visible = matching.slice((page - 1) * pageSize, page * pageSize);
  const current = matching.find(({ doc }) => doc._id === picked) || visible[0];
  const ownerName = (id: string) => findPerson(data.people, id);
  const staff = can(data.person, 'doc.create', 'doc.review', 'doc.publish');
  const openComments = current?.version ? data.comments.filter((item) => item.versionId === current.version?._id && !item.resolved).length : 0;
  const owners = [...new Set(data.documents.map((doc) => doc.ownerId))];

  return <section className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center gap-2.5">
      <label className="flex h-10 max-w-[420px] min-w-[280px] flex-1 items-center font-normal gap-2.5 rounded-lg border border-gray-300 bg-white px-3.5 text-gray-500 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100"><Search size={16}/>
        <input className="w-full border-0 bg-transparent p-0 text-sm text-gray-900 outline-none placeholder:text-gray-500" aria-label="Search documents" placeholder="Search by title or code" value={query} onChange={(e) => reset(setQuery)(e.target.value)}/></label>
      <select className={`${field} w-auto`} aria-label="Category" value={category} onChange={(e) => reset(setCategory)(e.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
      <select className={`${field} w-auto`} aria-label="Status" value={status} onChange={(e) => reset(setStatus)(e.target.value)}><option value="">All statuses</option>{Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <select className={`${field} w-auto`} aria-label="Owner" value={owner} onChange={(e) => reset(setOwner)(e.target.value)}><option value="">Owner</option>{owners.map((id) => <option key={id} value={id}>{ownerName(id)}</option>)}</select>
      {can(data.person, 'doc.archive') && <label className="flex items-center gap-2 text-sm font-medium text-gray-700"><input type="checkbox" className="h-4 w-4" checked={archived} onChange={(e) => reset(setArchived)(e.target.checked)}/> Archived</label>}
    </div>
    {matching.length ? <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-[999_1_560px] overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-[minmax(220px,3fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 rounded-t-xl border-b border-gray-200 bg-gray-50 px-5 py-3 text-xs font-semibold text-gray-500"><span>Document</span><span>Owner</span><span>Status</span><span>Version</span><span>Review due</span><span>Updated</span></div>
          {visible.map(({ doc, version }) => <div key={doc._id} className={`grid grid-cols-[minmax(220px,3fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,.6fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 border-b border-gray-100 px-5 py-3 text-[13px] ${current?.doc._id === doc._id ? 'bg-brand-tint' : 'hover:bg-gray-50'}`} onDoubleClick={() => open(doc._id)}>
            <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => setPicked(doc._id)} aria-pressed={current?.doc._id === doc._id}>
              <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[10px] font-bold text-gray-600">{version ? fileTag(version.fileName) : 'DOC'}</span>
              <span className="min-w-0"><strong className="block truncate text-sm text-gray-900">{doc.title}</strong><span className="text-xs text-gray-500">{doc.code} · {doc.category}</span></span></button>
            <span className="text-gray-700">{ownerName(doc.ownerId)}</span>
            <span>{version && <StatusBadge status={version.status}/>}</span>
            <span>{version ? `v${version.number}` : '—'}</span>
            <span className={version?.reviewDueOn && version.reviewDueOn < today ? 'text-red-700' : 'text-gray-700'}>{version?.reviewDueOn ? dateLabel(version.reviewDueOn) : 'Not set'}</span>
            <span className="text-gray-500">{dateLabel(version ? version.createdAt : doc.createdAt)}</span>
          </div>)}
          <Pagination page={page} pageSize={pageSize} total={matching.length} onPage={setPage} noun="documents"/>
        </div>
      </div>
      {current && <aside aria-label="Document details" className="box-border flex max-w-[330px] min-w-[280px] flex-[1_1_280px] flex-col gap-3.5 rounded-xl border border-gray-200 bg-white p-5">
        <div><strong className="block text-base text-gray-900">{current.doc.title}</strong><span className="text-xs text-gray-500">{current.doc.code} · {current.doc.category}{current.version ? ` · v${current.version.number}` : ''}</span></div>
        <div className="flex flex-wrap gap-1.5">{current.version && <StatusBadge status={current.version.status}/>}
          {current.version?.stamped && <Chip tone="violet">Controlled copy</Chip>}{current.doc.acknowledge && <Chip>Acknowledgement required</Chip>}</div>
        <button type="button" className="button primary" onClick={() => open(current.doc._id)}>Open document</button>
        <dl className="m-0 space-y-0.5 border-t border-gray-100 pt-3 text-[13px] leading-[1.9] text-gray-600">
          <div className="flex justify-between"><dt>Owner</dt><dd className="m-0 text-gray-900">{ownerName(current.doc.ownerId)}</dd></div>
          {current.version?.effectiveOn && <div className="flex justify-between"><dt>Effective</dt><dd className="m-0 text-gray-900">{dateLabel(current.version.effectiveOn)}</dd></div>}
          {current.version?.reviewDueOn && <div className="flex justify-between"><dt>Review due</dt><dd className="m-0 text-gray-900">{dateLabel(current.version.reviewDueOn)}</dd></div>}
          {staff && <div className="flex justify-between"><dt>Open comments</dt><dd className="m-0 text-gray-900">{openComments}</dd></div>}
        </dl>
      </aside>}
    </div> : <Empty title={data.documents.length ? 'No matching documents' : 'No documents yet'}>{data.documents.length ? 'Try a different search or filter.' : 'Documents available to you will appear here.'}</Empty>}
  </section>;
}

export function UploadDialog({ data, document, source, close, saved }: {
  data: WorkspaceData; document?: DocumentRecord; source?: LibraryFile; close: () => void; saved: (result: { documentId: string; versionId: string }) => void;
}) {
  const [selected, setSelected] = useState(source);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('file');
    if (!selected && (!(file instanceof File) || !file.size)) { setError('Choose a file to upload.'); return; }
    form.delete('file');
    setBusy(true); setError('');
    try {
      const details = { ...Object.fromEntries(form), documentId: document?._id, acknowledge: form.has('acknowledge') };
      const result = selected
        ? await command<{ documentId: string; versionId: string }>('useLibraryFile', { ...details, libraryFileId: selected._id })
        : await upload(file as File, details);
      saved(result);
    } catch (error) { setError(error instanceof Error ? error.message : 'Upload failed.'); }
    finally { setBusy(false); }
  }

  return <>
  <Modal title={document ? 'Upload new revision' : 'New document'} subtitle={document?.title} close={() => { if (!busy) close(); }}>
    <form className="flow" onSubmit={submit}>
      {!document ? <>
        <label>Title<input name="title" required maxLength={160} placeholder="Travel and expense policy" defaultValue={source?.name.replace(/\.[^.]+$/, '').slice(0, 160)}/></label>
        <div className="form-grid"><label>Document code<input name="code" required maxLength={70} placeholder="POL-001"/></label>
        <label>Category<select name="category">{categories.map((item) => <option key={item}>{item}</option>)}</select></label></div>
        <label>Who can read the published document<select name="departmentId"><option value="">Everyone in this company</option>{data.departments.map((dep) => <option value={dep._id} key={dep._id}>{dep.name}</option>)}</select></label>
        <label>Description<textarea name="description" maxLength={2000} rows={2}/></label>
        <label className="check"><input type="checkbox" name="acknowledge"/> Require acknowledgement when published</label>
      </> : <label>Revision type<select name="kind"><option value="minor">Minor revision</option><option value="major">Major revision</option></select></label>}
      <div className="upload-box flow">
        {selected ? <div className="small-head"><div><strong>{selected.name}</strong><p>Selected from Library</p></div>
          <button type="button" className="text-button" disabled={busy} onClick={() => setSelected(undefined)}>Clear selection</button></div> :
          <label><UploadCloud size={22}/> Original file<input type="file" name="file" required accept={documentFileTypes}/></label>}
        <div><button type="button" className="button secondary" disabled={busy} onClick={() => setPicking(true)}>Select from Library</button></div>
      </div>
      <div className="form-grid"><label>Effective date<input type="date" name="effectiveOn"/></label><label>Review due date<input type="date" name="reviewDueOn"/></label></div>
      <label>Change summary<textarea name="summary" rows={2} maxLength={2000}/></label>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="form-actions"><button type="button" className="button secondary" onClick={close} disabled={busy}>Cancel</button>
      <button className="button primary" disabled={busy}>{busy ? 'Saving draft…' : 'Save draft'}</button></div>
    </form>
  </Modal>
  {picking && <LibraryPicker close={() => setPicking(false)} choose={(file) => { setSelected(file); setPicking(false); setError(''); }}/>}
  </>;
}

function WordPreview({ url, onError }: { url: string; onError: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const failed = useRef(onError);
  failed.current = onError; // the parent re-renders often; do not re-render the document each time
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ renderAsync }, blob] = await Promise.all([import('docx-preview'), fetch(url).then((r) => r.blob())]);
        if (!cancelled && host.current) await renderAsync(blob, host.current, undefined, { inWrapper: true, ignoreWidth: true, ignoreHeight: true, breakPages: false });
      } catch { if (!cancelled) failed.current(); }
    })();
    return () => { cancelled = true; };
  }, [url]);
  return <div ref={host} className="docx-frame" aria-label="Word document preview"/>;
}

const wordMime = (version: Version) => version.fileName.toLowerCase().endsWith('.docx');

export function DocumentDetail({ data, doc, initialVersionId, close, revision, edit, act, refresh }: {
  data: WorkspaceData; doc: DocumentRecord; initialVersionId?: string; close: () => void; revision: () => void; edit: (versionId: string) => void; act: Act; refresh: () => Promise<void>;
}) {
  const versions = data.versions.filter((version) => version.documentId === doc._id);
  const first = versions[0];
  const [chosen, setChosen] = useState(initialVersionId || first?._id || '');
  const version = versions.find((v) => v._id === chosen) || first;
  const [tab, setTab] = useState<'overview' | 'versions' | 'review' | 'comments' | 'activity'>('overview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [action, setAction] = useState<WorkflowAction | ''>('');
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [compareId, setCompareId] = useState('');
  const [changes, setChanges] = useState<{ text: string; kind: string }[] | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string; mime: string; word: boolean } | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const mine = data.person;
  const canRevise = !doc.archived && can(mine, 'doc.create') && (can(mine, 'doc.archive') || doc.ownerId === mine._id);
  const staff = can(mine, 'doc.create', 'doc.review', 'doc.publish');
  const thread = version ? data.comments.filter((item) => item.versionId === version._id) : [];
  const unresolved = thread.filter((item) => !item.resolved).length;
  const earlierOpen = version ? data.comments.filter((item) => !item.resolved && item.documentId === doc._id && (versions.find((v) => v._id === item.versionId)?.sequence ?? Infinity) < version.sequence) : [];
  const activity = data.audit.filter((event) => event.target === doc.code);

  function select(next: string) { setChosen(next); setAction(''); setNote(''); setChanges(null); setPreview(null); setCompareId(''); setError(''); }
  async function run(job: () => Promise<unknown>, reload = true) {
    setBusy(true); setError('');
    try { await job(); if (reload) await refresh(); }
    catch (error) { setError(error instanceof Error ? error.message : 'This action failed.'); }
    finally { setBusy(false); }
  }
  async function file(view: boolean, v: Version, original = false) {
    const response = await request(`/api/files/${v._id}${original ? '?original=1' : ''}`);
    const url = URL.createObjectURL(await response.blob());
    if (view) { setPreview({ url, name: v.fileName, mime: v.mime, word: wordMime(v) }); return; }
    const anchor = window.document.createElement('a');
    anchor.href = url; anchor.download = original || !v.stamped ? v.fileName : v.fileName.replace(/(\.[^.]+)?$/, ' (controlled copy)$1'); anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const visibleActions = version ? (Object.keys(workflow) as WorkflowAction[]).filter((key) =>
    nextStatus(mine, doc, version, key) && (key !== 'publish' || version._id === doc.latestId)) : [];
  const acknowledged = version && data.acknowledgements.some((ack) => ack.versionId === version._id && ack.userId === mine._id);
  const mayAcknowledge = version && !doc.archived && doc.acknowledge && version.status === 'PUBLISHED' && doc.publishedId === version._id && audience(mine, doc);
  const canPreview = version && (/^(application\/pdf$|video\/|text\/)/.test(version.mime) || wordMime(version));

  return <Modal wide={tab === 'review'} title={doc.title} subtitle={`${doc.code} · ${doc.category}${doc.archived ? ' · Archived' : ''}`} close={() => { if (!busy) close(); }}>
    <div className="flow">
      <div className="tabs in-modal" role="tablist">
        {([['overview', 'Overview'], ['versions', `Versions (${versions.length})`], ...(staff && version ? [['review', 'Review & compare']] : []), ...(staff ? [['comments', `Comments${unresolved ? ` (${unresolved})` : ''}`]] : []), ...(activity.length ? [['activity', 'Activity']] : [])] as [typeof tab, string][]).map(([key, label]) =>
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}
      </div>

      {tab === 'overview' && <>
        {doc.description && <p>{doc.description}</p>}
        <div className="form-actions split">
          {canRevise && <button className="button secondary" disabled={busy} onClick={revision}><Plus size={16}/> New revision</button>}
          {canRevise && version?.editable && <button className="button secondary" disabled={busy} onClick={() => edit(version._id)}><PenLine size={16}/> Edit v{version.number} as new revision</button>}
          {can(mine, 'doc.archive') && <button className="button secondary" disabled={busy} onClick={() => run(() => act('archiveDocument', { documentId: doc._id, archived: !doc.archived }))}><Archive size={16}/> {doc.archived ? 'Restore document' : 'Archive document'}</button>}
        </div>
        {version && <>
          <div className="version-box">
            <div className="small-head"><div><strong>{version.fileName}</strong><p>v{version.number} · {findPerson(data.people, version.authorId)}</p></div><StatusBadge status={version.status}/></div>
            <div className="inline-actions">{version.stamped && <Chip tone="green"><ShieldCheck size={13}/> Controlled copy</Chip>}{doc.acknowledge && <Chip tone="blue">Acknowledgement required</Chip>}
              {version.effectiveOn && <Chip>Effective {dateLabel(version.effectiveOn)}</Chip>}{version.reviewDueOn && <Chip>Review due {dateLabel(version.reviewDueOn)}</Chip>}</div>
            {version.summary && <p><strong>Changes </strong>{version.summary}</p>}
            {version.reviewNote && <p><strong>Reviewer comments </strong>{version.reviewNote}</p>}
            <div className="form-actions split"><button className="button secondary" disabled={busy} onClick={() => run(() => file(false, version), false)}><Download size={16}/> {version.stamped ? 'Download controlled copy' : 'Download'}</button>
              {version.stamped && staff && <button className="button secondary" disabled={busy} onClick={() => run(() => file(false, version, true), false)}>Download original</button>}
              {canPreview && <button className="button secondary" disabled={busy} onClick={() => run(() => file(true, version), false)}>Open preview</button>}</div>
          </div>
          {preview && <div className="flow"><div className="small-head"><strong>{preview.name}</strong><button className="text-button" onClick={() => setPreview(null)}>Close preview</button></div>
            {preview.word ? <WordPreview url={preview.url} onError={() => { setPreview(null); setError('This Word file could not be previewed. Download it instead.'); }}/>
              : preview.mime.startsWith('video/') ? <video src={preview.url} controls className="file-preview"/> : <iframe src={preview.url} sandbox="" title={preview.name} className="file-preview"/>}</div>}
          {mayAcknowledge && (acknowledged ? <div className="success"><CheckCircle2 size={15} style={{ verticalAlign: '-3px' }}/> You acknowledged this version.</div> :
            <button className="button primary" disabled={busy} onClick={() => run(() => act('acknowledge', { versionId: version._id }))}>Acknowledge version</button>)}
          {visibleActions.length > 0 && <div className="form-actions split">{visibleActions.map((step) => <button key={step} className="button secondary" disabled={busy}
            onClick={() => { setAction(step); setNote(''); }}>{actionLabels[step]}</button>)}</div>}
          {action && <form className="flow version-box" onSubmit={(e) => {
            e.preventDefault();
            void run(async () => { await act(action, { versionId: version._id, note }); setAction(''); setNote(''); });
          }}>{action === 'approve' && unresolved > 0 && <div className="notice">{unresolved} comment{unresolved === 1 ? ' is' : 's are'} still unresolved on this version.</div>}
            <label>{actionLabels[action]} · Comments<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={3000}
            required={action === 'reject' || action === 'revise'}/></label><div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setAction('')}>Cancel</button>
            <button className="button primary" disabled={busy}>Confirm</button></div></form>}
        </>}
      </>}

      {tab === 'versions' && <>
        <ul className="timeline">{versions.map((v) => <li key={v._id}>
          <div className="small-head"><button className="text-button" onClick={() => { select(v._id); setTab('overview'); }}>v{v.number} · {v.fileName}</button><StatusBadge status={v.status}/></div>
          <small>{findPerson(data.people, v.authorId)} · {dateLabel(v.createdAt)}{v.summary ? ` · ${v.summary}` : ''}</small></li>)}</ul>
      </>}

      {tab === 'review' && version && <ReviewPanel data={data} doc={doc} version={version} versions={versions} act={act}
        fullDocument={anchorable(version.fileName)
          ? <AnnotatedViewer key={version._id} versionId={version._id} name={version.fileName} kind={wordMime(version) ? 'word' : 'text'}
              comments={thread} canComment={!doc.archived && can(mine, 'doc.comment')} busy={busy}
              onAdd={async (anchor: Anchor, body: string) => { await act('comment', { versionId: version._id, body, anchor }); }}
              onResolve={(commentId, resolved) => run(() => act('resolveComment', { commentId, resolved }))}/>
          : <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-2 flex items-center justify-between text-xs"><b className="text-slate-900">{version.fileName}</b>
            {canPreview && !preview && <button type="button" className="text-button" disabled={busy} onClick={() => run(() => file(true, version), false)}>Open document</button>}
            {preview && <button type="button" className="text-button" onClick={() => setPreview(null)}>Close document</button>}</div>
          {preview ? (preview.word ? <WordPreview url={preview.url} onError={() => { setPreview(null); setError('This Word file could not be previewed. Download it instead.'); }}/>
            : preview.mime.startsWith('video/') ? <video src={preview.url} controls className="file-preview"/> : <iframe src={preview.url} sandbox="" title={preview.name} className="file-preview"/>)
            : <p className="m-0 text-xs text-slate-500">{canPreview ? 'Open the document to read it. Comments on this file type are general; use the Comments tab.' : 'This file type cannot be previewed here. Download it instead.'}</p>}
        </div>}/>}

      {tab === 'comments' && version && <>
        <p style={{ color: 'var(--muted)' }}>Review comments on v{version.number}. Resolve them before approval.</p>
        {thread.length ? <div className="flow">{thread.map((item) => <article key={item._id} className={`comment${item.resolved ? ' resolved' : ''}`}>
          <header><strong>{item.authorName}</strong><small>{dateLabel(item.at)}{item.resolved ? ` · Resolved by ${findPerson(data.people, item.resolvedBy || '')}` : ''}</small></header>
          {item.anchor && <blockquote className="m-0 rounded-lg border-l-4 border-amber-300 bg-amber-50 px-2.5 py-1 text-xs italic">“{item.anchor.quote.length > 200 ? `${item.anchor.quote.slice(0, 200)}…` : item.anchor.quote}”</blockquote>}
          <p>{item.body}</p>
          {!doc.archived && <div><button className="text-button" disabled={busy} onClick={() => run(() => act('resolveComment', { commentId: item._id, resolved: !item.resolved }))}>{item.resolved ? 'Reopen' : 'Mark resolved'}</button></div>}
        </article>)}</div> : <Empty title="No comments on this version"/>}
        {earlierOpen.length > 0 && <div className="notice"><strong>{earlierOpen.length} unresolved comment{earlierOpen.length === 1 ? '' : 's'} from earlier versions.</strong> Resolve {earlierOpen.length === 1 ? 'it' : 'them'} before this revision can be submitted for review.
          <ul className="mt-2 list-none space-y-1.5 p-0">{earlierOpen.map((item) => <li key={item._id}><small>v{versions.find((v) => v._id === item.versionId)?.number} · {item.authorName}</small>
            {item.anchor && <blockquote className="m-0 border-l-4 border-amber-300 pl-2 text-xs italic">“{item.anchor.quote.slice(0, 160)}”</blockquote>}
            <div>{item.body} <button className="text-button" disabled={busy} onClick={() => run(() => act('resolveComment', { commentId: item._id, resolved: true }))}>Mark resolved</button></div></li>)}</ul></div>}
        {!doc.archived && <form className="flow" onSubmit={(e) => { e.preventDefault(); void run(async () => { await act('comment', { versionId: version._id, body: comment }); setComment(''); }); }}>
          <label><span><MessageSquare size={14} style={{ verticalAlign: '-2px' }}/> Add a comment</span><textarea required rows={3} maxLength={3000} value={comment} onChange={(e) => setComment(e.target.value)}/></label>
          <div className="form-actions"><button className="button primary" disabled={busy || !comment.trim()}>Post comment</button></div></form>}
      </>}

      {tab === 'activity' && <ul className="timeline">{activity.map((event) => <li key={event._id}><strong>{event.action.replaceAll('_', ' ').toLowerCase()}</strong>
        <small>{event.actor} · {dateLabel(event.at)}{event.detail ? ` · ${event.detail}` : ''}</small></li>)}</ul>}
      {error && <div role="alert" className="error">{error}</div>}
    </div>
  </Modal>;
}
