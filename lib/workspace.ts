import { randomUUID } from 'node:crypto';
import { can, defaultRoles, seesVersion, withPermissions, type Acknowledgement, type AuditEvent, type Comment, type Company, type Department, type DocumentRecord, type Identity, type Permission, type Person, type Role, type RoleDef, type Suggestion, type Version, type WorkspaceData } from './model';
import { nextEmployeeCode, planImport, wouldCycle } from './admin-rules';
import { chosenRoles, missingFrom, roleDefsFor } from './roles';
import { HttpError, audit, createFirebaseUser, firebaseAdmin, id, identityProvider, invitation, now, text, transaction, type Context } from './server';

export function tenant(ctx: Context) {
  if (!ctx.company || ctx.person.platform) throw new HttpError(403, 'This action requires a company workspace.');
  return ctx.company._id;
}
function allowed(ctx: Context, permission: Permission, message: string) {
  const companyId = tenant(ctx);
  if (!can(ctx.person, permission)) throw new HttpError(403, message);
  return companyId;
}
const manageUsers = (ctx: Context) => allowed(ctx, 'users.manage', 'You cannot manage users.');
function platform(ctx: Context) {
  if (!ctx.person.platform) throw new HttpError(403, 'Platform administrators only.');
}

export async function workspace(ctx: Context): Promise<WorkspaceData> {
  const { db, person } = ctx;
  const base = { person, documents: [], versions: [], people: [], roleDefs: defaultRoles, departments: [], acknowledgements: [], audit: [], suggestions: [], comments: [] };
  if (person.platform) return { ...base, companies: await db.collection<Company>('companies').find().sort({ createdAt: -1 }).toArray() };

  const companyId = tenant(ctx);
  const fullDirectory = can(person, 'users.manage', 'doc.create', 'doc.review', 'doc.publish');
  const roleDefs = await roleDefsFor(db, companyId);
  const [docs, versions, people, departments, acknowledgements, history, suggestions, comments] = await Promise.all([
    db.collection<DocumentRecord>('documents').find({ companyId }).sort({ title: 1 }).toArray(),
    db.collection<Version>('versions').find({ companyId }).project<Version>({ fileReference: 0, stampedReference: 0, editorHtml: 0 }).sort({ sequence: -1 }).toArray(),
    fullDirectory ? db.collection<Person>('people').find({ companyId }).sort({ name: 1 }).toArray() : Promise.resolve([person]),
    db.collection<Department>('departments').find({ companyId }).sort({ name: 1 }).toArray(),
    db.collection<Acknowledgement>('acknowledgements').find(fullDirectory ? { companyId } : { companyId, userId: person._id }).toArray(),
    can(person, 'audit.view') ? db.collection<AuditEvent>('audit').find({ companyId }).sort({ at: -1 }).limit(200).toArray() : Promise.resolve([]),
    db.collection<Suggestion>('suggestions').find(can(person, 'suggestion.review') ? { companyId } : { companyId, authorId: person._id }).sort({ at: -1 }).toArray(),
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
    ...base, company: ctx.company!, documents: docs.filter((doc) => visibleDocs.has(doc._id)), versions: visible, people: people.map((member) => withPermissions(member, roleDefs)), roleDefs, departments,
    acknowledgements: acknowledgements.filter((ack) => visibleIds.has(ack.versionId)), audit: history, suggestions,
    comments: comments.filter((item) => visibleIds.has(item.versionId)),
  };
}

function emailOf(value: unknown) {
  const email = text(value, 254, 'Email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  return email;
}

async function provision(ctx: Context, name: string, email: string, company: Company, personRoles: Role[], departmentId: string | null, createCompany: boolean, extra: Pick<Person, 'employeeCode' | 'reportsTo'> = {}) {
  if (await ctx.db.collection<Person>('people').findOne({ email })) throw new HttpError(409, 'That email already has a DVC account.');
  const user = await createFirebaseUser(email, name);
  const person: Person = { _id: id(), name, email, companyId: company._id, roles: personRoles, departmentId, active: true, platform: false, ...extra };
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
  const companyId = manageUsers(ctx);
  const fields = await personFields(ctx, companyId, data);
  return provision(ctx, text(data.name, 120, 'Name'), emailOf(data.email), ctx.company!, chosenRoles(ctx, await roleDefsFor(ctx.db, companyId), data.roles),
    await validDepartment(ctx, companyId, data.departmentId), false, fields);
}

/** Validates the employee code and manager. A blank code on a new person gets the next free one. */
async function personFields(ctx: Context, companyId: string, data: Record<string, unknown>, existingId?: string) {
  const members = await ctx.db.collection<Person>('people').find({ companyId, platform: false }).toArray();
  let employeeCode = text(data.employeeCode, 20, 'Employee code', false);
  if (employeeCode && !/^[A-Za-z0-9._-]+$/.test(employeeCode)) throw new HttpError(400, 'Employee code may only use letters, numbers, dot, dash and underscore.');
  if (employeeCode && members.some((member) => member._id !== existingId && member.employeeCode?.toLowerCase() === employeeCode.toLowerCase())) throw new HttpError(409, 'That employee code is already used.');
  if (!employeeCode && !existingId) employeeCode = nextEmployeeCode(ctx.company!.name, members.map((member) => member.employeeCode));
  const managerId = text(data.reportsTo, 100, 'Manager', false) || null;
  if (managerId) {
    if (!members.some((member) => member._id === managerId && member.active)) throw new HttpError(400, 'Choose an active person in your company as manager.');
    if (existingId && wouldCycle(members, existingId, managerId)) throw new HttpError(400, 'That would make two people report to each other.');
  }
  return { employeeCode: employeeCode || undefined, reportsTo: managerId };
}

export async function resendInvite(ctx: Context, data: Record<string, unknown>) {
  const companyId = manageUsers(ctx);
  const person = await ctx.db.collection<Person>('people').findOne({ _id: text(data.userId, 100, 'User'), companyId, active: true });
  if (!person || person.platform) throw new HttpError(404, 'Active company user not found.');
  return invitation(person.email, ctx.company!.name);
}

export async function changePerson(ctx: Context, data: Record<string, unknown>) {
  const companyId = manageUsers(ctx);
  const userId = text(data.userId, 100, 'User');
  if (userId === ctx.person._id) throw new HttpError(400, 'Ask another company administrator to change your access.');
  const defs = await roleDefsFor(ctx.db, companyId);
  const selected = chosenRoles(ctx, defs, data.roles);
  const departmentId = await validDepartment(ctx, companyId, data.departmentId);
  if (typeof data.active !== 'boolean') throw new HttpError(400, 'Choose an access status.');
  const fields = await personFields(ctx, companyId, data, userId);
  const name = text(data.name, 120, 'Name', false);
  await transaction(ctx, async (session) => {
    // Serialize changes to administrators in this company, including two admins trying to disable each other.
    await ctx.db.collection<Company>('companies').updateOne({ _id: companyId }, { $inc: { accessRevision: 1 } }, { session });
    const people = ctx.db.collection<Person>('people');
    const self = await people.findOne({ _id: ctx.person._id, companyId, active: true }, { session });
    if (!self || !can(withPermissions(self, defs), 'users.manage')) throw new HttpError(403, 'Your access has changed.');
    const target = await people.findOne({ _id: userId, companyId, platform: false }, { session });
    if (target && missingFrom(ctx.person, withPermissions(target, defs).permissions ?? []).length) {
      throw new HttpError(403, 'You cannot change a person who holds permissions you do not hold yourself.');
    }
    const result = await people.updateOne({ _id: userId, companyId, platform: false },
      { $set: { roles: selected, departmentId, active: data.active as boolean, reportsTo: fields.reportsTo, ...(name ? { name } : {}), ...(fields.employeeCode ? { employeeCode: fields.employeeCode } : {}) } }, { session });
    if (!result.matchedCount) throw new HttpError(404, 'User not found.');
    await audit(ctx, 'USER_ACCESS_UPDATED', userId, selected.join(', '), session);
  });
}

export async function addDepartment(ctx: Context, data: Record<string, unknown>) {
  const companyId = allowed(ctx, 'departments.manage', 'You cannot manage departments.');
  const name = text(data.name, 100, 'Department name');
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Department>('departments').insertOne({ _id: id(), companyId, name }, { session });
    await audit(ctx, 'DEPARTMENT_CREATED', name, '', session);
  });
}


