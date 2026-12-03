import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTexts, diffWords, pointDiffs } from '../lib/compare';

const before = '1. Purpose\nTo protect company data.\n\n2. Leave\nStaff get 20 days of leave.\n\n3. Travel\nBook through HR.';
const after = '1. Purpose\nTo protect company data.\n\n2. Leave\nStaff get 24 days of leave.\n\n4. Remote work\nTwo days a week.';

test('points are matched by title and classified', () => {
  const points = pointDiffs(before, after);
  const by = (title: string) => points.find((point) => point.title === title)!;
  assert.equal(by('Purpose').type, 'unchanged');
  assert.equal(by('Leave').type, 'modified');
  assert.match(by('Leave').summary, /20/);
  assert.match(by('Leave').summary, /24/);
  assert.equal(by('Travel').type, 'removed');
  assert.equal(by('Remote work').type, 'added');
});

test('word highlights flag only the changed words', () => {
  const { oldWords, newWords } = diffWords('Staff get 20 days', 'Staff get 24 days');
  assert.deepEqual(oldWords.filter((word) => word.changed).map((word) => word.text), ['20']);
  assert.deepEqual(newWords.filter((word) => word.changed).map((word) => word.text), ['24']);
});

test('side-by-side rows pair modified lines and report similarity', () => {
  const result = compareTexts(before, after)!;
  assert.ok(result.rows.some((row) => row.left?.kind === 'modified' && row.right?.kind === 'modified'));
  assert.ok(result.stats.similarity > 0 && result.stats.similarity < 100);
  assert.equal(compareTexts('same\ntext', 'same\ntext')!.stats.similarity, 100);
  assert.equal(compareTexts('', '')!.points.length, 0);
});

test('line numbers on each side follow their own document', () => {
  const rows = compareTexts('a\nb\nc', 'a\nc')!.rows;
  assert.deepEqual(rows.map((row) => [row.left?.n ?? null, row.right?.n ?? null]), [[1, 1], [2, null], [3, 2]]);
});
