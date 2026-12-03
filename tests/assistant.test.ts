import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import type { Db } from 'mongodb';
import { ask, confirmCard } from '../lib/assistant';
import { defaultRoles, withPermissions, type Person } from '../lib/model';
import type { Context } from '../lib/server';

type Doc = Record<string, any>;
const ops: Record<string, (have: any, want: any) => boolean> = { $in: (h, w) => w.includes(h), $ne: (h, w) => h !== w, $gt: (h, w) => String(h) > String(w), $lt: (h, w) => h < w };
const matches = (doc: Doc, filter: Doc): boolean => Object.entries(filter).every(([key, want]) => {
  if (want && typeof want === 'object' && !Array.isArray(want) && Object.keys(want).every((op) => op.startsWith('$'))) return Object.entries(want).every(([op, value]) => ops[op](doc[key], value));
  return doc[key] === want;
});
function collection(rows: Doc[]) {
  const cursor = (list: Doc[]) => ({ project: () => cursor(list), sort: (by: Record<string, 1 | -1> = {}) => { const [key, dir] = Object.entries(by)[0] || []; return cursor(key ? [...list].sort((a, b) => (a[key] > b[key] ? 1 : -1) * dir) : list); },
    limit: (n: number) => cursor(list.slice(0, n)), toArray: async () => list, hasNext: async () => list.length > 0 });
  return { rows,
    find: (filter: Doc = {}) => cursor(rows.filter((row) => matches(row, filter))),
    findOne: async (filter: Doc) => rows.find((row) => matches(row, filter)) || null,
    insertOne: async (row: Doc) => { rows.push(row); },
    countDocuments: async (filter: Doc) => rows.filter((row) => matches(row, filter)).length,
    updateOne: async (filter: Doc, update: Doc, options?: { upsert?: boolean }) => {
      let row = rows.find((item) => matches(item, filter)); let upserted = 0;
      if (!row && options?.upsert) { row = { ...Object.fromEntries(Object.entries(filter).filter(([, v]) => typeof v !== 'object')), ...update.$setOnInsert }; rows.push(row as Doc); upserted = 1; }
      else if (row) Object.assign(row, update.$set, ...(update.$inc ? [Object.fromEntries(Object.entries(update.$inc).map(([k, v]) => [k, ((row as Doc)[k] || 0) + (v as number)]))] : []));
      return { matchedCount: row ? 1 : 0, upsertedCount: upserted };
    },
    findOneAndUpdate: async (filter: Doc, update: Doc) => { const row = rows.find((item) => matches(item, filter)); if (!row) return null; const before = { ...row }; Object.assign(row, update.$set); return before; } };
}

const person = (id: string, roles: string[], departmentId: string | null = null): Person => ({ _id: id, name: id, email: `${id}@a.test`, platform: false, companyId: 'c1', roles, departmentId, active: true });
let tables: Record<string, ReturnType<typeof collection>>;
let sent: any[];
let script: any[];
const ctxFor = (who: Person): Context => ({ db: { collection: (name: string) => tables[name] ||= collection([]) } as unknown as Db,
  client: { withSession: async (cb: (s: unknown) => unknown) => cb({ withTransaction: async (fn: () => unknown) => fn() }) } as never,
  person: withPermissions(who, defaultRoles), company: { _id: 'c1', name: 'Acme', active: true, createdAt: '' } });

beforeEach(() => {
  process.env.OPENAI_API_KEY = 'test-key'; delete process.env.AI_MONTHLY_CALLS; sent = []; script = [];
  const published = (id: string, over: Doc = {}) => ({ _id: id, companyId: 'c1', number: '1.0', sequence: 1, status: 'PUBLISHED', fileName: 'a.docx', size: 1, authorId: 'owner', createdAt: '2026-11-01T00:00:00Z', effectiveOn: '', reviewDueOn: '', summary: '', ...over });
  tables = {
    people: collection([person('owner', ['author']), person('reader', ['reader'], 'hr'), person('sales', ['reader'], 'sales'), person('admin', ['admin'])] as Doc[]),
    documents: collection([
      { _id: 'd1', companyId: 'c1', code: 'POL-001', title: 'Leave policy', category: 'Policy', description: '', departmentId: 'hr', ownerId: 'owner', acknowledge: true, publishedId: 'v1', latestId: 'v1', archived: false },
      { _id: 'd2', companyId: 'c1', code: 'POL-002', title: 'Draft secret plan', category: 'Policy', description: '', departmentId: null, ownerId: 'owner', acknowledge: false, publishedId: null, latestId: 'v2', archived: false },
    ]),
    versions: collection([published('v1', { documentId: 'd1' }), published('v2', { documentId: 'd2', status: 'DRAFT' })]),
    versionText: collection([
      { _id: 'v1', companyId: 'c1', documentId: 'd1', status: 'ok', text: 'Employees must give 30 days notice period before resigning from the company.' },
      { _id: 'v2', companyId: 'c1', documentId: 'd2', status: 'ok', text: 'The secret notice period plan is hidden in this draft.' }]),
    acknowledgements: collection([]), roles: collection([]), audit: collection([]), assistantProposals: collection([]), aiUsage: collection([]),
  };
  globalThis.fetch = (async (_url: unknown, init: { body: string }) => { sent.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: script.shift() }] }); }) as typeof fetch;
});

