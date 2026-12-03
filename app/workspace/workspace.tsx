'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { Bell, Building2, ClipboardCheck, Files, FileStack, FolderOpen, History, LayoutDashboard, ListChecks, LogOut, MessageSquarePlus, Users } from 'lucide-react';
import { authClient, command, request } from '@/lib/client';
import { audience, can, type WorkspaceData } from '@/lib/model';
import { CompanyPanel, PlatformPanel } from './admin';
import { DocumentDetail, Library, UploadDialog, type Act } from './library';
import { EditorDialog } from './editor';
import { AskDvc } from './assistant';
import { FileLibrary } from './file-library';
import type { LibraryFile } from '@/lib/library-model';
import { Audit, Compliance, ReviewQueue, Suggestions } from './reports';
import { MyPolicies, StaffHome } from './dashboard';
import { NotificationDrawer, notices } from './notifications';
import { short } from './ui';
import { DvcLoader } from '../dvc-loader';

const tabs = [
  { id: 'home', label: 'Overview', Icon: LayoutDashboard, subtitle: '' },
  { id: 'library', label: 'Documents', Icon: FileStack, subtitle: 'Browse published documents and manage their versions.' },
  { id: 'files', label: 'Library', Icon: FolderOpen, subtitle: 'Organize your source files in folders and use them in document workflows.' },
  { id: 'review', label: 'Review & publish', Icon: ListChecks, subtitle: 'Review drafts, publish approved versions, and track upcoming review dates.' },
  { id: 'compliance', label: 'Compliance tracker', Icon: ClipboardCheck, subtitle: '' },
  { id: 'suggestions', label: 'Policy suggestions', Icon: MessageSquarePlus, subtitle: '' },
  { id: 'audit', label: 'Audit trail', Icon: History, subtitle: 'Search the 200 most recent actions in your workspace.' },
  { id: 'settings', label: 'Administration', Icon: Users, subtitle: 'Manage people, departments, roles and company details.' },
] as const;

