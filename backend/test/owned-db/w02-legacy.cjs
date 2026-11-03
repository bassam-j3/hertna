const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { identifier } = require('./w02-contracts.cjs');

const TABLES = ['users', 'posts', 'swap_items', 'ratings', 'community_initiatives', 'initiative_participants', 'support_tickets', 'notifications', 'item_alerts', 'favorites'];
const FROZEN = TABLES.slice(0, 6);
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Deliberately invalid *synthetic* old data, never an application seed/backfill.
// Called only after original-only deploy through the proven owned entry point.
async function seedLegacy(client) {
  await client.query('BEGIN');
  try {
    await client.query(`
      ALTER TABLE swap_items DROP CONSTRAINT "swap_items_postId_fkey";
      ALTER TABLE swap_items DROP CONSTRAINT "swap_items_lenderId_fkey";
      ALTER TABLE ratings DROP CONSTRAINT "ratings_swapItemId_fkey";
      INSERT INTO users (id,name,"passwordHash",phone,"userType",lat,"updatedAt") VALUES
        ('legacy-requester','W02 synthetic requester','SYNTHETIC_NON_LOGIN_HASH','+1 555 000 0001','admin',91,'2026-01-01'),
        ('legacy-helper','W02 synthetic helper','SYNTHETIC_NON_LOGIN_HASH','15550000001','user',NULL,'2026-01-01');
      INSERT INTO posts (id,title,description,category,location,type,image,"userId","updatedAt") VALUES
        ('legacy-request','Synthetic legacy request','Synthetic text','synthetic','unknown','REQUEST','https://invalid.example/legacy-public.png','legacy-requester','2026-01-01'),
        ('legacy-offer','Synthetic legacy offer','Synthetic text','synthetic','unknown','OFFER',NULL,'legacy-requester','2026-01-01');
      INSERT INTO swap_items (id,title,"startDate","dueDate",status,"postId","borrowerId","lenderId","updatedAt") VALUES
        ('legacy-winner-a','Synthetic','2026-01-01','2026-01-02','ACCEPTED','legacy-request','legacy-requester','legacy-helper','2026-01-01'),
        ('legacy-winner-b','Synthetic','2026-01-01','2026-01-02','ACTIVE','legacy-request','legacy-requester','legacy-helper','2026-01-01'),
        ('legacy-completed','Synthetic','2026-01-01','2026-01-02','COMPLETED','legacy-request','legacy-requester','legacy-helper','2026-01-01'),
        ('legacy-orphan','Synthetic','2026-01-01','2026-01-02','PENDING','missing-post','legacy-requester','missing-helper','2026-01-01'),
        ('legacy-self','Synthetic','2026-01-01','2026-01-02','PENDING',NULL,'legacy-requester','legacy-requester','2026-01-01');
      INSERT INTO ratings (id,rating,comment,"swapItemId","authorId","targetUserId") VALUES
        ('legacy-rating-a',5,'Synthetic','legacy-completed','legacy-helper','legacy-requester'),
        ('legacy-rating-b',6,'Synthetic','legacy-completed','legacy-helper','legacy-requester'),
        ('legacy-rating-orphan',5,'Synthetic','missing-swap','legacy-helper','legacy-requester');
      INSERT INTO community_initiatives (id,title,description,date,time,location,status,"maxParticipants","organizerId","updatedAt") VALUES
        ('legacy-initiative','Synthetic initiative','Synthetic','unknown','unknown','unknown','COMPLETED',0,'legacy-requester','2026-01-01');
      INSERT INTO initiative_participants (id,"userId","initiativeId") VALUES ('legacy-membership','legacy-helper','legacy-initiative');
      INSERT INTO support_tickets (id,type,message,"userId","updatedAt") VALUES ('legacy-ticket','synthetic','Synthetic','legacy-helper','2026-01-01');
      INSERT INTO notifications (id,title,message,"userId") VALUES ('legacy-notification','Synthetic','Synthetic','legacy-helper');
      INSERT INTO item_alerts (id,query,category,"userId") VALUES ('legacy-alert','synthetic','synthetic','legacy-helper');
      INSERT INTO favorites (id,"userId","postId") VALUES ('legacy-favorite','legacy-helper','legacy-request');
    `);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

async function snapshot(client, columns) {
  const result = {};
  for (const table of TABLES) {
    const names = columns?.[table] ?? (await client.query('SELECT column_name FROM information_schema.columns WHERE table_schema=\'public\' AND table_name=$1 ORDER BY ordinal_position', [table])).rows.map((row) => row.column_name);
    const rows = (await client.query(`SELECT ${names.map(identifier).join(',')} FROM ${identifier(table)} ORDER BY id`)).rows;
    result[table] = { columns: names, count: rows.length, sha256: hash(rows) };
  }
  return result;
}

async function assertPreserved(client, before) {
  const columns = Object.fromEntries(TABLES.map((table) => [table, before[table].columns]));
  assert.deepEqual(await snapshot(client, columns), before);
  return { tables: TABLES.length, rows: Object.values(before).reduce((sum, entry) => sum + entry.count, 0), fingerprint: hash(before) };
}

async function assertQuarantine(client, before) {
  const checks = [];
  const probe = async (name, action) => { await action(); checks.push({ name, passed: true }); };
  await probe('migration captured every historical ID without invented eligibility', async () => {
    const captured = (await client.query('SELECT "tableName",count(*)::int AS count FROM legacy_quarantine GROUP BY "tableName" ORDER BY "tableName"')).rows;
    assert.deepEqual(captured, TABLES.map((table) => ({ tableName: table, count: before[table].count })).sort((a,b) => a.tableName.localeCompare(b.tableName)));
    for (const table of FROZEN) {
      const count = (await client.query(`SELECT count(*)::int AS count FROM ${identifier(table)} WHERE "legacyFrozen" AND "recordContract"='QUARANTINED'`)).rows[0].count;
      assert.equal(count, before[table].count);
    }
    assert.equal((await client.query('SELECT count(*)::int AS count FROM users WHERE role IS NOT NULL OR "neighborhoodId" IS NOT NULL OR "normalizedPhone" IS NOT NULL OR "phoneVerifiedAt" IS NOT NULL OR admission IS NOT NULL')).rows[0].count, 0);
    assert.equal((await client.query('SELECT count(*)::int AS count FROM swap_items WHERE "verifiedCompletedAt" IS NOT NULL OR "currentAcceptedTermsId" IS NOT NULL')).rows[0].count, 0);
    assert.equal((await client.query('SELECT count(*)::int AS count FROM community_initiatives WHERE "moderationStatus" IS NOT NULL OR "reviewerId" IS NOT NULL OR "completedAt" IS NOT NULL')).rows[0].count, 0);
    for (const table of ['neighborhoods','committee_assignments','consent_grants','exchange_confirmations']) assert.equal((await client.query(`SELECT count(*)::int AS count FROM ${identifier(table)}`)).rows[0].count,0);
  });
  for (const table of TABLES) {
    for (const operation of ['UPDATE', 'DELETE']) await probe(`${table}: historical ${operation.toLowerCase()} rejected`, async () => {
      await client.query('BEGIN');
      let rejected = false;
      try { await client.query(operation === 'UPDATE' ? `UPDATE ${identifier(table)} SET id=id` : `DELETE FROM ${identifier(table)}`); }
      catch (error) { assert.equal(error.code, '23514'); rejected = true; }
      finally { await client.query('ROLLBACK'); }
      assert.equal(rejected, true);
    });
  }
  await probe('historical markers cannot be cleared or minted', async () => {
    for (const sql of ['UPDATE users SET "legacyFrozen"=false', 'DELETE FROM legacy_quarantine', 'TRUNCATE swap_items CASCADE']) {
      await client.query('BEGIN'); let rejected = false;
      try { await client.query(sql); } catch (error) { assert.equal(error.code, '23514'); rejected = true; }
      finally { await client.query('ROLLBACK'); }
      assert.equal(rejected,true);
    }
  });
  return { checks, passed: checks.length, failed: 0, skipped: 0 };
}

module.exports = { seedLegacy, snapshot, assertPreserved, assertQuarantine };
