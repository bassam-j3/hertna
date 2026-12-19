const assert = require('node:assert/strict');
const test = require('node:test');
const { parseArgs, unusedLoopbackPort } = require('../run-owned.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { EventEmitter, getEventListeners } = require('node:events');
const { withOwnedDatabase } = require('./lifecycle.cjs');
const guard = require('./guard.cjs');
const { exampleProof, exampleInspection } = require('./test-fixtures.cjs');

// Replace only external process/clock/filesystem seams. Evaluate the actual
// runner and use the actual owned lifecycle and proof validation, not a model
// of their cleanup behavior. No Docker or database connection occurs here.
function runnerSeams({ failures = 1, evidenceFailureAt, failAt, runtimeMarker, platform = 'win32', onSignal, onTaskkill } = {}) {
  const filename = path.resolve(__dirname, '../run-owned.cjs');
  const realRequire = createRequire(filename);
  const timers = new Map();
  const events = [];
  const launches = [];
  let state;
  const output = [];
  const child = new EventEmitter();
  Object.assign(child, {
    pid: 12345, exitCode: null, signalCode: null, connected: true,
    stdout: { resume() {}, unref() {} }, stderr: { resume() {}, unref() {} },
    unref() {}, channel: { unref() {} },
    send() { events.push('stop'); },
  });
  const close = (code = 0, signal = null) => {
    child.exitCode = code;
    child.signalCode = signal;
    child.connected = false;
    events.push('child-close');
    child.emit('close', code, signal);
  };
  const sandbox = {
    require(name) {
      if (name === 'node:child_process') return {
        spawn(_command, _args, options) { launches.push(options); return child; },
        fork(_filename, _args, options) { launches.push(options); return child; },
        execFile(_command, _args, _options, callback) {
          events.push('terminate');
          if (onTaskkill) return onTaskkill(callback);
          queueMicrotask(() => {
            if (failures-- > 0) callback(new Error('synthetic termination failure'));
            else { close(1); callback(null, '', ''); }
          });
        },
      };
      if (name === './owned-db/guard.cjs') return {
        ...guard,
        assertOwnedDatabase: (env) => guard.assertOwnedDatabase(env, exampleInspection),
      };
      if (name === './owned-db/migration-guard.cjs') {
        const migration = realRequire(name);
        return { ...migration, assertOwnedMigrationTargets: (env) => migration.assertOwnedMigrationTargets(env, exampleInspection), assertOwnedMigrationTarget: (env) => migration.assertOwnedMigrationTarget(env, exampleInspection) };
      }
      if (name === './owned-db/docker.cjs') return { makeDocker: async () => docker };
      if (name === 'node:fs/promises') return {
        async mkdir() {},
        async writeFile(filename, value) {
          if (!filename.endsWith('lifecycle.json')) return;
          state = JSON.parse(value);
          events.push('persist');
          if (evidenceFailureAt === 'all' || (evidenceFailureAt === 'childrenClosed' && state.childrenClosed)) {
            throw new Error('synthetic-private-filesystem-value');
          }
        },
        async readFile() { return runtimeMarker ?? state.nonce; },
        async rm() { events.push('remove-runtime'); },
      };
      return realRequire(name);
    },
    module: { exports: {} }, __dirname: path.dirname(filename),
    process: {
      execPath: process.execPath, pid: 67890, platform,
      kill(pid, signal) {
        assert.equal(pid, -child.pid, 'signal only the exact detached child group');
        events.push(signal);
        onSignal?.(signal, close, child);
        return true;
      },
      argv: ['node', filename, 'smoke', '--label', 'unit-cleanup', ...(failAt ? ['--fail-at', failAt] : [])],
      once() {}, removeListener() {},
      stdout: { write(value) { output.push(value); events.push('report'); } },
      stderr: { write(value) { output.push(value); events.push('report'); } },
    },
    AbortController,
    setTimeout(callback, milliseconds) {
      const id = Symbol(); timers.set(id, { callback, milliseconds }); return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(`${fs.readFileSync(filename, 'utf8')}\nmodule.exports = { runCommand, startApi, main, terminate };`, sandbox, { filename });
  const proof = exampleProof();
  const docker = {
    async create() { return proof; },
    async inspect() { return exampleInspection(proof); },
    async start() { if (failAt) throw new guard.SafetyError('W00_INJECTED_STARTUP_FAILURE'); }, async ready() {},
    async remove(id) { assert.equal(id, proof.containerId); events.push('remove'); },
  };
  return {
    ...sandbox.module.exports, child, close, events, docker, timers, launches,
    process: sandbox.process, output, state: () => state,
    env: guard.createChildEnv(proof, 's'.repeat(86), {}),
    fire(milliseconds) {
      const entry = [...timers.entries()].find(([, timer]) => timer.milliseconds === milliseconds);
      assert.ok(entry, `expected deterministic ${milliseconds}ms timer`);
      timers.delete(entry[0]);
      entry[1].callback();
    },
  };
}

// Resolve the actual runner's npm CLI lookup against explicit platform,
// process, and filesystem seams. No npm process or shell is spawned.
function npmCliSeams({ platform, execPath, env = {}, files = [], directories = [], symlinks = {} }) {
  const filename = path.resolve(__dirname, '../run-owned.cjs');
  const realRequire = createRequire(filename);
  const regularFiles = new Set(files);
  const existingDirectories = new Set(directories);
  const links = new Map(Object.entries(symlinks));
  const sandbox = {
    require(name) {
      if (name === 'node:fs/promises') return {
        async stat(candidate) {
          if (!regularFiles.has(candidate) && !existingDirectories.has(candidate)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
          return { isFile: () => regularFiles.has(candidate) };
        },
        async realpath(candidate) {
          if (!links.has(candidate)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
          return links.get(candidate);
        },
      };
      if (name === 'node:path') return platform === 'win32' ? path.win32 : path.posix;
      return realRequire(name);
    },
    module: { exports: {} },
    __dirname: platform === 'win32' ? path.dirname(filename) : '/repo/backend/test',
    process: { execPath, platform, env },
  };
  vm.runInNewContext(`${fs.readFileSync(filename, 'utf8')}\nmodule.exports = { npmCli };`, sandbox, { filename });
  return sandbox.module.exports.npmCli;
}

test('runner refuses overrides that could bypass guarded Jest setup or use another database config', () => {
  for (const argument of ['--config', '--setupFiles', '--reporters', '--env', '--database-url']) {
    assert.throws(() => parseArgs(['e2e', argument, 'untrusted']), { code: 'W00_ARGUMENT_REFUSED' });
  }
});

test('browser invocation requires an explicit absolute worktree and a safe evidence label', () => {
  assert.throws(() => parseArgs(['browser']), { code: 'W00_WEB_WORKTREE_REQUIRED' });
  assert.throws(() => parseArgs(['e2e', '--label', '../unsafe']), { code: 'W00_LABEL_REFUSED' });
  assert.equal(parseArgs(['e2e', '--label', 'w00-red', '--runInBand']).label, 'w00-red');
});

test('npmCli resolves the Windows Node-sibling npm-cli.js before npm_execpath', async () => {
  const execPath = 'C:\\Program Files\\nodejs\\node.exe';
  const expected = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';
  const envPath = 'C:\\custom\\npm-cli.js';
  const npmCli = npmCliSeams({
    platform: 'win32', execPath, env: { npm_execpath: envPath }, files: [expected, envPath],
  });
  assert.equal(await npmCli(), expected);
});

test('npmCli resolves the Linux actions/setup-node lib/node_modules npm-cli.js path', async () => {
  const execPath = '/opt/hostedtoolcache/node/24.18.0/x64/bin/node';
  const expected = '/opt/hostedtoolcache/node/24.18.0/x64/lib/node_modules/npm/bin/npm-cli.js';
  const envPath = '/opt/custom/npm-cli.js';
  const npmCli = npmCliSeams({
    platform: 'linux', execPath, env: { npm_execpath: envPath }, files: [expected, envPath],
  });
  assert.equal(await npmCli(), expected);
});

test('npmCli resolves a Linux bin/npm symlink only to an existing .js file', async () => {
  const expected = '/usr/share/nodejs/npm/bin/npm-cli.js';
  const envPath = '/opt/custom/npm-cli.js';
  const npmCli = npmCliSeams({
    platform: 'linux', execPath: '/usr/bin/node', env: { npm_execpath: envPath },
    files: [expected, envPath], symlinks: { '/usr/bin/npm': expected },
  });
  assert.equal(await npmCli(), expected);

  const nonJs = npmCliSeams({
    platform: 'linux', execPath: '/usr/bin/node',
    files: ['/usr/share/nodejs/npm/bin/cli.cjs'],
    symlinks: { '/usr/bin/npm': '/usr/share/nodejs/npm/bin/cli.cjs' },
  });
  await assert.rejects(nonJs(), { code: 'W00_NPM_CLI_UNAVAILABLE' });
});

test('npmCli accepts npm_execpath only as an absolute regular npm-cli.js file', async () => {
  const envPath = '/opt/custom/npm-cli.js';
  const accepted = npmCliSeams({
    platform: 'linux', execPath: '/usr/bin/node',
    env: { npm_execpath: envPath }, files: [envPath],
  });
  assert.equal(await accepted(), envPath);

  const invalid = [
    { env: { npm_execpath: 'relative/npm-cli.js' }, files: ['relative/npm-cli.js'] },
    { env: { npm_execpath: '/opt/custom/not-npm.js' }, files: ['/opt/custom/not-npm.js'] },
    { env: { npm_execpath: envPath }, directories: [envPath] },
    { env: {} },
  ];
  for (const scenario of invalid) {
    const npmCli = npmCliSeams({ platform: 'linux', execPath: '/usr/bin/node', ...scenario });
    await assert.rejects(npmCli(), { code: 'W00_NPM_CLI_UNAVAILABLE' });
  }
});

test('runner acquires an unused loopback port and never selects the existing default PostgreSQL port', async () => {
  const port = await unusedLoopbackPort();
  assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535 && port !== 5432);
});

test('runner resolves the exported Jest CLI, not the blocked package subpath', () => {
  assert.ok(require.resolve('jest/bin/jest').endsWith('jest.js'));
});

test('timer termination rejection is awaited and reported only after exact container cleanup', async () => {
  const seams = runnerSeams();
  const outcome = withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10 })
      .then((value) => ({ value }), (error) => ({ error }));
    seams.fire(10);
    // Complete the original child deterministically even on the unfixed runner.
    await new Promise((resolve) => setImmediate(resolve));
    seams.close(1);
    const result = await command;
    if (result.error) throw result.error;
    return result.value;
  });
  await assert.rejects(outcome, { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.equal(seams.events.at(-1), 'remove');
});

test('abort termination rejection is retained through cleanup retry without unhandled promises', async () => {
  const seams = runnerSeams();
  const controller = new AbortController();
  let childrenClosed = false;
  const outcome = withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { signal: controller.signal });
    controller.abort();
    return command;
  }, { childrenClosed() { childrenClosed = true; } });
  await assert.rejects(outcome, { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.equal(seams.events.filter((event) => event === 'terminate').length, 2);
  assert.notEqual(seams.child.exitCode, null, 'retry observes a genuinely completed child');
  assert.equal(childrenClosed, false, 'earlier major failure remains a failure, not green evidence');
  assert.equal(seams.events.at(-1), 'remove');
});

test('API shutdown timer rejection cannot escape teardown or fabricate pool closure', async () => {
  const seams = runnerSeams();
  let childrenClosed = false;
  const outcome = withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const startup = seams.startApi(seams.env, (close) => onCleanup(async () => {
      const closing = close();
      seams.fire(15000);
      return closing;
    }), __dirname);
    seams.child.emit('message', { type: 'ready' });
    await startup;
  }, { childrenClosed() { childrenClosed = true; } });
  await assert.rejects(outcome, { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.equal(seams.events.filter((event) => event === 'terminate').length, 2);
  assert.equal(childrenClosed, false);
  assert.equal(seams.events.at(-1), 'remove');
});

test('permanent termination rejection still removes the exact DB without claiming child closure', async () => {
  const seams = runnerSeams({ failures: Infinity });
  const controller = new AbortController();
  let childrenClosed = false;
  const outcome = withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { signal: controller.signal });
    controller.abort();
    return command;
  }, { childrenClosed() { childrenClosed = true; } });
  await assert.rejects(outcome, { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.equal(seams.child.exitCode, null);
  assert.equal(childrenClosed, false);
  assert.equal(seams.events.at(-1), 'remove');
});

