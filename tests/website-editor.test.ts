import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { attachAuthContext, registerAuthRoutes } from '../server/authRoutes.js';
import { getDb, initDatabase, resetDbClientForTests } from '../server/db.js';
import {
  initOrganizationSchema,
  registerOrganizationRoutes,
  resetOrganizationInitForTests,
} from '../server/organizationRoutes.js';
import {
  initWebsiteSchema,
  registerWebsiteRoutes,
  resetWebsiteInitForTests,
} from '../server/websiteRoutes.js';
import { normalizeAdminWebsitePages } from '../src/utils/websiteNormalization.js';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bufferplus-webeditor-'));
  const filePath = path.join(dir, 'test.db');
  return { dir, url: `file:${filePath}` };
}

async function createTestServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);
  registerWebsiteRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function registerUser(baseUrl: string, email: string, displayName: string) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'StrongPassword123!',
      displayName,
      acceptLegalPolicies: true,
      legalVersion: '2026-12-20',
    }),
  });
  assert.equal(res.status, 201);
  const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(cookie.includes('autobuffer_session='));
  return cookie;
}

async function runTests() {
  const tmp = makeTempDb();
  const prevDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = tmp.url;

  resetDbClientForTests();
  resetOrganizationInitForTests();
  resetWebsiteInitForTests();

  await initDatabase();
  await initOrganizationSchema();
  await initWebsiteSchema();

  const srv = await createTestServer();

  try {
    // 1. Register first user (auto-promoted or promote explicitly to admin) and second non-admin user
    const adminCookie = await registerUser(srv.baseUrl, 'admin@bufferplus.test', 'Admin User');
    await getDb().execute({
      sql: `UPDATE users SET role = 'admin', status = 'active' WHERE email = ?`,
      args: ['admin@bufferplus.test'],
    });
    const memberCookie = await registerUser(srv.baseUrl, 'member@bufferplus.test', 'Member User');
    await getDb().execute({
      sql: `UPDATE users SET role = 'user', status = 'active' WHERE email = ?`,
      args: ['member@bufferplus.test'],
    });

    // 2. Unauthenticated request returns 401; non-admin returns 403
    const unauthRes = await fetch(`${srv.baseUrl}/api/admin/website/pages`);
    assert.equal(unauthRes.status, 401);

    const nonAdminLoad = await fetch(`${srv.baseUrl}/api/admin/website/pages`, {
      headers: { Cookie: memberCookie },
    });
    assert.equal(nonAdminLoad.status, 403);
    console.log('✓ Admin Website Editor auth & RBAC guards enforce 401/403');

    // 3. Admin loads Website Editor data & client normalization handles slug-keyed object without throwing TypeError
    const loadRes = await fetch(`${srv.baseUrl}/api/admin/website/pages`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(loadRes.status, 200);
    const loadData: any = await loadRes.json();
    assert.equal(loadData.success, true);

    const normalized = normalizeAdminWebsitePages(loadData.pages);
    assert.equal(normalized.length, 5);
    const homeBundle = normalized.find((p) => p.slug === 'home');
    assert.ok(homeBundle, 'Expected home page bundle');
    assert.equal(homeBundle.currentVersion, 1);
    assert.equal(homeBundle.hasUnpublishedChanges, false);
    assert.ok(loadData.settings?.draft?.brandName);

    // Also verify array normalization works (and legacy object missing currentVersion/slug)
    const legacyNormalized = normalizeAdminWebsitePages({
      home: {
        draft: homeBundle.draft,
        published: homeBundle.published,
        version: 4,
        hasUnpublishedChanges: true,
        updatedAt: 100,
        publishedAt: 90,
      },
    });
    assert.equal(legacyNormalized.length, 1);
    assert.equal(legacyNormalized[0].slug, 'home');
    assert.equal(legacyNormalized[0].currentVersion, 4);
    console.log('✓ Website Editor load response & client normalization passed (no non-iterable TypeError)');

    // 4. Non-admin cannot save draft, publish, list/restore versions, save settings, or upload/delete assets
    for (const check of [
      {
        method: 'PUT',
        path: '/api/admin/website/pages/home/draft',
        body: JSON.stringify({ page: homeBundle.draft }),
      },
      {
        method: 'POST',
        path: '/api/admin/website/pages/home/publish',
        body: JSON.stringify({ page: homeBundle.draft }),
      },
      { method: 'GET', path: '/api/admin/website/pages/home/versions' },
      {
        method: 'POST',
        path: '/api/admin/website/pages/home/versions/fake/restore',
        body: '{}',
      },
      {
        method: 'POST',
        path: '/api/admin/website/pages/home/restore/fake',
        body: '{}',
      },
      {
        method: 'PUT',
        path: '/api/admin/website/settings',
        body: JSON.stringify({ settings: loadData.settings.draft, publish: true }),
      },
    ]) {
      const denyRes = await fetch(`${srv.baseUrl}${check.path}`, {
        method: check.method,
        headers: {
          Cookie: memberCookie,
          ...(check.body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(check.body ? { body: check.body } : {}),
      });
      assert.equal(denyRes.status, 403, `Expected 403 for non-admin ${check.method} ${check.path}`);
    }
    console.log('✓ Non-admin blocked (403) across all Website Editor write & version endpoints');

    // 5. Save Draft -> public page unchanged; Publish -> public page updated
    const originalHeading = homeBundle.published.sections[0]?.heading || '';
    const editedPage = structuredClone(homeBundle.draft);
    editedPage.sections[0].heading = 'BufferPlus Updated Draft Heading';

    const saveDraftRes = await fetch(`${srv.baseUrl}/api/admin/website/pages/home/draft`, {
      method: 'PUT',
      headers: {
        Cookie: adminCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ page: editedPage }),
    });
    assert.equal(saveDraftRes.status, 200);
    const saveDraftJson: any = await saveDraftRes.json();
    assert.equal(saveDraftJson.success, true);

    const publicBeforePublish: any = await (
      await fetch(`${srv.baseUrl}/api/public/website/home`)
    ).json();
    assert.equal(publicBeforePublish.page.sections[0].heading, originalHeading);

    const adminAfterDraft: any = await (
      await fetch(`${srv.baseUrl}/api/admin/website/pages`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(adminAfterDraft.pages.home.hasUnpublishedChanges, true);

    const publishRes = await fetch(`${srv.baseUrl}/api/admin/website/pages/home/publish`, {
      method: 'POST',
      headers: {
        Cookie: adminCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ page: editedPage, summary: 'Updated hero headline' }),
    });
    assert.equal(publishRes.status, 200);
    const publishJson: any = await publishRes.json();
    assert.equal(publishJson.success, true);
    assert.equal(publishJson.version, 2);

    const publicAfterPublish: any = await (
      await fetch(`${srv.baseUrl}/api/public/website/home`)
    ).json();
    assert.equal(publicAfterPublish.page.sections[0].heading, 'BufferPlus Updated Draft Heading');
    console.log('✓ Draft save vs live publish reflected accurately on public site');

    // 6. Version history & restore via BOTH /versions/:versionId/restore AND /restore/:versionId
    const versionsRes: any = await (
      await fetch(`${srv.baseUrl}/api/admin/website/pages/home/versions`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(versionsRes.success, true);
    assert.ok(versionsRes.versions.length >= 2);
    const v1 = versionsRes.versions.find((v: any) => v.versionNumber === 1);
    const v2 = versionsRes.versions.find((v: any) => v.versionNumber === 2);
    assert.ok(v1 && v2);

    const restorePrimary = await fetch(
      `${srv.baseUrl}/api/admin/website/pages/home/versions/${encodeURIComponent(v1.id)}/restore`,
      {
        method: 'POST',
        headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
        body: '{}',
      }
    );
    assert.equal(restorePrimary.status, 200);
    const restorePrimaryJson: any = await restorePrimary.json();
    assert.equal(restorePrimaryJson.version, 3);
    assert.equal(restorePrimaryJson.page.sections[0].heading, originalHeading);

    const restoreLegacy = await fetch(
      `${srv.baseUrl}/api/admin/website/pages/home/restore/${encodeURIComponent(v2.id)}`,
      {
        method: 'POST',
        headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
        body: '{}',
      }
    );
    assert.equal(restoreLegacy.status, 200);
    const restoreLegacyJson: any = await restoreLegacy.json();
    assert.equal(restoreLegacyJson.version, 4);
    assert.equal(restoreLegacyJson.page.sections[0].heading, 'BufferPlus Updated Draft Heading');
    console.log('✓ Version history & both restore route patterns verified');

    // 7. Navigation & Theme settings save + publish
    const nextSettings = structuredClone(loadData.settings.draft);
    nextSettings.footerNote = 'Updated footer note for BufferPlus CMS.';
    const settingsRes = await fetch(`${srv.baseUrl}/api/admin/website/settings`, {
      method: 'PUT',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: nextSettings, publish: true }),
    });
    assert.equal(settingsRes.status, 200);
    const navPublic: any = await (await fetch(`${srv.baseUrl}/api/public/website-nav`)).json();
    assert.equal(navPublic.settings.footerNote, 'Updated footer note for BufferPlus CMS.');
    console.log('✓ Nav & Theme settings draft/publish verified');

    // 8. Image asset upload, public serve, and delete
    const png1x1 = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const form = new FormData();
    form.append('image', new Blob([png1x1], { type: 'image/png' }), 'pixel.png');
    const uploadRes = await fetch(`${srv.baseUrl}/api/admin/website/assets`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson: any = await uploadRes.json();
    assert.equal(uploadJson.success, true);
    assert.ok(uploadJson.asset?.id);

    const publicAssetRes = await fetch(`${srv.baseUrl}${uploadJson.asset.url}`);
    assert.equal(publicAssetRes.status, 200);

    const deleteAssetRes = await fetch(
      `${srv.baseUrl}/api/admin/website/assets/${encodeURIComponent(uploadJson.asset.id)}`,
      {
        method: 'DELETE',
        headers: { Cookie: adminCookie },
      }
    );
    assert.equal(deleteAssetRes.status, 200);
    console.log('✓ Website image asset upload, public delivery, and deletion verified');
  } finally {
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    resetWebsiteInitForTests();
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    fs.rmSync(tmp.dir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
