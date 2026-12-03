import { parseFragment } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';
import { AlignmentType, Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, BorderStyle } from 'docx';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Text = DefaultTreeAdapterMap['textNode'];

/** A cleaned document tree: only tags and styles the editor can produce survive. */
export type Clean = { tag: string; attrs: Record<string, string>; kids: Clean[] } | { text: string };

const dropped = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'head', 'title', 'meta', 'link', 'img', 'video', 'audio']);
const rename: Record<string, string> = { b: 'strong', i: 'em', strike: 's', del: 's', ins: 'u', font: 'span', section: 'div', article: 'div', h4: 'h3', h5: 'h3', h6: 'h3' };
const allowed = new Set(['p', 'div', 'br', 'hr', 'h1', 'h2', 'h3', 'strong', 'em', 'u', 's', 'span', 'a', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote']);
const colour = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*(,\s*[\d.]+\s*){2,3}\)|[a-z]{3,20})$/i;
const styleRules: Record<string, RegExp> = {
  color: colour, 'background-color': colour,
  'font-size': /^\d{1,3}(\.\d+)?(px|pt)$/i, 'font-family': /^[\w\s,'"-]{1,100}$/,
  'text-align': /^(left|right|center|justify)$/, 'font-weight': /^(bold|normal|[1-9]00)$/, 'font-style': /^(italic|normal)$/,
  'text-decoration': /^(underline|line-through|none)(\s+(underline|line-through))*$/,
};

function cleanStyle(value: string) {
  const kept: string[] = [];
  for (const part of value.split(';')) {
    const at = part.indexOf(':');
    if (at < 1) continue;
    const key = part.slice(0, at).trim().toLowerCase();
    const val = part.slice(at + 1).trim();
    if (styleRules[key]?.test(val)) kept.push(`${key}: ${val}`);
  }
  return kept.join('; ');
}

function cleanNode(node: Node): Clean[] {
  if (node.nodeName === '#text') return [{ text: (node as Text).value }];
  if (!('tagName' in node)) return [];
  const element = node as Element;
  let tag = element.tagName.toLowerCase();
  if (dropped.has(tag)) return [];
  tag = rename[tag] || tag;
  const kids = (element.tagName.toLowerCase() === 'template' ? [] : element.childNodes).flatMap(cleanNode);
  if (!allowed.has(tag)) return kids;
  const attrs: Record<string, string> = {};
  const get = (name: string) => element.attrs.find((item) => item.name === name)?.value || '';
  const style = cleanStyle(get('style'));
  if (element.tagName.toLowerCase() === 'font') {
    const face = get('face'); const color = get('color');
    const extra = [face && /^[\w\s,'"-]{1,100}$/.test(face) ? `font-family: ${face}` : '', color && colour.test(color) ? `color: ${color}` : ''].filter(Boolean).join('; ');
    if (extra || style) attrs.style = [style, extra].filter(Boolean).join('; ');
  } else if (style) attrs.style = style;
  if (tag === 'a') {
    const href = get('href').trim();
    if (!/^(https?:\/\/|mailto:)/i.test(href)) return kids;
    attrs.href = href;
  }
  if (tag === 'td' || tag === 'th') for (const name of ['colspan', 'rowspan']) if (/^[1-9]\d?$/.test(get(name))) attrs[name] = get(name);
  return [{ tag, attrs, kids }];
}

export function cleanHtml(html: string): Clean[] {
  return parseFragment(html).childNodes.flatMap(cleanNode);
}

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const voids = new Set(['br', 'hr']);

export function serialize(nodes: Clean[]): string {
  return nodes.map((node) => {
    if ('text' in node) return escape(node.text);
    const attrs = Object.entries(node.attrs).map(([key, value]) => ` ${key}="${escape(value)}"`).join('');
    const extra = node.tag === 'a' ? ' target="_blank" rel="noopener noreferrer"' : '';
    return voids.has(node.tag) ? `<${node.tag}${attrs}>` : `<${node.tag}${attrs}${extra}>${serialize(node.kids)}</${node.tag}>`;
  }).join('');
}

export function plainText(nodes: Clean[]): string {
  return nodes.map((node) => ('text' in node ? node.text : node.tag === 'br' ? '\n' : plainText(node.kids))).join('');
}

// ---------- DOCX ----------

type Run = { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean; color?: string; shade?: string; size?: number; font?: string };
type Inline = TextRun | ExternalHyperlink;

const hex = (value: string) => {
  const named: Record<string, string> = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', gray: '808080', grey: '808080', orange: 'FFA500', yellow: 'FFFF00', purple: '800080' };
  const short = value.match(/^#([0-9a-f]{3})$/i);
  if (short) return short[1].split('').map((c) => c + c).join('').toUpperCase();
  const long = value.match(/^#([0-9a-f]{6})/i);
  if (long) return long[1].toUpperCase();
  const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase();
  return named[value.toLowerCase()];
};

function applyStyle(base: Run, style = ''): Run {
  const next = { ...base };
  for (const part of style.split(';')) {
    const [key, ...rest] = part.split(':');
    const value = rest.join(':').trim();
    if (key.trim() === 'color') next.color = hex(value) || next.color;
    else if (key.trim() === 'background-color') next.shade = hex(value) || next.shade;
    else if (key.trim() === 'font-size') { const n = parseFloat(value); next.size = Math.round(/pt$/i.test(value) ? n * 2 : n * 1.5); }
    else if (key.trim() === 'font-family') next.font = value.split(',')[0].replace(/['"]/g, '').trim();
    else if (key.trim() === 'font-weight') next.bold = value === 'bold' || Number(value) >= 600 || (next.bold && value !== 'normal');
    else if (key.trim() === 'font-style') next.italics = value === 'italic';
    else if (key.trim() === 'text-decoration') { if (/underline/.test(value)) next.underline = true; if (/line-through/.test(value)) next.strike = true; }
  }
  return next;
}

const run = (text: string, style: Run, extra: { break?: number } = {}) => new TextRun({
  text, bold: style.bold, italics: style.italics, underline: style.underline ? {} : undefined, strike: style.strike, color: style.color,
  size: style.size, font: style.font, shading: style.shade ? { type: ShadingType.CLEAR, fill: style.shade, color: 'auto' } : undefined, ...extra,
});

const aligns: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = { left: AlignmentType.LEFT, right: AlignmentType.RIGHT, center: AlignmentType.CENTER, justify: AlignmentType.JUSTIFIED };
const headings = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3 } as const;
const blockTags = new Set(['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'table', 'hr', 'blockquote']);
const styleOf = (node: Clean, key: string) => ('tag' in node ? node.attrs.style?.match(new RegExp(`(?:^|;\\s*)${key}:\\s*([^;]+)`))?.[1] : undefined);

type Block = Paragraph | Table;
type El = Extract<Clean, { tag: string }>;

const styled = (node: El, current: Run) => applyStyle({ ...current, ...(node.tag === 'strong' ? { bold: true } : node.tag === 'em' ? { italics: true } : node.tag === 'u' ? { underline: true } : node.tag === 's' ? { strike: true } : {}) }, node.attrs.style);
/** Formatting wrappers can hold blocks (the editor can insert a table inside bold text); those must be laid out as blocks, not dropped. */
const holdsBlock = (node: Clean): boolean => 'tag' in node && node.kids.some((kid) => 'tag' in kid && (blockTags.has(kid.tag) || holdsBlock(kid)));

function blocksOf(nodes: Clean[], style: Run, out: Block[], list?: { ordered: boolean; level: number }, align?: string, heading?: keyof typeof headings, quote = false) {
  let runs: Inline[] = [];
  const flush = (keep = false) => {
    const trimmed = [...runs];
    if (!trimmed.length && !keep) return;
    out.push(new Paragraph({
      children: trimmed, heading: heading ? headings[heading] : undefined, alignment: align ? aligns[align] : undefined,
      ...(list ? list.ordered ? { numbering: { reference: 'numbered', level: Math.min(list.level, 4) } } : { bullet: { level: Math.min(list.level, 4) } } : {}),
      ...(quote ? { indent: { left: 540 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'CBD5E1', space: 8 } } } : {}),
      spacing: { after: 120 },
    }));
    runs = [];
  };
  const inline = (list: Clean[], current: Run, href?: string) => {
    for (const node of list) {
      if ('text' in node) {
        const text = node.text.replace(/[\s ]+/g, ' ');
        if (!text || (!runs.length && text === ' ')) continue;
        const piece = run(text, href ? { ...current, color: current.color || '2563EB', underline: true } : current);
        runs.push(href ? new ExternalHyperlink({ link: href, children: [piece] }) : piece);
      } else if (node.tag === 'br') runs.push(run('', current, { break: 1 }));
      else if (!blockTags.has(node.tag)) {
        inline(node.kids, styled(node, current), node.tag === 'a' ? node.attrs.href : href);
      }
    }
  };
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if ('text' in node || (!blockTags.has(node.tag) && !holdsBlock(node))) { inline([node], style); continue; }
    flush();
    if (!blockTags.has(node.tag)) { blocksOf(node.kids, styled(node, style), out, list, align, heading, quote); continue; }
    const next = applyStyle(style, node.attrs.style);
    const nodeAlign = styleOf(node, 'text-align') || align;
    if (node.tag === 'hr') out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '94A3B8', space: 1 } }, spacing: { after: 120 } }));
    else if (node.tag === 'ul' || node.tag === 'ol') {
      for (const item of node.kids) {
        if ('text' in item) continue;
        const nested = item.kids.filter((kid) => 'tag' in kid && (kid.tag === 'ul' || kid.tag === 'ol'));
        const direct = item.kids.filter((kid) => !nested.includes(kid));
        blocksOf(direct, next, out, { ordered: node.tag === 'ol', level: (list?.level ?? -1) + 1 }, nodeAlign);
        if (nested.length) blocksOf(nested, next, out, { ordered: node.tag === 'ol', level: (list?.level ?? -1) + 1 }, nodeAlign);
      }
    } else if (node.tag === 'li') blocksOf(node.kids, next, out, list || { ordered: false, level: 0 }, nodeAlign);
    else if (node.tag === 'table') out.push(tableOf(node, next));
    else if (node.tag === 'h1' || node.tag === 'h2' || node.tag === 'h3') blocksOf(node.kids, { ...next, bold: true }, out, undefined, nodeAlign, node.tag);
    else if (node.tag === 'blockquote') blocksOf(node.kids, next, out, undefined, nodeAlign, undefined, true);
    else blocksOf(node.kids, next, out, list, nodeAlign, heading, quote);
  }
  flush();
}

function tableOf(node: Extract<Clean, { tag: string }>, style: Run): Table {
  const rows: Extract<Clean, { tag: string }>[] = [];
  const collect = (list: Clean[]) => list.forEach((kid) => { if ('tag' in kid) { if (kid.tag === 'tr') rows.push(kid); else collect(kid.kids); } });
  collect(node.kids);
  const cell = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map((row) => new TableRow({
      children: row.kids.filter((kid): kid is Extract<Clean, { tag: string }> => 'tag' in kid && (kid.tag === 'td' || kid.tag === 'th')).map((kid) => {
        const content: Block[] = [];
        blocksOf(kid.kids, kid.tag === 'th' ? { ...style, bold: true } : style, content);
        return new TableCell({
          children: content.length ? content.filter((item): item is Paragraph => item instanceof Paragraph) : [new Paragraph('')],
          columnSpan: kid.attrs.colspan ? Number(kid.attrs.colspan) : undefined, rowSpan: kid.attrs.rowspan ? Number(kid.attrs.rowspan) : undefined,
          margins: { top: 60, bottom: 60, left: 100, right: 100 },
          borders: { top: cell, bottom: cell, left: cell, right: cell },
          shading: styleOf(kid, 'background-color') && hex(styleOf(kid, 'background-color')!) ? { type: ShadingType.CLEAR, fill: hex(styleOf(kid, 'background-color')!)!, color: 'auto' } : kid.tag === 'th' ? { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' } : undefined,
        });
      }),
    })),
  });
}

export async function docxFromClean(nodes: Clean[], title: string): Promise<Buffer> {
  const children: Block[] = [];
  blocksOf(nodes, { size: 22, font: 'Calibri' }, children);
  if (!children.length) children.push(new Paragraph(''));
  const levels = [0, 1, 2, 3, 4].map((level) => ({ level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 } } } }));
  const doc = new Document({
    title, creator: 'DVC editor', numbering: { config: [{ reference: 'numbered', levels }] },
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22 } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 36, bold: true, color: '0F172A' }, paragraph: { spacing: { before: 240, after: 120 } } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, bold: true, color: '6050D0' }, paragraph: { spacing: { before: 200, after: 100 } } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 24, bold: true, color: '334155' }, paragraph: { spacing: { before: 160, after: 80 } } },
      ],
    },
    sections: [{ children }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
