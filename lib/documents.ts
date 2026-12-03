import { Readable } from 'node:stream';
import type { ClientSession } from 'mongodb';
import { audience, categories, can, suggestionCategories, type SuggestionCategory, incrementVersion, nextStatus, seesVersion, type Acknowledgement, type Comment, type Company, type Department, type DocumentRecord, type Person, type Suggestion, type Version, type WorkflowAction } from './model';
import { HttpError, audit, bucket, id, now, text, transaction, type Context } from './server';
import { tenant } from './workspace';
import { wordText } from './docx';
import { compareTexts } from './compare';
import { anchorable, cleanAnchor } from './anchor';
import { cleanHtml, docxFromClean, plainText, serialize } from './html';
import { fileNameOf, uploadStream, writeFile } from './files';
import { stampPdf } from './stamp';
import { stampDocx } from './stamp-docx';
import { libraryFile } from './file-library';
import { documentMime } from './library-model';
import { indexVersion } from './version-text';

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
  if (!can(ctx.person, 'doc.create') || (doc && (doc.archived || (!can(ctx.person, 'doc.archive') && doc.ownerId !== ctx.person._id)))) {
    throw new HttpError(403, 'You cannot add a version to this document.');
  }
}

export async function uploadVersion(ctx: Context, request: Request, data: Record<string, unknown>) {
  return saveVersion(ctx, data, {
    name: fileNameOf(data.fileName), open: () => uploadStream(request), signal: request.signal,
  });
}

export async function useLibraryFile(ctx: Context, data: Record<string, unknown>) {
  authorFor(ctx, null);
  const { entry, open } = await libraryFile(ctx, text(data.libraryFileId, 100, 'Library file'));
  return saveVersion(ctx, data, { name: entry.name, open, sha256: entry.sha256 });
}