test('already completed command is observed without trying to terminate its PID', async () => {
  const seams = runnerSeams({ failures: Infinity });
  await withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup);
    seams.close(0);
    assert.equal(await command, 0);
  });
  assert.ok(!seams.events.includes('terminate'));
  assert.equal(seams.events.at(-1), 'remove');
});

test('create-only command seam refuses missing shadow proof before spawning a Prisma child', async () => {
  const seams = runnerSeams();
  const outcome = seams.runCommand([], seams.env, () => {}, { requiresShadow: true });
  // Observe/close an incorrectly launched child on the baseline, not a hang.
  if (seams.launches.length) seams.close(0);
  await assert.rejects(outcome, { code: 'W02_MISSING_SHADOW_PROOF' });
  assert.equal(seams.launches.length, 0);
});

test('create-only command seam refuses changed shadow URL before spawning a Prisma child', async () => {
  const seams = runnerSeams();
  const nonce = 'c'.repeat(32);
  const shadow = { ...exampleProof(), nonce, containerId: 'd'.repeat(64), containerName: `haretna-w00-${nonce}`, database: `haretna_w00_${nonce}`, username: `haretna_w00_${nonce}`, password: 'y'.repeat(43), port: 49153 };
  const env = { ...seams.env, HARETNA_W02_SHADOW_PROOF: JSON.stringify(shadow), HARETNA_W02_SHADOW_URL: 'unowned' };
  const outcome = seams.runCommand([], env, () => {}, { requiresShadow: true });
  if (seams.launches.length) seams.close(0);
  await assert.rejects(outcome, { code: 'W02_SHADOW_URL_MISMATCH' });
  assert.equal(seams.launches.length, 0);
});