const call = (name: string, args: object, id = 'call1') => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const toolOutput = () => String(sent.at(-1).messages.findLast((m: any) => m.role === 'tool').content);

test('a reader gets a quoted answer with a source and never sees draft text', async () => {
  script.push(call('search_documents', { query: 'notice period' }), { role: 'assistant', content: 'The notice period is 30 days (Leave policy v1.0).' });
  const reply = await ask(ctxFor(person('reader', ['reader'], 'hr')), { question: 'What is the notice period?' });
  assert.match(reply.answer, /30 days/);
  assert.deepEqual(reply.sources.map((source) => source.code), ['POL-001']);
  assert.match(toolOutput(), /30 days notice period/);
  assert.ok(!toolOutput().includes('secret'), 'draft text must not reach the model');
  assert.ok(!sent[0].tools.some((tool: any) => ['get_audit_events', 'get_review_queue', 'propose_send_reminder'].includes(tool.function.name)), 'readers are not offered manager tools');
});

test('people outside a department cannot find its documents', async () => {
  script.push(call('search_documents', { query: 'notice period' }), { role: 'assistant', content: 'Nothing found.' });
  await ask(ctxFor(person('sales', ['reader'], 'sales')), { question: 'notice period?' });
  assert.ok(!toolOutput().includes('30 days'));
});

test('a tool the role does not have is refused even if the model asks for it', async () => {
  script.push(call('get_audit_events', {}), { role: 'assistant', content: 'Sorry.' });
  await ask(ctxFor(person('reader', ['reader'], 'hr')), { question: 'audit?' });
  assert.match(toolOutput(), /not available for your role/);
});

test('the monthly limit stops questions before the model is called', async () => {
  process.env.AI_MONTHLY_CALLS = '1';
  script.push({ role: 'assistant', content: 'ok' });
  await ask(ctxFor(person('reader', ['reader'], 'hr')), { question: 'one' });
  await assert.rejects(ask(ctxFor(person('reader', ['reader'], 'hr')), { question: 'two' }), /limit of 1 AI questions/);
  assert.equal(sent.length, 1);
});

test('without an API key the assistant says it is not set up', async () => {
  process.env.OPENAI_API_KEY = '';
  await assert.rejects(ask(ctxFor(person('reader', ['reader'], 'hr')), { question: 'hi' }), /not set up/);
});

test('acknowledging needs a confirm click, works once, and cannot be used by someone else', async () => {
  const reader = person('reader', ['reader'], 'hr');
  script.push(call('propose_acknowledge', { document: 'POL-001' }), { role: 'assistant', content: 'Ready. Press Confirm.' });
  const reply = await ask(ctxFor(reader), { question: 'acknowledge the leave policy' });
  assert.equal(reply.cards.length, 1);
  assert.equal(tables.acknowledgements.rows.length, 0, 'proposing changes nothing');
  await assert.rejects(confirmCard(ctxFor(person('sales', ['reader'], 'hr')), { cardId: reply.cards[0].id }), /expired or was already used/);
  assert.match((await confirmCard(ctxFor(reader), { cardId: reply.cards[0].id })).message, /Acknowledged/);
  assert.equal(tables.acknowledgements.rows.length, 1);
  await assert.rejects(confirmCard(ctxFor(reader), { cardId: reply.cards[0].id }), /expired or was already used/);
});

test('acknowledgement status is counted by the server, for compliance roles only', async () => {
  script.push(call('get_acknowledgement_status', {}), { role: 'assistant', content: 'done' });
  await ask(ctxFor(person('admin', ['admin'])), { question: 'who is outstanding?' });
  const rows = JSON.parse(toolOutput());
  assert.deepEqual(rows.map((row: any) => [row.code, row.required, row.acknowledged, row.outstanding]), [['POL-001', 1, 0, 1]]);
  assert.deepEqual(rows[0].outstandingPeople, ['reader']);
});
