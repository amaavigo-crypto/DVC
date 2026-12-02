import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { diffLines } from 'diff';
import type { ClientSession } from 'mongodb';
import { audience, categories, has, incrementVersion, nextStatus, seesVersion, type Acknowledgement, type Department, type DocumentRecord, type Person, type Suggestion, type Version, type WorkflowAction } from './model';
import { HttpError, audit, bucket, id, now, text, transaction, type Context } from './server';
import { tenant } from './workspace';
import { wordText } from './docx';

const MIME: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword', '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
};

export const fileLimit = () => {
  const configured = Number(process.env.DVC_MAX_UPLOAD_BYTES);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 25 * 1024 * 1024;
};

function date(value: unknown, label: string) {
  const val = text(value, 10, label, false);
  if (val && (!/^\d{4}-\d{2}-\d{2}$/.test(val) || new Date(val).toJSON()?.slice(0, 10) !== val)) throw new HttpError(400, `Enter a valid ${label.toLowerCase()}.`);
  return val;
}

async function documentAt(ctx: Context, documentId: string, session?: ClientSession) {
  const doc = await ctx.db.collection<DocumentRecord>('documents').findOne({ _id: documentId, companyId: tenant(ctx) }, { session });
  if (!doc) throw new HttpError(404, 'Document not found.');
  return doc;
}

export async function visibleVersion(ctx: Context, versionId: string, session?: ClientSession) {
  const version = await ctx.db.collection<Version>('versions').findOne({ _id: versionId, companyId: tenant(ctx) }, { session });
  if (!version) throw new HttpError(404, 'Version not found.');
  const doc = await documentAt(ctx, version.documentId, session);
  if (!seesVersion(ctx.person, doc, version)) throw new HttpError(404, 'Version not found.');
  return { doc, version };
}

function authorFor(ctx: Context, doc: DocumentRecord | null) {
  if (!has(ctx.person, 'author') || (doc && (doc.archived || (!has(ctx.person, 'admin') && doc.ownerId !== ctx.person._id)))) {
    throw new HttpError(403, 'You cannot add a version to this document.');
  }
}

export async function uploadVersion(ctx: Context, request: Request, data: Record<string, unknown>) {
  const companyId = tenant(ctx);
  const existingId = text(data.documentId, 100, 'Document', false);
  const existing = existingId ? await documentAt(ctx, existingId) : null;
  authorFor(ctx, existing);
  const fileName = text(data.fileName, 230, 'File name').replace(/[\/\\\u0000-\u001f\u007f]/g, '_');
  const extension = fileName.match(/\.[^.]+$/)?.[0].toLowerCase() || '';
  const mime = MIME[extension];
  if (!mime) throw new HttpError(400, 'Choose a supported document or video file.');
  const effectiveOn = date(data.effectiveOn, 'Effective date');
  const reviewDueOn = date(data.reviewDueOn, 'Review date');
  if (effectiveOn && reviewDueOn && reviewDueOn < effectiveOn) throw new HttpError(400, 'Review date must be on or after the effective date.');
  const summary = text(data.summary, 2000, 'Change summary', false);
  const versionId = id();
  const documentId = existing?._id || id();
  const title = existing?.title || text(data.title, 160, 'Title');
  const category = existing?.category || text(data.category, 40, 'Category');
  if (!categories.some((item) => item === category)) throw new HttpError(400, 'Choose a document category.');
  const code = existing?.code || text(data.code, 70, 'Document code').toUpperCase();
  if (!existing && !/^[A-Z0-9][A-Z0-9._-]*$/.test(code)) throw new HttpError(400, 'Use letters, numbers, dots, underscores or hyphens in the document code.');
  const description = existing?.description ?? text(data.description, 2000, 'Description', false);
  const departmentId = existing?.departmentId ?? (text(data.departmentId, 100, 'Department', false) || null);
  if (!existing && departmentId && !await ctx.db.collection<Department>('departments').findOne({ _id: departmentId, companyId })) {
    throw new HttpError(400, 'Choose an existing department.');
  }
  if (!request.body) throw new HttpError(400, 'Choose a file to upload.');
  const limit = fileLimit();
  if (Number(request.headers.get('content-length')) > limit) throw new HttpError(413, 'This file exceeds the upload limit.');

  const hash = createHash('sha256');
  let size = 0;
  const guard = new Transform({
    transform(bytes: Buffer, _encoding, done) {
      size += bytes.length;
      if (size > limit) { done(new HttpError(413, 'This file exceeds the upload limit.')); return; }
      hash.update(bytes);
      done(null, bytes);
    },
  });
  const storage = bucket(ctx.db);
  const fileId = new (await import('mongodb')).ObjectId();
  const sink = storage.openUploadStreamWithId(fileId, fileName, { metadata: { companyId, documentId, versionId } });
  try {
    await pipeline(Readable.fromWeb(request.body as import('node:stream/web').ReadableStream), guard, sink, { signal: request.signal });
  } catch (error) {
    await sink.abort().catch(() => undefined);
    throw error;
  }
  const fileReference = fileId.toHexString();

  try {
    if (!size) throw new HttpError(400, 'The file is empty.');
    const sha256 = hash.digest('hex');
    return await transaction(ctx, async (session) => {
      const documents = ctx.db.collection<DocumentRecord>('documents');
      const versions = ctx.db.collection<Version & { fileReference: string }>('versions');
      const doc = existing ? await documentAt(ctx, documentId, session) : null;
      authorFor(ctx, doc);
      const previous = doc ? await versions.findOne({ _id: doc.latestId, companyId }, { session }) : null;
      const sequence = doc?.nextRevision ?? 1;
      const number = incrementVersion(previous?.number, data.kind === 'major' ? 'major' : 'minor');
      const createdAt = now();
      if (doc) {
        await documents.updateOne({ _id: documentId, companyId }, { $set: { latestId: versionId }, $inc: { nextRevision: 1 } }, { session });
      } else {
        await documents.insertOne({
          _id: documentId, companyId, code, title, category, description, departmentId, ownerId: ctx.person._id,
          acknowledge: data.acknowledge === true, createdAt, publishedId: null, latestId: versionId, archived: false, nextRevision: 2,
        }, { session });
      }
      await versions.insertOne({
        _id: versionId, fileReference, companyId, documentId, number, sequence, status: 'DRAFT', fileName, size, mime,
        sha256, authorId: ctx.person._id, createdAt, effectiveOn, reviewDueOn, summary,
      }, { session });
      await audit(ctx, doc ? 'VERSION_UPLOADED' : 'DOCUMENT_CREATED', code, `v${number} · ${fileName}`, session);
      return { documentId, versionId };
    });
  } catch (error) {
    const referenced = await ctx.db.collection<Version>('versions').findOne({ _id: versionId, companyId }).catch(() => undefined);
    if (referenced === null) await storage.delete(fileId).catch(() => console.error('[DVC] Unattached upload', fileReference));
    if (referenced) return { documentId, versionId };
    throw error;
  }
}

