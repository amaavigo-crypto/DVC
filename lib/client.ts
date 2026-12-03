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

/** Uploads a file to the Library and reports progress (0 to 1). Uses XMLHttpRequest because fetch cannot report upload progress. */
export async function uploadWithProgress<T>(file: File, data: Record<string, unknown>, onProgress: (fraction: number) => void, path = '/api/library'): Promise<T> {
  const { maxUploadBytes } = await config();
  if (file.size > maxUploadBytes) throw new Error(`The file exceeds the ${(maxUploadBytes / 1048576).toFixed(1)} MB upload limit.`);
  const token = await (await authClient()).currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to continue.');
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('x-dvc-metadata', encodeURIComponent(JSON.stringify({ ...data, fileName: file.name })));
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection.'));
    xhr.onabort = () => reject(new Error('The upload was cancelled.'));
    xhr.onload = () => {
      let body: { error?: string } | null = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) { onProgress(1); resolve(body as T); }
      else reject(new Error(body?.error || `Upload failed (${xhr.status}).`));
    };
    xhr.send(file);
  });
}

export async function libraryCommand<T = { ok: true }>(action: 'rename' | 'move' | 'delete' | 'restore' | 'purge' | 'access', data: Record<string, unknown>): Promise<T> {
  return (await request('/api/library', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, action }) })).json();
}
