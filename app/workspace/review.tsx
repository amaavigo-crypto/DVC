'use client';
// Review & compare panel. Layout, tabs and Tailwind classes follow the HR portal's ReviewDocumentModal.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FileText, Info, Loader2, Sparkles, Split } from 'lucide-react';
import type { Comparison } from '@/lib/compare';
import type { DocumentRecord, Version, WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { dateLabel, findPerson } from './ui';

type Tab = 'sideBySide' | 'summary' | 'fullText';
const comparable = (version: Version) => /\.(docx|txt|md)$/i.test(version.fileName);

const typeBadge = {
  modified: ['Point modified', 'bg-amber-500/20 text-amber-300 border-amber-500/40'],
  added: ['New point added', 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'],
  removed: ['Point removed', 'bg-rose-500/20 text-rose-300 border-rose-500/40'],
  unchanged: ['Unchanged point', 'bg-slate-800 text-slate-400 border-slate-700'],
} as const;

export function ReviewPanel({ data, doc, version, versions, act, fullDocument, onFullTab }: {
  data: WorkspaceData; doc: DocumentRecord; version: Version; versions: Version[]; act: Act; fullDocument: ReactNode; onFullTab?: (open: boolean) => void;
}) {
  const earlier = versions.filter((item) => item.sequence < version.sequence).sort((a, b) => b.sequence - a.sequence);
  const live = earlier.find((item) => item._id === doc.publishedId);
  const [baseline, setBaseline] = useState(earlier[0]?._id || '');
  const [tab, setTab] = useState<Tab>(earlier.length ? 'sideBySide' : 'fullText');
  const [mode, setMode] = useState<'cards' | 'lines'>('cards');
  const [filter, setFilter] = useState<'all' | 'changed'>('changed');
  const [result, setResult] = useState<Comparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState('');
  const actRef = useRef(act);
  actRef.current = act; // `act` is recreated on every render; keep the latest without refetching
  const base = earlier.find((item) => item._id === baseline);
  const supported = comparable(version) && !!base && comparable(base);

  useEffect(() => { onFullTab?.(tab === 'fullText'); return () => onFullTab?.(false); }, [tab, onFullTab]);
  useEffect(() => {
    setResult(null); setProblem('');
    if (!baseline || !supported) return;
    let current = true;
    setLoading(true);
    actRef.current<Comparison>('compare', { beforeId: baseline, afterId: version._id })
      .then((value) => { if (current) setResult(value); })
      .catch((error) => { if (current) setProblem(error instanceof Error ? error.message : 'The comparison failed.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [baseline, version._id, supported]);

  const changed = result?.points.filter((point) => point.type !== 'unchanged') || [];
  const tabs: [Tab, string, ReactNode][] = [
    ['sideBySide', 'Side-by-side version diff', <Split key="a" className="h-3.5 w-3.5" />],
    ['summary', 'Change summary & highlights', <Sparkles key="b" className="h-3.5 w-3.5" />],
    ['fullText', 'Full submitted document', <FileText key="c" className="h-3.5 w-3.5" />],
  ];
  const unavailable = !earlier.length ? 'This is the first version, so there is nothing to compare it with yet.'
    : !supported ? 'Side-by-side comparison supports Word .docx, .txt and .md files. Use the full document tab to read this version.' : '';

  return <div className="-mx-5 -mb-5 text-left font-[Inter,system-ui,sans-serif]">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-y border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
      <span><span className="text-slate-500">Category:</span> <b className="text-slate-800">{doc.category}</b></span>
      <span><span className="text-slate-500">Effective:</span> <b className="font-mono text-[#6050D0]">{dateLabel(version.effectiveOn)}</b></span>
      <span><span className="text-slate-500">Re-review:</span> <b className="font-mono text-slate-800">{dateLabel(version.reviewDueOn)}</b></span>
      <span><span className="text-slate-500">Acknowledgement:</span> <b className="text-slate-800">{doc.acknowledge ? 'Mandatory' : 'Optional'}</b></span>
    </div>
    <div className="flex space-x-4 border-b border-slate-200 bg-white px-5 pt-3" role="tablist">
      {tabs.map(([key, label, icon]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
        className={`flex items-center space-x-1.5 border-0 border-b-2 bg-transparent pb-3 text-xs font-bold transition-all ${tab === key ? 'border-[#6050D0] text-[#6050D0]' : 'border-transparent text-slate-500 hover:text-slate-900'}`}>
        {icon}<span>{label}</span></button>)}
    </div>
    <div className="space-y-4 bg-slate-50 p-5">
      {tab !== 'fullText' && unavailable && <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600"><Info className="mr-2 inline h-4 w-4 text-[#6050D0]" />{unavailable}</div>}
      {tab !== 'fullText' && !unavailable && loading && <div className="py-16 text-center text-xs text-slate-500"><Loader2 className="mx-auto mb-2 h-7 w-7 animate-spin text-[#6050D0]" />Analysing version differences…</div>}
      {tab !== 'fullText' && problem && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">{problem}</div>}

      {tab === 'sideBySide' && result && <>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
          <div className="flex items-center space-x-2.5">
            <Info className="h-4 w-4 shrink-0 text-[#6050D0]" /><span className="font-semibold text-slate-900">Comparing against:</span>
            <select value={baseline} onChange={(event) => setBaseline(event.target.value)} aria-label="Earlier version to compare with"
              className="w-auto cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900">
              {earlier.map((item) => <option key={item._id} value={item._id}>v{item.number} ({item.status.replace('_', ' ').toLowerCase()}){item._id === live?._id ? ' (live published)' : item._id === earlier[0]._id ? ' (previous version)' : ''}</option>)}
            </select>
          </div>
          <div className="flex items-center space-x-3 text-slate-500">
            <div className="flex items-center space-x-1 rounded-xl bg-slate-100 p-1 font-semibold">
              {([['cards', 'Point-by-point view'], ['lines', 'Line table']] as const).map(([key, label]) => <button key={key} type="button" onClick={() => setMode(key)}
                className={`cursor-pointer rounded-lg border-0 px-2.5 py-1 text-xs ${mode === key ? 'bg-white font-bold text-[#6050D0] shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>)}
            </div>
            <span>Similarity: <b className="text-slate-900">{result.stats.similarity}%</b></span>
          </div>
        </div>

        {mode === 'cards' ? <>
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs sm:flex-row sm:items-center">
            <div className="flex items-center space-x-2 font-bold text-slate-900"><Split className="h-4 w-4 text-[#6050D0]" /><span>Side-by-side comparison with point highlights</span></div>
            <div className="flex shrink-0 items-center space-x-1 rounded-xl bg-slate-100 p-1 font-semibold">
              {([['all', `All points (${result.points.length})`], ['changed', `Changed points (${changed.length})`]] as const).map(([key, label]) =>
                <button key={key} type="button" onClick={() => setFilter(key)} className={`cursor-pointer rounded-lg border-0 px-2.5 py-1 ${filter === key ? 'bg-white font-bold text-slate-900 shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>)}
            </div>
          </div>
          {(filter === 'all' ? result.points : changed).map((point) => <div key={point.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 text-xs font-bold text-white">
              <div className="flex min-w-0 items-center space-x-2"><span className="rounded bg-[#6050D0] px-2.5 py-0.5 text-[11px] font-extrabold uppercase">{point.pointNumber}</span><span className="max-w-lg truncate text-slate-200">{point.title}</span></div>
              <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${typeBadge[point.type][1]}`}>{typeBadge[point.type][0]}</span>
            </div>
            <div className="grid grid-cols-1 divide-y divide-slate-200 text-xs md:grid-cols-2 md:divide-x md:divide-y-0">
              <div className={`p-4 ${point.type === 'removed' ? 'bg-rose-50/40' : point.type === 'modified' ? 'bg-amber-50/20' : 'bg-slate-50/50'}`}>
                <div className="mb-2 flex justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500"><span>Earlier (v{base?.number})</span>{point.type === 'removed' && <span className="font-semibold text-rose-600">[Removed]</span>}</div>
                <div className="whitespace-pre-wrap leading-relaxed text-slate-700">{point.oldWords.length ? point.oldWords.map((word, index) => word.changed
                  ? <span key={index} className="rounded bg-rose-100 px-0.5 font-medium text-rose-800 line-through">{word.text}</span> : <span key={index}>{word.text}</span>)
                  : <span className="italic text-slate-400">{point.oldText}</span>}</div>
              </div>
              <div className={`p-4 ${point.type === 'added' ? 'bg-emerald-50/40' : point.type === 'modified' ? 'bg-brand-50/40' : 'bg-white'}`}>
                <div className="mb-2 flex justify-between text-[11px] font-bold uppercase tracking-wider text-[#6050D0]"><span>New revision (v{version.number})</span>{point.type === 'added' && <span className="font-semibold text-emerald-600">[Added]</span>}</div>
                <div className="whitespace-pre-wrap leading-relaxed text-slate-900">{point.newWords.length ? point.newWords.map((word, index) => word.changed
                  ? <span key={index} className="rounded bg-brand-200/90 px-0.5 font-bold text-slate-900">{word.text}</span> : <span key={index}>{word.text}</span>)
                  : <span className="italic text-slate-400">{point.newText}</span>}</div>
              </div>
            </div>
            {point.type !== 'unchanged' && <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] font-medium text-slate-600">{point.summary}</div>}
          </div>)}
          {filter === 'changed' && !changed.length && <div className="rounded-xl bg-white p-4 text-center text-xs text-slate-500">No text changes between v{base?.number} and v{version.number}.</div>}
        </> : <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white font-mono text-xs">
          <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5 font-sans text-xs font-bold text-white">
            <div className="flex items-center space-x-2"><span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">{base?._id === live?._id ? 'LIVE BASELINE' : 'EARLIER VERSION'}</span><span>v{base?.number}</span></div>
            <div className="flex items-center space-x-2 border-l border-slate-800 pl-4"><span className="rounded bg-[#6050D0] px-2 py-0.5 text-[11px]">NEW VERSION</span><span>v{version.number}</span></div>
          </div>
          <div className="max-h-[55vh] divide-y divide-slate-200 overflow-auto">
            {result.rows.map((row, index) => <div key={index} className="grid grid-cols-2 text-[12px] leading-relaxed">
              <div className={`flex items-start space-x-3 border-r border-slate-200 p-2 ${row.left?.kind === 'removed' ? 'bg-slate-100 text-slate-500 line-through' : row.left?.kind === 'modified' ? 'bg-brand-50/70 font-medium text-slate-800' : 'bg-white text-slate-700'}`}>
                <span className="w-6 shrink-0 select-none text-right text-[10px] text-slate-400">{row.left?.n || ''}</span><pre className="m-0 flex-1 whitespace-pre-wrap break-words font-mono">{row.left?.text || ' '}</pre></div>
              <div className={`flex items-start space-x-3 p-2 ${row.right?.kind === 'added' ? 'bg-brand-50 font-medium text-slate-900' : row.right?.kind === 'modified' ? 'bg-brand-50/70 font-medium text-slate-900' : 'bg-white text-slate-700'}`}>
                <span className="w-6 shrink-0 select-none text-right text-[10px] text-slate-400">{row.right?.n || ''}</span><pre className="m-0 flex-1 whitespace-pre-wrap break-words font-mono">{row.right?.text || ' '}</pre></div>
            </div>)}
          </div>
        </div>}
      </>}

      {tab === 'summary' && <div className="space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="m-0 flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-slate-700"><Sparkles className="h-4 w-4 text-[#6050D0]" /><span>Author&apos;s change summary</span></h3>
            <span className="font-mono text-[11px] text-slate-500">By <b className="text-slate-900">{findPerson(data.people, version.authorId)}</b></span>
          </div>
          <p className="m-0 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm font-medium leading-relaxed text-slate-800">{version.summary || 'No change summary was submitted with this version.'}</p>
        </div>
        {result && <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
            <div><h4 className="m-0 flex items-center space-x-2 text-sm font-bold text-slate-900"><Sparkles className="h-4 w-4 text-[#6050D0]" /><span>Point-by-point summary (v{base?.number} → v{version.number})</span></h4>
              <p className="m-0 mt-0.5 text-xs text-slate-500">{result.stats.additions} lines added, {result.stats.removals} removed, {result.stats.modifications} changed.</p></div>
            <span className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-[#6050D0]">{changed.length} point change{changed.length === 1 ? '' : 's'}</span>
          </div>
          <div className="space-y-2.5">
            {changed.length ? changed.map((point) => <div key={point.id} className="flex items-start space-x-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed">
              <span className="shrink-0 rounded bg-[#6050D0] px-2 py-0.5 text-[11px] font-extrabold text-white">{point.pointNumber}</span>
              <div className="flex-1"><b className="text-slate-900">{point.title}: </b><span className="font-medium text-slate-800">{point.summary}</span></div></div>)
              : <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">No text changes detected.</div>}
          </div>
        </div>}
      </div>}

      {tab === 'fullText' && fullDocument}
    </div>
  </div>;
}
