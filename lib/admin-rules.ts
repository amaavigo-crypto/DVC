/** Pure rules for the Administration page: employee codes, reporting lines and CSV import. Tested in tests/admin-rules.test.ts. */

export const maxImportRows = 200;

export function nextEmployeeCode(companyName: string, existing: readonly (string | undefined)[]) {
  const prefix = (companyName.replace(/[^A-Za-z]/g, '').slice(0, 4) || 'EMP').toUpperCase();
  let highest = 0;
  for (const code of existing) {
    const match = code && new RegExp(`^${prefix}(\\d+)$`, 'i').exec(code);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `${prefix}${String(highest + 1).padStart(3, '0')}`;
}

interface Reporting { _id: string; reportsTo?: string | null }

/** True if making `managerId` the manager of `personId` would create a loop (or the person managing themselves). */
export function wouldCycle(people: readonly Reporting[], personId: string, managerId: string) {
  const manager = new Map(people.map((person) => [person._id, person.reportsTo || null]));
  let step: string | null = managerId;
  for (let hops = 0; step && hops <= people.length + 1; hops++) {
    if (step === personId) return true;
    step = manager.get(step) ?? null;
  }
  return false;
}

export interface OrgNode<T> { person: T; reports: OrgNode<T>[] }

/** People with no manager (or whose manager is missing or inactive) become roots. */
export function orgTree<T extends Reporting & { name: string; active: boolean }>(people: readonly T[]): OrgNode<T>[] {
  const active = people.filter((person) => person.active);
  const nodes = new Map(active.map((person) => [person._id, { person, reports: [] as OrgNode<T>[] }]));
  const roots: OrgNode<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.person.reportsTo && node.person.reportsTo !== node.person._id ? nodes.get(node.person.reportsTo) : undefined;
    (parent ?? { reports: roots }).reports.push(node);
  }
  const order = (list: OrgNode<T>[]) => { list.sort((a, b) => a.person.name.localeCompare(b.person.name)); list.forEach((node) => order(node.reports)); };
  order(roots);
  return roots;
}

/** Minimal CSV reader: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF. Blank lines are skipped. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const text = input.replace(/^﻿/, '');
  const end = () => { row.push(cell); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') end();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      end();
      if (row.some((value) => value.trim())) rows.push(row.map((value) => value.trim()));
      row = [];
    } else cell += char;
  }
  end();
  if (row.some((value) => value.trim())) rows.push(row.map((value) => value.trim()));
  return rows;
}

export interface ImportRow { line: number; name: string; email: string; departmentId: string | null; roles: string[]; employeeCode: string }
export interface ImportLookups {
  departments: readonly { _id: string; name: string }[]; roles: readonly { slug: string; name: string }[];
  existingEmails: ReadonlySet<string>; existingCodes: ReadonlySet<string>; defaultRole: string;
}

const column = (header: string) => header.toLowerCase().replace(/[^a-z]/g, '');
const aliases: Record<string, keyof Omit<ImportRow, 'line' | 'departmentId' | 'roles'> | 'department' | 'roles'> = {
  name: 'name', fullname: 'name', email: 'email', emailaddress: 'email', department: 'department', roles: 'roles', role: 'roles',
  employeecode: 'employeeCode', employeeid: 'employeeCode', code: 'employeeCode', id: 'employeeCode',
};

/** Checks every row before anything is created, so the person can fix the whole file in one go. */
export function planImport(csv: string, lookups: ImportLookups): { rows: ImportRow[]; errors: { line: number; message: string }[] } {
  const table = parseCsv(csv);
  const errors: { line: number; message: string }[] = [];
  if (!table.length) return { rows: [], errors: [{ line: 1, message: 'The file is empty.' }] };
  const fields = table[0].map((header) => aliases[column(header)]);
  if (!fields.includes('name') || !fields.includes('email')) return { rows: [], errors: [{ line: 1, message: 'The first row must have Name and Email columns.' }] };
  if (table.length - 1 > maxImportRows) return { rows: [], errors: [{ line: 1, message: `Import at most ${maxImportRows} people at a time.` }] };
  const rows: ImportRow[] = [];
  const emails = new Set<string>();
  const codes = new Set<string>();
  table.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const get = (field: string) => (cells[fields.indexOf(field as never)] || '').trim();
    const problem = (message: string) => errors.push({ line, message });
    const name = get('name');
    const email = get('email').toLowerCase();
    if (!name || name.length > 120) return problem('Name is required (up to 120 characters).');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return problem(`"${get('email')}" is not a valid email address.`);
    if (lookups.existingEmails.has(email)) return problem(`${email} already has an account.`);
    if (emails.has(email)) return problem(`${email} appears more than once in the file.`);
    const departmentName = get('department');
    const department = departmentName ? lookups.departments.find((item) => item.name.toLowerCase() === departmentName.toLowerCase()) : undefined;
    if (departmentName && !department) return problem(`Department "${departmentName}" does not exist.`);
    const wanted = get('roles').split(/[;|]/).map((value) => value.trim()).filter(Boolean);
    const roles: string[] = [];
    for (const label of wanted.length ? wanted : [lookups.defaultRole]) {
      const role = lookups.roles.find((item) => item.slug.toLowerCase() === label.toLowerCase() || item.name.toLowerCase() === label.toLowerCase());
      if (!role) return problem(`Role "${label}" does not exist.`);
      if (!roles.includes(role.slug)) roles.push(role.slug);
    }
    const employeeCode = get('employeeCode');
    if (employeeCode && !/^[A-Za-z0-9._-]{1,20}$/.test(employeeCode)) return problem(`Employee code "${employeeCode}" may only use letters, numbers, dot, dash and underscore.`);
    const key = employeeCode.toLowerCase();
    if (employeeCode && (lookups.existingCodes.has(key) || codes.has(key))) return problem(`Employee code ${employeeCode} is already used.`);
    emails.add(email); if (employeeCode) codes.add(key);
    rows.push({ line, name, email, departmentId: department?._id ?? null, roles, employeeCode });
  });
  return { rows: errors.length ? [] : rows, errors };
}
