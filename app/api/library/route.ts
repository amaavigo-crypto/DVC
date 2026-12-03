import { createLibraryFolder, libraryAction, listLibrary, listTrash, uploadLibraryFile } from '@/lib/file-library';
import { uploadMetadata } from '@/lib/files';
import { actor, apiError, HttpError } from '@/lib/server';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  try {
    const ctx = await actor(request);
    return Response.json(new URL(request.url).searchParams.has('trash') ? await listTrash(ctx) : await listLibrary(ctx), { headers });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await actor(request);
    if (Number(request.headers.get('content-length')) > 65_536) throw new HttpError(413, 'The request is too large.');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid request.');
    return Response.json(await libraryAction(ctx, body), { headers });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const ctx = await actor(request);
    if (request.headers.get('content-type')?.split(';')[0] === 'application/json') {
      if (Number(request.headers.get('content-length')) > 4096) throw new HttpError(413, 'The request is too large.');
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Enter a folder name.');
      return Response.json(await createLibraryFolder(ctx, body), { status: 201, headers });
    }
    return Response.json(await uploadLibraryFile(ctx, request, uploadMetadata(request)), { status: 201, headers });
  } catch (error) { return apiError(error); }
}
