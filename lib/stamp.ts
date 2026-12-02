import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface StampDetails { company: string; code: string; title: string; version: string; effectiveOn: string; publishedOn: string }

/** Adds a controlled-copy header and footer to every page of a PDF. The original bytes are never modified. */
export async function stampPdf(source: Buffer, details: StampDetails) {
  const pdf = await PDFDocument.load(source, { ignoreEncryption: false, updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const clean = (value: string) => value.replace(/[^\x20-\x7e]/g, '?');
  const pages = pdf.getPages();
  const grey = rgb(0.38, 0.37, 0.45);
  const purple = rgb(0.35, 0.26, 0.74);
  pages.forEach((page, index) => {
    const { width, height } = page.getSize();
    const margin = 28;
    const head = clean(`${details.company}  |  ${details.code}  |  v${details.version}`);
    page.drawText(head.slice(0, 120), { x: margin, y: height - 20, size: 8, font: bold, color: purple });
    page.drawLine({ start: { x: margin, y: height - 25 }, end: { x: width - margin, y: height - 25 }, thickness: 0.5, color: rgb(0.85, 0.83, 0.92) });
    const foot = clean(`Controlled copy  |  ${details.title.slice(0, 60)}  |  Effective ${details.effectiveOn || details.publishedOn}  |  Published ${details.publishedOn}`);
    page.drawLine({ start: { x: margin, y: 24 }, end: { x: width - margin, y: 24 }, thickness: 0.5, color: rgb(0.85, 0.83, 0.92) });
    page.drawText(foot, { x: margin, y: 12, size: 7, font, color: grey });
    const label = `Page ${index + 1} of ${pages.length}`;
    page.drawText(label, { x: width - margin - font.widthOfTextAtSize(label, 7), y: 12, size: 7, font, color: grey });
  });
  return Buffer.from(await pdf.save());
}
