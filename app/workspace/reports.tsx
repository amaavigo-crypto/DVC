'use client';
import { useState, type FormEvent } from 'react';
import { BellRing, CheckCircle2, Clock, Download, FileText, Plus, ShieldCheck, Users } from 'lucide-react';
import { audience, can, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { Chip, HeroCard, KpiCard, KpiGrid, Pagination, Progress, Tabs } from './chrome';
import { dateLabel, Empty, exportCsv, findPerson, Modal, StatusBadge } from './ui';

export function ReviewQueue({ data, open }: { data: WorkspaceData; open: (docId: string, versionId?: string) => void }) {
  const live = new Set(data.documents.filter((doc) => !doc.archived).map((doc) => doc._id));
  const inScope = data.versions.filter((version) => live.has(version.documentId));
  const decide = inScope.filter((version) => version.status === 'IN_REVIEW');
  const publish = inScope.filter((version) => version.status === 'APPROVED');
  const revise = inScope.filter((version) => version.status === 'REVISION_REQUIRED');
  const scheduled = inScope.filter((version) => version.status === 'PUBLISHED' && version.reviewDueOn).sort((a, b) => a.reviewDueOn.localeCompare(b.reviewDueOn));
  const decided = inScope.filter((version) => version.reviewerId && version.status !== 'IN_REVIEW').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [view, setView] = useState<'decide' | 'publish' | 'revise' | 'dates' | 'log'>('decide');
  const [page, setPage] = useState(1);
  const rows = { decide, publish, revise, dates: scheduled, log: decided }[view];
  const title = (id: string) => data.documents.find((doc) => doc._id === id)?.title;
  const today = new Date().toISOString().slice(0, 10);
  return <>
    <KpiGrid cols={4}>
      <KpiCard icon={Clock} tone="blue" label="Awaiting decision" value={decide.length} onClick={() => { setView('decide'); setPage(1); }}/>
      <KpiCard icon={CheckCircle2} tone="green" label="Ready to publish" value={publish.length} onClick={() => { setView('publish'); setPage(1); }}/>
      <KpiCard icon={FileText} tone="amber" label="With the author" value={revise.length} hint="Revision required" onClick={() => { setView('revise'); setPage(1); }}/>
      <KpiCard icon={ShieldCheck} tone="violet" label="Decisions made" value={decided.length} onClick={() => { setView('log'); setPage(1); }}/>
    </KpiGrid>
    <section className="panel">
      <div style={{ padding: '0 1rem' }}><Tabs value={view} onChange={(next) => { setView(next); setPage(1); }} options={[
        { value: 'decide', label: 'Needs a decision', badge: decide.length }, { value: 'publish', label: 'Ready to publish', badge: publish.length },
        { value: 'revise', label: 'Revision required' }, { value: 'dates', label: 'Review dates' }, { value: 'log', label: 'Decision log' }]}/></div>
      {rows.length ? <><div className="table-wrap"><table><thead><tr><th>Document</th><th>Version</th><th>{view === 'dates' ? 'Review due' : 'Author'}</th><th>{view === 'log' ? 'Reviewer' : 'Status'}</th><th>{view === 'log' ? 'Comments' : 'Submitted'}</th></tr></thead><tbody>
        {rows.slice((page - 1) * 10, page * 10).map((version) => <tr key={version._id}>
          <td><button className="text-button" onClick={() => open(version.documentId, version._id)}>{title(version.documentId)}</button></td>
          <td><Chip tone="violet">v{version.number}</Chip></td>
          <td>{view === 'dates' ? <Chip tone={version.reviewDueOn < today ? 'rose' : 'slate'}>{dateLabel(version.reviewDueOn)}</Chip> : findPerson(data.people, version.authorId)}</td>
          <td>{view === 'log' ? findPerson(data.people, version.reviewerId || '') : <StatusBadge status={version.status}/>}</td>
          <td>{view === 'log' ? (version.reviewNote || <StatusBadge status={version.status}/>) : dateLabel(version.createdAt)}</td></tr>)}
      </tbody></table></div><Pagination page={page} pageSize={10} total={rows.length} onPage={setPage} noun="versions"/></> : <Empty title="Nothing here"/>}
    </section>
  </>;
}

export function Compliance({ data, open, act }: { data: WorkspaceData; open: (id: string) => void; act: Act }) {
  const [view, setView] = useState<'people' | 'policies'>('people');
  const [onlyPending, setOnlyPending] = useState(false);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState('');
  const [selected, setSelected] = useState<{ versionId: string; userId: string; title: string; name: string }>();
  const all = data.documents.flatMap((doc) => {
    const version = data.versions.find((v) => v._id === doc.publishedId && v.status === 'PUBLISHED');
    if (!version || !doc.acknowledge || doc.archived) return [];
    const acknowledged = new Map(data.acknowledgements.filter((item) => item.versionId === version._id).map((item) => [item.userId, item]));
    return data.people.filter((person) => audience(person, doc)).map((person) => ({ doc, version, person, ack: acknowledged.get(person._id) }));
  });
  const signed = all.filter((row) => row.ack).length;
  const admin = can(data.person, 'compliance.signoff');
  const sender = can(data.person, 'compliance.remind');
  const text = query.trim().toLowerCase();
  const rows = all.filter(({ person, doc, ack }) => (!onlyPending || !ack) && (!department || person.departmentId === department) &&
    `${person.name} ${person.email} ${doc.title} ${doc.code}`.toLowerCase().includes(text));
  const byPerson = [...rows.reduce((map, row) => map.set(row.person._id, [...(map.get(row.person._id) || []), row]), new Map<string, typeof rows>())]
    .map(([, list]) => ({ person: list[0].person, list, signed: list.filter((row) => row.ack).length })).sort((a, b) => a.signed / a.list.length - b.signed / b.list.length);
  const byPolicy = [...rows.reduce((map, row) => map.set(row.version._id, [...(map.get(row.version._id) || []), row]), new Map<string, typeof rows>())]
    .map(([, list]) => ({ doc: list[0].doc, version: list[0].version, list, signed: list.filter((row) => row.ack).length })).sort((a, b) => a.signed / a.list.length - b.signed / b.list.length);
  const total = view === 'people' ? byPerson.length : byPolicy.length;
  async function nudge(key: string, body: Record<string, unknown>) {
    setBusy(key); setError(''); setInfo('');
    try {
      const result = await act<{ sent: number; skipped: number; failed: number }>('remind', body);
      setInfo(`${result.sent} reminder${result.sent === 1 ? '' : 's'} sent${result.skipped ? `, ${result.skipped} skipped (reminded in the last 24 hours)` : ''}${result.failed ? `, ${result.failed} failed` : ''}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Reminders could not be sent.'); }
    finally { setBusy(''); }
  }
  const tone = (value: number) => value === 1 ? 'green' : value < .5 ? 'rose' : 'amber';
  return <>
    <HeroCard icon={ShieldCheck} title="Compliance tracker" badge="Acknowledgements" subtitle="See who has signed the current version of each policy and follow up on anyone who has not."
      actions={<>{sender && <button className="button primary" disabled={!!busy || signed === all.length} onClick={() => nudge('all', {})}><BellRing size={16}/> {busy === 'all' ? 'Sending…' : 'Remind everyone outstanding'}</button>}
        <button className="button secondary" disabled={!rows.length} onClick={() => exportCsv('acknowledgements.csv', [['Document', 'Version', 'User', 'Status', 'Acknowledged on'],
          ...rows.map(({ doc, version, person, ack }) => [doc.title, version.number, person.name, ack ? 'Acknowledged' : 'Outstanding', ack?.at || ''])])}><Download size={16}/> Export</button></>}/>
    <KpiGrid cols={5}>
      <KpiCard icon={Users} tone="violet" label="People covered" value={new Set(all.map((row) => row.person._id)).size} hint="With a required policy"/>
      <KpiCard icon={ShieldCheck} tone="blue" label="Overall compliance" value={`${all.length ? Math.round((signed / all.length) * 100) : 0}%`} hint="Policies signed so far"/>
      <KpiCard icon={FileText} tone="violet" label="Assignments" value={all.length} hint={`${new Set(all.map((row) => row.version._id)).size} required policies`}/>
      <KpiCard icon={CheckCircle2} tone="green" label="Acknowledged" value={signed} hint="Recorded in DVC"/>
      <KpiCard icon={Clock} tone="amber" label="Pending sign-off" value={all.length - signed} hint="Reminders ready to send"/>
    </KpiGrid>
    {error && <div className="error" role="alert">{error}</div>}{info && <div className="success" role="status">{info}</div>}
    <section className="panel">
      <div style={{ padding: '0 1rem' }}><Tabs value={view} onChange={(next) => { setView(next); setPage(1); }} options={[{ value: 'people', label: 'By person' }, { value: 'policies', label: 'By policy' }]}/></div>
      <div className="filters">
        <label className="search"><input aria-label="Search" placeholder="Search by person or document" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}/></label>
        <select aria-label="Department" value={department} onChange={(e) => { setDepartment(e.target.value); setPage(1); }}><option value="">All departments</option>{data.departments.map((dep) => <option key={dep._id} value={dep._id}>{dep.name}</option>)}</select>
        <label className="check"><input type="checkbox" checked={onlyPending} onChange={(e) => { setOnlyPending(e.target.checked); setPage(1); }}/> Outstanding only</label>
      </div>
      {total ? <><div className="table-wrap">{view === 'people' ? <table><thead><tr><th>Person</th><th>Department</th><th>Policies</th><th>Progress</th><th>Outstanding</th>{sender && <th>Action</th>}</tr></thead><tbody>
        {byPerson.slice((page - 1) * 10, page * 10).map(({ person, list, signed: done }) => <tr key={person._id}><td><strong>{person.name}</strong><small>{person.email}</small></td>
          <td>{data.departments.find((dep) => dep._id === person.departmentId)?.name || 'Whole company'}</td><td>{done} of {list.length}</td>
          <td><Progress value={(done / list.length) * 100} tone={tone(done / list.length)}/></td>
          <td>{list.filter((row) => !row.ack).map((row) => <button key={row.version._id} className="text-button" style={{ display: 'block' }} onClick={() => open(row.doc._id)}>{row.doc.title}</button>)}{done === list.length && <Chip tone="green">All signed</Chip>}</td>
          {sender && <td>{done < list.length && <button className="text-button" disabled={!!busy} onClick={() => nudge(person._id, { userId: person._id })}>{busy === person._id ? 'Sending…' : 'Send reminder'}</button>}</td>}</tr>)}
      </tbody></table> : <table><thead><tr><th>Document</th><th>Version</th><th>Signed</th><th>Progress</th><th>Outstanding people</th>{sender && <th>Action</th>}</tr></thead><tbody>
        {byPolicy.slice((page - 1) * 10, page * 10).map(({ doc, version, list, signed: done }) => <tr key={version._id}>
          <td><button className="text-button" onClick={() => open(doc._id)}>{doc.title}</button><small>{doc.code}</small></td><td><Chip tone="violet">v{version.number}</Chip></td><td>{done} of {list.length}</td>
          <td><Progress value={(done / list.length) * 100} tone={tone(done / list.length)}/></td>
          <td>{list.filter((row) => !row.ack).map((row) => <span key={row.person._id} style={{ display: 'block' }}>{row.person.name}{admin && <> · <button className="text-button" onClick={() => setSelected({ versionId: version._id, userId: row.person._id, title: doc.title, name: row.person.name })}>Record offline</button></>}</span>)}{done === list.length && <Chip tone="green">Everyone signed</Chip>}</td>
          {sender && <td>{done < list.length && <button className="text-button" disabled={!!busy} onClick={() => nudge(version._id, { versionId: version._id })}>{busy === version._id ? 'Sending…' : 'Remind outstanding'}</button>}</td>}</tr>)}
      </tbody></table>}</div><Pagination page={page} pageSize={10} total={total} onPage={setPage} noun={view === 'people' ? 'people' : 'policies'}/></> : <Empty title="No acknowledgements to display"/>}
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
        {item.status === 'OPEN' && can(data.person, 'suggestion.review') && <button className="text-button" onClick={() => setForm({ id: item._id, title: item.title })}>Review</button>}</div></li>)}</ul> :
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
  const [page, setPage] = useState(1);
  const events = data.audit.filter((event) => `${event.actor} ${event.action} ${event.target} ${event.detail}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="panel"><div className="filters spread"><input aria-label="Filter audit history" placeholder="Filter by actor or action" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}/>
    <button className="button secondary" disabled={!events.length} onClick={() => exportCsv('dvc-audit.csv', [['Time (UTC)', 'Actor', 'Action', 'Target', 'Detail'],
      ...events.map((event) => [event.at,event.actor,event.action,event.target,event.detail])])}><Download size={17}/> Export</button></div>
    {events.length ? <><div className="table-wrap"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Record</th><th>Detail</th></tr></thead><tbody>
      {events.slice((page - 1) * 15, page * 15).map((event) => <tr key={event._id}><td>{dateLabel(event.at)}</td><td>{event.actor}</td><td><Chip tone="violet">{event.action.replaceAll('_', ' ').toLowerCase()}</Chip></td><td>{event.target}</td><td>{event.detail}</td></tr>)}
    </tbody></table></div><Pagination page={page} pageSize={15} total={events.length} onPage={setPage} noun="events"/></> : <Empty title="No audit events match"/>}
  </section>;
}
