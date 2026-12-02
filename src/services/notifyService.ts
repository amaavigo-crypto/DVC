import { apiJson } from './apiClient';
import type { AttentionResult } from '../../shared/attention';

/** The notification bell: what is waiting for the signed-in person, and their in-app updates. */
export const notifyService = {
  attention: () => apiJson<AttentionResult>('/api/notify/attention'),
  inbox: () => apiJson<{ items: any[]; unread: number }>('/api/notify/inbox'),
  markRead: (ids: string[] | 'all') => apiJson('/api/notify/inbox-read', ids === 'all' ? { all: true } : { ids }),
};
