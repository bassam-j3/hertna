const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SafetyError } = require('./guard.cjs');

function migrationIdentifier(name, instant = new Date()) {
  if (!/^w02_[a-z][a-z0-9_]{1,48}$/.test(name ?? '') || !Number.isFinite(instant.getTime())) throw new SafetyError('W02_MIGRATION_NAME_REFUSED');
  return `${instant.toISOString().replace(/\D/g, '').slice(0, 14)}_${name}`;
}

function assertOutputPath(output, root) {
  if (typeof output !== 'string' || !path.isAbsolute(output) || typeof root !== 'string' || !path.isAbsolute(root)) throw new SafetyError('W02_DIFF_OUTPUT_PATH_REFUSED');
  const relative = path.relative(root, output);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || path.extname(output) !== '.sql') throw new SafetyError('W02_DIFF_OUTPUT_PATH_REFUSED');
  return output;
}

function forwardDiffArgs(prisma, { schema, config, outputRoot, output }) {
  assertOutputPath(output, outputRoot);
  return [prisma, 'migrate', 'diff', '--from-config-datasource', '--to-schema', schema, '--script', '--output', output, '--config', config];
}

function assertForwardDiffCommand(args, settings) {
  const expected = [args[0], 'migrate', 'diff', '--from-config-datasource', '--to-schema', settings.schema, '--script', '--output', args[8], '--config', settings.config];
  if (args.length !== expected.length || args.some((arg, index) => arg !== expected[index])) throw new SafetyError('W02_DIFF_DIRECTION_OR_CONFIG_REFUSED');
  return assertOutputPath(args[8], settings.outputRoot);
}

// The engine writes SQL to a file, never to the bounded/redacted diagnostic
// stream. Check lexical completion independently of exit and required tables.
function completeSql(sql) {
  let state = 'code';
  let dollar;
  let depth = 0;
  let last = '';
  let hasStatement = false;
  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index];
    const next = sql[index + 1];
    if (state === 'line') { if (char === '\n') state = 'code'; continue; }
    if (state === 'block') {
      if (char === '/' && next === '*') { depth += 1; index += 1; }
      else if (char === '*' && next === '/') { if (--depth === 0) state = 'code'; index += 1; }
      continue;
    }
    if (state === 'single' || state === 'double') {
      const quote = state === 'single' ? "'" : '"';
      if (char === quote && next === quote) index += 1;
      else if (char === quote) state = 'code';
      continue;
    }
    if (state === 'dollar') {
      if (sql.startsWith(dollar, index)) { index += dollar.length - 1; state = 'code'; }
      continue;
    }
    if (char === '-' && next === '-') { state = 'line'; index += 1; continue; }
    if (char === '/' && next === '*') { state = 'block'; depth = 1; index += 1; continue; }
    if (/\s/.test(char)) continue;
    last = char;
    hasStatement = true;
    if (char === "'") state = 'single';
    else if (char === '"') state = 'double';
    else if (char === '$') {
      const match = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(index));
      if (match) { dollar = match[0]; state = 'dollar'; index += dollar.length - 1; }
    }
  }
  if (!hasStatement) throw new SafetyError('W02_DIFF_SQL_EMPTY');
  if (!['code', 'line'].includes(state) || last !== ';') throw new SafetyError('W02_DIFF_SQL_TRUNCATED');
}

async function inspectGeneratedSql(file, exit, { requiredTables = [], secrets = [] } = {}) {
  if (exit !== 0) throw new SafetyError('W02_DIFF_FAILED');
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 8 * 1024 * 1024) throw new SafetyError('W02_DIFF_SQL_FILE_REFUSED');
  if (stat.size === 0) throw new SafetyError('W02_DIFF_SQL_EMPTY');
  const bytes = await fs.readFile(file);
  if (bytes.length !== stat.size) throw new SafetyError('W02_DIFF_SQL_TRUNCATED');
  const sql = bytes.toString('utf8');
  if (/postgres(?:ql)?:\/\/|-----BEGIN .*PRIVATE KEY/i.test(sql) || secrets.filter(Boolean).some((secret) => sql.includes(secret))) throw new SafetyError('W02_DIFF_SQL_SECRET');
  completeSql(sql);
  for (const table of requiredTables) {
    if (!/^[a-z_]+$/.test(table) || !sql.includes(`CREATE TABLE "${table}"`)) throw new SafetyError('W02_DIFF_SQL_INCOMPLETE');
  }
  return { sql, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

async function assertFreshOutput(output, outputRoot) {
  assertOutputPath(output, outputRoot);
  const root = await fs.realpath(outputRoot);
  const parent = await fs.realpath(path.dirname(output));
  if (path.relative(root, parent).startsWith('..') || path.isAbsolute(path.relative(root, parent))) throw new SafetyError('W02_DIFF_OUTPUT_PATH_REFUSED');
  try { await fs.lstat(output); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  throw new SafetyError('W02_DIFF_OUTPUT_ALREADY_EXISTS');
}

async function publishMigration(root, id, inspected) {
  if (!/^\d{14}_w02_[a-z][a-z0-9_]{1,48}$/.test(id)) throw new SafetyError('W02_MIGRATION_NAME_REFUSED');
  if (createHash('sha256').update(inspected.sql).digest('hex') !== inspected.sha256) throw new SafetyError('W02_DIFF_SQL_CHANGED');
  const directory = path.join(root, id);
  // mkdir is exclusive; failure leaves the prior migration completely intact.
  try { await fs.mkdir(directory); }
  catch (error) { if (error.code === 'EEXIST') throw new SafetyError('W02_MIGRATION_ALREADY_EXISTS'); throw error; }
  await fs.writeFile(path.join(directory, 'migration.sql'), inspected.sql, { flag: 'wx' });
}

module.exports = { migrationIdentifier, forwardDiffArgs, assertForwardDiffCommand, inspectGeneratedSql, assertFreshOutput, publishMigration, completeSql };
