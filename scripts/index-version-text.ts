import { database } from '../lib/server';
import { indexVersion } from '../lib/version-text';

/** Makes every published version searchable by the Ask DVC assistant. Safe to run again: versions that are already indexed are skipped. */
async function run() {
  const { client, db } = await database();
  try {
    const done = new Set((await db.collection('versionText').find({}, { projection: { _id: 1 } }).toArray()).map((row) => String(row._id)));
    const versions = await db.collection('versions').find({ status: 'PUBLISHED' }, { projection: { _id: 1, companyId: 1 } }).toArray();
    const counts = { ok: 0, unreadable: 0, missing: 0 };
    for (const version of versions) if (!done.has(String(version._id))) counts[await indexVersion(db, String(version.companyId), String(version._id))]++;
    console.log(`Indexed ${counts.ok} published versions. ${counts.unreadable} had no readable text (scanned PDFs, videos or empty files).`);
  } finally { await client.close(); }
}
run().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
