import nodemailer from 'nodemailer';
import type { Db } from 'mongodb';
import { audience, can, withPermissions, type Acknowledgement, type AuditEvent, type Company, type Department, type DocumentRecord, type Person, type Suggestion, type Version } from './model';
import { daysUntil, dueWithinWindow, reReviewMessage, reviewWindowDays } from './rereview';
import { roleDefsFor } from './roles';
import { HttpError, audit, database, id, now, text, type Context } from './server';
import { tenant } from './workspace';

const DAY = 86_400_000;
interface Reminder { _id: string; companyId: string; versionId: string; userId: string; kind: string; at: string }

function mailer() {
  const url = process.env.SMTP_URL;
  return url ? nodemailer.createTransport(url, { connectionTimeout: 8000 }) : null;
}
const link = () => (process.env.APP_URL ? new URL('/workspace', process.env.APP_URL).href : '');
const sender = () => process.env.MAIL_FROM || 'DVC <documents@example.com>';

/** Send each person at most one reminder of a kind per version every 24 hours (or only once ever, for kinds that name their own date). */
async function send(db: Awaited<ReturnType<typeof database>>['db'], mail: ReturnType<typeof mailer>, doc: DocumentRecord,
  version: Version, person: Person, kind: string, subject: string, body: string, once = false) {
  if (!mail) return 'unavailable' as const;
  const reminders = db.collection<Reminder>('reminders');
  const recent = await reminders.findOne({ companyId: doc.companyId, versionId: version._id, userId: person._id, kind, ...(once ? {} : { at: { $gt: new Date(Date.now() - DAY).toISOString() } }) });
  if (recent) return 'skipped' as const;
  try {
    await mail.sendMail({ from: sender(), to: person.email, subject, text: `${body}${link() ? `\n\nOpen DVC: ${link()}` : ''}` });
  } catch { return 'failed' as const; }
  await reminders.insertOne({ _id: id(), companyId: doc.companyId, versionId: version._id, userId: person._id, kind, at: now() });
  return 'sent' as const;
}

async function outstanding(db: Awaited<ReturnType<typeof database>>['db'], companyId: string, only?: string) {
  const docs = await db.collection<DocumentRecord>('documents').find({ companyId, archived: false, acknowledge: true, publishedId: { $ne: null } }).toArray();
  const versions = await db.collection<Version>('versions').find({ _id: { $in: docs.map((doc) => doc.publishedId!) }, companyId, status: 'PUBLISHED' }).toArray();
  const people = await db.collection<Person>('people').find({ companyId, active: true, platform: false }).toArray();
  const acks = await db.collection<Acknowledgement>('acknowledgements').find({ companyId, versionId: { $in: versions.map((v) => v._id) } }).toArray();
  const done = new Set(acks.map((ack) => `${ack.versionId}:${ack.userId}`));
  return versions.filter((v) => !only || v._id === only).flatMap((version) => {
    const doc = docs.find((item) => item._id === version.documentId)!;
    return people.filter((person) => audience(person, doc) && !done.has(`${version._id}:${person._id}`)).map((person) => ({ doc, version, person }));
  });
}

/** Admins and publishers can nudge everyone who has not acknowledged a published version (or all of them). */
export async function remind(ctx: Context, data: Record<string, unknown>) {
  const companyId = tenant(ctx);
  if (!can(ctx.person, 'compliance.remind')) throw new HttpError(403, 'You cannot send reminders.');
  const mail = mailer();
  if (!mail) throw new HttpError(503, 'Email is not configured. Set SMTP_URL to send reminders.');
  const versionId = text(data.versionId, 100, 'Version', false) || undefined;
  const userId = text(data.userId, 100, 'User', false) || undefined;
  const rows = (await outstanding(ctx.db, companyId, versionId)).filter((row) => !userId || row.person._id === userId);
  const counts = { sent: 0, skipped: 0, failed: 0 };
  for (const { doc, version, person } of rows) {
    const result = await send(ctx.db, mail, doc, version, person, 'ack', `Action needed: acknowledge ${doc.title}`,
      `Hello ${person.name},\n\nPlease read and acknowledge "${doc.title}" (${doc.code}, version ${version.number}) in DVC.`);
    if (result !== 'unavailable') counts[result]++;
  }
  await audit(ctx, 'REMINDERS_SENT', versionId || 'all documents', `${counts.sent} sent · ${counts.skipped} already reminded today`);
  return counts;
}

