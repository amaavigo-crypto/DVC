'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Plus, Settings2 } from 'lucide-react';
import { can, permissions, type Company, type Person, type WorkspaceData } from '@/lib/model';
import { RolesTab } from './roles';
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

export function CompanyPanel({ data, act }: { data: WorkspaceData; act: Act }) {
  const [panel, setPanel] = useState<'invite' | 'department' | null>(null);
  const [editing, setEditing] = useState<Person | null>(null);
  const [inviting, setInviting] = useState<Person | null>(null);
  const close = () => { setPanel(null); setEditing(null); setInviting(null); };
  const me = data.person;
  const [section, setSection] = useState<'users' | 'departments' | 'roles'>(can(me, 'users.manage') ? 'users' : can(me, 'departments.manage') ? 'departments' : 'roles');
  // Only roles the signed-in person could hold themselves are offered; roles a person already has stay visible.
  const assignable = (person?: Person) => data.roleDefs.filter((role) => person?.roles.includes(role.slug)
    || (role.isAdmin ? permissions : role.permissions).every((permission) => me.permissions?.includes(permission)));
  const roleName = (slug: string) => data.roleDefs.find((role) => role.slug === slug)?.name || slug;
  const sections = [can(me, 'users.manage') && ['users', 'Users'], can(me, 'departments.manage') && ['departments', 'Departments'], can(me, 'roles.manage') && ['roles', 'Roles & permissions']]
    .filter(Boolean) as [typeof section, string][];
  const accessFields = (person?: Person) => <>
    <label>Department<select name="departmentId" defaultValue={person?.departmentId || ''}>
      <option value="">No department</option>{data.departments.map((dep) => <option value={dep._id} key={dep._id}>{dep.name}</option>)}</select></label>
    <fieldset><legend>Roles</legend><div className="role-grid">{assignable(person).map((role) => <label className="check" key={role.slug}>
      <input type="checkbox" name="roles" value={role.slug} defaultChecked={person ? person.roles.includes(role.slug) : role.slug === 'reader'}/> {role.name}
    </label>)}</div></fieldset>
  </>;
  return <>
    <div className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-bold" role="tablist">
      {sections.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}
        className={`rounded-lg px-3 py-1.5 ${section === key ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{label}</button>)}
    </div>
    {section === 'users' && can(me, 'users.manage') && <>
    <div className="section-top"><div><h2>Users</h2><p>Manage invitations and company access.</p></div>
      <button className="button primary" onClick={() => setPanel('invite')}><Plus size={17}/> Invite user</button></div>
    <section className="panel table-wrap">
      <table><thead><tr><th>User</th><th>Roles</th><th>Department</th><th>Access</th><th>Actions</th></tr></thead><tbody>
        {data.people.map((person) => <tr key={person._id}><td><strong>{person.name}</strong><small>{person.email}</small></td>
          <td>{person.roles.map(roleName).join(', ')}</td><td>{data.departments.find((d) => d._id === person.departmentId)?.name || '—'}</td>
          <td><span className={`badge ${person.active ? 'published' : 'rejected'}`}>{person.active ? 'Active' : 'Suspended'}</span></td>
          <td><div className="inline-actions">
            {person._id !== data.person._id && <button className="icon-button" aria-label={`Edit access for ${person.name}`} onClick={() => setEditing(person)}><Settings2 size={18}/></button>}
            {person.active && person._id !== data.person._id && <button className="text-button" onClick={() => setInviting(person)}>Resend invite</button>}
          </div></td></tr>)}
      </tbody></table>
    </section>
    </>}
    {section === 'departments' && can(me, 'departments.manage') && <>
    <div className="section-top"><div><h2>Departments</h2><p>Assign users and publish department-specific documents.</p></div>
      <button className="button secondary" onClick={() => setPanel('department')}><Plus size={17}/> Add department</button></div>
    <section className="panel">{data.departments.length ? <ul className="simple-list">{data.departments.map((dep) => <li key={dep._id}>{dep.name}</li>)}</ul> : <Empty title="No departments yet"/>}</section>
    </>}
    {section === 'roles' && can(me, 'roles.manage') && <RolesTab data={data} act={act}/>}
    {panel === 'invite' && <AdminForm title="Invite a user" submitLabel="Create invitation" close={close}
      submit={(form) => act<Invite>('invitePerson', { ...Object.fromEntries(form), roles: form.getAll('roles') })}>
      <label>Name<input name="name" required maxLength={120}/></label><label>Email<input name="email" type="email" required maxLength={254}/></label>{accessFields()}
    </AdminForm>}
    {panel === 'department' && <AdminForm title="Add department" submitLabel="Add department" close={close}
      submit={async (form) => { await act('addDepartment', Object.fromEntries(form)); }}>
      <label>Department name<input name="name" required maxLength={100}/></label></AdminForm>}
    {editing && <AdminForm title={`Edit ${editing.name}'s access`} submitLabel="Save access" close={close}
      submit={async (form) => { await act('changePerson', { ...Object.fromEntries(form), userId: editing._id, roles: form.getAll('roles'), active: form.has('active') }); }}>
      {accessFields(editing)}<label className="check"><input type="checkbox" name="active" defaultChecked={editing.active}/> Active access</label>
    </AdminForm>}
    {inviting && <AdminForm title="Resend invitation" submitLabel="Send invitation" close={close}
      submit={() => act<Invite>('resendInvite', { userId: inviting._id })}><p>Send password setup instructions to {inviting.email}.</p></AdminForm>}
  </>;
}