test('forward diff command seam refuses reverse direction before spawning a Prisma child', async () => {
  const seams = runnerSeams();
  const settings = { schema: 'schema.prisma', config: 'owned.config.ts', outputRoot: path.resolve(__dirname, '../.artifacts') };
  const args = ['prisma.js', 'migrate', 'diff', '--from-schema', settings.schema, '--to-config-datasource', '--script'];
  const outcome = seams.runCommand(args, seams.env, () => {}, { forwardDiff: settings });
  if (seams.launches.length) seams.close(0);
  await assert.rejects(outcome, { code: 'W02_DIFF_DIRECTION_OR_CONFIG_REFUSED' });
  assert.equal(seams.launches.length, 0);
});

test('forward diff command seam refuses an unowned datasource before spawning a Prisma child', async () => {
  const seams = runnerSeams();
  const settings = { schema: 'schema.prisma', config: 'owned.config.ts', outputRoot: path.resolve(__dirname, '../.artifacts') };
  const args = ['prisma.js', 'migrate', 'diff', '--from-config-datasource', '--to-schema', settings.schema, '--script', '--output', path.join(settings.outputRoot, 'generated.sql'), '--config', settings.config];
  const outcome = seams.runCommand(args, { ...seams.env, DATABASE_URL: 'unowned' }, () => {}, { forwardDiff: settings });
  if (seams.launches.length) seams.close(0);
  await assert.rejects(outcome, { code: 'W00_URL_MISMATCH' });
  assert.equal(seams.launches.length, 0);
});

