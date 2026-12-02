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
  const name = (entry: LibraryEntry) => <button className="document-link library-item" onClick={() => open(entry)}>
    <span className={`file-icon ${entry.kind === 'folder' ? 'library-folder-icon' : ''}`}>
      {entry.kind === 'folder' ? <Folder size={21}/> : <FileText size={19}/>}
    </span>
    <span><strong>{entry.name}</strong>{search && <small>{entry.parentId ? names.get(entry.parentId)?.name || 'Folder' : 'Library'}</small>}</span>
  </button>;

  return <section className={picker ? 'library-directory' : 'panel library-directory'}>
    <div className="filters">
      <label className="search"><Search size={18}/><input aria-label="Search Library" placeholder="Search files and folders" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
      {!picker && <div className="library-view" aria-label="File layout">
        <button type="button" className="icon-button" aria-label="List view" aria-pressed={!grid} onClick={() => setGrid(false)}><List size={18}/></button>
        <button type="button" className="icon-button" aria-label="Grid view" aria-pressed={grid} onClick={() => setGrid(true)}><Grid2X2 size={17}/></button>
      </div>}
    </div>
    <nav className="library-crumbs" aria-label="Folder path">
      <button type="button" className="text-button" onClick={() => go(null)}>Library</button>
      {path.map((entry) => <span key={entry._id}><ChevronRight size={15}/><button type="button" className="text-button" onClick={() => go(entry._id)}
        aria-current={entry._id === current ? 'location' : undefined}>{entry.name}</button></span>)}
    </nav>
    {error ? <div className="error library-message" role="alert">{error}</div> : loading ? <Empty title="Loading Library…"/> :
      !ordered.length ? <Empty title={search ? 'No matches' : picker ? 'No supported files here' : 'This folder is empty'}>
        {search ? 'Try another search.' : picker ? 'Open another folder or upload a new file in the Library.' : 'Upload a file or create a folder to get started.'}
      </Empty> : grid ? <div className="library-grid">{ordered.map((entry) => <div className="library-tile" key={entry._id}>{name(entry)}</div>)}</div> :
        <div className="table-wrap"><table><thead><tr><th>Name</th>{!picker && <><th>Added</th><th>Size</th></>}</tr></thead><tbody>
          {ordered.map((entry) => <tr key={entry._id}><td>{name(entry)}</td>{!picker && <><td>{dateLabel(entry.createdAt)}</td><td>{entry.kind === 'file' ? sizeLabel(entry.size) : '—'}</td></>}</tr>)}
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
    <div className="form-actions library-toolbar">
      <button className="button secondary" disabled={loading} onClick={() => setDialog('folder')}><FolderPlus size={17}/> New folder</button>
      <button className="button primary" disabled={loading} onClick={() => setDialog('upload')}><Upload size={17}/> Upload file</button>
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
