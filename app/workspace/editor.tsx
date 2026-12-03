'use client';
// Write a document in the browser. It is saved as a Word file (and its HTML is kept for editing as a new revision).
import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { editorCommand } from '@/lib/client';
import { categories, type DocumentRecord, type Version, type WorkspaceData } from '@/lib/model';
import { Modal } from './ui';
import { WysiwygDocumentEditor } from './wysiwyg';

export function EditorDialog({ data, document, from, close, saved }: {
  data: WorkspaceData; document?: DocumentRecord; from?: Version; close: () => void; saved: (result: { documentId: string; versionId: string }) => void;
}) {
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(!!from);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!from) return;
    let current = true;
    editorCommand<{ html: string }>('source', { versionId: from._id })
      .then((result) => { if (current) setHtml(result.html); })
      .catch((problem) => { if (current) setError(problem instanceof Error ? problem.message : 'The document could not be opened.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [from]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      saved(await editorCommand<{ documentId: string; versionId: string }>('save', { ...Object.fromEntries(form), documentId: document?._id, acknowledge: form.has('acknowledge'), html }));
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'The document could not be saved.'); }
    finally { setBusy(false); }
  }

  return <Modal wide title={document ? 'Edit as new revision' : 'Create document in editor'} subtitle={document?.title} close={() => { if (!busy) close(); }}>
    <form className="flow" onSubmit={submit}>
      {!document ? <>
        <div className="form-grid"><label>Title<input name="title" required maxLength={160} placeholder="Travel and expense policy"/></label>
          <label>Document code<input name="code" required maxLength={70} placeholder="POL-001"/></label></div>
        <div className="form-grid"><label>Category<select name="category">{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Who can read the published document<select name="departmentId"><option value="">Everyone in this company</option>{data.departments.map((dep) => <option value={dep._id} key={dep._id}>{dep.name}</option>)}</select></label></div>
        <label>Description<textarea name="description" maxLength={2000} rows={2}/></label>
        <label className="check"><input type="checkbox" name="acknowledge"/> Require acknowledgement when published</label>
      </> : <label>Revision type<select name="kind"><option value="minor">Minor revision</option><option value="major">Major revision</option></select></label>}
      {loading ? <div className="empty"><Loader2 className="animate-spin" size={20}/> <p>Opening the document…</p></div>
        : <WysiwygDocumentEditor id="document-editor" value={html} onChange={setHtml} minHeight="340px"/>}
      <div className="form-grid"><label>Effective date<input type="date" name="effectiveOn"/></label><label>Review due date<input type="date" name="reviewDueOn"/></label></div>
      <label>Change summary<textarea name="summary" rows={2} maxLength={2000} placeholder="What changed and why"/></label>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="form-actions"><button type="button" className="button secondary" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" disabled={busy || loading}>{busy ? 'Saving draft…' : 'Save draft'}</button></div>
    </form>
  </Modal>;
}
