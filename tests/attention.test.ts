/**
 * "Needs attention" (the bell): the pure builders for documents.
 * Run: npx tsx tests/attention.test.ts
 */
import assert from 'node:assert/strict';
import { ackItems, assemble, reviewItems } from '../shared/attention.ts';

const ak = ackItems({ active: { count: 11, items: [{ documentId: 'D1', title: 'Code of Conduct', versionNumber: '2.0' }] } });
assert.equal(ak.length, 11, 'items the route did not list still count');
assert.equal(ak[0].target.docTab, 'employee');
assert.equal(ackItems({ active: { count: 0, items: [] } }).length, 0);

const rv = reviewItems({
  items: [{ document: 'Leave', version: '2.0', documentCode: 'A1', createdBy: 'Rita', createdDaysAgo: 4 }],
  sentBack: [{ document: 'Travel', version: '1.1', documentCode: 'A2', createdDaysAgo: 2 }],
});
assert.equal(rv.length, 2);

const all = assemble([...ak, ...rv]);
assert.ok(all.total >= 13);
console.log('attention tests passed');
