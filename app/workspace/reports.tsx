'use client';
import { useState, type FormEvent } from 'react';
import { Download, Plus } from 'lucide-react';
import { audience, has, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { dateLabel, Empty, exportCsv, findPerson, Modal, StatusBadge } from './ui';

export function ReviewQueue({ data, open }: { data: WorkspaceData; open: (docId: string, versionId?: string) => void }) {
  const pending = data.versions.filter((version) => ['IN_REVIEW', 'APPROVED', 'REVISION_REQUIRED'].includes(version.status) &&
    data.documents.some((doc) => doc._id === version.documentId && !doc.archived));
  const scheduled = data.versions.filter((version) => version.status === 'PUBLISHED' && version.reviewDueOn &&
    data.documents.some((doc) => doc._id === version.documentId && !doc.archived))
    .sort((a, b) => a.reviewDueOn.localeCompare(b.reviewDueOn));
  return <>
    <section className="panel"><div className="panel-heading"><h2>Review and publishing queue</h2></div>
    {pending.length ? <div className="table-wrap"><table><thead><tr><th>Document</th><th>Version</th><th>Author</th><th>Status</th></tr></thead><tbody>
      {pending.map((version) => <tr key={version._id}><td><button className="text-button" onClick={() => open(version.documentId, version._id)}>{data.documents.find((doc) => doc._id === version.documentId)?.title}</button></td>
      <td>v{version.number}</td><td>{findPerson(data.people, version.authorId)}</td><td><StatusBadge status={version.status}/></td></tr>)}
    </tbody></table></div> : <Empty title="No versions in review"/>}</section>
    <section className="panel"><div className="panel-heading"><h2>Published review dates</h2></div>
      {scheduled.length ? <ul className="simple-list">{scheduled.map((v) => <li key={v._id}><button className="text-button" onClick={() => open(v.documentId, v._id)}>
        {data.documents.find((doc) => doc._id === v.documentId)?.title} · v{v.number}</button><span>{dateLabel(v.reviewDueOn)}</span></li>)}</ul> : <Empty title="No review dates set"/>}
    </section>
  </>;
}

export function Compliance({ data, open, act }: { data: WorkspaceData; open: (id: string) => void; act: Act }) {
  const [onlyPending, setOnlyPending] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [selected, setSelected] = useState<{ versionId: string; userId: string; title: string; name: string }>();
  const rows = data.documents.flatMap((doc) => {
    const version = data.versions.find((v) => v._id === doc.publishedId && v.status === 'PUBLISHED');
    if (!version || !doc.acknowledge || doc.archived) return [];
    const acknowledged = new Map(data.acknowledgements.filter((item) => item.versionId === version._id).map((item) => [item.userId, item]));
    return data.people.filter((person) => audience(person, doc)).map((person) => ({ doc, version, person, ack: acknowledged.get(person._id) }));
  }).filter(({ ack }) => !onlyPending || !ack);
  const admin = has(data.person, 'admin');
  return <>
    <section className="panel">
      <div className="filters spread"><label className="check"><input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)}/> Outstanding only</label>
        <button className="button secondary" disabled={!rows.length} onClick={() => exportCsv('acknowledgements.csv', [['Document', 'Version', 'User', 'Status', 'Acknowledged on'],
          ...rows.map(({ doc, version, person, ack }) => [doc.title, version.number, person.name, ack ? 'Acknowledged' : 'Outstanding', ack?.at || ''])])}><Download size={17}/> Export</button></div>
      {rows.length ? <div className="table-wrap"><table><thead><tr><th>Document</th><th>User</th><th>Status</th><th>Date</th>{admin && <th>Actions</th>}</tr></thead><tbody>
        {rows.map(({ doc, version, person, ack }) => <tr key={version._id + person._id}><td><button className="text-button" onClick={() => open(doc._id)}>{doc.title}</button><small>v{version.number}</small></td>
          <td>{person.name}</td><td><span className={`badge ${ack ? 'published' : 'in_review'}`}>{ack ? 'Acknowledged' : 'Outstanding'}</span></td><td>{ack ? dateLabel(ack.at) : '—'}</td>
          {admin && <td>{!ack && <button className="text-button" onClick={() => setSelected({ versionId: version._id, userId: person._id, title: doc.title, name: person.name })}>Record offline</button>}</td>}</tr>)}
      </tbody></table></div> : <Empty title="No acknowledgements to display"/>}
    </section>
    {selected && <Modal title="Record acknowledgement" close={() => { if (!busy) { setSelected(undefined); setError(''); } }}>
      <div className="flow"><p>Record that {selected.name} acknowledged {selected.title} outside DVC.</p>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="form-actions"><button className="button primary" disabled={!!busy} onClick={async () => {
          setBusy(selected.userId); setError('');
          try { await act('acknowledge', { versionId: selected.versionId, userId: selected.userId }); setSelected(undefined); }
          catch (e) { setError(e instanceof Error ? e.message : 'Could not record acknowledgement.'); }
          finally { setBusy(''); }
        }}>{busy ? 'Saving…' : 'Record acknowledgement'}</button></div></div>
    </Modal>}
  </>;
}

