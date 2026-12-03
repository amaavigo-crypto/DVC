import type { DocumentRecord, Suggestion, Version } from './model';

/** Authors are warned this many days before a published version's review date (and on or after it). */
export const reviewWindowDays = 2;
const DAY = 86_400_000;

/** Calendar date in India, as YYYY-MM-DD. Review dates are dates, not instants, and DVC's users work in IST. */
export const istDate = (at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at);

/** Whole days from today to a YYYY-MM-DD review date; negative once it has passed. */
export function daysUntil(reviewDueOn: string, at = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewDueOn)) return null;
  return Math.round((Date.parse(reviewDueOn) - Date.parse(istDate(at))) / DAY);
}

export const dueWithinWindow = (reviewDueOn: string, at = new Date()) => {
  const days = daysUntil(reviewDueOn, at);
  return days !== null && days <= reviewWindowDays;
};

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max).trimEnd()}...` : value);
const day = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'not set');

export function suggestionsDigest(suggestions: Pick<Suggestion, 'title' | 'authorName' | 'body'>[], show = 10) {
  if (!suggestions.length) return 'EMPLOYEE SUGGESTIONS:\nNo open suggestions have been submitted for this document.';
  const lines = suggestions.slice(0, show).map((item, index) => `  ${index + 1}. "${clip(item.title, 120)}"\n     From ${item.authorName}: ${clip(item.body.replace(/\s+/g, ' '), 300)}`);
  const more = suggestions.length > show ? `\n  ...and ${suggestions.length - show} more in DVC.` : '';
  return `EMPLOYEE SUGGESTIONS RECEIVED (${suggestions.length}):\n${lines.join('\n')}${more}`;
}

export function reReviewMessage(input: {
  company: string; doc: Pick<DocumentRecord, 'title' | 'code' | 'category'>; version: Pick<Version, 'number' | 'effectiveOn' | 'reviewDueOn'>;
  daysLeft: number; suggestions: Pick<Suggestion, 'title' | 'authorName' | 'body'>[]; department?: string;
}) {
  const { doc, version, daysLeft } = input;
  const when = daysLeft < 0 ? `was due ${-daysLeft} day${daysLeft === -1 ? '' : 's'} ago` : daysLeft === 0 ? 'is due today' : daysLeft === 1 ? 'is due tomorrow' : `is due in ${daysLeft} days`;
  const subject = `[Action required] Policy re-review ${daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'due today' : `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}: ${doc.title} (${doc.code})`;
  const body = [
    'Hello,', '',
    `The ${input.company ? `${input.company} ` : ''}document "${doc.title}" ${when} for re-review (${day(version.reviewDueOn)}).`, '',
    'DOCUMENT DETAILS:',
    `  Title: ${doc.title}`, `  Code: ${doc.code}`, `  Live version: v${version.number}`, `  Category: ${doc.category}`,
    ...(input.department ? [`  Department: ${input.department}`] : []),
    `  Effective from: ${day(version.effectiveOn)}`, `  Re-review date: ${day(version.reviewDueOn)}`, '',
    '--------------------------------------------------', suggestionsDigest(input.suggestions), '--------------------------------------------------', '',
    'WHAT TO DO:',
    '  1. Review the suggestions above and open the document in DVC.',
    '  2. Upload or edit a new revision (a new review date keeps this document in good standing).',
    '  3. Submit the revision for review.', '',
    'This is an automated reminder from DVC. You will not be reminded again for this review date.',
  ].join('\n');
  return { subject, body };
}
