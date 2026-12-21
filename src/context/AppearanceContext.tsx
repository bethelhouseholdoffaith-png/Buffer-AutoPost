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

  const blurPx = glassEnabled ? Math.round((cfg.blur / 100) * 40 + (cfg.glassIntensity / 100) * 10) : 0;
  const satPct = glassEnabled ? Math.round(cfg.saturation) : 100;

  // Higher transparency means lower alpha so wallpaper bleeds through cleanly
  const alphaRatio = Math.max(0.18, Math.min(0.95, 1 - (cfg.transparency / 100) * 0.65));
  const elevatedAlpha = Math.max(0.32, Math.min(0.97, alphaRatio + 0.14));

  const borderOpacity = (cfg.borderIntensity / 100) * (isLight ? 0.85 : 0.36);
  const topBorderOpacity = Math.min(0.95, borderOpacity * 1.55);
  const bottomBorderOpacity = Math.max(0.05, borderOpacity * 0.45);
  const radiusPx = Math.max(10, Math.min(34, cfg.cornerRoundness));
  const motionScale = cfg.reduceMotion ? 0 : Math.max(0.2, cfg.animationIntensity / 100);
  const scrimOpacity = Math.max(0.08, Math.min(0.88, cfg.wallpaper.overlayDarkness / 100));

  if (!glassEnabled) {
    if (isLight) {
      root.style.setProperty('--glass-tint', '#ffffff');
      root.style.setProperty('--glass-tint-elevated', '#f8fafc');
      root.style.setProperty('--glass-border', 'rgba(15, 23, 42, 0.14)');
      root.style.setProperty('--glass-border-top', 'rgba(15, 23, 42, 0.14)');
      root.style.setProperty('--glass-border-bottom', 'rgba(15, 23, 42, 0.14)');
      root.style.setProperty('--glass-shadow', '0 14px 36px rgba(15, 23, 42, 0.08)');
    } else if (isBlack) {
      root.style.setProperty('--glass-tint', '#090a0e');
      root.style.setProperty('--glass-tint-elevated', '#11131a');
      root.style.setProperty('--glass-border', '#232632');
      root.style.setProperty('--glass-border-top', '#2c303e');
      root.style.setProperty('--glass-border-bottom', '#1a1c24');
      root.style.setProperty('--glass-shadow', '0 18px 44px rgba(0, 0, 0, 0.72)');
    } else {
      root.style.setProperty('--glass-tint', '#11131a');
      root.style.setProperty('--glass-tint-elevated', '#171a24');
      root.style.setProperty('--glass-border', '#272b38');
      root.style.setProperty('--glass-border-top', '#313646');
      root.style.setProperty('--glass-border-bottom', '#1d202a');
      root.style.setProperty('--glass-shadow', '0 18px 44px rgba(0, 0, 0, 0.6)');
    }
  } else if (isLight) {
    root.style.setProperty('--glass-tint', `rgba(255, 255, 255, ${alphaRatio.toFixed(3)})`);
    root.style.setProperty('--glass-tint-elevated', `rgba(255, 255, 255, ${elevatedAlpha.toFixed(3)})`);
    root.style.setProperty('--glass-border', `rgba(255, 255, 255, ${borderOpacity.toFixed(3)})`);
    root.style.setProperty('--glass-border-top', `rgba(255, 255, 255, ${topBorderOpacity.toFixed(3)})`);
    root.style.setProperty('--glass-border-bottom', `rgba(15, 23, 42, ${bottomBorderOpacity.toFixed(3)})`);
    root.style.setProperty(
      '--glass-shadow',
      '0 22px 52px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.85)'
    );
  } else {
    const baseRgb = isBlack ? '10, 12, 18' : '18, 22, 34';
    root.style.setProperty('--glass-tint', `rgba(${baseRgb}, ${alphaRatio.toFixed(3)})`);
    root.style.setProperty('--glass-tint-elevated', `rgba(${baseRgb}, ${elevatedAlpha.toFixed(3)})`);
    root.style.setProperty('--glass-border', `rgba(255, 255, 255, ${borderOpacity.toFixed(3)})`);
    root.style.setProperty('--glass-border-top', `rgba(255, 255, 255, ${topBorderOpacity.toFixed(3)})`);
    root.style.setProperty('--glass-border-bottom', `rgba(255, 255, 255, ${bottomBorderOpacity.toFixed(3)})`);
    root.style.setProperty(
      '--glass-shadow',
      '0 24px 60px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.18)'
    );
  }

  root.style.setProperty('--glass-blur', `${blurPx}px`);
  root.style.setProperty('--glass-saturation', `${satPct}%`);
  root.style.setProperty('--glass-radius', `${radiusPx}px`);
  root.style.setProperty('--motion-scale', String(motionScale));
  root.style.setProperty('--scrim-opacity', scrimOpacity.toFixed(3));
  root.style.setProperty(
    '--refraction-opacity',
    glassEnabled ? (cfg.refractionIntensity / 100).toFixed(2) : '0'
  );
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

  // Apply live CSS variables on every appearance change (preview or saved)
  useEffect(() => {
    applyAppearanceToCssTokens(activeAppearance);
  }, [activeAppearance]);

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

  // Monochrome preset or disabled liquid glass lowers wallpaper prominence cleanly for crisp legibility
  const showWallpaperPhoto = appearance.enableLiquidGlass || appearance.preset !== 'monochrome';
  const scaleFactor = Math.max(100, Math.min(200, wp.scale)) / 100;
  const brightnessPct = Math.max(40, Math.min(130, wp.brightness));
  const objectFit = wp.fit === 'contain' ? 'contain' : wp.fit === 'fill' ? 'fill' : 'cover';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none transition-colors duration-500"
      style={{
        backgroundColor: isLight ? '#eef2f7' : '#05070c',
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

      {/* Contrast & readability scrim calibrated to theme polarity + user overlay darkness */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: isLight
            ? `linear-gradient(180deg, rgba(246, 249, 253, ${(wp.overlayDarkness / 100) * 0.85}) 0%, rgba(235, 241, 249, ${Math.min(0.88, (wp.overlayDarkness / 100) * 0.95)}) 100%)`
            : `radial-gradient(circle at 50% 20%, rgba(8, 11, 18, ${(wp.overlayDarkness / 100) * 0.68}) 0%, rgba(5, 7, 12, ${Math.min(0.92, (wp.overlayDarkness / 100) + 0.16)}) 100%)`,
        }}
      />
    </div>
  );
};
