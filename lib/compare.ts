import { diffLines } from 'diff';

/** Pure comparison helpers shared by the server action and tests. Ported from the HR portal's comparison service. */

export type Word = { text: string; changed?: boolean };
export type PointType = 'added' | 'removed' | 'modified' | 'unchanged';
export type PointDiff = {
  id: string; pointNumber: string; title: string; type: PointType;
  oldText: string; newText: string; oldWords: Word[]; newWords: Word[]; summary: string;
};
export type Row = {
  left: { n: number; text: string; kind: 'same' | 'removed' | 'modified' } | null;
  right: { n: number; text: string; kind: 'same' | 'added' | 'modified' } | null;
};
export type Comparison = {
  points: PointDiff[]; rows: Row[];
  stats: { additions: number; removals: number; modifications: number; similarity: number };
};

const norm = (token: string) => token.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Words that appear on only one side are flagged; whitespace tokens are kept so text re-renders as written. */
export function diffWords(before: string, after: string) {
  const oldTokens = before.trim().split(/(\s+)/).filter(Boolean);
  const newTokens = after.trim().split(/(\s+)/).filter(Boolean);
  const oldSet = new Set(oldTokens.map(norm).filter(Boolean));
  const newSet = new Set(newTokens.map(norm).filter(Boolean));
  return {
    oldWords: oldTokens.map((text): Word => ({ text, changed: Boolean(norm(text) && !newSet.has(norm(text))) })),
    newWords: newTokens.map((text): Word => ({ text, changed: Boolean(norm(text) && !oldSet.has(norm(text))) })),
  };
}

function plain(raw: string) {
  return raw
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/\r\n?/g, '\n').trim();
}

type Block = { label: string; title: string; content: string };