async function saveVersion(ctx: Context, data: Record<string, unknown>, source: {
  name: string; open: () => Readable; signal?: AbortSignal; sha256?: string; extra?: Record<string, unknown>;
}) {
  const companyId = tenant(ctx);
  const existingId = text(data.documentId, 100, 'Document', false);
  const existing = existingId ? await documentAt(ctx, existingId) : null;
  authorFor(ctx, existing);
  const fileName = source.name;
  const mime = documentMime(fileName);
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
  const storage = bucket(ctx.db);
  const { fileId, size, sha256 } = await writeFile(storage, source.open, fileName, { companyId, documentId, versionId }, source.signal);
  const fileReference = fileId.toHexString();

  try {
    if (source.sha256 && source.sha256 !== sha256) throw new HttpError(409, 'The Library file could not be copied intact.');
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
        sha256, authorId: ctx.person._id, createdAt, effectiveOn, reviewDueOn, summary, ...source.extra,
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

const maxEditorHtml = 400_000;

/** Save what was written in the built-in editor: the HTML is cleaned, kept for later editing, and rendered to a Word file. */
export async function saveEditorVersion(ctx: Context, data: Record<string, unknown>) {
  authorFor(ctx, null);
  const html = typeof data.html === 'string' ? data.html : '';
  if (html.length > maxEditorHtml) throw new HttpError(400, 'This document is too large for the editor. Upload it as a file instead.');
  const clean = cleanHtml(html);
  if (!plainText(clean).trim()) throw new HttpError(400, 'Write something in the document before saving.');
  const existingId = text(data.documentId, 100, 'Document', false);
  const existing = existingId ? await documentAt(ctx, existingId) : null;
  const code = existing?.code || text(data.code, 70, 'Document code').toUpperCase();
  const title = existing?.title || text(data.title, 160, 'Title');
  const buffer = await docxFromClean(clean, title);
  const safe = code.replace(/[^A-Z0-9._-]/g, '-').toLowerCase();
  return saveVersion(ctx, data, { name: `${safe}.docx`, open: () => Readable.from(buffer), extra: { editorHtml: serialize(clean), editable: true } });
}

/** The saved editor HTML of a version, for opening it as the starting point of a new revision. */
export async function editorSource(ctx: Context, data: Record<string, unknown>) {
  const { doc, version } = await visibleVersion(ctx, text(data.versionId, 100, 'Version'));
  authorFor(ctx, doc);
  const stored = await ctx.db.collection<Version & { editorHtml?: string }>('versions').findOne({ _id: version._id, companyId: doc.companyId }, { projection: { editorHtml: 1 } });
  if (!stored?.editorHtml) throw new HttpError(404, 'This version was uploaded as a file, so it cannot be opened in the editor.');
  return { html: stored.editorHtml };
}

export async function openFile(ctx: Context, versionId: string, original = true) {
  const { version } = await visibleVersion(ctx, versionId);
  const pointer = await ctx.db.collection<Version & { fileReference: string; stampedReference?: string }>('versions').findOne({ _id: versionId, companyId: version.companyId });
  const { ObjectId } = await import('mongodb');
  const reference = !original && pointer?.stampedReference ? pointer.stampedReference : pointer?.fileReference;
  if (!reference || !ObjectId.isValid(reference)) throw new HttpError(404, 'File not found.');
  const storage = bucket(ctx.db);
  const fileId = new ObjectId(reference);
  const found = await storage.find({ _id: fileId, 'metadata.companyId': version.companyId, 'metadata.versionId': versionId }).next();
  if (!found) throw new HttpError(404, 'File not found.');
  return { version, stream: storage.openDownloadStream(fileId), stamped: reference !== pointer?.fileReference, size: found.length };
}

/** Best-effort: build a controlled copy (PDF or Word) with company header and footer after a version is published. */
async function stampPublished(ctx: Context, versionId: string) {
  try {
    const versions = ctx.db.collection<Version & { fileReference: string; stampedReference?: string }>('versions');
    const version = await versions.findOne({ _id: versionId, companyId: tenant(ctx) });
    const word = version?.fileName.toLowerCase().endsWith('.docx');
    if (!version || (version.mime !== 'application/pdf' && !word) || version.stampedReference) return;
    const doc = await documentAt(ctx, version.documentId);
    const { ObjectId } = await import('mongodb');
    const storage = bucket(ctx.db);
    const parts: Buffer[] = [];
    for await (const chunk of storage.openDownloadStream(new ObjectId(version.fileReference))) parts.push(chunk);
    const source = Buffer.concat(parts);
    const publishedOn = (version.publishedAt || now()).slice(0, 10);
    const stamped = word
      ? await (async () => {
        const people = ctx.db.collection<Person>('people');
        const [author, reviewer] = await Promise.all([people.findOne({ _id: version.authorId, companyId: version.companyId }), version.reviewerId ? people.findOne({ _id: version.reviewerId, companyId: version.companyId }) : null]);
        return stampDocx(source, {
          company: ctx.company?.name || '', code: doc.code, title: doc.title, version: version.number,
          effectiveOn: version.effectiveOn, reviewDueOn: version.reviewDueOn,
          createdBy: author?.name || 'Former member', createdOn: version.createdAt,
          approvedBy: reviewer?.name || 'Not recorded', approvedOn: version.reviewedAt || version.publishedAt || '',
        });
      })()
      : await stampPdf(source, {
        company: ctx.company?.name || '', code: doc.code, title: doc.title, version: version.number,
        effectiveOn: version.effectiveOn, publishedOn,
      });
    const written = await writeFile(storage, () => Readable.from(stamped), version.fileName, { companyId: version.companyId, documentId: doc._id, versionId, stamped: 'true' });
    await versions.updateOne({ _id: versionId, companyId: version.companyId }, { $set: { stampedReference: written.fileId.toHexString(), stamped: true } });
  } catch { console.error('[DVC] Controlled copy was not created for', versionId); }
}

export async function transition(ctx: Context, action: WorkflowAction, data: Record<string, unknown>) {
  const target = text(data.versionId, 100, 'Version');
  await transaction(ctx, async (session) => {
    const { doc, version } = await visibleVersion(ctx, text(data.versionId, 100, 'Version'), session);
    const status = nextStatus(ctx.person, doc, version, action);
    if (!status) throw new HttpError(409, 'This action is unavailable for the current version.');
    if (action === 'publish' && version._id !== doc.latestId) throw new HttpError(409, 'Publish the latest revision of this document.');
    if (action === 'submit') {
      // A revision that answers a reviewer's request cannot go back for review until their comments are resolved.
      const earlier = await ctx.db.collection<Version>('versions').find({ documentId: doc._id, companyId: doc.companyId, sequence: { $lt: version.sequence }, status: 'REVISION_REQUIRED' }, { session }).toArray();
      const open = earlier.length ? await ctx.db.collection<Comment>('comments').countDocuments({ companyId: doc.companyId, versionId: { $in: earlier.map((item) => item._id) }, resolved: false }, { session }) : 0;
      if (open) throw new HttpError(409, `Resolve the ${open} open reviewer comment${open === 1 ? '' : 's'} on the earlier version before resubmitting.`);
    }
    const note = text(data.note, 3000, 'Review comments', action === 'reject' || action === 'revise');
    const versions = ctx.db.collection<Version>('versions');
    const documents = ctx.db.collection<DocumentRecord>('documents');
    if (action === 'publish' && doc.publishedId) {
      await versions.updateOne({ _id: doc.publishedId, companyId: doc.companyId, status: 'PUBLISHED' }, { $set: { status: 'SUPERSEDED' } }, { session });
      await audit(ctx, 'VERSION_SUPERSEDED', doc.code, doc.publishedId, session);
    }
    const review = action === 'approve' || action === 'reject' || action === 'revise';
    await versions.updateOne({ _id: version._id, companyId: doc.companyId }, { $set: {
      status, ...(review ? { reviewNote: note, reviewerId: ctx.person._id, reviewedAt: now() } : {}),
      ...(action === 'publish' ? { publishedAt: now(), publishedBy: ctx.person._id } : {}),
    } }, { session });
    if (action === 'publish' || action === 'withdraw' || action === 'expire') {
      await documents.updateOne({ _id: doc._id, companyId: doc.companyId }, { $set: { publishedId: action === 'publish' ? version._id : null } }, { session });
    }
    await audit(ctx, `VERSION_${status}`, doc.code, `v${version.number}${note ? ` · ${note}` : ''}`, session);
  });
  if (action === 'publish') { await indexVersion(ctx.db, tenant(ctx), target); await stampPublished(ctx, target); }
}

export async function archiveDocument(ctx: Context, data: Record<string, unknown>) {
  if (!can(ctx.person, 'doc.archive')) throw new HttpError(403, 'You cannot archive or restore documents.');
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
    if (!can(ctx.person, 'doc.acknowledge') && !(other && other !== ctx.person._id)) throw new HttpError(403, 'You cannot acknowledge documents.');
    const person = other && other !== ctx.person._id
      ? can(ctx.person, 'compliance.signoff') && await ctx.db.collection<Person>('people').findOne({ _id: other, companyId: doc.companyId }, { session })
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
  const category = typeof data.category === 'string' && data.category in suggestionCategories ? data.category as SuggestionCategory : 'GENERAL';
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Suggestion>('suggestions').insertOne({
      _id: id(), companyId, documentId: documentId || null, title, body, category,
      authorId: ctx.person._id, authorName: ctx.person.name, at: now(), status: 'OPEN',
    }, { session });
    await audit(ctx, 'SUGGESTION_SUBMITTED', title, '', session);
  });
}

