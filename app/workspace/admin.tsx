'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Building2, History, MapPin, Mail, Network, Plus, Search, Settings2, ShieldCheck, Upload, Users, type LucideIcon } from 'lucide-react';
import { can, permissions, type Company, type Department, type Person, type WorkspaceData } from '@/lib/model';
import { orgTree, type OrgNode } from '@/lib/admin-rules';
import { RolesTab } from './roles';
import { Audit } from './reports';
import type { Act } from './library';
import { dateLabel, Empty, InviteResult, Modal } from './ui';

type Invite = { sent?: boolean; link?: string; unavailable?: boolean };

function AdminForm({ title, submitLabel, close, submit, children }: {
  title: string; submitLabel: string; close: () => void; submit: (values: FormData) => Promise<Invite | void>; children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Invite>();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const response = await submit(values);
      if (response) setResult(response); else close();
    } catch (error) { setError(error instanceof Error ? error.message : 'This action failed.'); }
    finally { setBusy(false); }
  }
  return <Modal title={title} close={() => { if (!busy) close(); }}>
    {result ? <div className="flow"><InviteResult result={result}/><div className="form-actions"><button type="button" className="button primary" onClick={close}>Done</button></div></div> :
    <form className="flow" onSubmit={save}>{children}{error && <div className="error" role="alert">{error}</div>}
    <div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button>
    <button className="button primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button></div></form>}
  </Modal>;
}

export function PlatformPanel({ data, act }: { data: WorkspaceData; act: Act }) {
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<Company | null>(null);
  const companies = data.companies || [];
  return <>
    <div className="page-heading"><div><p className="eyebrow">Platform administration</p><h1>Client companies</h1><p>Create client workspaces and manage access.</p></div>
      <button className="button primary" onClick={() => setAdding(true)}><Plus size={18}/> Add client</button></div>
    <section className="panel">
      {companies.length ? <div className="table-wrap"><table><thead><tr><th>Company</th><th>Access</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        {companies.map((company) => <tr key={company._id}><td><strong>{company.name}</strong></td><td><span className={`badge ${company.active ? 'published' : 'rejected'}`}>{company.active ? 'Active' : 'Suspended'}</span></td>
          <td>{dateLabel(company.createdAt)}</td><td><button className="button secondary" onClick={() => setChanging(company)}>{company.active ? 'Suspend' : 'Reactivate'}</button></td></tr>)}
      </tbody></table></div> : <Empty title="No clients yet">Add a company and invite its first administrator.</Empty>}
    </section>
    {adding && <AdminForm title="Add client" submitLabel="Create client" close={() => setAdding(false)} submit={(form) => act<Invite>('createCompany', Object.fromEntries(form))}>
      <label>Company name<input name="name" required maxLength={120}/></label>
      <label>Administrator name<input name="adminName" required maxLength={120}/></label>
      <label>Administrator email<input name="email" type="email" required maxLength={254}/></label>
    </AdminForm>}
    {changing && <AdminForm title={changing.active ? 'Suspend client' : 'Reactivate client'} submitLabel={changing.active ? 'Suspend client' : 'Reactivate client'}
      close={() => setChanging(null)} submit={async () => { await act('setCompany', { companyId: changing._id, active: !changing.active }); }}>
      <p>{changing.active ? `Suspend access to ${changing.name} for everyone in the company?` : `Restore workspace access for ${changing.name}?`}</p>
    </AdminForm>}
  </>;
}

type Section = 'users' | 'departments' | 'roles' | 'org' | 'company' | 'audit';
type ImportResult = { created: number; errors: { line: number; message: string }[]; failed: { email: string; message: string }[]; links: { email: string; link: string }[] };
const chip = 'rounded-full bg-brand-tint px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink';
const template = 'Name,Email,Department,Roles,Employee code\nAsha Rao,asha@example.com,HR,Author,\nBen Cole,ben@example.com,,Reader,EMP100\n';

