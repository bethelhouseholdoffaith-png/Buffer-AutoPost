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
import { initDatabase, resetDbClientForTests } from '../server/db.js';
import {
  initOrganizationSchema,
  registerOrganizationRoutes,
  resetOrganizationInitForTests,
} from '../server/organizationRoutes.js';
import {
  initPlatformEnhancementsSchema,
  registerTeamEnhancementsRoutes,
} from '../server/teamEnhancementsRoutes.js';
import { initWebsiteSchema, registerWebsiteRoutes, resetWebsiteInitForTests } from '../server/websiteRoutes.js';
import { parseRoute } from '../src/utils/router.js';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bufferplus-overhaul-'));
  const filePath = path.join(dir, 'test.db');
  return { dir, url: `file:${filePath}` };
}

async function createTestServer() {
  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);
  registerWebsiteRoutes(app);
  registerAdminRoutes(app);
  registerAiRoutes(app);
  registerTeamEnhancementsRoutes(app);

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

async function main() {
  // =========================================================================
  // 1. Brand, Icon, Android Monochrome & 20-Point Website Hygiene Checks
  // =========================================================================
  const root = process.cwd();
  const logoSvg = fs.readFileSync(path.join(root, 'public/icons/bufferplus-logo.svg'), 'utf8');
  assert.ok(logoSvg.includes('id="buffer-mark"'), 'Master SVG missing #buffer-mark layer');
  assert.ok(logoSvg.includes('id="gemini-sparkle"'), 'Master SVG missing #gemini-sparkle layer');
  assert.ok(fs.existsSync(path.join(root, 'public/icons/favicon.svg')));
  assert.ok(fs.existsSync(path.join(root, 'public/icons/icon-192.png')));
  assert.ok(fs.existsSync(path.join(root, 'public/icons/icon-512.png')));
  assert.ok(fs.existsSync(path.join(root, 'public/icons/apple-touch-icon.png')));

  const monochromeXml = fs.readFileSync(
    path.join(root, 'android/app/src/main/res/drawable/ic_launcher_monochrome.xml'),
    'utf8'
  );
  assert.ok(
    monochromeXml.includes('#FFFFFFFF') || monochromeXml.includes('#FFFFFF'),
    'Monochrome adaptive icon must use single-color foreground silhouette'
  );
  assert.equal(
    /M0,0h108v108h-108z/i.test(monochromeXml),
    false,
    'Monochrome adaptive icon must NOT bake an opaque full-bleed background rectangle'
  );

  for (const xmlName of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const mipmapXml = fs.readFileSync(
      path.join(root, 'android/app/src/main/res/mipmap-anydpi-v26', xmlName),
      'utf8'
    );
    assert.ok(
      mipmapXml.includes('<monochrome android:drawable="@drawable/ic_launcher_monochrome"'),
      `${xmlName} missing <monochrome> adaptive icon layer`
    );
  }

  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('bolt.new'), false, 'index.html still references bolt.new');
  assert.ok(indexHtml.includes('favicon.svg'), 'index.html missing SVG favicon link');
  assert.ok(indexHtml.includes('apple-touch-icon.png'), 'index.html missing PNG apple-touch-icon');

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.name, 'BufferPlus');
  assert.equal(manifest.short_name, 'BufferPlus');

  // Unknown routes resolve to dedicated 404 screen
  assert.deepEqual(parseRoute('/definitely-not-a-page'), {
    kind: 'not-found',
    path: '/definitely-not-a-page',
  });
  console.log('✓ Brand SVG layers, Android monochrome icon XML, manifest, index.html, and 404 route verified');

  // =========================================================================
  // 2. Backend Integration: Multi-Buffer, Multi-Publish, Retry-Failed,
  //    Shared Team AI Keys, Real Usage Logs, Notifications & Admin APIs
  // =========================================================================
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
  process.env.CLOUDFLARE_ACCOUNT_ID = 'cf_overhaul_test_acct';
  process.env.CLOUDFLARE_API_TOKEN = 'cf_overhaul_secret_token_999';

  resetDbClientForTests();
  resetOrganizationInitForTests();
  resetWebsiteInitForTests();

  const srv = await createTestServer();
  const HAX_TOKEN = 'buf_hax_secret_token_111111';
  const JJ_TOKEN = 'buf_jj_secret_token_222222';
  const TEAM_OPENAI_KEY = 'sk-team-openai-secret-key-888888';
  const publishCalls: Array<{ token: string; channelId: string; text: string }> = [];
  let shouldFailChJj2 = true;

  try {
    await initDatabase();
    await initOrganizationSchema();
    await initWebsiteSchema();
    await initPlatformEnhancementsSchema();

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(srv.baseUrl)) {
        return originalFetch(input as any, init);
      }

      if (url === 'https://api.buffer.com') {
        const auth = String((init?.headers as any)?.Authorization || '');
        const token = auth.replace(/^Bearer\s+/i, '');
        const bodyJson = JSON.parse(String(init?.body || '{}'));
        const query = String(bodyJson.query || '');
        const vars = bodyJson.variables || {};

        if (query.includes('__type') || query.includes('__schema')) {
          return new Response(
            JSON.stringify({
              data: {
                __type: {
                  inputFields: [
                    { name: 'channelId' },
                    { name: 'text' },
                    { name: 'schedulingType' },
                    { name: 'mode' },
                    { name: 'needsApproval' },
                    { name: 'assets' },
                    { name: 'dueAt' },
                    { name: 'metadata' },
                  ],
                },
                __schema: {
                  mutationType: { fields: [{ name: 'createPost' }, { name: 'deletePost' }] },
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (query.includes('GetAccountOrganizations')) {
          if (token === HAX_TOKEN) {
            return new Response(
              JSON.stringify({ data: { account: { organizations: [{ id: 'buf_org_hax', name: 'Hax Studio' }] } } }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (token === JJ_TOKEN) {
            return new Response(
              JSON.stringify({ data: { account: { organizations: [{ id: 'buf_org_jj', name: 'JJ Media' }] } } }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(
            JSON.stringify({ errors: [{ message: 'Invalid access token', extensions: { code: 'UNAUTHENTICATED' } }] }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (query.includes('GetChannelPostingSlots')) {
          const isHax = token === HAX_TOKEN;
          const channels = isHax
            ? [
                { id: 'ch_hax_yt', name: 'Hax YouTube', service: 'youtube', timezone: 'UTC', isQueuePaused: false, postingSchedule: [] },
                { id: 'ch_hax_ig', name: 'Hax Reels', service: 'instagram', timezone: 'UTC', isQueuePaused: false, postingSchedule: [] },
              ]
            : [
                { id: 'ch_jj_tt', name: 'JJ TikTok', service: 'tiktok', timezone: 'UTC', isQueuePaused: false, postingSchedule: [] },
                { id: 'ch_jj_yt', name: 'JJ YouTube', service: 'youtube', timezone: 'UTC', isQueuePaused: false, postingSchedule: [] },
              ];
          return new Response(
            JSON.stringify({ data: { channels } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (query.includes('createPost')) {
          const chId = String(vars?.input?.channelId || '');
          const text = String(vars?.input?.text || '');
          publishCalls.push({ token, channelId: chId, text });
          if (chId === 'ch_jj_yt' && shouldFailChJj2) {
            return new Response(
              JSON.stringify({ data: { createPost: { message: 'Temporary YouTube quota error' } } }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(
            JSON.stringify({
              data: {
                createPost: {
                  post: {
                    id: `bp_${chId}_${publishCalls.length}`,
                    text,
                    status: 'scheduled',
                  },
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      if (url.includes('api.openai.com')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    recommendedTitle: 'Team Key Generated Title',
                    titles: ['Team Key Generated Title', 'Second Team Title'],
                    seoReasoning: 'Concise hook.',
                    mainKeywords: ['team', 'bufferplus'],
                    alternativeStyles: [{ style: 'Direct', title: 'Direct Hook' }],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      throw new Error(`Unexpected outbound fetch in overhaul test: ${url}`);
    }) as typeof fetch;

    // Seed Admin (Owner of Team Org), Editor, Viewer, and Outsider
    const adminReg = await api(srv.baseUrl, 'POST', '/api/auth/bootstrap-admin', {
      body: { email: 'hax@bufferplus.test', displayName: 'Hax', password: 'AdminPassword123!' },
    });
    assert.equal(adminReg.status, 201);
    const haxCookie = adminReg.cookie!;

    const jjReg = await api(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { email: 'jj@bufferplus.test', displayName: 'JJ', password: 'UserPassword123!' },
    });
    assert.equal(jjReg.status, 201);
    const jjCookie = jjReg.cookie!;

    const viewerReg = await api(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { email: 'viewer@bufferplus.test', displayName: 'Viewer', password: 'UserPassword123!' },
    });
    assert.equal(viewerReg.status, 201);
    const viewerCookie = viewerReg.cookie!;

    const outsiderReg = await api(srv.baseUrl, 'POST', '/api/auth/register', {
      body: { email: 'outsider@bufferplus.test', displayName: 'Outsider', password: 'UserPassword123!' },
    });
    assert.equal(outsiderReg.status, 201);
    const outsiderCookie = outsiderReg.cookie!;

    // Create shared team organization owned by Hax
    const orgCreate = await api(srv.baseUrl, 'POST', '/api/organizations', {
      cookie: haxCookie,
      body: { name: 'Hax & JJ Studio' },
    });
    assert.equal(orgCreate.status, 201);
    const teamOrgId = String(orgCreate.body.organization.id);

    // Invite JJ as editor & Viewer as viewer
    const jjInvite = await api(srv.baseUrl, 'POST', `/api/organizations/${teamOrgId}/invitations`, {
      cookie: haxCookie,
      body: { role: 'editor', maxUses: 1 },
    });
    assert.equal(jjInvite.status, 201);
    const jjAccept = await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
      cookie: jjCookie,
      body: { code: jjInvite.body.invitation.code },
    });
    assert.equal(jjAccept.status, 200);

    const viewerInvite = await api(srv.baseUrl, 'POST', `/api/organizations/${teamOrgId}/invitations`, {
      cookie: haxCookie,
      body: { role: 'viewer', maxUses: 1 },
    });
    assert.equal(viewerInvite.status, 201);
    const viewerAccept = await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
      cookie: viewerCookie,
      body: { code: viewerInvite.body.invitation.code },
    });
    assert.equal(viewerAccept.status, 200);

    // Switch active orgs
    const sw1 = await api(srv.baseUrl, 'POST', `/api/organizations/${teamOrgId}/switch`, { cookie: haxCookie });
    assert.equal(sw1.status, 200);
    const sw2 = await api(srv.baseUrl, 'POST', `/api/organizations/${teamOrgId}/switch`, { cookie: jjCookie });
    assert.equal(sw2.status, 200);
    const sw3 = await api(srv.baseUrl, 'POST', `/api/organizations/${teamOrgId}/switch`, { cookie: viewerCookie });
    assert.equal(sw3.status, 200);

    // 2a. Multi-Buffer Connections (Hax + JJ tokens inside one org, tokens NEVER leaked)
    const connHax = await api(srv.baseUrl, 'POST', '/api/org/buffer-connections', {
      cookie: haxCookie,
      body: { label: 'Hax Buffer', token: HAX_TOKEN },
    });
    assert.equal(connHax.status, 201);
    assert.equal(connHax.body.connection.channelCount, 2);
    assert.equal(connHax.text.includes(HAX_TOKEN), false);

    const connJj = await api(srv.baseUrl, 'POST', '/api/org/buffer-connections', {
      cookie: jjCookie,
      body: { label: 'JJ Buffer', token: JJ_TOKEN },
    });
    assert.equal(connJj.status, 201);
    assert.equal(connJj.body.connection.channelCount, 2);
    assert.equal(connJj.text.includes(JJ_TOKEN), false);

    // Viewer blocked from adding connection
    const viewerConnAdd = await api(srv.baseUrl, 'POST', '/api/org/buffer-connections', {
      cookie: viewerCookie,
      body: { label: 'Viewer Buffer', token: HAX_TOKEN },
    });
    assert.equal(viewerConnAdd.status, 403);

    // Outsider cannot see Hax & JJ connections
    const outsiderList = await api(srv.baseUrl, 'GET', '/api/org/buffer-connections', { cookie: outsiderCookie });
    assert.equal(outsiderList.status, 200);
    assert.equal(outsiderList.body.connections.length, 0);

    // Team list shows both connections & 4 enriched channels without leaking raw tokens
    const teamList = await api(srv.baseUrl, 'GET', '/api/org/buffer-connections', { cookie: haxCookie });
    assert.equal(teamList.status, 200);
    assert.equal(teamList.body.connections.length, 2);
    assert.equal(teamList.text.includes(HAX_TOKEN), false);
    assert.equal(teamList.text.includes(JJ_TOKEN), false);

    const enrichedRes = await api(srv.baseUrl, 'GET', '/api/org/channels-enriched', { cookie: viewerCookie });
    assert.equal(enrichedRes.status, 200);
    assert.equal(enrichedRes.body.channels.length, 4);
    console.log('✓ Multi-Buffer connections (Hax + JJ), RBAC, cross-org isolation, & zero token leaks verified');

    // 2b. Multi-Destination Publishing with Partial Failure + Idempotent Retry-Failed
    const viewerPub = await api(srv.baseUrl, 'POST', '/api/org/publish-multi', {
      cookie: viewerCookie,
      body: {
        channelIds: ['ch_hax_yt'],
        text: 'Blocked publish',
        videoUrl: 'https://cdn.bufferplus.test/video.mp4',
      },
    });
    assert.equal(viewerPub.status, 403);

    const multiPub = await api(srv.baseUrl, 'POST', '/api/org/publish-multi', {
      cookie: haxCookie,
      body: {
        channelIds: ['ch_hax_yt', 'ch_hax_ig', 'ch_jj_tt', 'ch_jj_yt'],
        text: 'Default Launch Caption',
        captionOverrides: { ch_jj_tt: 'Custom TikTok Caption!' },
        videoUrl: 'https://cdn.bufferplus.test/launch.mp4',
        idempotencyKey: 'batch-idem-001',
      },
    });
    assert.equal(multiPub.status, 200);
    assert.equal(multiPub.body.partialFailure, true);
    assert.equal(multiPub.body.okCount, 3);
    assert.equal(multiPub.body.failCount, 1);
    const postId = String(multiPub.body.postId);

    // Verify correct token routing & per-channel caption override
    const ttCall = publishCalls.find((c) => c.channelId === 'ch_jj_tt');
    assert.ok(ttCall);
    assert.equal(ttCall.token, JJ_TOKEN);
    assert.equal(ttCall.text, 'Custom TikTok Caption!');
    const haxCall = publishCalls.find((c) => c.channelId === 'ch_hax_yt');
    assert.ok(haxCall);
    assert.equal(haxCall.token, HAX_TOKEN);
    assert.equal(haxCall.text, 'Default Launch Caption');

    // Retry ONLY failed destination after upstream recovers
    shouldFailChJj2 = false;
    const callsBeforeRetry = publishCalls.length;
    const retryRes = await api(srv.baseUrl, 'POST', `/api/org/posts/${postId}/retry-failed`, {
      cookie: haxCookie,
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.retriedCount, 1);
    assert.equal(publishCalls.length - callsBeforeRetry, 1, 'Retry MUST NOT duplicate already-scheduled channels');
    assert.equal(publishCalls[publishCalls.length - 1].channelId, 'ch_jj_yt');

    const destRes = await api(srv.baseUrl, 'GET', `/api/org/posts/${postId}/destinations`, { cookie: haxCookie });
    assert.equal(destRes.status, 200);
    assert.equal(destRes.body.destinations.every((d: any) => d.status === 'scheduled'), true);

    // Re-submitting same idempotencyKey MUST NOT re-call Buffer
    const callsBeforeDup = publishCalls.length;
    const dupPub = await api(srv.baseUrl, 'POST', '/api/org/publish-multi', {
      cookie: haxCookie,
      body: {
        channelIds: ['ch_hax_yt', 'ch_hax_ig', 'ch_jj_tt', 'ch_jj_yt'],
        text: 'Default Launch Caption',
        videoUrl: 'https://cdn.bufferplus.test/launch.mp4',
        idempotencyKey: 'batch-idem-001',
        postId,
      },
    });
    assert.equal(dupPub.status, 200);
    assert.equal(dupPub.body.okCount, 4);
    assert.equal(publishCalls.length, callsBeforeDup, 'Idempotent replay must NOT call Buffer again');
    console.log('✓ Multi-destination publish, caption overrides, partial failure retry & idempotency verified');

    // 2c. Shared Team AI Keys & Real Usage Logging
    const viewerAiSet = await api(srv.baseUrl, 'PUT', '/api/org/ai-config/openai', {
      cookie: viewerCookie,
      body: { apiKey: TEAM_OPENAI_KEY, skipVerify: true },
    });
    assert.equal(viewerAiSet.status, 403);

    const adminAiSet = await api(srv.baseUrl, 'PUT', '/api/org/ai-config/openai', {
      cookie: haxCookie,
      body: { apiKey: TEAM_OPENAI_KEY, skipVerify: true },
    });
    assert.equal(adminAiSet.status, 200);
    assert.equal(adminAiSet.text.includes(TEAM_OPENAI_KEY), false);

    // Editor (JJ) with NO personal OpenAI key can use team key transparently without seeing it
    const jjAiGet = await api(srv.baseUrl, 'GET', '/api/org/ai-config', { cookie: jjCookie });
    assert.equal(jjAiGet.status, 200);
    assert.equal(jjAiGet.body.providers.openai.configured, true);
    assert.equal(jjAiGet.text.includes(TEAM_OPENAI_KEY), false);

    const jjGen = await api(srv.baseUrl, 'POST', '/api/ai/generate-titles', {
      cookie: jjCookie,
      body: { provider: 'openai', topic: 'Multi-Buffer publishing launch' },
    });
    assert.equal(jjGen.status, 200);
    assert.equal(jjGen.body.provider, 'openai');
    assert.equal(jjGen.text.includes(TEAM_OPENAI_KEY), false);

    const usageRes = await api(srv.baseUrl, 'GET', '/api/usage/summary', { cookie: haxCookie });
    assert.equal(usageRes.status, 200);
    assert.ok(usageRes.body.ai.totalRequests30d >= 1);
    assert.equal(usageRes.body.bufferConnections, 2);
    assert.equal(usageRes.body.connectedChannels, 4);
    console.log('✓ Shared team AI keys, RBAC, key fallback, secret redaction & real usage summary verified');

    // 2d. Notifications Persistence
    const notifPut = await api(srv.baseUrl, 'PUT', '/api/account/notifications', {
      cookie: jjCookie,
      body: {
        emailPublishFailures: true,
        emailWeeklyDigest: true,
        emailTeamInvites: false,
        inAppPublishAlerts: true,
        inAppAiUsageAlerts: false,
      },
    });
    assert.equal(notifPut.status, 200);
    const notifGet = await api(srv.baseUrl, 'GET', '/api/account/notifications', { cookie: jjCookie });
    assert.equal(notifGet.status, 200);
    assert.equal(notifGet.body.notifications.emailWeeklyDigest, true);
    assert.equal(notifGet.body.notifications.inAppAiUsageAlerts, false);
    console.log('✓ Persisted notification preferences verified');

    // 2e. Expanded Admin APIs (Strict Admin Only + Zero Secrets)
    const nonAdminHealth = await api(srv.baseUrl, 'GET', '/api/admin/system-health', { cookie: jjCookie });
    assert.equal(nonAdminHealth.status, 403);

    const health = await api(srv.baseUrl, 'GET', '/api/admin/system-health', { cookie: haxCookie });
    assert.equal(health.status, 200);
    assert.equal(health.body.database.status, 'healthy');
    assert.equal(health.text.includes(process.env.CLOUDFLARE_API_TOKEN!), false);
    assert.equal(health.text.includes(process.env.SESSION_SECRET!), false);

    const orgsAdmin = await api(srv.baseUrl, 'GET', '/api/admin/organizations', { cookie: haxCookie });
    assert.equal(orgsAdmin.status, 200);
    assert.ok(orgsAdmin.body.organizations.some((o: any) => o.name === 'Hax & JJ Studio'));

    const usageAdmin = await api(srv.baseUrl, 'GET', '/api/admin/usage', { cookie: haxCookie });
    assert.equal(usageAdmin.status, 200);
    assert.ok(usageAdmin.body.aiByProvider.length >= 1);

    const flagsPatch = await api(srv.baseUrl, 'PATCH', '/api/admin/feature-flags', {
      cookie: haxCookie,
      body: { publicSuggestionsEnabled: false },
    });
    assert.equal(flagsPatch.status, 200);
    assert.equal(flagsPatch.body.flags.publicSuggestionsEnabled, false);

    const publicFlags = await api(srv.baseUrl, 'GET', '/api/public/runtime-flags');
    assert.equal(publicFlags.status, 200);
    assert.equal(publicFlags.body.flags.publicSuggestionsEnabled, false);

    // Support inbox round-trip
    const contactPost = await api(srv.baseUrl, 'POST', '/api/public/contact', {
      body: {
        name: 'Taylor',
        email: 'taylor@example.com',
        subject: 'Question on teams',
        category: 'general',
        message: 'Testing real support inbox persistence and status updates.',
      },
    });
    assert.equal(contactPost.status, 201);
    const supportInbox = await api(srv.baseUrl, 'GET', '/api/admin/support', { cookie: haxCookie });
    assert.equal(supportInbox.status, 200);
    assert.ok(supportInbox.body.contacts.length >= 1);
    const ticketId = supportInbox.body.contacts[0].id;
    const statusPatch = await api(srv.baseUrl, 'PATCH', `/api/admin/support/contact/${ticketId}`, {
      cookie: haxCookie,
      body: { status: 'resolved' },
    });
    assert.equal(statusPatch.status, 200);
    assert.equal(statusPatch.body.status, 'resolved');
    console.log('✓ Expanded admin APIs (health, teams, usage, flags, support inbox) verified');
  } finally {
    globalThis.fetch = originalFetch;
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    resetWebsiteInitForTests();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(temp.dir, { recursive: true, force: true });
  }

  console.log('ALL MASTER OVERHAUL TESTS PASSED');
}

main().catch((err) => {
  console.error('OVERHAUL TEST FAILED:', err);
  process.exit(1);
});
