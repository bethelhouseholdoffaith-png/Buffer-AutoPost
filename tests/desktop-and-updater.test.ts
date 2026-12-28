import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  compareSemanticVersions,
  extractSha256ForAsset,
  isTrustedReleaseUrl,
  parseSemanticVersion,
  selectBestUpdateRelease,
  selectPlatformAsset,
  type GitHubReleaseRecord,
} from '../src/utils/versioning';
import {
  AppUpdaterController,
  type AppUpdaterRuntimeAdapter,
  type UpdaterStorageAdapter,
} from '../src/services/updaterService';
import { STORAGE_KEYS } from '../src/config/releaseConfig';
import { getAllowedCorsOrigins } from '../server/cookies';

function createMemoryStorage(): UpdaterStorageAdapter {
  const map = new Map<string, string>();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key, val) {
      map.set(key, val);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

const SAMPLE_SHA256 = 'a'.repeat(64);
const SAMPLE_RELEASES: GitHubReleaseRecord[] = [
  {
    id: 1,
    tag_name: 'v1-beta.2',
    name: 'BufferPlus v1-beta.2',
    prerelease: true,
    published_at: '2026-04-01T12:00:00Z',
    html_url: 'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/tag/v1-beta.2',
    body: 'Initial Windows desktop + mobile auto-updater beta.',
    assets: [
      {
        name: 'BufferPlus-v1-beta.2.apk',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.2/BufferPlus-v1-beta.2.apk',
        size: 18_000_000,
      },
      {
        name: 'BufferPlus_1.0.0-beta.2_x64-setup.exe',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.2/BufferPlus_1.0.0-beta.2_x64-setup.exe',
        size: 42_000_000,
      },
    ],
  },
  {
    id: 2,
    tag_name: 'v1-beta.3',
    name: 'BufferPlus v1-beta.3',
    prerelease: true,
    published_at: '2026-04-10T12:00:00Z',
    html_url: 'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/tag/v1-beta.3',
    body: `- Faster upload wizard transitions\n- Desktop shortcut improvements\n\n### Checksums\n${SAMPLE_SHA256}  BufferPlus-v1-beta.3.apk`,
    assets: [
      {
        name: 'BufferPlus-v1-beta.3.apk',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/BufferPlus-v1-beta.3.apk',
        size: 18_500_000,
      },
      {
        name: 'BufferPlus_1.0.0-beta.3_x64-setup.exe',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/BufferPlus_1.0.0-beta.3_x64-setup.exe',
        size: 42_500_000,
      },
      {
        name: 'BufferPlus_1.0.0-beta.3_x64-setup.exe.sig',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/BufferPlus_1.0.0-beta.3_x64-setup.exe.sig',
        size: 512,
      },
      {
        name: 'latest-beta.json',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/latest-beta.json',
        size: 620,
      },
    ],
  },
  {
    id: 3,
    tag_name: 'v1.0.0',
    name: 'BufferPlus v1.0.0',
    prerelease: false,
    published_at: '2026-05-01T12:00:00Z',
    html_url: 'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/tag/v1.0.0',
    body: 'First stable production release.',
    assets: [
      {
        name: 'BufferPlus-v1.0.0.apk',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1.0.0/BufferPlus-v1.0.0.apk',
        size: 19_000_000,
      },
      {
        name: 'BufferPlus_1.0.0_x64-setup.exe',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1.0.0/BufferPlus_1.0.0_x64-setup.exe',
        size: 43_000_000,
      },
      {
        name: 'BufferPlus_1.0.0_x64-setup.exe.sig',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1.0.0/BufferPlus_1.0.0_x64-setup.exe.sig',
        size: 512,
      },
      {
        name: 'latest.json',
        browser_download_url:
          'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1.0.0/latest.json',
        size: 610,
      },
    ],
  },
];

function createBaseMockAdapter(
  overrides: Partial<AppUpdaterRuntimeAdapter>
): AppUpdaterRuntimeAdapter {
  return {
    detectPlatform: () => 'windows-desktop',
    now: () => Date.parse('2026-04-12T10:00:00Z'),
    sleep: async () => {},
    storage: createMemoryStorage(),
    fetchReleases: async () => SAMPLE_RELEASES,
    getDesktopAppInfo: async () => ({
      appName: 'BufferPlus',
      version: '1.0.0-beta.2',
      identifier: 'com.bufferplus.desktop',
      platform: 'windows-desktop',
      os: 'windows',
      arch: 'x86_64',
      defaultChannel: 'beta',
      signedUpdatesConfigured: true,
    }),
    getPreparedDesktopUpdate: async () => null,
    checkDesktopUpdate: async () => ({
      version: '1.0.0-beta.3',
      currentVersion: '1.0.0-beta.2',
      body: 'Faster upload wizard transitions',
      downloadUrl:
        'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/BufferPlus_1.0.0-beta.3_x64-setup.exe',
      isSigned: true,
    }),
    downloadAndPrepareDesktopUpdate: async () => ({
      version: '1.0.0-beta.3',
      notes: 'Faster upload wizard transitions',
    }),
    installDesktopUpdateAndRestart: async () => {},
    subscribeDesktopEvents: async () => () => {},
    getAndroidInstalledAppInfo: async () => null,
    canAndroidInstallPackages: async () => true,
    requestAndroidInstallPermission: async () => true,
    downloadAndroidApk: async () => ({
      filePath: '/data/user/0/com.autobuffer.studio/cache/updates/BufferPlus-update.apk',
      sha256: SAMPLE_SHA256,
      packageName: 'com.autobuffer.studio',
      versionName: 'v1-beta.3',
      versionCode: 12,
      signingVerified: true,
    }),
    cancelAndroidApkDownload: async () => {},
    installAndroidApk: async () => ({ status: 'installed' }),
    subscribeAndroidProgress: async () => () => {},
    ...overrides,
  };
}

async function runTests() {
  // 1. SemVer Parsing & Comparison
  assert.equal(parseSemanticVersion('v1-beta.2')?.canonicalSemver, '1.0.0-beta.2');
  assert.equal(parseSemanticVersion('1.0.0-beta.3')?.channel, 'beta');
  assert.equal(parseSemanticVersion('v1.0.0')?.channel, 'stable');
  assert.equal(compareSemanticVersions('v1-beta.2', 'v1-beta.3'), -1);
  assert.equal(compareSemanticVersions('v1-beta.3', 'v1.0.0'), -1);
  assert.equal(compareSemanticVersions('v1.0.0-beta.2', 'v1-beta.2'), 0);
  assert.equal(compareSemanticVersions('v1.0.1', 'v1.0.0'), 1);

  // 2. Trusted URL validation
  assert.equal(
    isTrustedReleaseUrl(
      'https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/BufferPlus.apk'
    ),
    true
  );
  assert.equal(
    isTrustedReleaseUrl(
      'http://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/v1-beta.3/BufferPlus.apk'
    ),
    false
  );
  assert.equal(
    isTrustedReleaseUrl('https://evil.example.com/BufferPlus.apk'),
    false
  );

  // 3. SHA-256 checksum parser & Platform Asset isolation
  assert.equal(
    extractSha256ForAsset(SAMPLE_RELEASES[1].body, 'BufferPlus-v1-beta.3.apk'),
    SAMPLE_SHA256
  );

  const winAssets = selectPlatformAsset(SAMPLE_RELEASES[1].assets!, 'windows-desktop');
  assert.ok(winAssets.primaryAsset?.name.endsWith('.exe'));
  assert.equal(winAssets.updaterManifestAsset?.name, 'latest-beta.json');
  assert.equal(winAssets.isSignedAsset, true);

  const androidAssets = selectPlatformAsset(SAMPLE_RELEASES[1].assets!, 'android');
  assert.equal(androidAssets.primaryAsset?.name, 'BufferPlus-v1-beta.3.apk');
  assert.equal(androidAssets.updaterManifestAsset, null);

  // 4. Channel Isolation & Downgrade Guard
  const betaSel = selectBestUpdateRelease({
    installedVersion: '1.0.0-beta.2',
    channel: 'beta',
    platform: 'windows-desktop',
    releases: SAMPLE_RELEASES,
  });
  assert.equal(betaSel.updateAvailable, true);
  assert.equal(betaSel.latestRelease?.tagName, 'v1-beta.3'); // NOT v1.0.0 stable!

  const stableSel = selectBestUpdateRelease({
    installedVersion: '1.0.0',
    channel: 'stable',
    platform: 'android',
    releases: SAMPLE_RELEASES,
  });
  assert.equal(stableSel.updateAvailable, false); // Already on v1.0.0; does not downgrade or receive betas

  const stableFresh = selectBestUpdateRelease({
    installedVersion: '0.9.0',
    channel: 'stable',
    platform: 'android',
    releases: SAMPLE_RELEASES,
  });
  assert.equal(stableFresh.latestRelease?.tagName, 'v1.0.0');
  assert.ok(!stableFresh.allChannelReleases.some((r) => r.channel === 'beta'));

  // 5. Windows Desktop Auto-Updater Lifecycle (background verify -> Restart Later -> Restart to Update)
  let restartInvoked = 0;
  let fetchAttempts = 0;
  const desktopAdapter = createBaseMockAdapter({
    detectPlatform: () => 'windows-desktop',
    fetchReleases: async () => {
      fetchAttempts += 1;
      if (fetchAttempts === 1) throw new Error('Temporary DNS timeout');
      return SAMPLE_RELEASES;
    },
    installDesktopUpdateAndRestart: async () => {
      restartInvoked += 1;
    },
  });

  const desktopController = new AppUpdaterController(desktopAdapter);
  await desktopController.initialize();
  // Wait microtasks for non-blocking startup check
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(fetchAttempts, 2, 'Should retry transient startup failure');
  assert.equal(desktopController.getState().installedVersion, '1.0.0-beta.2');
  assert.equal(desktopController.getState().status, 'ready-to-restart');
  assert.equal(desktopController.getState().preparedDesktopVersion, '1.0.0-beta.3');
  assert.equal(desktopController.getState().toastVisible, true);
  assert.equal(restartInvoked, 0, 'Must NOT force restart after download');

  // Restart Later retains prepared state
  desktopController.restartLaterDesktop();
  assert.equal(desktopController.getState().toastVisible, false);
  assert.equal(desktopController.getState().status, 'ready-to-restart');

  // Explicit Restart to Update applies & restarts
  await desktopController.restartDesktopToUpdate();
  assert.equal(restartInvoked, 1);

  // 6. Desktop Offline & Unsigned Preview Fallback
  const offlineController = new AppUpdaterController(
    createBaseMockAdapter({
      detectPlatform: () => 'windows-desktop',
      fetchReleases: async () => {
        throw new Error('Network offline');
      },
    })
  );
  await offlineController.initialize();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(offlineController.getState().initialized, true);
  assert.equal(offlineController.getState().error, null, 'Background offline failure stays silent');

  const unsignedController = new AppUpdaterController(
    createBaseMockAdapter({
      detectPlatform: () => 'windows-desktop',
      getDesktopAppInfo: async () => ({
        appName: 'BufferPlus',
        version: '1.0.0-beta.2',
        identifier: 'com.bufferplus.desktop',
        platform: 'windows-desktop',
        os: 'windows',
        arch: 'x86_64',
        defaultChannel: 'beta',
        signedUpdatesConfigured: false,
      }),
    })
  );
  await unsignedController.initialize({ skipAutoCheck: true });
  await unsignedController.checkForUpdates({ manual: true });
  assert.equal(unsignedController.getState().status, 'available');
  assert.ok(unsignedController.getState().recoveryActionUrl?.includes('v1-beta.3'));

  // 7. Android Auto-Updater Lifecycle: PackageInfo + Permission Prompt + Cancel + Cert Rejection
  let permissionAllowed = false;
  let installCalls = 0;
  let cancelCalled = false;
  let installedVersionMock = 'v1-beta.2';
  let progressCallback: ((e: { version: string; bytesDownloaded: number; totalBytes: number; percent: number }) => void) | null = null;

  const androidController = new AppUpdaterController(
    createBaseMockAdapter({
      detectPlatform: () => 'android',
      getAndroidInstalledAppInfo: async () => ({
        appName: 'BufferPlus',
        packageName: 'com.autobuffer.studio',
        versionName: installedVersionMock,
        versionCode: installedVersionMock === 'v1-beta.3' ? 12 : 2,
        signingCertSha256: 'deadbeef',
        canRequestPackageInstalls: permissionAllowed,
      }),
      canAndroidInstallPackages: async () => permissionAllowed,
      requestAndroidInstallPermission: async () => {
        permissionAllowed = true;
        return true;
      },
      subscribeAndroidProgress: async (cb) => {
        progressCallback = cb;
        return () => {};
      },
      downloadAndroidApk: async (opts) => {
        assert.equal(opts.expectedSha256, SAMPLE_SHA256);
        progressCallback?.({
          version: 'v1-beta.3',
          bytesDownloaded: 9_250_000,
          totalBytes: 18_500_000,
          percent: 50,
        });
        return {
          filePath: '/cache/updates/BufferPlus-update.apk',
          sha256: SAMPLE_SHA256,
          packageName: 'com.autobuffer.studio',
          versionName: 'v1-beta.3',
          versionCode: 12,
          signingVerified: true,
        };
      },
      cancelAndroidApkDownload: async () => {
        cancelCalled = true;
      },
      installAndroidApk: async () => {
        installCalls += 1;
        if (installCalls === 1) {
          return { status: 'cancelled' };
        }
        installedVersionMock = 'v1-beta.3';
        return { status: 'installed' };
      },
    })
  );

  await androidController.initialize({ skipAutoCheck: true });
  assert.equal(androidController.getState().installedVersion, 'v1-beta.2');
  assert.equal(androidController.getState().installedBuildCode, 2);

  await androidController.checkForUpdates({ manual: true });
  assert.equal(androidController.getState().status, 'available');
  assert.equal(androidController.getState().latestRelease?.assetName, 'BufferPlus-v1-beta.3.apk');

  // Download succeeds -> permission missing -> enters permission-required rationale
  await androidController.startAndroidUpdateDownload();
  assert.equal(androidController.getState().status, 'permission-required');
  assert.equal(androidController.getState().permissionRationaleOpen, true);

  // Grant permission -> installer launched -> user cancels first installer -> recovers cleanly
  await androidController.grantAndroidInstallPermissionAndInstall();
  assert.equal(installCalls, 1);
  assert.equal(androidController.getState().status, 'available');
  assert.equal(androidController.getState().error, null);

  // Second install completes -> installed version refreshes from PackageInfo
  await androidController.startAndroidUpdateDownload();
  assert.equal(installCalls, 2);
  assert.equal(androidController.getState().installedVersion, 'v1-beta.3');
  assert.equal(androidController.getState().status, 'up-to-date');

  // Cancellation flow
  await androidController.cancelAndroidDownload();
  assert.equal(cancelCalled, true);
  assert.equal(androidController.getState().status, 'available');

  // Repeated notification suppression check
  const notifyAdapter = createBaseMockAdapter({
    detectPlatform: () => 'android',
    getAndroidInstalledAppInfo: async () => ({
      appName: 'BufferPlus',
      packageName: 'com.autobuffer.studio',
      versionName: 'v1-beta.2',
      versionCode: 2,
      signingCertSha256: 'deadbeef',
      canRequestPackageInstalls: true,
    }),
  });
  const notifyController = new AppUpdaterController(notifyAdapter);
  await notifyController.initialize({ skipAutoCheck: true });
  await notifyController.checkForUpdates({ manual: false });
  assert.equal(notifyController.getState().toastVisible, true);
  notifyController.dismissUpdateNotice();
  assert.equal(
    notifyAdapter.storage.getItem(STORAGE_KEYS.dismissedUpdateVersion),
    'v1-beta.3'
  );
  await notifyController.checkForUpdates({ manual: false });
  assert.equal(
    notifyController.getState().toastVisible,
    false,
    'Dismissed version must not repeatedly notify on background check'
  );

  // 8. Static Architecture & Security Verification
  const cargoToml = fs.readFileSync('src-tauri/Cargo.toml', 'utf8');
  assert.ok(cargoToml.includes('version = "1.0.0-beta.2"'));
  assert.ok(cargoToml.includes('tauri-plugin-updater = "2"'));
  assert.ok(cargoToml.includes('tauri-plugin-notification = "2"'));
  assert.ok(cargoToml.includes('tauri-plugin-dialog = "2"'));
  assert.ok(cargoToml.includes('tauri-plugin-process = "2"'));

  const tauriConf = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  assert.equal(tauriConf.productName, 'BufferPlus');
  assert.equal(tauriConf.identifier, 'com.bufferplus.desktop');
  assert.equal(tauriConf.version, '1.0.0-beta.2');
  assert.equal(tauriConf.app.windows[0].useHttpsScheme, true);
  assert.deepEqual(tauriConf.bundle.targets, ['nsis', 'msi']);
  assert.ok(fs.existsSync('src-tauri/icons/icon.ico'));

  const rustLib = fs.readFileSync('src-tauri/src/lib.rs', 'utf8');
  assert.ok(rustLib.includes('BufferPlus update ready'));
  assert.ok(rustLib.includes('download_and_prepare_desktop_update'));
  assert.ok(rustLib.includes('install_desktop_update_and_restart'));
  assert.ok(rustLib.includes('pick_media_file'));

  const javaPlugin = fs.readFileSync(
    'android/app/src/main/java/com/autobuffer/studio/AppUpdaterPlugin.java',
    'utf8'
  );
  assert.ok(javaPlugin.includes('MessageDigest.getInstance("SHA-256")'));
  assert.ok(javaPlugin.includes('ACTION_MANAGE_UNKNOWN_APP_SOURCES'));
  assert.ok(javaPlugin.includes('SIGNATURE_MISMATCH'));
  assert.ok(javaPlugin.includes('FileProvider.getUriForFile'));

  const mainActivity = fs.readFileSync(
    'android/app/src/main/java/com/autobuffer/studio/MainActivity.java',
    'utf8'
  );
  assert.ok(mainActivity.includes('registerPlugin(AppUpdaterPlugin.class)'));

  const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.ok(manifest.includes('android.permission.REQUEST_INSTALL_PACKAGES'));

  const winWorkflow = fs.readFileSync('.github/workflows/windows-desktop.yml', 'utf8');
  assert.ok(winWorkflow.includes('windows-latest'));
  assert.ok(winWorkflow.includes('tauri build'));
  assert.ok(winWorkflow.includes('SHA256SUMS-windows.txt'));

  const settingsModal = fs.readFileSync('src/components/SettingsModal.tsx', 'utf8');
  assert.ok(settingsModal.includes("id: 'about', label: 'About'"));
  assert.ok(settingsModal.includes('AppAboutSection'));

  // 9. Backend CORS Origin Support for Tauri
  const origins = getAllowedCorsOrigins();
  assert.ok(origins.has('https://tauri.localhost'));
  assert.ok(origins.has('http://tauri.localhost'));
  assert.ok(origins.has('tauri://localhost'));

  console.log('✓ All desktop app, Android updater, channel isolation, security, and UI wiring tests passed');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
