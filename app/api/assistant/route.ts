import { aiUsage } from '@/lib/ai';
import { ask, confirmCard, dismissCard, saveFeedback } from '@/lib/assistant';
import { actor, apiError, HttpError } from '@/lib/server';
import { tenant } from '@/lib/workspace';

export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  try {
    const ctx = await actor(request);
    return Response.json(await aiUsage(ctx, tenant(ctx)), { headers });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const ctx = await actor(request);
    tenant(ctx);
    if (Number(request.headers.get('content-length')) > 65_536) throw new HttpError(413, 'The request is too large.');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.action !== 'string') throw new HttpError(400, 'Choose an action.');
    switch (body.action) {
      case 'ask': return Response.json(await ask(ctx, body), { headers });
      case 'confirm': return Response.json(await confirmCard(ctx, body), { headers });
      case 'dismiss': await dismissCard(ctx, body); return Response.json({ ok: true }, { headers });
      case 'feedback': await saveFeedback(ctx, body); return Response.json({ ok: true }, { headers });
      default: throw new HttpError(400, 'Unknown action.');
    }
  } catch (error) { return apiError(error); }
}
