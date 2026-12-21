import { AppearancePresetId, AppearanceSettings, BuiltinWallpaperId } from '../types';

export interface BuiltinWallpaperOption {
  id: BuiltinWallpaperId;
  label: string;
  subtitle: string;
  path: string;
}

export const BUILTIN_WALLPAPERS: BuiltinWallpaperOption[] = [
  {
    id: 'mountain-twilight',
    label: 'Alpine Twilight',
    subtitle: 'Jagged snow peaks under indigo dusk (Default)',
    path: './wallpapers/mountain-twilight.jpg',
  },
  {
    id: 'architectural-glass',
    label: 'Architectural Glass',
    subtitle: 'Curved silver skylight reflections',
    path: './wallpapers/architectural-glass.jpg',
  },
  {
    id: 'ocean-aurora',
    label: 'Polar Aurora',
    subtitle: 'Moody arctic horizon with soft slate mist',
    path: './wallpapers/ocean-aurora.jpg',
  },
  {
    id: 'desert-dusk',
    label: 'Desert Dusk',
    subtitle: 'Sculptural dunes with amber twilight rim',
    path: './wallpapers/desert-dusk.jpg',
  },
];

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  preset: 'apple-liquid-glass',
  enableLiquidGlass: true,
  appearanceMode: 'dark',
  reduceMotion: false,
  glassIntensity: 78,
  blur: 24,
  transparency: 72,
  saturation: 165,
  refractionIntensity: 55,
  borderIntensity: 68,
  cornerRoundness: 22,
  animationIntensity: 85,
  wallpaper: {
    sourceType: 'builtin',
    builtinId: 'mountain-twilight',
    fit: 'cover',
    positionX: 50,
    positionY: 50,
    scale: 100,
    brightness: 92,
    overlayDarkness: 38,
    customVersion: null,
    customMimeType: null,
    customSizeBytes: null,
  },
};

export interface PresetDefinition {
  id: Exclude<AppearancePresetId, 'custom'>;
  label: string;
  description: string;
  values: Omit<AppearanceSettings, 'wallpaper' | 'preset'>;
}

export const APPEARANCE_PRESETS: PresetDefinition[] = [
  {
    id: 'apple-liquid-glass',
    label: 'Apple Liquid Glass',
    description: 'Deep optical blur, luminous specular rims, and spatial depth.',
    values: {
      enableLiquidGlass: true,
      appearanceMode: 'dark',
      reduceMotion: false,
      glassIntensity: 78,
      blur: 24,
      transparency: 72,
      saturation: 165,
      refractionIntensity: 55,
      borderIntensity: 68,
      cornerRoundness: 22,
      animationIntensity: 85,
    },
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    description: 'High-contrast crisp monochrome surfaces with subtle frosted edges.',
    values: {
      enableLiquidGlass: false,
      appearanceMode: 'black',
      reduceMotion: false,
      glassIntensity: 24,
      blur: 8,
      transparency: 16,
      saturation: 100,
      refractionIntensity: 0,
      borderIntensity: 38,
      cornerRoundness: 16,
      animationIntensity: 60,
    },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Subtle frosted translucency with calm contrast and lighter blur.',
    values: {
      enableLiquidGlass: true,
      appearanceMode: 'dark',
      reduceMotion: false,
      glassIntensity: 52,
      blur: 16,
      transparency: 48,
      saturation: 135,
      refractionIntensity: 28,
      borderIntensity: 48,
      cornerRoundness: 18,
      animationIntensity: 72,
    },
  },
];

export function applyAppearancePreset(
  current: AppearanceSettings,
  presetId: Exclude<AppearancePresetId, 'custom'>
): AppearanceSettings {
  const found = APPEARANCE_PRESETS.find((p) => p.id === presetId) || APPEARANCE_PRESETS[0];
  return {
    ...current,
    ...found.values,
    preset: found.id,
    wallpaper: current.wallpaper,
  };
}

export function getBuiltinWallpaperPath(id?: string | null): string {
  const match = BUILTIN_WALLPAPERS.find((w) => w.id === id);
  return (match || BUILTIN_WALLPAPERS[0]).path;
}

/**
 * Progressive enhancement feature detection for Chromium SVG filter backdrop displacement.
 * Safari/WebKit and Firefox drop SVG URL filters inside backdrop-filter.
 */
export function supportsChromiumBackdropSvgFilter(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isChromeOrEdge = /(Chrome|Chromium|Edg)\//.test(ua) && !/(OPR|SamsungBrowser)/.test(ua);
  const isFirefox = /Firefox\//.test(ua);
  const isSafariOnly = /Safari\//.test(ua) && !/(Chrome|Chromium|Edg)/.test(ua);
  return isChromeOrEdge && !isFirefox && !isSafariOnly;
}

export function toStudioTheme(
  mode: AppearanceSettings['appearanceMode']
): 'black' | 'charcoal' | 'light' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'charcoal';
  return 'black';
}

