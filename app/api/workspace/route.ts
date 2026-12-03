import { actor, apiError, HttpError } from '@/lib/server';
import { acknowledge, addComment, archiveDocument, compare, decideSuggestion, resolveComment, suggest, transition, useLibraryFile } from '@/lib/documents';
import { workflow, type WorkflowAction } from '@/lib/model';
import { remind } from '@/lib/reminders';
import { deleteRole, savePersonPermissions, saveRole } from '@/lib/roles';
import { addDepartment, changePerson, deleteDepartment, importPeople, invitePerson, newCompany, renameDepartment, resendInvite, saveCompanyProfile, setCompany, workspace } from '@/lib/workspace';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  try { return Response.json(await workspace(await actor(request)), { headers }); }
  catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const ctx = await actor(request);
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
      case 'resendInvite': return respond(await resendInvite(ctx, data));
      case 'changePerson': await changePerson(ctx, data); return respond();
      case 'saveRole': await saveRole(ctx, data); return respond();
      case 'deleteRole': await deleteRole(ctx, data); return respond();
      case 'savePersonPermissions': await savePersonPermissions(ctx, data); return respond();
      case 'addDepartment': await addDepartment(ctx, data); return respond();
      case 'renameDepartment': await renameDepartment(ctx, data); return respond();
      case 'deleteDepartment': await deleteDepartment(ctx, data); return respond();
      case 'saveCompanyProfile': await saveCompanyProfile(ctx, data); return respond();
      case 'importPeople': return respond(await importPeople(ctx, data));
      case 'archiveDocument': await archiveDocument(ctx, data); return respond();
      case 'acknowledge': await acknowledge(ctx, data); return respond();
      case 'suggest': await suggest(ctx, data); return respond();
      case 'decideSuggestion': await decideSuggestion(ctx, data); return respond();
      case 'useLibraryFile': return respond(await useLibraryFile(ctx, data));
      case 'comment': await addComment(ctx, data); return respond();
      case 'resolveComment': await resolveComment(ctx, data); return respond();
      case 'remind': return respond(await remind(ctx, data));
      case 'compare': return respond(await compare(ctx, data));
      default: throw new HttpError(400, 'Unknown action.');
    }
  } catch (error) { return apiError(error); }
}