export async function renameDepartment(ctx: Context, data: Record<string, unknown>) {
  const companyId = allowed(ctx, 'departments.manage', 'You cannot manage departments.');
  const departmentId = text(data.departmentId, 100, 'Department');
  const name = text(data.name, 100, 'Department name');
  const all = await ctx.db.collection<Department>('departments').find({ companyId }).toArray();
  if (all.some((item) => item._id !== departmentId && item.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, 'A department with that name already exists.');
  await transaction(ctx, async (session) => {
    const result = await ctx.db.collection<Department>('departments').updateOne({ _id: departmentId, companyId }, { $set: { name } }, { session });
    if (!result.matchedCount) throw new HttpError(404, 'Department not found.');
    await audit(ctx, 'DEPARTMENT_RENAMED', name, '', session);
  });
}

/** A department that people, documents or shared Library folders still point at cannot be deleted. */
export async function deleteDepartment(ctx: Context, data: Record<string, unknown>) {
  const companyId = allowed(ctx, 'departments.manage', 'You cannot manage departments.');
  const departmentId = text(data.departmentId, 100, 'Department');
  const department = await ctx.db.collection<Department>('departments').findOne({ _id: departmentId, companyId });
  if (!department) throw new HttpError(404, 'Department not found.');
  const [people, documents, folders] = await Promise.all([
    ctx.db.collection('people').countDocuments({ companyId, departmentId }),
    ctx.db.collection('documents').countDocuments({ companyId, departmentId }),
    ctx.db.collection('libraryEntries').countDocuments({ companyId, departmentId }),
  ]);
  if (people || documents || folders) {
    throw new HttpError(409, `${department.name} is still used by ${[people && `${people} ${people === 1 ? 'person' : 'people'}`, documents && `${documents} document${documents === 1 ? '' : 's'}`, folders && `${folders} shared folder${folders === 1 ? '' : 's'}`].filter(Boolean).join(', ')}. Move them first.`);
  }
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Department>('departments').deleteOne({ _id: departmentId, companyId }, { session });
    await audit(ctx, 'DEPARTMENT_DELETED', department.name, '', session);
  });
}