export async function openFile(ctx: Context, versionId: string) {
  const { version } = await visibleVersion(ctx, versionId);
  const pointer = await ctx.db.collection<Version & { fileReference: string }>('versions').findOne({ _id: versionId, companyId: version.companyId });
  const { ObjectId } = await import('mongodb');
  if (!pointer?.fileReference || !ObjectId.isValid(pointer.fileReference)) throw new HttpError(404, 'File not found.');
  const storage = bucket(ctx.db);
  const fileId = new ObjectId(pointer.fileReference);
  if (!await storage.find({ _id: fileId, 'metadata.companyId': version.companyId, 'metadata.versionId': versionId }).hasNext()) throw new HttpError(404, 'File not found.');
  return { version, stream: storage.openDownloadStream(fileId) };
}

export async function transition(ctx: Context, action: WorkflowAction, data: Record<string, unknown>) {
  await transaction(ctx, async (session) => {
    const { doc, version } = await visibleVersion(ctx, text(data.versionId, 100, 'Version'), session);
    const status = nextStatus(ctx.person, doc, version, action);
    if (!status) throw new HttpError(409, 'This action is unavailable for the current version.');
    if (action === 'publish' && version._id !== doc.latestId) throw new HttpError(409, 'Publish the latest revision of this document.');
    const note = text(data.note, 3000, 'Review comments', action === 'reject' || action === 'revise');
    const versions = ctx.db.collection<Version>('versions');
    const documents = ctx.db.collection<DocumentRecord>('documents');
    if (action === 'publish' && doc.publishedId) {
      await versions.updateOne({ _id: doc.publishedId, companyId: doc.companyId, status: 'PUBLISHED' }, { $set: { status: 'SUPERSEDED' } }, { session });
      await audit(ctx, 'VERSION_SUPERSEDED', doc.code, doc.publishedId, session);
    }
    const review = action === 'approve' || action === 'reject' || action === 'revise';
    await versions.updateOne({ _id: version._id, companyId: doc.companyId }, { $set: {
      status, ...(review ? { reviewNote: note, reviewerId: ctx.person._id } : {}),
      ...(action === 'publish' ? { publishedAt: now(), publishedBy: ctx.person._id } : {}),
    } }, { session });
    if (action === 'publish' || action === 'withdraw' || action === 'expire') {
      await documents.updateOne({ _id: doc._id, companyId: doc.companyId }, { $set: { publishedId: action === 'publish' ? version._id : null } }, { session });
    }
    await audit(ctx, `VERSION_${status}`, doc.code, `v${version.number}${note ? ` · ${note}` : ''}`, session);
  });
}

export async function archiveDocument(ctx: Context, data: Record<string, unknown>) {
  if (!has(ctx.person, 'admin')) throw new HttpError(403, 'Company administrators only.');
  if (typeof data.archived !== 'boolean') throw new HttpError(400, 'Choose archive or restore.');
  await transaction(ctx, async (session) => {
    const doc = await documentAt(ctx, text(data.documentId, 100, 'Document'), session);
    if (doc.archived === data.archived) return;
    await ctx.db.collection<DocumentRecord>('documents').updateOne({ _id: doc._id, companyId: doc.companyId },
      { $set: { archived: data.archived as boolean } }, { session });
    await audit(ctx, data.archived ? 'DOCUMENT_ARCHIVED' : 'DOCUMENT_RESTORED', doc.code, doc.title, session);
  });
}

