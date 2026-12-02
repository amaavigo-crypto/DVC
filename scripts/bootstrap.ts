import { clerkApi, database, id, identityProvider } from '../lib/server';
import { verifiedPrimaryEmail } from '../lib/identity';
import type { Identity, Person } from '../lib/model';

async function bootstrap() {
  const { client, db } = await database();
  try {
    await Promise.all([
      db.collection('identities').createIndex({ provider: 1, subject: 1 }, { unique: true }),
      db.collection('identities').createIndex({ userId: 1 }),
      db.collection('identities').createIndex({ provider: 1, userId: 1 }, { unique: true }),
      db.collection('people').createIndex({ email: 1 }, { unique: true }),
      db.collection('people').createIndex({ companyId: 1, name: 1 }),
      db.collection('departments').createIndex({ companyId: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } }),
      db.collection('documents').createIndex({ companyId: 1, code: 1 }, { unique: true }),
      db.collection('versions').createIndex({ companyId: 1, documentId: 1, sequence: 1 }, { unique: true }),
      db.collection('acknowledgements').createIndex({ companyId: 1, versionId: 1, userId: 1 }, { unique: true }),
      db.collection('audit').createIndex({ companyId: 1, at: -1 }),
      db.collection('suggestions').createIndex({ companyId: 1, at: -1 }),
    ]);
    const email = process.env.DVC_PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
    if (!email) { console.log('Database indexes are ready.'); return; }
    const matches = await clerkApi().users.getUserList({ emailAddress: [email], limit: 2 });
    const accounts = matches.data.filter((candidate) => verifiedPrimaryEmail(candidate) === email);
    if (accounts.length !== 1) throw new Error('Create exactly one Clerk user with this verified primary email before bootstrapping.');
    const [account] = accounts;
    const people = db.collection<Person>('people');
    const identities = db.collection<Identity>('identities');
    await client.withSession((session) => session.withTransaction(async () => {
      const identity = await identities.findOne({ provider: identityProvider, subject: account.id }, { session });
      const existing = await people.findOne({ email }, { session });
      if (identity) {
        if (!existing?.platform || identity.userId !== existing._id) throw new Error('This identity is already linked to a company.');
        return;
      }
      if (existing && !existing.platform) throw new Error('This email is already assigned to a company.');
      const userId = existing?._id || id();
      if (!existing) await people.insertOne({ _id: userId, name: [account.firstName, account.lastName].filter(Boolean).join(' ') || 'Platform administrator',
        email, platform: true, active: true, companyId: null, roles: [], departmentId: null }, { session });
      await identities.insertOne({ _id: id(), provider: identityProvider, subject: account.id, userId }, { session });
    }));
    console.log('Database indexes and platform administrator are ready.');
  } finally { await client.close(); }
}

bootstrap().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Bootstrap failed.');
  process.exitCode = 1;
});
