import { actor, apiError, HttpError, requireSameOrigin } from '@/lib/server';
import { acknowledge, archiveDocument, compare, decideSuggestion, suggest, transition } from '@/lib/documents';
import { workflow, type WorkflowAction } from '@/lib/model';
import { addDepartment, changePerson, invitePerson, newCompany, resendCompanyInvite, resendInvite, setCompany, workspace } from '@/lib/workspace';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  try { return Response.json(await workspace(await actor()), { headers }); }
  catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const ctx = await actor();
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new HttpError(415, 'Send a JSON request.');
    if (Number(request.headers.get('content-length')) > 65_536) throw new HttpError(413, 'The request is too large.');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.action !== 'string') throw new HttpError(400, 'Choose an action.');
    const data = body as Record<string, unknown>;
    const action = body.action as string;
    const respond = (value?: object) => Response.json({ ok: true, ...value }, { headers });
    if (Object.hasOwn(workflow, action)) {
      await transition(ctx, action as WorkflowAction, data);
      return respond();
    }
    switch (action) {
      case 'createCompany': return respond(await newCompany(ctx, data));
      case 'setCompany': await setCompany(ctx, data); return respond();
      case 'invitePerson': return respond(await invitePerson(ctx, data));
      case 'resendCompanyInvite': return respond(await resendCompanyInvite(ctx, data));
      case 'resendInvite': return respond(await resendInvite(ctx, data));
      case 'changePerson': await changePerson(ctx, data); return respond();
      case 'addDepartment': await addDepartment(ctx, data); return respond();
      case 'archiveDocument': await archiveDocument(ctx, data); return respond();
      case 'acknowledge': await acknowledge(ctx, data); return respond();
      case 'suggest': await suggest(ctx, data); return respond();
      case 'decideSuggestion': await decideSuggestion(ctx, data); return respond();
      case 'compare': return respond(await compare(ctx, data));
      default: throw new HttpError(400, 'Unknown action.');
    }
  } catch (error) { return apiError(error); }
}
