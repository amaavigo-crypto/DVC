'use client';
// Roles & permissions screen. The markup and Tailwind classes follow the HR portal's Administration > Roles tab.
import { useMemo, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { permissionLabels, permissions, permissionsFor, type Permission, type Person, type RoleDef, type WorkspaceData } from '@/lib/model';
import type { Act } from './library';

const input = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#6050D0] focus:outline-none focus:ring-2 focus:ring-[#6050D0]/20';
const primaryBtn = 'inline-flex items-center gap-2 rounded-xl bg-[#6050D0] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#5243BE] disabled:opacity-60';
const ghostBtn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

function Overlay({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={onClose}>
    <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 text-left shadow-xl" onMouseDown={(event) => event.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-base font-black text-slate-900">{title}</h3>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X className="h-4 w-4" /></button>
      </div>
      {children}
    </div>
  </div>;
}

function Banner({ kind, children }: { kind: 'error' | 'success'; children: ReactNode }) {
  return <div className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs font-medium ${kind === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
    {kind === 'error' ? <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
    <div className="min-w-0 break-words">{children}</div>
  </div>;
}

const groups = (() => {
  const map = new Map<string, Permission[]>();
  permissions.forEach((key) => map.set(permissionLabels[key].group, [...(map.get(permissionLabels[key].group) || []), key]));
  return Array.from(map.entries());
})();

export function RolesTab({ data, act }: { data: WorkspaceData; act: Act }) {
  const [view, setView] = useState<'role' | 'person'>('role');
  const [editing, setEditing] = useState<RoleDef | 'new' | null>(null);
  const [flash, setFlash] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const holders = (slug: string) => data.people.filter((person) => person.roles.includes(slug)).length;

  const remove = async (role: RoleDef) => {
    if (!window.confirm(`Delete the ${role.name} role?`)) return;
    try { await act('deleteRole', { roleId: role._id }); setFlash({ kind: 'success', text: `${role.name} deleted.` }); }
    catch (error) { setFlash({ kind: 'error', text: message(error) }); }
  };

  return <div className="space-y-3 text-left">
    <div className="flex items-center justify-between gap-2">
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-bold">
        {([['role', 'By role'], ['person', 'By person']] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setView(key)} className={`rounded-lg px-3 py-1.5 ${view === key ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{label}</button>
        ))}
      </div>
      {view === 'role' && <button type="button" className={primaryBtn} onClick={() => setEditing('new')}><Plus className="h-3.5 w-3.5" /> New role</button>}
    </div>
    {flash && <Banner kind={flash.kind}>{flash.text}</Banner>}
    {view === 'person' && <PersonPermissions data={data} act={act} onFlash={setFlash} />}
    {view === 'role' && <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {data.roleDefs.map((role) => (
        <div key={role._id} className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-slate-900">{role.name}</span>
                {role.isAdmin && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">Full access</span>}
              </div>
              {role.description && <p className="text-xs text-slate-500">{role.description}</p>}
              <p className="mt-1 text-[11px] text-slate-400">{role.isAdmin ? 'all' : role.permissions.length} permissions · {holders(role.slug)} {holders(role.slug) === 1 ? 'person' : 'people'}</p>
            </div>
            {!role.isAdmin && <div className="flex gap-1">
              <button type="button" className={ghostBtn} aria-label={`Edit ${role.name}`} onClick={() => setEditing(role)}><Pencil className="h-3.5 w-3.5" /></button>
              {!role.system && <button type="button" className={ghostBtn} aria-label={`Delete ${role.name}`} onClick={() => remove(role)}><Trash2 className="h-3.5 w-3.5 text-rose-600" /></button>}
            </div>}
          </div>
        </div>
      ))}
    </div>}
    {editing && <RoleModal role={editing === 'new' ? null : editing} data={data} act={act} onClose={() => setEditing(null)}
      onDone={(text) => { setEditing(null); setFlash({ kind: 'success', text }); }} />}
  </div>;
}

function PermissionBoxes({ held, selected, toggle, locked, disabled }: {
  held: Set<Permission>; selected: Permission[]; toggle: (key: Permission) => void; locked?: (key: Permission) => string[]; disabled?: (key: Permission) => boolean;
}) {
  return <div className="space-y-3">
    {groups.map(([group, keys]) => <fieldset key={group} className="border-0 p-0">
      <legend className="p-0 text-[11px] font-black uppercase tracking-wide text-slate-500">{group}</legend>
      <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
        {keys.map((key) => {
          const from = locked?.(key) ?? [];
          const fixed = from.length > 0;
          const off = fixed || (disabled?.(key) ?? false) || (!selected.includes(key) && !held.has(key));
          return <label key={key} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs font-normal ${fixed || selected.includes(key) ? 'bg-brand-50' : ''} ${off && !fixed ? 'opacity-40' : ''}`}>
            <input type="checkbox" className="mt-0.5 w-auto" checked={fixed || selected.includes(key)} disabled={off} onChange={() => toggle(key)} />
            <span>
              <span className="font-semibold text-slate-800">{permissionLabels[key].label}</span>
              {fixed && <span className="block text-[10px] text-slate-400">From role: {from.join(', ')}</span>}
            </span>
          </label>;
        })}
      </div>
    </fieldset>)}
  </div>;
}

