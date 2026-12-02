import { GridFSBucket, ObjectId } from 'mongodb';
import { fileNameOf, uploadStream, writeFile } from './files';
import { documentMime, type LibraryEntry, type LibraryFile, type LibraryFolder } from './library-model';
import { HttpError, id, now, text, type Context } from './server';
import { tenant } from './workspace';

type StoredLibraryFile = LibraryFile & { fileReference: string; sha256: string };
type StoredEntry = LibraryFolder | StoredLibraryFile;
const entries = (ctx: Context) => ctx.db.collection<StoredEntry>('libraryEntries');
const storage = (ctx: Context) => new GridFSBucket(ctx.db, { bucketName: 'libraryFiles' });
const scope = (ctx: Context) => ({ companyId: tenant(ctx), ownerId: ctx.person._id });

export async function listLibrary(ctx: Context) {
  return entries(ctx).find(scope(ctx)).project<LibraryEntry>({ fileReference: 0, sha256: 0 }).sort({ name: 1, _id: 1 }).toArray();
}

async function parentAt(ctx: Context, value: unknown) {
  const parentId = text(value, 100, 'Folder', false);
  if (!parentId) return null;
  const parent = await entries(ctx).findOne({ ...scope(ctx), _id: parentId, kind: 'folder' });
  if (!parent) throw new HttpError(404, 'Folder not found.');
  return parent._id;
}

export async function createLibraryFolder(ctx: Context, data: Record<string, unknown>) {
  const name = text(data.name, 120, 'Folder name');
  if (name === '.' || name === '..' || /[\/\\\u0000-\u001f\u007f]/.test(name)) throw new HttpError(400, 'Enter a valid folder name.');
  const folder: LibraryFolder = { ...scope(ctx), _id: id(), parentId: await parentAt(ctx, data.parentId), name, kind: 'folder', createdAt: now() };
  await entries(ctx).insertOne(folder);
  return folder;
}

export async function uploadLibraryFile(ctx: Context, request: Request, data: Record<string, unknown>) {
  const owner = scope(ctx);
  const parentId = await parentAt(ctx, data.parentId);
  const name = fileNameOf(data.fileName);
  const entryId = id();
  const bucket = storage(ctx);
  const saved = await writeFile(bucket, () => uploadStream(request), name, { ...owner, entryId }, request.signal);
  const file: LibraryFile = {
    ...owner, _id: entryId, parentId, name, kind: 'file', createdAt: now(), size: saved.size,
    mime: documentMime(name) || 'application/octet-stream',
  };
  try {
    await entries(ctx).insertOne({ ...file, fileReference: saved.fileId.toHexString(), sha256: saved.sha256 });
  } catch (error) {
    const confirmed = await entries(ctx).findOne({ ...owner, _id: entryId }).catch(() => undefined);
    if (confirmed === null) await bucket.delete(saved.fileId).catch(() => console.error('[DVC] Unattached Library upload', saved.fileId));
    if (!confirmed) throw error;
  }
  return file;
}

export async function libraryFile(ctx: Context, fileId: string) {
  const owner = scope(ctx);
  const entry = await entries(ctx).findOne({ ...owner, _id: fileId, kind: 'file' });
  if (!entry || entry.kind !== 'file' || !ObjectId.isValid(entry.fileReference)) throw new HttpError(404, 'Library file not found.');
  const bucket = storage(ctx);
  const _id = new ObjectId(entry.fileReference);
  if (!await bucket.find({ _id, 'metadata.companyId': owner.companyId, 'metadata.ownerId': owner.ownerId, 'metadata.entryId': entry._id }).hasNext()) {
    throw new HttpError(404, 'Library file not found.');
  }
  return { entry, open: () => bucket.openDownloadStream(_id) };
}
