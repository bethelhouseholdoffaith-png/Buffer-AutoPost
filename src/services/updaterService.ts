import { useEffect, useState } from 'react';
import {
  APP_DISPLAY_NAME,
  AppRuntimePlatform,
  CURRENT_BUILD_TAG,
  DEFAULT_RELEASE_CHANNEL,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_PAGE_URL,
  ReleaseChannel,
  STARTUP_CHECK_THROTTLE_MS,
  STORAGE_KEYS,
} from '../config/releaseConfig';
import {
  EvaluatedReleaseCandidate,
  GitHubReleaseRecord,
  compareSemanticVersions,
  isTrustedReleaseUrl,
  selectBestUpdateRelease,
} from '../utils/versioning';
import { detectRuntimePlatform } from '../utils/runtimePlatform';
import {
  AndroidDownloadProgressEvent,
  AndroidDownloadedApkResult,
  AndroidInstallResult,
  AndroidInstalledAppInfo,
  DesktopAppInfo,
  DesktopDownloadProgressEvent,
  DesktopUpdateMetadata,
  DesktopUpdateReadyEvent,
  canAndroidInstallPackagesNative,
  cancelAndroidApkDownloadNative,
  checkDesktopUpdateNative,
  downloadAndPrepareDesktopUpdateNative,
  downloadAndroidApkNative,
  getAndroidInstalledAppInfoNative,
  getDesktopAppInfoNative,
  getPreparedDesktopUpdateNative,
  installAndroidApkNative,
  installDesktopUpdateAndRestartNative,
  requestAndroidInstallPermissionNative,
  subscribeAndroidDownloadProgressNative,
  subscribeDesktopUpdaterEvents,
} from './nativeBridge';

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready-to-restart'
  | 'permission-required'
  | 'installing'
  | 'error';

export interface UpdaterDownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

export interface AppUpdaterState {
  initialized: boolean;
  platform: AppRuntimePlatform;
  appName: string;
  installedVersion: string;
  installedBuildCode: number | null;
  signedUpdatesConfigured: boolean;
  channel: ReleaseChannel;
  autoCheckEnabled: boolean;
  lastCheckedAt: string | null;
  status: UpdaterStatus;
  statusMessage: string | null;
  updateAvailable: boolean;
  latestRelease: EvaluatedReleaseCandidate | null;
  currentReleaseNotes: EvaluatedReleaseCandidate | null;
  previousReleases: EvaluatedReleaseCandidate[];
  downloadProgress: UpdaterDownloadProgress;
  downloadedApkPath: string | null;
  downloadedApkSha256: string | null;
  preparedDesktopVersion: string | null;
  canInstallPackages: boolean | null;
  permissionRationaleOpen: boolean;
  toastVisible: boolean;
  error: string | null;
  recoveryActionUrl: string | null;
}

export interface UpdaterStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AppUpdaterRuntimeAdapter {
  detectPlatform(): AppRuntimePlatform;
  now(): number;
  sleep(ms: number): Promise<void>;
  storage: UpdaterStorageAdapter;
  fetchReleases(apiUrl: string): Promise<GitHubReleaseRecord[]>;
  getDesktopAppInfo(): Promise<DesktopAppInfo | null>;
  getPreparedDesktopUpdate(): Promise<DesktopUpdateReadyEvent | null>;
  checkDesktopUpdate(manifestUrl: string): Promise<DesktopUpdateMetadata | null>;
  downloadAndPrepareDesktopUpdate(manifestUrl?: string): Promise<DesktopUpdateReadyEvent>;
  installDesktopUpdateAndRestart(): Promise<void>;
  subscribeDesktopEvents(handlers: {
    onProgress?: (event: DesktopDownloadProgressEvent) => void;
    onReady?: (event: DesktopUpdateReadyEvent) => void;
  }): Promise<() => void>;
  getAndroidInstalledAppInfo(): Promise<AndroidInstalledAppInfo | null>;
  canAndroidInstallPackages(): Promise<boolean>;
  requestAndroidInstallPermission(): Promise<boolean>;
  downloadAndroidApk(options: {
    url: string;
    expectedSha256?: string;
    version?: string;
  }): Promise<AndroidDownloadedApkResult>;
  cancelAndroidApkDownload(): Promise<void>;
  installAndroidApk(filePath?: string): Promise<AndroidInstallResult>;
  subscribeAndroidProgress(
    onProgress: (event: AndroidDownloadProgressEvent) => void
  ): Promise<() => void>;
}

