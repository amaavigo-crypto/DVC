import { GridFSBucket, ObjectId } from 'mongodb';
import { fileNameOf, uploadStream, writeFile } from './files';
import { documentMime, type LibraryAccess, type LibraryEntry, type LibraryFile, type LibraryFolder, type UploadedFile } from './library-model';
import { descendants, expiredTrash, manageable, planDelete, planMove, planPurge, planRestore, trashDays, visibleIds, type Plan, type RulePerson } from './library-rules';
import { can } from './model';
import { HttpError, id, now, text, type Context } from './server';
import { tenant } from './workspace';

type StoredFile = LibraryFile & { fileReference: string; sha256: string };
type Stored = (LibraryFolder | StoredFile) & { deletedAt?: string; deletedBy?: string; deletedWith?: string };
const entries = (ctx: Context) => ctx.db.collection<Stored>('libraryEntries');
const storage = (ctx: Context) => new GridFSBucket(ctx.db, { bucketName: 'libraryFiles' });
const who = (ctx: Context): RulePerson => ({ _id: ctx.person._id, departmentId: ctx.person.departmentId, admin: can(ctx.person, 'doc.archive') });
const everything = (ctx: Context) => entries(ctx).find({ companyId: tenant(ctx) }).toArray();
const alive = (rows: Stored[]) => rows.filter((row) => !row.deletedAt);
const must = <T,>(plan: Plan<T>) => { if (!plan.ok) throw new HttpError(400, plan.error); return plan; };

function present(row: Stored, person: RulePerson, copies: Map<string, number>): LibraryEntry {
  const { deletedBy: _by, deletedWith: _with, ...rest } = row;
  const base = { ...rest, canEdit: manageable(row, person) };
  if (base.kind === 'folder') return { ...base, access: base.access || 'private', departmentId: base.departmentId ?? null };
  const { fileReference: _reference, sha256, ...file } = base as StoredFile & { canEdit: boolean };
  return { ...file, copies: copies.get(sha256) || 1 };
}

/** Removes Trash items past the retention period, files included. Runs whenever the Library is opened. */
async function purgeExpired(ctx: Context, rows: Stored[]) {
  const gone = expiredTrash(rows, Date.now());
  if (gone.length) await removeRows(ctx, rows.filter((row) => gone.includes(row._id)));
}

async function removeRows(ctx: Context, rows: Stored[]) {
  const bucket = storage(ctx);
  for (const row of rows) {
    if (row.kind === 'file' && ObjectId.isValid(row.fileReference)) await bucket.delete(new ObjectId(row.fileReference)).catch(() => console.error('[DVC] Library file was already gone', row._id));
  }
  await entries(ctx).deleteMany({ companyId: tenant(ctx), _id: { $in: rows.map((row) => row._id) } });
}

export async function listLibrary(ctx: Context) {
  let rows = await everything(ctx);
  await purgeExpired(ctx, rows).then(async () => { rows = await everything(ctx); }, () => undefined);
  const person = who(ctx);
  const live = alive(rows);
  const seen = visibleIds(live, person);
  const visible = live.filter((row) => seen.has(row._id));
  const copies = new Map<string, number>();
  for (const row of visible) if (row.kind === 'file') copies.set(row.sha256, (copies.get(row.sha256) || 0) + 1);
  return visible.map((row) => present(row, person, copies)).sort((a, b) => a.name.localeCompare(b.name) || a._id.localeCompare(b._id));
}

/** Top-level Trash items the person added (or all of them for people who can manage everyone's files). */
export async function listTrash(ctx: Context) {
  const person = who(ctx);
  return (await everything(ctx)).filter((row) => row.deletedAt && !row.deletedWith && manageable(row, person))
    .map((row) => present(row, person, new Map())).sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
}

function validName(value: unknown, label: string) {
  const name = text(value, 120, label);
  if (name === '.' || name === '..' || /[\/\\\u0000-\u001f\u007f]/.test(name)) throw new HttpError(400, `Enter a valid ${label.toLowerCase()}.`);
  return name;
}

async function parentAt(ctx: Context, value: unknown) {
  const parentId = text(value, 100, 'Folder', false);
  if (!parentId) return null;
  const live = alive(await everything(ctx));
  const parent = live.find((row) => row._id === parentId && row.kind === 'folder');
  if (!parent || !visibleIds(live, who(ctx)).has(parent._id)) throw new HttpError(404, 'Folder not found.');
  return parent._id;
}

export async function createLibraryFolder(ctx: Context, data: Record<string, unknown>) {
  const name = validName(data.name, 'Folder name');
  const folder: LibraryFolder = { companyId: tenant(ctx), ownerId: ctx.person._id, _id: id(), parentId: await parentAt(ctx, data.parentId), name, kind: 'folder', createdAt: now(), access: 'private', departmentId: null };
  await entries(ctx).insertOne(folder);
  return folder;
}

