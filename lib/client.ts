'use client';

import { getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth } from 'firebase/auth';

let configuration: Promise<{ firebase: FirebaseOptions; maxUploadBytes: number }> | undefined;
export function config() {
  configuration ??= fetch('/api/config', { cache: 'no-store' }).then(async (response) => {
    if (!response.ok) throw new Error('The DVC configuration could not be loaded.');
    return response.json();
  }).catch((error) => { configuration = undefined; throw error; });
  return configuration;
}

export async function authClient() {
  const { firebase } = await config();
  if (!firebase.apiKey || !firebase.projectId || !firebase.authDomain) throw new Error('DVC sign-in is not configured. Contact your administrator.');
  const app = getApps().find(({ name }) => name === 'dvc') || initializeApp(firebase, 'dvc');
  return getAuth(app);
}

export async function request(path: string, options: RequestInit = {}) {
  const auth = await authClient();
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to continue.');
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(path, { ...options, headers, cache: 'no-store' });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || `Request failed (${response.status}).`);
  }
  return response;
}

export async function command<T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return (await request('/api/workspace', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, action }) })).json();
}

export async function upload<T = { documentId: string; versionId: string }>(file: File, data: Record<string, unknown>, path = '/api/files'): Promise<T> {
  const { maxUploadBytes } = await config();
  if (file.size > maxUploadBytes) throw new Error(`The file exceeds the ${(maxUploadBytes / 1048576).toFixed(1)} MB upload limit.`);
  return (await request(path, { method: 'POST', body: file,
    headers: { 'Content-Type': 'application/octet-stream', 'x-dvc-metadata': encodeURIComponent(JSON.stringify({ ...data, fileName: file.name })) } })).json();
}

export async function editorCommand<T = Record<string, unknown>>(action: 'save' | 'source', data: Record<string, unknown>): Promise<T> {
  return (await request('/api/editor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, action }) })).json();
}
