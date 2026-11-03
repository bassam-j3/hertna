const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SafetyError } = require('./guard.cjs');
const { assertOwnedMigrationTarget } = require('./migration-guard.cjs');
const { completeSql } = require('./diff-generation.cjs');
const { sqlDiagnostics } = require('./sql-diagnostics.cjs');
const { runContracts } = require('./w02-contracts.cjs');

const backend = path.resolve(__dirname, '../..');
const EXPANSION = '20261102120000_w02_expansion';
const ORIGINAL = '20261027065603_init';
const migrations = path.join(backend, 'prisma/migrations');
const enumAddition = 'ALTER TYPE "InitiativeStatus" ADD VALUE \'CANCELLED\';';

function contractTrialBody(body) {
  if (body.split(enumAddition).length !== 2) throw new SafetyError('W02_ENUM_TRIAL_SETUP_REFUSED');
  return body.replace(enumAddition, '-- Exact enum addition was committed in this disposable fixture only.');
}

function migrationBody(sql) {
  completeSql(sql);
  const opening = /^(?:--[^\n]*\n|\s)*BEGIN;\s*/.exec(sql);
  if (!opening || !/\bCOMMIT;\s*$/.test(sql)) throw new SafetyError('W02_TRANSACTION_NOT_CLOSED');
  return sql.slice(opening[0].length).replace(/\bCOMMIT;\s*$/, '');
}

async function migrationChain() {
  const ids = (await fs.readdir(migrations, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  if (ids[0] !== ORIGINAL || ids[1] !== EXPANSION || ids.slice(1).some((id) => !/^\d{14}_w02_[a-z][a-z0-9_]*$/.test(id))) throw new SafetyError('W02_MIGRATION_CHAIN_REFUSED');
  return Promise.all(ids.map(async (identifier) => {
    const bytes = await fs.readFile(path.join(migrations, identifier, 'migration.sql'));
    return { identifier, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), ...(identifier === ORIGINAL ? {} : { body: migrationBody(bytes.toString('utf8')) }) };
  }));
}

async function candidate() {
  const chain = await migrationChain();
  const expansion = chain[1];
  return { ...expansion, body: chain.slice(1).map((migration) => migration.body).join('\n'), migrations: chain.map(({ body, ...metadata }) => metadata) };
}

async function historicalConfig(directory) {
  const root = path.join(directory, 'original-migrations');
  await fs.mkdir(path.join(root, ORIGINAL), { recursive: true });
  for (const file of [`${ORIGINAL}/migration.sql`, 'migration_lock.toml']) {
    await fs.copyFile(path.join(migrations, file), path.join(root, file), fs.constants.COPYFILE_EXCL);
  }
  const config = path.join(directory, 'original.config.ts');
  const source = `import { defineConfig } from 'prisma/config';\nimport { assertOwnedMigrationTarget } from ${JSON.stringify(path.join(__dirname, 'migration-guard.cjs'))};\nassertOwnedMigrationTarget();\nexport default defineConfig({ schema: ${JSON.stringify(path.join(backend, 'prisma/schema.prisma'))}, migrations: { path: ${JSON.stringify(root)} }, datasource: { url: process.env.DATABASE_URL! } });\n`;
  await fs.writeFile(config, source, { flag: 'wx' });
  return config;
}

async function openOwnedClient(env, onCleanup) {
  // Prove before importing a driver or opening a pool. No ambient defaults.
  assertOwnedMigrationTarget(env);
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: false, max: 1, connectionTimeoutMillis: 10000, idleTimeoutMillis: 5000, statement_timeout: 20000, query_timeout: 25000, application_name: 'haretna-w02-owned' });
  pool.on('error', () => {}); // An idle error is never a raw secret-bearing log.
  let client;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    client?.release(true);
    await pool.end();
  };
  onCleanup(close);
  client = await pool.connect();
  return { client, close };
}

