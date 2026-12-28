import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createClient } from '@libsql/client';
import { attachAuthContext, registerAuthRoutes } from '../server/authRoutes.js';
import {
  findPostOrgsByBufferPostId,
  getDb,
  initDatabase,
  resetDbClientForTests,
} from '../server/db.js';
import {
  initOrganizationSchema,
  registerOrganizationRoutes,
  resetOrganizationInitForTests,
} from '../server/organizationRoutes.js';

interface TestResponse<T = any> {
  status: number;
  body: T;
  cookie?: string;
}

function makeTempDbPath(name: string): { dir: string; filePath: string; url: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `autobuffer-${name}-`));
  const filePath = path.join(dir, 'test.db');
  return { dir, filePath, url: `file:${filePath}` };
}

function cleanupTempDir(dir: string) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failures
  }
}

async function createTestServer(): Promise<{
  server: http.Server;
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object', 'Expected TCP server address');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    server,
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function api<T = any>(
  baseUrl: string,
  method: string,
  route: string,
  options?: { body?: unknown; cookie?: string }
): Promise<TestResponse<T>> {
  const headers: Record<string, string> = {};
  if (options?.cookie) {
    headers['Cookie'] = options.cookie;
  }
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() || [];
  const cookieHeader = setCookie.length > 0 ? setCookie.map((c) => c.split(';')[0]).join('; ') : undefined;
  let body: any = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, cookie: cookieHeader };
}

