#!/usr/bin/env node
/**
 * W12 release-configuration guard.
 *
 * Static, dependency-free checks over the tracked deployment descriptors. It
 * fails closed on demo seeding in production, embedded credentials, missing
 * private-upload separation, missing persistence, secret printing in CI, or an
 * incomplete required-CI contract. It never prints values it considers secret.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');

const violations = [];
const passes = [];
const secrets = [
  /haretna_super_secret_key_2026/,
  /password123/,
  /rootpassword/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /eyJ[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/,
  /sk_live_[A-Za-z0-9]{16,}/,
  /SUPABASE_SERVICE_ROLE_KEY=[ \t]*(?![ \t]*(?:$|placeholder|CHANGE_ME|your-|<))/m,
];

async function read(rel) {
  try {
    return await readFile(path.join(root, rel), 'utf8');
  } catch {
    violations.push(`${rel}: file is missing`);
    return '';
  }
}

function check(rel, label, condition) {
  if (condition) passes.push(`${rel}: ${label}`);
  else violations.push(`${rel}: ${label}`);
}

function contains(rel, text, token, label) {
  check(rel, label ?? `contains ${JSON.stringify(token)}`, text.includes(token));
}

function forbids(rel, text, pattern, label) {
  check(rel, label ?? `does not match ${pattern}`, !pattern.test(text));
}

function scanSecrets(rel, text) {
  for (const pattern of secrets) {
    if (pattern.test(text)) {
      violations.push(`${rel}: possible embedded secret (${pattern.source})`);
    }
  }
}

const compose = await read('docker-compose.yml');
const render = await read('render.yaml');
const rootEnv = await read('.env.example');
const backendEnv = await read('backend/.env.example');
const frontendEnv = await read('frontend/.env.example');
const backendDockerfile = await read('backend/Dockerfile');
const frontendDockerfile = await read('frontend/Dockerfile');
const nginx = await read('frontend/nginx.conf');
const ci = await read('.github/workflows/ci.yml');
const runbook = await read('docs/PILOT_RUNBOOK.md');
const backendPackage = await read('backend/package.json');

// --- docker-compose: production starts without seeding or default secrets ---
contains('docker-compose.yml', compose, 'JWT_SECRET: ${JWT_SECRET:?', 'requires an explicit JWT_SECRET');
contains('docker-compose.yml', compose, 'CORS_ORIGINS: ${CORS_ORIGINS:?', 'requires explicit CORS origins');
contains('docker-compose.yml', compose, 'COOKIE_SECURE: "true"', 'forces secure cookies');
contains('docker-compose.yml', compose, 'NODE_ENV: production', 'runs in production mode');
contains('docker-compose.yml', compose, 'backend_uploads:/var/lib/haretna/uploads', 'mounts durable upload storage');
contains('docker-compose.yml', compose, 'STORAGE_PRIVATE_ROOT: /var/lib/haretna/uploads/private', 'separates the private evidence root');
contains('docker-compose.yml', compose, 'STORAGE_PUBLIC_ROOT: /var/lib/haretna/uploads/public', 'separates the public media root');
contains('docker-compose.yml', compose, 'healthcheck:', 'declares container health checks');
contains('docker-compose.yml', compose, '127.0.0.1:3000:3000', 'publishes the API on loopback only');
contains('docker-compose.yml', compose, 'condition: service_healthy', 'waits for a healthy database');
forbids('docker-compose.yml', compose, /command:.*seed/, 'never seeds automatically on startup');
forbids('docker-compose.yml', compose, /(?:^|\n)[ \t]*(POSTGRES_USER|POSTGRES_PASSWORD|POSTGRES_DB):(?![ \t]*\$\{)/, 'never hardcodes database credentials');
forbids('docker-compose.yml', compose, /^\s+-\s+"?5432:5432"?/m, 'does not publish the database port');
scanSecrets('docker-compose.yml', compose);

// --- render.yaml: persistence, generated secret, manual deploy, no seed ---
contains('render.yaml', render, 'autoDeploy: false', 'requires explicit deploy authorization');
contains('render.yaml', render, 'healthCheckPath:', 'declares a health check path');
contains('render.yaml', render, 'disk:', 'declares a persistent disk');
contains('render.yaml', render, 'mountPath: /var/lib/haretna/uploads', 'mounts the upload disk');
contains('render.yaml', render, 'STORAGE_PRIVATE_ROOT', 'configures the private evidence root');
contains('render.yaml', render, 'STORAGE_PUBLIC_ROOT', 'configures the public media root');
contains('render.yaml', render, 'COOKIE_SECURE', 'configures secure cookies');
contains('render.yaml', render, 'generateValue: true', 'generates JWT_SECRET in the platform');
forbids('render.yaml', render, /startCommand:.*seed/, 'never seeds automatically on startup');
forbids('render.yaml', render, /buildCommand:.*npm install(?!\s|$)/, 'uses locked dependency installation');
scanSecrets('render.yaml', render);

// --- environment templates: placeholders only, complete contract ---
for (const [rel, text] of [
  ['.env.example', rootEnv],
  ['backend/.env.example', backendEnv],
  ['frontend/.env.example', frontendEnv],
]) scanSecrets(rel, text);
contains('.env.example', rootEnv, 'JWT_SECRET=CHANGE_ME', 'documents a generated JWT secret placeholder');
contains('.env.example', rootEnv, 'COOKIE_SECURE=true', 'documents secure cookies');
contains('.env.example', rootEnv, 'CORS_ORIGINS=https://', 'documents an HTTPS origin placeholder');
contains('.env.example', rootEnv, 'PILOT_DEMO_SEED=disabled', 'disables demo seeding by default');
contains('backend/.env.example', backendEnv, 'DATABASE_URL=', 'documents the database URL');
contains('backend/.env.example', backendEnv, 'JWT_SECRET=CHANGE_ME', 'documents the JWT secret');
contains('backend/.env.example', backendEnv, 'STORAGE_PRIVATE_ROOT=', 'documents the private storage root');
contains('frontend/.env.example', frontendEnv, 'VITE_API_URL=/api', 'uses same-origin API routing');

// --- container images: pinned runtime, locked install, no seed copy ---
contains('backend/Dockerfile', backendDockerfile, 'FROM node:24-alpine', 'pins Node 24');
contains('backend/Dockerfile', backendDockerfile, 'npm ci', 'installs locked dependencies');
forbids('backend/Dockerfile', backendDockerfile, /npm install(?!\s|$)/, 'never uses npm install');
forbids('backend/Dockerfile', backendDockerfile, /seed\.ts/, 'does not ship the demo seed');
contains('backend/Dockerfile', backendDockerfile, 'USER haretna', 'drops root privileges');
contains('frontend/Dockerfile', frontendDockerfile, 'FROM node:24-alpine', 'pins Node 24');
contains('frontend/Dockerfile', frontendDockerfile, 'npm ci', 'installs locked dependencies');
forbids('frontend/Dockerfile', frontendDockerfile, /npm install(?!\s|$)/, 'never uses npm install');
for (const rel of ['backend/.dockerignore', 'frontend/.dockerignore']) {
  const text = await read(rel);
  contains(rel, text, '.env', 'excludes local environment files from the build context');
}

// --- nginx: same-origin API, private evidence and fallback media denied ---
contains('frontend/nginx.conf', nginx, 'location /api/', 'proxies the API same-origin');
contains('frontend/nginx.conf', nginx, 'proxy_pass http://backend:3000;', 'targets the backend service');
contains('frontend/nginx.conf', nginx, 'location ^~ /uploads/', 'captures upload paths');
contains('frontend/nginx.conf', nginx, 'return 404;', 'denies direct upload retrieval');
forbids('frontend/nginx.conf', nginx, /alias\s+/i, 'never aliases a filesystem root');
forbids('frontend/nginx.conf', nginx, /autoindex\s+on/i, 'never enables directory listing');

// --- required CI contract ---
contains('.github/workflows/ci.yml', ci, 'contents: read', 'limits workflow permissions');
contains('.github/workflows/ci.yml', ci, "node-version: '24'", 'pins Node 24');
contains('.github/workflows/ci.yml', ci, "flutter-version: '3.47.5'", 'pins Flutter 3.47.5');
contains('.github/workflows/ci.yml', ci, 'npm ci', 'uses locked installs');
contains('.github/workflows/ci.yml', ci, 'npx prisma validate', 'validates the Prisma schema');
contains('.github/workflows/ci.yml', ci, 'npm run test:owned-guards', 'runs the owned database guards');
contains('.github/workflows/ci.yml', ci, 'node test/run-owned.cjs e2e', 'runs the owned PostgreSQL E2E suite');
contains('.github/workflows/ci.yml', ci, 'node test/run-owned.cjs browser --web-worktree "$GITHUB_WORKSPACE"', 'runs the real-backend browser harness');
contains('.github/workflows/ci.yml', ci, '--noEmit -p test/tsconfig.json', 'typechecks the test project');
contains('.github/workflows/ci.yml', ci, 'npm run lint', 'runs the web typecheck');
contains('.github/workflows/ci.yml', ci, 'npm run build', 'builds the web client');
contains('.github/workflows/ci.yml', ci, 'playwright install --with-deps chromium', 'installs Chromium');
contains('.github/workflows/ci.yml', ci, 'flutter analyze', 'runs Flutter analyze');
contains('.github/workflows/ci.yml', ci, 'flutter test', 'runs Flutter tests');
contains('.github/workflows/ci.yml', ci, 'flutter build apk --debug', 'builds a debug APK');
contains('.github/workflows/ci.yml', ci, 'actions/upload-artifact@v4', 'uploads failure evidence');
contains('.github/workflows/ci.yml', ci, 'retention-days:', 'bounds artifact retention');
contains('.github/workflows/ci.yml', ci, 'node scripts/release/verify-release-config.mjs', 'runs this guard in CI');
forbids('.github/workflows/ci.yml', ci, /echo\s+["']?\$?\{?TOKEN/i, 'never echoes a token');
forbids('.github/workflows/ci.yml', ci, /jq -r '\.token'/, 'never extracts a token to the log');
forbids('.github/workflows/ci.yml', ci, /haretna_super_secret_key_2026/, 'never embeds the old JWT secret');
forbids('.github/workflows/ci.yml', ci, /password123/, 'never embeds demo credentials');

const jobsBlock = ci.slice(ci.indexOf('\njobs:') + 1);
const jobNames = [...jobsBlock.matchAll(/^ {2}([a-z][a-z0-9-]*):$/gm)].map((match) => match[1]);
const timeouts = [...jobsBlock.matchAll(/^ {4}timeout-minutes:\s*[1-9][0-9]*$/gm)].length;
check(
  '.github/workflows/ci.yml',
  `every job declares a bounded timeout (${timeouts}/${jobNames.length})`,
  jobNames.length >= 4 && timeouts >= jobNames.length,
);

// --- operator runbook exists and names the non-negotiable procedures ---
for (const phrase of [
  'Super Admin bootstrap',
  'Backup and restore verification',
  'purge ledger',
  'PII redaction',
  'Fix-forward and rollback',
  'Pilot admission',
]) {
  contains('docs/PILOT_RUNBOOK.md', runbook, phrase);
}
contains('backend/package.json', backendPackage, 'pilot:bootstrap-super-admin', 'exposes the controlled bootstrap script');

// --- final report (rule names only; never values) ---
if (violations.length > 0) {
  process.stderr.write(`Release configuration guard: FAIL (${violations.length} violation(s))\n`);
  for (const violation of violations) process.stderr.write(`- ${violation}\n`);
  process.exit(1);
}

process.stdout.write(`Release configuration guard: PASS (${passes.length} checks, ${jobNames.length} CI jobs)\n`);
for (const passed of passes) process.stdout.write(`  ok  ${passed}\n`);
