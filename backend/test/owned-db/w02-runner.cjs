const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { makeDocker } = require('./docker.cjs');
const { withOwnedDatabase } = require('./lifecycle.cjs');
const { SafetyError } = require('./guard.cjs');
const { createMigrationEnv, assertOwnedMigrationTarget, assertOwnedMigrationTargets } = require('./migration-guard.cjs');
const { forwardDiffArgs, inspectGeneratedSql, assertFreshOutput, publishMigration, migrationIdentifier } = require('./diff-generation.cjs');

const backend = path.resolve(__dirname, '../..');
const migrationRoot = path.join(backend, 'prisma/migrations');
const config = path.join(backend, 'test/prisma.config.ts');

async function migrationIds() {
  return (await fs.readdir(migrationRoot, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

async function historicalHashes() {
  const expected = {
    '20261027065603_init/migration.sql': 'FA6F6EC633634AAB5F48B66710C058228C1584613D880DA133DDA19594CDC5E8',
    'migration_lock.toml': 'BC487C02C71AD9CAE8694647129E3EA7F32B1FE7007D0A6CED064E51022CD3FB',
  };
  for (const [file, hash] of Object.entries(expected)) {
    const actual = createHash('sha256').update(await fs.readFile(path.join(migrationRoot, file))).digest('hex').toUpperCase();
    if (actual !== hash) throw new SafetyError('W02_HISTORICAL_BYTES_CHANGED');
  }
  return expected;
}

async function main(options, { runCommand }) {
  const state = { mode: options.mode, label: options.label, date: new Date().toISOString(), commands: [], databases: {}, generatedMigrations: [], success: false };
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
  let directory;
  const persist = async () => {
    if (directory) await fs.writeFile(path.join(directory, 'w02-results.json'), JSON.stringify(state, null, 2), { mode: 0o600 });
  };
  const observer = (kind) => ({
    async created(proof) {
      if (!directory) {
        directory = path.join(backend, 'test/.artifacts', `${options.label}-${proof.nonce}`);
        await fs.mkdir(directory, { recursive: true });
      }
      state.databases[kind] = { containerId: proof.containerId, nonce: proof.nonce, dockerEndpoint: proof.dockerEndpoint, image: proof.image, ownershipValidated: false, childrenClosed: false, containerRemoved: false };
      await persist();
    },
    async ready() { state.databases[kind].ownershipValidated = true; await persist(); },
    async childrenClosed() { state.databases[kind].childrenClosed = true; await persist(); },
    async removed() { state.databases[kind].containerRemoved = true; await persist(); },
    async refused() { state.databases[kind].cleanupRefused = true; await persist(); },
  });
  const command = async (args, display, env, onCleanup, settings = {}) => {
    const { requiresShadow = false, forwardDiff } = settings;
    if (controller.signal.aborted) throw new SafetyError('W00_INTERRUPTED');
    if (requiresShadow) assertOwnedMigrationTargets(env);
    else assertOwnedMigrationTarget(env);
    const entry = { command: display, workdir: backend, startedAt: new Date().toISOString(), exit: null };
    state.commands.push(entry); await persist();
    entry.exit = await runCommand(args, env, onCleanup, {
      requiresShadow, forwardDiff, signal: controller.signal,
      onDiagnostics(diagnostic) { entry.diagnostics = diagnostic; },
    });
    await persist();
    process.stdout.write(`[W02 command] ${display}; exit=${entry.exit}\n`);
    if (entry.exit !== 0) for (const message of entry.diagnostics.messages) process.stderr.write(`[W02 sanitized error] ${message}\n`);
    return entry.exit;
  };
  try {
    state.historicalHashes = await historicalHashes();
    const version = JSON.parse(await fs.readFile(path.join(backend, 'node_modules/prisma/package.json'), 'utf8')).version;
    if (version !== '7.9.1') throw new SafetyError('W02_PRISMA_VERSION_MISMATCH');
    state.prismaVersion = version;
    await withOwnedDatabase(await makeDocker(), async ({ proof, onCleanup }) => {
      const env = createMigrationEnv(proof);
      if (await command([path.join(backend, 'node_modules/@prisma/engines/scripts/postinstall.js')], 'node node_modules/@prisma/engines/scripts/postinstall.js', env, onCleanup) !== 0) throw new SafetyError('W00_ENGINE_SETUP_FAILED');
      const prisma = require.resolve('prisma/build/index.js');
      if (options.mode === 'w02-generate' && await command([prisma, 'format', '--config', config], 'node node_modules/prisma/build/index.js format --config test/prisma.config.ts', env, onCleanup) !== 0) throw new SafetyError('W02_SCHEMA_FORMAT_FAILED');
      state.schemaValidateExit = await command([prisma, 'validate', '--config', config], 'node node_modules/prisma/build/index.js validate --config test/prisma.config.ts', env, onCleanup);
      if (state.schemaValidateExit !== 0) throw new SafetyError('W02_SCHEMA_VALIDATION_FAILED');
      if (options.mode === 'w02-generate') {
        if (await command([prisma, 'migrate', 'deploy', '--config', config], 'node node_modules/prisma/build/index.js migrate deploy --config test/prisma.config.ts', env, onCleanup) !== 0) throw new SafetyError('W02_TARGET_MIGRATIONS_FAILED');
        state.sourceMigrations = await migrationIds();
        state.migrationIdentifier = migrationIdentifier(options.migrationName);
        const output = path.join(directory, 'generated-migration.sql');
        const settings = { schema: path.join(backend, 'prisma/schema.prisma'), config, outputRoot: directory, output };
        await assertFreshOutput(output, directory);
        const display = 'node node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --output <owned-artifact>/generated-migration.sql --config test/prisma.config.ts';
        state.diffExit = await command(forwardDiffArgs(prisma, settings), display, env, onCleanup, { forwardDiff: settings });
        const schemaBytes = await fs.readFile(settings.schema);
        const existing = new Set(['users', 'support_tickets', 'posts', 'swap_items', 'community_initiatives', 'initiative_participants', 'ratings', 'notifications', 'item_alerts', 'favorites']);
        const requiredTables = [...schemaBytes.toString('utf8').matchAll(/@@map\("([a-z_]+)"\)/g)].map((match) => match[1]).filter((table) => !existing.has(table));
        const inspected = await inspectGeneratedSql(output, state.diffExit, { requiredTables, secrets: [proof.password, env.DATABASE_URL] });
        await historicalHashes();
        await publishMigration(migrationRoot, state.migrationIdentifier, inspected);
        state.generatedMigrations = [state.migrationIdentifier];
        state.generatedSql = { [state.migrationIdentifier]: { source: 'actual Prisma migrate diff: owned deployed database -> complete schema', rawSha256: inspected.sha256, bytes: inspected.bytes, requiredNewTables: requiredTables.length, schemaSha256: createHash('sha256').update(schemaBytes).digest('hex') } };
        state.resolveAppliedIntentionallyReplacedByActualDeploy = true;
        // Generated SQL is UNAPPLIED until new manual safeguards and verification.
        await fs.copyFile(settings.schema, path.join(directory, 'generation-schema.prisma'));
        await persist();
      } else if (options.mode === 'w02-check') {
        state.clientGenerateExit = await command([prisma, 'generate', '--config', config], 'node node_modules/prisma/build/index.js generate --config test/prisma.config.ts', env, onCleanup);
        if (state.clientGenerateExit !== 0) throw new SafetyError('W00_CLIENT_GENERATION_FAILED');
      } else if (options.preflightOnly) {
        await require('./w02-verification.cjs').preflight({ env, onCleanup, directory, command, state, persist });
      } else {
        await require('./w02-verification.cjs').verifyEmpty({ env, onCleanup, directory, command, state, persist });
      }
    }, observer('target'));
    if (options.mode === 'w02-verify' && !options.preflightOnly) {
      const context = (proof, onCleanup) => ({ env: createMigrationEnv(proof), onCleanup, directory, command, state, persist });
      await withOwnedDatabase(await makeDocker(), async ({ proof, onCleanup }) => {
        await require('./w02-verification.cjs').verifyLegacy(context(proof, onCleanup), async (run) => {
          await withOwnedDatabase(await makeDocker(), ({ proof: restoredProof, onCleanup: restoredCleanup }) => run(context(restoredProof, restoredCleanup)), observer('recovery'));
        });
      }, observer('legacy'));
    }
    state.historicalHashes = await historicalHashes();
    state.success = true;
    process.exitCode = 0;
  } catch (error) {
    state.failure = error instanceof SafetyError ? error.code : 'W02_RUN_FAILED';
    process.exitCode = 1;
  } finally {
    process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);
    try { await persist(); }
    catch { state.failure ??= 'W00_EVIDENCE_FAILED'; process.exitCode = 1; }
    if (state.failure) process.stderr.write(`[W02 BLOCKED/failed] ${state.failure}; raw child output suppressed\n`);
    if (directory) process.stdout.write(`[W02 evidence] ${path.relative(backend, directory)}; ${Object.entries(state.databases).map(([kind, db]) => `${kind} removed=${db.containerRemoved}`).join(', ')}\n`);
    for (const id of state.generatedMigrations) process.stdout.write(`[W02 generated migration] ${id}\n`);
  }
}
module.exports = { main, historicalHashes, migrationIds };