export async function uploadLibraryFile(ctx: Context, request: Request, data: Record<string, unknown>): Promise<UploadedFile> {
  const companyId = tenant(ctx);
  const parentId = await parentAt(ctx, data.parentId);
  const name = fileNameOf(data.fileName);
  const entryId = id();
  const bucket = storage(ctx);
  const saved = await writeFile(bucket, () => uploadStream(request), name, { companyId, ownerId: ctx.person._id, entryId }, request.signal);
  const file: LibraryFile = {
    companyId, ownerId: ctx.person._id, _id: entryId, parentId, name, kind: 'file', createdAt: now(), size: saved.size,
    mime: documentMime(name) || 'application/octet-stream',
  };
  try {
    await entries(ctx).insertOne({ ...file, fileReference: saved.fileId.toHexString(), sha256: saved.sha256 });
  } catch (error) {
    const confirmed = await entries(ctx).findOne({ companyId, _id: entryId }).catch(() => undefined);
    if (confirmed === null) await bucket.delete(saved.fileId).catch(() => console.error('[DVC] Unattached Library upload', saved.fileId));
    if (!confirmed) throw error;
  }
  // Identical files are allowed. The person is only told about them.
  const live = alive(await everything(ctx));
  const seen = visibleIds(live, who(ctx));
  const names = new Map(live.map((row) => [row._id, row.name]));
  const duplicates = live.filter((row) => row.kind === 'file' && row._id !== entryId && row.sha256 === saved.sha256 && seen.has(row._id)).slice(0, 5)
    .map((row) => ({ _id: row._id, name: row.name, folder: row.parentId ? names.get(row.parentId) || 'a folder' : 'Library' }));
  return { ...file, canEdit: true, copies: duplicates.length + 1, duplicates };
}

export async function libraryFile(ctx: Context, fileId: string) {
  const live = alive(await everything(ctx));
  const entry = live.find((row) => row._id === fileId);
  if (!entry || entry.kind !== 'file' || !visibleIds(live, who(ctx)).has(entry._id) || !ObjectId.isValid(entry.fileReference)) throw new HttpError(404, 'Library file not found.');
  const bucket = storage(ctx);
  const _id = new ObjectId(entry.fileReference);
  if (!await bucket.find({ _id, 'metadata.companyId': entry.companyId, 'metadata.ownerId': entry.ownerId, 'metadata.entryId': entry._id }).hasNext()) {
    throw new HttpError(404, 'Library file not found.');
  }
  return { entry, open: () => bucket.openDownloadStream(_id) };
}

const idsOf = (data: Record<string, unknown>) => data.ids ?? (data.id ? [data.id] : undefined);

/** Renames, moves, deletes, restores, purges and shares. Every action is checked against the rules in library-rules.ts. */
export async function libraryAction(ctx: Context, data: Record<string, unknown>) {
  const companyId = tenant(ctx);
  const person = who(ctx);
  const action = text(data.action, 20, 'Action');
  const rows = await everything(ctx);
  const live = alive(rows);
  const mark = { companyId };

  if (action === 'rename') {
    const entry = live.find((row) => row._id === text(data.id, 100, 'Item'));
    if (!entry || !visibleIds(live, person).has(entry._id)) throw new HttpError(404, 'Item not found.');
    if (!manageable(entry, person)) throw new HttpError(403, 'You can only rename files and folders that you added.');
    const name = entry.kind === 'file' ? fileNameOf(data.name) : validName(data.name, 'Folder name');
    await entries(ctx).updateOne({ ...mark, _id: entry._id }, { $set: entry.kind === 'file' ? { name, mime: documentMime(name) || 'application/octet-stream' } : { name } });
    return { ok: true };
  }
  if (action === 'move') {
    const parentId = data.parentId === null || data.parentId === undefined || data.parentId === '' ? null : text(data.parentId, 100, 'Folder');
    const plan = must(planMove(live, person, idsOf(data), parentId));
    if (plan.ids.length) await entries(ctx).updateMany({ ...mark, _id: { $in: plan.ids } }, { $set: { parentId } });
    return { ok: true, moved: plan.ids.length };
  }
  if (action === 'delete') {
    const plan = must(planDelete(live, person, idsOf(data)));
    const deletedAt = now();
    await entries(ctx).updateMany({ ...mark, _id: { $in: plan.tops } }, { $set: { deletedAt, deletedBy: ctx.person._id } });
    for (const top of plan.tops) {
      const below = plan.inside.filter((item) => item.with === top).map((item) => item.id);
      if (below.length) await entries(ctx).updateMany({ ...mark, _id: { $in: below } }, { $set: { deletedAt, deletedBy: ctx.person._id, deletedWith: top } });
    }
    return { ok: true, deleted: plan.tops.length, days: trashDays };
  }
  if (action === 'restore') {
    const plan = must(planRestore(rows, person, idsOf(data)));
    await entries(ctx).updateMany({ ...mark, _id: { $in: plan.restore } }, { $unset: { deletedAt: '', deletedBy: '', deletedWith: '' } });
    if (plan.reparent.length) await entries(ctx).updateMany({ ...mark, _id: { $in: plan.reparent } }, { $set: { parentId: null } });
    return { ok: true, restored: plan.restore.length };
  }
  if (action === 'purge') {
    const plan = must(planPurge(rows, person, idsOf(data)));
    await removeRows(ctx, rows.filter((row) => plan.remove.includes(row._id)));
    return { ok: true, removed: plan.remove.length };
  }
  if (action === 'access') {
    const folder = live.find((row) => row._id === text(data.id, 100, 'Folder'));
    if (!folder || folder.kind !== 'folder' || !visibleIds(live, person).has(folder._id)) throw new HttpError(404, 'Folder not found.');
    if (!manageable(folder, person)) throw new HttpError(403, 'Only the person who created a folder can change who can see it.');
    const access = data.access as LibraryAccess;
    if (!['private', 'company', 'department'].includes(access)) throw new HttpError(400, 'Choose who can see this folder.');
    let departmentId: string | null = null;
    if (access === 'department') {
      departmentId = text(data.departmentId, 100, 'Department');
      if (!await ctx.db.collection('departments').findOne({ _id: departmentId as never, companyId })) throw new HttpError(400, 'Department not found.');
    }
    await entries(ctx).updateOne({ ...mark, _id: folder._id }, { $set: { access, departmentId } });
    return { ok: true, descendants: descendants(live, folder._id).length };
  }
  throw new HttpError(400, 'Unknown Library action.');
}
