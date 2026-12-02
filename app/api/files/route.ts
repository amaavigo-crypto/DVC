import { actor, apiError } from '@/lib/server';
import { uploadVersion } from '@/lib/documents';
import { uploadMetadata } from '@/lib/files';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const ctx = await actor(request);
    return Response.json(await uploadVersion(ctx, request, uploadMetadata(request)), { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiError(error); }
}
