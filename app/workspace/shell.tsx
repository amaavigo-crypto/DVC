'use client';

import { Bell, BookOpen, ChevronDown, ChevronLeft, ChevronRight, FileStack, FolderOpen, Home, LifeBuoy, LogOut, Search, Sparkles, Users, Building2 } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { short } from './ui';

/** The Amaavigo mark: a violet rounded tile with a stylised "A". */
export function Mark({ size = 32 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#6d4cf0"/>
    <path d="M9 23 16 9l7 14" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M12.2 18.5h7.6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"/>
  </svg>;
}

type Icon = ComponentType<{ className?: string }>;
export interface NavItem { id: string; label: string; Icon: Icon; badge?: number }

export function Sidebar({ items, active, go, company, collapsed, toggle, platform }: { items: NavItem[]; active: string; go: (id: string) => void; company: string; collapsed: boolean; toggle: () => void; platform?: boolean }) {
  return <aside className={`hidden shrink-0 flex-col bg-gradient-to-b from-[#1a1b36] via-[#1a1c3b] to-[#171a3f] text-slate-300 transition-[width] duration-200 md:flex ${collapsed ? 'w-[72px]' : 'w-56'}`}>
    <div className={`flex h-14 items-center gap-2.5 border-b border-white/10 px-4 ${collapsed ? 'justify-center' : ''}`}>
      <Mark size={30}/>
      {!collapsed && <div className="min-w-0 leading-tight"><div className="truncate text-sm font-extrabold text-white">Amaavigo DVC</div><div className="truncate text-[10px] font-medium text-slate-400">Document Version Control</div></div>}
    </div>
    {!collapsed && <div className="px-4 pb-1 pt-4"><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Workspace</div><div className="truncate text-xs font-bold text-slate-200">{company}</div></div>}
    <nav aria-label="Workspace navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
      {items.map(({ id, label, Icon, badge }) => {
        const on = active === id;
        return <button key={id} type="button" title={collapsed ? label : undefined} aria-current={on ? 'page' : undefined} onClick={() => go(id)}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-bold transition-colors ${collapsed ? 'justify-center' : ''} ${on ? 'bg-[#6d4cf0] text-white shadow-[0_4px_14px_rgba(109,76,240,0.35)]' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}>
          <Icon className="h-[18px] w-[18px] shrink-0"/>{!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
          {!collapsed && !!badge && <span className="rounded-full bg-white/20 px-1.5 text-[10px]">{badge}</span>}
        </button>;
      })}
    </nav>
    {!platform && <a href="mailto:support@amaavigo.com" title="Help & Support" className={`mx-3 mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-bold text-slate-300 hover:bg-white/10 hover:text-white ${collapsed ? 'justify-center' : ''}`}><LifeBuoy className="h-[18px] w-[18px] shrink-0"/>{!collapsed && 'Help & Support'}</a>}
    <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="flex h-11 items-center justify-center border-t border-white/10 text-slate-400 hover:text-white">
      {collapsed ? <ChevronRight className="h-4 w-4"/> : <><ChevronLeft className="h-4 w-4"/><span className="ml-1 text-xs font-bold">Collapse</span></>}
    </button>
  </aside>;
}

export interface Hit { key: string; label: string; hint?: string; Icon: Icon; run: () => void }

export function TopBar({ crumbs, hits, ask, bell, count, name, role, email, leave, refresh, refreshing }: {
  crumbs: string[]; hits: (query: string) => Hit[]; ask: (question: string) => void; bell: () => void; count: number; name: string; role: string; email: string; leave: () => void; refresh: () => void; refreshing: boolean }) {
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(false);
  const [menu, setMenu] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.current?.focus(); } };
    const click = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) { setFocus(false); setMenu(false); } };
    window.addEventListener('keydown', key); window.addEventListener('mousedown', click);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', click); };
  }, []);
  const results = focus ? hits(query.trim().toLowerCase()) : [];
  const finish = () => { setQuery(''); setFocus(false); input.current?.blur(); };
  return <header ref={box} className="relative z-30 flex h-14 shrink-0 items-center gap-4 border-b border-slate-200 bg-white px-5">
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm text-slate-500 lg:flex">
      {crumbs.map((crumb, i) => <span key={i} className="flex items-center gap-1.5">{i > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-300"/>}<span className={i === crumbs.length - 1 ? 'font-bold text-slate-900' : ''}>{crumb}</span></span>)}
    </nav>
    <div className="relative mx-auto w-full max-w-md">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
      <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => setFocus(true)} aria-label="Search pages or ask DVC"
        onKeyDown={(e) => { if (e.key === 'Escape') finish(); if (e.key === 'Enter' && query.trim()) { if (results[0] && !e.shiftKey) { results[0].run(); } else ask(query.trim()); finish(); } }}
        placeholder="Search pages or ask DVC…" className="!h-9 !rounded-xl !border-slate-200 !bg-slate-50 !py-0 !pl-10 !pr-14 text-sm placeholder:text-slate-400"/>
      <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-400">Ctrl K</kbd>
      {focus && <div className="absolute left-0 right-0 top-11 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
        {results.map((hit) => <button key={hit.key} type="button" onClick={() => { hit.run(); finish(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50">
          <hit.Icon className="h-4 w-4 shrink-0 text-[#6d4cf0]"/><span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800">{hit.label}</span>{hit.hint && <span className="truncate text-xs text-slate-400">{hit.hint}</span>}</button>)}
        {query.trim() && <button type="button" onClick={() => { ask(query.trim()); finish(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-violet-50">
          <Sparkles className="h-4 w-4 shrink-0 text-[#6d4cf0]"/><span className="min-w-0 flex-1 truncate text-sm font-bold text-[#6d4cf0]">Ask DVC: “{query.trim()}”</span></button>}
        {!results.length && !query.trim() && <p className="px-3 py-2 text-xs text-slate-400">Type to find a page or document, or ask a question.</p>}
      </div>}
    </div>
    <div className="flex shrink-0 items-center gap-1.5">
      <button type="button" onClick={refresh} disabled={refreshing} className="hidden rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 sm:block">{refreshing ? 'Refreshing…' : 'Refresh'}</button>
      <button type="button" aria-label={`Notifications${count ? ` (${count})` : ''}`} onClick={bell} className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100">
        <Bell className="h-[18px] w-[18px]"/>{count > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white"/>}
      </button>
      <div className="relative">
        <button type="button" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 hover:bg-slate-100">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-100 text-xs font-bold text-violet-700">{short(name)}</span>
          <ChevronDown className="h-3.5 w-3.5 text-slate-500"/>
        </button>
        {menu && <div role="menu" className="absolute right-0 top-11 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3"><div className="truncate text-sm font-bold text-slate-900">{name}</div><div className="truncate text-xs text-slate-500">{email}</div><div className="mt-1 inline-block rounded-md bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">{role}</div></div>
          <button role="menuitem" type="button" onClick={leave} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-bold text-rose-600 hover:bg-rose-50"><LogOut className="h-4 w-4"/>Sign out</button>
        </div>}
      </div>
    </div>
  </header>;
}

export { BookOpen, Building2, FileStack, FolderOpen, Home, Users };
export type { ReactNode };
