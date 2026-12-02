/**
 * "Needs attention": everything waiting for one person in Document Version Control, in one list. Pure code (no database, no network),
 * tested in tests/attention.test.ts. api/_lib/attentionApi.ts gathers each module's own answer as the signed-in person and
 * passes it through the builders below, so who-sees-what stays decided by each module.
 *
 * The list is live: an item is there while the work is waiting and gone when it is done. Nothing can be dismissed by hand.
 */
const cleanText = (v: unknown, max = 200): string => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Where "Open" takes the person: a tab of Document Version Control. */
export interface WidgetTarget {
  module: 'document-version-control';
  docTab?: 'employee' | 'creator' | 'reviewer' | 'compliance';
}

export type AttentionModule = 'documents';
export const MODULE_LABEL: Record<AttentionModule, string> = { documents: 'Documents' };
export const MAX_PER_MODULE = 10;

export interface AttentionItem {
  id: string; module: AttentionModule; title: string; detail?: string; waitingDays?: number; urgent?: boolean; target: WidgetTarget;
}
export interface AttentionGroup { module: AttentionModule; label: string; count: number; items: AttentionItem[]; more: number }
export interface AttentionResult { total: number; groups: AttentionGroup[]; partial: boolean }

const item = (module: AttentionModule, id: string, title: string, target: WidgetTarget, extra: Partial<AttentionItem> = {}): AttentionItem =>
  ({ id: `${module}:${id}`, module, title: cleanText(title, 160), target, ...extra });

// ------------------------------------------------------------------ documents

export function ackItems(acks: any): AttentionItem[] {
  const list: any[] = Array.isArray(acks?.active?.items) ? acks.active.items : [];
  const total = Number(acks?.active?.count ?? list.length);
  const to: WidgetTarget = { module: 'document-version-control', docTab: 'employee' };
  const out = list.map((a, i) => item('documents', `a:${a.documentId || i}:${a.versionNumber}`, `Acknowledge ${a.title}`, to, { detail: a.versionNumber ? `Version ${a.versionNumber}` : undefined }));
  // The route lists a few; the rest still count.
  for (let i = list.length; i < total; i++) out.push(item('documents', `a:more:${i}`, 'Another policy to acknowledge', to));
  return out;
}

export function reviewItems(queue: any): AttentionItem[] {
  const to: WidgetTarget = { module: 'document-version-control', docTab: 'reviewer' };
  const wait: any[] = Array.isArray(queue?.items) ? queue.items : [];
  const back: any[] = Array.isArray(queue?.sentBack) ? queue.sentBack : [];
  return [
    ...wait.map((v) => item('documents', `v:${v.documentCode}:${v.version}`, `Review ${v.document} v${v.version}`, to, { detail: v.createdBy ? `From ${v.createdBy}` : undefined, waitingDays: v.createdDaysAgo ?? undefined })),
    ...back.map((v) => item('documents', `b:${v.documentCode}:${v.version}`, `Revise ${v.document} v${v.version}`, { module: 'document-version-control', docTab: 'creator' }, { detail: 'Sent back for changes', waitingDays: v.createdDaysAgo ?? undefined })),
  ];
}

// ------------------------------------------------------------------ putting it together

const byUrgency = (a: AttentionItem, b: AttentionItem) =>
  Number(!!b.urgent) - Number(!!a.urgent) || (b.waitingDays ?? -1) - (a.waitingDays ?? -1) || a.title.localeCompare(b.title);

export function assemble(items: AttentionItem[], partial = false): AttentionResult {
  const seen = new Set<string>();
  const unique = items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
  const by = new Map<AttentionModule, AttentionItem[]>();
  for (const i of unique) by.set(i.module, [...(by.get(i.module) || []), i]);
  const groups: AttentionGroup[] = [...by.entries()].map(([module, list]) => {
    const sorted = list.sort(byUrgency);
    return { module, label: MODULE_LABEL[module], count: sorted.length, items: sorted.slice(0, MAX_PER_MODULE), more: Math.max(0, sorted.length - MAX_PER_MODULE) };
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return { total: unique.length, groups, partial };
}
