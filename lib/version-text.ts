import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { maxIndexedChars } from './assistant-rules';
import { wordText } from './docx';
import { cleanHtml, plainText } from './html';
import { bucket } from './server';
import type { Version } from './model';

export interface VersionText { _id: string; companyId: string; documentId: string; status: 'ok' | 'unreadable'; text: string; at: string }
type Stored = Version & { fileReference?: string; editorHtml?: string };
const maxFile = 10 * 1024 * 1024;

export async function extractText(fileName: string, buffer: Buffer): Promise<string | null> {
  const extension = fileName.toLowerCase().split('.').pop();
  try {
    if (extension === 'docx') return wordText(buffer);
    if (extension === 'txt' || extension === 'md') return buffer.toString('utf8');
    if (extension === 'pdf') {
      const { extractText: readPdf, getDocumentProxy } = await import('unpdf');
      const { text } = await readPdf(await getDocumentProxy(new Uint8Array(buffer)), { mergePages: true });
      return text;
    }
  } catch { return null; }
  return null;
}

/** Saves the searchable text of one version. Only published versions are read by the assistant, but any version can be indexed. Never throws. */
export async function indexVersion(db: Db, companyId: string, versionId: string): Promise<'ok' | 'unreadable' | 'missing'> {
  try {
    const version = await db.collection<Stored>('versions').findOne({ _id: versionId, companyId });
    if (!version) return 'missing';
    let text: string | null = null;
    if (version.editable && version.editorHtml) text = plainText(cleanHtml(version.editorHtml));
    else if (version.fileReference && ObjectId.isValid(version.fileReference) && version.size <= maxFile) {
      const storage = bucket(db);
      const fileId = new ObjectId(version.fileReference);
      if (await storage.find({ _id: fileId, 'metadata.companyId': companyId, 'metadata.versionId': versionId }).hasNext()) {
        const parts: Buffer[] = [];
        for await (const chunk of storage.openDownloadStream(fileId)) parts.push(chunk as Buffer);
        text = await extractText(version.fileName, Buffer.concat(parts));
      }
    }
    const clean = (text || '').replace(/\s+/g, ' ').trim().slice(0, maxIndexedChars);
    const status = clean.length >= 20 ? 'ok' : 'unreadable';
    await db.collection<VersionText>('versionText').updateOne({ _id: versionId, companyId },
      { $set: { documentId: version.documentId, status, text: status === 'ok' ? clean : '', at: new Date().toISOString() } }, { upsert: true });
    return status;
  } catch { console.error('[DVC] Could not index text for', versionId); return 'unreadable'; }
}
