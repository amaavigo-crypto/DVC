import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audience, has, incrementVersion, nextStatus, seesVersion, type DocumentRecord, type Person, type Role, type Version } from '../lib/model';
import { wordText } from '../lib/docx';

const person = (role: Role, fields?: Partial<Person>): Person => ({
  _id: 'author', name: 'Test member', email: 'test@example.test', platform: false, companyId: 'one',
  departmentId: 'operations', roles: [role], active: true, ...fields,
});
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
  assert.equal(has(person('reader'), 'author'), false);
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
