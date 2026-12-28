export type ReleaseChannel = 'beta' | 'stable';

export type AppRuntimePlatform = 'windows-desktop' | 'android' | 'web';

export const APP_DISPLAY_NAME = 'BufferPlus';
export const APP_TAGLINE = 'Giving Buffer the tools it needs';

// Canonical release metadata for the current v1-beta.2 release
export const CURRENT_BUILD_TAG = 'v1-beta.2';
export const CURRENT_BUILD_SEMVER = '1.0.0-beta.2';
export const DEFAULT_RELEASE_CHANNEL: ReleaseChannel = 'beta';
export const ANDROID_APPLICATION_ID = 'com.autobuffer.studio';
export const DESKTOP_APPLICATION_ID = 'com.bufferplus.desktop';

export const GITHUB_REPO_OWNER = 'bethelhouseholdoffaith-png';
export const GITHUB_REPO_NAME = 'Buffer-AutoPost';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases?per_page=20`;
export const GITHUB_RELEASES_PAGE_URL = `${GITHUB_REPO_URL}/releases`;

export const TRUSTED_RELEASE_DOWNLOAD_PREFIXES = [
  `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/`,
  'https://objects.githubusercontent.com/',
  'https://github-releases.githubusercontent.com/',
  'https://release-assets.githubusercontent.com/',
] as const;

export const STARTUP_CHECK_THROTTLE_MS = 10 * 60 * 1000;

export const STORAGE_KEYS = {
  releaseChannel: 'bufferplus_release_channel_v1',
  autoCheckEnabled: 'bufferplus_auto_update_check_v1',
  lastCheckAt: 'bufferplus_last_update_check_v1',
  lastLatestVersion: 'bufferplus_latest_known_version_v1',
  dismissedUpdateVersion: 'bufferplus_dismissed_update_version_v1',
  preparedDesktopVersion: 'bufferplus_prepared_desktop_version_v1',
} as const;
