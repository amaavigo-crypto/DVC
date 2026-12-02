'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Plus, Settings2 } from 'lucide-react';
import { roles, type Company, type Person, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';
import { dateLabel, Empty, InviteResult, labels, Modal } from './ui';

type Invite = { sent?: boolean };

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
  const [inviting, setInviting] = useState<Company | null>(null);
  const companies = data.companies || [];
  return <>
    <div className="page-heading"><div><p className="eyebrow">Platform administration</p><h1>Client companies</h1><p>Create client workspaces and manage access.</p></div>
      <button className="button primary" onClick={() => setAdding(true)}><Plus size={18}/> Add client</button></div>
    <section className="panel">
      {companies.length ? <div className="table-wrap"><table><thead><tr><th>Company</th><th>Access</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        {companies.map((company) => <tr key={company._id}><td><strong>{company.name}</strong></td><td><span className={`badge ${company.active ? 'published' : 'rejected'}`}>{company.active ? 'Active' : 'Suspended'}</span></td>
          <td>{dateLabel(company.createdAt)}</td><td><div className="inline-actions">
            <button className="button secondary" onClick={() => setChanging(company)}>{company.active ? 'Suspend' : 'Reactivate'}</button>
            {company.active && company.pendingAdminInvite && <button className="text-button" onClick={() => setInviting(company)}>Resend invitation</button>}
          </div></td></tr>)}
      </tbody></table></div> : <Empty title="No clients yet">Add a company and invite its first administrator.</Empty>}
    </section>
    {adding && <AdminForm title="Add client" submitLabel="Create client" close={() => setAdding(false)} submit={(form) => act<Invite>('createCompany', Object.fromEntries(form))}>
      <label>Company name<input name="name" required maxLength={120}/></label>
      <label>Administrator name<input name="adminName" required maxLength={120}/></label>
      <label>Administrator email<input name="email" type="email" required maxLength={254}/></label>
    </AdminForm>}
    {inviting && <AdminForm title="Resend administrator invitation" submitLabel="Send invitation" close={() => setInviting(null)}
      submit={() => act<Invite>('resendCompanyInvite', { companyId: inviting._id })}><p>Send a new invitation to the first administrator of {inviting.name}.</p></AdminForm>}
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
  const accessFields = (person?: Person) => <>
    <label>Department<select name="departmentId" defaultValue={person?.departmentId || ''}>
      <option value="">No department</option>{data.departments.map((dep) => <option value={dep._id} key={dep._id}>{dep.name}</option>)}</select></label>
    <fieldset><legend>Roles</legend><div className="role-grid">{roles.map((role) => <label className="check" key={role}>
      <input type="checkbox" name="roles" value={role} defaultChecked={person ? person.roles.includes(role) : role === 'reader'}/> {labels[role]}
    </label>)}</div></fieldset>
  </>;
  return <>
    <div className="section-top"><div><h2>Users</h2><p>Manage invitations and company access.</p></div>
      <button className="button primary" onClick={() => setPanel('invite')}><Plus size={17}/> Invite user</button></div>
    <section className="panel table-wrap">
      <table><thead><tr><th>User</th><th>Roles</th><th>Department</th><th>Access</th><th>Actions</th></tr></thead><tbody>
        {data.people.map((person) => <tr key={person._id}><td><strong>{person.name}</strong><small>{person.email}</small></td>
          <td>{person.roles.map((role) => labels[role]).join(', ')}</td><td>{data.departments.find((d) => d._id === person.departmentId)?.name || '—'}</td>
          <td><span className={`badge ${person.active ? 'published' : 'rejected'}`}>{person.active ? (person.invitationPending ? 'Invited' : 'Active') : 'Suspended'}</span></td>
          <td><div className="inline-actions">
            {person._id !== data.person._id && <button className="icon-button" aria-label={`Edit access for ${person.name}`} onClick={() => setEditing(person)}><Settings2 size={18}/></button>}
            {person.active && person.invitationPending && person._id !== data.person._id && <button className="text-button" onClick={() => setInviting(person)}>Resend invitation</button>}
          </div></td></tr>)}
      </tbody></table>
    </section>
    <div className="section-top"><div><h2>Departments</h2><p>Assign users and publish department-specific documents.</p></div>
      <button className="button secondary" onClick={() => setPanel('department')}><Plus size={17}/> Add department</button></div>
    <section className="panel">{data.departments.length ? <ul className="simple-list">{data.departments.map((dep) => <li key={dep._id}>{dep.name}</li>)}</ul> : <Empty title="No departments yet"/>}</section>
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
      submit={() => act<Invite>('resendInvite', { userId: inviting._id })}><p>Send an invitation to {inviting.email}.</p></AdminForm>}
  </>;
}
