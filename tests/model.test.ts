import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audience, can, defaultRoles, incrementVersion, nextStatus, permissions, permissionsFor, seesVersion, withPermissions, type DocumentRecord, type Person, type Role, type RoleDef, type Version } from '../lib/model';
import { chosenPermissions, chosenRoles, missingFrom } from '../lib/roles';
import type { Context } from '../lib/server';
import { wordText } from '../lib/docx';

const person = (role: Role, fields?: Partial<Person>, defs: RoleDef[] = defaultRoles): Person => withPermissions({
  _id: 'author', name: 'Test member', email: 'test@example.test', platform: false, companyId: 'one',
  departmentId: 'operations', roles: [role], active: true, ...fields,
}, defs);
const doc: DocumentRecord = {
  _id: 'doc', companyId: 'one', code: 'POL-001', title: 'Travel policy', category: 'Policy', description: '',
  departmentId: 'operations', ownerId: 'author', acknowledge: true, createdAt: '', publishedId: 'published', latestId: 'draft',
  archived: false, nextRevision: 3,
};
const version = (fields: Partial<Version> = {}): Version => ({
  _id: 'draft', companyId: 'one', documentId: 'doc', status: 'DRAFT', sequence: 2, number: '1.1',
  fileName: 'policy.docx', size: 10, mime: 'application/octet-stream', sha256: '', authorId: 'author',
  createdAt: '', effectiveOn: '', reviewDueOn: '', summary: '', ...fields,
});

test('only the intended company and department can read a published version', () => {
  const published = version({ _id: 'published', status: 'PUBLISHED' });
  assert.equal(seesVersion(person('reader'), doc, published), true);
  assert.equal(seesVersion(person('reader', { departmentId: 'other' }), doc, published), false);
  assert.equal(seesVersion(person('admin', { companyId: 'other' }), doc, published), false);
  assert.equal(seesVersion(person('admin', { platform: true }), doc, published), false);
  assert.equal(seesVersion(person('reader', { active: false }), doc, published), false);
  assert.equal(seesVersion(person('reader'), doc, version()), false);
  assert.equal(audience(person('reader', { departmentId: null }), { ...doc, departmentId: null }), true);
});

test('versions follow the permitted review and publication transitions', () => {
  assert.equal(nextStatus(person('author'), doc, version(), 'submit'), 'IN_REVIEW');
  assert.equal(nextStatus(person('author', { _id: 'other' }), doc, version(), 'submit'), null);
  assert.equal(nextStatus(person('reviewer'), doc, version({ status: 'IN_REVIEW' }), 'approve'), 'APPROVED');
  assert.equal(nextStatus(person('reviewer'), doc, version({ status: 'IN_REVIEW' }), 'revise'), 'REVISION_REQUIRED');
  assert.equal(nextStatus(person('reviewer'), doc, version({ status: 'IN_REVIEW' }), 'reject'), 'REJECTED');
  assert.equal(nextStatus(person('publisher'), doc, version({ status: 'IN_REVIEW' }), 'publish'), null);
  assert.equal(nextStatus(person('publisher'), doc, version({ status: 'APPROVED' }), 'publish'), 'PUBLISHED');
  assert.equal(nextStatus(person('admin'), { ...doc, archived: true }, version({ status: 'APPROVED' }), 'publish'), null);
  assert.equal(can(person('reader'), 'doc.create'), false);
});

test('new documents begin at 1.0 and keep monotonic revision numbering', () => {
  assert.equal(incrementVersion(undefined, 'minor'), '1.0');
  assert.equal(incrementVersion('1.0', 'minor'), '1.1');
  assert.equal(incrementVersion('1.9', 'minor'), '1.10');
  assert.equal(incrementVersion('1.10', 'major'), '2.0');
});

test('invalid DOCX files do not produce comparable text', () => {
  assert.throws(() => wordText(Buffer.from('not a DOCX')), /Invalid Word archive/);
});

test('built-in roles carry the permissions their names promise', () => {
  assert.deepEqual(permissionsFor(['admin']), [...permissions]);
  assert.equal(can(person('author'), 'doc.create'), true);
  assert.equal(can(person('author'), 'doc.review', 'doc.publish'), false);
  assert.equal(can(person('reviewer'), 'doc.review'), true);
  assert.equal(can(person('publisher'), 'compliance.remind'), true);
  assert.equal(can(person('publisher'), 'compliance.signoff'), false);
  assert.equal(can(person('reader'), 'doc.acknowledge'), true);
  assert.equal(can(person('admin', { active: false }), 'doc.create'), false);
  assert.equal(can(person('admin', { platform: true }), 'doc.create'), false);
});

test('custom roles, edited built-in roles and extra permissions all feed into what a person can do', () => {
  const custom: RoleDef = { _id: 'x', companyId: 'one', slug: 'custom-x', name: 'Policy checker', description: '', permissions: ['doc.review', 'audit.view'], system: false };
  const defs = [...defaultRoles, custom];
  assert.deepEqual(permissionsFor(['custom-x', 'reader'], defs), ['doc.acknowledge', 'doc.suggest', 'doc.review', 'audit.view'].sort((a, b) => permissions.indexOf(a as never) - permissions.indexOf(b as never)));
  const editedReader = defs.map((def) => def.slug === 'reader' ? { ...def, permissions: [...def.permissions, 'doc.comment' as const] } : def);
  assert.equal(can(person('reader', {}, editedReader), 'doc.comment'), true);
  assert.equal(can(person('reader', { extraPermissions: ['doc.publish'] }), 'doc.publish'), true);
  assert.equal(can(person('custom-x', {}, defs), 'audit.view'), true);
  assert.equal(permissionsFor(['no-such-role']).length, 0);
});

test('nobody can hand out a permission they do not hold', () => {
  const reviewer = person('reviewer');
  assert.deepEqual(missingFrom(reviewer, ['doc.review', 'doc.publish', 'users.manage']), ['doc.publish', 'users.manage']);
  assert.deepEqual(missingFrom(person('admin'), [...permissions]), []);
  const ctx = (who: Person) => ({ person: who }) as Context;
  assert.throws(() => chosenRoles(ctx(reviewer), defaultRoles, ['publisher']), /do not hold/);
  assert.throws(() => chosenRoles(ctx(reviewer), defaultRoles, ['admin']), /do not hold/);
  assert.deepEqual(chosenRoles(ctx(reviewer), defaultRoles, ['reader', 'reader']), ['reader']);
  assert.deepEqual(chosenRoles(ctx(person('admin')), defaultRoles, ['admin']), ['admin']);
  assert.throws(() => chosenRoles(ctx(person('admin')), defaultRoles, ['nope']), /valid role/);
  assert.throws(() => chosenRoles(ctx(person('admin')), defaultRoles, []), /valid role/);
  assert.throws(() => chosenPermissions(['doc.create', 'root']), /valid permissions/);
});