function RoleModal({ role, data, act, onClose, onDone }: { role: RoleDef | null; data: WorkspaceData; act: Act; onClose: () => void; onDone: (text: string) => void }) {
  const [name, setName] = useState(role?.name || '');
  const [description, setDescription] = useState(role?.description || '');
  const [selected, setSelected] = useState<Permission[]>(role?.permissions || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const held = useMemo(() => new Set(data.person.permissions || []), [data.person.permissions]);
  const toggle = (key: Permission) => setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await act('saveRole', { roleId: role?._id, name, description, permissions: selected });
      onDone(`${name} saved. People with this role get the change when they next refresh.`);
    } catch (problem) { setError(message(problem)); } finally { setBusy(false); }
  }

  return <Overlay title={role ? `Edit ${role.name}` : 'New role'} onClose={onClose}>
    <form onSubmit={submit} className="space-y-3">
      {error && <Banner kind="error">{error}</Banner>}
      <label className="block text-xs font-bold text-slate-600">Role name
        <input className={`${input} mt-1`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={60} /></label>
      <label className="block text-xs font-bold text-slate-600">Description
        <input className={`${input} mt-1`} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} /></label>
      <PermissionBoxes held={held} selected={selected} toggle={toggle} />
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={ghostBtn} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryBtn} disabled={busy || !selected.length}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save role</button>
      </div>
    </form>
  </Overlay>;
}

function PersonPermissions({ data, act, onFlash }: { data: WorkspaceData; act: Act; onFlash: (flash: { kind: 'error' | 'success'; text: string }) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Person | null>(null);
  const names = (person: Person) => person.roles.map((slug) => data.roleDefs.find((role) => role.slug === slug)?.name || slug);
  const list = data.people.filter((person) => `${person.name} ${person.email} ${names(person).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (b.extraPermissions?.length || 0) - (a.extraPermissions?.length || 0) || a.name.localeCompare(b.name));
  return <div className="space-y-2">
    <input className={input} placeholder="Search people or roles" value={query} onChange={(event) => setQuery(event.target.value)} />
    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
      {list.map((person) => {
        const extra = person.extraPermissions?.length || 0;
        return <button key={person._id} type="button" onClick={() => setOpen(person)} className="flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-2.5 text-left hover:bg-slate-50">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-slate-900">{person.name}</div>
            <div className="truncate text-[11px] text-slate-500">{names(person).join(', ') || 'No role'} · {person.email}</div>
          </div>
          {extra > 0 && <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-700">+{extra} extra</span>}
        </button>;
      })}
      {list.length === 0 && <div className="p-4 text-xs text-slate-500">No one matches.</div>}
    </div>
    {open && <PersonModal person={open} data={data} act={act} onClose={() => setOpen(null)}
      onDone={(text) => { setOpen(null); onFlash({ kind: 'success', text }); }} />}
  </div>;
}

function PersonModal({ person, data, act, onClose, onDone }: { person: Person; data: WorkspaceData; act: Act; onClose: () => void; onDone: (text: string) => void }) {
  const mine = data.roleDefs.filter((role) => person.roles.includes(role.slug));
  const isAdminUser = mine.some((role) => role.isAdmin);
  const [selected, setSelected] = useState<Permission[]>(person.extraPermissions || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const self = person._id === data.person._id;
  const held = useMemo(() => new Set(data.person.permissions || []), [data.person.permissions]);
  const fromRole = (key: Permission) => mine.filter((role) => role.isAdmin || role.permissions.includes(key)).map((role) => role.name);
  const toggle = (key: Permission) => setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  void permissionsFor;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await act('savePersonPermissions', { userId: person._id, permissions: selected });
      onDone(`${person.name}'s extra permissions saved. They apply when ${person.name.split(' ')[0]} next refreshes.`);
    } catch (problem) { setError(message(problem)); } finally { setBusy(false); }
  }

  return <Overlay title={`Permissions: ${person.name}`} onClose={onClose}>
    <form onSubmit={submit} className="space-y-3">
      {error && <Banner kind="error">{error}</Banner>}
      <p className="text-xs text-slate-500">Roles: <b>{mine.map((role) => role.name).join(', ') || 'none'}</b>. Locked ticks come from a role. Tick anything else to give it to {person.name.split(' ')[0]} only.</p>
      {isAdminUser && <Banner kind="success">A Company Admin already has every permission.</Banner>}
      {self && <Banner kind="error">You cannot change your own permissions.</Banner>}
      <PermissionBoxes held={held} selected={selected} toggle={toggle} locked={fromRole} disabled={() => isAdminUser || self} />
      <div className="flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryBtn} disabled={busy || self || isAdminUser}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  </Overlay>;
}
