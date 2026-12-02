import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { stampPdf } from '../lib/stamp';

test('stamping keeps every page and does not change the source bytes', async () => {
  const source = await PDFDocument.create();
  source.addPage([300, 400]); source.addPage([300, 400]);
  const original = Buffer.from(await source.save());
  const copy = Buffer.from(original);
  const stamped = await stampPdf(original, { company: 'Example Ltd — Ünïcode', code: 'POL-001', title: 'Travel policy', version: '1.0', effectiveOn: '2026-01-01', publishedOn: '2026-01-02' });
  assert.equal((await PDFDocument.load(stamped)).getPageCount(), 2);
  assert.deepEqual(original, copy);
  assert.notDeepEqual(stamped, original);
});