export async function acknowledge(ctx: Context, data: Record<string, unknown>) {
  const versionId = text(data.versionId, 100, 'Version');
  await transaction(ctx, async (session) => {
    const { doc, version } = await visibleVersion(ctx, versionId, session);
    if (doc.archived || !doc.acknowledge || doc.publishedId !== versionId || version.status !== 'PUBLISHED') throw new HttpError(409, 'This version is not awaiting acknowledgement.');
    const other = text(data.userId, 100, 'User', false);
    const person = other && other !== ctx.person._id
      ? has(ctx.person, 'admin') && await ctx.db.collection<Person>('people').findOne({ _id: other, companyId: doc.companyId }, { session })
      : ctx.person;
    if (!person || !audience(person, doc)) throw new HttpError(403, 'This acknowledgement is outside your access.');
    const ackId = `${versionId}:${person._id}`;
    const result = await ctx.db.collection<Acknowledgement>('acknowledgements').updateOne({ _id: ackId, companyId: doc.companyId }, {
      $setOnInsert: { _id: ackId, versionId, companyId: doc.companyId, documentId: doc._id, userId: person._id, at: now(),
        ...(person._id !== ctx.person._id ? { recordedBy: ctx.person._id } : {}) },
    }, { upsert: true, session });
    if (result.upsertedCount) await audit(ctx, 'DOCUMENT_ACKNOWLEDGED', doc.code, `v${version.number} · ${person.name}`, session);
  });
}

export async function suggest(ctx: Context, data: Record<string, unknown>) {
  const companyId = tenant(ctx);
  const documentId = text(data.documentId, 100, 'Document', false);
  if (documentId) {
    const doc = await documentAt(ctx, documentId);
    if (doc.archived || !doc.publishedId) throw new HttpError(404, 'Published document not found.');
    await visibleVersion(ctx, doc.publishedId);
  }
  const title = text(data.title, 160, 'Title');
  const body = text(data.body, 5000, 'Suggestion');
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Suggestion>('suggestions').insertOne({
      _id: id(), companyId, documentId: documentId || null, title, body,
      authorId: ctx.person._id, authorName: ctx.person.name, at: now(), status: 'OPEN',
    }, { session });
    await audit(ctx, 'SUGGESTION_SUBMITTED', title, '', session);
  });
}

export async function decideSuggestion(ctx: Context, data: Record<string, unknown>) {
  if (!has(ctx.person, 'reviewer', 'publisher')) throw new HttpError(403, 'You cannot review suggestions.');
  if (data.status !== 'ACCEPTED' && data.status !== 'DECLINED') throw new HttpError(400, 'Choose accept or decline.');
  const status = data.status;
  const note = text(data.note, 2000, 'Response', false);
  const suggestionId = text(data.suggestionId, 100, 'Suggestion');
  await transaction(ctx, async (session) => {
    const result = await ctx.db.collection<Suggestion>('suggestions').updateOne({ _id: suggestionId, companyId: tenant(ctx), status: 'OPEN' },
      { $set: { status, note } }, { session });
    if (!result.matchedCount) throw new HttpError(409, 'This suggestion is no longer open.');
    await audit(ctx, `SUGGESTION_${status}`, suggestionId, note, session);
  });
}

async function comparableText(ctx: Context, version: Version) {
  const extension = version.fileName.toLowerCase().split('.').pop();
  if (extension !== 'txt' && extension !== 'md' && extension !== 'docx') {
    throw new HttpError(400, 'Text comparison supports Word .docx, .txt and .md files.');
  }
  if (version.size > 2 * 1024 * 1024) throw new HttpError(400, 'Comparison supports files up to 2 MB.');
  const { stream } = await openFile(ctx, version._id);
  const parts: Buffer[] = [];
  for await (const chunk of stream) parts.push(chunk);
  const buffer = Buffer.concat(parts);
  try {
    const value = extension === 'docx' ? wordText(buffer) : buffer.toString('utf8');
    if (value.length > 180_000) throw new HttpError(400, 'This document has too much text to compare.');
    return value;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'This file could not be read for text comparison.');
  }
}

export async function compare(ctx: Context, data: Record<string, unknown>) {
  const before = await visibleVersion(ctx, text(data.beforeId, 100, 'Earlier version'));
  const after = await visibleVersion(ctx, text(data.afterId, 100, 'Later version'));
  if (before.doc._id !== after.doc._id || before.version.sequence >= after.version.sequence) throw new HttpError(400, 'Select earlier and later versions of the same document.');
  const [a, b] = await Promise.all([comparableText(ctx, before.version), comparableText(ctx, after.version)]);
  const changes = diffLines(a, b, { timeout: 1200 });
  if (!changes) throw new HttpError(400, 'The changes are too extensive to compare.');
  return { changes: changes.map(({ value, added, removed }) => ({ text: value, kind: added ? 'added' : removed ? 'removed' : 'same' })) };
}
