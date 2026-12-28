import { AppRuntimePlatform } from '../config/releaseConfig';
import { isNativeCapacitor } from './capacitor';
import { Capacitor } from '@capacitor/core';

export function isTauriDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  };
  return Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__);
}

export function isAndroidNativeApp(): boolean {
  if (!isNativeCapacitor()) return false;
  try {
    return Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function detectRuntimePlatform(): AppRuntimePlatform {
  if (isTauriDesktop()) return 'windows-desktop';
  if (isAndroidNativeApp()) return 'android';
  return 'web';
}

export function formatRuntimePlatformLabel(platform: AppRuntimePlatform): string {
  switch (platform) {
    case 'windows-desktop':
      return 'Windows Desktop (x64)';
    case 'android':
      return 'Android App';
    default:
      return 'Web / PWA';
  }
}
