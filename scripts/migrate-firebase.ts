import { parseArgs } from 'node:util';
import { createFirebaseUser, database, firebaseAdmin, id, identityProvider, transaction } from '../lib/server';
import type { Identity, Person } from '../lib/model';

async function migrate() {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  const email = values.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Usage: npm run migrate:firebase -- --email user@example.com');
  }

  const { client, db } = await database();
  try {
    const person = await db.collection<Person>('people').findOne({ email, active: true });
    if (!person) throw new Error('No active DVC user has that email.');
    const provider = identityProvider();
    const identities = db.collection<Identity>('identities');
    const auth = firebaseAdmin();
    const linked = await identities.findOne({ provider, userId: person._id });

    if (linked) {
      const account = await auth.getUser(linked.subject);
      if (account.disabled) throw new Error('The linked Firebase account is disabled.');
      if (account.email?.toLowerCase() !== email) throw new Error('The linked Firebase account has a different email.');
      console.log('Firebase is already linked to this DVC user.');
      return;
    }

    let created = false;
    const account = await auth.getUserByEmail(email).catch(async (error: unknown) => {
      if ((error as { code?: string })?.code !== 'auth/user-not-found') throw error;
      const user = await createFirebaseUser(email, person.name);
      created = true;
      return user;
    });
    if (account.disabled) throw new Error('The Firebase account is disabled.');
    if (!created && !account.emailVerified) throw new Error('Verify the existing Firebase account’s email before linking it.');

    try {
      await transaction({ client }, async (session) => {
        const user = await db.collection<Person>('people').findOne({ _id: person._id, email, active: true }, { session });
        if (!user) throw new Error('The DVC user changed during migration. Retry after checking the account.');
        const bySubject = await identities.findOne({ provider, subject: account.uid }, { session });
        if (bySubject && bySubject.userId !== person._id) throw new Error('This Firebase identity belongs to a different DVC user.');
        const byUser = await identities.findOne({ provider, userId: person._id }, { session });
        if (byUser && byUser.subject !== account.uid) throw new Error('This DVC user already has a different Firebase identity.');
        if (!bySubject) await identities.insertOne({ _id: id(), provider, subject: account.uid, userId: person._id }, { session });
      });
    } catch (error) {
      // Delete only the Firebase user created by this run, after checking that the link did not commit.
      const observed = await identities.findOne({ provider, subject: account.uid }).catch(() => undefined);
      if (created && observed === null) await auth.deleteUser(account.uid).catch(() => console.warn('Firebase cleanup requires manual attention.'));
      if (observed?.userId !== person._id) throw error;
    }
    console.log(created ? 'Firebase user created and linked. The user can set their password via Forgot password on /login.'
      : 'Firebase linked. The existing Firebase credentials can be used to sign in.');
  } finally {
    await client.close();
  }
}

migrate().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Firebase identity migration failed.');
  process.exitCode = 1;
});