async function registerUser(
  baseUrl: string,
  email: string,
  displayName: string,
  companyName?: string
): Promise<{ cookie: string; userId: string; activeOrgId: string }> {
  const res = await api(baseUrl, 'POST', '/api/auth/register', {
    body: {
      email,
      displayName,
      password: 'StrongPassword123!',
      companyName,
    },
  });
  assert.equal(res.status, 201, `Expected 201 registering ${email}, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert(res.cookie, 'Expected session cookie on register');
  return {
    cookie: res.cookie,
    userId: res.body.user.id,
    activeOrgId: res.body.activeOrgId,
  };
}

async function testLegacyMigrationAndIdempotency() {
  const temp = makeTempDbPath('migration');
  try {
    process.env.DATABASE_URL = temp.url;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;

    // Seed a legacy pre-org-scoping database
    const legacy = createClient({ url: temp.url });
    const now = Date.now();
    await legacy.executeMultiple(`
      CREATE TABLE schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        company_name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        status TEXT NOT NULL DEFAULT 'active',
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        onboarding_step INTEGER NOT NULL DEFAULT 0,
        has_seen_welcome INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_login_at INTEGER
      );
      CREATE TABLE user_channels (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      CREATE TABLE scheduled_posts (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL,
        service TEXT NOT NULL,
        avatar TEXT,
        time_label TEXT NOT NULL,
        title TEXT NOT NULL,
        date_key TEXT NOT NULL,
        video_url TEXT,
        buffer_post_ids_json TEXT,
        platform_options_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      CREATE TABLE organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        logo_url TEXT NOT NULL DEFAULT '',
        logo_blob BLOB,
        logo_mime_type TEXT,
        owner_user_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE organization_invitations (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        max_uses INTEGER NOT NULL DEFAULT 5,
        uses_count INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER,
        revoked_at INTEGER,
        created_by_user_id TEXT,
        created_by_email TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE organization_invitation_accepts (
        id TEXT PRIMARY KEY,
        invitation_id TEXT NOT NULL,
        organization_id TEXT NOT NULL,
        accepted_by_user_id TEXT NOT NULL,
        accepted_at INTEGER NOT NULL
      );
    `);

    await legacy.execute({
      sql: `INSERT INTO users (id, email, display_name, company_name, password_hash, role, status, onboarding_completed, onboarding_step, has_seen_welcome, created_at, updated_at)
            VALUES ('legacy-u1', 'legacy@example.com', 'Legacy User', 'Legacy Co', 'dummy-hash', 'user', 'active', 1, 7, 1, ?, ?)`,
      args: [now, now],
    });
    await legacy.execute({
      sql: `INSERT INTO user_channels (id, user_id, data_json, updated_at)
            VALUES ('ch-1', 'legacy-u1', ?, ?)`,
      args: [JSON.stringify({ id: 'ch-1', name: 'Legacy IG', service: 'instagram' }), now],
    });
    await legacy.execute({
      sql: `INSERT INTO scheduled_posts (id, user_id, channel_id, channel_name, service, time_label, title, date_key, created_at, updated_at)
            VALUES ('post-legacy-1', 'legacy-u1', 'ch-1', 'Legacy IG', 'instagram', '9:00 AM', 'Legacy Post', '2026-12-20', ?, ?)`,
      args: [now, now],
    });
    await legacy.execute({
      sql: `INSERT INTO organizations (id, name, slug, created_at, updated_at) VALUES ('org-dup', 'Dup Org', 'dup-org', ?, ?)`,
      args: [now, now],
    });
    await legacy.execute({
      sql: `INSERT INTO organization_invitations (id, organization_id, token_hash, role, max_uses, uses_count, created_at)
            VALUES ('inv-dup', 'org-dup', 'hash-dup', 'editor', 5, 1, ?)`,
      args: [now],
    });
    // Insert duplicate accept records for same invitation + user
    await legacy.execute({
      sql: `INSERT INTO organization_invitation_accepts (id, invitation_id, organization_id, accepted_by_user_id, accepted_at)
            VALUES ('acc-1', 'inv-dup', 'org-dup', 'legacy-u1', ?)`,
      args: [now],
    });
    await legacy.execute({
      sql: `INSERT INTO organization_invitation_accepts (id, invitation_id, organization_id, accepted_by_user_id, accepted_at)
            VALUES ('acc-2', 'inv-dup', 'org-dup', 'legacy-u1', ?)`,
      args: [now + 100],
    });
    legacy.close();

    resetDbClientForTests();
    resetOrganizationInitForTests();

    // Run migration once
    await initDatabase();
    await initOrganizationSchema();

    // Run migration again to verify idempotency
    resetOrganizationInitForTests();
    await initOrganizationSchema();

    const db = getDb();

    // Legacy user received valid personal org and active_org_id
    const userRes = await db.execute({ sql: `SELECT active_org_id FROM users WHERE id = 'legacy-u1'`, args: [] });
    const orgId = String(userRes.rows[0]?.active_org_id || '');
    assert(orgId.length > 0, 'Expected legacy user to receive active_org_id');

    const memRes = await db.execute({
      sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = 'legacy-u1'`,
      args: [orgId],
    });
    assert.equal(memRes.rows[0]?.role, 'owner');

    // Legacy channel & post preserved with organization_id
    const chRes = await db.execute({ sql: `SELECT organization_id FROM user_channels WHERE id = 'ch-1'`, args: [] });
    assert.equal(String(chRes.rows[0]?.organization_id), orgId);

    const postRes = await db.execute({ sql: `SELECT organization_id FROM scheduled_posts WHERE id = 'post-legacy-1'`, args: [] });
    assert.equal(String(postRes.rows[0]?.organization_id), orgId);

    // Primary keys now include organization_id
    const chInfo = await db.execute(`PRAGMA table_info(user_channels)`);
    assert(chInfo.rows.some((r) => String(r.name) === 'organization_id' && Number(r.pk) > 0), 'user_channels PK should include organization_id');
    const postInfo = await db.execute(`PRAGMA table_info(scheduled_posts)`);
    assert(postInfo.rows.some((r) => String(r.name) === 'organization_id' && Number(r.pk) > 0), 'scheduled_posts PK should include organization_id');

    // Same channel_id can coexist in two different orgs without collision
    await db.execute({
      sql: `INSERT INTO user_channels (id, user_id, organization_id, data_json, updated_at) VALUES ('ch-1', 'legacy-u1', 'org-dup', '{}', ?)`,
      args: [now],
    });
    const bothCh = await db.execute({ sql: `SELECT COUNT(*) AS c FROM user_channels WHERE id = 'ch-1'`, args: [] });
    assert.equal(Number(bothCh.rows[0].c), 2);

    // Duplicate invitation accepts were deduplicated and unique index enforced
    const dupCount = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM organization_invitation_accepts WHERE invitation_id = 'inv-dup' AND accepted_by_user_id = 'legacy-u1'`,
      args: [],
    });
    assert.equal(Number(dupCount.rows[0].c), 1);

    await assert.rejects(
      () =>
        db.execute({
          sql: `INSERT INTO organization_invitation_accepts (id, invitation_id, organization_id, accepted_by_user_id, accepted_at)
                VALUES ('acc-3', 'inv-dup', 'org-dup', 'legacy-u1', ?)`,
          args: [now + 200],
        }),
      'Expected UNIQUE index to reject duplicate invitation accept row'
    );

    console.log('PASS: testLegacyMigrationAndIdempotency');
  } finally {
    resetDbClientForTests();
    resetOrganizationInitForTests();
    cleanupTempDir(temp.dir);
  }
}

async function testDataSharingRbacAndLifecycle() {
  const temp = makeTempDbPath('rbac');
  process.env.DATABASE_URL = temp.url;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  resetDbClientForTests();
  resetOrganizationInitForTests();

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.startsWith('https://api.buffer.com')) {
      return new Response(
        JSON.stringify({
          data: {
            account: {
              organizations: [
                {
                  id: 'buf-org-2',
                  name: 'Org Two Buffer',
                  channels: [],
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(input, init);
  }) as typeof fetch;

  const srv = await createTestServer();
  try {
    await initDatabase();
    await initOrganizationSchema();

    const ownerA = await registerUser(srv.baseUrl, 'owner-a@example.com', 'Owner A', 'Org One');
    const org1 = ownerA.activeOrgId;

    // Owner A creates Org 2 (requires verified Buffer token, auto-switches active_org_id to Org 2)
    const createOrg2 = await api(srv.baseUrl, 'POST', '/api/organizations', {
      cookie: ownerA.cookie,
      body: { name: 'Org Two', bufferToken: 'test-org2-buffer-token' },
    });
    assert.equal(createOrg2.status, 201);
    const org2 = createOrg2.body.organization.id as string;
    assert.notEqual(org1, org2);

    // Save same channel ID into Org 2
    const saveOrg2Ch = await api(srv.baseUrl, 'PUT', '/api/account/channels', {
      cookie: ownerA.cookie,
      body: { channels: [{ id: 'ch-same', name: 'Org Two Channel', service: 'youtube' }] },
    });
    assert.equal(saveOrg2Ch.status, 200);

    // Switch Owner A back to Org 1 and save same channel ID with different data
    const sw1 = await api(srv.baseUrl, 'POST', `/api/organizations/${org1}/switch`, { cookie: ownerA.cookie });
    assert.equal(sw1.status, 200);

    const saveOrg1Ch = await api(srv.baseUrl, 'PUT', '/api/account/channels', {
      cookie: ownerA.cookie,
      body: { channels: [{ id: 'ch-same', name: 'Org One Channel', service: 'instagram' }] },
    });
    assert.equal(saveOrg1Ch.status, 200);

    // Owner A creates a post in Org 1
    const postRes = await api(srv.baseUrl, 'POST', '/api/posts', {
      cookie: ownerA.cookie,
      body: {
        id: 'post-shared-1',
        channelId: 'ch-same',
        channelName: 'Org One Channel',
        service: 'instagram',
        time: '10:00 AM',
        title: 'Original Owner Post',
        dateKey: '2026-12-21',
        status: 'scheduled',
        bufferPostIds: { 'ch-same': 'buf-123' },
      },
    });
    assert.equal(postRes.status, 201);
    assert.equal(postRes.body.post.organizationId, org1);
    assert.equal(postRes.body.post.createdByUserId, ownerA.userId);

    // Verify findPostOrgsByBufferPostId resolves Org 1
    const orgMatches = await findPostOrgsByBufferPostId('buf-123');
    assert.deepEqual(orgMatches, [org1]);

    // Switching to Org 2 swaps visible channels & posts cleanly
    await api(srv.baseUrl, 'POST', `/api/organizations/${org2}/switch`, { cookie: ownerA.cookie });
    const org2Ch = await api(srv.baseUrl, 'GET', '/api/account/channels', { cookie: ownerA.cookie });
    assert.equal(org2Ch.status, 200);
    assert.equal(org2Ch.body.channels.length, 1);
    assert.equal(org2Ch.body.channels[0].name, 'Org Two Channel');
    const org2Posts = await api(srv.baseUrl, 'GET', '/api/posts', { cookie: ownerA.cookie });
    assert.equal(org2Posts.body.posts.length, 0);

    // Switch back to Org 1
    await api(srv.baseUrl, 'POST', `/api/organizations/${org1}/switch`, { cookie: ownerA.cookie });

    // Create invite links for admin, editor, viewer
    const mkInvite = async (role: string) => {
      const r = await api(srv.baseUrl, 'POST', `/api/organizations/${org1}/invitations`, {
        cookie: ownerA.cookie,
        body: { role, maxUses: 2, expiresDays: 7 },
      });
      assert.equal(r.status, 201);
      return r.body.invitation as { id: string; code: string };
    };
    const invAdmin1 = await mkInvite('admin');
    const invAdmin2 = await mkInvite('admin');
    const invEditor = await mkInvite('editor');
    const invViewer = await mkInvite('viewer');

    const outsider = await registerUser(srv.baseUrl, 'outsider@example.com', 'Outsider B', 'Org Three');
    const admin1 = await registerUser(srv.baseUrl, 'admin1@example.com', 'Admin One');
    const admin2 = await registerUser(srv.baseUrl, 'admin2@example.com', 'Admin Two');
    const editor = await registerUser(srv.baseUrl, 'editor@example.com', 'Editor C');
    const viewer = await registerUser(srv.baseUrl, 'viewer@example.com', 'Viewer D');

    for (const [u, inv] of [
      [admin1, invAdmin1],
      [admin2, invAdmin2],
      [editor, invEditor],
      [viewer, invViewer],
    ] as const) {
      const acc = await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
        cookie: u.cookie,
        body: { code: inv.code, organizationId: org1 },
      });
      assert.equal(acc.status, 200);
      assert.equal(acc.body.organizationId, org1);
    }

    // Shared access check: editor and viewer see Org 1 channel and post via /api/auth/me, /api/account/channels, /api/posts
    for (const member of [editor, viewer, admin1]) {
      const me = await api(srv.baseUrl, 'GET', '/api/auth/me', { cookie: member.cookie });
      assert.equal(me.status, 200);
      assert.equal(me.body.activeOrgId, org1);
      assert.equal(me.body.channels[0]?.name, 'Org One Channel');
      assert.equal(me.body.scheduledPosts.length, 1);
      assert.equal(me.body.scheduledPosts[0]?.id, 'post-shared-1');
    }

    // Cross-org isolation: outsider cannot read, spoof, edit, or delete Org 1 resources
    assert.equal((await api(srv.baseUrl, 'GET', `/api/account/channels?organizationId=${org1}`, { cookie: outsider.cookie })).status, 403);
    assert.equal((await api(srv.baseUrl, 'GET', `/api/posts?organizationId=${org1}`, { cookie: outsider.cookie })).status, 403);
    assert.equal(
      (
        await api(srv.baseUrl, 'POST', '/api/posts', {
          cookie: outsider.cookie,
          body: { id: 'spoof', title: 'Spoof', dateKey: '2026-12-22', organizationId: org1 },
        })
      ).status,
      403
    );
    assert.equal(
      (await api(srv.baseUrl, 'PATCH', '/api/posts/post-shared-1', { cookie: outsider.cookie, body: { title: 'Hacked' } })).status,
      404
    );
    assert.equal((await api(srv.baseUrl, 'DELETE', '/api/posts/post-shared-1', { cookie: outsider.cookie })).status, 404);
    assert.equal((await api(srv.baseUrl, 'DELETE', '/api/account/channels/ch-same', { cookie: outsider.cookie })).status, 404);
    assert.equal((await api(srv.baseUrl, 'DELETE', `/api/account/channels/ch-same?organizationId=${org1}`, { cookie: outsider.cookie })).status, 403);

    // VIEWER permissions
    assert.equal((await api(srv.baseUrl, 'GET', '/api/posts', { cookie: viewer.cookie })).status, 200);
    assert.equal((await api(srv.baseUrl, 'GET', '/api/account/channels', { cookie: viewer.cookie })).status, 200);
    assert.equal(
      (
        await api(srv.baseUrl, 'POST', '/api/posts', {
          cookie: viewer.cookie,
          body: { id: 'v-post', channelId: 'ch-same', channelName: 'Org One Channel', service: 'instagram', time: '9:00 AM', title: 'No', dateKey: '2026-12-22' },
        })
      ).status,
      403
    );
    assert.equal((await api(srv.baseUrl, 'PATCH', '/api/posts/post-shared-1', { cookie: viewer.cookie, body: { title: 'No' } })).status, 403);
    assert.equal((await api(srv.baseUrl, 'DELETE', '/api/posts/post-shared-1', { cookie: viewer.cookie })).status, 403);
    assert.equal((await api(srv.baseUrl, 'PUT', '/api/account/channels', { cookie: viewer.cookie, body: { channels: [] } })).status, 403);
    assert.equal((await api(srv.baseUrl, 'GET', `/api/organizations/${org1}/invitations`, { cookie: viewer.cookie })).status, 403);

    // EDITOR permissions: can edit/create/delete posts (preserving original createdByUserId!), cannot manage channels/org/invites
    const editRes = await api(srv.baseUrl, 'PATCH', '/api/posts/post-shared-1', {
      cookie: editor.cookie,
      body: { title: 'Updated by Editor', organizationId: org1, createdByUserId: editor.userId },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.post.title, 'Updated by Editor');
    assert.equal(editRes.body.post.createdByUserId, ownerA.userId, 'createdByUserId must stay original author');
    assert.equal(editRes.body.post.organizationId, org1);

    assert.equal((await api(srv.baseUrl, 'PUT', '/api/account/channels', { cookie: editor.cookie, body: { channels: [] } })).status, 403);
    assert.equal((await api(srv.baseUrl, 'PATCH', `/api/organizations/${org1}`, { cookie: editor.cookie, body: { name: 'Nope' } })).status, 403);
    assert.equal((await api(srv.baseUrl, 'POST', `/api/organizations/${org1}/invitations`, { cookie: editor.cookie, body: { role: 'viewer' } })).status, 403);

    // ADMIN permissions: can manage channels/org/invites, cannot touch owner or another admin or delete org
    assert.equal((await api(srv.baseUrl, 'PATCH', `/api/organizations/${org1}`, { cookie: admin1.cookie, body: { name: 'Org One Renamed' } })).status, 200);
    assert.equal((await api(srv.baseUrl, 'PATCH', `/api/organizations/${org1}/members/${ownerA.userId}`, { cookie: admin1.cookie, body: { role: 'viewer' } })).status, 403);
    assert.equal((await api(srv.baseUrl, 'PATCH', `/api/organizations/${org1}/members/${admin2.userId}`, { cookie: admin1.cookie, body: { role: 'viewer' } })).status, 403);
    assert.equal((await api(srv.baseUrl, 'DELETE', `/api/organizations/${org1}/members/${admin2.userId}`, { cookie: admin1.cookie })).status, 403);
    assert.equal((await api(srv.baseUrl, 'DELETE', `/api/organizations/${org1}`, { cookie: admin1.cookie })).status, 403);

    // Revoking unknown invite returns 404
    assert.equal((await api(srv.baseUrl, 'POST', `/api/organizations/${org1}/invitations/nonexistent/revoke`, { cookie: admin1.cookie })).status, 404);

    // Member removal clears stale active_org_id and blocks Org 1 access immediately
    const remViewer = await api(srv.baseUrl, 'DELETE', `/api/organizations/${org1}/members/${viewer.userId}`, { cookie: admin1.cookie });
    assert.equal(remViewer.status, 200);
    assert.equal((await api(srv.baseUrl, 'GET', `/api/posts?organizationId=${org1}`, { cookie: viewer.cookie })).status, 403);
    const viewerMe = await api(srv.baseUrl, 'GET', '/api/auth/me', { cookie: viewer.cookie });
    assert.equal(viewerMe.status, 200);
    assert.notEqual(viewerMe.body.activeOrgId, org1, 'Removed member active_org_id must not remain on Org 1');

    // OWNER cannot leave while owner
    assert.equal((await api(srv.baseUrl, 'DELETE', `/api/organizations/${org1}/members/${ownerA.userId}`, { cookie: ownerA.cookie })).status, 400);

    // OWNER atomic ownership transfer to admin1
    const transfer = await api(srv.baseUrl, 'PATCH', `/api/organizations/${org1}/members/${admin1.userId}`, {
      cookie: ownerA.cookie,
      body: { role: 'owner' },
    });
    assert.equal(transfer.status, 200);
    assert.equal(transfer.body.transferredOwnership, true);

    const db = getDb();
    const orgRow = await db.execute({ sql: `SELECT owner_user_id FROM organizations WHERE id = ?`, args: [org1] });
    assert.equal(String(orgRow.rows[0].owner_user_id), admin1.userId);
    const oldOwnerMem = await db.execute({
      sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ?`,
      args: [org1, ownerA.userId],
    });
    assert.equal(String(oldOwnerMem.rows[0].role), 'admin');

    // Deleting Org 2 cleans up records & switches affected users' active_org_id cleanly
    await api(srv.baseUrl, 'POST', `/api/organizations/${org2}/switch`, { cookie: ownerA.cookie });
    const delOrg2 = await api(srv.baseUrl, 'DELETE', `/api/organizations/${org2}`, { cookie: ownerA.cookie });
    assert.equal(delOrg2.status, 200);

    const ownerAMe = await api(srv.baseUrl, 'GET', '/api/auth/me', { cookie: ownerA.cookie });
    assert.equal(ownerAMe.body.activeOrgId, org1, 'Deleting active Org 2 should fall back to Org 1');

    const chOrg2Left = await db.execute({ sql: `SELECT COUNT(*) AS c FROM user_channels WHERE organization_id = ?`, args: [org2] });
    assert.equal(Number(chOrg2Left.rows[0].c), 0);

    console.log('PASS: testDataSharingRbacAndLifecycle');
  } finally {
    globalThis.fetch = origFetch;
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    cleanupTempDir(temp.dir);
  }
}

