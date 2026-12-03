'use client';

import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { ChevronRight, Download, Folder, FolderPlus, Grid2X2, List, MoreVertical, Search, Trash2, Upload, Users } from 'lucide-react';
import { libraryCommand, request, uploadWithProgress } from '@/lib/client';
import type { Department, DocumentRecord, Person } from '@/lib/model';
import { documentMime, type LibraryAccess, type LibraryEntry, type LibraryFile, type LibraryFolder, type UploadedFile } from '@/lib/library-model';
import { daysLeft, filtersActive, folderTree, matchesFilters, noFilters, sortEntries, trashDays, type FileKind, type Filters, type SortKey } from '@/lib/library-rules';
import { dateLabel, Empty, findPerson, Modal } from './ui';
import { FilePreview, previewable } from './preview';

function useLibrary(revision = 0) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const value = await (await request('/api/library', { signal })).json();
      if (!signal?.aborted) { setEntries(value); setError(''); }
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : 'Could not open the Library.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal);
    return () => controller.abort();
  }, [revision, load]);
  const add = (entry: LibraryEntry) => setEntries((previous) => [...previous.filter((item) => item._id !== entry._id), entry]);
  return { entries, loading, error, add, reload: () => load() };
}

function sizeLabel(bytes: number) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

const tag = (name: string) => /\.pdf$/i.test(name) ? 'PDF' : /\.docx?$/i.test(name) ? 'DOC' : (name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase();
const kinds: Record<FileKind | 'all', string> = { all: 'All types', word: 'Word', pdf: 'PDF', text: 'Text', video: 'Video', other: 'Other' };
const field = 'h-10 w-auto rounded-lg border border-gray-300 bg-white pl-3 pr-9 text-sm text-gray-700 outline-none focus:border-brand-500';
const dragType = 'application/x-dvc-library';
const accepts = (event: DragEvent) => [...event.dataTransfer.types].some((type) => type === 'Files' || type === dragType);
const post = (body: Record<string, unknown>) => request('/api/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

type Action = 'open' | 'download' | 'rename' | 'move' | 'access' | 'delete';
interface Manage {
  selected: Set<string>; toggle: (id: string) => void; setAll: (ids: string[]) => void; act: (entry: LibraryEntry, action: Action) => void;
  dropFiles: (files: File[], folderId: string | null) => void; dropMove: (ids: string[], folderId: string | null) => void;
}

function accessLabel(folder: LibraryFolder, departments: Department[]) {
  return folder.access === 'company' ? 'Shared with everyone' : folder.access === 'department' ? `Shared with ${departments.find((item) => item._id === folder.departmentId)?.name || 'a department'}` : '';
}

/** Opens next to its button (fixed position) so scrolling tables and rounded cards never clip it. */
function EntryMenu({ entry, act }: { entry: LibraryEntry; act: (action: Action) => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    window.addEventListener('click', close); window.addEventListener('scroll', close, true); window.addEventListener('resize', close);
    return () => { window.removeEventListener('click', close); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [at]);
  const item = (action: Action, label: string, danger = false) => <button type="button" role="menuitem" className={`block w-full px-3.5 py-2 text-left text-sm hover:bg-gray-50 ${danger ? 'text-red-700' : 'text-gray-700'}`}
    onClick={() => { setAt(null); act(action); }}>{label}</button>;
  return <>
    <button type="button" aria-label={`Actions for ${entry.name}`} aria-haspopup="menu" aria-expanded={!!at} className="rounded-full p-1 text-gray-500 hover:bg-gray-100"
      onClick={(event) => { event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); setAt(at ? null : { x: Math.max(8, Math.min(box.right - 176, window.innerWidth - 190)), y: Math.max(8, Math.min(box.bottom + 4, window.innerHeight - 260)) }); }}><MoreVertical size={17}/></button>
    {at && <div role="menu" className="fixed z-50 w-44 rounded-xl border border-gray-200 bg-white py-1.5 shadow-lg" style={{ left: at.x, top: at.y }} onClick={(event) => event.stopPropagation()}>
      {item('open', entry.kind === 'folder' ? 'Open' : 'Open and preview')}
      {entry.kind === 'file' && item('download', 'Download')}
      {entry.canEdit && item('rename', 'Rename')}
      {entry.canEdit && item('move', 'Move to…')}
      {entry.canEdit && entry.kind === 'folder' && item('access', 'Who can see this…')}
      {entry.canEdit && item('delete', 'Move to Trash', true)}
    </div>}
  </>;
}

function Directory({ entries, people, departments, current, change, choose, loading, error, picker = false, manage }: {
  entries: LibraryEntry[]; people: Person[]; departments: Department[]; current: string | null; change: (id: string | null) => void;
  choose: (file: LibraryFile) => void; loading: boolean; error: string; picker?: boolean; manage?: Manage;
}) {
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'name', desc: false });
  const [grid, setGrid] = useState(!picker);
  const [hover, setHover] = useState<string | null | undefined>(undefined);
  const names = new Map(entries.map((entry) => [entry._id, entry]));
  const path: LibraryEntry[] = [];
  let ancestor = current ? names.get(current) : undefined;
  while (ancestor && path.length < 50) { path.unshift(ancestor); ancestor = ancestor.parentId ? names.get(ancestor.parentId) : undefined; }
  const searching = filtersActive(filters);
  const matching = entries.filter((entry) => {
    if (picker && entry.kind === 'file' && !documentMime(entry.name)) return false;
    return searching ? matchesFilters(entry, filters) : (names.has(entry.parentId || '') ? entry.parentId : null) === current;
  });
  const ordered = sortEntries(matching, sort.key, sort.desc);
  const folders = ordered.filter((item) => item.kind === 'folder');
  const files = ordered.filter((item) => item.kind === 'file');
  const owners = [...new Set(entries.map((entry) => entry.ownerId))];
  const count = (id: string) => entries.filter((item) => item.parentId === id).length;
  const owner = (entry: LibraryEntry) => findPerson(people, entry.ownerId);
  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const go = (id: string | null) => { change(id); setFilters(noFilters); };
  const open = (entry: LibraryEntry) => { if (entry.kind === 'folder') go(entry._id); else choose(entry); };
  const parentName = (entry: LibraryEntry) => (entry.parentId && names.get(entry.parentId)?.name) || 'Library';
  const sub = (entry: LibraryEntry) => {
    if (entry.kind === 'folder') return [`${count(entry._id)} item${count(entry._id) === 1 ? '' : 's'}`, accessLabel(entry, departments)].filter(Boolean).join(' · ');
    return searching ? `${parentName(entry)} · ${sizeLabel(entry.size)}` : `${sizeLabel(entry.size)} · ${dateLabel(entry.createdAt)}${picker ? '' : ` · ${owner(entry)}`}`;
  };

  const dropOn = (folderId: string | null) => manage ? {
    onDragOver: (event: DragEvent) => { if (accepts(event)) { event.preventDefault(); event.stopPropagation(); setHover(folderId); } },
    onDragLeave: () => setHover(undefined),
    onDrop: (event: DragEvent) => {
      if (!accepts(event)) return;
      event.preventDefault(); event.stopPropagation(); setHover(undefined);
      const moving = event.dataTransfer.getData(dragType);
      if (moving) manage.dropMove(JSON.parse(moving), folderId);
      else if (event.dataTransfer.files.length) manage.dropFiles([...event.dataTransfer.files], folderId);
    },
  } : {};
  const draggable = (entry: LibraryEntry) => manage && entry.canEdit ? {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      const ids = manage.selected.has(entry._id) ? [...manage.selected] : [entry._id];
      event.dataTransfer.setData(dragType, JSON.stringify(ids)); event.dataTransfer.effectAllowed = 'move';
    },
  } : {};

  const check = (entry: LibraryEntry) => manage && <input type="checkbox" className={`h-4 w-4 accent-brand-600 transition-opacity focus:opacity-100 ${manage.selected.size ? '' : 'opacity-0 group-hover:opacity-100'}`} aria-label={`Select ${entry.name}`}
    checked={manage.selected.has(entry._id)} onChange={() => manage.toggle(entry._id)} onClick={(event) => event.stopPropagation()}/>;
  const menu = (entry: LibraryEntry) => manage && <EntryMenu entry={entry} act={(action) => manage.act(entry, action)}/>;
  const duplicate = (entry: LibraryEntry) => entry.kind === 'file' && (entry.copies || 1) > 1 &&
    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" title={`${entry.copies} files have identical content`}>Duplicate</span>;
  const folderIcon = (entry: LibraryFolder, size: number) => entry.access && entry.access !== 'private'
    ? <Users size={size} className="shrink-0 text-brand-500"/> : <Folder size={size} className="shrink-0 fill-brand-200 text-brand-400"/>;

  const tile = (entry: LibraryEntry) => {
    const selected = !!manage?.selected.has(entry._id);
    const over = hover === entry._id && entry.kind === 'folder';
    return <div key={entry._id} {...draggable(entry)} {...(entry.kind === 'folder' ? dropOn(entry._id) : {})}
      className={`group relative rounded-xl border bg-white transition ${over ? 'border-brand-600 bg-brand-tint' : selected ? 'border-brand-600 ring-2 ring-brand-100' : 'border-gray-200 hover:border-brand-300'}`}>
      {manage && <span className="absolute left-3 top-3.5 z-10">{check(entry)}</span>}
      {manage && <span className="absolute right-2 top-2.5 z-10">{menu(entry)}</span>}
      {entry.kind === 'folder'
        ? <button type="button" className="flex w-full items-center gap-3 px-4 py-3.5 pl-10 text-left" onClick={() => open(entry)}>
            {folderIcon(entry, 26)}
            <span className="min-w-0 pr-6"><strong className="block truncate text-sm text-gray-900">{entry.name}</strong><small className="text-xs text-gray-500">{sub(entry)}</small></span></button>
        : <button type="button" className="block w-full text-left" onClick={() => open(entry)} aria-label={`Open ${entry.name}`}>
            <span className="flex h-28 items-center justify-center rounded-t-xl border-b border-gray-100 bg-gray-50"><span className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-bold text-gray-600">{tag(entry.name)}</span></span>
            <span className="block px-3.5 py-3"><span className="flex items-center gap-2"><strong className="block min-w-0 flex-1 truncate text-sm text-gray-900">{entry.name}</strong>{duplicate(entry)}</span><small className="text-xs text-gray-500">{sub(entry)}</small></span></button>}
    </div>;
  };

  const head = (key: SortKey, label: string) => <th className="px-3 py-3"><button type="button" className="inline-flex items-center gap-1 font-semibold" onClick={() => setSort({ key, desc: sort.key === key && !sort.desc })}>
    {label}{sort.key === key && <span aria-hidden="true">{sort.desc ? '↓' : '↑'}</span>}</button></th>;
  const allIds = ordered.map((item) => item._id);

  return <section className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center gap-2.5">
      <label className="flex h-10 min-w-56 max-w-[420px] flex-1 items-center gap-2.5 rounded-lg border border-gray-300 bg-white px-3.5 font-normal text-gray-500 focus-within:border-brand-500"><Search size={16}/>
        <input className="w-full border-0 bg-transparent p-0 text-sm text-gray-900 outline-none placeholder:text-gray-500" aria-label="Search Library" placeholder="Search all files and folders" value={filters.text} onChange={(event) => set({ text: event.target.value })}/></label>
      <select className={field} aria-label="File type" value={filters.kind} onChange={(event) => set({ kind: event.target.value as FileKind | 'all' })}>
        {(Object.keys(kinds) as (FileKind | 'all')[]).map((key) => <option key={key} value={key}>{kinds[key]}</option>)}</select>
      {!picker && <select className={field} aria-label="Uploaded by" value={filters.owner} onChange={(event) => set({ owner: event.target.value })}>
        <option value="">Uploaded by</option>{owners.map((id) => <option key={id} value={id}>{findPerson(people, id)}</option>)}</select>}
      {!picker && <>
        <label className="flex items-center gap-1.5 text-xs font-medium text-gray-500">From<input type="date" aria-label="From date" className="h-10 w-auto rounded-lg border-gray-300 px-2 text-sm font-normal text-gray-700" value={filters.from} onChange={(event) => set({ from: event.target.value })}/></label>
        <label className="flex items-center gap-1.5 text-xs font-medium text-gray-500">To<input type="date" aria-label="To date" className="h-10 w-auto rounded-lg border-gray-300 px-2 text-sm font-normal text-gray-700" value={filters.to} onChange={(event) => set({ to: event.target.value })}/></label></>}
      {searching && <button type="button" className="text-button text-sm" onClick={() => setFilters(noFilters)}>Clear filters</button>}
      <div className="ml-auto flex items-center gap-2.5">
        <select className={field} aria-label="Sort by" value={`${sort.key}:${sort.desc ? 'desc' : 'asc'}`} onChange={(event) => { const [key, dir] = event.target.value.split(':'); setSort({ key: key as SortKey, desc: dir === 'desc' }); }}>
          <option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option><option value="date:desc">Newest first</option><option value="date:asc">Oldest first</option>
          <option value="size:desc">Largest first</option><option value="size:asc">Smallest first</option></select>
        {!picker && <div className="flex overflow-hidden rounded-lg border border-gray-300 bg-white" aria-label="File layout">
          <button type="button" aria-label="List view" aria-pressed={!grid} className={`flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold ${!grid ? 'bg-brand-tint text-brand-ink' : 'text-gray-600 hover:bg-gray-50'}`} onClick={() => setGrid(false)}><List size={16}/> List</button>
          <button type="button" aria-label="Grid view" aria-pressed={grid} className={`flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold ${grid ? 'bg-brand-tint text-brand-ink' : 'text-gray-600 hover:bg-gray-50'}`} onClick={() => setGrid(true)}><Grid2X2 size={16}/> Grid</button>
        </div>}
      </div>
    </div>
    <nav className="flex flex-wrap items-center gap-1 text-base font-semibold text-gray-900" aria-label="Folder path">
      <button type="button" className={`rounded-md px-1.5 hover:bg-gray-100 ${hover === null ? 'bg-brand-tint' : ''}`} {...dropOn(null)} onClick={() => go(null)}>Library</button>
      {path.map((entry) => <span key={entry._id} className="flex items-center gap-1"><ChevronRight size={16} className="text-gray-400"/><button type="button" className={`rounded-md px-1.5 hover:bg-gray-100 ${hover === entry._id ? 'bg-brand-tint' : ''}`} {...dropOn(entry._id)} onClick={() => go(entry._id)}
        aria-current={entry._id === current ? 'location' : undefined}>{entry.name}</button></span>)}
      {searching && <span className="ml-2 text-sm font-normal text-gray-500">Results from every folder</span>}
    </nav>
    {error ? <div className="error" role="alert">{error}</div> : loading ? <Empty title="Loading Library…"/> :
      !ordered.length ? <Empty title={searching ? 'No matches' : picker ? 'No supported files here' : 'This folder is empty'}>
        {searching ? 'Try another search or clear the filters.' : picker ? 'Open another folder or upload a new file in the Library.' : 'Drop files here, or use Upload files or New folder.'}
      </Empty> : grid && !picker ? <div className="flex flex-col gap-4">
        {folders.length > 0 && <div><h2 className="mb-2 text-sm font-semibold text-gray-700">Folders</h2><div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5">{folders.map(tile)}</div></div>}
        {files.length > 0 && <div><h2 className="mb-2 text-sm font-semibold text-gray-700">Files</h2><div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">{files.map(tile)}</div></div>}</div> :
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white"><table className="w-full border-collapse text-sm"><thead><tr className="border-b border-gray-200 text-left text-xs font-semibold text-gray-500">
          {manage && <th className="w-10 px-4 py-3"><input type="checkbox" className="h-4 w-4 accent-brand-600" aria-label="Select all" checked={allIds.length > 0 && allIds.every((id) => manage.selected.has(id))}
            onChange={(event) => manage.setAll(event.target.checked ? allIds : [])}/></th>}
          {head('name', 'Name')}{!picker && <><th className="px-3 py-3">Uploaded by</th>{head('date', 'Added')}{head('size', 'Size')}<th className="w-10"/></>}</tr></thead><tbody>
          {ordered.map((entry) => <tr key={entry._id} {...draggable(entry)} {...(entry.kind === 'folder' ? dropOn(entry._id) : {})}
            className={`group border-b border-gray-100 last:border-0 ${manage?.selected.has(entry._id) || hover === entry._id ? 'bg-brand-tint' : 'hover:bg-gray-50'}`}>
            {manage && <td className="px-4 py-2.5">{check(entry)}</td>}
            <td className="px-3 py-2.5"><button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => open(entry)}>
              {entry.kind === 'folder' ? folderIcon(entry, 22) : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[10px] font-bold text-gray-600">{tag(entry.name)}</span>}
              <span className="min-w-0"><span className="flex items-center gap-2"><strong className="block truncate text-sm text-gray-900">{entry.name}</strong>{duplicate(entry)}</span>
                {(searching || picker || entry.kind === 'folder') && <small className="text-xs text-gray-500">{entry.kind === 'folder' ? sub(entry) : picker && !searching ? `${sizeLabel(entry.size)} · ${dateLabel(entry.createdAt)}` : parentName(entry)}</small>}</span></button></td>
            {!picker && <><td className="px-3 py-2.5 text-gray-600">{owner(entry)}</td><td className="px-3 py-2.5 text-gray-600">{dateLabel(entry.createdAt)}</td>
              <td className="px-3 py-2.5 text-gray-600">{entry.kind === 'file' ? sizeLabel(entry.size) : '—'}</td><td className="pr-3">{menu(entry)}</td></>}</tr>)}
        </tbody></table></div>}
  </section>;
}

export function LibraryPicker({ close, choose, people = [] }: { close: () => void; choose: (file: LibraryFile) => void; people?: Person[] }) {
  const { entries, loading, error } = useLibrary();
  const [current, setCurrent] = useState<string | null>(null);
  return <Modal title="Select from Library" close={close} wide>
    <Directory entries={entries} people={people} departments={[]} current={current} change={setCurrent} choose={choose} loading={loading} error={error} picker/>
  </Modal>;
}

interface Upload { key: string; name: string; progress: number; state: 'waiting' | 'uploading' | 'done' | 'failed'; note?: string; warn?: boolean }

function UploadPanel({ items, close }: { items: Upload[]; close: () => void }) {
  const active = items.filter((item) => item.state === 'waiting' || item.state === 'uploading').length;
  return <aside aria-label="Uploads" className="fixed bottom-20 right-5 z-40 w-80 rounded-xl border border-gray-200 bg-white shadow-lg">
    <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5 text-sm font-semibold"><span>{active ? `Uploading ${active} file${active === 1 ? '' : 's'}` : 'Uploads finished'}</span>
      {!active && <button type="button" className="text-button text-xs" onClick={close}>Dismiss</button>}</div>
    <ul className="m-0 max-h-64 list-none space-y-3 overflow-auto p-4">{items.map((item) => <li key={item.key}>
      <div className="flex justify-between gap-2 text-xs"><span className="truncate font-medium text-gray-900">{item.name}</span><span className="text-gray-500">{item.state === 'done' ? 'Done' : item.state === 'failed' ? 'Failed' : item.state === 'waiting' ? 'Waiting' : `${Math.round(item.progress * 100)}%`}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-gray-100" role="progressbar" aria-valuenow={Math.round(item.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className={`h-1.5 rounded-full ${item.state === 'failed' ? 'bg-red-500' : 'bg-brand-600'}`} style={{ width: `${Math.round(item.progress * 100)}%` }}/></div>
      {item.note && <p className={`mt-1 text-xs ${item.state === 'failed' ? 'text-red-700' : item.warn ? 'text-amber-700' : 'text-gray-500'}`}>{item.note}</p>}</li>)}</ul>
  </aside>;
}

type Dialog = { kind: 'folder' } | { kind: 'rename' | 'access'; entry: LibraryEntry } | { kind: 'move' | 'purge'; ids: string[] };

export function FileLibrary({ canAuthor, documents, use, revision, people, departments }: {
  canAuthor: boolean; documents: DocumentRecord[]; revision: number; people: Person[]; departments: Department[]; use: (file: LibraryFile, documentId?: string) => void;
}) {
  const { entries, loading, error, add, reload } = useLibrary(revision);
  const [current, setCurrent] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog>();
  const [open, setOpen] = useState<LibraryFile>();
  const [revising, setRevising] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState<{ text: string; undo?: string[] }>();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [trash, setTrash] = useState<LibraryEntry[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const names = new Map(entries.map((entry) => [entry._id, entry]));
  const folderName = (current && names.get(current)?.name) || 'Library';
  const supported = !!open && !!documentMime(open.name);

  const close = () => { if (!busy) { setDialog(undefined); setOpen(undefined); setRevising(false); setProblem(''); } };
  const toggle = (id: string) => setSelected((previous) => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });
  const change = (id: string | null) => { setCurrent(id); setSelected(new Set()); };
  const loadTrash = useCallback(async () => { try { setTrash(await (await request('/api/library?trash=1')).json()); } catch (failure) { setProblem(failure instanceof Error ? failure.message : 'Could not open the Trash.'); } }, []);
  useEffect(() => { if (trashing) void loadTrash(); }, [trashing, loadTrash]);

  async function run(job: () => Promise<unknown>, after?: () => void) {
    setBusy(true); setProblem('');
    try { await job(); await reload(); if (trashing) await loadTrash(); after?.(); }
    catch (failure) { setProblem(failure instanceof Error ? failure.message : 'That did not work.'); }
    finally { setBusy(false); }
  }
  const remove = (ids: string[]) => run(() => libraryCommand('delete', { ids }), () => {
    setSelected(new Set()); setOpen(undefined);
    setNotice({ text: `${ids.length === 1 ? 'Moved to the Trash' : `Moved ${ids.length} items to the Trash`}. Items are deleted for good after ${trashDays} days.`, undo: ids });
  });
  const move = (ids: string[], folderId: string | null) => run(() => libraryCommand('move', { ids, parentId: folderId }), () => {
    setSelected(new Set()); setDialog(undefined); setOpen(undefined);
    setNotice({ text: `Moved ${ids.length === 1 ? '1 item' : `${ids.length} items`} to ${folderId ? names.get(folderId)?.name || 'the folder' : 'the top level'}.` });
  });

  async function download(file: LibraryFile) {
    try {
      const url = URL.createObjectURL(await (await request(`/api/library/files/${file._id}`)).blob());
      const link = document.createElement('a');
      link.href = url; link.download = file.name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { setProblem(failure instanceof Error ? failure.message : 'Download failed.'); }
  }

  async function uploadFiles(files: File[], folderId: string | null) {
    if (!files.length) return;
    const stamp = Date.now();
    const batch: Upload[] = files.map((file, index) => ({ key: `${stamp}-${index}`, name: file.name, progress: 0, state: 'waiting' }));
    setUploads((previous) => [...previous.filter((item) => item.state === 'uploading' || item.state === 'waiting'), ...batch]);
    const patch = (key: string, changes: Partial<Upload>) => setUploads((previous) => previous.map((item) => item.key === key ? { ...item, ...changes } : item));
    for (const [index, file] of files.entries()) {
      const key = batch[index].key;
      patch(key, { state: 'uploading' });
      try {
        const { duplicates, ...entry } = await uploadWithProgress<UploadedFile>(file, { parentId: folderId }, (progress) => patch(key, { progress }));
        add(entry);
        patch(key, duplicates?.length
          ? { state: 'done', progress: 1, warn: true, note: `Already exists: ${duplicates.slice(0, 2).map((item) => `${item.name} (${item.folder})`).join(', ')}${duplicates.length > 2 ? ` and ${duplicates.length - 2} more` : ''}. Uploaded anyway.` }
          : { state: 'done', progress: 1 });
      } catch (failure) { patch(key, { state: 'failed', note: failure instanceof Error ? failure.message : 'Upload failed.' }); }
    }
    await reload();
  }

  const act = (entry: LibraryEntry, action: Action) => {
    setProblem(''); setNotice(undefined);
    if (action === 'open') { if (entry.kind === 'folder') change(entry._id); else setOpen(entry); }
    else if (action === 'download' && entry.kind === 'file') void download(entry);
    else if (action === 'delete') void remove([entry._id]);
    else if (action === 'move') setDialog({ kind: 'move', ids: [entry._id] });
    else if (action === 'rename' || action === 'access') setDialog({ kind: action, entry });
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!dialog) return;
    if (dialog.kind === 'folder') void run(() => post({ name: form.get('name'), parentId: current }), () => setDialog(undefined));
    else if (dialog.kind === 'rename') void run(() => libraryCommand('rename', { id: dialog.entry._id, name: form.get('name') }), () => setDialog(undefined));
    else if (dialog.kind === 'access') void run(() => libraryCommand('access', { id: dialog.entry._id, access: form.get('access'), departmentId: form.get('departmentId') || undefined }), () => setDialog(undefined));
  }

  const manage: Manage = {
    selected, toggle, setAll: (ids) => setSelected(new Set(ids)), act,
    dropFiles: (files, folderId) => void uploadFiles(files, folderId),
    dropMove: (ids, folderId) => { if (ids.some((id) => names.get(id)?.canEdit === false)) setProblem('You can only move files and folders that you added.'); else void move(ids, folderId); },
  };
  const locked = [...selected].some((id) => names.get(id)?.canEdit === false);
  const lockedHint = locked ? 'Some selected items were added by other people' : undefined;

  return <div className="relative flex flex-col gap-4" onDragEnter={(event) => { if (event.dataTransfer.types.includes('Files')) setDragging(true); }}
    onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
    onDrop={(event) => { setDragging(false); if (event.dataTransfer.files.length) { event.preventDefault(); if (!trashing) void uploadFiles([...event.dataTransfer.files], current); } }}>
    {dragging && !trashing && <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-brand-500 bg-brand-tint/90 text-sm font-semibold text-brand-ink">Drop files to upload to {folderName}</div>}
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      {selected.size > 0 && !trashing ? <>
        <span className="mr-auto text-sm font-semibold text-gray-700">{selected.size} selected</span>
        <button className="button secondary" disabled={busy || locked} title={lockedHint} onClick={() => setDialog({ kind: 'move', ids: [...selected] })}>Move to…</button>
        <button className="button secondary text-red-700" disabled={busy || locked} title={lockedHint} onClick={() => void remove([...selected])}><Trash2 size={16}/> Move to Trash</button>
        <button className="text-button" onClick={() => setSelected(new Set())}>Clear selection</button>
      </> : <>
        <button className="button secondary" onClick={() => { setTrashing(!trashing); setNotice(undefined); setProblem(''); }} aria-pressed={trashing}><Trash2 size={16}/> {trashing ? 'Back to files' : 'Trash'}</button>
        {!trashing && <button className="button secondary" disabled={loading} onClick={() => setDialog({ kind: 'folder' })}><FolderPlus size={17}/> New folder</button>}
        {!trashing && <button className="button primary" disabled={loading} onClick={() => picker.current?.click()}><Upload size={17}/> Upload files</button>}
      </>}
      <input ref={picker} type="file" multiple hidden onChange={(event) => { const files = [...(event.target.files || [])]; event.target.value = ''; void uploadFiles(files, current); }}/>
    </div>
    {notice && <div className="notice flex flex-wrap items-center justify-between gap-2" role="status"><span>{notice.text}</span>
      <span className="flex gap-3">{notice.undo && <button className="text-button" onClick={() => { const ids = notice.undo as string[]; setNotice(undefined); void run(() => libraryCommand('restore', { ids })); }}>Undo</button>}<button className="text-button" onClick={() => setNotice(undefined)}>Dismiss</button></span></div>}
    {problem && !dialog && !open && <div className="error" role="alert">{problem}</div>}
    {trashing ? <section className="rounded-xl border border-gray-200 bg-white">
      <div className="border-b border-gray-100 px-5 py-4"><strong className="text-[15px]">Trash</strong><p className="text-sm text-gray-500">Items are deleted for good {trashDays} days after they were moved here. Restore them before then.</p></div>
      {trash.length ? <ul className="m-0 list-none p-0">{trash.map((entry) => <li key={entry._id} className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-5 py-3 last:border-0">
        {entry.kind === 'folder' ? <Folder size={22} className="fill-brand-200 text-brand-400"/> : <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-[10px] font-bold text-gray-600">{tag(entry.name)}</span>}
        <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{entry.name}</strong><small className="text-xs text-gray-500">Deleted {dateLabel(entry.deletedAt || '')} · {daysLeft(entry.deletedAt || '', Date.now())} days left</small></span>
        <button className="button secondary" disabled={busy} onClick={() => void run(() => libraryCommand('restore', { ids: [entry._id] }))}>Restore</button>
        <button className="button secondary text-red-700" disabled={busy} onClick={() => setDialog({ kind: 'purge', ids: [entry._id] })}>Delete forever</button></li>)}</ul>
        : <Empty title="The Trash is empty">Deleted files and folders will appear here.</Empty>}
    </section> : <Directory entries={entries} people={people} departments={departments} current={current} change={change} choose={setOpen} loading={loading} error={error} manage={manage}/>}

    {dialog && (dialog.kind === 'folder' || dialog.kind === 'rename') && <Modal title={dialog.kind === 'folder' ? 'New folder' : `Rename ${dialog.entry.kind}`} close={close}>
      <form className="flow" onSubmit={submit}>
        <label>{dialog.kind === 'folder' ? 'Folder name' : 'Name'}<input name="name" autoFocus required maxLength={dialog.kind === 'folder' ? 120 : 230} defaultValue={dialog.kind === 'rename' ? dialog.entry.name : ''}/></label>
        {problem && <div className="error" role="alert">{problem}</div>}
        <div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : dialog.kind === 'folder' ? 'Create folder' : 'Save'}</button></div>
      </form></Modal>}

    {dialog?.kind === 'move' && <MoveDialog entries={entries} ids={dialog.ids} busy={busy} problem={problem} close={close} choose={(folderId) => void move(dialog.ids, folderId)}/>}

    {dialog?.kind === 'access' && dialog.entry.kind === 'folder' && <Modal title="Who can see this folder" subtitle={dialog.entry.name} close={close}>
      <form className="flow" onSubmit={submit}>
        <AccessChoice folder={dialog.entry} departments={departments}/>
        <p className="text-sm text-gray-500">Everything inside, including subfolders, follows this setting. People you share with can open and download the files; only you (and people who manage all documents) can rename, move or delete them.</p>
        {problem && <div className="error" role="alert">{problem}</div>}
        <div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form></Modal>}

    {dialog?.kind === 'purge' && <Modal title="Delete forever?" close={close}>
      <div className="flow"><p>This permanently removes the item and anything deleted with it. It cannot be undone.</p>
        {problem && <div className="error" role="alert">{problem}</div>}
        <div className="form-actions"><button className="button secondary" disabled={busy} onClick={close}>Cancel</button>
          <button className="button primary" disabled={busy} onClick={() => void run(() => libraryCommand('purge', { ids: dialog.ids }), () => setDialog(undefined))}>Delete forever</button></div></div></Modal>}

    {open && <FileDetails file={open} people={people} canAuthor={canAuthor} supported={supported} documents={documents} busy={busy} problem={problem} close={close} download={() => void download(open)}
      create={() => { close(); use(open); }} revise={(doc) => { close(); use(open, doc); }} revising={revising} setRevising={setRevising} act={(action) => act(open, action)}/>}
    {uploads.length > 0 && <UploadPanel items={uploads} close={() => setUploads([])}/>}
  </div>;
}

function AccessChoice({ folder, departments }: { folder: LibraryFolder; departments: Department[] }) {
  const [access, setAccess] = useState<LibraryAccess>(folder.access || 'private');
  const option = (value: LibraryAccess, title: string, hint: string) => <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 font-normal has-[:checked]:border-brand-500 has-[:checked]:bg-brand-tint">
    <input type="radio" name="access" value={value} className="mt-1 h-4 w-4 accent-brand-600" checked={access === value} onChange={() => setAccess(value)}/>
    <span><strong className="block text-sm">{title}</strong><small className="text-gray-500">{hint}</small></span></label>;
  return <div className="flow">
    {option('private', 'Only me', 'Nobody else can see this folder.')}
    {option('company', 'Everyone in the company', 'All members of this workspace can see it.')}
    {option('department', 'One department', 'Only members of the department you choose can see it.')}
    {access === 'department' && <label>Department<select name="departmentId" required defaultValue={folder.departmentId || ''}><option value="" disabled>Select department</option>
      {departments.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}
  </div>;
}

function MoveDialog({ entries, ids, busy, problem, close, choose }: { entries: LibraryEntry[]; ids: string[]; busy: boolean; problem: string; close: () => void; choose: (folderId: string | null) => void }) {
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const tree = folderTree(entries, ids);
  const label = ids.length === 1 ? entries.find((entry) => entry._id === ids[0])?.name || 'item' : `${ids.length} items`;
  return <Modal title={`Move ${label}`} close={close}>
    <div className="flow">
      <ul className="m-0 max-h-72 list-none overflow-auto rounded-lg border border-gray-200 p-1" role="radiogroup" aria-label="Destination folder">
        <li><button type="button" role="radio" aria-checked={target === null} className={`w-full rounded-md px-3 py-2 text-left text-sm ${target === null ? 'bg-brand-tint font-semibold text-brand-ink' : 'hover:bg-gray-50'}`} onClick={() => setTarget(null)}>Library (top level)</button></li>
        {tree.map(({ folder, depth }) => <li key={folder._id}><button type="button" role="radio" aria-checked={target === folder._id} style={{ paddingLeft: 12 + depth * 18 }}
          className={`flex w-full items-center gap-2 rounded-md py-2 pr-3 text-left text-sm ${target === folder._id ? 'bg-brand-tint font-semibold text-brand-ink' : 'hover:bg-gray-50'}`} onClick={() => setTarget(folder._id)}><Folder size={16} className="fill-brand-200 text-brand-400"/>{folder.name}</button></li>)}
      </ul>
      {problem && <div className="error" role="alert">{problem}</div>}
      <div className="form-actions"><button className="button secondary" disabled={busy} onClick={close}>Cancel</button>
        <button className="button primary" disabled={busy || target === undefined} onClick={() => choose(target ?? null)}>{busy ? 'Moving…' : 'Move here'}</button></div>
    </div></Modal>;
}

function FileDetails({ file, people, canAuthor, supported, documents, busy, problem, close, download, create, revise, revising, setRevising, act }: {
  file: LibraryFile; people: Person[]; canAuthor: boolean; supported: boolean; documents: DocumentRecord[]; busy: boolean; problem: string; close: () => void;
  download: () => void; create: () => void; revise: (documentId: string) => void; revising: boolean; setRevising: (value: boolean) => void; act: (action: Action) => void;
}) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const canPreview = previewable(file.name, file.mime);
  const others = (file.copies || 1) - 1;
  useEffect(() => {
    if (!canPreview) return;
    let made = '';
    let cancelled = false;
    request(`/api/library/files/${file._id}`).then((response) => response.blob()).then((blob) => { if (!cancelled) { made = URL.createObjectURL(blob); setUrl(made); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made); };
  }, [file._id, canPreview]);
  return <Modal wide={canPreview} title={file.name} subtitle={`${sizeLabel(file.size)} · Added ${dateLabel(file.createdAt)} by ${findPerson(people, file.ownerId)}`} close={close}>
    <div className="flow">
      {others > 0 && <div className="notice">{others} other file{others === 1 ? ' has' : 's have'} exactly the same content as this one.</div>}
      {canPreview && (url ? <FilePreview url={url} name={file.name} mime={file.mime} onError={() => { setUrl(''); setFailed(true); }}/>
        : !failed && <p className="text-sm text-gray-500">Loading preview…</p>)}
      {failed && <p className="text-sm text-gray-500">This file could not be previewed here. Download it instead.</p>}
      {!canPreview && <p className="text-sm text-gray-500">There is no preview for this file type. You can still download it.</p>}
      <div className="form-actions split">
        <button className="button secondary" disabled={busy} onClick={download}><Download size={16}/> Download</button>
        {canAuthor && supported && <><button className="button primary" disabled={busy} onClick={create}>Create document</button>
          <button className="button secondary" disabled={busy || !documents.length} onClick={() => setRevising(true)}>Use as a new revision</button></>}
        {file.canEdit && <><button className="button secondary" disabled={busy} onClick={() => act('rename')}>Rename</button>
          <button className="button secondary" disabled={busy} onClick={() => act('move')}>Move to…</button>
          <button className="button secondary text-red-700" disabled={busy} onClick={() => act('delete')}>Move to Trash</button></>}
      </div>
      {canAuthor && !supported && <p>This file type can be stored in the Library. Document revisions accept Word, PDF, text and supported video files.</p>}
      {revising && <form className="flow version-box" onSubmit={(event) => { event.preventDefault(); const doc = String(new FormData(event.currentTarget).get('document')); if (doc) revise(doc); }}>
        <label>Document to revise<select name="document" required defaultValue=""><option value="" disabled>Select document</option>
          {documents.map((doc) => <option value={doc._id} key={doc._id}>{doc.title} · {doc.code}</option>)}</select></label>
        <div className="form-actions"><button type="button" className="button secondary" onClick={() => setRevising(false)}>Cancel</button><button className="button primary">Continue</button></div>
      </form>}
      {problem && <div className="error" role="alert">{problem}</div>}
    </div>
  </Modal>;
}
