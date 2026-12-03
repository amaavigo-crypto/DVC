'use client';

import { AlertTriangle, BellRing, CheckCircle2, Clock, Eye, MessageSquarePlus, X } from 'lucide-react';
import type { ComponentType } from 'react';
import { audience, can, type WorkspaceData } from '@/lib/model';
import { dateLabel } from './ui';

export interface Notice { key: string; Icon: ComponentType<{ size?: number }>; title: string; detail: string; docId?: string; versionId?: string; tab?: string }

/** Work waiting for this person, worked out from what they can see. */
export function notices(data: WorkspaceData): Notice[] {
  const me = data.person;
  const live = new Map(data.documents.filter((doc) => !doc.archived).map((doc) => [doc._id, doc]));
  const list: Notice[] = [];
  const versions = data.versions.filter((version) => live.has(version.documentId));
  for (const version of versions) {
    const doc = live.get(version.documentId)!;
    if (version.status === 'IN_REVIEW' && can(me, 'doc.review')) list.push({ key: `r${version._id}`, Icon: Eye, title: `Review ${doc.title}`, detail: `v${version.number} was submitted ${dateLabel(version.createdAt)}`, docId: doc._id, versionId: version._id });
    if (version.status === 'APPROVED' && can(me, 'doc.publish')) list.push({ key: `p${version._id}`, Icon: CheckCircle2, title: `Publish ${doc.title}`, detail: `v${version.number} is approved`, docId: doc._id, versionId: version._id });
    if (version.status === 'REVISION_REQUIRED' && can(me, 'doc.create') && (can(me, 'doc.archive') || doc.ownerId === me._id) && version._id === doc.latestId)
      list.push({ key: `v${version._id}`, Icon: AlertTriangle, title: `Revise ${doc.title}`, detail: version.reviewNote || `v${version.number} needs changes`, docId: doc._id, versionId: version._id });
    if (version.status === 'PUBLISHED' && version.reviewDueOn && can(me, 'doc.create') && (can(me, 'doc.archive') || doc.ownerId === me._id) &&
        version.reviewDueOn <= new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10))
      list.push({ key: `d${version._id}`, Icon: Clock, title: `Review due for ${doc.title}`, detail: `Due ${dateLabel(version.reviewDueOn)}`, docId: doc._id, versionId: version._id });
    const open = data.comments.filter((item) => item.versionId === version._id && !item.resolved).length;
    if (open && can(me, 'doc.create', 'doc.review', 'doc.publish') && ['IN_REVIEW', 'REVISION_REQUIRED', 'DRAFT'].includes(version.status))
      list.push({ key: `c${version._id}`, Icon: MessageSquarePlus, title: `${open} unresolved comment${open === 1 ? '' : 's'}`, detail: `${doc.title} v${version.number}`, docId: doc._id, versionId: version._id });
  }
  for (const doc of live.values()) {
    const version = data.versions.find((item) => item._id === doc.publishedId && item.status === 'PUBLISHED');
    if (version && doc.acknowledge && audience(me, doc) && !data.acknowledgements.some((ack) => ack.versionId === version._id && ack.userId === me._id))
      list.push({ key: `a${version._id}`, Icon: BellRing, title: `Acknowledge ${doc.title}`, detail: `v${version.number} is waiting for your sign-off`, docId: doc._id, versionId: version._id });
  }
  const suggestions = data.suggestions.filter((item) => item.status === 'OPEN').length;
  if (suggestions && can(me, 'suggestion.review')) list.push({ key: 'suggestions', Icon: MessageSquarePlus, title: `${suggestions} open suggestion${suggestions === 1 ? '' : 's'}`, detail: 'Accept or decline them', tab: 'suggestions' });
  return list;
}

export function NotificationDrawer({ items, close, pick }: { items: Notice[]; close: () => void; pick: (item: Notice) => void }) {
  return <>
    <div className="drawer-back" onClick={close}/>
    <aside className="drawer" role="dialog" aria-label="Notifications">
      <div className="drawer-head"><div><h2>Notifications</h2><small>{items.length ? `${items.length} item${items.length === 1 ? '' : 's'} need your attention` : 'You are all caught up'}</small></div>
        <button type="button" className="icon-button" aria-label="Close notifications" onClick={close}><X size={20}/></button></div>
      <div className="drawer-body">
        {items.length ? items.map((item) => <button key={item.key} type="button" className="note-item" onClick={() => pick(item)}>
          <span className="feature-icon"><item.Icon size={18}/></span><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>)
          : <div className="caught-up"><span className="feature-icon green"><CheckCircle2 size={26}/></span><p>Nothing needs your attention right now.</p></div>}
      </div>
    </aside>
  </>;
}
