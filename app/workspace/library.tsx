'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Archive, Download, FileText, GitCompareArrows, Plus, Search, UploadCloud } from 'lucide-react';
import { command, request, upload } from '@/lib/client';
import { audience, categories, has, nextStatus, states, workflow, type DocumentRecord, type Version, type WorkflowAction, type WorkspaceData } from '@/lib/model';
import { dateLabel, Empty, findPerson, Modal, StatusBadge } from './ui';
import { documentFileTypes, type LibraryFile } from '@/lib/library-model';
import { LibraryPicker } from './file-library';

export type Act = <T = Record<string, unknown>>(action: string, data?: Record<string, unknown>) => Promise<T>;

const actionLabels: Record<WorkflowAction, string> = {
  submit: 'Submit for review', approve: 'Approve', revise: 'Request revision', reject: 'Reject',
  publish: 'Publish', withdraw: 'Withdraw', expire: 'Mark expired', archiveVersion: 'Archive version',
};

export function Library({ data, open }: { data: WorkspaceData; open: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [archived, setArchived] = useState(false);
  const lookup = new Map(data.versions.map((version) => [version._id, version]));
  const matching = data.documents.flatMap((doc) => {
    const version = lookup.get(doc.latestId) || (doc.publishedId && lookup.get(doc.publishedId));
    if (doc.archived !== archived || !(!category || doc.category === category) ||
        (status && version && version.status !== status) ||
        !`${doc.title} ${doc.code} ${doc.description}`.toLowerCase().includes(query.trim().toLowerCase())) return [];
    return [{ doc, version }];
  });

  return <section className="panel">
    <div className="filters">
      <label className="search"><Search size={18}/><input aria-label="Search documents" placeholder="Search by title or code" value={query} onChange={(e) => setQuery(e.target.value)}/></label>
      <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
      <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      {has(data.person, 'admin') && <label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)}/> Archived</label>}
    </div>
    {matching.length ? <div className="table-wrap"><table><thead><tr><th>Document</th><th>Category</th><th>Version</th><th>Status</th><th>Updated</th></tr></thead><tbody>
      {matching.map(({ doc, version }) => <tr key={doc._id}><td><button className="document-link" onClick={() => open(doc._id)}><span className="file-icon"><FileText size={19}/></span><span><strong>{doc.title}</strong><small>{doc.code}</small></span></button></td>
        <td>{doc.category}</td><td>{version ? `v${version.number}` : '—'}</td><td>{version && <StatusBadge status={version.status}/>}</td><td>{dateLabel(version ? version.createdAt : doc.createdAt)}</td></tr>)}
    </tbody></table></div> : <Empty title={data.documents.length ? 'No matching documents' : 'No documents yet'}>{data.documents.length ? 'Try a different search or filter.' : 'Documents available to you will appear here.'}</Empty>}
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

