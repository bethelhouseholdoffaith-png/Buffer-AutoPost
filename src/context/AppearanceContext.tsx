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
  ensureReadableAccentColor,
  getBuiltinWallpaperPath,
  normalizePresetId,
  pickReadableForeground,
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

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(229, 231, 235, ${alpha.toFixed(3)})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function applyAppearanceToCssTokens(cfg: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const normalizedPreset = normalizePresetId(cfg.preset);
  const isLight = cfg.appearanceMode === 'light';
  const isBlack = cfg.appearanceMode === 'black' || normalizedPreset === 'monochrome';
  const isCustom = normalizedPreset === 'custom';
  const glassEnabled = cfg.enableLiquidGlass && normalizedPreset !== 'monochrome';

  root.classList.toggle('dark', !isLight);
  root.classList.toggle('light-appearance', isLight);
  root.classList.toggle('reduce-motion', cfg.reduceMotion);

  const blurPx = glassEnabled ? Math.max(8, Math.min(24, Math.round(cfg.blur || 14))) : 0;
  const frostedBlurPx = glassEnabled ? Math.max(10, Math.min(26, Math.round(blurPx * 1.1))) : 0;
  const translucentBlurPx = glassEnabled ? Math.max(10, Math.min(24, blurPx)) : 0;
  const satPct = glassEnabled ? Math.max(100, Math.min(150, Math.round(cfg.saturation || 120))) : 100;

  const t = Math.max(0, Math.min(1, (cfg.transparency ?? 42) / 100));
  const borderStrength = Math.max(0, Math.min(1, (cfg.borderIntensity ?? 44) / 100));
  const radiusPx = Math.max(6, Math.min(24, cfg.cornerRoundness ?? 14));
  const motionScale = cfg.reduceMotion ? 0 : Math.max(0.25, Math.min(1.25, (cfg.animationIntensity ?? 60) / 100));
  const speedScale = Math.max(0.6, Math.min(1.6, (cfg.animationSpeed ?? 100) / 100));
  const shadowStrength = Math.max(0, Math.min(1, (cfg.shadowIntensity ?? 32) / 100));
  const highlightStrength = Math.max(0, Math.min(1, (cfg.highlightIntensity ?? 18) / 100));
  const scrimOpacity = Math.max(0.1, Math.min(0.88, (cfg.wallpaper?.overlayDarkness ?? 52) / 100));

  const fontScale =
    cfg.typographyScale === 'compact' ? '0.94' : cfg.typographyScale === 'comfortable' ? '1.06' : '1';
  root.style.setProperty('--font-scale', fontScale);

  const baseSurfaceForContrast = isCustom && cfg.customSurfaceColor
    ? cfg.customSurfaceColor
    : isLight
    ? '#FFFFFF'
    : isBlack
    ? '#0B0C0E'
    : '#14161B';

  const safeAccent = ensureReadableAccentColor(
    isCustom ? cfg.accentColor : isLight ? '#18181B' : '#F4F4F5',
    baseSurfaceForContrast,
    isLight
  );
  const accentFg = pickReadableForeground(safeAccent);

  root.style.setProperty('--accent', safeAccent);
  root.style.setProperty('--accent-foreground', accentFg);
  root.style.setProperty('--accent-soft', hexToRgba(safeAccent, isLight ? 0.1 : 0.14));
  root.style.setProperty('--accent-border', hexToRgba(safeAccent, isLight ? 0.24 : 0.3));

  if (!glassEnabled) {
    if (isLight) {
      const bg = isCustom && cfg.customBgColor ? cfg.customBgColor : '#F4F4F5';
      const surface = isCustom && cfg.customSurfaceColor ? cfg.customSurfaceColor : '#FFFFFF';
      const border = isCustom && cfg.customBorderColor ? hexToRgba(cfg.customBorderColor, 0.25) : 'rgba(24, 24, 27, 0.1)';
      root.style.setProperty('--bg-wallpaper', bg);
      root.style.setProperty('--glass-tint', surface);
      root.style.setProperty('--glass-tint-elevated', '#FAFAFA');
      root.style.setProperty('--frosted-bg', surface);
      root.style.setProperty('--translucent-bg', '#FAFAFA');
      root.style.setProperty('--solid-bg', surface);
      root.style.setProperty('--solid-bg-elevated', '#F4F4F5');
      root.style.setProperty('--glass-border', border);
      root.style.setProperty('--glass-border-top', border);
      root.style.setProperty('--glass-border-bottom', border);
      root.style.setProperty('--frosted-border', border);
      root.style.setProperty('--frosted-border-top', border);
      root.style.setProperty('--translucent-border', border);
      root.style.setProperty('--glass-shadow', '0 4px 16px rgba(0, 0, 0, 0.06)');
      root.style.setProperty('--frosted-shadow', '0 2px 10px rgba(0, 0, 0, 0.04)');
      root.style.setProperty('--translucent-shadow', '0 2px 12px rgba(0, 0, 0, 0.05)');
    } else {
      const bg = isCustom && cfg.customBgColor ? cfg.customBgColor : isBlack ? '#000000' : '#0B0C0F';
      const surface = isCustom && cfg.customSurfaceColor ? cfg.customSurfaceColor : isBlack ? '#0D0E11' : '#14161B';
      const elevated = isBlack ? '#14161A' : '#1A1D24';
      const border =
        isCustom && cfg.customBorderColor
          ? hexToRgba(cfg.customBorderColor, 0.85)
          : `rgba(255, 255, 255, ${(0.08 + borderStrength * 0.08).toFixed(3)})`;
      root.style.setProperty('--bg-wallpaper', bg);
      root.style.setProperty('--glass-tint', surface);
      root.style.setProperty('--glass-tint-elevated', elevated);
      root.style.setProperty('--frosted-bg', surface);
      root.style.setProperty('--translucent-bg', surface);
      root.style.setProperty('--solid-bg', surface);
      root.style.setProperty('--solid-bg-elevated', elevated);
      root.style.setProperty('--glass-border', border);
      root.style.setProperty('--glass-border-top', border);
      root.style.setProperty('--glass-border-bottom', border);
      root.style.setProperty('--frosted-border', border);
      root.style.setProperty('--frosted-border-top', border);
      root.style.setProperty('--translucent-border', border);
      root.style.setProperty('--glass-shadow', '0 8px 24px rgba(0, 0, 0, 0.42)');
      root.style.setProperty('--frosted-shadow', '0 4px 16px rgba(0, 0, 0, 0.32)');
      root.style.setProperty('--translucent-shadow', '0 6px 18px rgba(0, 0, 0, 0.36)');
    }
  } else if (isLight) {
    const bg = isCustom && cfg.customBgColor ? cfg.customBgColor : '#ECEEF2';
    const cardAlpha = Math.max(0.68, 0.92 - t * 0.28);
    const tintAlpha = Math.max(0.62, 0.88 - t * 0.3);
    const borderAlpha = Math.min(0.22, 0.08 + borderStrength * 0.14);
    const border = isCustom && cfg.customBorderColor ? hexToRgba(cfg.customBorderColor, 0.28) : `rgba(15, 23, 42, ${borderAlpha.toFixed(3)})`;
    root.style.setProperty('--bg-wallpaper', bg);
    root.style.setProperty('--glass-tint', `rgba(255, 255, 255, ${tintAlpha.toFixed(3)})`);
    root.style.setProperty('--glass-tint-elevated', `rgba(255, 255, 255, ${Math.min(0.95, tintAlpha + 0.08).toFixed(3)})`);
    root.style.setProperty('--frosted-bg', `rgba(255, 255, 255, ${cardAlpha.toFixed(3)})`);
    root.style.setProperty('--translucent-bg', `rgba(249, 250, 251, ${cardAlpha.toFixed(3)})`);
    root.style.setProperty('--solid-bg', '#FFFFFF');
    root.style.setProperty('--solid-bg-elevated', '#F4F4F5');
    root.style.setProperty('--glass-border', border);
    root.style.setProperty('--glass-border-top', 'rgba(255, 255, 255, 0.82)');
    root.style.setProperty('--glass-border-bottom', border);
    root.style.setProperty('--frosted-border', border);
    root.style.setProperty('--frosted-border-top', 'rgba(255, 255, 255, 0.78)');
    root.style.setProperty('--translucent-border', border);
    root.style.setProperty('--glass-shadow', `0 10px 28px rgba(15, 23, 42, ${(0.05 + shadowStrength * 0.08).toFixed(3)})`);
    root.style.setProperty('--frosted-shadow', `0 6px 20px rgba(15, 23, 42, ${(0.04 + shadowStrength * 0.06).toFixed(3)})`);
    root.style.setProperty('--translucent-shadow', `0 8px 22px rgba(15, 23, 42, ${(0.04 + shadowStrength * 0.07).toFixed(3)})`);
  } else {
    const surfaceHex = isCustom && cfg.customSurfaceColor ? cfg.customSurfaceColor : '#14161B';
    const bgHex = isCustom && cfg.customBgColor ? cfg.customBgColor : '#0C0D10';
    const frostedAlpha = Math.max(0.58, 0.86 - t * 0.34);
    const translucentAlpha = Math.max(0.54, 0.82 - t * 0.34);
    const borderAlpha = 0.07 + borderStrength * 0.11;
    const border = isCustom && cfg.customBorderColor ? hexToRgba(cfg.customBorderColor, 0.65) : `rgba(255, 255, 255, ${borderAlpha.toFixed(3)})`;
    const topHighlight = `rgba(255, 255, 255, ${(0.08 + highlightStrength * 0.14).toFixed(3)})`;

    root.style.setProperty('--bg-wallpaper', bgHex);
    root.style.setProperty('--glass-tint', hexToRgba(surfaceHex, Math.max(0.52, translucentAlpha - 0.06)));
    root.style.setProperty('--glass-tint-elevated', hexToRgba(surfaceHex, Math.min(0.92, frostedAlpha + 0.06)));
    root.style.setProperty('--frosted-bg', hexToRgba(surfaceHex, frostedAlpha));
    root.style.setProperty('--translucent-bg', hexToRgba(surfaceHex, translucentAlpha));
    root.style.setProperty('--solid-bg', surfaceHex);
    root.style.setProperty('--solid-bg-elevated', '#1B1E25');
    root.style.setProperty('--glass-border', border);
    root.style.setProperty('--glass-border-top', topHighlight);
    root.style.setProperty('--glass-border-bottom', 'rgba(255, 255, 255, 0.05)');
    root.style.setProperty('--frosted-border', border);
    root.style.setProperty('--frosted-border-top', topHighlight);
    root.style.setProperty('--translucent-border', border);
    root.style.setProperty(
      '--glass-shadow',
      `0 12px 32px rgba(0, 0, 0, ${(0.22 + shadowStrength * 0.3).toFixed(3)})`
    );
    root.style.setProperty(
      '--frosted-shadow',
      `0 8px 24px rgba(0, 0, 0, ${(0.18 + shadowStrength * 0.24).toFixed(3)})`
    );
    root.style.setProperty(
      '--translucent-shadow',
      `0 10px 26px rgba(0, 0, 0, ${(0.2 + shadowStrength * 0.26).toFixed(3)})`
    );
  }

  root.style.setProperty('--glass-blur', `${blurPx}px`);
  root.style.setProperty('--glass-saturation', `${satPct}%`);
  root.style.setProperty('--frosted-blur', `${frostedBlurPx}px`);
  root.style.setProperty('--frosted-sat', `${satPct}%`);
  root.style.setProperty('--translucent-blur', `${translucentBlurPx}px`);
  root.style.setProperty('--translucent-sat', `${satPct}%`);
  root.style.setProperty('--glass-radius', `${radiusPx}px`);
  root.style.setProperty('--motion-scale', String(motionScale));
  root.style.setProperty('--motion-speed', String(speedScale));
  root.style.setProperty('--shadow-strength', shadowStrength.toFixed(2));
  root.style.setProperty('--highlight-strength', highlightStrength.toFixed(2));
  root.style.setProperty('--scrim-opacity', scrimOpacity.toFixed(3));
  root.style.setProperty('--glass-refraction', '0');
  root.style.setProperty('--refraction-opacity', '0');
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
  const [savedAppearance, setSavedAppearanceState] = useState<AppearanceSettings>(() =>
    initialAppearance
      ? {
          ...DEFAULT_APPEARANCE_SETTINGS,
          ...initialAppearance,
          preset: normalizePresetId(initialAppearance.preset),
        }
      : DEFAULT_APPEARANCE_SETTINGS
  );
  const [previewAppearance, setPreviewAppearance] = useState<AppearanceSettings | null>(null);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string | null>(null);
  const [isWallpaperSyncing, setIsWallpaperSyncing] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialAppearance) {
      setSavedAppearanceState({
        ...DEFAULT_APPEARANCE_SETTINGS,
        ...initialAppearance,
        preset: normalizePresetId(initialAppearance.preset),
      });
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
          replaceObjectUrl(cached.blob);
        } else {
          replaceObjectUrl(null);
        }
      } catch {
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
    setSavedAppearanceState({
      ...next,
      preset: normalizePresetId(next.preset),
    });
  }, []);

  const commitAppearance = useCallback(async (next: AppearanceSettings) => {
    const normalizedNext: AppearanceSettings = {
      ...next,
      preset: normalizePresetId(next.preset),
    };
    setSavedAppearanceState(normalizedNext);
    setPreviewAppearance(null);
    await saveCloudPreferences({
      theme: toStudioTheme(normalizedNext.appearanceMode),
      liquidGlass: normalizedNext.enableLiquidGlass,
      appearance: normalizedNext,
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

  return (
    <AppearanceContext.Provider value={value}>
      <WallpaperBackdrop />
      <div className="relative z-10 min-h-screen w-full">{children}</div>
    </AppearanceContext.Provider>
  );
};

export const WallpaperBackdrop: React.FC = () => {
  const { appearance, resolvedWallpaperUrl, isLight } = useAppearance();
  const wp = appearance.wallpaper;
  const normalizedPreset = normalizePresetId(appearance.preset);

  const showWallpaperPhoto =
    normalizedPreset !== 'monochrome' &&
    (appearance.enableLiquidGlass || wp.sourceType === 'custom');
  const scaleFactor = Math.max(100, Math.min(200, wp.scale)) / 100;
  const brightnessPct = Math.max(40, Math.min(130, wp.brightness));
  const objectFit = wp.fit === 'contain' ? 'contain' : wp.fit === 'fill' ? 'fill' : 'cover';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none transition-colors duration-200"
      style={{
        backgroundColor: 'var(--bg-wallpaper)',
      }}
    >
      {showWallpaperPhoto && resolvedWallpaperUrl && (
        <img
          src={resolvedWallpaperUrl}
          alt=""
          draggable={false}
          className="w-full h-full transition-[filter,transform,object-position] duration-200"
          style={{
            objectFit,
            objectPosition: `${wp.positionX}% ${wp.positionY}%`,
            transform: `scale(${scaleFactor})`,
            transformOrigin: `${wp.positionX}% ${wp.positionY}%`,
            filter: `brightness(${brightnessPct}%)`,
          }}
        />
      )}

      <div
        className="absolute inset-0 transition-opacity duration-200"
        style={{
          background: isLight
            ? `rgba(244, 245, 247, ${Math.min(0.85, Math.max(0.25, (wp.overlayDarkness / 100) * 0.72))})`
            : `rgba(10, 11, 14, ${Math.min(0.88, Math.max(0.32, (wp.overlayDarkness / 100) * 0.92))})`,
        }}
      />
    </div>
  );
};