/** Scheduled job: acknowledgement nudges three days after publication, and review-date warnings for document owners. */
export async function scheduledReminders(deps?: { db: Db; mail: NonNullable<ReturnType<typeof mailer>> }) {
  const db = deps?.db || (await database()).db;
  const mail = deps?.mail || mailer();
  if (!mail) return { skipped: 'SMTP_URL is not configured.' };
  const companies = await db.collection<Company>('companies').find({ active: true }).toArray();
  const result = { acknowledgements: 0, reviews: 0, reReviews: 0 };
  for (const company of companies) {
    for (const { doc, version, person } of await outstanding(db, company._id)) {
      if (!version.publishedAt || Date.parse(version.publishedAt) > Date.now() - 3 * DAY) continue;
      if (await send(db, mail, doc, version, person, 'ack-auto', `Reminder: acknowledge ${doc.title}`,
        `Hello ${person.name},\n\n"${doc.title}" (${doc.code}, version ${version.number}) is still waiting for your acknowledgement.`) === 'sent') result.acknowledgements++;
    }
    const horizon = new Date(Date.now() + 14 * DAY).toISOString().slice(0, 10);
    const due = await db.collection<Version>('versions').find({ companyId: company._id, status: 'PUBLISHED', reviewDueOn: { $ne: '', $lte: horizon } }).toArray();
    for (const version of due) {
      const doc = await db.collection<DocumentRecord>('documents').findOne({ _id: version.documentId, companyId: company._id, archived: false });
      const owner = doc && await db.collection<Person>('people').findOne({ _id: doc.ownerId, companyId: company._id, active: true });
      if (!doc || !owner) continue;
      if (await send(db, mail, doc, version, owner, 'review-due', `Review due ${version.reviewDueOn}: ${doc.title}`,
        `Hello ${owner.name},\n\n"${doc.title}" (${doc.code}, version ${version.number}) is due for review on ${version.reviewDueOn}. Upload a revision or extend the review date.`) === 'sent') result.reviews++;
    }
    result.reReviews += await reReviewReminders(db, mail, company);
  }
  return result;
}

/**
 * HR-portal style re-review reminders: from two days before a published version's review date (and once it has passed),
 * everyone who can revise the document gets one email per review date, with the open employee suggestions for it attached.
 * Nothing is created automatically; people decide whether to revise.
 */
async function reReviewReminders(db: Awaited<ReturnType<typeof database>>['db'], mail: NonNullable<ReturnType<typeof mailer>>, company: Company) {
  const horizon = new Date(Date.now() + (reviewWindowDays + 1) * DAY).toISOString().slice(0, 10);
  const due = (await db.collection<Version>('versions').find({ companyId: company._id, status: 'PUBLISHED', reviewDueOn: { $ne: '', $lte: horizon } }).toArray())
    .filter((version) => dueWithinWindow(version.reviewDueOn));
  if (!due.length) return 0;
  const defs = await roleDefsFor(db, company._id);
  const staff = (await db.collection<Person>('people').find({ companyId: company._id, active: true, platform: false }).toArray()).map((person) => withPermissions(person, defs));
  const departments = await db.collection<Department>('departments').find({ companyId: company._id }).toArray();
  let sent = 0;
  for (const version of due) {
    const doc = await db.collection<DocumentRecord>('documents').findOne({ _id: version.documentId, companyId: company._id, archived: false, publishedId: version._id });
    if (!doc) continue;
    const recipients = staff.filter((person) => can(person, 'doc.create') && (doc.ownerId === person._id || can(person, 'doc.archive')));
    if (!recipients.length) continue;
    const suggestions = await db.collection<Suggestion>('suggestions').find({ companyId: company._id, documentId: doc._id, status: 'OPEN' }).sort({ at: 1 }).toArray();
    const { subject, body } = reReviewMessage({ company: company.name, doc, version, daysLeft: daysUntil(version.reviewDueOn)!, suggestions, department: departments.find((item) => item._id === doc.departmentId)?.name });
    let delivered = 0;
    for (const person of recipients) {
      if (await send(db, mail, doc, version, person, `re-review:${version.reviewDueOn}`, subject, body, true) === 'sent') delivered++;
    }
    if (delivered) {
      sent += delivered;
      await db.collection<AuditEvent>('audit').insertOne({ _id: id(), companyId: company._id, actor: 'DVC scheduler', action: 'RE_REVIEW_REMINDER_SENT', target: doc.code,
        detail: `v${version.number} · review date ${version.reviewDueOn} · ${delivered} author${delivered === 1 ? '' : 's'} · ${suggestions.length} open suggestion${suggestions.length === 1 ? '' : 's'}`, at: now() });
    }
  }
  return sent;
}
