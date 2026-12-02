import { Readable } from 'node:stream';
import { actor, apiError } from '@/lib/server';
import { openFile } from '@/lib/documents';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { version, stream } = await openFile(await actor(request), (await params).id);
    const escaped = encodeURIComponent(version.fileName).replace(/['()*]/g, (value) => '%' + value.charCodeAt(0).toString(16));
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        'Content-Type': version.mime,
        'Content-Length': String(version.size),
        'Content-Disposition': `attachment; filename*=UTF-8''${escaped}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (error) { return apiError(error); }
}
