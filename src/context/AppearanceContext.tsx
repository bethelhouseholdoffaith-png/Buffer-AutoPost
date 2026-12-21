import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppearanceSettings, BuiltinWallpaperId } from '../types';
import {
  DEFAULT_APPEARANCE_SETTINGS,
  getBuiltinWallpaperPath,
  toStudioTheme,
} from '../styles/appearanceTheme';
import {
  compressWallpaperImage,
  deleteCachedWallpaper,
  getCachedWallpaper,
  putCachedWallpaper,
} from '../utils/wallpaperCache';
import {
  deleteCustomWallpaperApi,
  fetchCustomWallpaperBlob,
  saveCloudPreferences,
  uploadCustomWallpaper,
} from '../services/studioApi';

interface AppearanceContextValue {
  appearance: AppearanceSettings;
  savedAppearance: AppearanceSettings;
  isPreviewing: boolean;
  isLight: boolean;
  effectiveReduceMotion: boolean;
  resolvedWallpaperUrl: string;
  isWallpaperSyncing: boolean;
  setPreviewAppearance: (next: AppearanceSettings | null) => void;
  setSavedAppearance: (next: AppearanceSettings) => void;
  commitAppearance: (next: AppearanceSettings) => Promise<void>;
  uploadWallpaperFile: (file: File) => Promise<{
    success: boolean;
    error?: string;
    appearance?: AppearanceSettings;
  }>;
  removeCustomWallpaper: () => Promise<{
    success: boolean;
    error?: string;
    appearance?: AppearanceSettings;
  }>;
  selectBuiltinWallpaper: (builtinId: BuiltinWallpaperId) => AppearanceSettings;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    throw new Error('useAppearance must be used inside AppearanceProvider');
  }
  return ctx;
}