async function preflight({ env, onCleanup, directory, command, state, persist }) {
  const migration = await candidate();
  state.candidate = { identifier: migration.identifier, bytes: migration.bytes, manualSha256: migration.sha256, migrations: migration.migrations };
  const config = await historicalConfig(directory);
  const prisma = require.resolve('prisma/build/index.js');
  if (await command([prisma, 'migrate', 'deploy', '--config', config], 'node node_modules/prisma/build/index.js migrate deploy --config <owned-artifact>/original.config.ts', env, onCleanup) !== 0) throw new SafetyError('W02_ORIGINAL_REPLAY_FAILED');
  const { client, close } = await openOwnedClient(env, onCleanup);
  let begun = false;
  try {
    await client.query('BEGIN'); begun = true;
    await client.query(migration.body);
    const result = await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'");
    if (result.rows[0].count !== 41) throw new SafetyError('W02_TABLE_INVENTORY_MISMATCH');
    await client.query('ROLLBACK'); begun = false;
    const original = await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'");
    if (original.rows[0].count !== 10) throw new SafetyError('W02_PREFLIGHT_ROLLBACK_FAILED');
    state.preflight = { ddlPassed: true, exactDdlRolledBack: true, originalTables: 10, expandedTables: 41, rolledBack: false, sqlContractsPending: true };
    // PostgreSQL 15 disallows using ADD VALUE until commit (55P04). Preserve
    // the exact rollback-only DDL trial above. Commit ONLY this enum in the
    // disposable original fixture, then repeat DDL/row contracts in a rollback
    // transaction. This is not Prisma migration application or live backfill.
    const trialBody = contractTrialBody(migration.body);
    await client.query(enumAddition);
    state.preflight.enumOnlyFixtureSetupCommitted = true;
    await client.query('BEGIN'); begun = true;
    await client.query(trialBody);
    state.sqlContracts = await runContracts(client, { onCheck(entry) {
      if (!entry.passed) process.stdout.write(`[W02 SQL failed] ${entry.name}; ${JSON.stringify(entry.diagnostic ?? { [entry.kind === 'rejection' ? 'expectedRejectionMissing' : 'successProbeFailed']: true })}\n`);
    } });
    await client.query('ROLLBACK'); begun = false;
    const restored = await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'");
    if (restored.rows[0].count !== 10) throw new SafetyError('W02_PREFLIGHT_ROLLBACK_FAILED');
    state.preflight.rolledBack = true;
    state.preflight.sqlContractsPending = false;
    await persist();
    if (state.sqlContracts.failed) throw new SafetyError('W02_SQL_CONTRACTS_FAILED');
    process.stdout.write(`[W02 SQL] ${state.sqlContracts.passed}/${state.sqlContracts.checks.length}; rollback=true\n`);
  } catch (error) {
    if (error.contractReport) state.sqlContracts = error.contractReport;
    if (!(error instanceof SafetyError)) state.lastSqlFailure = sqlDiagnostics(error);
    throw error;
  } finally {
    if (begun) {
      await client.query('ROLLBACK');
      if (state.preflight) state.preflight.rolledBack = true;
    }
    await close();
  }
}

