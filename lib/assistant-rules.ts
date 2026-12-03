/** Pure rules for the Ask DVC assistant: passage search, health and acknowledgement counts, tool access. Tested in tests/assistant-rules.test.ts. */
import { audience, can, type Acknowledgement, type DocumentRecord, type Person, type Version } from './model';

export type ToolAccess = 'all' | 'review' | 'compliance' | 'audit';
export interface ToolDef { name: string; description: string; parameters: Record<string, unknown>; access: ToolAccess; kind: 'read' | 'propose' }

const str = (description: string) => ({ type: 'string', description });
const object = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false });

export const TOOLS: ToolDef[] = [
  { name: 'search_documents', kind: 'read', access: 'all', description: 'Searches the published documents this person may read, by title, code, category and the text of the document. Use for any question about what a company policy says or which document covers a topic. Returns matching passages with the document title and version.', parameters: object({ query: str('Words to look for, such as "notice period" or "travel policy".') }, ['query']) },
  { name: 'get_document', kind: 'read', access: 'all', description: 'Details of one document the person can see: owner, category, status of its versions, effective and review dates and change summaries. Find it by code (for example POL-001) or by part of the title.', parameters: object({ document: str('Document code or part of its title.') }, ['document']) },
  { name: 'get_my_acknowledgements', kind: 'read', access: 'all', description: 'Published documents this person still has to acknowledge, and the ones already acknowledged.', parameters: object() },
  { name: 'get_policy_changes', kind: 'read', access: 'all', description: 'What changed between the latest published version of a document and the version before it, from the change summaries and a comparison of the text.', parameters: object({ document: str('Document code or part of its title.') }, ['document']) },
  { name: 'find_library_files', kind: 'read', access: 'all', description: 'Searches the file Library for files and folders this person can see by name. Reports duplicates.', parameters: object({ query: str('Part of a file or folder name.') }, ['query']) },
  { name: 'get_review_queue', kind: 'read', access: 'review', description: 'Versions waiting for review, with author and how long they have waited.', parameters: object() },
  { name: 'get_document_health', kind: 'read', access: 'review', description: 'Counts of documents with overdue or upcoming review dates, versions stuck in review, drafts and published documents, with the document names.', parameters: object() },
  { name: 'get_acknowledgement_status', kind: 'read', access: 'compliance', description: 'For documents that require acknowledgement: how many people must acknowledge, how many have, and who is still outstanding. Counted by the server.', parameters: object({ document: str('Optional document code or part of its title. Leave empty for all documents.') }) },
  { name: 'get_audit_events', kind: 'read', access: 'audit', description: 'Most recent audit events, optionally filtered by a word such as a document code, person name or action.', parameters: object({ query: str('Optional word to filter by.') }) },
  { name: 'propose_acknowledge', kind: 'propose', access: 'all', description: 'Prepares an acknowledgement of a published document for the person asking. Changes nothing until the person confirms the card.', parameters: object({ document: str('Document code or part of its title.') }, ['document']) },
  { name: 'propose_send_reminder', kind: 'propose', access: 'compliance', description: 'Prepares an email reminder to everyone who has not yet acknowledged a document. Changes nothing until the person confirms the card.', parameters: object({ document: str('Document code or part of its title.') }, ['document']) },
  { name: 'propose_submit_for_review', kind: 'propose', access: 'all', description: 'Prepares sending the person\'s own draft (or revision) to review. Changes nothing until the person confirms the card.', parameters: object({ document: str('Document code or part of its title.') }, ['document']) },
];

export function mayUse(person: Person, tool: ToolDef) {
  switch (tool.access) {
    case 'all': return person.active && !person.platform;
    case 'review': return can(person, 'doc.review', 'doc.publish');
    case 'compliance': return can(person, 'compliance.remind', 'compliance.signoff');
    case 'audit': return can(person, 'audit.view');
  }
}

/** The document the person means: exact code first, then a unique title match. */
export function findDocument<T extends { code: string; title: string }>(docs: readonly T[], query: string): { found?: T; matches: T[] } {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return { matches: [] };
  const exact = docs.filter((doc) => doc.code.toLowerCase() === wanted || doc.title.toLowerCase() === wanted);
  if (exact.length === 1) return { found: exact[0], matches: exact };
  const partial = docs.filter((doc) => doc.title.toLowerCase().includes(wanted) || doc.code.toLowerCase().includes(wanted));
  return { found: partial.length === 1 ? partial[0] : undefined, matches: partial.slice(0, 8) };
}

const words = (value: string) => (value.toLowerCase().match(/[a-z0-9]{2,}/g) || []).filter((word) => !stop.has(word));
const stop = new Set(['the', 'and', 'for', 'are', 'what', 'how', 'our', 'does', 'do', 'is', 'of', 'to', 'in', 'a', 'an', 'my', 'we', 'on', 'it', 'at', 'be', 'or', 'by', 'can', 'who', 'when']);