export function Workspace() {
  const router = useRouter();
  const [tab, setTab] = useState<typeof tabs[number]['id']>('home');
  const [bell, setBell] = useState(false);
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<{ id: string; versionId?: string }>();
  const [uploading, setUploading] = useState<{ documentId?: string; source?: LibraryFile }>();
  const [writing, setWriting] = useState<{ documentId?: string; fromId?: string }>();
  const [libraryRefresh, setLibraryRefresh] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const response = await request('/api/workspace');
    setData(await response.json());
  }, []);
  const refresh = useCallback(async () => {
    setRefreshing(true); setNotice('');
    setLibraryRefresh((value) => value + 1);
    try { await load(); } catch { setNotice('The workspace could not refresh. Try again.'); }
    finally { setRefreshing(false); }
  }, [load]);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    authClient().then((auth) => {
      if (disposed) return;
      unsubscribe = onAuthStateChanged(auth, async (account) => {
        if (!account) { setData(null); router.replace('/login'); return; }
        setLoading(true); setError('');
        try { await load(); }
        catch (e) { if (!disposed) setError(e instanceof Error ? e.message : 'The workspace is unavailable.'); }
        finally { if (!disposed) setLoading(false); }
      });
    }).catch((e) => { if (!disposed) { setError(e.message); setLoading(false); } });
    return () => { disposed = true; unsubscribe?.(); };
  }, [load, router]);

  const act: Act = async (action, body) => {
    const result = await command(action, body);
    if (action !== 'compare') {
      try { await load(); } catch { setNotice('Your change was saved. Refresh to see the latest data.'); }
    }
    return result as never;
  };
  const leave = async () => { try { await signOut(await authClient()); } finally { router.replace('/login'); } };
  const open = (id: string, versionId?: string) => setDetail({ id, versionId });

  if (!data && loading && !error) return <DvcLoader label="Opening workspace…"/>;
  if (!data || error) return <main className="auth-page"><Link className="brand auth-brand" href="/"><span><Files size={15}/></span>DVC</Link>
    <div className="auth-card"><h1>{loading ? 'Opening workspace' : 'Workspace unavailable'}</h1>
    {error && <div className="error" role="alert">{error}</div>}{!loading && <button className="button secondary" onClick={leave}>Return to sign in</button>}</div></main>;

  const platform = data.person.platform;
  const canAdmin = can(data.person, 'users.manage', 'departments.manage', 'roles.manage');
  const canAudit = can(data.person, 'audit.view');
  const canArchive = can(data.person, 'doc.archive');
  const canReview = can(data.person, 'doc.create', 'doc.review', 'doc.publish');
  const selected = tabs.find((item) => item.id === tab) || tabs[0];
  const activeDocuments = data.documents.filter((doc) => !doc.archived);
  const published = activeDocuments.filter((doc) => doc.publishedId);
  const activeIds = new Set(activeDocuments.map((doc) => doc._id));
  const inReview = data.versions.filter((version) => activeIds.has(version.documentId) && version.status === 'IN_REVIEW').length;
  const acknowledgements = published.filter((doc) => doc.acknowledge && audience(data.person, doc)
    && !data.acknowledgements.some((ack) => ack.versionId === doc.publishedId && ack.userId === data.person._id)).length;
  const document = detail && data.documents.find((item) => item._id === detail.id);
  const revisionDocument = uploading?.documentId ? data.documents.find((item) => item._id === uploading.documentId) : undefined;
  const pending = notices(data);
  const readerOnly = !canReview && !canAdmin;
  const counts: Record<string, number> = { library: activeDocuments.length, review: inReview, suggestions: data.suggestions.filter((item) => item.status === 'OPEN').length };
  const revisable = activeDocuments.filter((item) => canArchive || item.ownerId === data.person._id);

  return <div className="app-shell">
    <aside className="sidebar">
      <Link className="brand" href="/"><span><Files size={15}/></span>DVC</Link>
      <div className="workspace-label"><small>Workspace</small><strong>{data.company?.name || 'Platform administration'}</strong></div>
      <nav aria-label="Workspace navigation">
        {platform ? <button className="nav-selected"><Building2 size={18}/> Clients</button> : tabs
          .filter(({ id }) => (id !== 'review' || canReview) && (id !== 'audit' || canAudit) && (id !== 'settings' || canAdmin))
          .map(({ id, label, Icon }) => <button key={id} aria-current={tab === id ? 'page' : undefined} className={tab === id ? 'nav-selected' : ''}
            onClick={() => setTab(id)}><Icon size={17}/><span className="nav-label">{id === 'home' && readerOnly ? 'My policies' : label}</span>{counts[id] > 0 && <small>{counts[id]}</small>}</button>)}
      </nav>
      <div className="sidebar-bottom"><span className="avatar">{short(data.person.name)}</span><div><strong>{data.person.name}</strong><small>{platform ? 'Platform administrator' : canAdmin ? 'Company administrator' : data.person.email}</small></div>
        <button type="button" className="icon-button" onClick={leave} aria-label="Sign out"><LogOut size={17}/></button></div>
    </aside>
    <div className="workspace-main">
      <header className="topbar"><div><span>{platform ? 'Platform' : data.company?.name}</span><span>/</span><strong>{platform ? 'Clients' : selected.label}</strong></div>
        <div className="topbar-actions"><button type="button" className="icon-button bell" aria-label={`Notifications${pending.length ? ` (${pending.length})` : ''}`} onClick={() => setBell(true)}><Bell size={17}/>{pending.length > 0 && <span className="bell-dot">{pending.length > 9 ? '9+' : pending.length}</span>}</button>
        <button type="button" className="button secondary" onClick={refresh} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Refresh'}</button></div></header>
      <main className="workspace-content">
        {notice && <div className="notice" role="status">{notice}</div>}
        {platform ? <PlatformPanel data={data} act={act}/> : <>
          {tab !== 'home' && tab !== 'compliance' && <div className="page-heading"><div><h1>{selected.label}</h1>{selected.subtitle && <p>{selected.subtitle}</p>}</div>
          {tab === 'library' && can(data.person, 'doc.create') && <div className="page-actions"><button className="button secondary" onClick={() => setWriting({})}>Create in editor</button><button className="button primary" onClick={() => setUploading({})}>New document</button></div>}</div>}
          {tab === 'home' && (readerOnly ? <MyPolicies data={data} open={open} act={act} go={(id) => setTab(id as typeof tab)}/>
            : <StaffHome data={data} open={open} go={(id) => setTab(id as typeof tab)} newDocument={() => setUploading({})}/>)}
          {tab === 'library' && <>
            <Library data={data} open={open}/>
          </>}
          {tab === 'files' && <FileLibrary key={data.person._id} canAuthor={can(data.person, 'doc.create')} documents={revisable} revision={libraryRefresh} people={data.people} departments={data.departments}
            use={(source, documentId) => { setDetail(undefined); setUploading({ source, documentId }); }}/>}
          {tab === 'review' && canReview && <ReviewQueue data={data} open={open}/>}
          {tab === 'compliance' && <Compliance data={data} open={open} act={act}/>}
          {tab === 'suggestions' && <Suggestions data={data} act={act}/>}
          {tab === 'audit' && canAudit && <Audit data={data}/>}
          {tab === 'settings' && canAdmin && <CompanyPanel data={data} act={act}/>}
        </>}
      </main>
    </div>
    {bell && <NotificationDrawer items={pending} close={() => setBell(false)} pick={(item) => { setBell(false); if (item.docId) open(item.docId, item.versionId); else if (item.tab) setTab(item.tab as typeof tab); }}/>}
    {document && !uploading && !writing && <DocumentDetail key={`${document._id}:${detail?.versionId || ''}`} data={data} doc={document}
      initialVersionId={detail?.versionId} close={() => setDetail(undefined)} revision={() => setUploading({ documentId: document._id })} edit={(fromId) => { setDetail(undefined); setWriting({ documentId: document._id, fromId }); }} act={act} refresh={refresh}/>}
    {writing && <EditorDialog data={data} document={writing.documentId ? data.documents.find((item) => item._id === writing.documentId) : undefined}
      from={writing.fromId ? data.versions.find((item) => item._id === writing.fromId) : undefined} close={() => setWriting(undefined)}
      saved={({ documentId, versionId }) => { setWriting(undefined); setDetail({ id: documentId, versionId }); setTab('library'); void refresh(); }}/>}
    {uploading && <UploadDialog data={data} document={revisionDocument} source={uploading.source} close={() => setUploading(undefined)}
      saved={({ documentId, versionId }) => { setUploading(undefined); setDetail({ id: documentId, versionId }); setTab('library'); void refresh(); }}/>}
    {!platform && <AskDvc person={data.person} open={(documentId) => open(documentId)} changed={() => void refresh()}/>}
  </div>;
}
