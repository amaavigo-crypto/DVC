'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Eye, FileText, GitBranch, Layers, MessageSquarePlus, Plus, RotateCcw, ShieldCheck, Users } from 'lucide-react';
import { audience, can, type DocumentRecord, type Version, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { Chip, HeroCard, KpiCard, KpiGrid, Progress, Tabs } from './chrome';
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

export function StaffHome({ data, open, go, newDocument }: { data: WorkspaceData; open: (id: string, versionId?: string) => void; go: (tab: string) => void; newDocument: () => void }) {
  const me = data.person;
  const { documents, versions } = scope(data);
  const canAuthor = can(me, 'doc.create');
  const approver = can(me, 'doc.review', 'doc.publish');
  const count = (status: Version['status']) => versions.filter((version) => version.status === status).length;
  const pending = versions.filter((version) => version.status === 'IN_REVIEW' || version.status === 'APPROVED');
  const dueSoon = versions.filter((version) => version.status === 'PUBLISHED' && soon(version));
  const openSuggestions = data.suggestions.filter((item) => item.status === 'OPEN').length;
  const radar = documents.flatMap((doc) => {
    const version = publishedFor(data, doc);
    if (!version || !doc.acknowledge) return [];
    const people = data.people.filter((person) => audience(person, doc));
    const signed = people.filter((person) => data.acknowledgements.some((ack) => ack.versionId === version._id && ack.userId === person._id)).length;
    return people.length ? [{ doc, version, total: people.length, signed }] : [];
  }).sort((a, b) => a.signed / a.total - b.signed / b.total).slice(0, 5);
  return <>
    <HeroCard icon={Layers} title={approver && !canAuthor ? 'Approver & governance' : 'Document control'} badge={approver && !canAuthor ? 'Reviewer' : canAuthor ? 'Creator' : 'Administrator'}
      subtitle="Create documents, move them through review, and keep every published version under control."
      actions={canAuthor ? <button className="button primary" onClick={newDocument}><Plus size={17}/> New document</button> : undefined}/>
    <KpiGrid cols={5}>
      <KpiCard icon={Layers} tone="violet" label="Total masters" value={documents.length} hint="Permanent document records" onClick={() => go('library')}/>
      <KpiCard icon={CheckCircle2} tone="green" label="Published (live)" value={documents.filter((doc) => doc.publishedId).length} hint="Versions in use"/>
      <KpiCard icon={Eye} tone="blue" label="In review" value={count('IN_REVIEW')} hint="Waiting for a decision" onClick={approver ? () => go('review') : undefined}/>
      <KpiCard icon={AlertTriangle} tone="amber" label="Revision required" value={count('REVISION_REQUIRED')} hint="Needs changes before approval"/>
      <KpiCard icon={RotateCcw} tone="rose" label="Superseded" value={count('SUPERSEDED')} hint="Previous versions"/>
    </KpiGrid>
    <div className="home-columns">
      <section className="panel">
        <div className="toolbar-title"><div><h2>{approver ? 'Needs a decision' : 'Latest activity on your documents'}</h2><p>{approver ? 'Drafts in review and approved versions waiting to be published.' : 'Versions that are in review or waiting to publish.'}</p></div>
          {approver && <button className="text-button" onClick={() => go('review')}>Open review queue</button>}</div>
        {pending.length ? <ul className="simple-list">{pending.slice(0, 6).map((version) => <li key={version._id}>
          <div><button className="text-button" onClick={() => open(version.documentId, version._id)}>{data.documents.find((doc) => doc._id === version.documentId)?.title}</button>
            <small>v{version.number} · {findPerson(data.people, version.authorId)} · {dateLabel(version.createdAt)}</small></div><StatusBadge status={version.status}/></li>)}</ul>
          : <Empty title="Nothing waiting">New submissions will show up here.</Empty>}
      </section>
      <section className="panel">
        <div className="toolbar-title"><div><h2>Compliance radar</h2><p>Published documents with the lowest acknowledgement rate.</p></div>
          <button className="text-button" onClick={() => go('compliance')}>Open tracker</button></div>
        {radar.length ? <ul className="simple-list">{radar.map(({ doc, version, total, signed }) => <li key={doc._id}>
          <div><button className="text-button" onClick={() => open(doc._id, version._id)}>{doc.title}</button><small>v{version.number} · {signed} of {total} acknowledged</small></div>
          <Progress value={(signed / total) * 100} tone={signed === total ? 'green' : signed / total < .5 ? 'rose' : 'amber'}/></li>)}</ul>
          : <Empty title="No acknowledgements required">Documents that require acknowledgement appear here once published.</Empty>}
      </section>
    </div>
    <div className="home-columns">
      <section className="panel">
        <div className="toolbar-title"><div><h2>Review dates coming up</h2><p>Published documents due for review in the next 30 days.</p></div></div>
        {dueSoon.length ? <ul className="simple-list">{dueSoon.sort((a, b) => a.reviewDueOn.localeCompare(b.reviewDueOn)).slice(0, 6).map((version) => <li key={version._id}>
          <button className="text-button" onClick={() => open(version.documentId, version._id)}>{data.documents.find((doc) => doc._id === version.documentId)?.title} · v{version.number}</button>
          <Chip tone={version.reviewDueOn < new Date().toISOString().slice(0, 10) ? 'rose' : 'amber'}>{dateLabel(version.reviewDueOn)}</Chip></li>)}</ul>
          : <Empty title="No reviews due soon"/>}
      </section>
      <section className="panel">
        <div className="toolbar-title"><div><h2>Team and suggestions</h2><p>Who is in your workspace and what they are asking for.</p></div></div>
        <KpiGrid cols={3}>
          <KpiCard icon={Users} tone="violet" label="People" value={data.people.length}/>
          <KpiCard icon={MessageSquarePlus} tone="blue" label="Open suggestions" value={openSuggestions} onClick={() => go('suggestions')}/>
          <KpiCard icon={GitBranch} tone="green" label="Departments" value={data.departments.length}/>
        </KpiGrid>
        {can(me, 'audit.view') && <p style={{ padding: '0 1rem 1rem', color: 'var(--muted)' }}><ShieldCheck size={14} style={{ verticalAlign: '-2px' }}/> Every action is written to the audit trail.</p>}
      </section>
    </div>
  </>;
}
