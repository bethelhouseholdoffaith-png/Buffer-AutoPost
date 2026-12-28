import { Capacitor } from '@capacitor/core';

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeOrStandaloneApp(): boolean {
  if (isNativeCapacitor()) return true;
  if (typeof window === 'undefined') return false;
  try {
    const standaloneMatch = window.matchMedia?.('(display-mode: standalone)')?.matches;
    const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    return Boolean(standaloneMatch || iosStandalone);
  } catch {
    return false;
  }
}

export async function syncNativeStatusBar(isLight: boolean): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark });
    await StatusBar.setBackgroundColor({ color: isLight ? '#F5F5F7' : '#0D0E11' });
  } catch {
    // StatusBar plugin may not be available in all test environments
  }
}

export async function initCapacitor(): Promise<void> {
  if (typeof window === 'undefined' || !isNativeCapacitor()) return;

  const platform = Capacitor.getPlatform();
  document.documentElement.classList.add('capacitor-native', `capacitor-${platform}`);

  try {
    await syncNativeStatusBar(false);
  } catch {
    // ignore status bar errors
  }

  try {
    const { Keyboard, KeyboardResize } = await import('@capacitor/keyboard');
    if (platform === 'android' || platform === 'ios') {
      await Keyboard.setResizeMode({ mode: KeyboardResize.Body });
    }
  } catch {
    // ignore keyboard plugin init errors
  }

  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // ignore splash hide errors
  }
}
