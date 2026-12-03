import JSZip from 'jszip';

export interface DocxStampDetails {
  company: string; code: string; title: string; version: string;
  effectiveOn: string; reviewDueOn: string;
  createdBy: string; createdOn: string; approvedBy: string; approvedOn: string;
}

const HEADER = 'dvc-header.xml';
const FOOTER = 'dvc-footer.xml';
const HEADER_REL = 'rIdDvcHdr';
const FOOTER_REL = 'rIdDvcFtr';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // XML 1.0 cannot carry control characters; Word refuses the whole file if one slips in.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');

/** "2026-12-03" or a full ISO timestamp becomes "03/12/2026"; an empty value stays a dash. */
export function stampDate(value: string) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
}

const run = (text: string, size: number, color: string, bold = false) =>
  `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/><w:color w:val="${color}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const para = (inner: string, line = 200) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${line}" w:lineRule="auto"/></w:pPr>${inner}</w:p>`;
const cell = (width: number, ...paragraphs: string[]) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="pct"/></w:tcPr>${paragraphs.join('')}</w:tc>`;
const field = (label: string, value: string) => [para(run(label, 13, '0F172A', true)), para(run(value, 15, '1E293B'), 220)];
const table = (cells: string[], grid: number[], margin: number) => `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>
<w:top w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:left w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:right w:val="single" w:sz="8" w:space="0" w:color="0F172A"/>
<w:insideH w:val="none"/><w:insideV w:val="single" w:sz="6" w:space="0" w:color="0F172A"/></w:tblBorders>
<w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="${margin}" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="${margin}" w:type="dxa"/></w:tblCellMar></w:tblPr>
<w:tblGrid>${grid.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid><w:tr>${cells.join('')}</w:tr></w:tbl>`;

export function headerXml(d: DocxStampDetails) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${table([
    cell(1150, para(run(d.company || 'Company', 22, '181A1E', true), 240), para(run(d.code, 11, '64748B'), 180)),
    cell(1650, para(run('Document Name:', 13, '0F172A', true)), para(run(d.title, 16, '1E293B', true), 220)),
    cell(700, para(run(`Version: ${d.version}`, 15, '0F172A', true), 240)),
    cell(750, ...field('Effective date :', stampDate(d.effectiveOn))),
    cell(750, ...field('Re-review date :', stampDate(d.reviewDueOn))),
  ], [2100, 3100, 1300, 1400, 1460], 90)}<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p></w:hdr>`;
}

export function footerXml(d: DocxStampDetails) {
  const f = (label: string, value: string) => cell(1250, para(run(label, 14, '0F172A', true), 180), para(run(value, 16, '1E293B'), 200));
  const pageField = (instr: string) => `<w:fldSimple w:instr=" ${instr} "><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="14"/><w:color w:val="64748B"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${table([
    f('Created by:', d.createdBy), f('Creation date:', stampDate(d.createdOn)), f('Approved by:', d.approvedBy), f('Approved date:', stampDate(d.approvedOn)),
  ], [2340, 2340, 2340, 2340], 100)}<w:p><w:pPr><w:spacing w:before="40" w:after="0"/><w:jc w:val="right"/></w:pPr>${run('Controlled copy  |  Page ', 14, '64748B')}${pageField('PAGE')}${run(' of ', 14, '64748B')}${pageField('NUMPAGES')}</w:p></w:ftr>`;
}

const REFS = `<w:headerReference w:type="default" r:id="${HEADER_REL}"/><w:footerReference w:type="default" r:id="${FOOTER_REL}"/>`;

/** Point one section at the controlled header and footer and leave room for them on the page. */
function section(inner: string) {
  const cleaned = inner.replace(/<w:headerReference\b[^>]*\/>/g, '').replace(/<w:footerReference\b[^>]*\/>/g, '').replace(/<w:titlePg\b[^>]*\/>/g, '');
  const margins = /<w:pgMar\b[^>]*\/>/.test(cleaned)
    ? cleaned.replace(/<w:pgMar\b([^>]*)\/>/, (_, attrs: string) => {
      const raise = (name: string, minimum: number, current: string) => {
        const found = current.match(new RegExp(`w:${name}="(-?\\d+)"`));
        return found ? current.replace(found[0], `w:${name}="${Math.max(Number(found[1]), minimum)}"`) : `${current} w:${name}="${minimum}"`;
      };
      return `<w:pgMar${['header:720', 'footer:720', 'top:1650', 'bottom:1440'].reduce((acc, rule) => raise(rule.split(':')[0], Number(rule.split(':')[1]), acc), attrs)}/>`;
    })
    : `${cleaned}<w:pgMar w:top="1650" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>`;
  return `${REFS}${margins}`;
}

/** Adds the controlled-copy header and footer to every section of a Word file. The body is not modified; the original file is never touched. */
export async function stampDocx(source: Buffer, details: DocxStampDetails): Promise<Buffer> {
  const zip = await JSZip.loadAsync(source);
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('Not a Word document.');
  zip.file(`word/${HEADER}`, headerXml(details));
  zip.file(`word/${FOOTER}`, footerXml(details));

  const types = await zip.file('[Content_Types].xml')?.async('string');
  if (!types) throw new Error('Not a Word document.');
  const overrides = [[HEADER, 'header'], [FOOTER, 'footer']].filter(([name]) => !types.includes(`/word/${name}"`))
    .map(([name, kind]) => `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`).join('');
  zip.file('[Content_Types].xml', types.replace('</Types>', `${overrides}</Types>`));

  let rels = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  const rel = (id: string, kind: string, target: string) => rels.includes(`Id="${id}"`) ? '' : `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${target}"/>`;
  rels = rels.replace('</Relationships>', `${rel(HEADER_REL, 'header', HEADER)}${rel(FOOTER_REL, 'footer', FOOTER)}</Relationships>`);
  zip.file('word/_rels/document.xml.rels', rels);

  let xml = await documentFile.async('string');
  if (!/<w:document\b[^>]*\bxmlns:r=/.test(xml)) xml = xml.replace(/<w:document(?=[\s>])/, '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
  if (/<w:sectPr(?=[\s>/])/.test(xml)) {
    xml = xml.replace(/<w:sectPr(?=[\s>/])([^>]*?)(\/>|>([\s\S]*?)<\/w:sectPr>)/g, (_, attrs: string, _end: string, inner?: string) => `<w:sectPr${attrs}>${section(inner || '')}</w:sectPr>`);
  } else if (xml.includes('</w:body>')) {
    xml = xml.replace('</w:body>', `<w:sectPr>${section('')}</w:sectPr></w:body>`);
  } else throw new Error('Not a Word document.');
  zip.file('word/document.xml', xml);
  return Buffer.from(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } }));
}
