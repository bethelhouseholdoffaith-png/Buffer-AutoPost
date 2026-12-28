import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { isAndroidNativeApp, isTauriDesktop } from '../utils/runtimePlatform';

export interface DesktopAppInfo {
  appName: string;
  version: string;
  identifier: string;
  platform: string;
  os: string;
  arch: string;
  defaultChannel: string;
  signedUpdatesConfigured: boolean;
}

export interface DesktopUpdateMetadata {
  version: string;
  currentVersion: string;
  body?: string | null;
  date?: string | null;
  downloadUrl: string;
  isSigned: boolean;
}

export interface DesktopDownloadProgressEvent {
  version: string;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

export interface DesktopUpdateReadyEvent {
  version: string;
  notes?: string | null;
  pubDate?: string | null;
}

export interface PickedDesktopMediaFile {
  name: string;
  mimeType: string;
  size: number;
  bytes: number[];
}

export interface AndroidInstalledAppInfo {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  signingCertSha256: string;
  canRequestPackageInstalls: boolean;
}

export interface AndroidDownloadProgressEvent {
  version: string;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
}

export interface AndroidDownloadedApkResult {
  filePath: string;
  sha256: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  signingVerified: boolean;
}

export interface AndroidInstallResult {
  status: 'installed' | 'cancelled' | 'dispatched';
}

interface AppUpdaterCapacitorPlugin {
  getInstalledAppInfo(): Promise<AndroidInstalledAppInfo>;
  canInstallPackages(): Promise<{ allowed: boolean }>;
  requestInstallPermission(): Promise<{ allowed: boolean }>;
  downloadApk(options: {
    url: string;
    expectedSha256?: string;
    version?: string;
  }): Promise<AndroidDownloadedApkResult>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  installApk(options?: { filePath?: string }): Promise<AndroidInstallResult>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: AndroidDownloadProgressEvent) => void
  ): Promise<PluginListenerHandle>;
}

const AndroidAppUpdater = registerPlugin<AppUpdaterCapacitorPlugin>('AppUpdater');

export async function getDesktopAppInfoNative(): Promise<DesktopAppInfo | null> {
  if (!isTauriDesktop()) return null;
  return invoke<DesktopAppInfo>('get_desktop_app_info');
}

export async function getPreparedDesktopUpdateNative(): Promise<DesktopUpdateReadyEvent | null> {
  if (!isTauriDesktop()) return null;
  return invoke<DesktopUpdateReadyEvent | null>('get_prepared_desktop_update');
}

export async function checkDesktopUpdateNative(
  manifestUrl: string
): Promise<DesktopUpdateMetadata | null> {
  if (!isTauriDesktop()) return null;
  return invoke<DesktopUpdateMetadata | null>('check_desktop_update', { manifestUrl });
}

export async function downloadAndPrepareDesktopUpdateNative(
  manifestUrl?: string
): Promise<DesktopUpdateReadyEvent> {
  return invoke<DesktopUpdateReadyEvent>('download_and_prepare_desktop_update', {
    manifestUrl: manifestUrl || null,
  });
}

export async function installDesktopUpdateAndRestartNative(): Promise<void> {
  return invoke<void>('install_desktop_update_and_restart');
}

export async function sendDesktopNotificationNative(
  title: string,
  body: string
): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    await invoke<void>('send_desktop_notification', { title, body });
  } catch {
    // Non-blocking notification failure should not disrupt workflows
  }
}

export async function pickDesktopMediaFileNative(): Promise<File | null> {
  if (!isTauriDesktop()) return null;
  const picked = await invoke<PickedDesktopMediaFile | null>('pick_media_file');
  if (!picked) return null;
  const bytes = new Uint8Array(picked.bytes);
  return new File([bytes], picked.name, { type: picked.mimeType || 'video/mp4' });
}

export async function subscribeDesktopUpdaterEvents(handlers: {
  onProgress?: (event: DesktopDownloadProgressEvent) => void;
  onReady?: (event: DesktopUpdateReadyEvent) => void;
}): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  const unlisteners: UnlistenFn[] = [];
  if (handlers.onProgress) {
    unlisteners.push(
      await listen<DesktopDownloadProgressEvent>('desktop-updater://progress', (evt) => {
        handlers.onProgress?.(evt.payload);
      })
    );
  }
  if (handlers.onReady) {
    unlisteners.push(
      await listen<DesktopUpdateReadyEvent>('desktop-updater://ready', (evt) => {
        handlers.onReady?.(evt.payload);
      })
    );
  }
  return () => {
    for (const unlisten of unlisteners) {
      try {
        unlisten();
      } catch {
        // ignore unlisten failure
      }
    }
  };
}

export async function getAndroidInstalledAppInfoNative(): Promise<AndroidInstalledAppInfo | null> {
  if (!isAndroidNativeApp() || !Capacitor.isPluginAvailable('AppUpdater')) return null;
  return AndroidAppUpdater.getInstalledAppInfo();
}

export async function canAndroidInstallPackagesNative(): Promise<boolean> {
  if (!isAndroidNativeApp() || !Capacitor.isPluginAvailable('AppUpdater')) return false;
  const res = await AndroidAppUpdater.canInstallPackages();
  return Boolean(res?.allowed);
}

export async function requestAndroidInstallPermissionNative(): Promise<boolean> {
  if (!isAndroidNativeApp() || !Capacitor.isPluginAvailable('AppUpdater')) return false;
  const res = await AndroidAppUpdater.requestInstallPermission();
  return Boolean(res?.allowed);
}

export async function downloadAndroidApkNative(options: {
  url: string;
  expectedSha256?: string;
  version?: string;
}): Promise<AndroidDownloadedApkResult> {
  return AndroidAppUpdater.downloadApk(options);
}

export async function cancelAndroidApkDownloadNative(): Promise<void> {
  if (!isAndroidNativeApp() || !Capacitor.isPluginAvailable('AppUpdater')) return;
  await AndroidAppUpdater.cancelDownload();
}

export async function installAndroidApkNative(
  filePath?: string
): Promise<AndroidInstallResult> {
  return AndroidAppUpdater.installApk(filePath ? { filePath } : {});
}

export async function subscribeAndroidDownloadProgressNative(
  onProgress: (event: AndroidDownloadProgressEvent) => void
): Promise<() => void> {
  if (!isAndroidNativeApp() || !Capacitor.isPluginAvailable('AppUpdater')) return () => {};
  const handle = await AndroidAppUpdater.addListener('downloadProgress', onProgress);
  return () => {
    handle.remove().catch(() => {
      // ignore listener removal failure
    });
  };
}