const flush = () => new Promise((resolve) => setImmediate(resolve));
const settled = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));

function assertNoShutdownResources(seams) {
  assert.equal(seams.timers.size, 0, 'all shutdown/startup timers cleared');
  for (const event of ['close', 'error', 'message']) {
    assert.equal(seams.child.listenerCount(event), 0, `${event} listeners released`);
  }
}

test('POSIX ignored TERM escalates to the detached group KILL and awaits actual close', async () => {
  const seams = runnerSeams({ platform: 'linux', onSignal(signal, close) {
    if (signal === 'SIGKILL') close(null, signal);
  } });
  const controller = new AbortController();
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10, signal: controller.signal });
    seams.fire(10);
    return command;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  assert.deepEqual(seams.events, ['SIGTERM']);
  assert.equal(seams.child.exitCode, null);
  assert.equal(childrenClosed, false);
  assert.equal(seams.launches[0].detached, true);
  controller.abort(); // Concurrent shutdown requests must stay observed/serialized.
  seams.fire(5000);
  assert.deepEqual(await outcome, { value: 1 });
  assert.deepEqual(seams.events, ['SIGTERM', 'SIGKILL', 'child-close', 'remove']);
  assert.equal(childrenClosed, true);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  assertNoShutdownResources(seams);
});

