import { inflateRawSync } from 'node:zlib';

const MAX_XML = 4 * 1024 * 1024;

/** Read only the main Word document entry, with a hard limit on decompressed bytes. */
export function wordText(buffer: Buffer) {
  let end = buffer.length - 22;
  const lower = Math.max(0, end - 65_535);
  while (end >= lower && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < lower) throw new Error('Invalid Word archive.');
  let position = buffer.readUInt32LE(end + 16);
  const entries = buffer.readUInt16LE(end + 10);
  for (let index = 0; index < entries && position + 46 <= end; index++) {
    if (buffer.readUInt32LE(position) !== 0x02014b50) break;
    const nameLength = buffer.readUInt16LE(position + 28);
    const name = buffer.toString('utf8', position + 46, position + 46 + nameLength);
    if (name === 'word/document.xml') {
      const size = buffer.readUInt32LE(position + 20);
      const expanded = buffer.readUInt32LE(position + 24);
      const header = buffer.readUInt32LE(position + 42);
      const method = buffer.readUInt16LE(position + 10);
      if (expanded > MAX_XML || (method !== 0 && method !== 8) || header + 30 > buffer.length || buffer.readUInt32LE(header) !== 0x04034b50) break;
      const start = header + 30 + buffer.readUInt16LE(header + 26) + buffer.readUInt16LE(header + 28);
      if (start + size > buffer.length || (method === 0 && size > MAX_XML)) break;
      const raw = buffer.subarray(start, start + size);
      const xml = (method === 8 ? inflateRawSync(raw, { maxOutputLength: MAX_XML }) : raw).toString('utf8');
      return Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g), ([paragraph]) =>
        Array.from(paragraph.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g), ([, word]) => word
          .replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[entity] ?? ''))).join(''))
        .join('\n');
    }
    position += 46 + nameLength + buffer.readUInt16LE(position + 30) + buffer.readUInt16LE(position + 32);
  }
  throw new Error('Word document contents were not found.');
}
