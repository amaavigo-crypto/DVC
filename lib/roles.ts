import type { Db } from 'mongodb';
import { can, defaultRoles, permissions, permissionsFor, type Permission, type Person, type Role, type RoleDef } from './model';
import { HttpError, audit, id, text, transaction, type Context } from './server';

/**
 * This company's roles. The five built-in roles are copied into the company the first time they are needed, so the company
 * can edit them (except Company Admin) next to the roles it creates.
 */
export async function roleDefsFor(db: Db, companyId: string | null): Promise<RoleDef[]> {
  if (!companyId) return defaultRoles;
  const roles = db.collection<RoleDef>('roles');
  let found = await roles.find({ companyId }).toArray();
  const missing = defaultRoles.filter((def) => !found.some((role) => role.slug === def.slug));
  if (missing.length) {
    await Promise.all(missing.map((def) => roles.updateOne({ _id: `${companyId}:${def.slug}` },
      { $setOnInsert: { ...def, _id: `${companyId}:${def.slug}`, companyId } }, { upsert: true })));
    found = await roles.find({ companyId }).toArray();
  }
  const order = (role: RoleDef) => { const index = defaultRoles.findIndex((def) => def.slug === role.slug); return index < 0 ? 99 : index; };
  return found.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

function manageRoles(ctx: Context) {
  if (!ctx.company || !can(ctx.person, 'roles.manage')) throw new HttpError(403, 'You cannot manage roles.');
  return ctx.company._id;
}

/** Nobody can hand out a permission they do not hold themselves. */
export function missingFrom(holder: Person, wanted: readonly Permission[]) {
  return wanted.filter((permission) => !holder.permissions?.includes(permission));
}

export function chosenPermissions(value: unknown): Permission[] {
  if (!Array.isArray(value) || !value.every((item) => (permissions as readonly string[]).includes(item))) throw new HttpError(400, 'Choose valid permissions.');
  return permissions.filter((permission) => value.includes(permission));
}

/** Checks that every slug is a real role of this company and that the actor may assign all of them. */
export function chosenRoles(ctx: Context, defs: readonly RoleDef[], value: unknown): Role[] {
  if (!Array.isArray(value) || !value.length || !value.every((item) => typeof item === 'string' && defs.some((def) => def.slug === item))) {
    throw new HttpError(400, 'Choose at least one valid role.');
  }
  const slugs = [...new Set<Role>(value)];
  if (missingFrom(ctx.person, permissionsFor(slugs, defs)).length) throw new HttpError(403, 'You cannot assign a role with permissions you do not hold yourself.');
  return slugs;
}

export async function saveRole(ctx: Context, data: Record<string, unknown>) {
  const companyId = manageRoles(ctx);
  const name = text(data.name, 60, 'Role name');
  const description = text(data.description, 200, 'Description', false);
  const granted = chosenPermissions(data.permissions);
  if (!granted.length) throw new HttpError(400, 'Choose at least one permission.');
  if (missingFrom(ctx.person, granted).length) throw new HttpError(403, 'You cannot grant permissions you do not hold yourself.');
  const roles = ctx.db.collection<RoleDef>('roles');
  const roleId = text(data.roleId, 100, 'Role', false);
  await transaction(ctx, async (session) => {
    const taken = (await roleDefsFor(ctx.db, companyId)).find((def) => def.name.toLowerCase() === name.toLowerCase() && def._id !== roleId);
    if (taken) throw new HttpError(409, 'A role with that name already exists.');
    if (roleId) {
      const current = await roles.findOne({ _id: roleId, companyId }, { session });
      if (!current) throw new HttpError(404, 'Role not found.');
      if (current.isAdmin) throw new HttpError(400, 'Company Admin always has every permission and cannot be edited.');
      // Someone who cannot hold every permission a role carries may not edit it either.
      if (missingFrom(ctx.person, current.permissions).length) throw new HttpError(403, 'You cannot edit a role with permissions you do not hold yourself.');
      await roles.updateOne({ _id: roleId, companyId }, { $set: { name, description, permissions: granted } }, { session });
      await audit(ctx, 'ROLE_UPDATED', name, granted.join(', '), session);
    } else {
      const role: RoleDef = { _id: id(), companyId, slug: '', name, description, permissions: granted, system: false };
      role.slug = `custom-${role._id}`;
      await roles.insertOne(role, { session });
      await audit(ctx, 'ROLE_CREATED', name, granted.join(', '), session);
    }
  });
}

export async function deleteRole(ctx: Context, data: Record<string, unknown>) {
  const companyId = manageRoles(ctx);
  const roleId = text(data.roleId, 100, 'Role');
  await transaction(ctx, async (session) => {
    const role = await ctx.db.collection<RoleDef>('roles').findOne({ _id: roleId, companyId }, { session });
    if (!role) throw new HttpError(404, 'Role not found.');
    if (role.system) throw new HttpError(400, 'Built-in roles cannot be deleted.');
    if (await ctx.db.collection<Person>('people').findOne({ companyId, roles: role.slug }, { session })) {
      throw new HttpError(409, 'People still have this role. Change their roles first.');
    }
    await ctx.db.collection<RoleDef>('roles').deleteOne({ _id: roleId, companyId }, { session });
    await audit(ctx, 'ROLE_DELETED', role.name, '', session);
  });
}

/** Gives one person permissions on top of their roles (or takes them away again). */
export async function savePersonPermissions(ctx: Context, data: Record<string, unknown>) {
  const companyId = manageRoles(ctx);
  const userId = text(data.userId, 100, 'User');
  const extra = chosenPermissions(data.permissions ?? []);
  if (userId === ctx.person._id) throw new HttpError(400, 'Ask another administrator to change your permissions.');
  const defs = await roleDefsFor(ctx.db, companyId);
  await transaction(ctx, async (session) => {
    const people = ctx.db.collection<Person>('people');
    const target = await people.findOne({ _id: userId, companyId, platform: false }, { session });
    if (!target) throw new HttpError(404, 'User not found.');
    if (missingFrom(ctx.person, extra).length || missingFrom(ctx.person, permissionsFor(target.roles, defs, target.extraPermissions)).length) {
      throw new HttpError(403, 'You cannot change permissions you do not hold yourself.');
    }
    await people.updateOne({ _id: userId, companyId }, { $set: { extraPermissions: extra } }, { session });
    await audit(ctx, 'USER_PERMISSIONS_UPDATED', target.email, extra.join(', ') || 'none', session);
  });
}