function createBrowserStorageAdapter(): UpdaterStorageAdapter {
  return {
    getItem(key) {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
      } catch {
        // ignore storage errors
      }
    },
    removeItem(key) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
      } catch {
        // ignore storage errors
      }
    },
  };
}

export function createDefaultUpdaterAdapter(): AppUpdaterRuntimeAdapter {
  return {
    detectPlatform: detectRuntimePlatform,
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    storage: createBrowserStorageAdapter(),
    async fetchReleases(apiUrl: string) {
      if (!apiUrl.startsWith('https://api.github.com/')) {
        throw new Error('Rejected untrusted release feed endpoint.');
      }
      const res = await fetch(apiUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
        },
      });
      if (!res.ok) {
        throw new Error(`GitHub Releases API returned HTTP ${res.status}.`);
      }
      const json = await res.json();
      if (!Array.isArray(json)) {
        throw new Error('Unexpected GitHub Releases response format.');
      }
      return json as GitHubReleaseRecord[];
    },
    getDesktopAppInfo: getDesktopAppInfoNative,
    getPreparedDesktopUpdate: getPreparedDesktopUpdateNative,
    checkDesktopUpdate: checkDesktopUpdateNative,
    downloadAndPrepareDesktopUpdate: downloadAndPrepareDesktopUpdateNative,
    installDesktopUpdateAndRestart: installDesktopUpdateAndRestartNative,
    subscribeDesktopEvents: subscribeDesktopUpdaterEvents,
    getAndroidInstalledAppInfo: getAndroidInstalledAppInfoNative,
    canAndroidInstallPackages: canAndroidInstallPackagesNative,
    requestAndroidInstallPermission: requestAndroidInstallPermissionNative,
    downloadAndroidApk: downloadAndroidApkNative,
    cancelAndroidApkDownload: cancelAndroidApkDownloadNative,
    installAndroidApk: installAndroidApkNative,
    subscribeAndroidProgress: subscribeAndroidDownloadProgressNative,
  };
}

export class AppUpdaterController {
  private adapter: AppUpdaterRuntimeAdapter;
  private state: AppUpdaterState;
  private listeners = new Set<(state: AppUpdaterState) => void>();
  private cleanupFns: Array<() => void> = [];
  private initPromise: Promise<void> | null = null;
  private checkInFlight: Promise<AppUpdaterState> | null = null;

  constructor(adapter: AppUpdaterRuntimeAdapter = createDefaultUpdaterAdapter()) {
    this.adapter = adapter;
    const savedChannel = adapter.storage.getItem(STORAGE_KEYS.releaseChannel);
    const channel: ReleaseChannel =
      savedChannel === 'stable' || savedChannel === 'beta'
        ? savedChannel
        : DEFAULT_RELEASE_CHANNEL;
    const savedAuto = adapter.storage.getItem(STORAGE_KEYS.autoCheckEnabled);
    const autoCheckEnabled = savedAuto === null ? true : savedAuto !== 'false';
    const lastCheckedAt = adapter.storage.getItem(STORAGE_KEYS.lastCheckAt);

    this.state = {
      initialized: false,
      platform: adapter.detectPlatform(),
      appName: APP_DISPLAY_NAME,
      installedVersion: CURRENT_BUILD_TAG,
      installedBuildCode: null,
      signedUpdatesConfigured: false,
      channel,
      autoCheckEnabled,
      lastCheckedAt,
      status: 'idle',
      statusMessage: null,
      updateAvailable: false,
      latestRelease: null,
      currentReleaseNotes: null,
      previousReleases: [],
      downloadProgress: { downloadedBytes: 0, totalBytes: null, percent: null },
      downloadedApkPath: null,
      downloadedApkSha256: null,
      preparedDesktopVersion: null,
      canInstallPackages: null,
      permissionRationaleOpen: false,
      toastVisible: false,
      error: null,
      recoveryActionUrl: null,
    };
  }

  public getState(): AppUpdaterState {
    return this.state;
  }

