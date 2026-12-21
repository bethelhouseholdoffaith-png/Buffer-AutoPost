import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRoute, routeToPath } from '../src/utils/router';
import { detectPwaEnvironment } from '../src/utils/pwaDetect';
import { LEGAL_POLICY_VERSION } from '../src/features/legal/legalContent';

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

async function runTests() {
  // 1. Hook-order static regression check across all src/ components
  const srcFiles = walkFiles(path.join(process.cwd(), 'src'));
  const hookViolations: string[] = [];
  for (const file of srcFiles) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let sawEarlyReturn = false;
    let earlyLine = 0;
    let inComponent = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^(export\s+)?(default\s+)?function\s+[A-Z]|^(export\s+)?const\s+[A-Z][A-Za-z0-9_]*\s*[:=]/.test(line)) {
        sawEarlyReturn = false;
        earlyLine = 0;
        inComponent = true;
      }
      if (inComponent && /^\s*if\s*\([^)]*\)\s*return\s+null;/.test(line)) {
        sawEarlyReturn = true;
        earlyLine = i + 1;
      }
      if (
        sawEarlyReturn &&
        /\b(useState|useEffect|useMemo|useCallback|useRef|useContext|useReducer)\s*[<(]/.test(line) &&
        !/^\s*\/\//.test(line)
      ) {
        hookViolations.push(`${path.relative(process.cwd(), file)}:${i + 1} (early return at ${earlyLine}): ${line.trim()}`);
      }
    }
  }
  assert.deepEqual(hookViolations, [], `React Rules-of-Hooks violations detected:\n${hookViolations.join('\n')}`);
  console.log('✓ Hook-order regression check passed across all src/ files');

  // 2. Router tests for /privacy, /terms, and dashboard routes
  assert.deepEqual(parseRoute('/privacy'), { kind: 'legal', page: 'privacy' });
  assert.deepEqual(parseRoute('/privacy-policy'), { kind: 'legal', page: 'privacy' });
  assert.deepEqual(parseRoute('/terms'), { kind: 'legal', page: 'terms' });
  assert.deepEqual(parseRoute('/terms-of-service'), { kind: 'legal', page: 'terms' });
  assert.equal(routeToPath({ kind: 'legal', page: 'privacy' }), '/privacy');
  assert.equal(routeToPath({ kind: 'legal', page: 'terms' }), '/terms');
  assert.deepEqual(parseRoute('/dashboard/calendar'), { kind: 'dashboard', tab: 'calendar' });
  console.log('✓ Router tests passed for legal and dashboard routes');

  // 3. PWA environment detection matrix
  const nativePrompt = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36',
    isStandalone: false,
    hasBeforeInstallPrompt: true,
  });
  assert.equal(nativePrompt.supportsNativePrompt, true);
  assert.equal(nativePrompt.isStandalone, false);

  const alreadyInstalled = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    isStandalone: true,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(alreadyInstalled.isStandalone, true);
  assert.equal(alreadyInstalled.supportsInstall, false);

  const iphoneSafari = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(iphoneSafari.os, 'ios');
  assert.equal(iphoneSafari.browser, 'safari');
  assert.ok(iphoneSafari.steps.some((s) => s.includes('Add to Home Screen')));

  const ipadDesktopUa = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(ipadDesktopUa.os, 'ipados');
  assert.equal(ipadDesktopUa.browser, 'safari');

  const androidChrome = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(androidChrome.os, 'android');
  assert.equal(androidChrome.browser, 'chrome');

  const androidSamsung = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36',
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(androidSamsung.os, 'android');
  assert.equal(androidSamsung.browser, 'samsung');

  const windowsEdge = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0',
    platform: 'Win32',
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(windowsEdge.os, 'windows');
  assert.equal(windowsEdge.browser, 'edge');

  const macosSafari = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 0,
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(macosSafari.os, 'macos');
  assert.equal(macosSafari.browser, 'safari');
  assert.ok(macosSafari.steps.some((s) => s.includes('Add to Dock')));

  const desktopFirefox = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
    platform: 'Win32',
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(desktopFirefox.browser, 'firefox');
  assert.equal(desktopFirefox.supportsInstall, false);

  const inApp = detectPwaEnvironment({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Instagram 350.0',
    isStandalone: false,
    hasBeforeInstallPrompt: false,
  });
  assert.equal(inApp.browser, 'in-app');
  assert.equal(inApp.supportsInstall, false);
  console.log('✓ PWA detection matrix tests passed (10 environments)');

  // 4. Legal consent nullable DB persistence test using isolated temp SQLite database
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autobuffer-legal-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const prevDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = `file:${dbPath}`;
  delete process.env.TURSO_AUTH_TOKEN;

  try {
    const dbMod = await import('../server/db');
    dbMod.resetDbClientForTests();
    await dbMod.initDatabase();

    const legacyUser = await dbMod.createUser({
      email: 'legacy@example.com',
      displayName: 'Legacy User',
      password: 'Password123!',
    });
    assert.equal(legacyUser.acceptedTermsVersion, null);
    assert.equal(legacyUser.acceptedPrivacyVersion, null);
    assert.equal(legacyUser.policyAcceptedAt, null);

    const newUser = await dbMod.createUser({
      email: 'newuser@example.com',
      displayName: 'New User',
      password: 'Password123!',
      acceptedTermsVersion: LEGAL_POLICY_VERSION,
      acceptedPrivacyVersion: LEGAL_POLICY_VERSION,
    });
    assert.equal(newUser.acceptedTermsVersion, LEGAL_POLICY_VERSION);
    assert.equal(newUser.acceptedPrivacyVersion, LEGAL_POLICY_VERSION);
    assert.equal(typeof newUser.policyAcceptedAt, 'number');
    assert.ok((newUser.policyAcceptedAt || 0) > 0);
    console.log('✓ Legal consent DB persistence tests passed (legacy nullable + new versioned)');
  } finally {
    const dbMod = await import('../server/db');
    dbMod.resetDbClientForTests();
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    } else {
      delete process.env.DATABASE_URL;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL APP UPGRADE TESTS PASSED');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
