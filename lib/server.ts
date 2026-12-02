import { randomUUID } from 'node:crypto';
import { auth, createClerkClient } from '@clerk/nextjs/server';
import { GridFSBucket, MongoClient, type ClientSession, type Db } from 'mongodb';
import type { AuditEvent, Company, Identity, Person } from './model';
import { invitationMatches } from './identity';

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

export function clerkApi() {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey || !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.APP_URL) {
    throw new HttpError(503, 'Clerk sign-in is not configured.');
  }
  return createClerkClient({ secretKey });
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
export const identityProvider = 'clerk';

async function claimInvitation(db: Db, client: MongoClient, subject: string, clerk: ReturnType<typeof clerkApi>): Promise<Identity | null> {
  const account = await clerk.users.getUser(subject);
  const invitee = account.publicMetadata.dvcUserId;
  if (typeof invitee !== 'string') return null;
  const people = db.collection<Person>('people');
  const identities = db.collection<Identity>('identities');
  const person = await people.findOne({ _id: invitee, active: true, platform: false, invitationPending: true });
  if (!person) return identities.findOne({ provider: identityProvider, subject });
  if (!invitationMatches(person, account)) return null;

  return transaction({ client }, async (session) => {
    const claimed = await people.updateOne({ _id: person._id, active: true, platform: false, invitationPending: true },
      { $set: { invitationPending: false } }, { session });
    if (!claimed.modifiedCount) return identities.findOne({ provider: identityProvider, subject }, { session });
    const identity = { _id: id(), provider: identityProvider, subject, userId: person._id };
    await identities.insertOne(identity, { session });
    return identity;
  });
}

export function requireSameOrigin(request: Request) {
  const appUrl = process.env.APP_URL;
  if (!appUrl) throw new HttpError(503, 'The DVC application URL is not configured.');
  if (request.headers.get('origin') !== new URL(appUrl).origin) throw new HttpError(403, 'Request origin is not allowed.');
}

export interface Context { client: MongoClient; db: Db; person: Person; company: Company | null }

export async function actor(): Promise<Context> {
  const clerk = clerkApi();
  const session = await auth();
  if (!session.userId) throw new HttpError(401, 'Sign in to continue.');
  const subject = session.userId;
  const { client, db } = await database();
  const identity = await db.collection<Identity>('identities').findOne({ provider: identityProvider, subject }) ??
    await claimInvitation(db, client, subject, clerk);
  const person = identity && await db.collection<Person>('people').findOne({ _id: identity.userId, active: true });
  if (!person) throw new HttpError(403, 'This account does not have an active DVC invitation.');
  const company = person.companyId ? await db.collection<Company>('companies').findOne({ _id: person.companyId, active: true }) : null;
  if (!person.platform && !company) throw new HttpError(403, 'Your company workspace is suspended.');
  return { client, db, person, company };
}

export async function transaction<T>(context: Pick<Context, 'client'>, callback: (session: ClientSession) => Promise<T>) {
  return context.client.withSession((session) => session.withTransaction(() => callback(session)));
}

export async function audit(context: Context, action: string, target: string, detail: string, session?: ClientSession, companyId = context.person.companyId) {
  await context.db.collection<AuditEvent>('audit').insertOne({
    _id: id(), companyId, actor: context.person.name, action, target, detail, at: now(),
  }, { session });
}

export async function invitation(person: Pick<Person, '_id' | 'email'>, resend = false) {
  try {
    await clerkApi().invitations.createInvitation({
      emailAddress: person.email,
      redirectUrl: new URL('/accept-invite', process.env.APP_URL).href,
      publicMetadata: { dvcUserId: person._id },
      ignoreExisting: resend,
      expiresInDays: 7,
    });
    return { sent: true };
  } catch (error) {
    const status = (error as { status?: number }).status;
    console.warn('[DVC] Clerk invitation could not be sent', status ?? '');
    return { sent: false };
  }
}

export function apiError(error: unknown) {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  if ((error as { code?: number } | null)?.code === 11000) return Response.json({ error: 'That record already exists.' }, { status: 409 });
  console.error('[DVC]', error instanceof Error ? error.name : 'Unexpected error', (error as { code?: number | string } | null)?.code ?? '');
  return Response.json({ error: 'The request could not be completed. Try again.' }, { status: 500 });
}