/** Splits text into passages of about `size` characters on sentence ends where possible. */
export function chunkText(input: string, size = 600): string[] {
  const clean = input.replace(/\s+/g, ' ').trim();
  const chunks: string[] = [];
  let at = 0;
  while (at < clean.length) {
    let end = Math.min(clean.length, at + size);
    if (end < clean.length) { const stop = clean.lastIndexOf('. ', end); if (stop > at + size / 2) end = stop + 1; }
    chunks.push(clean.slice(at, end).trim());
    at = end;
  }
  return chunks.filter(Boolean);
}

export interface Passage { documentId: string; versionId: string; title: string; code: string; version: string; quote: string; score: number }

/** Ranks passages by how many distinct question words they contain, with a bonus for words in the title. Returns the best few. */
export function searchPassages(rows: readonly { documentId: string; versionId: string; title: string; code: string; version: string; text: string }[], query: string, limit = 5): Passage[] {
  const terms = [...new Set(words(query))];
  if (!terms.length) return [];
  const found: Passage[] = [];
  for (const row of rows) {
    const titleWords = new Set(words(`${row.title} ${row.code}`));
    for (const chunk of chunkText(row.text)) {
      const body = new Set(words(chunk));
      const hits = terms.filter((term) => body.has(term)).length;
      if (!hits) continue;
      const score = hits / terms.length + terms.filter((term) => titleWords.has(term)).length * 0.15;
      found.push({ documentId: row.documentId, versionId: row.versionId, title: row.title, code: row.code, version: row.version, quote: chunk.length > 420 ? `${chunk.slice(0, 417)}...` : chunk, score: Math.round(score * 100) / 100 });
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, limit);
}

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

export function summarizeHealth(docs: readonly DocumentRecord[], versions: readonly Version[], today: string) {
  const live = docs.filter((doc) => !doc.archived);
  const byId = new Map(versions.map((version) => [version._id, version]));
  const published = live.map((doc) => ({ doc, version: doc.publishedId ? byId.get(doc.publishedId) : undefined })).filter((row): row is { doc: DocumentRecord; version: Version } => !!row.version);
  const overdue = published.filter(({ version }) => version.reviewDueOn && version.reviewDueOn < today);
  const soon = published.filter(({ version }) => version.reviewDueOn && version.reviewDueOn >= today && daysBetween(today, version.reviewDueOn) <= 30);
  const waiting = versions.filter((version) => version.status === 'IN_REVIEW' && live.some((doc) => doc._id === version.documentId));
  const label = <T extends Record<string, unknown> = Record<string, never>>(doc: DocumentRecord, extra?: T) => ({ code: doc.code, title: doc.title, ...(extra as T) });
  const docOf = (version: Version) => live.find((doc) => doc._id === version.documentId)!;
  return {
    totals: { documents: live.length, published: published.length, inReview: waiting.length, drafts: versions.filter((version) => (version.status === 'DRAFT' || version.status === 'REVISION_REQUIRED') && live.some((doc) => doc._id === version.documentId)).length },
    reviewOverdue: { count: overdue.length, documents: overdue.slice(0, 10).map(({ doc, version }) => label(doc, { reviewDueOn: version.reviewDueOn, daysOverdue: daysBetween(version.reviewDueOn, today) })) },
    reviewDueWithin30Days: { count: soon.length, documents: soon.slice(0, 10).map(({ doc, version }) => label(doc, { reviewDueOn: version.reviewDueOn })) },
    stuckInReviewOver7Days: waiting.filter((version) => daysBetween(version.createdAt.slice(0, 10), today) > 7).slice(0, 10).map((version) => label(docOf(version), { version: version.number, waitingDays: daysBetween(version.createdAt.slice(0, 10), today) })),
  };
}

export function summarizeAcknowledgements(docs: readonly DocumentRecord[], versions: readonly Version[], people: readonly Person[], acks: readonly Acknowledgement[]) {
  const byId = new Map(versions.map((version) => [version._id, version]));
  return docs.filter((doc) => !doc.archived && doc.acknowledge && doc.publishedId && byId.get(doc.publishedId)?.status === 'PUBLISHED').map((doc) => {
    const required = people.filter((person) => !person.platform && audience(person, doc) && can(person, 'doc.acknowledge'));
    const done = new Set(acks.filter((ack) => ack.versionId === doc.publishedId).map((ack) => ack.userId));
    const outstanding = required.filter((person) => !done.has(person._id));
    return { documentId: doc._id, versionId: doc.publishedId!, code: doc.code, title: doc.title, version: byId.get(doc.publishedId!)!.number,
      required: required.length, acknowledged: required.length - outstanding.length, outstanding: outstanding.length,
      outstandingPeople: outstanding.slice(0, 10).map((person) => person.name) };
  });
}

/** Plain text from editor HTML or text files is stored capped, so the index stays small. */
export const maxIndexedChars = 400_000;
