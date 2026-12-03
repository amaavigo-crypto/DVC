/** A role is identified by its slug: one of the built-in slugs below, or `custom-…` for a role a company created. */
export type Role = string;

export const permissions = [
  'doc.create', 'doc.review', 'doc.publish', 'doc.archive', 'doc.comment', 'doc.acknowledge', 'doc.suggest', 'suggestion.review',
  'compliance.remind', 'compliance.signoff', 'audit.view', 'users.manage', 'departments.manage', 'roles.manage',
] as const;
export type Permission = typeof permissions[number];

export const permissionLabels: Record<Permission, { group: string; label: string }> = {
  'doc.create': { group: 'Documents', label: 'Create documents and add versions' },
  'doc.review': { group: 'Documents', label: 'Review versions (approve, send back, reject)' },
  'doc.publish': { group: 'Documents', label: 'Publish, withdraw and expire versions' },
  'doc.archive': { group: 'Documents', label: 'Archive and restore documents, edit anyone\'s documents' },
  'doc.comment': { group: 'Documents', label: 'Comment on versions' },
  'doc.acknowledge': { group: 'Documents', label: 'Acknowledge published documents' },
  'doc.suggest': { group: 'Documents', label: 'Suggest policy changes' },
  'suggestion.review': { group: 'Documents', label: 'Accept or decline suggestions' },
  'compliance.remind': { group: 'Compliance', label: 'Send acknowledgement reminders' },
  'compliance.signoff': { group: 'Compliance', label: 'Record offline acknowledgements for others' },
  'audit.view': { group: 'Compliance', label: 'View the audit trail' },
  'users.manage': { group: 'Administration', label: 'Invite and manage users' },
  'departments.manage': { group: 'Administration', label: 'Manage departments' },
  'roles.manage': { group: 'Administration', label: 'Create and edit roles' },
};

export interface RoleDef { _id: string; companyId: string | null; slug: Role; name: string; description: string; permissions: Permission[]; system: boolean; /** Full access, whatever the list says. Only the Company Admin role. */ isAdmin?: boolean }

const base: Permission[] = ['doc.acknowledge', 'doc.suggest'];
const builtin = (slug: string, name: string, description: string, grants: Permission[]): RoleDef =>
  ({ _id: slug, companyId: null, slug, name, description, permissions: grants, system: true, ...(slug === 'admin' ? { isAdmin: true } : {}) });
/** The five built-in roles every company starts with. A company can edit all of them except Company Admin, which always holds every permission. */
export const defaultRoles: RoleDef[] = [
  builtin('admin', 'Company Admin', 'Everything, including users, departments and roles.', [...permissions]),
  builtin('author', 'Author', 'Creates documents and versions.', [...base, 'doc.create', 'doc.comment']),
  builtin('reviewer', 'Reviewer', 'Reviews versions and handles suggestions.', [...base, 'doc.review', 'doc.comment', 'suggestion.review']),
  builtin('publisher', 'Publisher', 'Publishes approved versions and chases acknowledgements.', [...base, 'doc.publish', 'doc.comment', 'suggestion.review', 'compliance.remind']),
  builtin('reader', 'Reader', 'Reads and acknowledges published documents.', base),
];
export const roleSlugs = defaultRoles.map((role) => role.slug);

export function permissionsFor(slugs: readonly Role[], defs: readonly RoleDef[] = defaultRoles, extra: readonly Permission[] = []): Permission[] {
  const held = new Set<Permission>(extra);
  for (const slug of slugs) {
    const def = defs.find((item) => item.slug === slug);
    if (def?.isAdmin) return [...permissions];
    def?.permissions.forEach((permission) => held.add(permission));
  }
  return permissions.filter((permission) => held.has(permission));
}
export function withPermissions<T extends Person>(person: T, defs: readonly RoleDef[] = defaultRoles): T {
  return { ...person, permissions: person.platform ? [] : permissionsFor(person.roles, defs, person.extraPermissions) };
}
export const categories = ['Policy', 'SOP', 'Form', 'Template', 'Manual', 'Notice', 'Checklist', 'Offer Letter', 'Appointment Letter', 'Employee Document', 'Training Material', 'Other'] as const;