  public subscribe(listener: (state: AppUpdaterState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private patch(partial: Partial<AppUpdaterState>): AppUpdaterState {
    this.state = { ...this.state, ...partial };
    for (const fn of this.listeners) {
      fn(this.state);
    }
    return this.state;
  }

  public async initialize(options?: { skipAutoCheck?: boolean }): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.performInitialize(options);
    return this.initPromise;
  }

  private async performInitialize(options?: { skipAutoCheck?: boolean }): Promise<void> {
    const platform = this.adapter.detectPlatform();
    this.patch({ platform });

    try {
      if (platform === 'windows-desktop') {
        const info = await this.adapter.getDesktopAppInfo();
        const prepared = await this.adapter.getPreparedDesktopUpdate();
        const unsub = await this.adapter.subscribeDesktopEvents({
          onProgress: (evt) => {
            this.patch({
              status: 'downloading',
              downloadProgress: {
                downloadedBytes: evt.downloadedBytes,
                totalBytes: evt.totalBytes,
                percent: evt.percent,
              },
            });
          },
          onReady: (evt) => {
            this.patch({
              status: 'ready-to-restart',
              preparedDesktopVersion: evt.version,
              updateAvailable: true,
              toastVisible: true,
              statusMessage: `Version ${evt.version} is downloaded and verified. Restart to apply update.`,
              downloadProgress: {
                downloadedBytes: this.state.downloadProgress.downloadedBytes,
                totalBytes: this.state.downloadProgress.totalBytes,
                percent: 100,
              },
            });
          },
        });
        this.cleanupFns.push(unsub);

        this.patch({
          installedVersion: info?.version || CURRENT_BUILD_TAG,
          signedUpdatesConfigured: Boolean(info?.signedUpdatesConfigured),
          preparedDesktopVersion: prepared?.version || null,
          status: prepared ? 'ready-to-restart' : 'idle',
          updateAvailable: Boolean(prepared),
          toastVisible: Boolean(prepared),
          statusMessage: prepared
            ? `Version ${prepared.version} is ready to install on restart.`
            : null,
        });
      } else if (platform === 'android') {
        const info = await this.adapter.getAndroidInstalledAppInfo();
        const canInstall = await this.adapter.canAndroidInstallPackages();
        const unsub = await this.adapter.subscribeAndroidProgress((evt) => {
          this.patch({
            status: 'downloading',
            downloadProgress: {
              downloadedBytes: evt.bytesDownloaded,
              totalBytes: evt.totalBytes > 0 ? evt.totalBytes : null,
              percent: evt.percent >= 0 ? evt.percent : null,
            },
          });
        });
        this.cleanupFns.push(unsub);

        this.patch({
          installedVersion: info?.versionName || CURRENT_BUILD_TAG,
          installedBuildCode: typeof info?.versionCode === 'number' ? info.versionCode : null,
          canInstallPackages: info ? info.canRequestPackageInstalls : canInstall,
        });
      }
    } catch {
      // Never block app startup if native version lookup fails transiently
    }

    this.patch({ initialized: true });

    if (options?.skipAutoCheck || !this.state.autoCheckEnabled) {
      return;
    }

    const lastMs = this.state.lastCheckedAt ? Date.parse(this.state.lastCheckedAt) : NaN;
    const recentlyChecked =
      Number.isFinite(lastMs) && this.adapter.now() - lastMs < STARTUP_CHECK_THROTTLE_MS;
    if (!recentlyChecked) {
      // Background non-blocking check
      this.checkForUpdates({ manual: false }).catch(() => {
        // Offline / rate-limit errors remain non-blocking on startup
      });
    }
  }

  public dispose(): void {
    for (const fn of this.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore cleanup failure
      }
    }
    this.cleanupFns = [];
  }

  public async setChannel(channel: ReleaseChannel): Promise<void> {
    this.adapter.storage.setItem(STORAGE_KEYS.releaseChannel, channel);
    this.adapter.storage.removeItem(STORAGE_KEYS.dismissedUpdateVersion);
    this.patch({
      channel,
      error: null,
      recoveryActionUrl: null,
    });
    if (this.state.initialized) {
      await this.checkForUpdates({ manual: true });
    }
  }

  public setAutoCheck(enabled: boolean): void {
    this.adapter.storage.setItem(STORAGE_KEYS.autoCheckEnabled, enabled ? 'true' : 'false');
    this.patch({ autoCheckEnabled: enabled });
  }

