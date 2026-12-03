/** Text anchors for inline comments: the quoted passage plus a little surrounding text to tell repeats apart. */
export type Anchor = { quote: string; prefix: string; suffix: string };

export const anchorLimits = { quote: 500, context: 80 };
export const anchorable = (fileName: string) => /\.(docx|txt|md)$/i.test(fileName);

export function makeAnchor(full: string, start: number, end: number): Anchor | null {
  const quote = full.slice(start, end);
  if (!quote.trim() || quote.length > anchorLimits.quote) return null;
  return { quote, prefix: full.slice(Math.max(0, start - anchorLimits.context), start), suffix: full.slice(end, end + anchorLimits.context) };
}

const common = (a: string, b: string, fromEnd: boolean) => {
  let n = 0;
  while (n < Math.min(a.length, b.length) && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
};

/** Find where an anchor sits in the current text; null when the passage is gone. Picks the occurrence whose surroundings match best. */
export function locate(full: string, anchor: Anchor): { start: number; end: number } | null {
  if (!anchor.quote) return null;
  let best: { start: number; end: number } | null = null;
  let bestScore = -1;
  for (let at = full.indexOf(anchor.quote); at !== -1; at = full.indexOf(anchor.quote, at + 1)) {
    const end = at + anchor.quote.length;
    const score = common(full.slice(Math.max(0, at - anchorLimits.context), at), anchor.prefix, true) + common(full.slice(end, end + anchorLimits.context), anchor.suffix, false);
    if (score > bestScore) { bestScore = score; best = { start: at, end }; }
  }
  return best;
}

/** Server-side validation of an anchor sent by a client. */
export function cleanAnchor(value: unknown): Anchor | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object') throw new Error('Invalid anchor.');
  const { quote, prefix, suffix } = value as Record<string, unknown>;
  if (typeof quote !== 'string' || typeof prefix !== 'string' || typeof suffix !== 'string') throw new Error('Invalid anchor.');
  if (!quote.trim() || quote.length > anchorLimits.quote || prefix.length > anchorLimits.context || suffix.length > anchorLimits.context) throw new Error('Invalid anchor.');
  return { quote, prefix, suffix };
}
