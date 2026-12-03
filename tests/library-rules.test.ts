import assert from 'node:assert/strict';
import test from 'node:test';
import { descendants, expiredTrash, filtersActive, folderTree, kindOf, matchesFilters, noFilters, planDelete, planMove, planPurge, planRestore, sortEntries, visibleIds, daysLeft, type RuleEntry, type RulePerson } from '../lib/library-rules';

const me: RulePerson = { _id: 'me', departmentId: 'hr', admin: false };
const admin: RulePerson = { _id: 'boss', departmentId: null, admin: true };
const folder = (_id: string, ownerId: string, parentId: string | null, extra: Partial<RuleEntry> = {}): RuleEntry & { name: string; createdAt: string } => ({ _id, ownerId, parentId, kind: 'folder', name: _id, createdAt: '2026-01-01', ...extra });
const file = (_id: string, ownerId: string, parentId: string | null, extra: Partial<RuleEntry> = {}): RuleEntry & { name: string; createdAt: string } => ({ _id, ownerId, parentId, kind: 'file', name: `${_id}.pdf`, createdAt: '2026-01-01', ...extra });

const tree = [
  folder('mine', 'me', null), file('mine-file', 'me', 'mine'),
  folder('hrdept', 'boss', null, { access: 'department', departmentId: 'hr' }), file('hr-file', 'boss', 'hrdept'), folder('hr-sub', 'boss', 'hrdept'), file('hr-deep', 'boss', 'hr-sub'),
  folder('itdept', 'boss', null, { access: 'department', departmentId: 'it' }), file('it-file', 'boss', 'itdept'),
  folder('everyone', 'boss', null, { access: 'company' }), file('shared-upload', 'other', 'everyone'),
  file('boss-private', 'boss', null), folder('boss-folder', 'boss', null), file('boss-inside', 'boss', 'boss-folder'),
];

test('people see their own items and what is shared with them, nothing else', () => {
  const seen = visibleIds(tree, me);
  for (const id of ['mine', 'mine-file', 'hrdept', 'hr-file', 'hr-sub', 'hr-deep', 'everyone', 'shared-upload']) assert.ok(seen.has(id), id);
  for (const id of ['itdept', 'it-file', 'boss-private', 'boss-folder', 'boss-inside']) assert.ok(!seen.has(id), id);
});

test('a folder owner sees files other people added to their shared folder', () => {
  assert.ok(visibleIds(tree, { _id: 'boss', departmentId: null, admin: true }).has('shared-upload'));
});

test('private folders without access stay private even to the same department', () => {
  assert.ok(!visibleIds([folder('p', 'boss', null, { access: 'private' }), file('f', 'boss', 'p')], me).has('f'));
});

test('descendants walks every level', () => {
  assert.deepEqual(descendants(tree, 'hrdept').map((row) => row._id).sort(), ['hr-deep', 'hr-file', 'hr-sub']);
});

test('moves need ownership, a visible destination and no cycles', () => {
  assert.deepEqual(planMove(tree, me, ['mine-file'], 'everyone'), { ok: true, ids: ['mine-file'] });
  assert.deepEqual(planMove(tree, me, ['mine-file'], null), { ok: true, ids: ['mine-file'] });
  assert.equal(planMove(tree, me, ['hr-file'], null).ok, false, 'not yours');
  assert.equal(planMove(tree, admin, ['hr-file'], null).ok, true, 'admins may move anything they can see');
  assert.equal(planMove(tree, me, ['mine-file'], 'itdept').ok, false, 'destination hidden');
  assert.equal(planMove(tree, me, ['mine-file'], 'mine-file').ok, false, 'destination must be a folder');
  const nested = [folder('a', 'me', null), folder('b', 'me', 'a'), folder('c', 'me', 'b')];
  assert.equal(planMove(nested, me, ['a'], 'c').ok, false, 'into its own subfolder');
  assert.equal(planMove(nested, me, ['a'], 'a').ok, false, 'into itself');
  assert.deepEqual(planMove(nested, me, ['c'], 'a'), { ok: true, ids: ['c'] });
  assert.deepEqual(planMove(nested, me, ['b'], 'a'), { ok: true, ids: [] }, 'already there');
  assert.equal(planMove(nested, me, [], null).ok, false);
});

test('deleting a folder takes its contents and refuses when others own part of it', () => {
  const rows = [folder('f', 'me', null), file('x', 'me', 'f'), folder('g', 'me', 'f'), file('y', 'me', 'g')];
  const plan = planDelete(rows, me, ['f']);
  assert.ok(plan.ok);
  if (plan.ok) { assert.deepEqual(plan.tops, ['f']); assert.deepEqual(plan.inside.map((row) => row.id).sort(), ['g', 'x', 'y']); assert.ok(plan.inside.every((row) => row.with === 'f')); }
  const both = planDelete(rows, me, ['f', 'x']);
  assert.ok(both.ok && both.tops.length === 1 && both.inside.some((row) => row.id === 'x'), 'a chosen file inside a chosen folder goes with the folder');
  const mixed = planDelete([folder('s', 'me', null, { access: 'company' }), file('theirs', 'other', 's')], me, ['s']);
  assert.equal(mixed.ok, false);
  assert.equal(planDelete([folder('s', 'me', null, { access: 'company' }), file('theirs', 'other', 's')], admin, ['s']).ok, true);
  assert.equal(planDelete(tree, me, ['hr-file']).ok, false);
});

