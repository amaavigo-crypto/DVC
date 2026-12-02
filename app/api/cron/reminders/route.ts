import { timingSafeEqual } from 'node:crypto';
import { scheduledReminders } from '@/lib/reminders';
import { apiError, HttpError } from '@/lib/server';

export const runtime = 'nodejs';

/** Call daily with `Authorization: Bearer $CRON_SECRET` from your scheduler. */
export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET || '';
    const given = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1] || '';
    const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
    if (!ok) throw new HttpError(401, 'Unauthorized.');
    return Response.json({ ok: true, ...await scheduledReminders() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiError(error); }
}
