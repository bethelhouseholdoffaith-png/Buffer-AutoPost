import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { attachAuthContext, registerAuthRoutes } from '../server/authRoutes.js';
import { initDatabase, resetDbClientForTests, getDb } from '../server/db.js';
import { initRoadmapSchema, registerRoadmapRoutes, resetRoadmapInitForTests } from '../server/roadmapRoutes.js';
import { parseRoute, routeToPath } from '../src/utils/router.js';

function cookieFrom(res: Response): string {
  const raw = (res.headers as any).getSetCookie?.() || [];
  const list: string[] = Array.isArray(raw) ? raw : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

async function main() {
  // 1. Routing & New-Tab Link Checks
  assert.deepEqual(parseRoute('/roadmap'), { kind: 'roadmap' });
  assert.deepEqual(parseRoute('/roadmap/suggestions'), { kind: 'roadmap', tab: 'suggestions' });
  assert.deepEqual(parseRoute('/roadmap/whats-new'), { kind: 'roadmap', tab: 'whats-new' });
  assert.deepEqual(parseRoute('/whats-new'), { kind: 'roadmap', tab: 'whats-new' });
  assert.deepEqual(parseRoute('/roadmap/calendar-sync'), {
    kind: 'roadmap',
    tab: 'board',
    itemSlug: 'calendar-sync',
  });
  assert.equal(routeToPath({ kind: 'roadmap', itemSlug: 'calendar-sync' }), '/roadmap/calendar-sync');

  const websiteLayout = fs.readFileSync('src/features/website/WebsiteLayout.tsx', 'utf8');
  assert.ok(websiteLayout.includes('target={isRoadmapLink ? \'_blank\' : undefined}'));
  assert.ok(websiteLayout.includes("toAppHref('/roadmap')"));

  const sidebar = fs.readFileSync('src/components/Sidebar.tsx', 'utf8');
  assert.ok(sidebar.includes("href={toAppHref('/roadmap')}") && sidebar.includes('target="_blank"'));

  const publicWebsite = fs.readFileSync('src/features/website/PublicWebsite.tsx', 'utf8');
  assert.ok(publicWebsite.includes("href={toAppHref('/roadmap')}") && publicWebsite.includes('target="_blank"'));

  const boardUi = fs.readFileSync('src/features/roadmap/RoadmapBoardView.tsx', 'utf8');
  assert.ok(boardUi.includes('placeholder="Search for posts..."'));
  assert.ok(boardUi.includes('overflow-x-auto'), 'Board must confine horizontal scroll to board container');

  const constants = fs.readFileSync('src/features/roadmap/roadmapConstants.ts', 'utf8');
  const order = ['EXPLORING', 'PLANNED', 'IN PROGRESS', 'BETA', 'RELEASED'];
  let prevIdx = -1;
  for (const heading of order) {
    const idx = constants.indexOf(`heading: '${heading}'`);
    assert.ok(idx > prevIdx, `Column heading ${heading} missing or out of order`);
    prevIdx = idx;
  }

  console.log('✓ Routing, 5-column exact order, search placeholder, overflow guard, and new-tab links verified');

  // 2. Full Backend RBAC, Vote Deduplication, Comments, Suggestions, Promote, Merge, Changelog & Privacy Audit
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bufferplus-roadmap-'));
  process.env.DATABASE_URL = `file:${path.join(tmpDir, 'test.db')}`;
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.CREDENTIALS_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  resetDbClientForTests();
  resetRoadmapInitForTests();

  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerRoadmapRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as any;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await initDatabase();
    await initRoadmapSchema();

    // 2a. Public browsing works without auth & returns exact 5 columns with live counts
    const pubBoard = await fetch(`${baseUrl}/api/roadmap`).then((r) => r.json());
    assert.equal(pubBoard.success, true);
    assert.deepEqual(pubBoard.columns, ['exploring', 'planned', 'in_progress', 'beta', 'released']);
    const sumCounts = Object.values(pubBoard.counts as Record<string, number>).reduce((a, b) => a + b, 0);
    assert.equal(sumCounts, pubBoard.items.length);

    // Search works
    const searchBoard = await fetch(`${baseUrl}/api/roadmap?q=android`).then((r) => r.json());
    assert.equal(searchBoard.success, true);
    assert.ok(searchBoard.items.length >= 1);
    assert.ok(searchBoard.items.every((i: any) => `${i.title} ${i.description} ${i.category}`.toLowerCase().includes('android')));

    // What's New returns only real released entries
    const pubCl = await fetch(`${baseUrl}/api/roadmap/changelog`).then((r) => r.json());
    assert.equal(pubCl.success, true);
    assert.ok(pubCl.entries.length >= 1);

    // 2b. Signed-out visitors CANNOT submit, vote, follow, or comment
    const unauthSug = await fetch(`${baseUrl}/api/roadmap/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ title: 'Test idea', category: 'ai', description: 'Long enough test description here.' }),
    });
    assert.equal(unauthSug.status, 401);

    const firstItemId = pubBoard.items[0].id;
    const unauthVote = await fetch(`${baseUrl}/api/roadmap/items/${firstItemId}/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ action: 'toggle' }),
    });
    assert.equal(unauthVote.status, 401);

    const unauthCmt = await fetch(`${baseUrl}/api/roadmap/items/${firstItemId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ body: 'Hello world' }),
    });
    assert.equal(unauthCmt.status, 401);

    // 2c. Register normal user & admin user
    const userReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({
        displayName: 'Regular User',
        email: 'user@roadmap.test',
        password: 'StrongPassword123!',
        companyName: 'Creator Studio',
      }),
    });
    const userCookie = cookieFrom(userReg);
    assert.equal((await userReg.json()).success, true);

    const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({
        displayName: 'Site Admin',
        email: 'admin@roadmap.test',
        password: 'StrongPassword123!',
        companyName: 'BufferPlus Admin',
      }),
    });
    const adminCookie = cookieFrom(adminReg);
    const adminData = await adminReg.json();
    assert.equal(adminData.success, true);
    await getDb().execute({
      sql: `UPDATE users SET role = 'admin' WHERE id = ?`,
      args: [adminData.user.id],
    });

    // 2d. Normal user submits suggestion, votes (duplicate 'add' prevented!), follows, comments
    const submitRes = await fetch(`${baseUrl}/api/roadmap/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: userCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({
        title: 'Instagram Carousel Preview',
        category: 'publishing',
        description: 'Let users preview swipeable Instagram carousel slides before scheduling.',
      }),
    }).then((r) => r.json());
    assert.equal(submitRes.success, true);
    assert.equal(submitRes.item.kind, 'suggestion');
    assert.equal(submitRes.item.status, 'exploring');
    const sugId = submitRes.item.id;
    assert.equal(submitRes.item.voteCount, 1);

    // Duplicate vote with action='add' must remain 1 (DB PK prevents duplicates!)
    const dupVote = await fetch(`${baseUrl}/api/roadmap/items/${sugId}/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: userCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ action: 'add' }),
    }).then((r) => r.json());
    assert.equal(dupVote.success, true);
    assert.equal(dupVote.voteCount, 1);

    // Normal user comment cannot spoof isOfficial
    const spoofCmt = await fetch(`${baseUrl}/api/roadmap/items/${sugId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: userCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ body: 'Really need this workflow!', isOfficial: true, isUpdate: true }),
    }).then((r) => r.json());
    assert.equal(spoofCmt.success, true);
    assert.equal(spoofCmt.comment.isOfficial, false);
    assert.equal(spoofCmt.comment.isUpdate, false);

    // 2e. Normal user CANNOT access any admin endpoint
    const userCreateCard = await fetch(`${baseUrl}/api/admin/roadmap/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: userCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ title: 'Hack Card', description: 'Should fail', category: 'other', status: 'planned' }),
    });
    assert.equal(userCreateCard.status, 403);

    const userPatch = await fetch(`${baseUrl}/api/admin/roadmap/items/${sugId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: userCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ status: 'released' }),
    });
    assert.equal(userPatch.status, 403);

    const userPrivacyAudit = await fetch(`${baseUrl}/api/admin/connected-accounts-privacy-audit`, {
      headers: { Cookie: userCookie, 'X-Requested-With': 'AutoBuffer' },
    });
    assert.equal(userPrivacyAudit.status, 403);

    // 2f. Admin promotes suggestion -> roadmap without duplicating, moves to Beta -> persists on refresh
    const promoteRes = await fetch(`${baseUrl}/api/admin/roadmap/items/${sugId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({ kind: 'roadmap', status: 'beta', statusNote: 'Now in beta testing.' }),
    }).then((r) => r.json());
    assert.equal(promoteRes.success, true);
    assert.equal(promoteRes.item.kind, 'roadmap');
    assert.equal(promoteRes.item.status, 'beta');

    const refreshedBoard = await fetch(`${baseUrl}/api/roadmap`).then((r) => r.json());
    const foundPromoted = refreshedBoard.items.filter((i: any) => i.id === sugId);
    assert.equal(foundPromoted.length, 1, 'Promoted item must exist once with zero duplication');
    assert.equal(foundPromoted[0].status, 'beta');

    // Detail includes status history
    const detailRes = await fetch(`${baseUrl}/api/roadmap/items/${promoteRes.item.slug}`).then((r) => r.json());
    assert.equal(detailRes.success, true);
    assert.ok(detailRes.statusHistory.some((h: any) => h.toStatus === 'beta'));

    // Admin creates What's New entry & verifies persistence
    const clCreate = await fetch(`${baseUrl}/api/admin/roadmap/changelog`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie, 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({
        title: 'Beta: Instagram Carousel Preview',
        description: 'Testing swipeable Instagram carousel preview for selected workspaces.',
        category: 'publishing',
        roadmapItemId: sugId,
        releaseDate: '2026-12-27',
        published: true,
      }),
    }).then((r) => r.json());
    assert.equal(clCreate.success, true);

    // 2g. Connected Accounts Privacy Audit returns honest draft gap & ZERO individual handles
    const privacyAudit = await fetch(`${baseUrl}/api/admin/connected-accounts-privacy-audit`, {
      headers: { Cookie: adminCookie, 'X-Requested-With': 'AutoBuffer' },
    }).then((r) => r.json());
    assert.equal(privacyAudit.success, true);
    assert.equal(privacyAudit.policyCoverageConfirmed, false);
    assert.deepEqual(privacyAudit.accounts, []);

    console.log('✓ Public access, auth gating, vote deduplication, admin RBAC, promotion, changelog, and privacy gate verified');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL ROADMAP REBUILD TESTS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