test('restore returns what was deleted together and rehomes orphans', () => {
  const rows: RuleEntry[] = [
    { ...folder('f', 'me', null), deletedAt: '2026-11-01T00:00:00Z' }, { ...file('x', 'me', 'f'), deletedAt: '2026-11-01T00:00:00Z', deletedWith: 'f' },
    { ...file('lonely', 'me', 'f'), deletedAt: '2026-10-01T00:00:00Z' },
  ];
  const all = planRestore(rows, me, ['f']);
  assert.ok(all.ok && all.restore.sort().join() === 'f,x');
  const orphan = planRestore(rows, me, ['lonely']);
  assert.ok(orphan.ok && orphan.reparent.join() === 'lonely', 'its folder is still in the Trash');
  assert.equal(planRestore(rows, me, ['x']).ok, false, 'only top-level Trash items');
  assert.equal(planRestore(rows, { ...me, _id: 'someone' }, ['f']).ok, false);
});

test('purge and expiry cover what was deleted with the item', () => {
  const rows: RuleEntry[] = [
    { ...folder('f', 'me', null), deletedAt: '2026-01-01T00:00:00Z' }, { ...file('x', 'me', 'f'), deletedAt: '2026-01-01T00:00:00Z', deletedWith: 'f' },
    { ...file('fresh', 'me', null), deletedAt: new Date().toISOString() },
  ];
  const purge = planPurge(rows, me, ['f']);
  assert.ok(purge.ok && purge.remove.sort().join() === 'f,x');
  assert.equal(planPurge(rows, me, ['x']).ok, false);
  assert.deepEqual(expiredTrash(rows, Date.parse('2026-03-01T00:00:00Z')).sort(), ['f', 'x']);
  assert.deepEqual(expiredTrash(rows, Date.now()).sort(), ['f', 'x']);
  assert.equal(daysLeft(new Date().toISOString()), 30);
  assert.equal(daysLeft('2020-01-01T00:00:00Z'), 0);
});

test('the move picker lists folders in tree order without the folders being moved', () => {
  const rows = [folder('b', 'me', null), folder('a', 'me', null), folder('a2', 'me', 'a'), folder('a1', 'me', 'a'), file('f', 'me', 'a')];
  assert.deepEqual(folderTree(rows, []).map(({ folder: item, depth }) => `${depth}${item._id}`), ['0a', '1a1', '1a2', '0b']);
  assert.deepEqual(folderTree(rows, ['a']).map(({ folder: item }) => item._id), ['b']);
});

test('search and filters work across folders and by type, uploader and date', () => {
  const rows = [
    { ...file('policy', 'me', 'x'), name: 'Travel Policy.docx', createdAt: '2026-05-10T00:00:00Z' },
    { ...file('slides', 'boss', null), name: 'Induction.mp4', createdAt: '2026-06-10T00:00:00Z' },
    { ...folder('policies', 'me', null), name: 'Policies' },
  ];
  const find = (filters: Partial<typeof noFilters>) => rows.filter((row) => matchesFilters(row, { ...noFilters, ...filters })).map((row) => row._id);
  assert.deepEqual(find({}), ['policy', 'slides', 'policies']);
  assert.deepEqual(find({ text: 'polic' }), ['policy', 'policies']);
  assert.deepEqual(find({ kind: 'video' }), ['slides']);
  assert.deepEqual(find({ kind: 'word' }), ['policy']);
  assert.deepEqual(find({ owner: 'boss' }), ['slides']);
  assert.deepEqual(find({ from: '2026-06-01' }), ['slides']);
  assert.deepEqual(find({ to: '2026-05-31' }), ['policy']);
  assert.ok(filtersActive({ ...noFilters, kind: 'pdf' }) && !filtersActive(noFilters) && !filtersActive({ ...noFilters, text: '  ' }));
  assert.equal(kindOf('A.DOCX'), 'word'); assert.equal(kindOf('noext'), 'other'); assert.equal(kindOf('a.pdf'), 'pdf'); assert.equal(kindOf('n.md'), 'text');
});

test('sorting keeps folders first and handles name, date and size', () => {
  const rows = [
    { ...file('b', 'me', null), name: 'b10.pdf', size: 5, createdAt: '2026-01-02' }, { ...file('a', 'me', null), name: 'b2.pdf', size: 9, createdAt: '2026-01-03' },
    { ...folder('z', 'me', null), name: 'Zeta' }, { ...folder('y', 'me', null), name: 'alpha' },
  ];
  const order = (key: 'name' | 'date' | 'size', desc: boolean) => sortEntries(rows, key, desc).map((row) => row._id).join('');
  assert.equal(order('name', false), 'yzab');
  assert.equal(order('name', true), 'zyba');
  assert.equal(order('size', false), 'yzba');
  assert.equal(order('date', true), 'yzab');
});
