import { fileLimit } from '@/lib/documents';

export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({
    maxUploadBytes: fileLimit(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
