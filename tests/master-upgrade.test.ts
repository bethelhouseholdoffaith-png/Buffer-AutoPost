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
import {
  DEFAULT_APPEARANCE,
  initDatabase,
  resetDbClientForTests,
  setUserDeepseekKey,
  setUserGeminiKey,
  setUserOpenaiKey,
  saveUserPreferences,
  getUserPreferences,
} from '../server/db.js';
import {
  initOrganizationSchema,
  registerOrganizationRoutes,
  resetOrganizationInitForTests,
} from '../server/organizationRoutes.js';
import {
  ensureReadableAccentColor,
  getContrastRatio,
  normalizePresetId,
} from '../src/styles/appearanceTheme.js';
import { parseRoute } from '../src/utils/router.js';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autobuffer-master-'));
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
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, text, cookie };
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

async function main() {
  // 1. Appearance preset sanitization & WCAG contrast guardrails
  assert.equal(normalizePresetId('apple-liquid-glass'), 'frosted');
  assert.equal(normalizePresetId('apple-settings'), 'frosted');
  assert.equal(normalizePresetId('balanced'), 'frosted');
  assert.equal(normalizePresetId('monochrome'), 'monochrome');
  assert.equal(normalizePresetId('midnight'), 'midnight');
  assert.equal(normalizePresetId('custom'), 'custom');
  assert.equal(DEFAULT_APPEARANCE.preset, 'frosted');

  assert.ok(getContrastRatio('#FFFFFF', '#0D0E11') > 15);
  const adjustedDarkAccent = ensureReadableAccentColor('#222222', '#0D0E11', false);
  assert.ok(getContrastRatio(adjustedDarkAccent, '#0D0E11') >= 4.5);
  console.log('✓ Appearance preset sanitization and WCAG contrast checks passed');

  // 2. Router cleanup (AI Studio route removed -> home; Social Accounts preserved)
  assert.deepEqual(parseRoute('/dashboard/ai-studio'), { kind: 'dashboard', tab: 'home' });
  assert.deepEqual(parseRoute('/dashboard/ai'), { kind: 'dashboard', tab: 'home' });
  assert.deepEqual(parseRoute('/dashboard/social-accounts'), {
    kind: 'dashboard',
    tab: 'channels',
  });
  console.log('✓ Router cleanup checks passed');

  // 3. Capacitor & Android CI files present
  assert.ok(fs.existsSync(path.join(process.cwd(), 'capacitor.config.json')));
  assert.ok(
    fs.existsSync(path.join(process.cwd(), 'android', 'app', 'src', 'main', 'AndroidManifest.xml'))
  );
  assert.ok(fs.existsSync(path.join(process.cwd(), '.github', 'workflows', 'android-apk.yml')));
  assert.ok(fs.existsSync(path.join(process.cwd(), '.github', 'workflows', 'deploy-pages.yml')));
  console.log('✓ Capacitor Android project & CI workflow files verified');

  // 4. Static secret scan in client src/
  const srcFiles = walkFiles(path.join(process.cwd(), 'src'));
  for (const f of srcFiles) {
    const content = fs.readFileSync(f, 'utf8');
    assert.equal(
      content.includes('CLOUDFLARE_API_TOKEN'),
      false,
      `Forbidden secret reference CLOUDFLARE_API_TOKEN found in ${f}`
    );
    assert.equal(
      content.includes('SESSION_SECRET'),
      false,
      `Forbidden secret reference SESSION_SECRET found in ${f}`
    );
  }
  console.log('✓ Client source secret scan passed');

  // 5. Integration tests against temporary SQLite DB + mocked provider endpoints
  const temp = makeTempDb();
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
    TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
    SESSION_SECRET: process.env.SESSION_SECRET,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };

  process.env.DATABASE_URL = temp.url;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.CLOUDFLARE_ACCOUNT_ID = 'cf_test_acct_12345';
  process.env.CLOUDFLARE_API_TOKEN = 'cf_test_token_secret_xyz';

  resetDbClientForTests();
  resetOrganizationInitForTests();

  const srv = await createTestServer();
  try {
    await initDatabase();
    await initOrganizationSchema();

    const adminReg = await api(srv.baseUrl, 'POST', '/api/auth/bootstrap-admin', {
      body: { email: 'admin@master.test', displayName: 'Admin', password: 'AdminPassword123!' },
    });
    assert.equal(adminReg.status, 201);
    const adminCookie = adminReg.cookie!;

    const userReg = await api(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { email: 'creator@master.test', displayName: 'Creator', password: 'UserPassword123!' },
    });
    assert.equal(userReg.status, 201);
    const userCookie = userReg.cookie!;
    const userId = userReg.body.user.id as string;

    // 5a. Onboarding step & single-click skip persistence
    assert.equal(userReg.body.user.onboardingCompleted, false);
    const stepPatch = await api(srv.baseUrl, 'PATCH', '/api/account/onboarding', {
      cookie: userCookie,
      body: { step: 4 },
    });
    assert.equal(stepPatch.status, 200);
    assert.equal(stepPatch.body.user.onboardingStep, 4);
    assert.equal(stepPatch.body.user.onboardingCompleted, false);

    const skipPatch = await api(srv.baseUrl, 'PATCH', '/api/account/onboarding', {
      cookie: userCookie,
      body: { skip: true },
    });
    assert.equal(skipPatch.status, 200);
    assert.equal(skipPatch.body.user.onboardingCompleted, true);

    const sessionRes = await api(srv.baseUrl, 'GET', '/api/auth/me', {
      cookie: userCookie,
    });
    assert.equal(sessionRes.status, 200);
    assert.equal(sessionRes.body.user.onboardingCompleted, true);
    console.log('✓ Onboarding skip and step persistence verified');

    // 5b. DB legacy appearance normalization
    await saveUserPreferences(userId, {
      appearance: {
        ...DEFAULT_APPEARANCE,
        preset: 'apple-liquid-glass' as any,
      },
    });
    const normalizedPrefs = await getUserPreferences(userId);
    assert.equal(normalizedPrefs.appearance.preset, 'frosted');
    console.log('✓ DB legacy appearance preset normalization verified');

    // Mock upstream provider APIs cleanly (intercept non-local HTTP fetches)
    let cfCalls = 0;
    let openaiCalls = 0;
    let deepseekCalls = 0;
    let geminiCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(srv.baseUrl)) {
        return originalFetch(input as any, init);
      }
      if (url.includes('api.cloudflare.com')) {
        cfCalls++;
        return new Response(
          JSON.stringify({
            success: true,
            result: {
              response: JSON.stringify({
                recommendedTitle: 'How We Built a 60fps Video Studio',
                titles: [
                  'How We Built a 60fps Video Studio',
                  'Why Lightweight Motion Beats Heavy Glass UI',
                  'The Real Engineering Behind Fast Mobile Web Apps',
                ],
                seoReasoning: 'Leads with clear payoff and searchable terms.',
                mainKeywords: ['video studio', '60fps', 'mobile web'],
                alternativeStyles: [
                  { style: 'Curiosity', title: 'What Fixed Our Laggy Video App Overnight' },
                  { style: 'Search / How-To', title: 'Optimize Mobile Web Performance in 5 Steps' },
                  { style: 'Direct', title: 'Frosted Monochrome UI Benchmarks Explained' },
                ],
              }),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.openai.com')) {
        openaiCalls++;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    recommendedTitle: 'OpenAI Title Winner for YouTube',
                    titles: [
                      'OpenAI Title Winner for YouTube',
                      'YouTube Growth System Breakdown',
                      '3 Hooks That Boosted CTR',
                    ],
                    seoReasoning: 'Strong CTR keyword front-loading.',
                    mainKeywords: ['youtube', 'ctr'],
                    alternativeStyles: [{ style: 'Curiosity', title: 'Why Most Video Titles Fail' }],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.deepseek.com')) {
        deepseekCalls++;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    recommendedTitle: 'DeepSeek SEO Title Pick',
                    titles: ['DeepSeek SEO Title Pick', 'DeepSeek Hook Alternative'],
                    seoReasoning: 'Focused technical clarity.',
                    mainKeywords: ['seo', 'video'],
                    alternativeStyles: [{ style: 'Direct', title: 'Ship Faster Creator Tools' }],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        geminiCalls++;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        recommendedTitle: 'Gemini Video SEO Pick',
                        titles: ['Gemini Video SEO Pick', 'Gemini Second Angle'],
                        seoReasoning: 'Strong topical alignment.',
                        mainKeywords: ['gemini', 'youtube seo'],
                        alternativeStyles: [{ style: 'Listicle', title: '5 YouTube SEO Fixes' }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected outbound fetch in test: ${url}`);
    }) as typeof fetch;

    // 5c. Default auto -> Cloudflare
    const defaultGen = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'auto', topic: '60fps mobile dashboard optimization' },
    });
    assert.equal(defaultGen.status, 200);
    assert.equal(defaultGen.body.provider, 'cloudflare');
    assert.equal(defaultGen.body.recommendedTitle, 'How We Built a 60fps Video Studio');
    assert.equal(cfCalls, 1);

    // 5d. Explicit provider missing key -> strict error, ZERO silent fallback to Cloudflare
    const missingOpenAi = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'openai', topic: 'YouTube SEO hooks' },
    });
    assert.equal(missingOpenAi.status, 400);
    assert.equal(missingOpenAi.body.errorCode, 'MISSING_API_KEY');
    assert.equal(cfCalls, 1);

    const missingDeepseek = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'deepseek', topic: 'YouTube SEO hooks' },
    });
    assert.equal(missingDeepseek.status, 400);
    assert.equal(missingDeepseek.body.errorCode, 'MISSING_API_KEY');
    assert.equal(cfCalls, 1);

    const missingGemini = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'gemini', topic: 'YouTube SEO hooks' },
    });
    assert.equal(missingGemini.status, 400);
    assert.equal(missingGemini.body.errorCode, 'MISSING_API_KEY');
    assert.equal(cfCalls, 1);

    // 5e. Encrypted BYOK keys route strictly to OpenAI, DeepSeek, and Gemini
    const openaiSecret = 'sk-test-openai-secret-999';
    const deepseekSecret = 'sk-test-deepseek-secret-888';
    const geminiSecret = 'AIzaTestGeminiSecret777';
    await setUserOpenaiKey(userId, openaiSecret);
    await setUserDeepseekKey(userId, deepseekSecret);
    await setUserGeminiKey(userId, geminiSecret);

    const openaiGen = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'openai', topic: 'YouTube CTR' },
    });
    assert.equal(openaiGen.status, 200);
    assert.equal(openaiGen.body.provider, 'openai');
    assert.equal(openaiCalls, 1);
    assert.equal(openaiGen.text.includes(openaiSecret), false);

    const deepseekGen = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'deepseek', topic: 'YouTube SEO' },
    });
    assert.equal(deepseekGen.status, 200);
    assert.equal(deepseekGen.body.provider, 'deepseek');
    assert.equal(deepseekCalls, 1);
    assert.equal(deepseekGen.text.includes(deepseekSecret), false);

    const geminiGen = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'gemini', topic: 'YouTube SEO' },
    });
    assert.equal(geminiGen.status, 200);
    assert.equal(geminiGen.body.provider, 'gemini');
    assert.equal(geminiCalls, 1);
    assert.equal(geminiGen.text.includes(geminiSecret), false);

    // Clear OpenAI key and verify it returns to MISSING_API_KEY cleanly
    await setUserOpenaiKey(userId, null);
    const openaiAfterClear = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: userCookie,
      body: { provider: 'openai', topic: 'YouTube CTR' },
    });
    assert.equal(openaiAfterClear.status, 400);
    assert.equal(openaiAfterClear.body.errorCode, 'MISSING_API_KEY');

    // 5f. User preference & admin global default provider persistence
    const prefRes = await api(srv.baseUrl, 'PUT', '/api/ai/preference', {
      cookie: userCookie,
      body: { preferredAiTitleProvider: 'deepseek' },
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.body.preferredAiTitleProvider, 'deepseek');

    const adminPrefRes = await api(srv.baseUrl, 'PATCH', '/api/admin/ai/config', {
      cookie: adminCookie,
      body: { defaultTitleProvider: 'openai' },
    });
    assert.equal(adminPrefRes.status, 200);
    assert.equal(adminPrefRes.body.defaultTitleProvider, 'openai');

    const statusRes = await api(srv.baseUrl, 'GET', '/api/ai/status', { cookie: userCookie });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.userPreferredTitleProvider, 'deepseek');
    assert.equal(statusRes.body.defaultTitleProvider, 'openai');
    assert.equal(statusRes.body.titleProviders.cloudflare.available, true);
    assert.equal(statusRes.body.titleProviders.gemini.available, true);
    assert.equal(statusRes.body.titleProviders.openai.available, false);
    assert.equal(statusRes.body.titleProviders.deepseek.available, true);
    console.log('✓ Multi-provider AI Title Studio routing, zero-fallback, & secret redaction verified');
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

  console.log('ALL MASTER UPGRADE TESTS PASSED');
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
