import { randomUUID } from 'node:crypto';
import { has, roles, seesVersion, type Acknowledgement, type AuditEvent, type Comment, type Company, type Department, type DocumentRecord, type Identity, type Person, type Role, type Suggestion, type Version, type WorkspaceData } from './model';
import { HttpError, audit, createFirebaseUser, firebaseAdmin, id, identityProvider, invitation, now, text, transaction, type Context } from './server';

export function tenant(ctx: Context) {
  if (!ctx.company || ctx.person.platform) throw new HttpError(403, 'This action requires a company workspace.');
  return ctx.company._id;
}
function admin(ctx: Context) {
  const companyId = tenant(ctx);
  if (!has(ctx.person, 'admin')) throw new HttpError(403, 'Company administrators only.');
  return companyId;
}
function platform(ctx: Context) {
  if (!ctx.person.platform) throw new HttpError(403, 'Platform administrators only.');
}
function inputRoles(value: unknown) {
  if (!Array.isArray(value) || !value.length || !value.every((item) => roles.includes(item))) throw new HttpError(400, 'Choose at least one valid role.');
  return [...new Set<Role>(value)];
}

export async function workspace(ctx: Context): Promise<WorkspaceData> {
  const { db, person } = ctx;
  const base = { person, documents: [], versions: [], people: [], departments: [], acknowledgements: [], audit: [], suggestions: [], comments: [] };
  if (person.platform) return { ...base, companies: await db.collection<Company>('companies').find().sort({ createdAt: -1 }).toArray() };

  const companyId = tenant(ctx);
  const fullDirectory = has(person, 'admin', 'author', 'reviewer', 'publisher');
  const [docs, versions, people, departments, acknowledgements, history, suggestions, comments] = await Promise.all([
    db.collection<DocumentRecord>('documents').find({ companyId }).sort({ title: 1 }).toArray(),
    db.collection<Version>('versions').find({ companyId }).project<Version>({ fileReference: 0, stampedReference: 0 }).sort({ sequence: -1 }).toArray(),
    fullDirectory ? db.collection<Person>('people').find({ companyId }).sort({ name: 1 }).toArray() : Promise.resolve([person]),
    db.collection<Department>('departments').find({ companyId }).sort({ name: 1 }).toArray(),
    db.collection<Acknowledgement>('acknowledgements').find(fullDirectory ? { companyId } : { companyId, userId: person._id }).toArray(),
    has(person, 'admin') ? db.collection<AuditEvent>('audit').find({ companyId }).sort({ at: -1 }).limit(200).toArray() : Promise.resolve([]),
    db.collection<Suggestion>('suggestions').find(has(person, 'reviewer', 'publisher') ? { companyId } : { companyId, authorId: person._id }).sort({ at: -1 }).toArray(),
    db.collection<Comment>('comments').find({ companyId }).sort({ at: 1 }).toArray(),
  ]);
  const documentsById = new Map(docs.map((doc) => [doc._id, doc]));
  const visible = versions.filter((version) => {
    const doc = documentsById.get(version.documentId);
    return doc && seesVersion(person, doc, version);
  });
  const visibleIds = new Set(visible.map((version) => version._id));
  const visibleDocs = new Set(visible.map((version) => version.documentId));
  return {
    ...base, company: ctx.company!, documents: docs.filter((doc) => visibleDocs.has(doc._id)), versions: visible, people, departments,
    acknowledgements: acknowledgements.filter((ack) => visibleIds.has(ack.versionId)), audit: history, suggestions,
    comments: comments.filter((item) => visibleIds.has(item.versionId)),
  };
}

