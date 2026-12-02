import { downloadResponse } from '@/lib/files';
import { actor, apiError } from '@/lib/server';
import { openFile } from '@/lib/documents';

export const runtime = 'nodejs';

/** Published versions download as the controlled copy when one exists. Add ?original=1 for the uploaded file. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const original = new URL(request.url).searchParams.get('original') === '1';
    const { version, stream, size } = await openFile(await actor(request), (await params).id, original);
    return downloadResponse({ name: version.fileName, size, mime: version.mime }, stream);
  } catch (error) { return apiError(error); }
}