export interface CompanyProfile { legalName?: string; address?: string; city?: string; country?: string; phone?: string; email?: string; website?: string }
export interface Company { _id: string; name: string; active: boolean; createdAt: string; profile?: CompanyProfile }
export interface Person { _id: string; name: string; email: string; platform: boolean; companyId: string | null; roles: Role[]; departmentId: string | null; active: boolean; /** Shown in People and used on the org chart. */ employeeCode?: string; /** Id of the person this one reports to. */ reportsTo?: string | null; /** Permissions granted to this person on top of their roles. */ extraPermissions?: Permission[]; /** Worked out from roles when the record is loaded; never stored. */ permissions?: Permission[] }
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
  summary: string; reviewNote?: string; reviewerId?: string; reviewedAt?: string; publishedAt?: string; publishedBy?: string;
  /** True once a controlled copy with a company header and footer was generated at publication (PDF and Word files). */
  stamped?: boolean;
  /** True when the version was written in the built-in editor, so its HTML is kept for editing as a new revision. */
  editable?: boolean;
}
export interface Acknowledgement { _id: string; companyId: string; documentId: string; versionId: string; userId: string; at: string; recordedBy?: string }
export interface Comment { anchor?: { quote: string; prefix: string; suffix: string }; _id: string; companyId: string; documentId: string; versionId: string; authorId: string; authorName: string; body: string; at: string; resolved: boolean; resolvedBy?: string }
export interface AuditEvent { _id: string; companyId: string | null; actor: string; action: string; target: string; detail: string; at: string }
export const suggestionCategories = {
  IMPROVEMENT: 'Process improvement', CLARITY: 'Clarity & terms', OPERATIONAL: 'Operational',
  TYPO_CORRECTION: 'Correction / outdated', POLICY_CHANGE: 'Policy change', GENERAL: 'General',
} as const;
export type SuggestionCategory = keyof typeof suggestionCategories;
export interface Suggestion { _id: string; category?: SuggestionCategory; companyId: string; documentId: string | null; title: string; body: string; authorId: string; authorName: string; at: string; status: 'OPEN' | 'ACCEPTED' | 'DECLINED'; note?: string }

export const states: Record<Status, string> = {
  DRAFT: 'Draft', IN_REVIEW: 'In review', REVISION_REQUIRED: 'Revision required', REJECTED: 'Rejected',
  APPROVED: 'Approved', PUBLISHED: 'Published', SUPERSEDED: 'Superseded', ARCHIVED: 'Archived',
  WITHDRAWN: 'Withdrawn', EXPIRED: 'Expired',
};

/** True when the person holds at least one of the listed permissions. */
export function can(person: Person, ...required: Permission[]) {
  return !person.platform && person.active && required.some((permission) => person.permissions?.includes(permission));
}

export function audience(person: Person, document: DocumentRecord) {
  return person.active && !person.platform && person.companyId === document.companyId &&
    (!document.departmentId || document.departmentId === person.departmentId);
}

export function seesVersion(person: Person, document: DocumentRecord, version: Version) {
  if (document.companyId !== person.companyId || version.companyId !== document.companyId || version.documentId !== document._id) return false;
  if (document.archived && !can(person, 'doc.archive')) return false;
  if (can(person, 'doc.review', 'doc.publish') || (can(person, 'doc.create') && (document.ownerId === person._id || version.authorId === person._id))) return true;
  return audience(person, document) && version._id === document.publishedId && version.status === 'PUBLISHED';
}

export const workflow = {
  submit: { permission: 'doc.create', from: ['DRAFT', 'REVISION_REQUIRED'], to: 'IN_REVIEW' },
  approve: { permission: 'doc.review', from: ['IN_REVIEW'], to: 'APPROVED' },
  revise: { permission: 'doc.review', from: ['IN_REVIEW'], to: 'REVISION_REQUIRED' },
  reject: { permission: 'doc.review', from: ['IN_REVIEW'], to: 'REJECTED' },
  publish: { permission: 'doc.publish', from: ['APPROVED'], to: 'PUBLISHED' },
  withdraw: { permission: 'doc.publish', from: ['PUBLISHED'], to: 'WITHDRAWN' },
  expire: { permission: 'doc.publish', from: ['PUBLISHED'], to: 'EXPIRED' },
  archiveVersion: { permission: 'doc.archive', from: ['DRAFT', 'REJECTED', 'SUPERSEDED', 'WITHDRAWN', 'EXPIRED'], to: 'ARCHIVED' },
} as const satisfies Record<string, { permission: Permission; from: readonly Status[]; to: Status }>;
export type WorkflowAction = keyof typeof workflow;

export function nextStatus(person: Person, document: DocumentRecord, version: Version, action: WorkflowAction): Status | null {
  const step = workflow[action];
  if (document.archived || !seesVersion(person, document, version) || !can(person, step.permission) ||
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
  people: Person[]; roleDefs: RoleDef[]; departments: Department[]; acknowledgements: Acknowledgement[]; audit: AuditEvent[]; suggestions: Suggestion[]; comments: Comment[];
}
