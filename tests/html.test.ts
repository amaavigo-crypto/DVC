import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanHtml, docxFromClean, plainText, serialize } from '../lib/html';
import { wordText } from '../lib/docx';

test('scripts, handlers, images and unsafe links never survive', () => {
  const out = serialize(cleanHtml('<p onclick="x()" style="color:red;background:url(javascript:1);position:fixed">Hi<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">bad</a><a href="https://ok.test/a?b=1&c=2">good</a></p><iframe src="//evil"></iframe>'));
  assert.equal(out, '<p style="color: red">Hibad<a href="https://ok.test/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">good</a></p>');
  assert.ok(!/script|onerror|onclick|javascript|iframe|img|position/i.test(out));
});

test('Word-style tags are normalised and unknown wrappers keep their text', () => {
  assert.equal(serialize(cleanHtml('<b>a</b><i>b</i><strike>c</strike><font face="Arial" color="#ff0000">d</font><custom-tag>e</custom-tag>')),
    '<strong>a</strong><em>b</em><s>c</s><span style="font-family: Arial; color: #ff0000">d</span>e');
});

test('plain text is recoverable for empty-document checks', () => {
  assert.equal(plainText(cleanHtml('<p>One</p><p><br></p><p>Two<br>three</p>')).replace(/\s+/g, ' ').trim(), 'One Two three');
  assert.equal(plainText(cleanHtml('<p><br></p>')).trim(), '');
});

test('the generated Word file opens and keeps headings, lists, links and tables in order', async () => {
  const html = '<h1>Travel policy</h1><p>Staff <strong>must</strong> book <em>early</em> via <a href="https://hr.test">the portal</a>.</p>'
    + '<ul><li>Flights</li><li>Hotels<ul><li>Max 3 nights</li></ul></li></ul><ol><li>Request</li><li>Approve</li></ol>'
    + '<table><tr><th>Item</th><th>Limit</th></tr><tr><td>Meals</td><td>₹1,500 &amp; tips</td></tr></table><hr><p style="text-align:center">End</p>';
  const buffer = await docxFromClean(cleanHtml(html), 'Travel policy');
  assert.equal(buffer.subarray(0, 2).toString(), 'PK');
  const text = wordText(buffer).split('\n');
  assert.deepEqual(text.filter(Boolean), ['Travel policy', 'Staff must book early via the portal.', 'Flights', 'Hotels', 'Max 3 nights', 'Request', 'Approve', 'Item', 'Limit', 'Meals', '₹1,500 & tips', 'End']);
});

test('an empty document still produces a valid file', async () => {
  const buffer = await docxFromClean([], 'Empty');
  assert.equal(wordText(buffer).trim(), '');
});

test('blocks nested inside formatting wrappers are kept', async () => {
  const buffer = await docxFromClean(cleanHtml('<ul><li>Before<b><div><table><tr><td>Cell</td></tr></table><p>After table</p></div></b></li></ul>'), 'Nested');
  assert.deepEqual(wordText(buffer).split('\n').filter(Boolean), ['Before', 'Cell', 'After table']);
});
