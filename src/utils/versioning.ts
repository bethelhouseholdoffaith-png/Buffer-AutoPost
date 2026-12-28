import {
  AppRuntimePlatform,
  GITHUB_RELEASES_PAGE_URL,
  ReleaseChannel,
  TRUSTED_RELEASE_DOWNLOAD_PREFIXES,
} from '../config/releaseConfig';

export interface ParsedSemanticVersion {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  prerelease: Array<string | number>;
  channel: ReleaseChannel;
  canonicalSemver: string;
  displayTag: string;
}

export interface GitHubReleaseAsset {
  id?: number;
  name: string;
  browser_download_url: string;
  size: number;
  content_type?: string;
}

export interface GitHubReleaseRecord {
  id?: number;
  tag_name: string;
  name?: string;
  prerelease?: boolean;
  draft?: boolean;
  published_at?: string;
  created_at?: string;
  html_url?: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
}

export interface EvaluatedReleaseCandidate {
  tagName: string;
  displayVersion: string;
  canonicalSemver: string;
  channel: ReleaseChannel;
  publishedAt: string;
  htmlUrl: string;
  summary: string;
  fullNotes: string;
  assetName: string;
  downloadUrl: string;
  assetSize: number;
  expectedSha256: string | null;
  updaterManifestUrl: string | null;
  isSignedRelease: boolean;
}

export function isTrustedReleaseUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return false;
  return TRUSTED_RELEASE_DOWNLOAD_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

export function parseSemanticVersion(rawInput?: string | null): ParsedSemanticVersion | null {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  // Accept forms like:
  // - v1-beta.2, v1-beta.3
  // - v1.0.0-beta.2, 1.0.0-beta.2
  // - v1.0.0, 1.2.3
  const stripped = raw.replace(/^v/i, '');
  const match = stripped.match(
    /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
  );
  if (!match) return null;

  const major = Number(match[1]);
  const minor = match[2] !== undefined ? Number(match[2]) : 0;
  const patch = match[3] !== undefined ? Number(match[3]) : 0;
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }

  const preRaw = match[4] || '';
  const prerelease: Array<string | number> = preRaw
    ? preRaw
        .split('.')
        .filter(Boolean)
        .map((part) => (/^\d+$/.test(part) ? Number(part) : part.toLowerCase()))
    : [];

  const channel: ReleaseChannel = prerelease.length > 0 ? 'beta' : 'stable';
  const canonicalSemver =
    prerelease.length > 0
      ? `${major}.${minor}.${patch}-${prerelease.join('.')}`
      : `${major}.${minor}.${patch}`;

  const displayTag = raw.startsWith('v') || raw.startsWith('V') ? raw : `v${raw}`;

  return {
    raw,
    major,
    minor,
    patch,
    prerelease,
    channel,
    canonicalSemver,
    displayTag,
  };
}

/**
 * Standard SemVer 2.0.0 comparison.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b.
 */
export function compareSemanticVersions(
  aInput: string | ParsedSemanticVersion,
  bInput: string | ParsedSemanticVersion
): -1 | 0 | 1 {
  const a = typeof aInput === 'string' ? parseSemanticVersion(aInput) : aInput;
  const b = typeof bInput === 'string' ? parseSemanticVersion(bInput) : bInput;
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;

  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;

  // Release without pre-release has higher precedence than pre-release
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const maxLen = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < maxLen; i += 1) {
    const ai = a.prerelease[i];
    const bi = b.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = typeof ai === 'number';
    const bNum = typeof bi === 'number';
    if (aNum && bNum) return ai < bi ? -1 : 1;
    if (aNum && !bNum) return -1; // Numeric identifiers have lower precedence than non-numeric
    if (!aNum && bNum) return 1;
    return String(ai) < String(bi) ? -1 : 1;
  }

  return 0;
}

export function inferReleaseChannel(
  release: Pick<GitHubReleaseRecord, 'tag_name' | 'prerelease'>,
  parsed?: ParsedSemanticVersion | null
): ReleaseChannel {
  if (release.prerelease === true) return 'beta';
  if (parsed?.channel === 'beta') return 'beta';
  if (/-(beta|alpha|rc|preview)/i.test(release.tag_name || '')) return 'beta';
  return 'stable';
}