export function DocumentDetail({ data, doc, initialVersionId, close, revision, act, refresh }: {
  data: WorkspaceData; doc: DocumentRecord; initialVersionId?: string; close: () => void; revision: () => void; act: Act; refresh: () => Promise<void>;
}) {
  const versions = data.versions.filter((version) => version.documentId === doc._id);
  const first = versions[0];
  const [chosen, setChosen] = useState(initialVersionId || first?._id || '');
  const version = versions.find((v) => v._id === chosen) || first;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [action, setAction] = useState<WorkflowAction | ''>('');
  const [note, setNote] = useState('');
  const [compareId, setCompareId] = useState('');
  const [changes, setChanges] = useState<{ text: string; kind: string }[] | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string; mime: string } | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const mine = data.person;
  const canRevise = !doc.archived && has(mine, 'author') && (has(mine, 'admin') || doc.ownerId === mine._id);

  async function run(job: () => Promise<unknown>, reload = true) {
    setBusy(true); setError('');
    try { await job(); if (reload) await refresh(); }
    catch (error) { setError(error instanceof Error ? error.message : 'This action failed.'); }
    finally { setBusy(false); }
  }

  async function file(view: boolean, v: Version) {
    const response = await request(`/api/files/${v._id}`);
    const url = URL.createObjectURL(await response.blob());
    if (view) { setPreview({ url, name: v.fileName, mime: v.mime }); return; }
    const anchor = window.document.createElement('a');
    anchor.href = url; anchor.download = v.fileName; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const visibleActions = version ? (Object.keys(workflow) as WorkflowAction[]).filter((key) =>
    nextStatus(mine, doc, version, key) && (key !== 'publish' || version._id === doc.latestId)) : [];
  const acknowledged = version && data.acknowledgements.some((ack) => ack.versionId === version._id && ack.userId === mine._id);
  const mayAcknowledge = version && !doc.archived && doc.acknowledge && version.status === 'PUBLISHED' && doc.publishedId === version._id && audience(mine, doc);
  const canPreview = version && /^(application\/pdf$|video\/|text\/)/.test(version.mime);

  return <Modal title={doc.title} subtitle={`${doc.code} · ${doc.category}${doc.archived ? ' · Archived' : ''}`} close={() => { if (!busy) close(); }}>
    <div className="flow">
      {doc.description && <p>{doc.description}</p>}
      <div className="form-actions split">
        {canRevise && <button className="button secondary" disabled={busy} onClick={revision}><Plus size={16}/> New revision</button>}
        {has(mine, 'admin') && <button className="button secondary" disabled={busy} onClick={() => run(() => act('archiveDocument', { documentId: doc._id, archived: !doc.archived }))}><Archive size={16}/> {doc.archived ? 'Restore document' : 'Archive document'}</button>}
      </div>
      <label>Version history<select value={version?._id || ''} onChange={(e) => { setChosen(e.target.value); setAction(''); setNote(''); setChanges(null); setPreview(null); setCompareId(''); setError(''); }} disabled={busy}>
        {versions.map((v) => <option key={v._id} value={v._id}>v{v.number} · {states[v.status]} · {dateLabel(v.createdAt)}</option>)}
      </select></label>
      {version && <>
        <div className="version-box">
          <div className="small-head"><div><strong>{version.fileName}</strong><p>v{version.number} · {findPerson(data.people, version.authorId)}</p></div><StatusBadge status={version.status}/></div>
          {(version.effectiveOn || version.reviewDueOn) && <p>{version.effectiveOn && `Effective ${dateLabel(version.effectiveOn)}`}{version.effectiveOn && version.reviewDueOn && ' · '}{version.reviewDueOn && `Review due ${dateLabel(version.reviewDueOn)}`}</p>}
          {version.summary && <p><strong>Changes </strong>{version.summary}</p>}
          {version.reviewNote && <p><strong>Reviewer comments </strong>{version.reviewNote}</p>}
          <div className="form-actions split"><button className="button secondary" disabled={busy} onClick={() => run(() => file(false, version), false)}><Download size={16}/> Download</button>
            {canPreview && <button className="button secondary" disabled={busy} onClick={() => run(() => file(true, version), false)}>Open preview</button>}</div>
        </div>
        {preview && <div className="flow"><div className="small-head"><strong>{preview.name}</strong><button className="text-button" onClick={() => setPreview(null)}>Close preview</button></div>
          {preview.mime.startsWith('video/') ? <video src={preview.url} controls className="file-preview"/> : <iframe src={preview.url} sandbox="" title={preview.name} className="file-preview"/>}</div>}
        {mayAcknowledge && (acknowledged ? <div className="success">You acknowledged this version.</div> :
          <button className="button primary" disabled={busy} onClick={() => run(() => act('acknowledge', { versionId: version._id }))}>Acknowledge version</button>)}
        {visibleActions.length > 0 && <div className="form-actions split">{visibleActions.map((step) => <button key={step} className="button secondary" disabled={busy}
          onClick={() => { setAction(step); setNote(''); }}>{actionLabels[step]}</button>)}</div>}
        {action && <form className="flow version-box" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => { await act(action, { versionId: version._id, note }); setAction(''); setNote(''); });
        }}><label>{actionLabels[action]} · Comments<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={3000}
          required={action === 'reject' || action === 'revise'}/></label><div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setAction('')}>Cancel</button>
          <button className="button primary" disabled={busy}>Confirm</button></div></form>}
        {versions.some((item) => item.sequence < version.sequence) && <div className="flow">
          <label>Compare with an earlier version<select value={compareId} onChange={(e) => { setCompareId(e.target.value); setChanges(null); }}>
            <option value="">Select earlier version</option>{versions.filter((item) => item.sequence < version.sequence).map((item) => <option key={item._id} value={item._id}>v{item.number}</option>)}</select></label>
          <button className="button secondary" disabled={!compareId || busy} onClick={() => run(async () => {
            const result = await act<{ changes: { text: string; kind: string }[] }>('compare', { beforeId: compareId, afterId: version._id });
            setChanges(result.changes);
          }, false)}><GitCompareArrows size={16}/> Compare text</button>
        </div>}
        {changes && <div className="diff" aria-label="Version differences">{changes.length ? changes.map((part, index) =>
          <div key={index} className={part.kind}>{part.kind !== 'same' && <strong>{part.kind === 'added' ? 'Added' : 'Removed'}</strong>}<pre>{part.text}</pre></div>) : <p>No text changes.</p>}</div>}
      </>}
      {error && <div role="alert" className="error">{error}</div>}
    </div>
  </Modal>;
}
