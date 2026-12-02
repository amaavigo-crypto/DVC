'use client';

let configuration: Promise<{ maxUploadBytes: number }> | undefined;
export function config() {
  configuration ??= fetch('/api/config', { cache: 'no-store' }).then(async (response) => {
    if (!response.ok) throw new Error('The DVC configuration could not be loaded.');
    return response.json();
  }).catch((error) => { configuration = undefined; throw error; });
  return configuration;
}

export async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(path, { ...options, credentials: 'same-origin', cache: 'no-store' });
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

export async function upload(file: File, data: Record<string, unknown>) {
  const { maxUploadBytes } = await config();
  if (file.size > maxUploadBytes) throw new Error(`The file exceeds the ${(maxUploadBytes / 1048576).toFixed(1)} MB upload limit.`);
  return (await request('/api/files', { method: 'POST', body: file,
    headers: { 'Content-Type': 'application/octet-stream', 'x-dvc-metadata': encodeURIComponent(JSON.stringify({ ...data, fileName: file.name })) } })).json();
}