function applyAppearanceToCssTokens(cfg: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isLight = cfg.appearanceMode === 'light';
  const isBlack = cfg.appearanceMode === 'black';
  const glassEnabled = cfg.enableLiquidGlass;

  root.classList.toggle('dark', !isLight);
  root.classList.toggle('light-appearance', isLight);
  root.classList.toggle('reduce-motion', cfg.reduceMotion);

  const blurPx = glassEnabled
    ? Math.max(8, Math.round(cfg.blur * 0.9 + (cfg.glassIntensity / 100) * 6))
    : 0;
  const frostedBlurPx = glassEnabled ? Math.max(16, Math.round(blurPx * 1.1)) : 0;
  const translucentBlurPx = glassEnabled ? Math.max(14, Math.round(blurPx * 1.05)) : 0;
  const satPct = glassEnabled ? Math.round(cfg.saturation) : 100;
  const frostedSatPct = glassEnabled ? Math.max(145, Math.round(satPct * 0.96)) : 100;

  // Higher transparency reveals more photographic wallpaper while maintaining crisp legibility
  const t = Math.max(0, Math.min(1, cfg.transparency / 100));
  const liquidAlpha = isLight ? 0.62 - t * 0.34 : 0.22 - t * 0.13;
  const liquidElevatedAlpha = isLight ? 0.74 - t * 0.3 : 0.3 - t * 0.15;
  const frostedAlpha = isLight ? 0.78 - t * 0.32 : isBlack ? 0.62 - t * 0.32 : 0.56 - t * 0.29;
  const translucentAlpha = isLight ? 0.7 - t * 0.32 : isBlack ? 0.54 - t * 0.3 : 0.48 - t * 0.27;

  const borderStrength = Math.max(0, Math.min(1, cfg.borderIntensity / 100));
  const topEdge = isLight ? 0.76 + borderStrength * 0.22 : 0.2 + borderStrength * 0.24;
  const bottomEdge = isLight ? 0.08 + borderStrength * 0.08 : 0.06 + borderStrength * 0.08;
  const baseBorder = isLight ? 0.32 + borderStrength * 0.28 : 0.1 + borderStrength * 0.12;

  const radiusPx = Math.max(8, Math.min(30, cfg.cornerRoundness));
  const motionScale = cfg.reduceMotion ? 0 : Math.max(0.2, cfg.animationIntensity / 100);
  const speedScale = Math.max(0.5, Math.min(2.0, (cfg.animationSpeed ?? 100) / 100));
  const shadowStrength = Math.max(0, Math.min(1, (cfg.shadowIntensity ?? 72) / 100));
  const highlightStrength = Math.max(0, Math.min(1, (cfg.highlightIntensity ?? 76) / 100));
  const scrimOpacity = Math.max(0.04, Math.min(0.85, cfg.wallpaper.overlayDarkness / 100));
  const refractionAmt = glassEnabled ? (cfg.refractionIntensity / 100) * 0.3 : 0;

  if (!glassEnabled) {
    if (isLight) {
      root.style.setProperty('--bg-wallpaper', '#f2f3f5');
      root.style.setProperty('--glass-tint', '#ffffff');
      root.style.setProperty('--glass-tint-elevated', '#f7f8fa');
      root.style.setProperty('--frosted-bg', '#ffffff');
      root.style.setProperty('--translucent-bg', '#f5f6f8');
      root.style.setProperty('--solid-bg', '#ffffff');
      root.style.setProperty('--solid-bg-elevated', '#f5f6f8');
      root.style.setProperty('--glass-border', 'rgba(15, 23, 42, 0.1)');
      root.style.setProperty('--glass-border-top', 'rgba(15, 23, 42, 0.1)');
      root.style.setProperty('--glass-border-bottom', 'rgba(15, 23, 42, 0.1)');
      root.style.setProperty('--frosted-border', 'rgba(15, 23, 42, 0.09)');
      root.style.setProperty('--frosted-border-top', 'rgba(15, 23, 42, 0.09)');
      root.style.setProperty('--translucent-border', 'rgba(15, 23, 42, 0.09)');
      root.style.setProperty('--glass-shadow', '0 8px 24px rgba(15, 23, 42, 0.08)');
      root.style.setProperty('--frosted-shadow', '0 2px 12px rgba(15, 23, 42, 0.05)');
      root.style.setProperty('--translucent-shadow', '0 4px 16px rgba(15, 23, 42, 0.06)');
    } else if (isBlack) {
      root.style.setProperty('--bg-wallpaper', '#000000');
      root.style.setProperty('--glass-tint', '#111214');
      root.style.setProperty('--glass-tint-elevated', '#16171a');
      root.style.setProperty('--frosted-bg', '#0e0f12');
      root.style.setProperty('--translucent-bg', '#0a0b0d');
      root.style.setProperty('--solid-bg', '#0b0c0e');
      root.style.setProperty('--solid-bg-elevated', '#131418');
      root.style.setProperty('--glass-border', 'rgba(255, 255, 255, 0.11)');
      root.style.setProperty('--glass-border-top', 'rgba(255, 255, 255, 0.16)');
      root.style.setProperty('--glass-border-bottom', 'rgba(255, 255, 255, 0.08)');
      root.style.setProperty('--frosted-border', 'rgba(255, 255, 255, 0.09)');
      root.style.setProperty('--frosted-border-top', 'rgba(255, 255, 255, 0.14)');
      root.style.setProperty('--translucent-border', 'rgba(255, 255, 255, 0.09)');
      root.style.setProperty('--glass-shadow', '0 14px 36px rgba(0, 0, 0, 0.58)');
      root.style.setProperty('--frosted-shadow', '0 8px 24px rgba(0, 0, 0, 0.48)');
      root.style.setProperty('--translucent-shadow', '0 10px 28px rgba(0, 0, 0, 0.52)');
    } else {
      root.style.setProperty('--bg-wallpaper', '#11151d');
      root.style.setProperty('--glass-tint', '#1a202b');
      root.style.setProperty('--glass-tint-elevated', '#202735');
      root.style.setProperty('--frosted-bg', '#161c26');
      root.style.setProperty('--translucent-bg', '#131822');
      root.style.setProperty('--solid-bg', '#141a24');
      root.style.setProperty('--solid-bg-elevated', '#1b2230');
      root.style.setProperty('--glass-border', 'rgba(255, 255, 255, 0.11)');
      root.style.setProperty('--glass-border-top', 'rgba(255, 255, 255, 0.16)');
      root.style.setProperty('--glass-border-bottom', 'rgba(255, 255, 255, 0.08)');
      root.style.setProperty('--frosted-border', 'rgba(255, 255, 255, 0.1)');
      root.style.setProperty('--frosted-border-top', 'rgba(255, 255, 255, 0.14)');
      root.style.setProperty('--translucent-border', 'rgba(255, 255, 255, 0.1)');
      root.style.setProperty('--glass-shadow', '0 12px 32px rgba(0, 0, 0, 0.4)');
      root.style.setProperty('--frosted-shadow', '0 6px 20px rgba(0, 0, 0, 0.28)');
      root.style.setProperty('--translucent-shadow', '0 8px 24px rgba(0, 0, 0, 0.34)');
    }
  } else if (isLight) {
    root.style.setProperty('--bg-wallpaper', '#e9eff7');
    root.style.setProperty('--glass-tint', `rgba(255, 255, 255, ${Math.max(0.28, liquidAlpha).toFixed(3)})`);
    root.style.setProperty('--glass-tint-elevated', `rgba(255, 255, 255, ${Math.max(0.4, liquidElevatedAlpha).toFixed(3)})`);
    root.style.setProperty('--frosted-bg', `rgba(255, 255, 255, ${Math.max(0.44, frostedAlpha).toFixed(3)})`);
    root.style.setProperty('--translucent-bg', `rgba(248, 251, 255, ${Math.max(0.38, translucentAlpha).toFixed(3)})`);
    root.style.setProperty('--solid-bg', '#ffffff');
    root.style.setProperty('--solid-bg-elevated', '#f5f6f8');
    root.style.setProperty('--glass-border', `rgba(255, 255, 255, ${Math.min(0.92, 0.55 + borderStrength * 0.35).toFixed(3)})`);
    root.style.setProperty('--glass-border-top', `rgba(255, 255, 255, ${topEdge.toFixed(3)})`);
    root.style.setProperty('--glass-border-bottom', `rgba(15, 23, 42, ${bottomEdge.toFixed(3)})`);
    root.style.setProperty('--frosted-border', `rgba(255, 255, 255, ${(0.52 + borderStrength * 0.3).toFixed(3)})`);
    root.style.setProperty('--frosted-border-top', `rgba(255, 255, 255, ${(0.82 + borderStrength * 0.16).toFixed(3)})`);
    root.style.setProperty('--translucent-border', `rgba(255, 255, 255, ${(0.48 + borderStrength * 0.28).toFixed(3)})`);
    root.style.setProperty(
      '--glass-shadow',
      '0 20px 52px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.96), inset 0 -1px 0 rgba(15, 23, 42, 0.05)'
    );
    root.style.setProperty(
      '--frosted-shadow',
      '0 14px 36px rgba(15, 23, 42, 0.11), 0 2px 8px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.92)'
    );
    root.style.setProperty(
      '--translucent-shadow',
      '0 16px 42px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.9)'
    );
  } else {
    const frostedRgb = isBlack ? '12, 14, 20' : '15, 22, 36';
    const translucentRgb = isBlack ? '10, 12, 18' : '12, 18, 30';
    root.style.setProperty('--bg-wallpaper', isBlack ? '#000000' : '#0b1220');
    root.style.setProperty('--glass-tint', `rgba(255, 255, 255, ${Math.max(0.06, liquidAlpha * 0.9).toFixed(3)})`);
    root.style.setProperty('--glass-tint-elevated', `rgba(255, 255, 255, ${Math.max(0.11, liquidElevatedAlpha * 0.85).toFixed(3)})`);
    root.style.setProperty('--frosted-bg', `rgba(${frostedRgb}, ${Math.max(0.24, frostedAlpha).toFixed(3)})`);
    root.style.setProperty('--translucent-bg', `rgba(${translucentRgb}, ${Math.max(0.18, translucentAlpha).toFixed(3)})`);
    root.style.setProperty('--solid-bg', isBlack ? '#0b0c0f' : '#141c2b');
    root.style.setProperty('--solid-bg-elevated', isBlack ? '#13151a' : '#1c2638');
    root.style.setProperty('--glass-border', `rgba(255, 255, 255, ${baseBorder.toFixed(3)})`);
    root.style.setProperty('--glass-border-top', `rgba(255, 255, 255, ${topEdge.toFixed(3)})`);
    root.style.setProperty('--glass-border-bottom', `rgba(255, 255, 255, ${bottomEdge.toFixed(3)})`);
    root.style.setProperty('--frosted-border', `rgba(255, 255, 255, ${(0.1 + borderStrength * 0.1).toFixed(3)})`);
    root.style.setProperty('--frosted-border-top', `rgba(255, 255, 255, ${(0.22 + borderStrength * 0.18).toFixed(3)})`);
    root.style.setProperty('--translucent-border', `rgba(255, 255, 255, ${(0.09 + borderStrength * 0.1).toFixed(3)})`);
    root.style.setProperty(
      '--glass-shadow',
      '0 24px 60px rgba(0, 0, 0, 0.44), 0 4px 14px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(255, 255, 255, 0.05)'
    );
    root.style.setProperty(
      '--frosted-shadow',
      '0 18px 46px rgba(0, 0, 0, 0.36), 0 4px 12px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.2), inset 0 -1px 0 rgba(0, 0, 0, 0.18)'
    );
    root.style.setProperty(
      '--translucent-shadow',
      '0 22px 54px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
    );
  }

  root.style.setProperty('--glass-blur', `${blurPx}px`);
  root.style.setProperty('--glass-saturation', `${satPct}%`);
  root.style.setProperty('--frosted-blur', `${frostedBlurPx}px`);
  root.style.setProperty('--frosted-sat', `${frostedSatPct}%`);
  root.style.setProperty('--translucent-blur', `${translucentBlurPx}px`);
  root.style.setProperty('--translucent-sat', `${Math.max(125, satPct - 15)}%`);
  root.style.setProperty('--glass-radius', `${radiusPx}px`);
  root.style.setProperty('--motion-scale', String(motionScale));
  root.style.setProperty('--motion-speed', String(speedScale));
  root.style.setProperty('--shadow-strength', shadowStrength.toFixed(2));
  root.style.setProperty('--highlight-strength', highlightStrength.toFixed(2));
  root.style.setProperty('--scrim-opacity', scrimOpacity.toFixed(3));
  root.style.setProperty('--glass-refraction', refractionAmt.toFixed(3));
  root.style.setProperty(
    '--refraction-opacity',
    glassEnabled ? (cfg.refractionIntensity / 100).toFixed(2) : '0'
  );
  if (glassEnabled && !isLight) {
    const shA = (0.18 + shadowStrength * 0.36).toFixed(3);
    const hiA = (0.08 + highlightStrength * 0.28).toFixed(3);
    root.style.setProperty(
      '--glass-shadow',
      `0 24px 60px rgba(0, 0, 0, ${shA}), 0 4px 14px rgba(0, 0, 0, ${(shadowStrength * 0.34).toFixed(3)}), inset 0 1px 0 rgba(255, 255, 255, ${hiA}), inset 0 -1px 0 rgba(255, 255, 255, 0.05)`
    );
    root.style.setProperty(
      '--frosted-shadow',
      `0 18px 46px rgba(0, 0, 0, ${(0.14 + shadowStrength * 0.3).toFixed(3)}), 0 4px 12px rgba(0, 0, 0, ${(shadowStrength * 0.26).toFixed(3)}), inset 0 1px 0 rgba(255, 255, 255, ${(0.06 + highlightStrength * 0.22).toFixed(3)}), inset 0 -1px 0 rgba(0, 0, 0, 0.16)`
    );
  }
}

