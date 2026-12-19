const fs = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const { spawn, fork, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { randomBytes } = require('node:crypto');
const { makeDocker } = require('./owned-db/docker.cjs');
const { withOwnedDatabase } = require('./owned-db/lifecycle.cjs');
const {
  SafetyError, cleanEnvironment, createChildEnv, assertOwnedDatabase,
} = require('./owned-db/guard.cjs');
const { assertOwnedMigrationTargets, assertOwnedMigrationTarget } = require('./owned-db/migration-guard.cjs');
const { assertForwardDiffCommand } = require('./owned-db/diff-generation.cjs');
const { prismaDiagnostics } = require('./owned-db/prisma-diagnostics.cjs');

const backend = path.resolve(__dirname, '..');
const artifacts = path.join(__dirname, '.artifacts');
const exec = promisify(execFile);

function parseArgs(argv) {
  const mode = argv.shift() ?? 'e2e';
  if (!['e2e', 'smoke', 'diagnose', 'browser', 'w02-generate', 'w02-verify', 'w02-check'].includes(mode)) throw new SafetyError('W00_MODE_REFUSED');
  const options = { mode, label: `w00-${mode}`, webWorktree: undefined, failAt: undefined, migrationName: undefined, preflightOnly: false, jestArgs: [], browserArgs: [] };
  while (argv.length) {
    const arg = argv.shift();
    if (arg === '--label') options.label = argv.shift();
    else if (arg === '--web-worktree') options.webWorktree = argv.shift();
    else if (arg === '--fail-at') options.failAt = argv.shift();
    else if (arg === '--name' && mode === 'w02-generate') options.migrationName = argv.shift();
    else if (arg === '--preflight' && mode === 'w02-verify' && !options.preflightOnly) options.preflightOnly = true;
    else if (arg === '--' && mode === 'browser') { options.browserArgs.push(...argv); break; }
    else if (mode === 'e2e' && ['--runInBand', '--detectOpenHandles'].includes(arg)) options.jestArgs.push(arg);
    else if (mode === 'e2e' && ['--testNamePattern', '--testPathPatterns'].includes(arg) && argv.length) options.jestArgs.push(arg, argv.shift());
    else throw new SafetyError('W00_ARGUMENT_REFUSED');
  }
  if (typeof options.label !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(options.label)) throw new SafetyError('W00_LABEL_REFUSED');
  if (options.failAt && !['db-start', 'api-start'].includes(options.failAt)) throw new SafetyError('W00_FAILURE_STAGE_REFUSED');
  if (mode === 'browser' && (!options.webWorktree || !path.isAbsolute(options.webWorktree))) throw new SafetyError('W00_WEB_WORKTREE_REQUIRED');
  if (mode === 'w02-generate' && !/^w02_[a-z][a-z0-9_]{1,48}$/.test(options.migrationName ?? '')) throw new SafetyError('W02_MIGRATION_NAME_REFUSED');
  if (mode.startsWith('w02-') && (options.failAt || options.webWorktree)) throw new SafetyError('W00_ARGUMENT_REFUSED');
  return options;
}

async function unusedLoopbackPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve, reject) => { server.close((error) => error ? reject(error) : resolve()); });
  if (port === 5432) return unusedLoopbackPort();
  return port;
}

