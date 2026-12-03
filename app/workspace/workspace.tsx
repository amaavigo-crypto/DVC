'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, FileStack, FileText, FolderOpen, History, LayoutDashboard, ListChecks, MessageSquarePlus, Users } from 'lucide-react';
import { authClient, command, request } from '@/lib/client';
import { audience, can, type WorkspaceData } from '@/lib/model';
import { CompanyPanel, PlatformPanel } from './admin';
import { DocumentDetail, Library, UploadDialog, type Act } from './library';
import { EditorDialog } from './editor';
import { AskDvc } from './assistant';
import { FileLibrary } from './file-library';
import type { LibraryFile } from '@/lib/library-model';
import { Audit, Compliance, ReviewQueue } from './reports';
import { PolicyRequests } from './requests';
import { MyPolicies, StaffHome } from './dashboard';
import { NotificationDrawer, notices } from './notifications';
import { HeroCard, PageHeader, PillTabs } from './chrome';
import { Mark, Sidebar, TopBar, Home, Building2, type Hit, type NavItem } from './shell';

const tabs = [
  { id: 'home', label: 'Overview', Icon: LayoutDashboard, subtitle: '' },
  { id: 'library', label: 'Creator Studio', Icon: FileStack, subtitle: 'Browse published documents and manage their versions.' },
  { id: 'files', label: 'Library', Icon: FolderOpen, subtitle: 'Organize your source files in folders and use them in document workflows.' },
  { id: 'review', label: 'Review & publish', Icon: ListChecks, subtitle: 'Review drafts, publish approved versions, and track upcoming review dates.' },
  { id: 'compliance', label: 'Compliance Tracker', Icon: ClipboardCheck, subtitle: '' },
  { id: 'suggestions', label: 'Policy Requests', Icon: MessageSquarePlus, subtitle: '' },
  { id: 'audit', label: 'Audit Trail', Icon: History, subtitle: 'Search the 200 most recent actions in your workspace.' },
  { id: 'settings', label: 'Administration', Icon: Users, subtitle: 'Manage people, departments, roles and company details.' },
] as const;
const moduleTabs = tabs.filter(({ id }) => ['library', 'review', 'compliance', 'suggestions', 'audit'].includes(id));
type ModuleTab = typeof moduleTabs[number]['id'];

export function Workspace() {
  const router = useRouter();
  const [tab, setTab] = useState<typeof tabs[number]['id']>('home');
  const [bell, setBell] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [ask, setAsk] = useState<{ n: number; text: string }>();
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

  if (!data || error) return <main className="auth-page"><Link className="brand auth-brand" href="/"><span><Mark size={22}/></span>Amaavigo DVC</Link>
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

  const inModule = moduleTabs.some((item) => item.id === tab);
  const navItems: NavItem[] = platform ? [{ id: 'clients', label: 'Clients', Icon: Building2 }] : [
    { id: 'home', label: readerOnly ? 'My policies' : 'Home', Icon: Home },
    { id: 'dvc', label: 'Document Version Control', Icon: FileStack, badge: counts.review || counts.suggestions || undefined },
    { id: 'files', label: 'Library', Icon: FolderOpen },
    ...(canAdmin ? [{ id: 'settings', label: 'Administration', Icon: Users }] : []),
  ];
  const go = (id: string) => setTab(id === 'dvc' ? (inModule ? tab : 'library') : id as typeof tab);
  const pageHits = (query: string): Hit[] => {
    const q = query.toLowerCase();
    const pages: Hit[] = tabs.filter(({ id }) => (id !== 'review' || canReview) && (id !== 'audit' || canAudit) && (id !== 'settings' || canAdmin))
      .map(({ id, label, Icon }) => ({ key: `p-${id}`, label: id === 'home' && readerOnly ? 'My policies' : label, hint: 'Page', Icon, run: () => setTab(id) }));
    const docs: Hit[] = q ? activeDocuments.filter((item) => `${item.title} ${item.code}`.toLowerCase().includes(q)).slice(0, 5).map((item) => ({ key: `d-${item._id}`, label: item.title, hint: item.code, Icon: FileText, run: () => open(item._id) })) : [];
    return [...pages.filter((item) => !q || item.label.toLowerCase().includes(q)).slice(0, 6), ...docs];
  };

  return <div className="flex h-screen overflow-hidden bg-[#F8FAFC] text-slate-900">
    <Sidebar items={navItems} active={platform ? 'clients' : inModule ? 'dvc' : tab} go={go} company={data.company?.name || 'Platform administration'} collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} platform={!!platform}/>
    <div className="flex min-w-0 flex-1 flex-col">
      <TopBar crumbs={platform ? ['Platform', 'Clients'] : inModule ? [data.company?.name || '', 'Document Version Control', selected.label] : [data.company?.name || '', selected.label]}
        hits={pageHits} ask={(text) => setAsk({ n: (ask?.n || 0) + 1, text })} bell={() => setBell(true)} count={pending.length} name={data.person.name}
        role={platform ? 'Platform administrator' : canAdmin ? 'Company administrator' : 'Member'} email={data.person.email} leave={leave} refresh={refresh} refreshing={refreshing}/>
      <main className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
        {notice && <div className="notice" role="status">{notice}</div>}
        {platform ? <PlatformPanel data={data} act={act}/> : <>
          {inModule && <div className="flex flex-wrap items-center justify-between gap-3">
            <PillTabs label="Document Version Control" value={tab as ModuleTab} onChange={setTab}
              options={moduleTabs.filter(({ id }) => (id !== 'review' || canReview) && (id !== 'audit' || canAudit))
                .map(({ id, label, Icon }) => ({ value: id, label: id === 'library' && !canReview ? 'Documents' : label, icon: Icon, badge: id === 'suggestions' ? counts.suggestions : id === 'review' ? counts.review : undefined }))}/>
          </div>}
          {tab === 'library' && <HeroCard icon={FileStack} title={canReview ? 'Creator Studio' : 'Documents'} badge="Version control"
            subtitle="Create, version and publish controlled documents. Every change is reviewed before it goes live."
            actions={can(data.person, 'doc.create') ? <><button className="button secondary" onClick={() => setWriting({})}>Create in editor</button><button className="button primary" onClick={() => setUploading({})}>New document</button></> : undefined}/>}
          {(tab === 'files' || tab === 'review' || tab === 'audit' || tab === 'settings') && <PageHeader icon={selected.Icon} title={selected.label} subtitle={selected.subtitle}/>}
          {tab === 'home' && (readerOnly ? <MyPolicies data={data} open={open} act={act} go={(id) => setTab(id as typeof tab)}/>
            : <StaffHome data={data} open={open} go={(id) => setTab(id as typeof tab)} newDocument={() => setUploading({})}/>)}
          {tab === 'library' && <>
            <Library data={data} open={open}/>
          </>}
          {tab === 'files' && <FileLibrary key={data.person._id} canAuthor={can(data.person, 'doc.create')} documents={revisable} revision={libraryRefresh} people={data.people} departments={data.departments}
            use={(source, documentId) => { setDetail(undefined); setUploading({ source, documentId }); }}/>}
          {tab === 'review' && canReview && <ReviewQueue data={data} open={open}/>}
          {tab === 'compliance' && <Compliance data={data} open={open} act={act}/>}
          {tab === 'suggestions' && <PolicyRequests data={data} act={act} open={open} revise={(documentId) => setUploading({ documentId })}/>}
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
    {!platform && <AskDvc person={data.person} preset={ask} open={(documentId) => open(documentId)} changed={() => void refresh()}/>}
  </div>;
}
