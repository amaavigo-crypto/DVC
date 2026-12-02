import { downloadResponse } from '@/lib/files';
import { actor, apiError } from '@/lib/server';
import { openFile } from '@/lib/documents';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { version, stream } = await openFile(await actor(request), (await params).id);
    return downloadResponse({ name: version.fileName, size: version.size, mime: version.mime }, stream);
  } catch (error) { return apiError(error); }
}
