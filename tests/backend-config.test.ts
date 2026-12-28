import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  isLikelyStaticSplitHost,
  LEGACY_BACKEND_URL_STORAGE_KEY,
  normalizeApiBaseUrl,
  readConfiguredApiBaseUrl,
} from '../src/config/apiConfig.js';
import { attachAuthContext, registerAuthRoutes } from '../server/authRoutes.js';
import { initDatabase, resetDbClientForTests } from '../server/db.js';
import {
  initOrganizationSchema,
  registerOrganizationRoutes,
  resetOrganizationInitForTests,
} from '../server/organizationRoutes.js';

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autobuffer-backend-cfg-'));
  return { dir, url: `file:${path.join(dir, 'test.db')}` };
}

async function createTestServer() {
  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', textAiConfigured: false });
  });
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

async function api(
  baseUrl: string,
  method: string,
  route: string,
  opts?: { body?: unknown; cookie?: string }
) {
  const headers: Record<string, string> = {};
  if (opts?.cookie) headers['Cookie'] = opts.cookie;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() || [];
  const cookie =
    setCookie.length > 0 ? setCookie.map((c) => c.split(';')[0]).join('; ') : undefined;
  const body = await res.json().catch(() => null);
  return { status: res.status, body, cookie };
}

async function main() {
  // 1. Canonical URL normalization & validation
  assert.deepEqual(normalizeApiBaseUrl(''), { valid: true, url: '' });
  assert.deepEqual(normalizeApiBaseUrl('   '), { valid: true, url: '' });
  assert.deepEqual(normalizeApiBaseUrl('https://api.example.com/'), {
    valid: true,
    url: 'https://api.example.com',
  });
  assert.deepEqual(normalizeApiBaseUrl('https://api.example.com///'), {
    valid: true,
    url: 'https://api.example.com',
  });
  assert.deepEqual(normalizeApiBaseUrl('http://localhost:3000/'), {
    valid: true,
    url: 'http://localhost:3000',
  });
  assert.deepEqual(normalizeApiBaseUrl('http://127.0.0.1:3000'), {
    valid: true,
    url: 'http://127.0.0.1:3000',
  });

  // Insecure non-localhost HTTP rejected
  assert.equal(normalizeApiBaseUrl('http://api.example.com').valid, false);
  // Embedded credentials rejected
  assert.equal(normalizeApiBaseUrl('https://user:pass@api.example.com').valid, false);
  // Query strings and hash fragments rejected
  assert.equal(normalizeApiBaseUrl('https://api.example.com?foo=bar').valid, false);
  assert.equal(normalizeApiBaseUrl('https://api.example.com#section').valid, false);
  // Invalid schemes / garbage rejected
  assert.equal(normalizeApiBaseUrl('ftp://api.example.com').valid, false);
  assert.equal(normalizeApiBaseUrl('not-a-url').valid, false);
  assert.equal(readConfiguredApiBaseUrl('https://api.example.com/').url, 'https://api.example.com');
  console.log('✓ Canonical API URL validation & normalization checks passed');

  // 2. Static split-host detection
  assert.equal(isLikelyStaticSplitHost('example.github.io', 'https:'), true);
  assert.equal(isLikelyStaticSplitHost('localhost', 'capacitor:'), true);
  assert.equal(isLikelyStaticSplitHost('localhost', 'file:'), true);
  assert.equal(isLikelyStaticSplitHost('localhost', 'http:'), false);
  assert.equal(isLikelyStaticSplitHost('app.bufferplus.example', 'https:'), false);
  console.log('✓ Static split-host detection checks passed');

  // 3. Static audit: no user-facing backend URL prompts or localStorage overrides remain
  const srcFiles = walkFiles(path.join(process.cwd(), 'src'));
  const forbiddenPatterns = [
    'testAndSaveBackendUrl',
    'getSavedBackendUrl',
    'Studio Backend URL',
    'Studio Backend Server URL',
    'Configure custom backend URL',
    'Connect Backend',
    'Enter your deployed HTTPS AutoBuffer backend URL',
    'Add a Studio Backend URL in Settings',
    'your-autobuffer-api.onrender.com',
  ];

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.equal(
        content.includes(pattern),
        false,
        `Forbidden backend URL prompt pattern "${pattern}" found in ${file}`
      );
    }
    if (content.includes(LEGACY_BACKEND_URL_STORAGE_KEY)) {
      assert.ok(
        file.endsWith(path.join('src', 'config', 'apiConfig.ts')),
        `Legacy key "${LEGACY_BACKEND_URL_STORAGE_KEY}" must only exist in apiConfig.ts for cleanup, found in ${file}`
      );
    }
  }
  console.log('✓ No user-facing backend URL prompts or per-user localStorage URL writes remain');

  // 4. Static audit: .env.example keeps secrets strictly out of VITE_* variables
  const envExample = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8');
  const viteLines = envExample
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^VITE_[A-Z0-9_]+=/.test(l));
  assert.deepEqual(viteLines, ['VITE_API_BASE_URL=']);
  console.log('✓ .env.example exposes only VITE_API_BASE_URL with zero secrets');

  // 5. End-to-end session lifecycle: health -> register -> complete onboarding -> refresh -> logout -> login -> new device
  const temp = makeTempDb();
  const savedEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
    SESSION_SECRET: process.env.SESSION_SECRET,
  };
  process.env.DATABASE_URL = temp.url;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');

  resetDbClientForTests();
  resetOrganizationInitForTests();

  const srv = await createTestServer();
  try {
    await initDatabase();
    await initOrganizationSchema();

    const health = await api(srv.baseUrl, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');

    // Register test account
    const reg = await api(srv.baseUrl, 'POST', '/api/auth/register', {
      body: {
        displayName: 'Test Creator',
        email: 'verify-backend@bufferplus.test',
        password: 'StrongTestPassword123!',
        companyName: 'Verify Studio',
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.cookie);
    const cookie1 = reg.cookie!;

    // Complete onboarding steps up to 7
    const complete = await api(srv.baseUrl, 'PATCH', '/api/account/onboarding', {
      cookie: cookie1,
      body: { onboardingStep: 7, onboardingCompleted: true },
    });
    assert.equal(complete.status, 200);
    assert.equal(complete.body.user.onboardingCompleted, true);

    // Refresh several times
    for (let i = 0; i < 3; i++) {
      const me = await api(srv.baseUrl, 'GET', '/api/auth/me', { cookie: cookie1 });
      assert.equal(me.status, 200);
      assert.equal(me.body.authenticated, true);
      assert.equal(me.body.user.onboardingCompleted, true);
    }

    // Logout
    const out = await api(srv.baseUrl, 'POST', '/api/auth/logout', { cookie: cookie1 });
    assert.equal(out.status, 200);

    // Confirm session cleared
    const afterOut = await api(srv.baseUrl, 'GET', '/api/auth/me', { cookie: cookie1 });
    assert.equal(afterOut.status, 200);
    assert.equal(afterOut.body.authenticated, false);

    // Log back in on a simulated new browser/device (fresh cookie jar)
    const login = await api(srv.baseUrl, 'POST', '/api/auth/login', {
      body: {
        email: 'verify-backend@bufferplus.test',
        password: 'StrongTestPassword123!',
      },
    });
    assert.equal(login.status, 200);
    assert.ok(login.cookie);
    const device2Me = await api(srv.baseUrl, 'GET', '/api/auth/me', { cookie: login.cookie });
    assert.equal(device2Me.status, 200);
    assert.equal(device2Me.body.authenticated, true);
    assert.equal(device2Me.body.user.onboardingCompleted, true);
    console.log('✓ Full register → onboarding → refresh ×3 → logout → new-device login flow passed');
  } finally {
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(temp.dir, { recursive: true, force: true });
  }

  console.log('ALL BACKEND CONFIG TESTS PASSED');
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
