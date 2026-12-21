import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerAdminRoutes } from '../server/adminRoutes.js';
import { registerAiRoutes } from '../server/aiRoutes.js';
import { attachAuthContext, registerAuthRoutes } from '../server/authRoutes.js';
import { DEFAULT_CLOUDFLARE_TEXT_MODEL } from '../server/cloudflareAiService.js';
import { initDatabase, resetDbClientForTests } from '../server/db.js';
import { initOrganizationSchema, registerOrganizationRoutes, resetOrganizationInitForTests } from '../server/organizationRoutes.js';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autobuffer-ai-'));
  const filePath = path.join(dir, 'test.db');
  return { dir, url: `file:${filePath}` };
}

async function createTestServer() {
  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);
  registerAdminRoutes(app);
  registerAiRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

async function api(baseUrl: string, method: string, route: string, opts?: { body?: unknown; cookie?: string }) {
  const headers: Record<string, string> = {};
  if (opts?.cookie) headers['Cookie'] = opts.cookie;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() || [];
  const cookie = setCookie.length > 0 ? setCookie.map((c) => c.split(';')[0]).join('; ') : undefined;
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, text, cookie };
}

async function main() {
  const temp = makeTempDb();
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
    SESSION_SECRET: process.env.SESSION_SECRET,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    CLOUDFLARE_TEXT_MODEL: process.env.CLOUDFLARE_TEXT_MODEL,
  };

  process.env.DATABASE_URL = temp.url;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_TEXT_MODEL;

  resetDbClientForTests();
  resetOrganizationInitForTests();

  const srv = await createTestServer();
  try {
    await initDatabase();
    await initOrganizationSchema();

    // Bootstrap admin and register normal user
    const adminReg = await api(srv.baseUrl, 'POST', '/api/auth/bootstrap-admin', {
      body: { email: 'admin@example.com', displayName: 'Admin User', password: 'AdminPassword123!' },
    });
    assert.equal(adminReg.status, 201);
    const adminCookie = adminReg.cookie!;

    const userReg = await api(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { email: 'member@example.com', displayName: 'Standard User', password: 'UserPassword123!' },
    });
    assert.equal(userReg.status, 201);
    const userCookie = userReg.cookie!;

    // 1. Unauthenticated checks
    assert.equal((await api(srv.baseUrl, 'GET', '/api/ai/status')).status, 401);
    assert.equal((await api(srv.baseUrl, 'POST', '/api/ai/generate-text', { body: { input: 'hi' } })).status, 401);
    assert.equal((await api(srv.baseUrl, 'GET', '/api/admin/ai/status')).status, 401);

    // 2. Non-admin blocked from admin AI endpoints
    assert.equal((await api(srv.baseUrl, 'GET', '/api/admin/ai/status', { cookie: userCookie })).status, 403);
    assert.equal((await api(srv.baseUrl, 'POST', '/api/admin/ai/cloudflare/test', { cookie: userCookie })).status, 403);
    assert.equal(
      (await api(srv.baseUrl, 'PATCH', '/api/admin/ai/config', { cookie: userCookie, body: { textModel: '@cf/meta/llama-3.1-8b-instruct-fast' } })).status,
      403
    );

    // 3. Missing credentials produce safe, clear responses without crashing
    const unconfStatus = await api(srv.baseUrl, 'GET', '/api/ai/status', { cookie: userCookie });
    assert.equal(unconfStatus.status, 200);
    assert.equal(unconfStatus.body.textProvider.provider, 'cloudflare');
    assert.equal(unconfStatus.body.textProvider.available, false);
    assert.equal(unconfStatus.body.textProvider.requiresUserKey, false);
    assert.equal(unconfStatus.body.textProvider.model, DEFAULT_CLOUDFLARE_TEXT_MODEL);
    assert.equal(unconfStatus.body.videoProvider.provider, 'gemini');
    assert.equal(unconfStatus.body.videoProvider.requiresUserKey, true);

    const missingGen = await api(srv.baseUrl, 'POST', '/api/ai/generate-text', {
      cookie: userCookie,
      body: { task: 'rewrite', input: 'Hello world' },
    });
    assert.equal(missingGen.status, 503);
    assert.equal(missingGen.body.errorCode, 'MISSING_CREDENTIALS');

    const adminUnconf = await api(srv.baseUrl, 'GET', '/api/admin/ai/status', { cookie: adminCookie });
    assert.equal(adminUnconf.status, 200);
    assert.equal(adminUnconf.body.textProvider.cloudflare.configured, false);
    assert.deepEqual(adminUnconf.body.textProvider.cloudflare.missingEnvVars, [
      'CLOUDFLARE_ACCOUNT_ID',
      'CLOUDFLARE_API_TOKEN',
    ]);
    assert.equal(adminUnconf.body.videoProvider.provider, 'gemini');

    // 4. Admin model validation & persistence
    assert.equal(
      (await api(srv.baseUrl, 'PATCH', '/api/admin/ai/config', { cookie: adminCookie, body: { textModel: '../evil' } })).status,
      400
    );
    assert.equal(
      (await api(srv.baseUrl, 'PATCH', '/api/admin/ai/config', { cookie: adminCookie, body: { textModel: 'openai/gpt-4o' } })).status,
      400
    );

    const overrideRes = await api(srv.baseUrl, 'PATCH', '/api/admin/ai/config', {
      cookie: adminCookie,
      body: { textModel: '@cf/meta/llama-3.1-8b-instruct-fast' },
    });
    assert.equal(overrideRes.status, 200);
    assert.equal(overrideRes.body.textProvider.cloudflare.activeModel, '@cf/meta/llama-3.1-8b-instruct-fast');
    assert.equal(overrideRes.body.textProvider.cloudflare.modelSource, 'admin');

    process.env.CLOUDFLARE_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
    const resetRes = await api(srv.baseUrl, 'PATCH', '/api/admin/ai/config', {
      cookie: adminCookie,
      body: { resetToEnv: true },
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.textProvider.cloudflare.activeModel, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    assert.equal(resetRes.body.textProvider.cloudflare.modelSource, 'env');

    // 5. Mock Cloudflare REST endpoint for success, variations, retry, and secret redaction
    const TEST_ACCOUNT_ID = 'cfacct1234567890abcdef1234567890';
    const TEST_API_TOKEN = 'cf_secret_token_9876543210abcdef';
    process.env.CLOUDFLARE_ACCOUNT_ID = TEST_ACCOUNT_ID;
    process.env.CLOUDFLARE_API_TOKEN = TEST_API_TOKEN;

    let cfCalls = 0;
    let mode: 'ok' | 'variations' | 'retry-then-ok' | 'auth-fail-echo' = 'ok';
    let lastCfUrl = '';
    let lastCfAuth = '';
    let lastCfBody: any = null;

    globalThis.fetch = (async (input: any, init?: any) => {
      const url = String(input);
      if (!url.startsWith('https://api.cloudflare.com/')) {
        return originalFetch(input, init);
      }
      cfCalls++;
      lastCfUrl = url;
      lastCfAuth = init?.headers?.Authorization || '';
      lastCfBody = init?.body ? JSON.parse(String(init.body)) : null;

      if (mode === 'retry-then-ok' && cfCalls === 1) {
        return new Response(
          JSON.stringify({ success: false, errors: [{ code: 1000, message: 'Temporary overload' }] }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (mode === 'auth-fail-echo') {
        return new Response(
          JSON.stringify({
            success: false,
            errors: [
              {
                code: 10000,
                message: `Bad auth for account ${TEST_ACCOUNT_ID} using token ${TEST_API_TOKEN}`,
              },
            ],
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (mode === 'variations') {
        return new Response(
          JSON.stringify({
            success: true,
            result: {
              response: '1. Launch day is here\n2. Meet the new studio workflow\n3. Ready to schedule faster?',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          result: { response: 'Polished caption from Cloudflare Workers AI.' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    // Standard user WITHOUT a personal Gemini key can generate text via central Cloudflare provider
    const genOk = await api(srv.baseUrl, 'POST', '/api/ai/generate-text', {
      cookie: userCookie,
      body: { task: 'rewrite', input: 'draft caption text', platform: 'instagram' },
    });
    assert.equal(genOk.status, 200);
    assert.equal(genOk.body.provider, 'cloudflare');
    assert.equal(genOk.body.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    assert.equal(genOk.body.text, 'Polished caption from Cloudflare Workers AI.');
    assert.equal(lastCfUrl, `https://api.cloudflare.com/client/v4/accounts/${TEST_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`);
    assert.equal(lastCfAuth, `Bearer ${TEST_API_TOKEN}`);
    assert(Array.isArray(lastCfBody?.messages) && lastCfBody.messages.length === 2);
    assert(!genOk.text.includes(TEST_API_TOKEN));
    assert(!genOk.text.includes(TEST_ACCOUNT_ID));

    // Variations parsing
    mode = 'variations';
    const genVar = await api(srv.baseUrl, 'POST', '/api/ai/generate-text', {
      cookie: userCookie,
      body: { task: 'variations', input: 'Launch day post' },
    });
    assert.equal(genVar.status, 200);
    assert.equal(genVar.body.variations.length, 3);
    assert.equal(genVar.body.variations[0], 'Launch day is here');

    // Retry on transient 503
    mode = 'retry-then-ok';
    cfCalls = 0;
    const genRetry = await api(srv.baseUrl, 'POST', '/api/ai/generate-text', {
      cookie: userCookie,
      body: { task: 'caption', input: 'Retry me' },
    });
    assert.equal(genRetry.status, 200);
    assert.equal(cfCalls, 2, 'Expected exactly 1 retry after transient 503');

    // Secret redaction on auth error + no retries on 401
    mode = 'auth-fail-echo';
    cfCalls = 0;
    const genAuthFail = await api(srv.baseUrl, 'POST', '/api/ai/generate-text', {
      cookie: userCookie,
      body: { task: 'rewrite', input: 'Should fail auth' },
    });
    assert.equal(genAuthFail.status, 502);
    assert.equal(genAuthFail.body.errorCode, 'INVALID_CREDENTIALS');
    assert.equal(cfCalls, 1, 'Must not retry on 401 auth failure');
    assert(!genAuthFail.text.includes(TEST_API_TOKEN), 'API token leaked in response');
    assert(!genAuthFail.text.includes(TEST_ACCOUNT_ID), 'Account ID leaked in response');

    // Admin connection test records result + audit log without leaking credentials
    mode = 'ok';
    const testRes = await api(srv.baseUrl, 'POST', '/api/admin/ai/cloudflare/test', {
      cookie: adminCookie,
      body: {},
    });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.body.testResult.success, true);
    assert(!testRes.text.includes(TEST_API_TOKEN));
    assert(!testRes.text.includes(TEST_ACCOUNT_ID));

    const auditRes = await api(srv.baseUrl, 'GET', '/api/admin/audit-logs', { cookie: adminCookie });
    assert.equal(auditRes.status, 200);
    assert(auditRes.body.logs.some((l: any) => l.action === 'admin.ai_connection_tested'));
    assert(auditRes.body.logs.some((l: any) => l.action === 'admin.ai_model_updated'));

    // 6. Verify Gemini video analysis workflow remains intact and untouched by Cloudflare
    const geminiSrc = fs.readFileSync(path.resolve('server/geminiService.ts'), 'utf8');
    assert(!geminiSrc.toLowerCase().includes('cloudflare'), 'geminiService must remain dedicated to Gemini');
    const serverSrc = fs.readFileSync(path.resolve('server.ts'), 'utf8');
    assert(serverSrc.includes("app.post('/api/gemini/analyze-video'"));
    assert(serverSrc.includes('analyzeVideoWithGemini'));

    console.log('ALL HYBRID AI TESTS PASSED');
  } finally {
    globalThis.fetch = originalFetch;
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(temp.dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('HYBRID AI TEST FAILED:', err);
  process.exit(1);
});
