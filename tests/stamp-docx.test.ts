import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { Document, Footer, Header, Packer, Paragraph, TextRun } from 'docx';
import { cleanHtml, docxFromClean } from '../lib/html';
import { stampDocx, stampDate, type DocxStampDetails } from '../lib/stamp-docx';
import { wordText } from '../lib/docx';

const details: DocxStampDetails = {
  company: 'Acme & Sons <Ltd>', code: 'POL-001', title: 'Travel "policy"', version: '1.2', effectiveOn: '2026-12-01', reviewDueOn: '2027-12-01',
  createdBy: 'Asha Rao', createdOn: '2026-11-20T08:00:00.000Z', approvedBy: 'Dev Mehta', approvedOn: '2026-11-29T10:00:00.000Z',
};

async function plain() { return docxFromClean(cleanHtml('<h1>Policy</h1><p>Body text stays.</p>'), 'Policy'); }

test('dates are written day first, and missing dates show a dash', () => {
  assert.equal(stampDate('2026-12-03'), '03/12/2026');
  assert.equal(stampDate('2026-12-03T22:00:00.000Z'), '03/12/2026');
  assert.equal(stampDate(''), '—');
});

test('a stamped Word file has header, footer, relationships and section references', async () => {
  const original = await plain();
  const stamped = await stampDocx(original, details);
  const zip = await JSZip.loadAsync(stamped);
  const header = await zip.file('word/dvc-header.xml')!.async('string');
  const footer = await zip.file('word/dvc-footer.xml')!.async('string');
  assert.match(header, /Acme &amp; Sons &lt;Ltd&gt;/);
  assert.match(header, /Travel &quot;policy&quot;/);
  assert.match(header, /Version: 1\.2/);
  assert.match(header, /01\/12\/2026/);
  assert.match(footer, /Asha Rao/);
  assert.match(footer, /Dev Mehta/);
  assert.match(footer, /29\/11\/2026/);
  assert.match(await zip.file('[Content_Types].xml')!.async('string'), /\/word\/dvc-header\.xml/);
  assert.match(await zip.file('word/_rels/document.xml.rels')!.async('string'), /rIdDvcHdr/);
  const body = await zip.file('word/document.xml')!.async('string');
  assert.match(body, /<w:headerReference w:type="default" r:id="rIdDvcHdr"\/>/);
  assert.equal(wordText(stamped), wordText(original), 'the body text is unchanged');
});

test('stamping twice does not duplicate parts or references', async () => {
  const once = await stampDocx(await plain(), details);
  const twice = await stampDocx(once, { ...details, version: '1.3' });
  const zip = await JSZip.loadAsync(twice);
  const body = await zip.file('word/document.xml')!.async('string');
  assert.equal((body.match(/headerReference/g) || []).length, 1);
  assert.equal(((await zip.file('[Content_Types].xml')!.async('string')).match(/dvc-header/g) || []).length, 1);
  assert.equal(((await zip.file('word/_rels/document.xml.rels')!.async('string')).match(/rIdDvcHdr/g) || []).length, 1);
  assert.match(await zip.file('word/dvc-header.xml')!.async('string'), /Version: 1\.3/);
});

test('existing headers and footers are replaced in every section', async () => {
  const section = (text: string) => ({ headers: { default: new Header({ children: [new Paragraph('Old header')] }) }, footers: { default: new Footer({ children: [new Paragraph('Old footer')] }) }, children: [new Paragraph({ children: [new TextRun(text)] })] });
  const source = Buffer.from(await Packer.toBuffer(new Document({ sections: [section('First'), section('Second')] })));
  const zip = await JSZip.loadAsync(await stampDocx(source, details));
  const body = await zip.file('word/document.xml')!.async('string');
  const sections = body.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g) || [];
  assert.equal(sections.length, 2);
  for (const item of sections) {
    assert.equal((item.match(/headerReference/g) || []).length, 1);
    assert.match(item, /rIdDvcHdr/);
    assert.ok(Number(item.match(/w:top="(\d+)"/)![1]) >= 1650, 'top margin leaves room for the header');
  }
});

test('files that are not Word documents are refused', async () => {
  await assert.rejects(stampDocx(Buffer.from('not a zip'), details));
  const empty = new JSZip(); empty.file('hello.txt', 'x');
  await assert.rejects(stampDocx(Buffer.from(await empty.generateAsync({ type: 'uint8array' })), details), /Not a Word document/);
});
