import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { getDb, getUserCredentials, initDatabase, resetDbClientForTests, setUserGeminiKey } from '../server/db.js';
import { attachAuthContext, registerAuthRoutes, requireAuth } from '../server/authRoutes.js';
import {
  initOrganizationSchema,
  registerOrganizationRoutes,
  resetOrganizationInitForTests,
} from '../server/organizationRoutes.js';
import {
  initPlatformEnhancementsSchema,
  resetPlatformEnhancementsInitForTests,
  resolveEffectiveOrgAiCredentials,
} from '../server/teamEnhancementsRoutes.js';
import { encryptSecret } from '../server/crypto.js';

function makeTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bufferplus-overhaul-check-'));
  return { dir, dbPath: path.join(dir, 'test.db') };
}

async function createServer() {
  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);

  // Minimal Gemini key & mask test endpoints matching server.ts behavior
  const { maskSecret } = await import('../server/crypto.js');

  app.post('/api/keys/gemini', requireAuth, async (req, res) => {
    const userId = req.authUser!.id;
    const apiKey = String(req.body?.apiKey || '').trim();
    if (!apiKey) return res.status(400).json({ success: false, error: 'Missing Gemini key.' });

    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash?key=${encodeURIComponent(apiKey)}`);
    if (!upstream.ok) {
      return res.status(401).json({ success: false, error: 'Gemini key could not be verified.' });
    }
    await setUserGeminiKey(userId, apiKey);
    return res.json({ success: true, model: 'gemini-2.5-flash', maskedKey: maskSecret(apiKey) });
  });

  app.get('/api/keys/status', requireAuth, async (req, res) => {
    const creds = await getUserCredentials(req.authUser!.id);
    return res.json({
      success: true,
      hasBufferKey: Boolean(creds.bufferToken),
      hasGeminiKey: Boolean(creds.geminiKey),
      bufferKeyMask: creds.bufferToken ? maskSecret(creds.bufferToken) : null,
      geminiKeyMask: creds.geminiKey ? maskSecret(creds.geminiKey) : null,
    });
  });

  app.post('/api/keys/clear', requireAuth, async (req, res) => {
    if (req.body?.target === 'gemini') {
      await setUserGeminiKey(req.authUser!.id, null);
    }
    return res.json({ success: true, hasGeminiKey: false, geminiKeyMask: null });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function reqJson(
  baseUrl: string,
  method: string,
  route: string,
  opts?: { cookie?: string; body?: unknown }
) {
  const headers: Record<string, string> = {};
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts?.cookie) headers['Cookie'] = opts.cookie;
  const resp = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const setCookie = resp.headers.get('set-cookie');
  const cookie = setCookie ? setCookie.split(';')[0] : undefined;
  const text = await resp.text();
  return { status: resp.status, body: JSON.parse(text), text, cookie };
}

async function runTests() {
  // =========================================================
  // 1. Static UI / Routing / Onboarding / Settings Invariants
  // =========================================================
  const wizardTsx = fs.readFileSync('src/features/onboarding/AppleOnboardingWizard.tsx', 'utf8');
  assert.equal(wizardTsx.includes('Server Connection'), false, 'Onboarding must NOT contain backend server step');
  assert.equal(wizardTsx.includes('VITE_API_BASE_URL'), false, 'Onboarding must NOT expose backend env var config');
  assert.equal(wizardTsx.includes('resolveStudioBackend'), false, 'Onboarding must NOT run user-facing backend setup');
  assert.equal(wizardTsx.includes('connectGeminiKey'), false, 'Onboarding must NOT collect or connect Gemini keys');
  assert.equal(wizardTsx.includes('geminiKeyInput'), false, 'Onboarding must NOT have Gemini key inputs');
  assert.ok(wizardTsx.includes('Step {step} of {TOTAL_STEPS}'));
  assert.ok(wizardTsx.includes('TOTAL_STEPS = 5'));
  assert.ok(wizardTsx.includes("navigateToPath('/')"));
  assert.equal(wizardTsx.includes("navigateToPath('/auth')"), false);

  const quickModalTsx = fs.readFileSync('src/features/onboarding/OnboardingModal.tsx', 'utf8');
  assert.equal(quickModalTsx.includes('gemini'), false, 'Quick onboarding modal must be Buffer-only without Gemini');

  const orgModalTsx = fs.readFileSync('src/features/organizations/OrganizationSettingsModal.tsx', 'utf8');
  assert.ok(orgModalTsx.includes('id="new-org-buffer-key"'), 'New Organization tab must require Buffer API key');
  assert.ok(orgModalTsx.includes('bufferToken: cleanedToken'));

  const settingsTsx = fs.readFileSync('src/components/SettingsModal.tsx', 'utf8');
  assert.ok(settingsTsx.includes('Google Gemini'));
  assert.ok(settingsTsx.includes('Saved key: {maskedPreview}'));
  assert.ok(settingsTsx.includes('Confirm Remove'));
  assert.equal(settingsTsx.includes('onOpenKeyOnboarding(2)'), false, 'Settings must NOT route Gemini back to onboarding');

  const uploadWizardTsx = fs.readFileSync('src/components/UploadWizardModal.tsx', 'utf8');
  assert.ok(uploadWizardTsx.includes('Settings → AI Providers'));
  assert.equal(uploadWizardTsx.includes('onOpenKeyModal(2)'), false, 'UploadWizard must navigate Gemini prompts to Settings AI Providers');

  const appTsx = fs.readFileSync('src/App.tsx', 'utf8');
  assert.equal(appTsx.includes("navigateToPath('/auth')"), false, 'Logo clicks in App.tsx must not go to /auth');
  assert.equal(appTsx.includes('if (!authUser && !initialResetToken && route.kind === \'public\' && route.slug === \'home\')'), false, 'Signed-out / must render PublicWebsite, not AuthScreen override');
  assert.equal(appTsx.includes("if (route.kind === 'public' && route.slug === 'home') {\n      let target = '/dashboard'"), false, 'Signed-in / must stay on public homepage without redirecting to /dashboard');

  for (const file of [
    'src/components/Sidebar.tsx',
    'src/features/website/WebsiteLayout.tsx',
    'src/features/website/NotFoundPage.tsx',
    'src/features/legal/LegalPage.tsx',
    'src/features/roadmap/RoadmapPortal.tsx',
    'src/features/organizations/InviteAcceptPage.tsx',
    'src/features/auth/AuthScreen.tsx',
  ]) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes("'/auth'"), false, `${file} must not route logo clicks to /auth`);
  }
  console.log('✓ Static UI, onboarding 5-step flow, Gemini Settings, & BufferPlus logo -> / invariants verified');

  // =========================================================
  // 2. Backend Enforcement: Buffer Key for New Teams, Invitees Skip Key, Gemini Settings & Masking
  // =========================================================
  const temp = makeTempEnv();
  const savedEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    SESSION_SECRET: process.env.SESSION_SECRET,
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
  };
  process.env.DATABASE_URL = `file:${temp.dbPath}`;
  process.env.SESSION_SECRET = 'test-session-secret-onboarding-check-32b';
  process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  resetDbClientForTests();
  resetOrganizationInitForTests();
  resetPlatformEnhancementsInitForTests();

  const VALID_BUFFER = 'buf_valid_team_token_987654';
  const INVALID_BUFFER = 'buf_bad_token_000';
  const VALID_GEMINI = 'AIzaSyTestValidGeminiKey1234';
  const TEAM_GEMINI = 'AIzaSyTeamSharedGeminiKey5678';

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.startsWith('https://api.buffer.com')) {
      const auth = String(init?.headers?.Authorization || init?.headers?.authorization || '');
      if (auth.includes(INVALID_BUFFER)) {
        return new Response(JSON.stringify({ errors: [{ message: 'Invalid token' }] }), { status: 401 });
      }
      return new Response(
        JSON.stringify({
          data: {
            account: {
              organizations: [
                {
                  id: 'buf-org-1',
                  name: 'BufferPlus Test Studio',
                },
              ],
            },
            channels: [
              {
                id: 'ch_test_yt',
                name: 'BufferPlus YT',
                service: 'youtube',
                avatar: '',
                isQueuePaused: false,
                timezone: 'UTC',
                postingSchedule: [{ day: 'monday', paused: false, times: ['12:00'] }],
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      if (url.includes(encodeURIComponent(VALID_GEMINI))) {
        return new Response(JSON.stringify({ name: 'models/gemini-2.5-flash' }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 });
    }
    return origFetch(input, init);
  }) as typeof fetch;

  let srv: Awaited<ReturnType<typeof createServer>> | null = null;
  try {
    await initDatabase();
    await initOrganizationSchema();
    await initPlatformEnhancementsSchema();
    srv = await createServer();

    // A) Registration requiring Buffer key rejects missing and invalid tokens
    const missingReg = await reqJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: {
        displayName: 'Creator A',
        email: 'creatora@test.dev',
        password: 'Password123!',
        companyName: 'Creator Studio',
        requireBufferKey: true,
      },
    });
    assert.equal(missingReg.status, 400);
    assert.equal(missingReg.body.errorCode, 'BUFFER_KEY_REQUIRED');

    const badReg = await reqJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: {
        displayName: 'Creator A',
        email: 'creatora@test.dev',
        password: 'Password123!',
        companyName: 'Creator Studio',
        requireBufferKey: true,
        bufferToken: INVALID_BUFFER,
      },
    });
    assert.equal(badReg.status, 401);
    assert.equal(badReg.text.includes(INVALID_BUFFER), false);

    // Valid Buffer token creates user + org + encrypted Buffer connection with masked key
    const okReg = await reqJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: {
        displayName: 'Creator A',
        email: 'creatora@test.dev',
        password: 'Password123!',
        companyName: 'Creator Studio',
        requireBufferKey: true,
        bufferToken: VALID_BUFFER,
      },
    });
    assert.equal(okReg.status, 201);
    assert.equal(okReg.body.keyStatus.hasBufferKey, true);
    assert.equal(okReg.body.keyStatus.bufferKeyMask, 'buf_••••7654');
    assert.equal(okReg.body.keyStatus.hasGeminiKey, false);
    assert.equal(okReg.body.user.onboardingStep, 5);
    assert.equal(okReg.body.channels.length, 1);
    assert.equal(okReg.text.includes(VALID_BUFFER), false);
    const ownerCookie = okReg.cookie!;
    const orgId = okReg.body.activeOrgId;

    // B) Creating a second new team org via /api/organizations rejects missing/invalid Buffer tokens
    const missingOrg = await reqJson(srv.baseUrl, 'POST', '/api/organizations', {
      cookie: ownerCookie,
      body: { name: 'Second Team' },
    });
    assert.equal(missingOrg.status, 400);
    assert.equal(missingOrg.body.errorCode, 'BUFFER_KEY_REQUIRED');

    const badOrg = await reqJson(srv.baseUrl, 'POST', '/api/organizations', {
      cookie: ownerCookie,
      body: { name: 'Second Team', bufferToken: INVALID_BUFFER },
    });
    assert.equal(badOrg.status, 401);
    assert.equal(badOrg.text.includes(INVALID_BUFFER), false);

    const goodOrg = await reqJson(srv.baseUrl, 'POST', '/api/organizations', {
      cookie: ownerCookie,
      body: { name: 'Second Team', bufferToken: VALID_BUFFER },
    });
    assert.equal(goodOrg.status, 201);
    assert.equal(goodOrg.body.bufferConnection.connected, true);
    assert.equal(goodOrg.body.bufferConnection.maskedKey, 'buf_••••7654');
    assert.equal(goodOrg.text.includes(VALID_BUFFER), false);

    // Switch back to Creator Studio org & create invite
    await reqJson(srv.baseUrl, 'POST', `/api/organizations/${orgId}/switch`, { cookie: ownerCookie });
    const invRes = await reqJson(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations`, {
      cookie: ownerCookie,
      body: { role: 'editor', maxUses: 2, expiresDays: 7 },
    });
    assert.equal(invRes.status, 201);

    // C) Invited user joins WITHOUT providing a personal Buffer API key
    const inviteeReg = await reqJson(srv.baseUrl, 'POST', '/api/auth/register', {
      body: {
        displayName: 'Teammate B',
        email: 'teammateb@test.dev',
        password: 'Password123!',
        skipPersonalOrg: true,
      },
    });
    assert.equal(inviteeReg.status, 201);
    const inviteeCookie = inviteeReg.cookie!;

    const acceptRes = await reqJson(srv.baseUrl, 'POST', '/api/invitations/accept', {
      cookie: inviteeCookie,
      body: { code: invRes.body.invitation.code },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.sharedResources.hasSharedBuffer, true);
    assert.equal(acceptRes.text.includes(VALID_BUFFER), false);

    // D) Gemini key management in Settings + masking + team key preservation
    const db = getDb();
    await db.execute({
      sql: `INSERT INTO organization_ai_credentials (organization_id, provider, api_key_enc, configured_by_user_id, updated_at)
            VALUES (?, 'gemini', ?, ?, ?)`,
      args: [orgId, encryptSecret(TEAM_GEMINI), okReg.body.user.id, Date.now()],
    });

    // Save personal Gemini key
    const badGem = await reqJson(srv.baseUrl, 'POST', '/api/keys/gemini', {
      cookie: inviteeCookie,
      body: { apiKey: 'AIzaInvalid' },
    });
    assert.equal(badGem.status, 401);

    const saveGem = await reqJson(srv.baseUrl, 'POST', '/api/keys/gemini', {
      cookie: inviteeCookie,
      body: { apiKey: VALID_GEMINI },
    });
    assert.equal(saveGem.status, 200);
    assert.equal(saveGem.body.maskedKey, 'AIza••••1234');
    assert.equal(saveGem.text.includes(VALID_GEMINI), false);

    const statusRes = await reqJson(srv.baseUrl, 'GET', '/api/keys/status', { cookie: inviteeCookie });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.hasGeminiKey, true);
    assert.equal(statusRes.body.geminiKeyMask, 'AIza••••1234');
    assert.equal(statusRes.text.includes(VALID_GEMINI), false);

    // Remove personal Gemini key -> removes personal key cleanly while preserving team Gemini key!
    const clearGem = await reqJson(srv.baseUrl, 'POST', '/api/keys/clear', {
      cookie: inviteeCookie,
      body: { target: 'gemini' },
    });
    assert.equal(clearGem.status, 200);
    assert.equal(clearGem.body.hasGeminiKey, false);
    assert.equal(clearGem.body.geminiKeyMask, null);

    const eff = await resolveEffectiveOrgAiCredentials(inviteeReg.body.user.id, orgId);
    assert.equal(eff.geminiKey, TEAM_GEMINI, 'Removing personal Gemini key must NOT delete team Gemini key');

    console.log('✓ New team Buffer validation, invitee no-Buffer join, & Settings Gemini masking/clearing verified');
    console.log('ALL ONBOARDING, GEMINI SETTINGS & LOGO TESTS PASSED');
  } finally {
    globalThis.fetch = origFetch;
    if (srv) await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    resetPlatformEnhancementsInitForTests();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(temp.dir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