  private async fetchReleasesWithRetry(): Promise<GitHubReleaseRecord[]> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.adapter.fetchReleases(GITHUB_RELEASES_API_URL);
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await this.adapter.sleep(450 * (attempt + 1));
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to reach GitHub Releases.');
  }

  public async checkForUpdates(options?: { manual?: boolean }): Promise<AppUpdaterState> {
    if (this.checkInFlight) return this.checkInFlight;

    this.checkInFlight = this.runCheckForUpdates(Boolean(options?.manual));
    try {
      return await this.checkInFlight;
    } finally {
      this.checkInFlight = null;
    }
  }

  private async runCheckForUpdates(manual: boolean): Promise<AppUpdaterState> {
    if (this.state.status === 'downloading' || this.state.status === 'installing') {
      return this.state;
    }

    this.patch({
      status: 'checking',
      error: null,
      recoveryActionUrl: null,
      statusMessage: 'Checking official BufferPlus releases…',
    });

    try {
      const releases = await this.fetchReleasesWithRetry();
      const checkedAt = new Date(this.adapter.now()).toISOString();
      this.adapter.storage.setItem(STORAGE_KEYS.lastCheckAt, checkedAt);

      const dismissed = this.adapter.storage.getItem(STORAGE_KEYS.dismissedUpdateVersion);
      const selection = selectBestUpdateRelease({
        installedVersion: this.state.installedVersion,
        channel: this.state.channel,
        platform: this.state.platform,
        releases,
        dismissedVersion: manual ? null : dismissed,
      });

      const currentMatch =
        selection.allChannelReleases.find(
          (r) => compareSemanticVersions(r.canonicalSemver, this.state.installedVersion) === 0
        ) ||
        selection.allChannelReleases[0] ||
        null;

      const previousReleases = selection.allChannelReleases.filter(
        (r) => r.tagName !== currentMatch?.tagName
      );

      this.patch({
        lastCheckedAt: checkedAt,
        currentReleaseNotes: currentMatch,
        previousReleases,
        latestRelease: selection.latestRelease,
        updateAvailable: selection.updateAvailable,
      });

      if (!selection.updateAvailable || !selection.latestRelease) {
        return this.patch({
          status: this.state.preparedDesktopVersion ? 'ready-to-restart' : 'up-to-date',
          statusMessage:
            selection.blockedReason ||
            `BufferPlus ${this.state.installedVersion} is up to date on the ${this.state.channel} channel.`,
          toastVisible: Boolean(this.state.preparedDesktopVersion && manual),
        });
      }

      const candidate = selection.latestRelease;
      this.adapter.storage.setItem(STORAGE_KEYS.lastLatestVersion, candidate.displayVersion);

      if (this.state.platform === 'windows-desktop') {
        if (this.state.preparedDesktopVersion === candidate.canonicalSemver ||
            this.state.preparedDesktopVersion === candidate.displayVersion) {
          return this.patch({
            status: 'ready-to-restart',
            toastVisible: true,
            statusMessage: `Version ${candidate.displayVersion} is downloaded and ready to apply on restart.`,
          });
        }

        if (this.state.signedUpdatesConfigured && candidate.updaterManifestUrl) {
          try {
            const manifestMeta = await this.adapter.checkDesktopUpdate(
              candidate.updaterManifestUrl
            );
            if (!manifestMeta) {
              return this.patch({
                status: 'up-to-date',
                updateAvailable: false,
                statusMessage: `BufferPlus ${this.state.installedVersion} is up to date.`,
              });
            }

            this.patch({
              status: 'downloading',
              toastVisible: manual || selection.shouldNotify,
              statusMessage: `Downloading verified update ${candidate.displayVersion}…`,
              downloadProgress: {
                downloadedBytes: 0,
                totalBytes: candidate.assetSize || null,
                percent: 0,
              },
            });

            const ready = await this.adapter.downloadAndPrepareDesktopUpdate(
              candidate.updaterManifestUrl
            );
            return this.patch({
              status: 'ready-to-restart',
              preparedDesktopVersion: ready.version,
              updateAvailable: true,
              toastVisible: true,
              downloadProgress: {
                downloadedBytes: this.state.downloadProgress.downloadedBytes,
                totalBytes: this.state.downloadProgress.totalBytes,
                percent: 100,
              },
              statusMessage: `BufferPlus ${ready.version} downloaded and verified. Restart to update.`,
            });
          } catch (desktopErr) {
            const msg =
              desktopErr instanceof Error ? desktopErr.message : 'Desktop update failed.';
            if (msg.includes('UPDATE_PUBKEY_NOT_CONFIGURED')) {
              return this.patch({
                status: 'available',
                toastVisible: manual || selection.shouldNotify,
                statusMessage: `Update ${candidate.displayVersion} is available on GitHub Releases (manual installer needed for unsigned preview builds).`,
                recoveryActionUrl: candidate.htmlUrl || GITHUB_RELEASES_PAGE_URL,
              });
            }
            return this.patch({
              status: 'error',
              error: msg,
              recoveryActionUrl: candidate.htmlUrl || GITHUB_RELEASES_PAGE_URL,
              toastVisible: manual,
              statusMessage: 'Could not verify desktop update.',
            });
          }
        }

        // Fallback when signed updater manifest isn't present on an older/preview release
        return this.patch({
          status: 'available',
          toastVisible: manual || selection.shouldNotify,
          statusMessage: `BufferPlus ${candidate.displayVersion} is available on GitHub Releases.`,
          recoveryActionUrl: candidate.htmlUrl || GITHUB_RELEASES_PAGE_URL,
        });
      }

      if (this.state.platform === 'android') {
        return this.patch({
          status: 'available',
          toastVisible: manual || selection.shouldNotify,
          statusMessage: `BufferPlus ${candidate.displayVersion} is ready to download.`,
        });
      }

      return this.patch({
        status: 'available',
        toastVisible: false,
        statusMessage: `New release ${candidate.displayVersion} is available for desktop & Android.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not check for updates right now.';
      return this.patch({
        status: 'error',
        error: manual
          ? `${msg} Check your internet connection or view releases on GitHub.`
          : null,
        statusMessage: manual ? 'Update check failed.' : null,
        recoveryActionUrl: GITHUB_RELEASES_PAGE_URL,
      });
    }
  }

  public async startAndroidUpdateDownload(): Promise<void> {
    const candidate = this.state.latestRelease;
    if (!candidate || !candidate.downloadUrl) {
      this.patch({
        status: 'error',
        error: 'No compatible Android APK asset was found for this release.',
        recoveryActionUrl: candidate?.htmlUrl || GITHUB_RELEASES_PAGE_URL,
      });
      return;
    }

    if (!isTrustedReleaseUrl(candidate.downloadUrl)) {
      this.patch({
        status: 'error',
        error: 'Blocked untrusted APK download URL.',
        recoveryActionUrl: GITHUB_RELEASES_PAGE_URL,
      });
      return;
    }

    this.patch({
      status: 'downloading',
      error: null,
      permissionRationaleOpen: false,
      recoveryActionUrl: candidate.htmlUrl || GITHUB_RELEASES_PAGE_URL,
      statusMessage: `Downloading BufferPlus ${candidate.displayVersion}…`,
      downloadProgress: {
        downloadedBytes: 0,
        totalBytes: candidate.assetSize || null,
        percent: 0,
      },
      toastVisible: true,
    });

    try {
      const downloaded = await this.adapter.downloadAndroidApk({
        url: candidate.downloadUrl,
        expectedSha256: candidate.expectedSha256 || undefined,
        version: candidate.displayVersion,
      });

      this.patch({
        status: 'verifying',
        downloadedApkPath: downloaded.filePath,
        downloadedApkSha256: downloaded.sha256,
        downloadProgress: {
          downloadedBytes: candidate.assetSize || this.state.downloadProgress.downloadedBytes,
          totalBytes: candidate.assetSize || null,
          percent: 100,
        },
        statusMessage: downloaded.signingVerified
          ? 'Verified APK signature & SHA-256 checksum.'
          : 'Verified APK package identity.',
      });

      const canInstall = await this.adapter.canAndroidInstallPackages();
      this.patch({ canInstallPackages: canInstall });

      if (!canInstall) {
        this.patch({
          status: 'permission-required',
          permissionRationaleOpen: true,
          toastVisible: true,
          statusMessage:
            'Allow BufferPlus to install app updates in Android Settings to continue.',
        });
        return;
      }

      await this.launchAndroidApkInstall(downloaded.filePath, candidate.htmlUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'APK download failed.';
      if (msg.toLowerCase().includes('cancelled')) {
        this.patch({
          status: 'available',
          error: null,
          statusMessage: 'Update download cancelled.',
          downloadProgress: { downloadedBytes: 0, totalBytes: null, percent: null },
        });
        return;
      }
      this.patch({
        status: 'error',
        error: msg,
        recoveryActionUrl: candidate.htmlUrl || GITHUB_RELEASES_PAGE_URL,
        statusMessage: 'Android update download could not be completed.',
      });
    }
  }

  public async cancelAndroidDownload(): Promise<void> {
    await this.adapter.cancelAndroidApkDownload();
    this.patch({
      status: 'available',
      error: null,
      statusMessage: 'Update download cancelled.',
      downloadProgress: { downloadedBytes: 0, totalBytes: null, percent: null },
    });
  }

  public async grantAndroidInstallPermissionAndInstall(): Promise<void> {
    const candidate = this.state.latestRelease;
    const allowed = await this.adapter.requestAndroidInstallPermission();
    this.patch({
      canInstallPackages: allowed,
      permissionRationaleOpen: !allowed,
    });

    if (!allowed) {
      this.patch({
        status: 'permission-required',
        error:
          'Install permission was not granted yet. Allow unknown app installs for BufferPlus or open the release manually.',
        recoveryActionUrl: candidate?.htmlUrl || GITHUB_RELEASES_PAGE_URL,
      });
      return;
    }

    if (this.state.downloadedApkPath) {
      await this.launchAndroidApkInstall(this.state.downloadedApkPath, candidate?.htmlUrl);
    }
  }

  private async launchAndroidApkInstall(filePath: string, releaseUrl?: string): Promise<void> {
    this.patch({
      status: 'installing',
      permissionRationaleOpen: false,
      error: null,
      statusMessage: 'Launching Android installer…',
    });

    try {
      const res = await this.adapter.installAndroidApk(filePath);
      if (res.status === 'cancelled') {
        this.patch({
          status: 'available',
          error: null,
          statusMessage:
            'Installation cancelled. Your verified APK remains ready when you want to install.',
        });
        return;
      }

      const info = await this.adapter.getAndroidInstalledAppInfo();
      this.patch({
        installedVersion: info?.versionName || this.state.installedVersion,
        installedBuildCode:
          typeof info?.versionCode === 'number'
            ? info.versionCode
            : this.state.installedBuildCode,
        status: res.status === 'installed' ? 'up-to-date' : 'available',
        updateAvailable: res.status !== 'installed',
        toastVisible: res.status !== 'installed',
        statusMessage:
          res.status === 'installed'
            ? `BufferPlus updated to ${info?.versionName || 'latest version'}.`
            : 'Installer opened. Follow Android prompts to complete the update.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Android installer could not launch.';
      this.patch({
        status: 'error',
        error: msg,
        recoveryActionUrl: releaseUrl || GITHUB_RELEASES_PAGE_URL,
        statusMessage: 'Manual APK installation may be required on this device.',
      });
    }
  }

  public async restartDesktopToUpdate(): Promise<void> {
    this.patch({
      status: 'installing',
      error: null,
      statusMessage: 'Applying verified update and restarting BufferPlus…',
    });
    try {
      await this.adapter.installDesktopUpdateAndRestart();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not apply desktop update.';
      this.patch({
        status: 'error',
        error: msg,
        recoveryActionUrl: this.state.latestRelease?.htmlUrl || GITHUB_RELEASES_PAGE_URL,
        statusMessage: 'Update installation failed.',
      });
    }
  }

  public restartLaterDesktop(): void {
    this.patch({
      toastVisible: false,
      status: 'ready-to-restart',
      statusMessage: `Version ${this.state.preparedDesktopVersion || ''} stays ready in Settings → About.`,
    });
  }

  public dismissUpdateNotice(): void {
    const ver =
      this.state.latestRelease?.displayVersion ||
      this.state.latestRelease?.tagName ||
      this.state.preparedDesktopVersion;
    if (ver) {
      this.adapter.storage.setItem(STORAGE_KEYS.dismissedUpdateVersion, ver);
    }
    this.patch({ toastVisible: false });
  }
}

export const sharedAppUpdater = new AppUpdaterController();

export function useAppUpdater() {
  const [state, setState] = useState<AppUpdaterState>(() => sharedAppUpdater.getState());

  useEffect(() => {
    const unsub = sharedAppUpdater.subscribe(setState);
    sharedAppUpdater.initialize();
    return unsub;
  }, []);

  return {
    state,
    checkForUpdates: (manual = true) => sharedAppUpdater.checkForUpdates({ manual }),
    setChannel: (ch: ReleaseChannel) => sharedAppUpdater.setChannel(ch),
    setAutoCheck: (enabled: boolean) => sharedAppUpdater.setAutoCheck(enabled),
    startAndroidDownload: () => sharedAppUpdater.startAndroidUpdateDownload(),
    cancelAndroidDownload: () => sharedAppUpdater.cancelAndroidDownload(),
    grantAndroidPermission: () => sharedAppUpdater.grantAndroidInstallPermissionAndInstall(),
    restartDesktopToUpdate: () => sharedAppUpdater.restartDesktopToUpdate(),
    restartLaterDesktop: () => sharedAppUpdater.restartLaterDesktop(),
    dismissNotice: () => sharedAppUpdater.dismissUpdateNotice(),
  };
}