// Each shutdown phase is bounded, including actual stdio/IPC closure after a
// successful signal. A pending/rejected operation remains observed by the race.
async function completesWithinShutdownDeadline(promise) {
  let timer;
  try {
    return await Promise.race([
      promise.then(() => true),
      new Promise((resolve) => { timer = setTimeout(() => resolve(false), 5000); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function terminate(child, exited) {
  const running = () => child.exitCode === null && child.signalCode === null;
  const pid = child.pid;
  if (running()) {
    if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) throw new SafetyError('W00_CHILD_CLEANUP_FAILED');
    if (process.platform === 'win32') {
      let completed;
      try {
        completed = await completesWithinShutdownDeadline(exec('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }));
      } catch { if (running()) throw new SafetyError('W00_CHILD_CLEANUP_FAILED'); }
      if (completed === false) throw new SafetyError('W00_CHILD_CLOSE_TIMEOUT');
    } else {
      try { process.kill(-pid, 'SIGTERM'); }
      catch { if (running()) throw new SafetyError('W00_CHILD_CLEANUP_FAILED'); }
      if (await completesWithinShutdownDeadline(exited)) return;
      // Only the still-running child of our detached spawn owns this group.
      // Do not signal a possibly reused PID once its exit has been observed.
      if (running()) {
        try { process.kill(-pid, 'SIGKILL'); }
        catch { if (running()) throw new SafetyError('W00_CHILD_CLEANUP_FAILED'); }
      }
    }
  }
  if (!await completesWithinShutdownDeadline(exited)) throw new SafetyError('W00_CHILD_CLOSE_TIMEOUT');
}

function observeExit(child) {
  let onError;
  let onClose;
  const exited = new Promise((resolve, reject) => {
    onError = () => reject(new SafetyError('W00_CHILD_START_FAILED'));
    // Final IPC messages (including pool-closure acknowledgement) can still be
    // pending at exit. Wait for stdio/IPC closure before declaring completion.
    onClose = (code) => resolve(code ?? 1);
    child.on('error', onError);
    child.once('close', onClose);
  });
  return { exited, dispose() {
    child.removeListener('error', onError);
    child.removeListener('close', onClose);
  } };
}

function observeTermination(child) {
  const { exited, dispose } = observeExit(child);
  let failure;
  let deadlineExpired = false;
  let pending = Promise.resolve(true);
  let failed;
  const failureObserved = new Promise((resolve) => { failed = resolve; });
  const request = () => {
    // Timers/signals cannot await. Every request is caught immediately, retained
    // in this lifecycle, and serialized with cleanup's retry of the exact child.
    pending = pending.then(async () => {
      // A closure deadline is terminal: retrying cannot prove closure and must
      // not restart timers or repeatedly signal a potentially stale group.
      if (deadlineExpired) return false;
      try { await terminate(child, exited); return true; }
      catch (error) {
        deadlineExpired = error instanceof SafetyError && error.code === 'W00_CHILD_CLOSE_TIMEOUT';
        failure = new SafetyError('W00_CHILD_CLEANUP_FAILED');
        failed();
        return false;
      }
    });
    return pending;
  };
  return {
    exited,
    request,
    async wait() {
      const code = await Promise.race([exited, failureObserved]);
      await pending;
      if (failure) throw failure;
      return code;
    },
    async close() {
      try {
        await request();
        if (failure) throw failure;
      } finally {
        dispose();
        if (failure) {
          // Report failed closure honestly but let the parent finish exact DB
          // teardown and exit. Unref does not invent child/pool closure.
          child.unref();
          child.stdout.unref?.();
          child.stderr.unref?.();
          child.channel?.unref();
        }
      }
    },
  };
}

async function runCommand(args, env, onCleanup, { cwd = backend, timeout = 180000, signal, requiresShadow = false, forwardDiff, onDiagnostics } = {}) {
  if (forwardDiff) { assertForwardDiffCommand(args, forwardDiff); assertOwnedMigrationTarget(env); }
  if (requiresShadow) assertOwnedMigrationTargets(env);
  else assertOwnedDatabase(env);
  const child = spawn(process.execPath, args, {
    cwd, env, stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true, detached: process.platform !== 'win32',
  });
  // Never forward child stdout/stderr: Prisma/npm/errors may contain secrets.
  let captured = '';
  const collect = (chunk) => { if (captured.length < 128 * 1024) captured += chunk.toString().slice(0, 128 * 1024 - captured.length); };
  if (onDiagnostics) { child.stdout.on('data', collect); child.stderr.on('data', collect); }
  else { child.stdout.resume(); child.stderr.resume(); }
  const stopping = observeTermination(child);
  onCleanup(stopping.close);
  const timer = setTimeout(stopping.request, timeout);
  const abort = stopping.request;
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  try {
    const code = await stopping.wait();
    if (onDiagnostics) await onDiagnostics(prismaDiagnostics(captured));
    return code;
  } finally {
    captured = '';
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
    if (onDiagnostics) { child.stdout.removeListener('data', collect); child.stderr.removeListener('data', collect); }
  }
}

async function startApi(env, onCleanup, runtime) {
  assertOwnedDatabase(env);
  const child = fork(path.join(__dirname, 'owned-db/api-child.cjs'), [], {
    cwd: runtime, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true, detached: process.platform !== 'win32',
  });
  child.stdout.resume();
  child.stderr.resume();
  const stopping = observeTermination(child);
  const { exited } = stopping;
  let closed = false;
  const acknowledge = (message) => { if (message?.type === 'closed' && message.poolsClosed === true) closed = true; };
  child.on('message', acknowledge);
  onCleanup(async () => {
    const timer = setTimeout(stopping.request, 15000);
    try {
      if (!closed && child.connected) {
        // A startup failure may disconnect between the check and send. Its
        // already-running shutdown is still observed below, not a send failure.
        child.send({ type: 'stop' }, () => {});
      }
      await stopping.wait();
      if (!closed) throw new SafetyError('W00_API_CLEANUP_FAILED');
    } finally {
      clearTimeout(timer);
      try { await stopping.close(); }
      finally { child.removeListener('message', acknowledge); }
    }
  });
  return new Promise((resolve, reject) => {
    const finish = () => { clearTimeout(timer); child.removeListener('message', startup); };
    const startup = (message) => {
      if (message?.type === 'ready') { finish(); resolve(message); }
      if (message?.type === 'failure') { finish(); reject(new SafetyError('W00_API_STARTUP_FAILED')); }
    };
    const timer = setTimeout(() => { finish(); reject(new SafetyError('W00_API_STARTUP_TIMEOUT')); }, 60000);
    child.on('message', startup);
    void exited.then(() => { finish(); reject(new SafetyError('W00_API_EXITED_EARLY')); }, (error) => { finish(); reject(error); });
  });
}

async function npmCli() {
  const nodeBin = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeBin, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(nodeBin, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  for (const candidate of candidates) {
    try { if ((await fs.stat(candidate)).isFile()) return candidate; } catch { /* try next explicit CLI path */ }
  }
  try {
    const resolved = await fs.realpath(path.join(nodeBin, 'npm'));
    if (resolved.endsWith('.js') && (await fs.stat(resolved)).isFile()) return resolved;
  } catch { /* try validated npm_execpath */ }
  const npmExecPath = process.env.npm_execpath;
  if (
    typeof npmExecPath === 'string'
    && path.isAbsolute(npmExecPath)
    && path.basename(npmExecPath) === 'npm-cli.js'
  ) {
    try { if ((await fs.stat(npmExecPath)).isFile()) return npmExecPath; } catch { /* no usable npm CLI */ }
  }
  throw new SafetyError('W00_NPM_CLI_UNAVAILABLE');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.mode.startsWith('w02-')) {
    return require('./owned-db/w02-runner.cjs').main(options, { runCommand, npmCli });
  }
  let frontend;
  if (options.mode === 'browser') {
    frontend = path.join(path.resolve(options.webWorktree), 'frontend');
    const manifest = JSON.parse(await fs.readFile(path.join(frontend, 'package.json'), 'utf8'));
    if (typeof manifest.scripts?.['test:e2e'] !== 'string') throw new SafetyError('W00_WEB_HARNESS_NOT_READY');
  }
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  let runDirectory;
  let runtime;
  let state = { mode: options.mode, label: options.label, date: new Date().toISOString(), ownershipValidated: false, containerRemoved: false, childrenClosed: false };
  const persist = async () => {
    if (runDirectory) await fs.writeFile(path.join(runDirectory, 'lifecycle.json'), JSON.stringify(state, null, 2), { mode: 0o600 });
  };
  let childResult = 0;
  try {
    const docker = await makeDocker({ failAfterStart: options.failAt === 'db-start' });
    await withOwnedDatabase(docker, async ({ proof, onCleanup }) => {
      if (controller.signal.aborted) throw new SafetyError('W00_INTERRUPTED');
      const env = createChildEnv(proof, randomBytes(64).toString('base64url'));
      env.TS_NODE_PROJECT = path.join(__dirname, 'tsconfig.json');
      env.HARETNA_W00_RESULT_FILE = path.join(runDirectory, options.mode === 'diagnose' ? 'diagnostics.json' : 'backend-results.json');
      // npm ci intentionally skipped lifecycle scripts so Prisma could not
      // discover a normal .env/config. Install only the locked engine binaries
      // here, after proof, before invoking the explicit test Prisma config.
      const engineCode = await runCommand([
        path.join(backend, 'node_modules/@prisma/engines/scripts/postinstall.js'),
      ], env, onCleanup, { signal: controller.signal });
      if (engineCode !== 0) throw new SafetyError('W00_ENGINE_SETUP_FAILED');
      const prismaCli = require.resolve('prisma/build/index.js');
      for (const command of ['migrate', 'generate']) {
        const args = command === 'migrate'
          ? [prismaCli, 'migrate', 'deploy', '--config', path.join(__dirname, 'prisma.config.ts')]
          : [prismaCli, 'generate', '--config', path.join(__dirname, 'prisma.config.ts')];
        const code = await runCommand(args, env, onCleanup, { signal: controller.signal });
        if (code !== 0) throw new SafetyError(command === 'migrate' ? 'W00_MIGRATIONS_FAILED' : 'W00_CLIENT_GENERATION_FAILED');
      }
      state.currentMigrationsApplied = true;
      await persist();
      if (options.mode === 'e2e') {
        childResult = await runCommand([
          require.resolve('jest/bin/jest'), '--config', path.join(__dirname, 'jest-e2e.json'),
          '--runInBand', ...options.jestArgs,
        ], env, onCleanup, { signal: controller.signal });
        const report = JSON.parse(await fs.readFile(env.HARETNA_W00_RESULT_FILE, 'utf8'));
        state.tests = { passed: report.passed, failed: report.failed, skipped: report.skipped, startupFailures: report.startupFailures };
        for (const entry of report.tests.filter((entry) => entry.status === 'failed')) {
          process.stdout.write(`[W00 RED] ${entry.name} (${entry.codes.join(',') || 'W00_TEST_FAILURE'})\n`);
        }
        process.stdout.write(`[W00 tests] passed=${report.passed} failed=${report.failed} skipped=${report.skipped} startupFailures=${report.startupFailures}\n`);
      } else {
        const webPort = await unusedLoopbackPort();
        env.HARETNA_WEB_URL = `http://127.0.0.1:${webPort}`;
        if (options.failAt === 'api-start') env.HARETNA_W00_FAIL_API_START = '1';
        const api = await startApi(env, onCleanup, runtime);
        if (!/^http:\/\/127\.0\.0\.1:\d+\/api$/.test(api.apiUrl) || api.fixtures?.synthetic !== true) throw new SafetyError('W00_API_TARGET_REFUSED');
        state.apiStarted = true;
        state.apiPort = Number(new URL(api.apiUrl).port);
        await persist();
        if (options.mode === 'diagnose') {
          const diagnosticEnv = { ...env, HARETNA_API_URL: api.apiUrl, HARETNA_FIXTURES_JSON: JSON.stringify(api.fixtures) };
          childResult = await runCommand([
            '-r', require.resolve('ts-node/register/transpile-only'), path.join(__dirname, 'pilot-diagnostics.ts'),
          ], diagnosticEnv, onCleanup, { signal: controller.signal });
          if (childResult !== 0) throw new SafetyError('W00_DIAGNOSTICS_FAILED');
          const report = JSON.parse(await fs.readFile(env.HARETNA_W00_RESULT_FILE, 'utf8'));
          for (const observation of report.observations) process.stdout.write(`[W00 DEFERRED, NOT SECURITY PASS] ${observation.name}: ${observation.outcome}${observation.winnerCount === undefined ? '' : ` count=${observation.winnerCount}`}\n`);
        } else if (options.mode === 'browser') {
          const webEnv = {
            ...cleanEnvironment(), NODE_ENV: 'test',
            HARETNA_API_URL: api.apiUrl,
            VITE_API_URL: api.apiUrl,
            VITE_API_BASE_URL: api.apiUrl,
            HARETNA_WEB_URL: env.HARETNA_WEB_URL,
            HARETNA_WEB_PORT: String(webPort),
            HARETNA_FIXTURES_JSON: JSON.stringify(api.fixtures),
            HARETNA_ARTIFACT_DIR: path.join(runDirectory, 'browser'),
          };
          // Re-prove in the parent, but never give DB proof/URL or JWT signing
          // configuration to the web process. Its only backend interface is HTTP.
          assertOwnedDatabase(env);
          const child = spawn(process.execPath, [await npmCli(), 'run', 'test:e2e', '--', ...options.browserArgs], {
            cwd: frontend, env: webEnv, stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true, detached: process.platform !== 'win32',
          });
          child.stdout.resume(); child.stderr.resume();
          const stopping = observeTermination(child);
          onCleanup(stopping.close);
          childResult = await stopping.wait();
          process.stdout.write(`[W00 browser] test:e2e exit=${childResult}; child output suppressed to protect credentials\n`);
        } else process.stdout.write('[W00 smoke] actual API and synthetic fixtures started\n');
      }
      state.childExit = childResult;
    }, {
      async created(proof) {
        await fs.mkdir(artifacts, { recursive: true });
        const candidate = path.join(artifacts, `${options.label}-${proof.nonce}`);
        await fs.mkdir(candidate);
        runDirectory = candidate;
        state = { ...state, containerId: proof.containerId, containerName: proof.containerName, nonce: proof.nonce, dockerEndpoint: proof.dockerEndpoint, image: proof.image, database: proof.database };
        runtime = path.join(runDirectory, 'runtime');
        await fs.mkdir(runtime);
        await fs.writeFile(path.join(runtime, '.owned-runtime'), proof.nonce, { mode: 0o600 });
        await persist();
      },
      async ready(proof) { state.ownershipValidated = true; state.dbPort = proof.port; await persist(); },
      async childrenClosed() { state.childrenClosed = true; await persist(); },
      async removed() { state.containerRemoved = true; await persist(); },
      async refused() { state.cleanupRefused = true; await persist(); },
    });
    process.exitCode = controller.signal.aborted ? 130 : childResult;
  } catch (error) {
    const code = error instanceof SafetyError ? error.code : 'W00_RUN_FAILED';
    state.failure = code;
    if (code === 'W00_EVIDENCE_FAILED') state.evidenceFailure = code;
    process.exitCode = 1;
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
    if (runtime) {
      try {
        const marker = await fs.readFile(path.join(runtime, '.owned-runtime'), 'utf8');
        if (marker !== state.nonce || path.dirname(runtime) !== runDirectory) throw new SafetyError('W00_RUNTIME_CLEANUP_REFUSED');
        // Exact nonce-marked upload sandbox only; retain safe evidence records.
        await fs.rm(runtime, { recursive: true });
      } catch (error) {
        state.runtimeCleanupFailure = error instanceof SafetyError ? error.code : 'W00_RUNTIME_CLEANUP_FAILED';
        state.failure = state.runtimeCleanupFailure;
        process.exitCode = 1;
      }
    }
    // Neither disk-full nor a permission error may escape before resource
    // teardown or suppress the safe final failure signal. Never print fs errors.
    if (runDirectory) {
      try { await persist(); }
      catch {
        state.evidenceFailure = 'W00_EVIDENCE_FAILED';
        state.failure ??= state.evidenceFailure;
        process.exitCode = 1;
      }
    }
    if (state.failure) {
      process.stderr.write(`[W00 refused/failed] ${state.failure}${state.evidenceFailure ? '; evidenceFailure=W00_EVIDENCE_FAILED' : ''}; no credentials or child output emitted\n`);
    }
    if (runDirectory) {
      process.stdout.write(`[W00 evidence] ${path.relative(backend, runDirectory)}; exact owned container removed=${state.containerRemoved}\n`);
    }
  }
}

if (require.main === module) {
  main().catch(() => { process.stderr.write('[W00 refused/failed] W00_RUN_FAILED\n'); process.exitCode = 1; });
}

module.exports = { parseArgs, unusedLoopbackPort, npmCli };
