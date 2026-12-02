export const roles = ['admin', 'author', 'reviewer', 'publisher', 'reader'] as const;
export type Role = typeof roles[number];
export const categories = ['Policy', 'SOP', 'Form', 'Template', 'Manual', 'Notice', 'Checklist', 'Offer Letter', 'Appointment Letter', 'Employee Document', 'Training Material', 'Other'] as const;

export interface Company { _id: string; name: string; active: boolean; createdAt: string }
export interface Person { _id: string; name: string; email: string; platform: boolean; companyId: string | null; roles: Role[]; departmentId: string | null; active: boolean }
export interface Department { _id: string; companyId: string; name: string }
export interface Identity { _id: string; provider: string; subject: string; userId: string }

export type Status = 'DRAFT' | 'IN_REVIEW' | 'REVISION_REQUIRED' | 'REJECTED' | 'APPROVED' | 'PUBLISHED' | 'SUPERSEDED' | 'ARCHIVED' | 'WITHDRAWN' | 'EXPIRED';

export interface DocumentRecord {
  _id: string; companyId: string; code: string; title: string; category: string; description: string;
  departmentId: string | null; ownerId: string; acknowledge: boolean; createdAt: string;
  publishedId: string | null; latestId: string; archived: boolean; nextRevision: number;
}
export interface Version {
  _id: string; companyId: string; documentId: string; number: string; sequence: number;
  status: Status; fileName: string; size: number; mime: string; sha256: string;
  authorId: string; createdAt: string; effectiveOn: string; reviewDueOn: string;
  summary: string; reviewNote?: string; reviewerId?: string; publishedAt?: string; publishedBy?: string;
  /** True once a controlled copy with a company header and footer was generated at publication (PDF files). */
  stamped?: boolean;
}
export interface Acknowledgement { _id: string; companyId: string; documentId: string; versionId: string; userId: string; at: string; recordedBy?: string }
export interface Comment { _id: string; companyId: string; documentId: string; versionId: string; authorId: string; authorName: string; body: string; at: string; resolved: boolean; resolvedBy?: string }
export interface AuditEvent { _id: string; companyId: string | null; actor: string; action: string; target: string; detail: string; at: string }
export interface Suggestion { _id: string; companyId: string; documentId: string | null; title: string; body: string; authorId: string; authorName: string; at: string; status: 'OPEN' | 'ACCEPTED' | 'DECLINED'; note?: string }

export const states: Record<Status, string> = {
  DRAFT: 'Draft', IN_REVIEW: 'In review', REVISION_REQUIRED: 'Revision required', REJECTED: 'Rejected',
  APPROVED: 'Approved', PUBLISHED: 'Published', SUPERSEDED: 'Superseded', ARCHIVED: 'Archived',
  WITHDRAWN: 'Withdrawn', EXPIRED: 'Expired',
};

export function has(person: Person, ...required: Role[]) {
  return !person.platform && person.active && (person.roles.includes('admin') || required.some((role) => person.roles.includes(role)));
}

export function audience(person: Person, document: DocumentRecord) {
  return person.active && !person.platform && person.companyId === document.companyId &&
    (!document.departmentId || document.departmentId === person.departmentId);
}

export function seesVersion(person: Person, document: DocumentRecord, version: Version) {
  if (document.companyId !== person.companyId || version.companyId !== document.companyId || version.documentId !== document._id) return false;
  if (document.archived && !has(person, 'admin')) return false;
  if (has(person, 'reviewer', 'publisher') || (has(person, 'author') && (document.ownerId === person._id || version.authorId === person._id))) return true;
  return audience(person, document) && version._id === document.publishedId && version.status === 'PUBLISHED';
}

export const workflow = {
  submit: { role: 'author', from: ['DRAFT', 'REVISION_REQUIRED'], to: 'IN_REVIEW' },
  approve: { role: 'reviewer', from: ['IN_REVIEW'], to: 'APPROVED' },
  revise: { role: 'reviewer', from: ['IN_REVIEW'], to: 'REVISION_REQUIRED' },
  reject: { role: 'reviewer', from: ['IN_REVIEW'], to: 'REJECTED' },
  publish: { role: 'publisher', from: ['APPROVED'], to: 'PUBLISHED' },
  withdraw: { role: 'publisher', from: ['PUBLISHED'], to: 'WITHDRAWN' },
  expire: { role: 'publisher', from: ['PUBLISHED'], to: 'EXPIRED' },
  archiveVersion: { role: 'admin', from: ['DRAFT', 'REJECTED', 'SUPERSEDED', 'WITHDRAWN', 'EXPIRED'], to: 'ARCHIVED' },
} as const satisfies Record<string, { role: Role; from: readonly Status[]; to: Status }>;
export type WorkflowAction = keyof typeof workflow;

export function nextStatus(person: Person, document: DocumentRecord, version: Version, action: WorkflowAction): Status | null {
  const step = workflow[action];
  if (document.archived || !seesVersion(person, document, version) || !has(person, step.role) ||
      !(step.from as readonly Status[]).includes(version.status)) return null;
  return step.to;
}

export function incrementVersion(previous: string | undefined, kind: 'minor' | 'major') {
  if (!previous) return '1.0';
  const [major, minor] = previous.split('.').map(Number);
  return kind === 'major' ? `${major + 1}.0` : `${major}.${minor + 1}`;
}

export interface WorkspaceData {
  person: Person; company?: Company; companies?: Company[]; documents: DocumentRecord[]; versions: Version[];
  people: Person[]; departments: Department[]; acknowledgements: Acknowledgement[]; audit: AuditEvent[]; suggestions: Suggestion[]; comments: Comment[];
}