export function Suggestions({ data, act }: { data: WorkspaceData; act: Act }) {
  const [form, setForm] = useState<'new' | { id: string; title: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) { setForm(null); setError(''); } };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError('');
    try {
      if (form === 'new') await act('suggest', values);
      else if (form) await act('decideSuggestion', { ...values, suggestionId: form.id });
      setForm(null);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save suggestion.'); }
    finally { setBusy(false); }
  }
  return <>
    <div className="section-top"><div><h2>Policy suggestions</h2><p>Propose an improvement or review suggestions from your team.</p></div>
      <button className="button primary" onClick={() => setForm('new')}><Plus size={17}/> New suggestion</button></div>
    <section className="panel">
      {data.suggestions.length ? <ul className="simple-list">{data.suggestions.map((item) => <li key={item._id}><div><strong>{item.title}</strong><p>{item.body}</p>
        <small>{item.authorName} · {dateLabel(item.at)}{item.note && ` · ${item.note}`}</small></div><div className="inline-actions"><span className="badge">{item.status}</span>
        {item.status === 'OPEN' && has(data.person, 'reviewer', 'publisher') && <button className="text-button" onClick={() => setForm({ id: item._id, title: item.title })}>Review</button>}</div></li>)}</ul> :
      <Empty title="No suggestions yet"/>}
    </section>
    {form && <Modal title={form === 'new' ? 'New suggestion' : `Review ${form.title}`} close={close}>
      <form className="flow" onSubmit={submit}>
        {form === 'new' ? <>
          <label>Title<input required name="title" maxLength={160}/></label>
          <label>Published document<select name="documentId"><option value="">General suggestion</option>
            {data.documents.filter((d) => !d.archived && d.publishedId).map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}</select></label>
          <label>Suggestion<textarea required name="body" maxLength={5000} rows={4}/></label>
        </> : <><label>Decision<select name="status"><option value="ACCEPTED">Accept</option><option value="DECLINED">Decline</option></select></label>
          <label>Response<textarea name="note" rows={3} maxLength={2000}/></label></>}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="form-actions"><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form></Modal>}
  </>;
}

export function Audit({ data }: { data: WorkspaceData }) {
  const [query, setQuery] = useState('');
  const events = data.audit.filter((event) => `${event.actor} ${event.action} ${event.target} ${event.detail}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="panel"><div className="filters spread"><input aria-label="Filter audit history" placeholder="Filter by actor or action" value={query} onChange={(e) => setQuery(e.target.value)}/>
    <button className="button secondary" disabled={!events.length} onClick={() => exportCsv('dvc-audit.csv', [['Time (UTC)', 'Actor', 'Action', 'Target', 'Detail'],
      ...events.map((event) => [event.at,event.actor,event.action,event.target,event.detail])])}><Download size={17}/> Export</button></div>
    {events.length ? <div className="table-wrap"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Record</th><th>Detail</th></tr></thead><tbody>
      {events.map((event) => <tr key={event._id}><td>{dateLabel(event.at)}</td><td>{event.actor}</td><td>{event.action.replaceAll('_', ' ').toLowerCase()}</td><td>{event.target}</td><td>{event.detail}</td></tr>)}
    </tbody></table></div> : <Empty title="No audit events match"/>}
  </section>;
}
