'use client';
import { useState } from 'react';
import { BellRing, Building2, Calendar, CheckCircle2, Clock, Download, FileText, History, Layers, Search, ShieldCheck, Users } from 'lucide-react';
import { audience, can, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { bareSelect, Chip, FilterField, filterCard, HeroCard, IdChip, KpiCard, KpiGrid, Pagination, PillTabs, Progress, searchInput, tbl, Tabs } from './chrome';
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
    <section className="space-y-3">
      <Tabs value={view} onChange={(next) => { setView(next); setPage(1); }} options={[
        { value: 'decide', label: 'Needs a decision', badge: decide.length }, { value: 'publish', label: 'Ready to publish', badge: publish.length },
        { value: 'revise', label: 'Revision required' }, { value: 'dates', label: 'Review dates' }, { value: 'log', label: 'Decision log' }]}/>
      {rows.length ? <><div className={`${tbl.wrap} ${tbl.scroll}`}><table className={tbl.table}><thead><tr className={tbl.headRow}><th className={tbl.th}>Document</th><th className={tbl.th}>Version</th><th className={tbl.th}>{view === 'dates' ? 'Review due' : 'Author'}</th><th className={tbl.th}>{view === 'log' ? 'Reviewer' : 'Status'}</th><th className={tbl.th}>{view === 'log' ? 'Comments' : 'Submitted'}</th></tr></thead><tbody className={tbl.body}>
        {rows.slice((page - 1) * 10, page * 10).map((version) => <tr className={tbl.row} key={version._id}>
          <td className={tbl.td}><button className="text-button" onClick={() => open(version.documentId, version._id)}>{title(version.documentId)}</button></td>
          <td className={tbl.td}><Chip tone="violet">v{version.number}</Chip></td>
          <td className={tbl.td}>{view === 'dates' ? <Chip tone={version.reviewDueOn < today ? 'rose' : 'slate'}>{dateLabel(version.reviewDueOn)}</Chip> : findPerson(data.people, version.authorId)}</td>
          <td className={tbl.td}>{view === 'log' ? findPerson(data.people, version.reviewerId || '') : <StatusBadge status={version.status}/>}</td>
          <td className={tbl.td}>{view === 'log' ? (version.reviewNote || <StatusBadge status={version.status}/>) : dateLabel(version.createdAt)}</td></tr>)}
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
    <section className="space-y-4">
      <div className={filterCard}>
        <PillTabs label="Compliance view" value={view} onChange={(next) => { setView(next); setPage(1); }} options={[
          { value: 'people', label: `Employee roster view (${byPerson.length})`, icon: Users }, { value: 'policies', label: `Policy matrix view (${byPolicy.length})`, icon: FileText }]}/>
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
          <input aria-label="Search" placeholder="Search person, policy or document ID…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} className={searchInput}/></div>
        <FilterField icon={Building2} label="Department:"><select aria-label="Department" value={department} onChange={(e) => { setDepartment(e.target.value); setPage(1); }} className={bareSelect}>
          <option value="">All departments</option>{data.departments.map((dep) => <option key={dep._id} value={dep._id}>{dep.name}</option>)}</select></FilterField>
        <FilterField icon={Clock} label="Status:"><select aria-label="Status" value={onlyPending ? 'pending' : 'all'} onChange={(e) => { setOnlyPending(e.target.value === 'pending'); setPage(1); }} className={bareSelect}>
          <option value="all">All (pending &amp; acked)</option><option value="pending">Pending only</option></select></FilterField>
      </div>
      {total ? <><div className={`${tbl.wrap} ${tbl.scroll}`}>{view === 'people' ? <table className={tbl.table}><thead><tr className={tbl.headRow}><th className={tbl.th}>Person</th><th className={tbl.th}>Department</th><th className={tbl.th}>Policies</th><th className={tbl.th}>Progress</th><th className={tbl.th}>Outstanding</th>{sender && <th className={tbl.th}>Action</th>}</tr></thead><tbody className={tbl.body}>
        {byPerson.slice((page - 1) * 10, page * 10).map(({ person, list, signed: done }) => <tr className={tbl.row} key={person._id}><td className={tbl.td}><strong>{person.name}</strong><small>{person.email}</small></td>
          <td className={tbl.td}>{data.departments.find((dep) => dep._id === person.departmentId)?.name || 'Whole company'}</td><td className={tbl.td}>{done} of {list.length}</td>
          <td className={tbl.td}><Progress value={(done / list.length) * 100} tone={tone(done / list.length)}/></td>
          <td className={tbl.td}>{list.filter((row) => !row.ack).map((row) => <button key={row.version._id} className="text-button" style={{ display: 'block' }} onClick={() => open(row.doc._id)}>{row.doc.title}</button>)}{done === list.length && <Chip tone="green">All signed</Chip>}</td>
          {sender && <td className={tbl.td}>{done < list.length && <button className="text-button" disabled={!!busy} onClick={() => nudge(person._id, { userId: person._id })}>{busy === person._id ? 'Sending…' : 'Send reminder'}</button>}</td>}</tr>)}
      </tbody></table> : <table className={tbl.table}><thead><tr className={tbl.headRow}><th className={tbl.th}>Document</th><th className={tbl.th}>Version</th><th className={tbl.th}>Signed</th><th className={tbl.th}>Progress</th><th className={tbl.th}>Outstanding people</th>{sender && <th className={tbl.th}>Action</th>}</tr></thead><tbody className={tbl.body}>
        {byPolicy.slice((page - 1) * 10, page * 10).map(({ doc, version, list, signed: done }) => <tr className={tbl.row} key={version._id}>
          <td className={tbl.td}><button className="text-button" onClick={() => open(doc._id)}>{doc.title}</button><small>{doc.code}</small></td><td className={tbl.td}><Chip tone="violet">v{version.number}</Chip></td><td className={tbl.td}>{done} of {list.length}</td>
          <td className={tbl.td}><Progress value={(done / list.length) * 100} tone={tone(done / list.length)}/></td>
          <td className={tbl.td}>{list.filter((row) => !row.ack).map((row) => <span key={row.person._id} style={{ display: 'block' }}>{row.person.name}{admin && <> · <button className="text-button" onClick={() => setSelected({ versionId: version._id, userId: row.person._id, title: doc.title, name: row.person.name })}>Record offline</button></>}</span>)}{done === list.length && <Chip tone="green">Everyone signed</Chip>}</td>
          {sender && <td className={tbl.td}>{done < list.length && <button className="text-button" disabled={!!busy} onClick={() => nudge(version._id, { versionId: version._id })}>{busy === version._id ? 'Sending…' : 'Remind outstanding'}</button>}</td>}</tr>)}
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

export function Audit({ data }: { data: WorkspaceData }) {
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const [day, setDay] = useState('');
  const [page, setPage] = useState(1);
  const actions = [...new Set(data.audit.map((event) => event.action))].sort();
  const text = query.trim().toLowerCase();
  const events = data.audit.filter((event) => (!action || event.action === action) && (!day || event.at.slice(0, 10) === day)
    && `${event.actor} ${event.action} ${event.target} ${event.detail}`.toLowerCase().includes(text));
  const reset = () => setPage(1);
  return <>
    <HeroCard icon={History} title="Audit Trail" badge="Immutable ledger" subtitle="Permanent log of document lifecycle actions, reviewer approvals, acknowledgements and administration changes. The 200 most recent actions are shown."
      actions={<button type="button" disabled={!events.length} onClick={() => exportCsv('dvc-audit.csv', [['Time (UTC)', 'Actor', 'Action', 'Target', 'Detail'], ...events.map((event) => [event.at, event.actor, event.action, event.target, event.detail])])}
        className="inline-flex items-center gap-2 rounded-xl bg-[#6d4cf0] px-5 py-3 text-sm font-bold text-white shadow-md shadow-violet-500/30 hover:bg-[#5b3be0] disabled:opacity-50"><Download className="h-4 w-4"/>Export audit log (CSV)</button>}/>
    <div className={filterCard}>
      <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
        <input aria-label="Filter audit history" placeholder="Search by document, person or reason…" value={query} onChange={(e) => { setQuery(e.target.value); reset(); }} className={searchInput}/></div>
      <FilterField icon={Layers} label="Event action:"><select aria-label="Event action" value={action} onChange={(e) => { setAction(e.target.value); reset(); }} className={`${bareSelect} max-w-[12rem]`}>
        <option value="">All actions ({data.audit.length})</option>{actions.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ').toLowerCase()}</option>)}</select></FilterField>
      <FilterField icon={Calendar} label="Event date:"><input type="date" aria-label="Event date" value={day} onChange={(e) => { setDay(e.target.value); reset(); }} className="!h-auto !w-auto !rounded-none !border-0 !bg-transparent !p-0 text-sm font-bold text-slate-900"/></FilterField>
    </div>
    <div className={tbl.wrap}>
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><h2 className="!text-base font-extrabold text-slate-900">Logged security &amp; governance events</h2><Chip tone="violet">{events.length} events</Chip></div>
      {events.length ? <><div className={tbl.scroll}><table className={tbl.table}><thead><tr className={tbl.headRow}><th className={tbl.th}>Action</th><th className={tbl.th}>Record</th><th className={tbl.th}>Performed by</th><th className={tbl.th}>Event details</th><th className={tbl.th}>Timestamp</th></tr></thead><tbody className={tbl.body}>
        {events.slice((page - 1) * 15, page * 15).map((event) => <tr className={tbl.row} key={event._id}>
          <td className={tbl.td}><Chip tone="violet">{event.action.replaceAll('_', ' ').toLowerCase()}</Chip></td>
          <td className={tbl.td}>{event.target ? <IdChip>{event.target.length > 24 ? `${event.target.slice(0, 22)}…` : event.target}</IdChip> : '—'}</td>
          <td className={`${tbl.td} font-bold text-slate-800`}>{event.actor}</td>
          <td className={`${tbl.td} max-w-md text-slate-600`}>{event.detail || '—'}</td>
          <td className={`${tbl.td} whitespace-nowrap font-mono text-xs text-slate-500`}>{dateLabel(event.at)}</td></tr>)}
      </tbody></table></div><Pagination page={page} pageSize={15} total={events.length} onPage={setPage} noun="events"/></> : <div className="p-6"><Empty title="No audit events match"/></div>}
    </div>
  </>;
}
