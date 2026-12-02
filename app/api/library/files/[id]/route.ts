import { libraryFile } from '@/lib/file-library';
import { downloadResponse } from '@/lib/files';
import { actor, apiError } from '@/lib/server';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { entry, open } = await libraryFile(await actor(request), (await params).id);
    return downloadResponse(entry, open());
  } catch (error) { return apiError(error); }
}