async function deploy(context, config = path.join(backend, 'test/prisma.config.ts')) {
  const { command, env, onCleanup } = context;
  const exit = await command([require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--config', config], 'node node_modules/prisma/build/index.js migrate deploy --config <owned-config>', env, onCleanup);
  if (exit !== 0) throw new SafetyError('W02_ACTUAL_DEPLOY_FAILED');
  return exit;
}

async function assertApplied(client) {
  const rows = (await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY migration_name')).rows;
  const chain = await migrationChain();
  if (rows.length !== chain.length || rows.some((row, index) => row.migration_name !== chain[index].identifier || !row.finished_at || row.rolled_back_at)) throw new SafetyError('W02_MIGRATION_HISTORY_MISMATCH');
  if (rows.some((row, index) => row.checksum !== chain[index].sha256)) throw new SafetyError('W02_APPLIED_CHECKSUM_MISMATCH');
  return { migrations: rows.map((row) => row.migration_name), exactMigrationChecksums: true };
}

async function deployedContracts(client, state, key) {
  await client.query('BEGIN');
  try {
    state[key] = await runContracts(client, { onCheck(entry) {
      if (!entry.passed) process.stdout.write(`[W02 SQL failed] ${entry.name}; ${JSON.stringify(entry.diagnostic ?? { expectedRejectionMissing: true })}\n`);
    } });
    // Deferred graph constraints must also hold at the transaction boundary.
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    if (state[key].failed) throw new SafetyError('W02_SQL_CONTRACTS_FAILED');
    process.stdout.write(`[W02 ${key}] ${state[key].passed}/${state[key].checks.length}\n`);
  } catch (error) {
    if (error.contractReport) state[key] = error.contractReport;
    throw error;
  } finally { await client.query('ROLLBACK'); }
}

async function verifyEmpty(context) {
  const { env, onCleanup, state, command, directory } = context;
  const migration = await candidate();
  state.candidate = { identifier: migration.identifier, bytes: migration.bytes, manualSha256: migration.sha256, migrations: migration.migrations };
  state.emptyDeployExit = await deploy(context);
  const { client, close } = await openOwnedClient(env, onCleanup);
  try {
    state.emptyDeployment = await assertApplied(client);
    await deployedContracts(client, state, 'deployedSqlContracts');
    state.emptyRedeployExit = await deploy(context);
    await assertApplied(client);
    state.clientGenerateExit = await command([require.resolve('prisma/build/index.js'), 'generate', '--config', path.join(backend, 'test/prisma.config.ts')], 'node node_modules/prisma/build/index.js generate --config test/prisma.config.ts', env, onCleanup);
    if (state.clientGenerateExit !== 0) throw new SafetyError('W00_CLIENT_GENERATION_FAILED');
    state.schemaDriftExit = await command([require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-config-datasource', '--to-schema', path.join(backend, 'prisma/schema.prisma'), '--script', '--exit-code', '--output', path.join(directory, 'deployed-drift.sql'), '--config', path.join(backend, 'test/prisma.config.ts')], 'node node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --exit-code --output <owned-artifact>/deployed-drift.sql --config test/prisma.config.ts', env, onCleanup);
    if (state.schemaDriftExit !== 0) throw new SafetyError('W02_DEPLOYED_SCHEMA_DRIFT');
  } catch (error) {
    if (!(error instanceof SafetyError)) state.lastSqlFailure = sqlDiagnostics(error);
    throw error;
  } finally { await close(); }
}

async function inventoryChecks(client, state, key) {
  // Importing these modules opens no connection and executes no CLI.
  require('ts-node').register({ project: path.join(backend, 'tsconfig.json') });
  const { collectPilotInventory } = require('../../scripts/pilot-data-inventory.ts');
  const { planPilotBackfill } = require('../../scripts/pilot-backfill.ts');
  const assert = require('node:assert/strict');
  const rows = async () => {
    const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
    const result = {};
    const { identifier } = require('./w02-contracts.cjs');
    for (const { tablename } of tables) {
      // Compare the whole graph, including new eligibility/secret/purge fields,
      // using server-side digests so no row values leave PostgreSQL here.
      const table = tablename === '_prisma_migrations' ? '"_prisma_migrations"' : identifier(tablename);
      result[tablename] = (await client.query(`SELECT count(*)::int AS count, md5(COALESCE(string_agg(to_jsonb(t)::text, E'\\n' ORDER BY to_jsonb(t)::text), '')) AS digest FROM ${table} t`)).rows[0];
    }
    return result;
  };
  const before = await rows();
  let readOnlyQueries = 0;
  const observedClient = { async query(sql) {
    if (/^\s*(SELECT|WITH)\b/.test(sql)) {
      assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only, 'on');
      readOnlyQueries++;
    }
    return client.query(sql);
  } };
  const first = await collectPilotInventory(observedClient);
  const second = await collectPilotInventory(observedClient);
  assert.deepEqual(first, second);
  assert.equal(first.counts.legacyRoles.legacyAdmin, 1);
  assert.equal(first.counts.normalizedPhoneCollisions.digitCandidateCollisionGroups, 1);
  assert.equal(first.counts.swaps.multipleLiveWinnerRequests, 1);
  assert.equal(first.counts.swaps.orphanedPost, 1);
  assert.equal(first.counts.ratings.orphanedExchange, 1);
  assert.equal(first.counts.ratings.outOfRange, 1);
  assert.equal(first.counts.completedUnverified.unverifiedOrQuarantined, 1);
  assert.equal(first.counts.initiativeApprovalConflation.completedWithoutIndependentApproval, 1);
  assert.equal(first.counts.quarantine.legacyLedgerRows, 18);
  const plan = await planPilotBackfill(observedClient);
  assert.deepEqual(plan, await planPilotBackfill(observedClient));
  assert.equal(plan.requiresOperatorMapping, true);
  assert.equal(plan.plannedWrites, 0);
  assert.ok(readOnlyQueries > 0);
  assert.deepEqual(await rows(), before);
  state[key] = { repeatableInventory: true, repeatableDryRun: true, unchangedWholeGraph: true, readOnlyQueries, inventory: first, dryRun: plan };
}

async function verifyLegacy(context, withRecovery) {
  const { env, onCleanup, directory, state, persist } = context;
  const { seedLegacy, snapshot, assertPreserved, assertQuarantine } = require('./w02-legacy.cjs');
  const { backupCommand } = require('./w02-recovery.cjs');
  const originalConfig = await historicalConfig(directory);
  state.legacyOriginalDeployExit = await deploy(context, originalConfig);
  const { client, close } = await openOwnedClient(env, onCleanup);
  let backup;
  try {
    await seedLegacy(client);
    const before = await snapshot(client);
    backup = await backupCommand(context);
    state.backup = { exit: 0, bytes: backup.length, sha256: createHash('sha256').update(backup).digest('hex'), originalSyntheticTables: 10 };
    state.legacyExpansionDeployExit = await deploy(context);
    state.legacyDeployment = await assertApplied(client);
    state.legacyPreservation = await assertPreserved(client, before);
    state.legacyQuarantine = await assertQuarantine(client, before);
    await inventoryChecks(client, state, 'legacyInventory');
    await assertPreserved(client, before);
    await deployedContracts(client, state, 'legacySqlContracts');
    await persist();
    await withRecovery(async (recoveryContext) => {
      await backupCommand(recoveryContext, backup);
      state.restoreExit = 0;
      const restored = await openOwnedClient(recoveryContext.env, recoveryContext.onCleanup);
      try {
        state.restoredOriginalPreservation = await assertPreserved(restored.client, before);
        state.recoveryForwardDeployExit = await deploy(recoveryContext);
        state.recoveryDeployment = await assertApplied(restored.client);
        state.recoveryPreservation = await assertPreserved(restored.client, before);
        state.recoveryQuarantine = await assertQuarantine(restored.client, before);
        await inventoryChecks(restored.client, state, 'recoveryInventory');
        await deployedContracts(restored.client, state, 'recoverySqlContracts');
        await assertPreserved(restored.client, before);
      } finally { await restored.close(); }
    });
  } catch (error) {
    if (!(error instanceof SafetyError)) state.lastSqlFailure = sqlDiagnostics(error);
    throw error;
  } finally { backup?.fill(0); await close(); }
}

module.exports = { EXPANSION, ORIGINAL, candidate, migrationChain, migrationBody, contractTrialBody, historicalConfig, openOwnedClient, preflight, verifyEmpty, verifyLegacy };