test('POSIX permanent missing close after KILL fails within its deadline and still removes the exact DB', async () => {
  const seams = runnerSeams({ platform: 'linux' });
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10 });
    seams.fire(10);
    return command;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  seams.fire(5000);
  await flush();
  assert.deepEqual(seams.events, ['SIGTERM', 'SIGKILL']);
  assert.equal(childrenClosed, false);
  seams.fire(5000);
  const result = await outcome;
  assert.equal(result.error?.code, 'W00_CHILD_CLEANUP_FAILED');
  assert.deepEqual(seams.events, ['SIGTERM', 'SIGKILL', 'remove']);
  assert.equal(seams.child.exitCode, null, 'deadline never invents child exit');
  assert.equal(seams.child.signalCode, null, 'successful KILL delivery is not closure');
  assert.equal(childrenClosed, false);
  assertNoShutdownResources(seams);
});

test('POSIX stalled API shutdown escalates but cannot fabricate pool-closure acknowledgement', async () => {
  const seams = runnerSeams({ platform: 'linux', onSignal(signal, close) {
    if (signal === 'SIGKILL') close(null, signal);
  } });
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const startup = seams.startApi(seams.env, onCleanup, __dirname);
    seams.child.emit('message', { type: 'ready' });
    await startup;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  seams.fire(15000);
  await flush();
  assert.deepEqual(seams.events, ['stop', 'SIGTERM']);
  seams.fire(5000);
  const result = await outcome;
  assert.equal(result.error?.code, 'W00_CHILD_CLEANUP_FAILED');
  assert.deepEqual(seams.events, ['stop', 'SIGTERM', 'SIGKILL', 'child-close', 'remove']);
  assert.equal(childrenClosed, false);
  assertNoShutdownResources(seams);
});

test('POSIX API missing close after KILL still removes DB even with a pool acknowledgement', async () => {
  const seams = runnerSeams({ platform: 'linux' });
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const startup = seams.startApi(seams.env, onCleanup, __dirname);
    seams.child.emit('message', { type: 'ready' });
    await startup;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  seams.fire(15000);
  await flush();
  seams.fire(5000);
  await flush();
  seams.child.emit('message', { type: 'closed', poolsClosed: true });
  assert.deepEqual(seams.events, ['stop', 'SIGTERM', 'SIGKILL']);
  seams.fire(5000);
  assert.equal((await outcome).error?.code, 'W00_CHILD_CLEANUP_FAILED');
  assert.deepEqual(seams.events, ['stop', 'SIGTERM', 'SIGKILL', 'remove']);
  assert.equal(seams.child.exitCode, null);
  assert.equal(seams.child.signalCode, null);
  assert.equal(childrenClosed, false);
  assertNoShutdownResources(seams);
});

test('POSIX graceful close clears escalation without a later group signal', async () => {
  const seams = runnerSeams({ platform: 'linux' });
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10 });
    seams.fire(10);
    return command;
  }));
  await flush();
  assert.deepEqual(seams.events, ['SIGTERM']);
  seams.close(null, 'SIGTERM');
  assert.deepEqual(await outcome, { value: 1 });
  assert.deepEqual(seams.events, ['SIGTERM', 'child-close', 'remove']);
  assertNoShutdownResources(seams);
});

test('POSIX observed exit without stdio closure never signals a potentially reused group or claims closure', async () => {
  const seams = runnerSeams({ platform: 'linux' });
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10 });
    seams.fire(10);
    return command;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  seams.child.exitCode = 0;
  seams.child.emit('exit', 0);
  seams.fire(5000);
  await flush();
  assert.deepEqual(seams.events, ['SIGTERM']);
  seams.fire(5000);
  assert.equal((await outcome).error?.code, 'W00_CHILD_CLEANUP_FAILED');
  assert.deepEqual(seams.events, ['SIGTERM', 'remove']);
  assert.equal(childrenClosed, false);
  assertNoShutdownResources(seams);
});

