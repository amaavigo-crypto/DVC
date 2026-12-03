import assert from 'node:assert/strict';
import test from 'node:test';
import type { Db } from 'mongodb';
import { scheduledReminders } from '../lib/reminders';
import { istDate } from '../lib/rereview';

/** A very small in-memory stand-in for the MongoDB calls the scheduler makes (equality, $ne, $in, $lte, $gt). */
type Doc = Record<string, unknown>;
const matches = (doc: Doc, filter: Doc) => Object.entries(filter).every(([key, want]) => {
  const have = doc[key];
  if (want && typeof want === 'object' && !Array.isArray(want)) {
    const ops = want as Record<string, unknown>;
    return Object.entries(ops).every(([op, value]) => op === '$ne' ? have !== value : op === '$in' ? (value as unknown[]).includes(have)
      : op === '$lte' ? String(have) <= String(value) : op === '$gt' ? String(have) > String(value) : false);
  }
  return have === want;
});
function collection(rows: Doc[]) {
  return {
    rows,
    find: (filter: Doc = {}) => ({ sort: () => ({ toArray: async () => rows.filter((row) => matches(row, filter)) }), toArray: async () => rows.filter((row) => matches(row, filter)) }),
    findOne: async (filter: Doc) => rows.find((row) => matches(row, filter)) || null,
    insertOne: async (row: Doc) => { rows.push(row); },
    updateOne: async (filter: Doc, update: { $setOnInsert?: Doc }, options?: { upsert?: boolean }) => { if (!rows.some((row) => matches(row, filter)) && options?.upsert) rows.push({ ...filter, ...update.$setOnInsert }); },
  };
}

const day = (offset: number) => istDate(new Date(Date.now() + offset * 86_400_000));
function world(reviewDueOn: string) {
  const tables: Record<string, ReturnType<typeof collection>> = {
    companies: collection([{ _id: 'c1', name: 'Acme', active: true }]),
    departments: collection([{ _id: 'hr', companyId: 'c1', name: 'HR' }]),
    people: collection([
      { _id: 'owner', companyId: 'c1', name: 'Owner', email: 'owner@acme.test', roles: ['author'], active: true, platform: false },
      { _id: 'admin', companyId: 'c1', name: 'Admin', email: 'admin@acme.test', roles: ['admin'], active: true, platform: false },
      { _id: 'other', companyId: 'c1', name: 'Other author', email: 'other@acme.test', roles: ['author'], active: true, platform: false },
      { _id: 'reader', companyId: 'c1', name: 'Reader', email: 'reader@acme.test', roles: ['reader'], active: true, platform: false },
      { _id: 'gone', companyId: 'c1', name: 'Gone', email: 'gone@acme.test', roles: ['admin'], active: false, platform: false },
    ]),
    documents: collection([{ _id: 'd1', companyId: 'c1', code: 'POL-001', title: 'Travel policy', category: 'Policy', ownerId: 'owner', departmentId: 'hr', archived: false, acknowledge: false, publishedId: 'v1' }]),
    versions: collection([{ _id: 'v1', companyId: 'c1', documentId: 'd1', number: '1.0', status: 'PUBLISHED', effectiveOn: '2025-01-01', reviewDueOn, publishedAt: new Date().toISOString() }]),
    suggestions: collection([
      { _id: 's1', companyId: 'c1', documentId: 'd1', title: 'Allow remote work', body: 'Two days a week', authorName: 'Asha', at: '2026-11-01', status: 'OPEN' },
      { _id: 's2', companyId: 'c1', documentId: 'd1', title: 'Already handled', body: 'x', authorName: 'Dev', at: '2026-11-02', status: 'DECLINED' },
    ]),
    acknowledgements: collection([]), reminders: collection([]), audit: collection([]), roles: collection([]),
  };
  const sent: { to: string; subject: string; text: string }[] = [];
  return { tables, sent, db: { collection: (name: string) => tables[name] } as unknown as Db, mail: { sendMail: async (message: { to: string; subject: string; text: string }) => { sent.push(message); } } as never };
}

test('authors who can revise are reminded once, with open suggestions, and an audit entry is written', async () => {
  const { db, mail, sent, tables } = world(day(2));
  const first = await scheduledReminders({ db, mail }) as { reReviews: number };
  const re = sent.filter((message) => /Policy re-review/.test(message.subject));
  assert.deepEqual(re.map((message) => message.to).sort(), ['admin@acme.test', 'owner@acme.test']);
  assert.equal(first.reReviews, 2);
  assert.match(re[0].subject, /in 2 days: Travel policy \(POL-001\)/);
  assert.match(re[0].text, /Allow remote work/);
  assert.ok(!re[0].text.includes('Already handled'), 'only open suggestions are attached');
  assert.equal(tables.audit.rows.filter((row) => row.action === 'RE_REVIEW_REMINDER_SENT').length, 1);

  const again = await scheduledReminders({ db, mail }) as { reReviews: number };
  assert.equal(again.reReviews, 0, 'a second run on the same review date sends nothing more');
  assert.equal(sent.filter((message) => /Policy re-review/.test(message.subject)).length, 2);
});

test('nothing is sent while the review date is more than two days away', async () => {
  const { db, mail, sent } = world(day(3));
  assert.equal(((await scheduledReminders({ db, mail })) as { reReviews: number }).reReviews, 0);
  assert.equal(sent.filter((message) => /Policy re-review/.test(message.subject)).length, 0);
});

test('an overdue document is still reminded, and extending the review date re-arms the reminder', async () => {
  const { db, mail, sent, tables } = world(day(-5));
  assert.equal(((await scheduledReminders({ db, mail })) as { reReviews: number }).reReviews, 2);
  assert.match(sent.find((message) => /Policy re-review/.test(message.subject))!.subject, /overdue/);
  (tables.versions.rows[0] as Record<string, unknown>).reviewDueOn = day(1);
  assert.equal(((await scheduledReminders({ db, mail })) as { reReviews: number }).reReviews, 2);
});

test('archived or superseded documents are left alone', async () => {
  const archived = world(day(1));
  (archived.tables.documents.rows[0] as Record<string, unknown>).archived = true;
  assert.equal(((await scheduledReminders({ db: archived.db, mail: archived.mail })) as { reReviews: number }).reReviews, 0);
  const superseded = world(day(1));
  (superseded.tables.documents.rows[0] as Record<string, unknown>).publishedId = 'v2';
  assert.equal(((await scheduledReminders({ db: superseded.db, mail: superseded.mail })) as { reReviews: number }).reReviews, 0);
});