/** Split into numbered points: blank-line paragraphs, then "1. Purpose", "Section 2", "Clause 3" style markers. */
function blocks(text: string): Block[] {
  const paragraphs = plain(text).split(/\n\s*\n+|\n(?=\s*(?:#+\s|\d+[.)]\s|(?:Point|Section|Clause|Article)\s+\d+))/i)
    .map((part) => part.trim()).filter((part) => part.replace(/[\s ​]+/g, '').length > 0);
  return paragraphs.map((content, index) => {
    const first = content.split('\n')[0].trim();
    const marker = first.match(/^(?:Point\s+\d+|Section\s+\d+|Clause\s+\d+|Article\s+\d+|\d+[.)]|#+)\s*(.*)/i);
    const title = (marker?.[1] || first).replace(/^#+\s*/, '').slice(0, 60).trim() || content.slice(0, 50).trim();
    return { label: marker ? marker[0].trim().slice(0, 25) : `Point ${index + 1}`, title, content };
  });
}

const clip = (value: string, max = 130) => (value.length > max ? `${value.slice(0, max)}...` : value);

function describe(type: PointType, title: string, oldWords: Word[], newWords: Word[]) {
  if (type === 'unchanged') return 'Point remains unchanged from the earlier version.';
  if (type === 'added') return `New point "${title}" introduced in this revision.`;
  if (type === 'removed') return `Point "${title}" was removed from the earlier version.`;
  const added = newWords.filter((word) => word.changed).map((word) => word.text).join(' ').trim();
  const removed = oldWords.filter((word) => word.changed).map((word) => word.text).join(' ').trim();
  if (added && removed) return `Previously: "${clip(removed)}", now: "${clip(added)}".`;
  if (added) return `Previously absent; now includes: "${clip(added)}".`;
  if (removed) return `Previously: "${clip(removed)}", now removed.`;
  return `Point "${title}" was reworded.`;
}

export function pointDiffs(before: string, after: string): PointDiff[] {
  const oldBlocks = blocks(before);
  const newBlocks = blocks(after);
  const usedOld = new Set<number>();
  const pairs = new Map<number, number>();
  newBlocks.forEach((block, index) => {
    const found = oldBlocks.findIndex((old, i) => !usedOld.has(i) && old.title.toLowerCase() === block.title.toLowerCase());
    if (found !== -1) { usedOld.add(found); pairs.set(index, found); }
  });
  // A retitled point still counts as the same point when most of its words survive; otherwise it is a removal plus an addition.
  const words = (value: string) => new Set(value.split(/\s+/).map(norm).filter(Boolean));
  const overlap = (a: string, b: string) => {
    const left = words(a); const right = words(b);
    const shared = [...left].filter((word) => right.has(word)).length;
    return shared / Math.max(1, left.size + right.size - shared);
  };
  newBlocks.forEach((block, index) => {
    if (pairs.has(index)) return;
    let best = -1; let score = 0.4;
    oldBlocks.forEach((old, i) => { const value = usedOld.has(i) ? 0 : overlap(old.content, block.content); if (value >= score) { best = i; score = value; } });
    if (best !== -1) { usedOld.add(best); pairs.set(index, best); }
  });

  const out: PointDiff[] = newBlocks.map((block, index) => {
    const at = pairs.get(index);
    if (at === undefined) {
      const { newWords } = diffWords('', block.content);
      return { id: `add-${index}`, pointNumber: block.label, title: block.title, type: 'added', oldText: '(This point did not exist in the earlier version)',
        newText: block.content, oldWords: [], newWords, summary: describe('added', block.title, [], newWords) };
    }
    const old = oldBlocks[at];
    const type: PointType = old.content.trim() === block.content.trim() ? 'unchanged' : 'modified';
    const { oldWords, newWords } = diffWords(old.content, block.content);
    return { id: `pt-${index}-${at}`, pointNumber: block.label, title: block.title, type, oldText: old.content, newText: block.content,
      oldWords, newWords, summary: describe(type, block.title, oldWords, newWords) };
  });
  oldBlocks.forEach((old, index) => {
    if (usedOld.has(index)) return;
    const { oldWords } = diffWords(old.content, '');
    out.push({ id: `rem-${index}`, pointNumber: old.label, title: old.title, type: 'removed', oldText: old.content,
      newText: '(This point was removed in the new revision)', oldWords, newWords: [], summary: describe('removed', old.title, oldWords, []) });
  });
  return out;
}

/** Line-aligned rows: a removed run followed by an added run is shown as modified pairs. */
export function sideBySide(before: string, after: string): Row[] | null {
  const changes = diffLines(before, after, { timeout: 1200 });
  if (!changes) return null;
  const rows: Row[] = [];
  let left = 0;
  let right = 0;
  const lines = (value: string) => value.replace(/\n$/, '').split('\n');
  for (let index = 0; index < changes.length; index++) {
    const part = changes[index];
    if (!part.added && !part.removed) {
      lines(part.value).forEach((text) => rows.push({ left: { n: ++left, text, kind: 'same' }, right: { n: ++right, text, kind: 'same' } }));
    } else if (part.removed && changes[index + 1]?.added) {
      const gone = lines(part.value);
      const came = lines(changes[++index].value);
      for (let i = 0; i < Math.max(gone.length, came.length); i++) {
        rows.push({
          left: i < gone.length ? { n: ++left, text: gone[i], kind: i < came.length ? 'modified' : 'removed' } : null,
          right: i < came.length ? { n: ++right, text: came[i], kind: i < gone.length ? 'modified' : 'added' } : null,
        });
      }
    } else if (part.removed) {
      lines(part.value).forEach((text) => rows.push({ left: { n: ++left, text, kind: 'removed' }, right: null }));
    } else {
      lines(part.value).forEach((text) => rows.push({ left: null, right: { n: ++right, text, kind: 'added' } }));
    }
  }
  return rows;
}

export function compareTexts(before: string, after: string): Comparison | null {
  const rows = sideBySide(before, after);
  if (!rows) return null;
  const same = rows.filter((row) => row.left?.kind === 'same').length;
  const additions = rows.filter((row) => row.right?.kind === 'added').length;
  const removals = rows.filter((row) => row.left?.kind === 'removed').length;
  const modifications = rows.filter((row) => row.left?.kind === 'modified').length;
  const total = same + additions + removals + modifications;
  return { points: pointDiffs(before, after), rows, stats: { additions, removals, modifications, similarity: total ? Math.round((same / total) * 100) : 100 } };
}