test('POSIX failed KILL remains safely reported after a cleanup retry really closes the child', async () => {
  let terms = 0;
  const seams = runnerSeams({ platform: 'linux', onSignal(signal, close) {
    if (signal === 'SIGKILL') throw new Error('synthetic-private-signal-value');
    if (++terms === 2) close(null, 'SIGTERM');
  } });
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10 });
    seams.fire(10);
    return command;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  seams.fire(5000);
  const result = await outcome;
  assert.equal(result.error?.code, 'W00_CHILD_CLEANUP_FAILED');
  assert.ok(!result.error.message.includes('synthetic-private-signal-value'));
  assert.deepEqual(seams.events, ['SIGTERM', 'SIGKILL', 'SIGTERM', 'child-close', 'remove']);
  assert.equal(childrenClosed, false);
  assertNoShutdownResources(seams);
});

test('POSIX refuses unsafe child PIDs without signalling any process or group', async () => {
  for (const pid of [undefined, 0, 1, -1, 1.5, 67890]) {
    const seams = runnerSeams({ platform: 'linux' });
    seams.child.pid = pid;
    const controller = new AbortController();
    await assert.rejects(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
      const command = seams.runCommand([], seams.env, onCleanup, { signal: controller.signal });
      controller.abort();
      return command;
    }), { code: 'W00_CHILD_CLEANUP_FAILED' });
    assert.deepEqual(seams.events, ['remove']);
    assertNoShutdownResources(seams);
  }
});

test('stalled Windows taskkill is bounded and its late rejection remains observed after DB removal', async () => {
  let completeTaskkill;
  const seams = runnerSeams({ onTaskkill(callback) { completeTaskkill = callback; } });
  let childrenClosed = false;
  const outcome = settled(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const command = seams.runCommand([], seams.env, onCleanup, { timeout: 10 });
    seams.fire(10);
    return command;
  }, { childrenClosed() { childrenClosed = true; } }));
  await flush();
  seams.fire(5000);
  assert.equal((await outcome).error?.code, 'W00_CHILD_CLEANUP_FAILED');
  assert.deepEqual(seams.events, ['terminate', 'remove']);
  assert.equal(childrenClosed, false);
  assert.equal(seams.child.exitCode, null);
  completeTaskkill(new Error('synthetic-private-late-rejection'));
  await flush();
  assertNoShutdownResources(seams);
});

test('API completion requires its real pool-closure acknowledgement, not just exit', async () => {
  const seams = runnerSeams({ failures: Infinity });
  await assert.rejects(withOwnedDatabase(seams.docker, async ({ onCleanup }) => {
    const startup = seams.startApi(seams.env, onCleanup, __dirname);
    seams.child.emit('message', { type: 'ready' });
    await startup;
    seams.close(0);
  }), { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.ok(!seams.events.includes('terminate'));
  assert.equal(seams.events.at(-1), 'remove');
});

test('main tears down the nonce-marked runtime before safely reporting evidence persistence failure', async () => {
  const seams = runnerSeams({ evidenceFailureAt: 'childrenClosed', failAt: 'db-start' });
  await seams.main();
  assert.ok(seams.events.includes('remove'));
  assert.ok(seams.events.includes('remove-runtime'));
  assert.ok(seams.events.indexOf('remove-runtime') < seams.events.indexOf('report'));
  assert.equal(seams.process.exitCode, 1);
  assert.equal(seams.state().evidenceFailure, 'W00_EVIDENCE_FAILED');
  assert.ok(!seams.output.join('').includes('synthetic-private-filesystem-value'));
});

test('main survives a filesystem that refuses every evidence write and still tears down proven resources', async () => {
  const seams = runnerSeams({ evidenceFailureAt: 'all', failAt: 'db-start' });
  await seams.main();
  assert.ok(seams.events.includes('remove'));
  assert.ok(seams.events.includes('remove-runtime'));
  assert.ok(seams.events.indexOf('remove-runtime') < seams.events.indexOf('report'));
  assert.equal(seams.process.exitCode, 1);
  assert.ok(seams.output.join('').includes('W00_EVIDENCE_FAILED'));
  assert.ok(!seams.output.join('').includes('synthetic-private-filesystem-value'));
});

test('runtime marker mismatch refuses unrelated sandbox deletion while DB cleanup and safe failure finish', async () => {
  const seams = runnerSeams({ failAt: 'db-start', runtimeMarker: 'wrong-owner-marker' });
  await seams.main();
  assert.ok(seams.events.includes('remove'));
  assert.ok(!seams.events.includes('remove-runtime'));
  assert.equal(seams.process.exitCode, 1);
  assert.equal(seams.state().failure, 'W00_RUNTIME_CLEANUP_REFUSED');
});
