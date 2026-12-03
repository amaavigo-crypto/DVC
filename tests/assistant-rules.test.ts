import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkText, findDocument, mayUse, searchPassages, summarizeAcknowledgements, summarizeHealth, TOOLS } from '../lib/assistant-rules';
import { defaultRoles, permissionsFor, type DocumentRecord, type Person, type Version } from '../lib/model';

const person = (id: string, roles: string[], extra: Partial<Person> = {}): Person => ({ _id: id, name: id, email: `${id}@x.com`, platform: false, companyId: 'c', roles, departmentId: null, active: true,
  permissions: permissionsFor(roles, defaultRoles), ...extra });
const doc = (id: string, over: Partial<DocumentRecord> = {}): DocumentRecord => ({ _id: id, companyId: 'c', code: `POL-${id}`, title: `Policy ${id}`, category: 'Policy', description: '', departmentId: null, ownerId: 'o', acknowledge: true, createdAt: '2026-01-01', publishedId: `v${id}`, latestId: `v${id}`, archived: false, nextRevision: 2, ...over });
const version = (id: string, documentId: string, over: Partial<Version> = {}): Version => ({ _id: id, companyId: 'c', documentId, number: '1.0', sequence: 1, status: 'PUBLISHED', fileName: 'a.docx', size: 1, mime: 'x', sha256: 'h', authorId: 'o', createdAt: '2026-11-01T00:00:00Z', effectiveOn: '', reviewDueOn: '', summary: '', ...over });

test('tools are limited by role', () => {
  const reader = person('r', ['reader']);
  const admin = person('a', ['admin']);
  const names = (p: Person) => TOOLS.filter((tool) => mayUse(p, tool)).map((tool) => tool.name);
  assert.ok(names(reader).includes('search_documents') && !names(reader).includes('get_review_queue') && !names(reader).includes('get_audit_events') && !names(reader).includes('propose_send_reminder'));
  assert.equal(names(admin).length, TOOLS.length);
  assert.equal(mayUse(person('p', [], { platform: true }), TOOLS[0]), false);
});

test('document lookup prefers exact code and refuses ambiguous titles', () => {
  const docs = [{ code: 'POL-1', title: 'Leave policy' }, { code: 'POL-2', title: 'Leave encashment' }];
  assert.equal(findDocument(docs, 'pol-1').found?.code, 'POL-1');
  assert.equal(findDocument(docs, 'encashment').found?.code, 'POL-2');
  assert.equal(findDocument(docs, 'leave').found, undefined);
  assert.equal(findDocument(docs, 'leave').matches.length, 2);
});

test('passage search ranks by matching words and ignores filler', () => {
  const rows = [
    { documentId: '1', versionId: 'v1', title: 'Leave policy', code: 'POL-1', version: '2.0', text: 'Employees must give 30 days notice period before resigning. Other text follows here.' },
    { documentId: '2', versionId: 'v2', title: 'Travel policy', code: 'POL-2', version: '1.0', text: 'Flights must be booked in advance. Notice is given to finance.' },
  ];
  const found = searchPassages(rows, 'What is the notice period?');
  assert.equal(found[0].documentId, '1');
  assert.equal(searchPassages(rows, 'the and of').length, 0);
  assert.ok(chunkText('A. '.repeat(500), 100).every((chunk) => chunk.length <= 101));
});

test('health counts overdue, upcoming and stuck reviews', () => {
  const docs = [doc('1'), doc('2'), doc('3', { archived: true })];
  const versions = [version('v1', '1', { reviewDueOn: '2026-11-01' }), version('v2', '2', { reviewDueOn: '2026-12-20' }), version('v3', '3', { reviewDueOn: '2026-01-01' }),
    version('w', '1', { _id: 'w', status: 'IN_REVIEW', sequence: 2, createdAt: '2026-11-20T00:00:00Z' })];
  const health = summarizeHealth(docs, versions, '2026-12-03');
  assert.equal(health.reviewOverdue.count, 1);
  assert.equal(health.reviewOverdue.documents[0].daysOverdue, 32);
  assert.equal(health.reviewDueWithin30Days.count, 1);
  assert.equal(health.stuckInReviewOver7Days.length, 1);
  assert.equal(health.totals.documents, 2);
});

test('acknowledgement counts only people in the audience who can acknowledge', () => {
  const docs = [doc('1', { departmentId: 'd1' }), doc('2', { acknowledge: false })];
  const versions = [version('v1', '1'), version('v2', '2')];
  const people = [person('a', ['reader'], { departmentId: 'd1' }), person('b', ['reader'], { departmentId: 'd1' }), person('c', ['reader'], { departmentId: 'd2' })];
  const [row, ...rest] = summarizeAcknowledgements(docs, versions, people, [{ _id: 'v1:a', companyId: 'c', documentId: '1', versionId: 'v1', userId: 'a', at: 'x' }]);
  assert.equal(rest.length, 0);
  assert.deepEqual([row.required, row.acknowledged, row.outstanding, row.outstandingPeople], [2, 1, 1, ['b']]);
});