interface AppearanceProviderProps {
  userId?: string | null;
  initialAppearance?: AppearanceSettings;
  children: React.ReactNode;
}

export const AppearanceProvider: React.FC<AppearanceProviderProps> = ({
  userId,
  initialAppearance,
  children,
}) => {
  const [savedAppearance, setSavedAppearanceState] = useState<AppearanceSettings>(
    initialAppearance || DEFAULT_APPEARANCE_SETTINGS
  );
  const [previewAppearance, setPreviewAppearance] = useState<AppearanceSettings | null>(null);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string | null>(null);
  const [isWallpaperSyncing, setIsWallpaperSyncing] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  // Sync savedAppearance when authenticated user loads or updates from server
  useEffect(() => {
    if (initialAppearance) {
      setSavedAppearanceState(initialAppearance);
    } else if (!userId) {
      setSavedAppearanceState(DEFAULT_APPEARANCE_SETTINGS);
    }
  }, [userId, initialAppearance]);

  const activeAppearance = previewAppearance || savedAppearance;

  const [osReduceMotion, setOsReduceMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setOsReduceMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  const effectiveReduceMotion = activeAppearance.reduceMotion || osReduceMotion;

  // Apply live CSS variables on every appearance change (preview or saved)
  useEffect(() => {
    applyAppearanceToCssTokens({
      ...activeAppearance,
      reduceMotion: effectiveReduceMotion,
    });
  }, [activeAppearance, effectiveReduceMotion]);

  const replaceObjectUrl = useCallback((nextBlob?: Blob | null) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (nextBlob) {
      const url = URL.createObjectURL(nextBlob);
      objectUrlRef.current = url;
      setCustomWallpaperUrl(url);
    } else {
      setCustomWallpaperUrl(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Synchronize custom wallpaper between IndexedDB and Turso backend when user signs in or version changes
  const customVersion = activeAppearance.wallpaper.customVersion;
  const sourceType = activeAppearance.wallpaper.sourceType;

  useEffect(() => {
    let cancelled = false;

    async function syncCustomWallpaper() {
      if (!userId || sourceType !== 'custom' || !customVersion) {
        replaceObjectUrl(null);
        return;
      }

      setIsWallpaperSyncing(true);
      try {
        const cached = await getCachedWallpaper(userId);
        if (cancelled) return;

        if (cached && cached.version === customVersion && cached.blob) {
          replaceObjectUrl(cached.blob);
          setIsWallpaperSyncing(false);
          return;
        }

        // Cache miss or stale cloud version: download from Turso endpoint using conditional ETag
        const cloud = await fetchCustomWallpaperBlob(cached?.version || null);
        if (cancelled) return;

        if (cloud.notModified && cached?.blob) {
          replaceObjectUrl(cached.blob);
        } else if (cloud.status === 200 && cloud.blob) {
          const versionToStore = cloud.version || customVersion;
          await putCachedWallpaper({
            userId,
            version: versionToStore,
            mimeType: cloud.mimeType || cloud.blob.type || 'image/webp',
            blob: cloud.blob,
            updatedAt: Date.now(),
          });
          if (!cancelled) {
            replaceObjectUrl(cloud.blob);
          }
        } else if (cached?.blob) {
          // Offline or transient network error fallback to last cached wallpaper
          replaceObjectUrl(cached.blob);
        } else {
          replaceObjectUrl(null);
        }
      } catch {
        // Fallback silently to cached or built-in wallpaper
        try {
          const cached = await getCachedWallpaper(userId);
          if (!cancelled && cached?.blob) {
            replaceObjectUrl(cached.blob);
          }
        } catch {
          // ignore
        }
      } finally {
        if (!cancelled) setIsWallpaperSyncing(false);
      }
    }

    syncCustomWallpaper();
    return () => {
      cancelled = true;
    };
  }, [userId, sourceType, customVersion, replaceObjectUrl]);

  const setSavedAppearance = useCallback((next: AppearanceSettings) => {
    setSavedAppearanceState(next);
  }, []);

  const commitAppearance = useCallback(async (next: AppearanceSettings) => {
    setSavedAppearanceState(next);
    setPreviewAppearance(null);
    await saveCloudPreferences({
      theme: toStudioTheme(next.appearanceMode),
      liquidGlass: next.enableLiquidGlass,
      appearance: next,
    });
  }, []);

  const uploadWallpaperFile = useCallback(
    async (file: File) => {
      if (!userId) {
        return { success: false, error: 'Sign in required to save a custom wallpaper.' };
      }
      try {
        const compressed = await compressWallpaperImage(file);
        const uploaded = await uploadCustomWallpaper(
          compressed.blob,
          compressed.mimeType === 'image/png'
            ? 'wallpaper.png'
            : compressed.mimeType === 'image/jpeg'
            ? 'wallpaper.jpg'
            : 'wallpaper.webp'
        );
        if (!uploaded.success || !uploaded.version) {
          return { success: false, error: uploaded.error || 'Could not upload wallpaper.' };
        }

        await putCachedWallpaper({
          userId,
          version: uploaded.version,
          mimeType: compressed.mimeType,
          blob: compressed.blob,
          updatedAt: Date.now(),
        });
        replaceObjectUrl(compressed.blob);

        const nextAppearance: AppearanceSettings = uploaded.appearance || {
          ...activeAppearance,
          wallpaper: {
            ...activeAppearance.wallpaper,
            sourceType: 'custom',
            customVersion: uploaded.version,
            customMimeType: compressed.mimeType,
            customSizeBytes: uploaded.sizeBytes || compressed.blob.size,
          },
        };
        setSavedAppearanceState(nextAppearance);
        setPreviewAppearance(null);
        return { success: true, appearance: nextAppearance };
      } catch (err: any) {
        return {
          success: false,
          error: err?.message || 'Could not process that wallpaper image.',
        };
      }
    },
    [userId, activeAppearance, replaceObjectUrl]
  );

  const removeCustomWallpaper = useCallback(async () => {
    if (!userId) {
      return { success: false, error: 'Sign in required.' };
    }
    const res = await deleteCustomWallpaperApi();
    if (!res.success) {
      return { success: false, error: res.error || 'Could not remove custom wallpaper.' };
    }
    await deleteCachedWallpaper(userId);
    replaceObjectUrl(null);
    const nextAppearance: AppearanceSettings = res.appearance || {
      ...activeAppearance,
      wallpaper: {
        ...activeAppearance.wallpaper,
        sourceType: 'builtin',
        customVersion: null,
        customMimeType: null,
        customSizeBytes: null,
      },
    };
    setSavedAppearanceState(nextAppearance);
    setPreviewAppearance(null);
    return { success: true, appearance: nextAppearance };
  }, [userId, activeAppearance, replaceObjectUrl]);

  const selectBuiltinWallpaper = useCallback(
    (builtinId: BuiltinWallpaperId): AppearanceSettings => {
      return {
        ...activeAppearance,
        wallpaper: {
          ...activeAppearance.wallpaper,
          sourceType: 'builtin',
          builtinId,
        },
      };
    },
    [activeAppearance]
  );

  const resolvedWallpaperUrl = useMemo(() => {
    if (activeAppearance.wallpaper.sourceType === 'custom' && customWallpaperUrl) {
      return customWallpaperUrl;
    }
    return getBuiltinWallpaperPath(activeAppearance.wallpaper.builtinId);
  }, [activeAppearance.wallpaper.sourceType, activeAppearance.wallpaper.builtinId, customWallpaperUrl]);

  const value = useMemo<AppearanceContextValue>(
    () => ({
      appearance: activeAppearance,
      savedAppearance,
      isPreviewing: previewAppearance !== null,
      isLight: activeAppearance.appearanceMode === 'light',
      effectiveReduceMotion,
      resolvedWallpaperUrl,
      isWallpaperSyncing,
      setPreviewAppearance,
      setSavedAppearance,
      commitAppearance,
      uploadWallpaperFile,
      removeCustomWallpaper,
      selectBuiltinWallpaper,
    }),
    [
      activeAppearance,
      savedAppearance,
      previewAppearance,
      effectiveReduceMotion,
      resolvedWallpaperUrl,
      isWallpaperSyncing,
      setSavedAppearance,
      commitAppearance,
      uploadWallpaperFile,
      removeCustomWallpaper,
      selectBuiltinWallpaper,
    ]
  );

  const refractionScale =
    activeAppearance.enableLiquidGlass && !activeAppearance.reduceMotion
      ? Math.max(0, Math.min(7, Math.round((activeAppearance.refractionIntensity / 100) * 6)))
      : 0;

  return (
    <AppearanceContext.Provider value={value}>
      {/* Single shared SVG filter for progressive Chromium Liquid Glass refraction */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="0"
        height="0"
        aria-hidden="true"
        className="fixed w-0 h-0 pointer-events-none"
      >
        <defs>
          <filter id="glass-refraction" x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.014"
              numOctaves="2"
              seed="8"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale={refractionScale}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>
      <WallpaperBackdrop />
      <div className="relative z-10 min-h-screen w-full">{children}</div>
    </AppearanceContext.Provider>
  );
};

export const WallpaperBackdrop: React.FC = () => {
  const { appearance, resolvedWallpaperUrl, isLight } = useAppearance();
  const wp = appearance.wallpaper;

  // Monochrome preset lowers wallpaper prominence cleanly for crisp legibility
  const showWallpaperPhoto = appearance.enableLiquidGlass || appearance.preset !== 'monochrome';
  const scaleFactor = Math.max(100, Math.min(200, wp.scale)) / 100;
  const brightnessPct = Math.max(40, Math.min(130, wp.brightness));
  const objectFit = wp.fit === 'contain' ? 'contain' : wp.fit === 'fill' ? 'fill' : 'cover';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none transition-colors duration-500"
      style={{
        backgroundColor: 'var(--bg-wallpaper)',
      }}
    >
      {showWallpaperPhoto && resolvedWallpaperUrl && (
        <img
          src={resolvedWallpaperUrl}
          alt=""
          draggable={false}
          className="w-full h-full transition-[filter,transform,object-position] duration-300"
          style={{
            objectFit,
            objectPosition: `${wp.positionX}% ${wp.positionY}%`,
            transform: `scale(${scaleFactor})`,
            transformOrigin: `${wp.positionX}% ${wp.positionY}%`,
            filter: `brightness(${brightnessPct}%)`,
          }}
        />
      )}

      {/* Subtle atmospheric contrast scrim calibrated to theme polarity */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: isLight
            ? `linear-gradient(180deg, rgba(240, 245, 252, ${(wp.overlayDarkness / 100) * 0.56}) 0%, rgba(232, 238, 248, ${Math.min(0.75, (wp.overlayDarkness / 100) * 0.72)}) 100%)`
            : `radial-gradient(circle at 50% 20%, rgba(8, 14, 26, ${(wp.overlayDarkness / 100) * 0.42}) 0%, rgba(6, 10, 18, ${Math.min(0.78, (wp.overlayDarkness / 100) * 0.92)}) 100%)`,
        }}
      />
    </div>
  );
};
