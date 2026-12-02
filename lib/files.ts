import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ObjectId, type GridFSBucket } from 'mongodb';
import { HttpError, text } from './server';

export const fileLimit = () => {
  const configured = Number(process.env.DVC_MAX_UPLOAD_BYTES);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 25 * 1024 * 1024;
};

export function fileNameOf(value: unknown) {
  return text(value, 230, 'File name').replace(/[\/\\\u0000-\u001f\u007f]/g, '_').toWellFormed();
}

export function uploadMetadata(request: Request) {
  const input = request.headers.get('x-dvc-metadata') || '';
  if (!input || input.length > 12_000) throw new HttpError(400, 'Upload metadata is missing or too large.');
  let metadata: Record<string, unknown>;
  try { metadata = JSON.parse(decodeURIComponent(input)); }
  catch { throw new HttpError(400, 'Invalid upload metadata.'); }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new HttpError(400, 'Invalid upload metadata.');
  return metadata;
}

export function uploadStream(request: Request) {
  if (!request.body) throw new HttpError(400, 'Choose a file to upload.');
  if (Number(request.headers.get('content-length')) > fileLimit()) throw new HttpError(413, 'This file exceeds the upload limit.');
  return Readable.fromWeb(request.body as import('node:stream/web').ReadableStream);
}

export async function writeFile(storage: GridFSBucket, open: () => Readable, name: string, metadata: Record<string, string>, signal?: AbortSignal) {
  const hash = createHash('sha256');
  const limit = fileLimit();
  let size = 0;
  const guard = new Transform({
    transform(bytes: Buffer, _encoding, done) {
      size += bytes.length;
      if (size > limit) { done(new HttpError(413, 'This file exceeds the upload limit.')); return; }
      hash.update(bytes);
      done(null, bytes);
    },
    flush(done) { done(size ? undefined : new HttpError(400, 'The file is empty.')); },
  });
  const source = open();
  const fileId = new ObjectId();
  const sink = storage.openUploadStreamWithId(fileId, name, { metadata });
  try {
    await pipeline(source, guard, sink, { signal });
    return { fileId, size, sha256: hash.digest('hex') };
  } catch (error) {
    await sink.abort().catch(() => undefined);
    throw error;
  }
}

export function downloadResponse(file: { name: string; size: number; mime: string }, stream: Readable) {
  const escaped = encodeURIComponent(file.name.toWellFormed()).replace(/['()*]/g, (value) => '%' + value.charCodeAt(0).toString(16));
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename*=UTF-8''${escaped}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
