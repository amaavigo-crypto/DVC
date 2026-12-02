import { actor, apiError, HttpError, requireSameOrigin } from '@/lib/server';
import { uploadVersion } from '@/lib/documents';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const ctx = await actor();
    const input = request.headers.get('x-dvc-metadata') || '';
    if (!input || input.length > 12_000) throw new HttpError(400, 'Upload metadata is missing or too large.');
    let metadata: Record<string, unknown>;
    try { metadata = JSON.parse(decodeURIComponent(input)); }
    catch { throw new HttpError(400, 'Invalid upload metadata.'); }
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new HttpError(400, 'Invalid upload metadata.');
    return Response.json(await uploadVersion(ctx, request, metadata), { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiError(error); }
}