export function summarizeReleaseNotes(body?: string | null, fallbackTitle?: string): string {
  const clean = (body || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/^#{1,6}\s*/, '').replace(/^[-*]\s+/, '').trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !/^sha256[:\s]/i.test(line) &&
        !/^[0-9a-f]{64}\s+/i.test(line) &&
        !/^\|/.test(line)
    );

  if (clean.length === 0) {
    return fallbackTitle || 'Stability improvements and updates for BufferPlus.';
  }

  const joined = clean.slice(0, 2).join(' · ');
  return joined.length > 180 ? `${joined.slice(0, 177)}...` : joined;
}

export function extractSha256ForAsset(
  body: string | undefined,
  assetName: string
): string | null {
  if (!body || !assetName) return null;
  const escapedName = assetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lines = body.replace(/\r/g, '').split('\n');

  for (const line of lines) {
    // Format 1: "<64-hex>  <assetName>" (sha256sum standard)
    const stdMatch = line.match(new RegExp(`([a-fA-F0-9]{64})\\s+\\*?${escapedName}\\b`));
    if (stdMatch) return stdMatch[1].toLowerCase();

    // Format 2: "<assetName>: sha256:<64-hex>" or "SHA256 (<assetName>) = <64-hex>"
    const namedMatch = line.match(
      new RegExp(`${escapedName}[^a-fA-F0-9]{1,32}([a-fA-F0-9]{64})`, 'i')
    );
    if (namedMatch) return namedMatch[1].toLowerCase();
  }

  return null;
}

export function selectPlatformAsset(
  assets: GitHubReleaseAsset[],
  platform: AppRuntimePlatform
): {
  primaryAsset: GitHubReleaseAsset | null;
  updaterManifestAsset: GitHubReleaseAsset | null;
  isSignedAsset: boolean;
} {
  const safeAssets = assets.filter(
    (a) =>
      a &&
      typeof a.name === 'string' &&
      isTrustedReleaseUrl(a.browser_download_url)
  );

  if (platform === 'android') {
    // Strictly select .apk and refuse Windows installers
    const apkAssets = safeAssets.filter(
      (a) => a.name.toLowerCase().endsWith('.apk') && !/\.(msi|exe|zip)$/i.test(a.name)
    );
    if (apkAssets.length === 0) {
      return { primaryAsset: null, updaterManifestAsset: null, isSignedAsset: false };
    }
    // Prefer signed production APK over debug preview APK
    const productionApk = apkAssets.find((a) => !/debug-preview|unsigned/i.test(a.name));
    const chosen = productionApk || apkAssets[0];
    return {
      primaryAsset: chosen,
      updaterManifestAsset: null,
      isSignedAsset: !/debug-preview|unsigned/i.test(chosen.name),
    };
  }

  if (platform === 'windows-desktop') {
    // Strictly select Windows desktop installer / updater artifacts; refuse .apk
    const windowsAssets = safeAssets.filter(
      (a) =>
        !a.name.toLowerCase().endsWith('.apk') &&
        !a.name.toLowerCase().endsWith('.aab')
    );

    const manifestAsset =
      windowsAssets.find((a) => a.name.toLowerCase() === 'latest.json') ||
      windowsAssets.find((a) => a.name.toLowerCase() === 'latest-beta.json') ||
      null;

    const installerAsset =
      windowsAssets.find((a) => /x64-setup\.exe$/i.test(a.name)) ||
      windowsAssets.find((a) => /\.exe$/i.test(a.name)) ||
      windowsAssets.find((a) => /x64.*\.msi$/i.test(a.name)) ||
      windowsAssets.find((a) => /\.msi$/i.test(a.name)) ||
      windowsAssets.find((a) => /\.nsis\.zip$/i.test(a.name)) ||
      null;

    const hasSigAsset = windowsAssets.some((a) => a.name.toLowerCase().endsWith('.sig'));

    return {
      primaryAsset: installerAsset || manifestAsset,
      updaterManifestAsset: manifestAsset,
      isSignedAsset: Boolean(manifestAsset && hasSigAsset),
    };
  }

  return { primaryAsset: null, updaterManifestAsset: null, isSignedAsset: false };
}

