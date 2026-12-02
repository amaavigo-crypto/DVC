import { database, firebaseAdmin, id, identityProvider, invitation } from '../lib/server';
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
      db.collection('libraryEntries').createIndex({ companyId: 1, ownerId: 1, name: 1, _id: 1 }),
      db.collection('documents').createIndex({ companyId: 1, code: 1 }, { unique: true }),
      db.collection('versions').createIndex({ companyId: 1, documentId: 1, sequence: 1 }, { unique: true }),
      db.collection('acknowledgements').createIndex({ companyId: 1, versionId: 1, userId: 1 }, { unique: true }),
      db.collection('audit').createIndex({ companyId: 1, at: -1 }),
      db.collection('suggestions').createIndex({ companyId: 1, at: -1 }),
      db.collection('comments').createIndex({ companyId: 1, versionId: 1, at: 1 }),
      db.collection('reminders').createIndex({ companyId: 1, versionId: 1, userId: 1, at: -1 }),
    ]);
    const email = process.env.DVC_PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
    if (!email) { console.log('Database indexes are ready.'); return; }
    const account = await firebaseAdmin().getUserByEmail(email);
    const people = db.collection<Person>('people');
    const identities = db.collection<Identity>('identities');
    await client.withSession((session) => session.withTransaction(async () => {
      const identity = await identities.findOne({ provider: identityProvider(), subject: account.uid }, { session });
      const existing = await people.findOne({ email }, { session });
      if (identity || existing) {
        if (existing?.platform && !identity) throw new Error('This platform administrator already exists in DVC. Run npm run migrate:firebase -- --email with the administrator email to link Firebase.');
        if (!existing?.platform || identity?.userId !== existing._id) throw new Error('This identity is already linked to another DVC account.');
        return;
      }
      const userId = id();
      await people.insertOne({ _id: userId, name: account.displayName || 'Platform administrator', email,
        platform: true, active: true, companyId: null, roles: [], departmentId: null }, { session });
      await identities.insertOne({ _id: id(), provider: identityProvider(), subject: account.uid, userId }, { session });
    }));
    console.log('Database indexes and platform administrator are ready.');
    if (process.env.DVC_BOOTSTRAP_INVITE === 'true') {
      const invite = await invitation(email, 'platform administration');
      console.log(invite.sent ? 'Invitation emailed.' : 'Use Forgot password at /login to set the platform administrator password.');
    }
  } finally { await client.close(); }
}

bootstrap().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Bootstrap failed.');
  process.exitCode = 1;
});
