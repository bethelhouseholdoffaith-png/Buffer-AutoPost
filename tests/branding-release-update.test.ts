import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bufferplus-brand-release-'));
process.env.DATABASE_URL = `file:${path.join(tmpDir, 'test.db')}`;
process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.CREDENTIALS_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';

async function readAllSrcFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await readAllSrcFiles(full)));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

async function main() {
  // 1. Static Branding & Locked Controls Checks
  const srcFiles = await readAllSrcFiles(path.resolve('src'));
  for (const file of srcFiles) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(
      !text.includes('AutoBuffer Studio'),
      `Found leftover "AutoBuffer Studio" in ${path.relative(process.cwd(), file)}`
    );
    assert.ok(
      !text.includes('Install AutoBuffer'),
      `Found leftover "Install AutoBuffer" in ${path.relative(process.cwd(), file)}`
    );
  }

  const settingsModal = fs.readFileSync('src/components/SettingsModal.tsx', 'utf8');
  assert.ok(!settingsModal.includes('Upload Avatar'), 'Platform branding avatar upload must be removed');
  assert.ok(!settingsModal.includes('Studio Name'), 'Platform Studio Name edit input must be removed');
  assert.ok(settingsModal.includes('Platform Identity'), 'Settings must show locked Platform Identity card');

  const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'));
  assert.equal(manifest.name, 'BufferPlus');
  assert.equal(manifest.short_name, 'BufferPlus');

  const capacitor = JSON.parse(fs.readFileSync('capacitor.config.json', 'utf8'));
  assert.equal(capacitor.appName, 'BufferPlus');
  assert.equal(capacitor.appId, 'com.autobuffer.studio', 'Preserve applicationId for update compatibility');

  const stringsXml = fs.readFileSync('android/app/src/main/res/values/strings.xml', 'utf8');
  assert.ok(stringsXml.includes('<string name="app_name">BufferPlus</string>'));
  assert.ok(stringsXml.includes('<string name="title_activity_main">BufferPlus</string>'));

  const releaseWorkflow = fs.readFileSync('.github/workflows/android-release.yml', 'utf8');
  assert.ok(releaseWorkflow.includes("tags:\n      - 'v*.*.*'"));
  assert.ok(releaseWorkflow.includes('workflow_dispatch:'));
  assert.ok(releaseWorkflow.includes('prerelease=true'));
  assert.ok(releaseWorkflow.includes('prerelease=false'));
  assert.ok(releaseWorkflow.includes('ANDROID_KEYSTORE_BASE64'));
  assert.ok(releaseWorkflow.includes('rm -f "$RUNNER_TEMP/bufferplus-release.keystore"'));

  const debugWorkflow = fs.readFileSync('.github/workflows/android-apk.yml', 'utf8');
  assert.ok(debugWorkflow.includes('name: bufferplus-android-debug-apk'));

  const buildGradle = fs.readFileSync('android/app/build.gradle', 'utf8');
  assert.ok(buildGradle.includes('RELEASE_VERSION_CODE'));
  assert.ok(buildGradle.includes('RELEASE_VERSION_NAME'));
  assert.ok(buildGradle.includes('signingConfigs'));
  assert.ok(buildGradle.includes('ANDROID_KEYSTORE_PATH'));

  console.log('✓ Locked BufferPlus branding, PWA/Android configs, and release workflows verified');

  // 2. App Entry, Welcome Session Guard & Onboarding Invite Link Checks
  const appTsx = fs.readFileSync('src/App.tsx', 'utf8');
  assert.ok(appTsx.includes("const WELCOME_PLAYED_SESSION_KEY = 'bufferplus_welcome_played_v1';"));
  assert.ok(appTsx.includes("if (route.kind === 'auth' && !initialResetToken)"));
  assert.ok(appTsx.includes("if (route.kind === 'public' && !initialResetToken)"));
  assert.ok(appTsx.includes("sessionStorage.removeItem(WELCOME_PLAYED_SESSION_KEY)"));
  assert.ok(appTsx.includes("onLogoClick={() => navigateToPath('/')}"));

  const wizardTsx = fs.readFileSync('src/features/onboarding/AppleOnboardingWizard.tsx', 'utf8');
  assert.ok(wizardTsx.includes('Do you have a team invitation link?'));
  assert.ok(wizardTsx.includes('Already have an account?'));
  assert.ok(wizardTsx.includes('Click here to log in.'));
  assert.ok(wizardTsx.includes('Use my name &amp; create new workspace'));
  assert.ok(wizardTsx.includes('Team Buffer active for'));
  assert.equal(wizardTsx.includes('connectGeminiKey'), false);

  const bannerTsx = fs.readFileSync('src/components/MobileAppDownloadBanner.tsx', 'utf8');
  assert.ok(bannerTsx.includes('bufferplus_android_banner_dismissed_v1'));
  assert.ok(bannerTsx.includes('Coming soon'));
  assert.ok(bannerTsx.includes('isNativeOrStandaloneApp()'));

  console.log('✓ Entry routing, welcome guard, onboarding invite UI, and mobile download banner verified');

  // 3. Server API Tests: Capabilities (honest release state) + Invite Preview/Accept sharedResources
  const { getDb, initDatabase } = await import('../server/db.ts');
  const { attachAuthContext, registerAuthRoutes } = await import('../server/authRoutes.ts');
  const { initOrganizationSchema, registerOrganizationRoutes } = await import('../server/organizationRoutes.ts');
  const { registerWebsiteRoutes } = await import('../server/websiteRoutes.ts');
  const { initPlatformEnhancementsSchema } = await import('../server/teamEnhancementsRoutes.ts');
  const { encryptSecret } = await import('../server/crypto.ts');

  await initDatabase();
  await initOrganizationSchema();
  await initPlatformEnhancementsSchema();
  const db = getDb();

  const app = express();
  app.use(express.json());
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerWebsiteRoutes(app);
  registerOrganizationRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as any;
  const baseUrl = `http://127.0.0.1:${port}`;

  const cookieFrom = (res: Response): string => {
    const raw = (res.headers as any).getSetCookie?.() || [];
    const list: string[] = Array.isArray(raw) ? raw : [];
    return list.map((c) => c.split(';')[0]).join('; ');
  };

  try {
    // 3a. Capabilities with unset release env vars -> honest coming_soon
    delete process.env.ANDROID_RELEASE_DOWNLOAD_URL;
    delete process.env.ANDROID_RELEASE_VERSION;
    delete process.env.ANDROID_RELEASE_CHANNEL;
    const capRes1 = await fetch(`${baseUrl}/api/public/capabilities`).then((r) => r.json());
    assert.equal(capRes1.success, true);
    assert.equal(capRes1.mobile.androidAppStatus, 'coming_soon');
    assert.equal(capRes1.mobile.androidDownloadUrl, null);

    // 3b. Capabilities with preview release env vars -> honest preview
    process.env.ANDROID_RELEASE_DOWNLOAD_URL = 'https://github.com/example/bufferplus/releases/download/v1.0.0/app-debug.apk';
    process.env.ANDROID_RELEASE_VERSION = 'v1.0.0';
    process.env.ANDROID_RELEASE_CHANNEL = 'preview';
    const capRes2 = await fetch(`${baseUrl}/api/public/capabilities`).then((r) => r.json());
    assert.equal(capRes2.mobile.androidAppStatus, 'preview');
    assert.equal(capRes2.mobile.androidReleaseChannel, 'preview');
    assert.equal(capRes2.mobile.androidReleaseVersion, 'v1.0.0');

    // 3c. Register real owner & member accounts via HttpOnly session cookies
    const ownerReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({
        displayName: 'Team Owner',
        email: 'owner@bufferplus.test',
        password: 'StrongPassword123!',
        companyName: 'Acme Social Team',
      }),
    });
    const ownerCookie = cookieFrom(ownerReg);
    const ownerData = await ownerReg.json();
    assert.equal(ownerData.success, true);
    const ownerId = ownerData.user.id;

    const orgListRes = await fetch(`${baseUrl}/api/organizations`, {
      headers: { Cookie: ownerCookie, 'X-Requested-With': 'AutoBuffer' },
    }).then((r) => r.json());
    assert.equal(orgListRes.success, true);
    const orgId = orgListRes.organizations[0].id;

    const now = Date.now();
    const secretBufferToken = 'buf_SECRET_TOKEN_SHOULD_NEVER_LEAK_12345';
    const secretGeminiKey = 'AIza_SECRET_GEMINI_SHOULD_NEVER_LEAK_67890';
    await db.execute({
      sql: `INSERT INTO organization_buffer_connections (id, organization_id, owner_user_id, label, token_enc, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'connected', ?, ?)`,
      args: ['conn-1', orgId, ownerId, 'Main Buffer', encryptSecret(secretBufferToken), now, now],
    });
    await db.execute({
      sql: `INSERT INTO organization_buffer_channels (organization_id, connection_id, channel_id, owner_user_id, data_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [orgId, 'conn-1', 'ch-yt-1', ownerId, JSON.stringify({ id: 'ch-yt-1', name: 'Main YouTube', service: 'youtube' }), now],
    });
    await db.execute({
      sql: `INSERT INTO organization_ai_settings (organization_id, default_provider, allow_member_use_team_keys, updated_by_user_id, updated_at)
            VALUES (?, 'auto', 1, ?, ?)`,
      args: [orgId, ownerId, now],
    });
    await db.execute({
      sql: `INSERT INTO organization_ai_credentials (organization_id, provider, api_key_enc, configured_by_user_id, updated_at)
            VALUES (?, 'gemini', ?, ?, ?)`,
      args: [orgId, encryptSecret(secretGeminiKey), ownerId, now],
    });

    const inviteCreateRes = await fetch(`${baseUrl}/api/organizations/${orgId}/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
        'X-Requested-With': 'AutoBuffer',
      },
      body: JSON.stringify({ role: 'editor', maxUses: 5, expiresInDays: 7 }),
    }).then((r) => r.json());
    assert.equal(inviteCreateRes.success, true);
    const inviteCode = inviteCreateRes.invitation.code;

    const previewRes = await fetch(`${baseUrl}/api/invitations/preview/${inviteCode}`).then((r) => r.json());
    assert.equal(previewRes.valid, true);
    assert.equal(previewRes.organizationName, 'Acme Social Team');
    assert.equal(previewRes.sharedResources.hasSharedBuffer, true);
    assert.equal(previewRes.sharedResources.sharedChannelCount, 1);
    assert.equal(previewRes.sharedResources.hasSharedGemini, true);
    assert.equal(previewRes.sharedResources.allowMemberUseTeamKeys, true);
    const previewJson = JSON.stringify(previewRes);
    assert.ok(!previewJson.includes(secretBufferToken), 'Buffer secret leaked in preview!');
    assert.ok(!previewJson.includes(secretGeminiKey), 'Gemini secret leaked in preview!');

    // Invalid invite returns honest valid: false
    const invalidRes = await fetch(`${baseUrl}/api/invitations/preview/DOES_NOT_EXIST_999`).then((r) => r.json());
    assert.equal(invalidRes.valid, false);

    // Register member and accept invite
    const memberReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AutoBuffer' },
      body: JSON.stringify({
        displayName: 'Team Member',
        email: 'member@bufferplus.test',
        password: 'StrongPassword123!',
        companyName: 'Member Workspace',
        skipPersonalOrg: true,
      }),
    });
    const memberCookie = cookieFrom(memberReg);
    assert.equal((await memberReg.json()).success, true);

    const acceptRes = await fetch(`${baseUrl}/api/invitations/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: memberCookie,
        'X-Requested-With': 'AutoBuffer',
      },
      body: JSON.stringify({ code: inviteCode }),
    }).then((r) => r.json());
    assert.equal(acceptRes.success, true);
    assert.equal(acceptRes.sharedResources.hasSharedBuffer, true);
    assert.equal(acceptRes.sharedResources.hasSharedGemini, true);
    const acceptJson = JSON.stringify(acceptRes);
    assert.ok(!acceptJson.includes(secretBufferToken), 'Buffer secret leaked in accept!');
    assert.ok(!acceptJson.includes(secretGeminiKey), 'Gemini secret leaked in accept!');

    console.log('✓ Public capabilities release states and invite sharedResources (zero leaks) verified');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL BRANDING & RELEASE UPDATE TESTS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
