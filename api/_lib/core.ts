/**
 * Small server helpers shared by the API modules: database handle, text cleaning, people lookup, e-mail and the in-app inbox.
 * Every record carries companyId and every lookup here is scoped to one company.
 */
import { adminDb } from './firebaseAdmin.js';
import { dispatchLiveEmail } from './serverEmail.js';
import { istToday } from '../../shared/util.js';

export const db = () => adminDb();
export const nowIso = () => new Date().toISOString();
export const str = (v: unknown, max = 500) => (v === undefined || v === null ? '' : String(v)).trim().slice(0, max);

export interface Person {
  uid: string;
  docId: string;
  name: string;
  email: string;
  empId: string;
  department: string;
  title: string;
  active: boolean;
  createdDate: string;
}

const toPerson = (id: string, x: any): Person => ({
  uid: String(x.authUid || id),
  docId: id,
  name: str(x.name, 120) || str(x.email, 120),
  email: str(x.email, 160).toLowerCase(),
  empId: str(x.empId || x.id, 40),
  department: str(x.departmentName, 80),
  title: str(x.title, 80),
  active: x.active !== false,
  createdDate: str(x.createdAt, 30).slice(0, 10) || istToday(),
});

export async function loadPeople(companyId: string): Promise<Person[]> {
  const snap = await db().collection('employees').where('companyId', '==', companyId).get();
  return snap.docs.map((d: any) => toPerson(d.id, d.data()));
}

export async function personByUid(companyId: string, uid: string): Promise<Person | null> {
  const direct = await db().collection('employees').doc(uid).get();
  let d: any = direct.exists ? direct : null;
  if (!d) {
    const q = await db().collection('employees').where('authUid', '==', uid).where('companyId', '==', companyId).limit(1).get();
    d = q.empty ? null : q.docs[0];
  }
  if (!d) return null;
  const x = d.data() as any;
  if (x.companyId !== companyId) return null;
  return toPerson(d.id, x);
}

export async function companyLabel(companyId: string): Promise<string> {
  const snap = await db().collection('companies').doc(companyId).get();
  return str(snap.data()?.name, 80) || 'Your company';
}

/** Sends one e-mail to each address. A failure is logged and never stops the work that asked for the e-mail. */
export async function notify(companyId: string, to: string[], subject: string, body: string): Promise<void> {
  const list = Array.from(new Set(to.map((x) => x.trim().toLowerCase()).filter((x) => /^\S+@\S+\.\S+$/.test(x))));
  if (list.length === 0) return;
  try {
    const fromName = await companyLabel(companyId);
    await Promise.all(list.map((t) => dispatchLiveEmail({ to: t, recipientName: '', subject, body, fromName }).catch(() => null)));
  } catch (err: any) {
    console.warn('[notify] email failed:', err?.message || err);
  }
}

export interface InboxItem {
  id: string;
  companyId: string;
  uid: string;
  title: string;
  body: string;
  /** Where the screen should take the person. */
  link: string;
  read: boolean;
  createdAt: string;
}

export const INBOX = 'inbox';

/** Puts a message in people's in-app inbox. Pass a key to make a message that must appear only once idempotent. */
export async function inApp(companyId: string, uids: string[], title: string, body: string, link = '', key = ''): Promise<void> {
  const now = nowIso();
  await Promise.all([...new Set(uids.filter(Boolean))].map(async (uid) => {
    const id = key ? `${companyId}__${uid}__${key}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 200) : db().collection(INBOX).doc().id;
    const ref = db().collection(INBOX).doc(id);
    if (key && (await ref.get()).exists) return;
    const doc: InboxItem = { id, companyId, uid, title: title.slice(0, 160), body: body.slice(0, 400), link, read: false, createdAt: now };
    await ref.set(doc);
  }));
}
