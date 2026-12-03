'use client';

import { useState } from 'react';
import { CheckCircle2, Clock, Eye, FileText, MessageSquarePlus } from 'lucide-react';
import { audience, can, type DocumentRecord, type Version, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { Chip, HeroCard, KpiCard, KpiGrid, Tabs } from './chrome';
import { dateLabel, Empty, findPerson, StatusBadge } from './ui';

const soon = (version: Version) => version.reviewDueOn && version.reviewDueOn <= new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

/** Documents and versions that the person can see, without archived documents. */
function scope(data: WorkspaceData) {
  const documents = data.documents.filter((doc) => !doc.archived);
  const ids = new Set(documents.map((doc) => doc._id));
  return { documents, versions: data.versions.filter((version) => ids.has(version.documentId)) };
}

function publishedFor(data: WorkspaceData, doc: DocumentRecord) {
  return data.versions.find((version) => version._id === doc.publishedId && version.status === 'PUBLISHED');
}

export function MyPolicies({ data, open, act, go }: { data: WorkspaceData; open: (id: string, versionId?: string) => void; act: Act; go: (tab: string) => void }) {
  const me = data.person;
  const { documents } = scope(data);
  const published = documents.flatMap((doc) => {
    const version = publishedFor(data, doc);
    return version && audience(me, doc) ? [{ doc, version }] : [];
  });
  const required = published.filter(({ doc }) => doc.acknowledge);
  const done = (versionId: string) => data.acknowledgements.some((ack) => ack.versionId === versionId && ack.userId === me._id);
  const waiting = required.filter(({ version }) => !done(version._id));
  const [view, setView] = useState<'waiting' | 'done' | 'all'>(waiting.length ? 'waiting' : 'all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const shown = view === 'waiting' ? waiting : view === 'done' ? required.filter(({ version }) => done(version._id)) : published;
  async function sign(versionId: string) {
    setBusy(versionId); setError('');
    try { await act('acknowledge', { versionId }); } catch (e) { setError(e instanceof Error ? e.message : 'Could not acknowledge.'); }
    finally { setBusy(''); }
  }
  return <>
    <HeroCard icon={FileText} title="My policies" badge="Reader" subtitle="Read the documents that apply to you and acknowledge the ones that need your sign-off."
      actions={<button className="button secondary" onClick={() => go('suggestions')}><MessageSquarePlus size={16}/> Suggest an improvement</button>}/>
    <KpiGrid cols={3}>
      <KpiCard icon={FileText} tone="violet" label="Total policies" value={published.length} hint="Available to you"/>
      <KpiCard icon={CheckCircle2} tone="green" label="Acknowledged" value={required.length - waiting.length} hint="Up to date"/>
      <KpiCard icon={Clock} tone="amber" label="Awaiting you" value={waiting.length} hint={waiting.length ? 'Read and acknowledge' : 'Nothing pending'} onClick={waiting.length ? () => setView('waiting') : undefined}/>
    </KpiGrid>
    {error && <div className="error" role="alert">{error}</div>}
    <section className="panel">
      <div style={{ padding: '0 1rem' }}><Tabs value={view} onChange={setView} options={[
        { value: 'waiting', label: 'Awaiting you', badge: waiting.length }, { value: 'done', label: 'Acknowledged' }, { value: 'all', label: 'All policies' }]}/></div>
      {shown.length ? <div className="policy-grid">{shown.map(({ doc, version }) => <article className="policy-card" key={doc._id}>
        <header><span className="file-icon"><FileText size={19}/></span><div><h3>{doc.title}</h3><small>{doc.code}</small></div></header>
        {doc.description && <p>{doc.description}</p>}
        <div className="inline-actions"><Chip tone="violet">v{version.number}</Chip><Chip>{doc.category}</Chip>{version.effectiveOn && <Chip>Effective {dateLabel(version.effectiveOn)}</Chip>}</div>
        <footer>
          {doc.acknowledge ? (done(version._id) ? <Chip tone="green"><CheckCircle2 size={13}/> Acknowledged</Chip> : <Chip tone="amber"><Clock size={13}/> Needs acknowledgement</Chip>) : <span/>}
          <div className="inline-actions"><button className="button secondary" onClick={() => open(doc._id, version._id)}><Eye size={15}/> Read</button>
            {doc.acknowledge && !done(version._id) && <button className="button primary" disabled={busy === version._id} onClick={() => sign(version._id)}>{busy === version._id ? 'Saving…' : 'Acknowledge'}</button>}</div>
        </footer>
      </article>)}</div> : view === 'waiting'
        ? <div className="caught-up"><span className="feature-icon green"><CheckCircle2 size={26}/></span><h2>You’re all caught up!</h2><p>No policies are waiting for your acknowledgement.</p></div>
        : <Empty title="No policies here yet">Published documents for you will appear here.</Empty>}
    </section>
  </>;
}

const greeting = () => { const hour = new Date().getHours(); return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'; };
const fileTag = (name: string) => /\.pdf$/i.test(name) ? 'PDF' : /\.docx?$/i.test(name) ? 'DOC' : (name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase();

export function StaffHome({ data, open, go, newDocument }: { data: WorkspaceData; open: (id: string, versionId?: string) => void; go: (tab: string) => void; newDocument: () => void }) {
  const me = data.person;
  const { documents, versions } = scope(data);
  const today = new Date().toISOString().slice(0, 10);
  const count = (status: Version['status']) => versions.filter((version) => version.status === status).length;
  const doc = (id: string) => data.documents.find((item) => item._id === id);
  const published = documents.flatMap((item) => { const version = publishedFor(data, item); return version ? [{ doc: item, version }] : []; });
  const required = published.filter(({ doc: item }) => item.acknowledge).map(({ doc: item, version }) => {
    const people = data.people.filter((person) => audience(person, item));
    return { total: people.length, signed: people.filter((person) => data.acknowledgements.some((ack) => ack.versionId === version._id && ack.userId === person._id)).length };
  });
  const total = required.reduce((sum, item) => sum + item.total, 0);
  const signed = required.reduce((sum, item) => sum + item.signed, 0);
  const upcoming = published.filter(({ version }) => soon(version)).sort((a, b) => a.version.reviewDueOn.localeCompare(b.version.reviewDueOn));
  const overdue = upcoming.filter(({ version }) => version.reviewDueOn < today).length;
  const attention = [
    ...versions.filter((version) => version.status === 'REVISION_REQUIRED' || version.status === 'IN_REVIEW' || version.status === 'APPROVED' || version.status === 'DRAFT')
      .map((version) => ({ version, overdue: false })),
    ...upcoming.filter(({ version }) => version.reviewDueOn < today).map(({ version }) => ({ version, overdue: true })),
  ].slice(0, 6);
  const month = (date: string) => new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(date)).toUpperCase();
  return <>
    <HeroCard title={`${greeting()}, ${me.name.split(' ')[0]}`} subtitle="Here is what needs your attention across the workspace."
      actions={can(me, 'doc.create') ? <button className="button primary" onClick={newDocument}>New document</button> : undefined}/>
    <KpiGrid cols={4}>
      <KpiCard tone="green" label="Published documents" value={published.length} hint={`${documents.length} in total`} onClick={() => go('library')}/>
      <KpiCard tone="amber" label="In review" value={count('IN_REVIEW')} hint="Waiting for a decision" onClick={can(me, 'doc.review', 'doc.publish') ? () => go('review') : undefined}/>
      <KpiCard label="Acknowledged" value={total ? `${Math.round((signed / total) * 100)}%` : '—'} hint={total ? `${total - signed} people outstanding` : 'Nothing requires acknowledgement'} onClick={() => go('compliance')}/>
      <KpiCard tone="rose" label="Reviews due in 30 days" value={upcoming.length} hint={`${overdue} overdue`}/>
    </KpiGrid>
    <div className="home-columns">
      <section className="panel">
        <div className="toolbar-title"><h2>Needs your attention</h2><button className="text-button" onClick={() => go('library')}>View all</button></div>
        {attention.length ? <ul className="simple-list">{attention.map(({ version, overdue: late }) => <li key={`${version._id}${late}`}>
          <button className="document-link" onClick={() => open(version.documentId, version._id)}><span className="file-icon" style={{ fontSize: 10, fontWeight: 700 }}>{fileTag(version.fileName)}</span>
            <span><strong>{doc(version.documentId)?.title}</strong><small>{doc(version.documentId)?.code} · {findPerson(data.people, version.authorId)} · v{version.number}</small></span></button>
          {late ? <Chip tone="rose">Review overdue</Chip> : <StatusBadge status={version.status}/>}</li>)}</ul>
          : <Empty title="Nothing needs attention">New submissions and review dates will show up here.</Empty>}
      </section>
      <section className="panel">
        <div className="toolbar-title"><h2>Upcoming reviews</h2></div>
        {upcoming.length ? <ul className="simple-list">{upcoming.slice(0, 6).map(({ doc: item, version }) => <li key={version._id}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <span style={{ width: 44, flexShrink: 0, textAlign: 'center', padding: '4px 0', borderRadius: 8, background: 'var(--purple-pale)', color: 'var(--purple-dark)', fontSize: 11, fontWeight: 600, lineHeight: 1.2 }}>{month(version.reviewDueOn)}<br/><b style={{ fontSize: 16 }}>{version.reviewDueOn.slice(8, 10)}</b></span>
            <button className="document-link" onClick={() => open(item._id, version._id)}><span><strong style={{ fontSize: 13 }}>{item.title}</strong><small>{item.code}</small></span></button></span></li>)}</ul>
          : <Empty title="No reviews due soon"/>}
      </section>
    </div>
  </>;
}