function emailOf(value: unknown) {
  const email = text(value, 254, 'Email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  return email;
}

async function provision(ctx: Context, name: string, email: string, company: Company, personRoles: Role[], departmentId: string | null, createCompany: boolean) {
  if (await ctx.db.collection<Person>('people').findOne({ email })) throw new HttpError(409, 'That email already has a DVC account.');
  const user = await createFirebaseUser(email, name);
  const person: Person = { _id: id(), name, email, companyId: company._id, roles: personRoles, departmentId, active: true, platform: false };
  try {
    await transaction(ctx, async (session) => {
      if (createCompany) await ctx.db.collection<Company>('companies').insertOne(company, { session });
      await ctx.db.collection<Person>('people').insertOne(person, { session });
      await ctx.db.collection<Identity>('identities').insertOne({ _id: id(), provider: identityProvider(), subject: user.uid, userId: person._id }, { session });
      await audit(ctx, createCompany ? 'CLIENT_CREATED' : 'USER_INVITED', createCompany ? company.name : email, name, session, company._id);
    });
  } catch (error) {
    // If MongoDB cannot confirm the commit outcome, leave the identity intact until the record can be checked.
    const confirmed = await ctx.db.collection<Person>('people').findOne({ _id: person._id }).catch(() => undefined);
    if (confirmed === null) await firebaseAdmin().deleteUser(user.uid).catch(() => console.error('[DVC] Firebase cleanup failed for', user.uid));
    if (!confirmed) throw error;
  }
  return invitation(email, company.name);
}

export async function newCompany(ctx: Context, data: Record<string, unknown>) {
  platform(ctx);
  const company: Company = { _id: randomUUID(), name: text(data.name, 120, 'Company name'), active: true, createdAt: now() };
  const received = await provision(ctx, text(data.adminName, 120, 'Administrator name'), emailOf(data.email), company, ['admin'], null, true);
  return { companyId: company._id, ...received };
}

export async function setCompany(ctx: Context, data: Record<string, unknown>) {
  platform(ctx);
  const companyId = text(data.companyId, 100, 'Company');
  if (typeof data.active !== 'boolean') throw new HttpError(400, 'Choose an access status.');
  await transaction(ctx, async (session) => {
    const result = await ctx.db.collection<Company>('companies').updateOne({ _id: companyId }, { $set: { active: data.active as boolean } }, { session });
    if (!result.matchedCount) throw new HttpError(404, 'Company not found.');
    await audit(ctx, data.active ? 'CLIENT_REACTIVATED' : 'CLIENT_SUSPENDED', companyId, '', session, companyId);
  });
}

async function validDepartment(ctx: Context, companyId: string, value: unknown) {
  if (!value) return null;
  const dep = text(value, 100, 'Department');
  if (!await ctx.db.collection<Department>('departments').findOne({ _id: dep, companyId })) throw new HttpError(400, 'Choose a department in your company.');
  return dep;
}

export async function invitePerson(ctx: Context, data: Record<string, unknown>) {
  const companyId = admin(ctx);
  return provision(ctx, text(data.name, 120, 'Name'), emailOf(data.email), ctx.company!, inputRoles(data.roles),
    await validDepartment(ctx, companyId, data.departmentId), false);
}

export async function resendInvite(ctx: Context, data: Record<string, unknown>) {
  const companyId = admin(ctx);
  const person = await ctx.db.collection<Person>('people').findOne({ _id: text(data.userId, 100, 'User'), companyId, active: true });
  if (!person || person.platform) throw new HttpError(404, 'Active company user not found.');
  return invitation(person.email, ctx.company!.name);
}

export async function changePerson(ctx: Context, data: Record<string, unknown>) {
  const companyId = admin(ctx);
  const userId = text(data.userId, 100, 'User');
  if (userId === ctx.person._id) throw new HttpError(400, 'Ask another company administrator to change your access.');
  const selected = inputRoles(data.roles);
  const departmentId = await validDepartment(ctx, companyId, data.departmentId);
  if (typeof data.active !== 'boolean') throw new HttpError(400, 'Choose an access status.');
  await transaction(ctx, async (session) => {
    // Serialize changes to administrators in this company, including two admins trying to disable each other.
    await ctx.db.collection<Company>('companies').updateOne({ _id: companyId }, { $inc: { accessRevision: 1 } }, { session });
    const people = ctx.db.collection<Person>('people');
    if (!await people.findOne({ _id: ctx.person._id, companyId, active: true, roles: 'admin' }, { session })) throw new HttpError(403, 'Your administrator access has changed.');
    const result = await people.updateOne({ _id: userId, companyId, platform: false },
      { $set: { roles: selected, departmentId, active: data.active as boolean } }, { session });
    if (!result.matchedCount) throw new HttpError(404, 'User not found.');
    await audit(ctx, 'USER_ACCESS_UPDATED', userId, selected.join(', '), session);
  });
}

export async function addDepartment(ctx: Context, data: Record<string, unknown>) {
  const companyId = admin(ctx);
  const name = text(data.name, 100, 'Department name');
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Department>('departments').insertOne({ _id: id(), companyId, name }, { session });
    await audit(ctx, 'DEPARTMENT_CREATED', name, '', session);
  });
}
