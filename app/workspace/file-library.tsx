'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ChevronRight, Download, FileText, Folder, FolderPlus, Grid2X2, List, Search, Upload } from 'lucide-react';
import { request, upload } from '@/lib/client';
import type { DocumentRecord } from '@/lib/model';
import { documentMime, type LibraryEntry, type LibraryFile } from '@/lib/library-model';
import { dateLabel, Empty, Modal } from './ui';

function useLibrary(revision = 0) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    request('/api/library', { signal: controller.signal })
      .then((response) => response.json())
      .then((value) => { if (!controller.signal.aborted) setEntries(value); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not open the Library.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);
  const add = (entry: LibraryEntry) => setEntries((previous) =>
    [...previous, entry].sort((a, b) => a.name.localeCompare(b.name) || a._id.localeCompare(b._id)));
  return { entries, loading, error, add };
}

function sizeLabel(bytes: number) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function Directory({ entries, current, change, choose, loading, error, picker = false }: {
  entries: LibraryEntry[]; current: string | null; change: (id: string | null) => void;
  choose: (file: LibraryFile) => void; loading: boolean; error: string; picker?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [grid, setGrid] = useState(false);
  const names = new Map(entries.map((entry) => [entry._id, entry]));
  const path: LibraryEntry[] = [];
  let ancestor = current ? names.get(current) : undefined;
  while (ancestor) {
    path.unshift(ancestor);
    ancestor = ancestor.parentId ? names.get(ancestor.parentId) : undefined;
  }
  const search = query.trim().toLocaleLowerCase();
  const matching = entries.filter((entry) => {
    if (picker && entry.kind === 'file' && !documentMime(entry.name)) return false;
    return search ? entry.name.toLocaleLowerCase().includes(search) : entry.parentId === current;
  });
  const ordered = [...matching.filter((item) => item.kind === 'folder'), ...matching.filter((item) => item.kind === 'file')];
  function open(entry: LibraryEntry) {
    if (entry.kind === 'folder') { change(entry._id); setQuery(''); }
    else choose(entry);
  }
  const go = (id: string | null) => { change(id); setQuery(''); };
  const count = (id: string) => entries.filter((item) => item.parentId === id).length;
  const sub = (entry: LibraryEntry) => search ? (entry.parentId ? names.get(entry.parentId)?.name || 'Folder' : 'Library')
    : entry.kind === 'folder' ? `${count(entry._id)} item${count(entry._id) === 1 ? '' : 's'}` : `${sizeLabel(entry.size)} · ${dateLabel(entry.createdAt)}`;
  const tone = (n: string) => /\.pdf$/i.test(n) ? 'bg-rose-100 text-rose-800' : /\.docx?$/i.test(n) ? 'bg-sky-100 text-sky-800' : /\.(mp4|mov|webm)$/i.test(n) ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700';
  const ext = (n: string) => (n.split('.').pop() || 'FILE').slice(0, 4).toUpperCase();
  const name = (entry: LibraryEntry) => <button className="flex min-w-0 items-center gap-3 text-left" onClick={() => open(entry)}>
    {entry.kind === 'folder' ? <Folder size={22} className="shrink-0 fill-brand-300 text-brand-400"/> : <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${tone(entry.name)}`}>{ext(entry.name)}</span>}
    <span className="min-w-0"><strong className="block truncate text-sm text-slate-900">{entry.name}</strong>{search && <small className="text-xs text-slate-500">{sub(entry)}</small>}</span>
  </button>;
  const folders = ordered.filter((item) => item.kind === 'folder');
  const files = ordered.filter((item) => item.kind === 'file');
  const tile = (entry: LibraryEntry) => entry.kind === 'folder'
    ? <div key={entry._id} className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 transition hover:border-brand-300">
        <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => open(entry)}>
          <Folder size={26} className="shrink-0 fill-brand-300 text-brand-400"/><span className="min-w-0"><strong className="block truncate text-sm text-slate-900">{entry.name}</strong><small className="text-xs text-slate-500">{sub(entry)}</small></span></button></div>
    : <div key={entry._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-brand-300">
        <button type="button" className="block w-full text-left" onClick={() => open(entry)} aria-label={`Open ${entry.name}`}>
          <span className="flex h-28 items-center justify-center border-b border-slate-100 bg-brand-50"><span className={`rounded-lg px-3 py-2 text-sm font-bold ${tone(entry.name)}`}>{ext(entry.name)}</span></span>
          <span className="block px-3.5 py-3"><strong className="block truncate text-sm text-slate-900">{entry.name}</strong><small className="text-xs text-slate-500">{sub(entry)}</small></span></button></div>;
  const gridClass = 'grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5';

  return <section className={picker ? 'library-directory' : 'flex flex-col gap-4'}>
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex h-11 min-w-56 max-w-xl flex-1 items-center gap-3 rounded-full bg-brand-50 px-4 text-slate-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-200"><Search size={18}/>
        <input className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-500" aria-label="Search Library" placeholder="Search files and folders" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
      {!picker && <div className="ml-auto flex overflow-hidden rounded-full border border-brand-200 bg-white" aria-label="File layout">
        <button type="button" aria-label="List view" aria-pressed={!grid} className={`flex items-center gap-1.5 px-4 py-2 text-sm font-semibold ${!grid ? 'bg-brand-100 text-brand-800' : 'text-slate-600 hover:bg-brand-50'}`} onClick={() => setGrid(false)}><List size={16}/> List</button>
        <button type="button" aria-label="Grid view" aria-pressed={grid} className={`flex items-center gap-1.5 px-4 py-2 text-sm font-semibold ${grid ? 'bg-brand-100 text-brand-800' : 'text-slate-600 hover:bg-brand-50'}`} onClick={() => setGrid(true)}><Grid2X2 size={16}/> Grid</button>
      </div>}
    </div>
    <nav className="flex flex-wrap items-center gap-1 text-lg font-semibold text-slate-900" aria-label="Folder path">
      <button type="button" className="rounded-lg px-1.5 hover:bg-brand-50" onClick={() => go(null)}>Library</button>
      {path.map((entry) => <span key={entry._id} className="flex items-center gap-1"><ChevronRight size={16} className="text-slate-400"/><button type="button" className="rounded-lg px-1.5 hover:bg-brand-50" onClick={() => go(entry._id)}
        aria-current={entry._id === current ? 'location' : undefined}>{entry.name}</button></span>)}
    </nav>
    {error ? <div className="error library-message" role="alert">{error}</div> : loading ? <Empty title="Loading Library…"/> :
      !ordered.length ? <Empty title={search ? 'No matches' : picker ? 'No supported files here' : 'This folder is empty'}>
        {search ? 'Try another search.' : picker ? 'Open another folder or upload a new file in the Library.' : 'Upload a file or create a folder to get started.'}
      </Empty> : grid ? <div className="flex flex-col gap-4">
        {folders.length > 0 && <div><h2 className="mb-2 text-sm font-semibold text-slate-700">Folders</h2><div className={gridClass}>{folders.map(tile)}</div></div>}
        {files.length > 0 && <div><h2 className="mb-2 text-sm font-semibold text-slate-700">Files</h2><div className={gridClass}>{files.map(tile)}</div></div>}</div> :
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full border-collapse text-sm"><thead><tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500"><th className="px-4 py-3">Name</th>{!picker && <><th className="px-3 py-3">Added</th><th className="px-3 py-3">Size</th></>}</tr></thead><tbody>
          {ordered.map((entry) => <tr key={entry._id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50"><td className="px-4 py-2.5">{name(entry)}</td>{!picker && <><td className="px-3 py-2.5 text-slate-600">{dateLabel(entry.createdAt)}</td><td className="px-3 py-2.5 text-slate-600">{entry.kind === 'file' ? sizeLabel(entry.size) : `${count(entry._id)} items`}</td></>}</tr>)}
        </tbody></table></div>}
  </section>;
}

export function LibraryPicker({ close, choose }: { close: () => void; choose: (file: LibraryFile) => void }) {
  const { entries, loading, error } = useLibrary();
  const [current, setCurrent] = useState<string | null>(null);
  return <Modal title="Select from Library" close={close}>
    <Directory entries={entries} current={current} change={setCurrent} choose={choose} loading={loading} error={error} picker/>
  </Modal>;
}

export function FileLibrary({ canAuthor, documents, use, revision }: {
  canAuthor: boolean; documents: DocumentRecord[]; revision: number; use: (file: LibraryFile, documentId?: string) => void;
}) {
  const { entries, loading, error, add } = useLibrary(revision);
  const [current, setCurrent] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'folder' | 'upload'>();
  const [selected, setSelected] = useState<LibraryFile>();
  const [revising, setRevising] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const close = () => { if (!busy) { setDialog(undefined); setSelected(undefined); setRevising(false); setProblem(''); } };
  const supported = selected && !!documentMime(selected.name);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setProblem('');
    try {
      const form = new FormData(event.currentTarget);
      if (dialog === 'folder') {
        const response = await request('/api/library', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: form.get('name'), parentId: current }),
        });
        add(await response.json());
      } else {
        const file = form.get('file');
        if (!(file instanceof File) || !file.size) throw new Error('Choose a non-empty file.');
        add(await upload<LibraryFile>(file, { parentId: current }, '/api/library'));
      }
      setDialog(undefined);
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Could not save to the Library.'); }
    finally { setBusy(false); }
  }

  async function download() {
    if (!selected) return;
    setBusy(true); setProblem('');
    try {
      const response = await request(`/api/library/files/${selected._id}`);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = selected.name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Download failed.'); }
    finally { setBusy(false); }
  }

  return <>
    <div className="mb-4 flex flex-wrap items-center justify-end gap-2.5">
      <button className="button secondary rounded-full" disabled={loading} onClick={() => setDialog('folder')}><FolderPlus size={17}/> New folder</button>
      <button className="button primary rounded-full" disabled={loading} onClick={() => setDialog('upload')}><Upload size={17}/> Upload file</button>
    </div>
    <Directory entries={entries} current={current} change={setCurrent} choose={setSelected} loading={loading} error={error}/>
    {dialog && <Modal title={dialog === 'folder' ? 'New folder' : 'Upload a file'} close={close}>
      <form className="flow" onSubmit={save}>
        {dialog === 'folder' ? <label>Folder name<input name="name" autoFocus required maxLength={120}/></label> :
          <label className="upload-box">File<input type="file" name="file" required/></label>}
        {problem && <div className="error" role="alert">{problem}</div>}
        <div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button>
          <button className="button primary" disabled={busy}>{busy ? 'Saving…' : dialog === 'folder' ? 'Create folder' : 'Upload file'}</button></div>
      </form>
    </Modal>}
    {selected && <Modal title={selected.name} subtitle={`${sizeLabel(selected.size)} · Added ${dateLabel(selected.createdAt)}`} close={close}>
      <div className="flow">
        <div className="form-actions split">
          <button className="button secondary" disabled={busy} onClick={download}><Download size={16}/> Download</button>
          {canAuthor && supported && <><button className="button primary" disabled={busy} onClick={() => { close(); use(selected); }}>Create document</button>
            <button className="button secondary" disabled={busy || !documents.length} onClick={() => setRevising(true)}>Use as a new revision</button></>}
        </div>
        {canAuthor && !supported && <p>This file type can be stored in the Library. Document revisions accept Word, PDF, text and supported video files.</p>}
        {revising && <form className="flow version-box" onSubmit={(event) => {
          event.preventDefault();
          const doc = String(new FormData(event.currentTarget).get('document'));
          if (doc) { close(); use(selected, doc); }
        }}>
          <label>Document to revise<select name="document" required defaultValue=""><option value="" disabled>Select document</option>
            {documents.map((doc) => <option value={doc._id} key={doc._id}>{doc.title} · {doc.code}</option>)}</select></label>
          <div className="form-actions"><button type="button" className="button secondary" onClick={() => setRevising(false)}>Cancel</button><button className="button primary">Continue</button></div>
        </form>}
        {problem && <div className="error" role="alert">{problem}</div>}
      </div>
    </Modal>}
  </>;
}
