import assert from 'node:assert/strict';
import test from 'node:test';
import { nextEmployeeCode, orgTree, parseCsv, planImport, wouldCycle } from '../lib/admin-rules';

const lookups = {
  departments: [{ _id: 'd1', name: 'HR' }, { _id: 'd2', name: 'Sales' }], roles: [{ slug: 'reader', name: 'Reader' }, { slug: 'author', name: 'Author' }],
  existingEmails: new Set(['old@x.com']), existingCodes: new Set(['amaa001']), defaultRole: 'reader',
};

test('employee codes continue the highest number for the company prefix', () => {
  assert.equal(nextEmployeeCode('Amaavigo Ltd', ['AMAA001', 'AMAA007', 'X1', undefined]), 'AMAA008');
  assert.equal(nextEmployeeCode('123', []), 'EMP001');
});

test('reporting lines cannot loop', () => {
  const people = [{ _id: 'a', reportsTo: null }, { _id: 'b', reportsTo: 'a' }, { _id: 'c', reportsTo: 'b' }];
  assert.equal(wouldCycle(people, 'a', 'c'), true);
  assert.equal(wouldCycle(people, 'a', 'a'), true);
  assert.equal(wouldCycle(people, 'c', 'a'), false);
});

test('org tree nests reports and treats missing or inactive managers as roots', () => {
  const people = [
    { _id: 'a', name: 'Asha', active: true, reportsTo: null }, { _id: 'b', name: 'Bo', active: true, reportsTo: 'a' },
    { _id: 'c', name: 'Cy', active: true, reportsTo: 'gone' }, { _id: 'd', name: 'Di', active: false, reportsTo: 'a' },
  ];
  const roots = orgTree(people);
  assert.deepEqual(roots.map((node) => node.person.name), ['Asha', 'Cy']);
  assert.deepEqual(roots[0].reports.map((node) => node.person.name), ['Bo']);
});

test('csv parser handles quotes, commas, CRLF and blank lines', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\nlast,'), [['a', 'b'], ['x, y', 'say "hi"'], ['last', '']]);
});

test('import accepts a clean file and maps departments and roles by name', () => {
  const plan = planImport('Name,Email,Department,Roles,Employee code\nAda,ADA@x.com,hr,Author;Reader,E1\nBen,ben@x.com,,,', lookups);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.rows.map((row) => [row.email, row.departmentId, row.roles, row.employeeCode]), [['ada@x.com', 'd1', ['author', 'reader'], 'E1'], ['ben@x.com', null, ['reader'], '']]);
});

test('import reports every problem and creates nothing when any row is bad', () => {
  const plan = planImport('name,email,department,roles\nA,old@x.com,,\nB,bad,,\nC,c@x.com,Legal,\nD,d@x.com,,Boss\nE,c@x.com,,', lookups);
  assert.equal(plan.rows.length, 0);
  assert.deepEqual(plan.errors.map((error) => error.line), [2, 3, 4, 5]);
  assert.equal(planImport('foo\nbar', lookups).errors[0].line, 1);
});
