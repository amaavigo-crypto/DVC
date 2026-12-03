'use client';

import { useEffect, useRef } from 'react';

export function WordPreview({ url, onError }: { url: string; onError: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const failed = useRef(onError);
  failed.current = onError; // the parent re-renders often; do not re-render the document each time
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ renderAsync }, blob] = await Promise.all([import('docx-preview'), fetch(url).then((r) => r.blob())]);
        if (!cancelled && host.current) await renderAsync(blob, host.current, undefined, { inWrapper: true, ignoreWidth: true, ignoreHeight: true, breakPages: false });
      } catch { if (!cancelled) failed.current(); }
    })();
    return () => { cancelled = true; };
  }, [url]);
  return <div ref={host} className="docx-frame" aria-label="Word document preview"/>;
}

export const previewable = (name: string, mime: string) => /^(application\/pdf$|video\/|text\/)/.test(mime) || /\.docx$/i.test(name);

/** Shows a Word, PDF, text or video file from a blob URL. */
export function FilePreview({ url, name, mime, onError }: { url: string; name: string; mime: string; onError: () => void }) {
  if (/\.docx$/i.test(name)) return <WordPreview url={url} onError={onError}/>;
  if (mime.startsWith('video/')) return <video src={url} controls className="file-preview"/>;
  return <iframe src={url} sandbox="" title={name} className="file-preview"/>;
}