function ImportDialog({ close, act }: { close: () => void; act: Act }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = (new FormData(event.currentTarget).get('file') as File | null);
    if (!file?.size) return setError('Choose a CSV file.');
    setBusy(true); setError('');
    try { setResult(await act<ImportResult>('importPeople', { csv: await file.text() })); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The import failed.'); }
    finally { setBusy(false); }
  }
  const download = () => { const url = URL.createObjectURL(new Blob([template], { type: 'text/csv' })); const link = document.createElement('a'); link.href = url; link.download = 'dvc-people-template.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  return <Modal title="Import people from CSV" close={() => { if (!busy) close(); }}>
    {result && !result.errors.length ? <div className="flow">
      <div className="notice">Created {result.created} {result.created === 1 ? 'person' : 'people'}. {result.links.length ? 'Email is not set up, so copy each invitation link below and send it yourself.' : 'Invitations were sent.'}</div>
      {result.failed.length > 0 && <div className="error" role="alert">{result.failed.length} could not be created: {result.failed.map((item) => `${item.email} (${item.message})`).join('; ')}</div>}
      {result.links.length > 0 && <ul className="m-0 max-h-48 list-none space-y-2 overflow-auto p-0 text-xs">{result.links.map((item) => <li key={item.email}><strong>{item.email}</strong><input readOnly value={item.link} onFocus={(event) => event.currentTarget.select()}/></li>)}</ul>}
      <div className="form-actions"><button className="button primary" onClick={close}>Done</button></div>
    </div> : <form className="flow" onSubmit={submit}>
      <p className="text-sm text-gray-600">Columns: <strong>Name, Email</strong> (required), Department, Roles (separate several with ;) and Employee code. Up to 200 people. If any row has a problem, nobody is created.</p>
      <button type="button" className="text-button justify-self-start" onClick={download}>Download a template</button>
      <label className="upload-box">CSV file<input type="file" name="file" accept=".csv,text/csv" required/></label>
      {result?.errors.length ? <div className="error" role="alert"><strong>Fix these rows and try again:</strong><ul className="m-0 mt-1 max-h-40 list-disc overflow-auto pl-5">{result.errors.map((item) => <li key={`${item.line}-${item.message}`}>Row {item.line}: {item.message}</li>)}</ul></div> : null}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Importing…' : 'Import'}</button></div>
    </form>}
  </Modal>;
}

function OrgBranch({ node, data }: { node: OrgNode<Person>; data: WorkspaceData }) {
  const department = data.departments.find((item) => item._id === node.person.departmentId)?.name;
  return <li>
    <div className="my-1.5 inline-flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5">
      <span className="avatar">{node.person.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span>
      <span><strong className="block text-sm text-gray-900">{node.person.name}</strong>
        <small className="text-xs text-gray-500">{[node.person.employeeCode, department, node.person.roles.map((slug) => data.roleDefs.find((role) => role.slug === slug)?.name || slug).join(', ')].filter(Boolean).join(' · ')}</small></span>
    </div>
    {node.reports.length > 0 && <ul className="m-0 ml-5 list-none border-l border-gray-200 pl-5">{node.reports.map((child) => <OrgBranch key={child.person._id} node={child} data={data}/>)}</ul>}
  </li>;
}

function CompanyDetails({ data, act }: { data: WorkspaceData; act: Act }) {
  const company = data.company!;
  const profile = company.profile || {};
  const [state, setState] = useState<{ busy: boolean; error: string; saved: boolean }>({ busy: false, error: '', saved: false });
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setState({ busy: true, error: '', saved: false });
    try { await act('saveCompanyProfile', values); setState({ busy: false, error: '', saved: true }); }
    catch (failure) { setState({ busy: false, error: failure instanceof Error ? failure.message : 'Could not save.', saved: false }); }
  }
  return <section className="panel">
    <form className="flow max-w-2xl p-5" onSubmit={save} onChange={() => state.saved && setState({ ...state, saved: false })}>
      <label>Company name<input name="name" required maxLength={120} defaultValue={company.name}/></label>
      <label>Legal name<input name="legalName" maxLength={160} defaultValue={profile.legalName || ''}/></label>
      <label>Address<textarea name="address" rows={2} maxLength={300} defaultValue={profile.address || ''}/></label>
      <div className="grid gap-4 sm:grid-cols-2"><label>City<input name="city" maxLength={100} defaultValue={profile.city || ''}/></label><label>Country<input name="country" maxLength={100} defaultValue={profile.country || ''}/></label></div>
      <div className="grid gap-4 sm:grid-cols-2"><label>Phone<input name="phone" maxLength={40} defaultValue={profile.phone || ''}/></label><label>Contact email<input name="email" type="email" maxLength={254} defaultValue={profile.email || ''}/></label></div>
      <label>Website<input name="website" type="url" maxLength={200} placeholder="https://" defaultValue={profile.website || ''}/></label>
      {state.error && <div className="error" role="alert">{state.error}</div>}
      {state.saved && <div className="notice" role="status">Company details saved.</div>}
      <div className="form-actions"><button className="button primary" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save details'}</button></div>
    </form>
  </section>;
}

export function CompanyPanel({ data, act }: { data: WorkspaceData; act: Act }) {
  const me = data.person;
  const [panel, setPanel] = useState<'invite' | 'department' | 'import' | null>(null);
  const [editing, setEditing] = useState<Person | null>(null);
  const [inviting, setInviting] = useState<Person | null>(null);
  const [renaming, setRenaming] = useState<Department | null>(null);
  const [removing, setRemoving] = useState<Department | null>(null);
  const [query, setQuery] = useState('');
  const close = () => { setPanel(null); setEditing(null); setInviting(null); setRenaming(null); setRemoving(null); };
  const available = ([
    can(me, 'users.manage') && ['users', 'People', Users], can(me, 'departments.manage') && ['departments', 'Departments', Building2],
    can(me, 'roles.manage') && ['roles', 'Roles & permissions', ShieldCheck], can(me, 'users.manage') && ['org', 'Org chart', Network],
    can(me, 'users.manage') && ['company', 'Company details', MapPin], can(me, 'audit.view') && ['audit', 'Audit trail', History],
  ].filter(Boolean)) as [Section, string, LucideIcon][];
  const [section, setSection] = useState<Section>(available[0]?.[0] || 'roles');
  // Only roles the signed-in person could hold themselves are offered; roles a person already has stay visible.
  const assignable = (person?: Person) => data.roleDefs.filter((role) => person?.roles.includes(role.slug)
    || (role.isAdmin ? permissions : role.permissions).every((permission) => me.permissions?.includes(permission)));
  const roleName = (slug: string) => data.roleDefs.find((role) => role.slug === slug)?.name || slug;
  const people = data.people.filter((person) => !person.platform);
  const fields = (person?: Person) => <>
    {person && <label>Name<input name="name" required maxLength={120} defaultValue={person.name}/></label>}
    <div className="grid gap-4 sm:grid-cols-2">
      <label>Employee code<input name="employeeCode" maxLength={20} placeholder={person ? '' : 'Assigned automatically'} defaultValue={person?.employeeCode || ''}/></label>
      <label>Reports to<select name="reportsTo" defaultValue={person?.reportsTo || ''}><option value="">No one</option>
        {people.filter((item) => item.active && item._id !== person?._id).map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
    </div>
    <label>Department<select name="departmentId" defaultValue={person?.departmentId || ''}>
      <option value="">No department</option>{data.departments.map((dep) => <option value={dep._id} key={dep._id}>{dep.name}</option>)}</select></label>
    <fieldset><legend>Roles</legend><div className="role-grid">{assignable(person).map((role) => <label className="check" key={role.slug}>
      <input type="checkbox" name="roles" value={role.slug} defaultChecked={person ? person.roles.includes(role.slug) : role.slug === 'reader'}/> {role.name}
    </label>)}</div></fieldset>
  </>;
  const shown = people.filter((person) => `${person.name} ${person.email} ${person.employeeCode || ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const count = (department: Department) => people.filter((person) => person.departmentId === department._id).length;
  return <>
    <div className="mb-5 flex w-full max-w-full overflow-x-auto"><div className="inline-flex gap-1 rounded-xl border border-gray-200 bg-white p-1" role="tablist">
      {available.map(([key, label, Icon]) => <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold ${section === key ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}><Icon size={15}/>{label}</button>)}
    </div></div>

    {section === 'users' && can(me, 'users.manage') && <>
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-56 max-w-sm flex-1 items-center gap-2.5 rounded-lg border border-gray-300 bg-white px-3.5 font-normal text-gray-500 focus-within:border-brand-500"><Search size={16}/>
          <input className="w-full border-0 bg-transparent p-0 text-sm text-gray-900 outline-none placeholder:text-gray-500" aria-label="Search people" placeholder="Search people…" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
        <button className="button secondary ml-auto" onClick={() => setPanel('import')}><Upload size={16}/> Import CSV</button>
        <button className="button primary" onClick={() => setPanel('invite')}><Plus size={17}/> Add person</button>
      </div>
      <section className="panel table-wrap">
        {shown.length ? <table><thead><tr><th>Person</th><th>ID</th><th>Department</th><th>Roles</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {shown.map((person) => <tr key={person._id}><td><strong>{person.name}</strong><small>{person.email}</small></td>
            <td className="font-mono text-xs text-gray-600">{person.employeeCode || '—'}</td>
            <td>{data.departments.find((d) => d._id === person.departmentId)?.name || '—'}</td>
            <td><div className="flex flex-wrap gap-1.5">{person.roles.map((slug) => <span key={slug} className={chip}>{roleName(slug)}</span>)}</div></td>
            <td><span className={`badge ${person.active ? 'published' : 'rejected'}`}>{person.active ? 'Active' : 'Suspended'}</span></td>
            <td><div className="inline-actions">
              {person.active && person._id !== me._id && <button className="icon-button" aria-label={`Resend invitation to ${person.name}`} title="Resend invitation" onClick={() => setInviting(person)}><Mail size={17}/></button>}
              {person._id !== me._id && <button className="button secondary" aria-label={`Edit ${person.name}`} onClick={() => setEditing(person)}><Settings2 size={16}/> Edit</button>}
            </div></td></tr>)}
        </tbody></table> : <Empty title="No people match"/>}
      </section>
    </>}

    {section === 'departments' && can(me, 'departments.manage') && <>
      <div className="section-top"><div><h2>Departments</h2><p>Assign people and publish department-specific documents.</p></div>
        <button className="button primary" onClick={() => setPanel('department')}><Plus size={17}/> Add department</button></div>
      <section className="panel table-wrap">{data.departments.length ? <table><thead><tr><th>Department</th><th>People</th><th>Actions</th></tr></thead><tbody>
        {data.departments.map((dep) => <tr key={dep._id}><td><strong>{dep.name}</strong></td><td>{count(dep)}</td>
          <td><div className="inline-actions"><button className="button secondary" onClick={() => setRenaming(dep)}>Rename</button><button className="button secondary text-red-700" onClick={() => setRemoving(dep)}>Delete</button></div></td></tr>)}
      </tbody></table> : <Empty title="No departments yet">Add a department to group people and documents.</Empty>}</section>
    </>}

    {section === 'roles' && can(me, 'roles.manage') && <RolesTab data={data} act={act}/>}

    {section === 'org' && can(me, 'users.manage') && <section className="panel p-5">
      {people.some((person) => person.active && person.reportsTo) ? <ul className="m-0 list-none p-0">{orgTree(people).map((node) => <OrgBranch key={node.person._id} node={node} data={data}/>)}</ul>
        : <Empty title="No reporting lines yet">Open Edit on a person and choose who they report to. The chart builds itself from that.</Empty>}
    </section>}

    {section === 'company' && can(me, 'users.manage') && data.company && <CompanyDetails data={data} act={act}/>}
    {section === 'audit' && can(me, 'audit.view') && <Audit data={data}/>}

    {panel === 'invite' && <AdminForm title="Add a person" submitLabel="Create invitation" close={close}
      submit={(form) => act<Invite>('invitePerson', { ...Object.fromEntries(form), roles: form.getAll('roles') })}>
      <label>Name<input name="name" required maxLength={120}/></label><label>Email<input name="email" type="email" required maxLength={254}/></label>{fields()}
    </AdminForm>}
    {panel === 'import' && <ImportDialog close={close} act={act}/>}
    {panel === 'department' && <AdminForm title="Add department" submitLabel="Add department" close={close}
      submit={async (form) => { await act('addDepartment', Object.fromEntries(form)); }}>
      <label>Department name<input name="name" required maxLength={100}/></label></AdminForm>}
    {renaming && <AdminForm title="Rename department" submitLabel="Save" close={close}
      submit={async (form) => { await act('renameDepartment', { departmentId: renaming._id, name: form.get('name') }); }}>
      <label>Department name<input name="name" required maxLength={100} defaultValue={renaming.name}/></label></AdminForm>}
    {removing && <AdminForm title="Delete department" submitLabel="Delete department" close={close}
      submit={async () => { await act('deleteDepartment', { departmentId: removing._id }); }}>
      <p>Delete {removing.name}? This only works when no people, documents or shared folders use it.</p></AdminForm>}
    {editing && <AdminForm title={`Edit ${editing.name}`} submitLabel="Save changes" close={close}
      submit={async (form) => { await act('changePerson', { ...Object.fromEntries(form), userId: editing._id, roles: form.getAll('roles'), active: form.has('active') }); }}>
      {fields(editing)}<label className="check"><input type="checkbox" name="active" defaultChecked={editing.active}/> Active access</label>
    </AdminForm>}
    {inviting && <AdminForm title="Resend invitation" submitLabel="Send invitation" close={close}
      submit={() => act<Invite>('resendInvite', { userId: inviting._id })}><p>Send password setup instructions to {inviting.email}.</p></AdminForm>}
  </>;
}
