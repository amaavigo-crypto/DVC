import assert from 'node:assert/strict';
import test from 'node:test';
import { daysUntil, dueWithinWindow, istDate, reReviewMessage, suggestionsDigest } from '../lib/rereview';

// 10:00 IST on 3 December 2026
const noon = new Date('2026-12-03T04:30:00Z');

test('days are counted by calendar date in India, not by UTC', () => {
  assert.equal(istDate(new Date('2026-12-03T20:00:00Z')), '2026-12-04');
  assert.equal(daysUntil('2026-12-05', noon), 2);
  assert.equal(daysUntil('2026-12-03', noon), 0);
  assert.equal(daysUntil('2026-12-01', noon), -2);
  assert.equal(daysUntil('2026-12-05', new Date('2026-12-03T20:00:00Z')), 1);
  assert.equal(daysUntil('', noon), null);
  assert.equal(daysUntil('05/12/2026', noon), null);
});

test('the reminder window opens two days before the review date and stays open after it', () => {
  assert.equal(dueWithinWindow('2026-12-06', noon), false);
  assert.equal(dueWithinWindow('2026-12-05', noon), true);
  assert.equal(dueWithinWindow('2026-12-03', noon), true);
  assert.equal(dueWithinWindow('2026-11-01', noon), true);
  assert.equal(dueWithinWindow('', noon), false);
});

test('the email carries the document, review date and suggestions', () => {
  const suggestions = Array.from({ length: 12 }, (_, i) => ({ title: `Idea ${i + 1}`, authorName: 'Asha Rao', body: 'Please allow remote work.  '.repeat(30) }));
  const { subject, body } = reReviewMessage({ company: 'Acme', doc: { title: 'Travel policy', code: 'POL-001', category: 'Policy' }, version: { number: '1.2', effectiveOn: '2025-12-05', reviewDueOn: '2026-12-05' }, daysLeft: 2, suggestions, department: 'HR' });
  assert.equal(subject, '[Action required] Policy re-review in 2 days: Travel policy (POL-001)');
  assert.match(body, /Re-review date: 05\/12\/2026/);
  assert.match(body, /EMPLOYEE SUGGESTIONS RECEIVED \(12\)/);
  assert.match(body, /\.\.\.and 2 more in DVC/);
  assert.ok(!body.includes('Idea 11'));
  assert.ok(body.length < 8000);
});

test('wording follows how close the date is', () => {
  const base = { company: '', doc: { title: 'T', code: 'C', category: 'Policy' }, version: { number: '1.0', effectiveOn: '', reviewDueOn: '2026-12-03' }, suggestions: [] };
  assert.match(reReviewMessage({ ...base, daysLeft: 0 }).subject, /due today/);
  assert.match(reReviewMessage({ ...base, daysLeft: 1 }).body, /is due tomorrow/);
  assert.match(reReviewMessage({ ...base, daysLeft: -3 }).subject, /overdue/);
  assert.match(reReviewMessage({ ...base, daysLeft: -3 }).body, /was due 3 days ago/);
  assert.match(suggestionsDigest([]), /No open suggestions/);
});
