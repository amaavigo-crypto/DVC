import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanAnchor, locate, makeAnchor } from '../lib/anchor';

const text = 'Staff must wear badges. Visitors must sign in. Staff must wear badges at all times.';

test('an anchor finds its own passage again', () => {
  const start = text.lastIndexOf('Staff must wear badges');
  const anchor = makeAnchor(text, start, start + 22)!;
  assert.deepEqual(locate(text, anchor), { start, end: start + 22 });
});

test('repeated passages are told apart by surrounding text', () => {
  const first = makeAnchor(text, 0, 22)!;
  assert.equal(locate(text, first)!.start, 0);
});

test('anchors survive edits elsewhere but report removed passages', () => {
  const start = text.lastIndexOf('Staff');
  const anchor = makeAnchor(text, start, start + 22)!;
  const edited = `New intro. ${text}`;
  assert.equal(locate(edited, anchor)!.start, edited.lastIndexOf('Staff'));
  assert.equal(locate('Nothing relevant here.', anchor), null);
});

test('empty or oversized selections are rejected', () => {
  assert.equal(makeAnchor(text, 3, 3), null);
  assert.equal(makeAnchor(text, 6, 9)!.quote, 'mus');
  assert.equal(makeAnchor('x'.repeat(900), 0, 800), null);
});

test('server validation accepts well-formed anchors only', () => {
  assert.equal(cleanAnchor(undefined), null);
  assert.deepEqual(cleanAnchor({ quote: 'a', prefix: '', suffix: '' }), { quote: 'a', prefix: '', suffix: '' });
  assert.throws(() => cleanAnchor({ quote: '  ', prefix: '', suffix: '' }), /Invalid anchor/);
  assert.throws(() => cleanAnchor({ quote: 'a', prefix: 'x'.repeat(200), suffix: '' }), /Invalid anchor/);
  assert.throws(() => cleanAnchor('nope'), /Invalid anchor/);
  assert.throws(() => cleanAnchor({ quote: 1, prefix: '', suffix: '' }), /Invalid anchor/);
});
