/**
 * The notification bell.
 *
 *   GET  /api/notify/attention      -> { total, groups, partial }   what is waiting for the signed-in person
 *   GET  /api/notify/inbox          -> { items, unread }            their in-app updates
 *   POST /api/notify/inbox-read     -> { marked }                   body { ids: [...] } or { all: true }
 *
 * Everything is read as the signed-in person: company, role and permission checks come from the verified token. The list is live
 * (nothing is stored for "attention"); an item disappears when its work is done.
 */
import { authErrorResponse, requireActiveTenant, type AuthContext } from './authContext.js';
import { INBOX, db, personByUid, str, type InboxItem } from './core.js';
import { ackItems, assemble, reviewItems, type AttentionItem } from '../../shared/attention.js';
import { canReviewDocuments, summarizeReviewQueue, type DocVersion } from '../../shared/documentAgentTools.js';
import { hasPerm } from '../../shared/permissions.js';
import { istToday } from '../../shared/util.js';

type Result = { status: number; json: any };
export interface NotifyRequest { method: string; action: string; body?: any; headers: Record<string, any> }

const ok = (json: any): Result => ({ status: 200, json: { success: true, ...json } });
const slim = (q: any, ...fields: string[]) => (typeof q.select === 'function' ? q.select(...fields) : q);
const dayOf = (v: unknown) => String(v || '').slice(0, 10);

/** Versions of the company without their text. */
async function loadVersions(cid: string): Promise<DocVersion[]> {
  const fields = ['documentMasterId', 'documentId', 'documentTitle', 'versionNumber', 'status', 'createdById', 'createdByName', 'createdAt', 'publishedAt', 'effectiveFrom', 'effectiveTo', 'reviewDueDate', 'previousVersionId', 'changeSummary'];
  const snap = await slim(db().collection('versions').where('companyId', '==', cid), ...fields).get();
  return snap.docs.map((d: any) => { const { rawContent: _t, ...rest } = d.data() as any; return { ...rest, id: d.id } as DocVersion; });
}

/** Policies the person still has to acknowledge. */
async function myAcks(ctx: AuthContext) {
  const cid = ctx.companyId as string;
  if (!(ctx.isCompanyAdmin || hasPerm(ctx.perms, 'doc.acknowledge'))) return { active: { count: 0, items: [] as any[] } };
  const person = await personByUid(cid, ctx.uid);
  const ids = Array.from(new Set([ctx.uid, person?.docId].filter(Boolean) as string[]));
  const [pub, ...mine] = await Promise.all([
    slim(db().collection('versions').where('companyId', '==', cid).where('status', '==', 'PUBLISHED'), 'documentId').get(),
    ...ids.map((id) => db().collection('acknowledgments').where('companyId', '==', cid).where('employeeId', '==', id).get()),
  ]);
  const live = new Set<string>(pub.docs.map((d: any) => d.id));
  const seen = new Set<string>();
  const active: any[] = [];
  for (const snap of mine) {
    for (const d of snap.docs) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const a: any = d.data();
      if (a.status !== 'PENDING') continue;
      if (a.documentVersionId && !live.has(String(a.documentVersionId))) continue; // an older version's record is stale
      active.push({ documentId: String(a.documentId || ''), title: String(a.documentTitle || ''), versionNumber: String(a.versionNumber || ''), at: dayOf(a.createdAt) });
    }
  }
  return { active: { count: active.length, items: active.slice(0, 8) } };
}

async function attention(ctx: AuthContext): Promise<Result> {
  const today = istToday();
  let failed = false;
  const source = async (fn: () => Promise<AttentionItem[]>): Promise<AttentionItem[]> => {
    try { return await fn(); } catch (e: any) { console.warn('[notify] source failed:', e?.message || e); failed = true; return []; }
  };
  const results = await Promise.all([
    source(async () => ackItems(await myAcks(ctx))),
    source(async () => {
      if (!canReviewDocuments(ctx)) return [];
      const versions = await loadVersions(ctx.companyId as string);
      return reviewItems(summarizeReviewQueue(versions, today, { perms: ctx.perms, isCompanyAdmin: ctx.isCompanyAdmin, uid: ctx.uid }, 50));
    }),
  ]);
  return ok(assemble(results.flat(), failed));
}

async function inbox(ctx: AuthContext): Promise<Result> {
  const snap = await db().collection(INBOX).where('companyId', '==', ctx.companyId).where('uid', '==', ctx.uid).get();
  const all = snap.docs.map((d: any) => d.data() as InboxItem).sort((a: InboxItem, b: InboxItem) => b.createdAt.localeCompare(a.createdAt));
  return ok({ items: all.slice(0, 30), unread: all.filter((n: InboxItem) => !n.read).length });
}

async function inboxRead(ctx: AuthContext, body: any): Promise<Result> {
  const ids: string[] = Array.isArray(body?.ids) ? body.ids.slice(0, 50).map((x: any) => str(x, 200)) : [];
  const snap = await db().collection(INBOX).where('companyId', '==', ctx.companyId).where('uid', '==', ctx.uid).get();
  const mine = snap.docs.filter((d: any) => !(d.data() as InboxItem).read && (body?.all === true || ids.includes(d.id)));
  await Promise.all(mine.map((d: any) => db().collection(INBOX).doc(d.id).update({ read: true })));
  return ok({ marked: mine.length });
}

export async function routeNotify(r: NotifyRequest): Promise<Result> {
  try {
    const ctx = await requireActiveTenant(r.headers);
    const GET = r.method === 'GET';
    const POST = r.method === 'POST';
    if (r.action === 'attention' && GET) return await attention(ctx);
    if (r.action === 'inbox' && GET) return await inbox(ctx);
    if (r.action === 'inbox-read' && POST) return await inboxRead(ctx, r.body);
    return { status: 404, json: { success: false, error: 'Unknown notification action.' } };
  } catch (err) {
    const known = authErrorResponse(err);
    if (known) return known;
    throw err;
  }
}
