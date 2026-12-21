import { useCallback, useEffect, useMemo, useState } from 'react';
import { detectPwaEnvironment, type PwaGuide } from '../utils/pwaDetect';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches);
  const iosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
  return Boolean(mediaStandalone || iosStandalone);
}

export interface UsePWAInstallResult {
  isInstalled: boolean;
  canPromptNatively: boolean;
  guide: PwaGuide;
  promptOutcome: 'idle' | 'accepted' | 'dismissed';
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  resetOutcome: () => void;
}

export function usePWAInstall(): UsePWAInstallResult {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [promptOutcome, setPromptOutcome] = useState<'idle' | 'accepted' | 'dismissed'>('idle');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setPromptOutcome('idle');
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setPromptOutcome('accepted');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    let mediaQuery: MediaQueryList | null = null;
    const handleDisplayModeChange = () => {
      setIsInstalled(checkIsStandalone());
    };

    if (typeof window.matchMedia === 'function') {
      mediaQuery = window.matchMedia('(display-mode: standalone)');
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleDisplayModeChange);
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      }
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setPromptOutcome('accepted');
        setIsInstalled(true);
        return 'accepted';
      }
      setPromptOutcome('dismissed');
      return 'dismissed';
    } catch {
      setPromptOutcome('dismissed');
      return 'dismissed';
    }
  }, [deferredPrompt]);

  const resetOutcome = useCallback(() => {
    setPromptOutcome('idle');
  }, []);

  const guide = useMemo(() => {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    return detectPwaEnvironment({
      userAgent: nav?.userAgent || '',
      platform: nav?.platform || '',
      maxTouchPoints: nav?.maxTouchPoints || 0,
      isStandalone: isInstalled,
      hasBeforeInstallPrompt: Boolean(deferredPrompt),
    });
  }, [isInstalled, deferredPrompt]);

  return {
    isInstalled,
    canPromptNatively: Boolean(deferredPrompt),
    guide,
    promptOutcome,
    promptInstall,
    resetOutcome,
  };
}