export async function saveCompanyProfile(ctx: Context, data: Record<string, unknown>) {
  const companyId = allowed(ctx, 'users.manage', 'You cannot change company details.');
  const name = text(data.name, 120, 'Company name');
  const email = text(data.email, 254, 'Contact email', false);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid contact email.');
  const website = text(data.website, 200, 'Website', false);
  if (website && !/^https?:\/\/\S+$/i.test(website)) throw new HttpError(400, 'Website must start with http:// or https://.');
  const profile = { legalName: text(data.legalName, 160, 'Legal name', false), address: text(data.address, 300, 'Address', false), city: text(data.city, 100, 'City', false),
    country: text(data.country, 100, 'Country', false), phone: text(data.phone, 40, 'Phone', false), email, website };
  await transaction(ctx, async (session) => {
    await ctx.db.collection<Company>('companies').updateOne({ _id: companyId }, { $set: { name, profile } }, { session });
    await audit(ctx, 'COMPANY_DETAILS_UPDATED', name, '', session);
  });
}

/** Creates everyone in a CSV file. All rows are checked first; if any row is wrong nothing is created. */
export async function importPeople(ctx: Context, data: Record<string, unknown>) {
  const companyId = manageUsers(ctx);
  const csv = typeof data.csv === 'string' ? data.csv : '';
  if (!csv.trim() || csv.length > 60_000) throw new HttpError(400, 'Choose a CSV file (up to about 60 KB).');
  const [defs, departments, members] = await Promise.all([roleDefsFor(ctx.db, companyId), ctx.db.collection<Department>('departments').find({ companyId }).toArray(),
    ctx.db.collection<Person>('people').find({}).project<Pick<Person, 'email' | 'employeeCode' | 'companyId'>>({ email: 1, employeeCode: 1, companyId: 1 }).toArray()]);
  const plan = planImport(csv, { departments, roles: defs, defaultRole: 'reader', existingEmails: new Set(members.map((member) => member.email)),
    existingCodes: new Set(members.filter((member) => member.companyId === companyId && member.employeeCode).map((member) => member.employeeCode!.toLowerCase())) });
  if (plan.errors.length) return { created: 0, errors: plan.errors, failed: [], links: [] };
  const codes = members.filter((member) => member.companyId === companyId).map((member) => member.employeeCode);
  const failed: { email: string; message: string }[] = [];
  const links: { email: string; link: string }[] = [];
  let created = 0;
  for (const row of plan.rows) {
    try {
      const code = row.employeeCode || nextEmployeeCode(ctx.company!.name, codes);
      codes.push(code);
      const roles = chosenRoles(ctx, defs, row.roles);
      const result = await provision(ctx, row.name, row.email, ctx.company!, roles, row.departmentId, false, { employeeCode: code, reportsTo: null });
      if (!result.sent && 'link' in result && result.link) links.push({ email: row.email, link: result.link });
      created++;
    } catch (error) { failed.push({ email: row.email, message: error instanceof Error ? error.message : 'Could not create this person.' }); }
  }
  return { created, errors: [], failed, links };
}
