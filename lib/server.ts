import { randomBytes, randomUUID } from 'node:crypto';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GridFSBucket, MongoClient, type ClientSession, type Db } from 'mongodb';
import nodemailer from 'nodemailer';
import { roleDefsFor } from './roles';
import { defaultRoles, withPermissions, type AuditEvent, type Company, type Identity, type Person } from './model';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const now = () => new Date().toISOString();
export const id = () => randomUUID();

export function text(value: unknown, maximum: number, label: string, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if ((required && !result) || result.length > maximum) throw new HttpError(400, `${label} must be ${required ? 'between 1 and ' : 'at most '}${maximum} characters.`);
  return result;
}

export function firebaseAdmin() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new HttpError(503, 'Firebase Auth is not configured.');
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const existing = getApps().find((app) => app.name === 'dvc');
  const credential = serviceAccount ? cert(JSON.parse(serviceAccount)) : applicationDefault();
  return getAuth(existing ?? initializeApp({ projectId, credential }, 'dvc'));
}

const globals = globalThis as typeof globalThis & { dvcMongo?: Promise<MongoClient> };
export async function database() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new HttpError(503, 'MongoDB is not configured.');
  globals.dvcMongo ??= new MongoClient(uri, { serverSelectionTimeoutMS: 7000 }).connect().catch((error) => {
    delete globals.dvcMongo;
    throw error;
  });
  const client = await globals.dvcMongo;
  return { client, db: client.db(process.env.MONGODB_DB || 'dvc') };
}

export const bucket = (db: Db) => new GridFSBucket(db, { bucketName: 'documentFiles' });
export const identityProvider = () => `firebase:${process.env.FIREBASE_PROJECT_ID}`;

export async function actor(req: Request) {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new HttpError(401, 'Sign in to continue.');
  const auth = firebaseAdmin();
  let subject: string;
  try { subject = (await auth.verifyIdToken(token, true)).uid; }
  catch { throw new HttpError(401, 'Your session has expired. Sign in again.'); }

  const { client, db } = await database();
  const identity = await db.collection<Identity>('identities').findOne({ provider: identityProvider(), subject });
  const stored = identity && await db.collection<Person>('people').findOne({ _id: identity.userId, active: true });
  if (!stored) throw new HttpError(403, 'This account does not have an active DVC invitation.');
  const company = stored.companyId ? await db.collection<Company>('companies').findOne({ _id: stored.companyId, active: true }) : null;
  if (!stored.platform && !company) throw new HttpError(403, 'Your company workspace is suspended.');
  const person = withPermissions(stored, stored.companyId ? await roleDefsFor(db, stored.companyId) : defaultRoles);
  return { client, db, person, company };
}
export type Context = Awaited<ReturnType<typeof actor>>;

export async function transaction<T>(context: Pick<Context, 'client'>, callback: (session: ClientSession) => Promise<T>) {
  return context.client.withSession((session) => session.withTransaction(() => callback(session)));
}

export async function audit(context: Context, action: string, target: string, detail: string, session?: ClientSession, companyId = context.person.companyId) {
  await context.db.collection<AuditEvent>('audit').insertOne({
    _id: id(), companyId, actor: context.person.name, action, target, detail, at: now(),
  }, { session });
}

export async function invitation(email: string, companyName: string) {
  const appUrl = process.env.APP_URL;
  let link: string;
  try {
    link = await firebaseAdmin().generatePasswordResetLink(email, appUrl ? { url: new URL('/login', appUrl).href } : undefined);
  } catch { return { sent: false, unavailable: true }; }
  if (!process.env.SMTP_URL) return { sent: false, link };
  try {
    const mail = nodemailer.createTransport(process.env.SMTP_URL, { connectionTimeout: 8000 });
    await mail.sendMail({ from: process.env.MAIL_FROM || 'DVC <documents@example.com>', to: email,
      subject: 'Your DVC workspace invitation',
      text: `You have been invited to the ${companyName} DVC workspace. Set your password using this link:\n${link}` });
    return { sent: true };
  } catch { return { sent: false, link }; }
}

export async function createFirebaseUser(email: string, name: string) {
  try {
    return await firebaseAdmin().createUser({ email, displayName: name, password: randomBytes(32).toString('base64url') });
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/email-already-exists') throw new HttpError(409, 'That email already has a DVC account.');
    throw error;
  }
}

export function apiError(error: unknown) {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  if ((error as { code?: number } | null)?.code === 11000) return Response.json({ error: 'That record already exists.' }, { status: 409 });
  console.error('[DVC]', error instanceof Error ? error.name : 'Unexpected error', (error as { code?: number | string } | null)?.code ?? '');
  return Response.json({ error: 'The request could not be completed. Try again.' }, { status: 500 });
}
