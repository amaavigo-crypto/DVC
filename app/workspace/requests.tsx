'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, ChevronDown, ChevronRight, FileText, GitBranch, Inbox, Layers, MessageSquare, Plus, Search, Tag } from 'lucide-react';
import { can, suggestionCategories, type Suggestion, type SuggestionCategory, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { Avatar, bareSelect, FilterField, filterCard, HeroCard, IdChip, KpiCard, KpiGrid, searchInput } from './chrome';
import { dateLabel, Modal } from './ui';

/**
 * Policy Requests, copied from the HR portal's Policy Requests screen (PolicySuggestionsDashboard):
 * the same hero, number cards, filters, "group by document" and "all suggestions" views, and suggestion cards.
 * DVC adds the accept / decline step that the HR copy leaves out.
 */
const CATEGORY_STYLE: Record<SuggestionCategory, string> = {
  IMPROVEMENT: 'bg-violet-50 text-violet-700 border-violet-200', CLARITY: 'bg-blue-50 text-blue-700 border-blue-200',
  OPERATIONAL: 'bg-emerald-50 text-emerald-700 border-emerald-200', TYPO_CORRECTION: 'bg-purple-50 text-purple-700 border-purple-200',
  POLICY_CHANGE: 'bg-rose-50 text-rose-700 border-rose-200', GENERAL: 'bg-slate-50 text-slate-700 border-slate-200',
};
const STATUS: Record<Suggestion['status'], { label: string; style: string }> = {
  OPEN: { label: 'Pending review', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  ACCEPTED: { label: 'Accepted for revision', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  DECLINED: { label: 'Dismissed', style: 'bg-slate-100 text-slate-500 border-slate-200' },
};
const today = () => new Date().toISOString().slice(0, 10);

export function PolicyRequests({ data, act, revise, open }: { data: WorkspaceData; act: Act; revise: (documentId: string) => void; open: (documentId: string) => void }) {
  const [search, setSearch] = useState('');
  const [docFilter, setDocFilter] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [view, setView] = useState<'grouped' | 'feed'>('grouped');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<'new' | Suggestion | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reviewer = can(data.person, 'suggestion.review');
  const author = can(data.person, 'doc.create');

  const published = useMemo(() => data.documents.filter((doc) => !doc.archived && doc.publishedId), [data.documents]);
  const byId = useMemo(() => new Map(published.map((doc) => [doc._id, doc])), [published]);
  const mine = useMemo(() => data.suggestions.filter((item) => !item.documentId || byId.has(item.documentId)), [data.suggestions, byId]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mine.filter((item) => {
      const doc = item.documentId ? byId.get(item.documentId) : undefined;
      const text = `${item.title} ${item.body} ${item.authorName} ${doc?.title || ''} ${doc?.code || ''}`.toLowerCase();
      return (!q || text.includes(q)) && (docFilter === 'ALL' || item.documentId === docFilter) && (category === 'ALL' || (item.category || 'GENERAL') === category);
    });
  }, [mine, search, docFilter, category, byId]);
  const reviewDue = (documentId: string) => data.versions.find((version) => version._id === byId.get(documentId)?.publishedId)?.reviewDueOn || '';
  const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const dueSoon = published.filter((doc) => { const due = reviewDue(doc._id); return due && due <= soon; });
  const withFeedback = new Set(mine.filter((item) => item.documentId).map((item) => item.documentId)).size;
  const groups = published.filter((doc) => docFilter === 'ALL' || doc._id === docFilter).map((doc) => ({ doc, items: filtered.filter((item) => item.documentId === doc._id) }));
  const general = filtered.filter((item) => !item.documentId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError('');
    try {
      if (form === 'new') await act('suggest', values);
      else if (form) await act('decideSuggestion', { ...values, suggestionId: form._id });
      setForm(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save.'); }
    finally { setBusy(false); }
  }
  const card = (item: Suggestion, showDocument: boolean) => {
    const doc = item.documentId ? byId.get(item.documentId) : undefined;
    const style = CATEGORY_STYLE[item.category || 'GENERAL'];
    return <div key={item._id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-violet-200 sm:p-5">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          {showDocument && (doc ? <IdChip>{doc.code}</IdChip> : <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">General</span>)}
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${style}`}>{suggestionCategories[item.category || 'GENERAL']}</span>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS[item.status].style}`}>{STATUS[item.status].label}</span>
        </div>
        <div className="font-mono text-[11px] text-slate-400">Submitted {dateLabel(item.at)}</div>
      </div>
      <div>
        <h4 className="text-sm font-bold leading-snug text-slate-900">{item.title}</h4>
        <p className="mt-1.5 whitespace-pre-line rounded-xl border border-slate-200/80 bg-white p-3.5 text-xs leading-relaxed text-slate-700">“{item.body}”</p>
        {item.note && <p className="mt-2 rounded-xl bg-violet-50 p-3 text-xs text-violet-900"><strong>Response:</strong> {item.note}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-2 text-xs text-slate-500">
        <div className="flex items-center gap-2"><Avatar name={item.authorName}/><span>Submitted by <strong className="text-slate-800">{item.authorName}</strong></span></div>
        {item.status === 'OPEN' && reviewer && <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50" onClick={() => setForm(item)}>Review</button>}
      </div>
    </div>;
  };
  const empty = (title: string, hint: string) => <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">
    <Inbox className="mx-auto mb-2 h-12 w-12 text-slate-300"/><p className="text-sm font-bold text-slate-700">{title}</p><p className="mx-auto mt-1 max-w-md text-xs text-slate-400">{hint}</p></div>;

  return <>
    <HeroCard icon={MessageSquare} title="Policy Requests" badge="Employee feedback & re-review"
      subtitle="Live feed of feedback, clarity requests and suggestions on your published policies. Reviewers accept or dismiss each one, and authors can start a revision from it."
      actions={can(data.person, 'doc.suggest') ? <button type="button" onClick={() => setForm('new')} className="inline-flex items-center gap-2 rounded-xl bg-[#6d4cf0] px-5 py-3 text-sm font-bold text-white shadow-md shadow-violet-500/30 hover:bg-[#5b3be0]"><Plus className="h-4 w-4"/>New suggestion</button> : undefined}/>
    <KpiGrid cols={4}>
      <KpiCard tone="violet" icon={MessageSquare} label="Total suggestions" value={mine.length} hint={`Across ${withFeedback} policies`}/>
      <KpiCard tone="blue" icon={FileText} label="Policies with feedback" value={withFeedback} hint="Published documents receiving input"/>
      <KpiCard tone="rose" icon={Calendar} label="Due in ≤ 2 days" value={dueSoon.length} hint="Scheduled periodic re-reviews"/>
      <KpiCard tone="green" icon={Layers} label="Feedback categories" value={new Set(mine.map((item) => item.category || 'GENERAL')).size} hint="Different improvement areas"/>
    </KpiGrid>
    <div className={filterCard}>
      <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
        <input type="text" aria-label="Search suggestions" placeholder="Search suggestions, documents, people…" value={search} onChange={(e) => setSearch(e.target.value)} className={searchInput}/></div>
      <FilterField icon={FileText} label="Document:">
        <select value={docFilter} onChange={(e) => setDocFilter(e.target.value)} className={`${bareSelect} max-w-[12rem]`}><option value="ALL">All published</option>
          {published.map((doc) => <option key={doc._id} value={doc._id}>{doc.code} — {doc.title}</option>)}</select></FilterField>
      <FilterField icon={Tag} label="Category:">
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={bareSelect}><option value="ALL">All categories</option>
          {Object.entries(suggestionCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></FilterField>
      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-100 bg-slate-50 p-1">
        {([['grouped', 'Group by document'], ['feed', `All suggestions (${filtered.length})`]] as const).map(([mode, label]) =>
          <button key={mode} type="button" onClick={() => setView(mode)} className={`rounded-lg px-3.5 py-2 text-sm font-bold transition-all ${view === mode ? 'bg-[#6d4cf0] text-white shadow-md shadow-violet-500/25' : 'text-slate-700 hover:bg-white'}`}>{label}</button>)}
      </div>
    </div>
    {view === 'grouped' ? <div className="space-y-4">
      {!groups.length && !general.length ? empty(published.length ? 'No suggestions match your filters' : 'No published policy documents yet', published.length ? 'Try clearing your search or adjusting filters.' : 'Documents must be approved and published before they appear here for suggestions.') : <>
        {groups.map(({ doc, items }) => {
          const isOpen = expanded[doc._id] ?? items.length > 0;
          const due = reviewDue(doc._id);
          return <div key={doc._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <div role="button" tabIndex={0} onClick={() => setExpanded({ ...expanded, [doc._id]: !isOpen })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded({ ...expanded, [doc._id]: !isOpen }); } }}
              className="flex cursor-pointer flex-col justify-between gap-3 border-b border-slate-200/80 bg-violet-50/40 p-4 transition-colors hover:bg-violet-50/70 sm:flex-row sm:items-center sm:p-5">
              <div className="flex min-w-0 items-center gap-3">
                {isOpen ? <ChevronDown className="h-5 w-5 shrink-0 text-slate-400"/> : <ChevronRight className="h-5 w-5 shrink-0 text-slate-400"/>}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><IdChip>{doc.code}</IdChip><span className="text-[11px] font-semibold text-slate-500">{doc.category}</span>
                    <span className="text-[11px] text-slate-400">•</span><span className="truncate text-[11px] font-medium text-slate-600">{data.departments.find((item) => item._id === doc.departmentId)?.name || 'All departments'}</span></div>
                  <h2 className="mt-1 truncate !text-sm font-bold text-slate-900">{doc.title}</h2>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
                {due && <div className="hidden text-right md:block"><span className="block text-[10px] font-bold uppercase text-slate-400">Re-review due</span>
                  <span className={`font-mono text-xs font-semibold ${due < today() ? 'text-rose-600' : 'text-slate-700'}`}>{dateLabel(due)}</span></div>}
                <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${items.length ? 'bg-violet-100 text-violet-700' : 'bg-slate-100 text-slate-500'}`}><MessageSquare className="h-3.5 w-3.5"/>{items.length} suggestion{items.length === 1 ? '' : 's'}</span>
                {author && (can(data.person, 'doc.archive') || doc.ownerId === data.person._id) && <button type="button" onClick={(e) => { e.stopPropagation(); revise(doc._id); }} title="Author the next revision using these suggestions"
                  className="inline-flex items-center gap-1 rounded-xl bg-[#6d4cf0] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#5b3be0]"><GitBranch className="h-3.5 w-3.5"/>Revise document</button>}
                <button type="button" onClick={(e) => { e.stopPropagation(); open(doc._id); }} className="hidden text-xs font-bold text-[#6d4cf0] hover:underline lg:block">Open</button>
              </div>
            </div>
            {isOpen && <div className="space-y-4 bg-white p-4 sm:p-5">{items.length ? items.map((item) => card(item, false))
              : <div className="p-6 text-center text-xs text-slate-400"><p>No suggestions recorded for this document yet.</p></div>}</div>}
          </div>;
        })}
        {general.length > 0 && <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="border-b border-slate-200/80 bg-violet-50/40 px-5 py-4"><h2 className="!text-sm font-bold text-slate-900">General suggestions</h2><p className="text-xs text-slate-500">Not tied to a specific document.</p></div>
          <div className="space-y-4 p-4 sm:p-5">{general.map((item) => card(item, false))}</div></div>}
      </>}
    </div> : <div className="space-y-4">{filtered.length ? filtered.map((item) => card(item, true)) : empty('No suggestions match your filters', 'Try clearing your search or adjusting filters.')}</div>}

    {form && <Modal title={form === 'new' ? 'New suggestion' : `Review: ${form.title}`} close={() => { if (!busy) { setForm(null); setError(''); } }}>
      <form className="flow" onSubmit={submit}>
        {form === 'new' ? <>
          <label>Title<input required name="title" maxLength={160}/></label>
          <label>Published document<select name="documentId"><option value="">General suggestion</option>{published.map((doc) => <option key={doc._id} value={doc._id}>{doc.code} — {doc.title}</option>)}</select></label>
          <label>Category<select name="category" defaultValue="GENERAL">{Object.entries(suggestionCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>Suggestion<textarea required name="body" maxLength={5000} rows={4}/></label>
        </> : <>
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">“{form.body}”</p>
          <label>Decision<select name="status"><option value="ACCEPTED">Accept for revision</option><option value="DECLINED">Dismiss</option></select></label>
          <label>Response<textarea name="note" rows={3} maxLength={2000}/></label></>}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="form-actions"><button className="button primary" disabled={busy}>{busy ? 'Saving…' : <><CheckCircle2 size={16}/> Save</>}</button></div>
      </form></Modal>}
  </>;
}