export interface UpdateSelectionResult {
  updateAvailable: boolean;
  latestRelease: EvaluatedReleaseCandidate | null;
  eligibleReleases: EvaluatedReleaseCandidate[];
  allChannelReleases: EvaluatedReleaseCandidate[];
  shouldNotify: boolean;
  blockedReason: string | null;
}

export function selectBestUpdateRelease(params: {
  installedVersion: string;
  channel: ReleaseChannel;
  platform: AppRuntimePlatform;
  releases: GitHubReleaseRecord[];
  dismissedVersion?: string | null;
}): UpdateSelectionResult {
  const installedParsed = parseSemanticVersion(params.installedVersion);
  const allChannelReleases: EvaluatedReleaseCandidate[] = [];

  for (const rel of params.releases) {
    if (!rel || rel.draft || !rel.tag_name) continue;
    const parsed = parseSemanticVersion(rel.tag_name);
    if (!parsed) continue;

    const relChannel = inferReleaseChannel(rel, parsed);
    if (relChannel !== params.channel) {
      // Strictly honor channel isolation:
      // beta users do not auto-receive stable unless switching channels;
      // stable users never receive beta prereleases.
      continue;
    }

    const { primaryAsset, updaterManifestAsset, isSignedAsset } = selectPlatformAsset(
      rel.assets || [],
      params.platform
    );

    // Build release entry for Release Notes view even if no downloadable asset exists for web
    const assetName = primaryAsset?.name || '';
    const downloadUrl = primaryAsset?.browser_download_url || '';
    const expectedSha256 = assetName ? extractSha256ForAsset(rel.body, assetName) : null;

    const candidate: EvaluatedReleaseCandidate = {
      tagName: rel.tag_name,
      displayVersion: parsed.displayTag,
      canonicalSemver: parsed.canonicalSemver,
      channel: relChannel,
      publishedAt: rel.published_at || rel.created_at || '',
      htmlUrl: rel.html_url || GITHUB_RELEASES_PAGE_URL,
      summary: summarizeReleaseNotes(rel.body, rel.name || parsed.displayTag),
      fullNotes: (rel.body || '').trim() || `Release ${parsed.displayTag}`,
      assetName,
      downloadUrl,
      assetSize: primaryAsset?.size || 0,
      expectedSha256,
      updaterManifestUrl: updaterManifestAsset?.browser_download_url || null,
      isSignedRelease: isSignedAsset,
    };

    allChannelReleases.push(candidate);
  }

  allChannelReleases.sort((a, b) =>
    compareSemanticVersions(b.canonicalSemver, a.canonicalSemver)
  );

  // Filter strictly to releases newer than installed version AND containing a valid platform asset
  const eligibleUpgrades = allChannelReleases.filter((rel) => {
    if (params.platform !== 'web' && !rel.downloadUrl) return false;
    if (!installedParsed) return true;
    return compareSemanticVersions(rel.canonicalSemver, installedParsed) > 0;
  });

  const latestUpgrade = eligibleUpgrades[0] || null;
  const newestKnownInChannel = allChannelReleases[0] || null;

  const isDowngradeOnly =
    Boolean(newestKnownInChannel) &&
    Boolean(installedParsed) &&
    compareSemanticVersions(newestKnownInChannel!.canonicalSemver, installedParsed!) <= 0;

  const shouldNotify =
    Boolean(latestUpgrade) &&
    Boolean(
      !params.dismissedVersion ||
        (params.dismissedVersion !== latestUpgrade!.tagName &&
          params.dismissedVersion !== latestUpgrade!.canonicalSemver &&
          params.dismissedVersion !== latestUpgrade!.displayVersion)
    );

  return {
    updateAvailable: Boolean(latestUpgrade),
    latestRelease: latestUpgrade || newestKnownInChannel,
    eligibleReleases: eligibleUpgrades,
    allChannelReleases,
    shouldNotify,
    blockedReason: isDowngradeOnly
      ? 'Installed version is up to date.'
      : params.platform !== 'web' && newestKnownInChannel && !newestKnownInChannel.downloadUrl
      ? `Release ${newestKnownInChannel.displayVersion} does not yet contain an installer for this platform.`
      : null,
  };
}