export async function decideSuggestion(ctx: Context, data: Record<string, unknown>) {
  if (!can(ctx.person, 'suggestion.review')) throw new HttpError(403, 'You cannot review suggestions.');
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
  const result = compareTexts(a, b);
  if (!result) throw new HttpError(400, 'The changes are too extensive to compare.');
  return result;
}

export async function addComment(ctx: Context, data: Record<string, unknown>) {
  const { doc, version } = await visibleVersion(ctx, text(data.versionId, 100, 'Version'));
  if (doc.archived || !can(ctx.person, 'doc.comment')) throw new HttpError(403, 'You cannot comment on this version.');
  const body = text(data.body, 3000, 'Comment');
  let anchor: ReturnType<typeof cleanAnchor> = null;
  try { anchor = cleanAnchor(data.anchor); } catch { throw new HttpError(400, 'Select a passage of the document to comment on.'); }
  if (anchor && !anchorable(version.fileName)) throw new HttpError(400, 'Comments on a passage are available for Word, text and Markdown files.');
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Comment>('comments').insertOne({
      _id: id(), companyId: doc.companyId, documentId: doc._id, versionId: version._id,
      authorId: ctx.person._id, authorName: ctx.person.name, body, at: now(), resolved: false, ...(anchor ? { anchor } : {}),
    }, { session });
    await audit(ctx, 'COMMENT_ADDED', doc.code, `v${version.number}${anchor ? ' · on a passage' : ''}`, session);
  });
}

export async function resolveComment(ctx: Context, data: Record<string, unknown>) {
  if (typeof data.resolved !== 'boolean') throw new HttpError(400, 'Choose resolve or reopen.');
  const comments = ctx.db.collection<Comment>('comments');
  const comment = await comments.findOne({ _id: text(data.commentId, 100, 'Comment'), companyId: tenant(ctx) });
  if (!comment) throw new HttpError(404, 'Comment not found.');
  const { doc, version } = await visibleVersion(ctx, comment.versionId);
  if (doc.archived || !can(ctx.person, 'doc.comment')) throw new HttpError(403, 'You cannot update this comment.');
  await transaction(ctx, async (session) => {
    await comments.updateOne({ _id: comment._id, companyId: comment.companyId },
      data.resolved ? { $set: { resolved: true, resolvedBy: ctx.person._id } } : { $set: { resolved: false }, $unset: { resolvedBy: '' } }, { session });
    await audit(ctx, data.resolved ? 'COMMENT_RESOLVED' : 'COMMENT_REOPENED', doc.code, `v${version.number}`, session);
  });
}
