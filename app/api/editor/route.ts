import { actor, apiError, HttpError } from '@/lib/server';
import { editorSource, saveEditorVersion } from '@/lib/documents';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };
const limit = 1_000_000;

/** Separate from /api/workspace because editor documents are larger than that route's request limit. */
export async function POST(request: Request) {
  try {
    const ctx = await actor(request);
    if (Number(request.headers.get('content-length')) > limit) throw new HttpError(413, 'This document is too large for the editor.');
    const raw = await request.text();
    if (raw.length > limit) throw new HttpError(413, 'This document is too large for the editor.');
    let body: unknown;
    try { body = JSON.parse(raw); } catch { throw new HttpError(400, 'Choose an action.'); }
    if (!body || typeof body !== 'object') throw new HttpError(400, 'Choose an action.');
    const data = body as Record<string, unknown>;
    if (data.action === 'save') return Response.json({ ok: true, ...await saveEditorVersion(ctx, data) }, { headers });
    if (data.action === 'source') return Response.json({ ok: true, ...await editorSource(ctx, data) }, { headers });
    throw new HttpError(400, 'Unknown action.');
  } catch (error) { return apiError(error); }
}