async function testInvitationReliabilityConcurrencyAndRollback() {
  const temp = makeTempDbPath('invites');
  process.env.DATABASE_URL = temp.url;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  resetDbClientForTests();
  resetOrganizationInitForTests();

  const srv = await createTestServer();
  try {
    await initDatabase();
    await initOrganizationSchema();
    const db = getDb();

    const owner = await registerUser(srv.baseUrl, 'inv-owner@example.com', 'Inv Owner', 'Invite Org');
    const orgId = owner.activeOrgId;

    // 1) Invalid, wrong-org, expired, and revoked invitations
    assert.equal((await api(srv.baseUrl, 'POST', '/api/invitations/accept', { cookie: owner.cookie, body: { code: 'nonexistentcode123' } })).status, 404);

    const goodInvRes = await api(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations`, {
      cookie: owner.cookie,
      body: { role: 'editor', maxUses: 2, expiresDays: 7 },
    });
    assert.equal(goodInvRes.status, 201);
    const goodInv = goodInvRes.body.invitation as { id: string; code: string };

    assert.equal(
      (
        await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
          cookie: owner.cookie,
          body: { code: goodInv.code, organizationId: 'wrong-org-id' },
        })
      ).status,
      400
    );

    // Expired invite
    const expInvRes = await api(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations`, {
      cookie: owner.cookie,
      body: { role: 'viewer', maxUses: 5, expiresDays: 1 },
    });
    await db.execute({
      sql: `UPDATE organization_invitations SET expires_at = ? WHERE id = ?`,
      args: [Date.now() - 10_000, expInvRes.body.invitation.id],
    });
    assert.equal(
      (await api(srv.baseUrl, 'POST', '/api/invitations/accept', { cookie: owner.cookie, body: { code: expInvRes.body.invitation.code } })).status,
      410
    );

    // Revoked invite
    const revInvRes = await api(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations`, {
      cookie: owner.cookie,
      body: { role: 'viewer', maxUses: 5, expiresDays: 7 },
    });
    assert.equal(
      (await api(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations/${revInvRes.body.invitation.id}/revoke`, { cookie: owner.cookie })).status,
      200
    );
    assert.equal(
      (await api(srv.baseUrl, 'POST', '/api/invitations/accept', { cookie: owner.cookie, body: { code: revInvRes.body.invitation.code } })).status,
      410
    );

    // Already-member re-accept does not consume a use or insert accept row
    const reAccept = await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
      cookie: owner.cookie,
      body: { code: goodInv.code },
    });
    assert.equal(reAccept.status, 200);
    assert.equal(reAccept.body.alreadyMember, true);
    const invAfterOwner = await db.execute({ sql: `SELECT uses_count FROM organization_invitations WHERE id = ?`, args: [goodInv.id] });
    assert.equal(Number(invAfterOwner.rows[0].uses_count), 0);

    // 2) Concurrent distinct users racing for maxUses = 2 (5 simultaneous requests)
    const racers = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => registerUser(srv.baseUrl, `racer${i}@example.com`, `Racer ${i}`))
    );
    const raceResults = await Promise.all(
      racers.map((u) =>
        api(srv.baseUrl, 'POST', '/api/invitations/accept', {
          cookie: u.cookie,
          body: { code: goodInv.code, organizationId: orgId },
        })
      )
    );
    const okCount = raceResults.filter((r) => r.status === 200).length;
    const exhaustedCount = raceResults.filter((r) => r.status === 410).length;
    assert.equal(okCount, 2, `Expected exactly 2 winners, got ${okCount} (statuses: ${raceResults.map((r) => r.status).join(',')})`);
    assert.equal(exhaustedCount, 3, `Expected exactly 3 exhausted, got ${exhaustedCount}`);

    const invAfterRace = await db.execute({ sql: `SELECT uses_count FROM organization_invitations WHERE id = ?`, args: [goodInv.id] });
    assert.equal(Number(invAfterRace.rows[0].uses_count), 2);
    const memAfterRace = await db.execute({ sql: `SELECT COUNT(*) AS c FROM organization_members WHERE organization_id = ?`, args: [orgId] });
    assert.equal(Number(memAfterRace.rows[0].c), 3); // owner + 2 winners
    const accAfterRace = await db.execute({ sql: `SELECT COUNT(*) AS c FROM organization_invitation_accepts WHERE invitation_id = ?`, args: [goodInv.id] });
    assert.equal(Number(accAfterRace.rows[0].c), 2);

    // 3) Concurrent same-user requests racing against maxUses = 5
    const sameInvRes = await api(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations`, {
      cookie: owner.cookie,
      body: { role: 'viewer', maxUses: 5, expiresDays: 7 },
    });
    const sameInv = sameInvRes.body.invitation as { id: string; code: string };
    const dupeUser = await registerUser(srv.baseUrl, 'dupeuser@example.com', 'Dupe User');

    const sameUserResults = await Promise.all(
      [1, 2, 3, 4, 5].map(() =>
        api(srv.baseUrl, 'POST', '/api/invitations/accept', {
          cookie: dupeUser.cookie,
          body: { code: sameInv.code },
        })
      )
    );
    assert(sameUserResults.every((r) => r.status === 200), `Expected all same-user requests to resolve 200 (1 join + 4 alreadyMember), got ${sameUserResults.map((r) => r.status).join(',')}`);
    const sameInvAfter = await db.execute({ sql: `SELECT uses_count FROM organization_invitations WHERE id = ?`, args: [sameInv.id] });
    assert.equal(Number(sameInvAfter.rows[0].uses_count), 1);
    const sameMemAfter = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM organization_members WHERE organization_id = ? AND user_id = ?`,
      args: [orgId, dupeUser.userId],
    });
    assert.equal(Number(sameMemAfter.rows[0].c), 1);
    const sameAccAfter = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM organization_invitation_accepts WHERE invitation_id = ? AND accepted_by_user_id = ?`,
      args: [sameInv.id, dupeUser.userId],
    });
    assert.equal(Number(sameAccAfter.rows[0].c), 1);

    // 4) Transaction rollback when insert into organization_invitation_accepts fails
    const rbInvRes = await api(srv.baseUrl, 'POST', `/api/organizations/${orgId}/invitations`, {
      cookie: owner.cookie,
      body: { role: 'editor', maxUses: 2, expiresDays: 7 },
    });
    const rbInv = rbInvRes.body.invitation as { id: string; code: string };
    const rbUser = await registerUser(srv.baseUrl, 'rollback@example.com', 'Rollback User', 'Original Workspace');
    const rbOriginalOrg = rbUser.activeOrgId;

    await db.execute(`
      CREATE TRIGGER fail_accept_insert
      BEFORE INSERT ON organization_invitation_accepts
      BEGIN
        SELECT RAISE(ABORT, 'simulated accept failure');
      END;
    `);

    const rbFail = await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
      cookie: rbUser.cookie,
      body: { code: rbInv.code },
    });
    assert.equal(rbFail.status, 500, 'Expected 500 when trigger aborts transaction');

    // Assert full rollback: uses_count unchanged, no membership, no accept record, active_org_id unchanged
    const rbInvRow = await db.execute({ sql: `SELECT uses_count FROM organization_invitations WHERE id = ?`, args: [rbInv.id] });
    assert.equal(Number(rbInvRow.rows[0].uses_count), 0, 'uses_count must roll back');
    const rbMemRow = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM organization_members WHERE organization_id = ? AND user_id = ?`,
      args: [orgId, rbUser.userId],
    });
    assert.equal(Number(rbMemRow.rows[0].c), 0, 'membership insert must roll back');
    const rbAccRow = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM organization_invitation_accepts WHERE invitation_id = ?`,
      args: [rbInv.id],
    });
    assert.equal(Number(rbAccRow.rows[0].c), 0, 'accept row must not exist');
    const rbUserRow = await db.execute({ sql: `SELECT active_org_id FROM users WHERE id = ?`, args: [rbUser.userId] });
    assert.equal(String(rbUserRow.rows[0].active_org_id), rbOriginalOrg, 'active_org_id must remain unchanged');

    // Drop trigger and confirm accept now succeeds cleanly
    await db.execute(`DROP TRIGGER fail_accept_insert`);
    const rbRetry = await api(srv.baseUrl, 'POST', '/api/invitations/accept', {
      cookie: rbUser.cookie,
      body: { code: rbInv.code },
    });
    assert.equal(rbRetry.status, 200);
    const rbInvAfterRetry = await db.execute({ sql: `SELECT uses_count FROM organization_invitations WHERE id = ?`, args: [rbInv.id] });
    assert.equal(Number(rbInvAfterRetry.rows[0].uses_count), 1);

    console.log('PASS: testInvitationReliabilityConcurrencyAndRollback');
  } finally {
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    cleanupTempDir(temp.dir);
  }
}

async function main() {
  // Set deterministic test encryption key so tests never depend on external env
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  await testLegacyMigrationAndIdempotency();
  await testDataSharingRbacAndLifecycle();
  await testInvitationReliabilityConcurrencyAndRollback();
  console.log('ALL ORGANIZATION BACKEND TESTS PASSED');
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
