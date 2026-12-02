import nodemailer from 'nodemailer';
import { audience, has, type Acknowledgement, type Company, type DocumentRecord, type Person, type Version } from './model';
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

/** Send each person at most one reminder of a kind per version every 24 hours. */
async function send(db: Awaited<ReturnType<typeof database>>['db'], mail: ReturnType<typeof mailer>, doc: DocumentRecord,
  version: Version, person: Person, kind: string, subject: string, body: string) {
  if (!mail) return 'unavailable' as const;
  const reminders = db.collection<Reminder>('reminders');
  const recent = await reminders.findOne({ companyId: doc.companyId, versionId: version._id, userId: person._id, kind, at: { $gt: new Date(Date.now() - DAY).toISOString() } });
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
  if (!has(ctx.person, 'admin', 'publisher')) throw new HttpError(403, 'Only administrators and publishers can send reminders.');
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
export async function scheduledReminders() {
  const { db } = await database();
  const mail = mailer();
  if (!mail) return { skipped: 'SMTP_URL is not configured.' };
  const companies = await db.collection<Company>('companies').find({ active: true }).toArray();
  const result = { acknowledgements: 0, reviews: 0 };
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
  }
  return result;
}
