import { AppearancePresetId, AppearanceSettings, BuiltinWallpaperId } from '../types';
import { getAppBasePath } from '../utils/router';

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
  glassIntensity: 84,
  blur: 22,
  transparency: 76,
  saturation: 185,
  refractionIntensity: 62,
  borderIntensity: 78,
  cornerRoundness: 22,
  animationIntensity: 85,
  shadowIntensity: 72,
  highlightIntensity: 76,
  animationSpeed: 100,
  materialTiers: {
    liquid: 'liquid',
    frosted: 'frosted',
    translucent: 'translucent',
  },
  savedPresets: [],
  wallpaper: {
    sourceType: 'builtin',
    builtinId: 'mountain-twilight',
    fit: 'cover',
    positionX: 50,
    positionY: 50,
    scale: 100,
    brightness: 98,
    overlayDarkness: 24,
    customVersion: null,
    customMimeType: null,
    customSizeBytes: null,
  },
};

export interface PresetDefinition {
  id: Exclude<AppearancePresetId, 'custom'>;
  label: string;
  description: string;
  note?: string;
  values: Omit<AppearanceSettings, 'wallpaper' | 'preset' | 'savedPresets'>;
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
      glassIntensity: 84,
      blur: 22,
      transparency: 76,
      saturation: 185,
      refractionIntensity: 62,
      borderIntensity: 78,
      cornerRoundness: 22,
      animationIntensity: 85,
      shadowIntensity: 72,
      highlightIntensity: 76,
      animationSpeed: 100,
      materialTiers: {
        liquid: 'liquid',
        frosted: 'frosted',
        translucent: 'translucent',
      },
    },
  },
  {
    id: 'apple-settings',
    label: 'Apple Settings',
    description: 'Inspired by macOS 26 (Tahoe) System Settings with layered frosted sidebars and concentric radii.',
    note: 'HIG traits: dynamic tinting, layered translucent chrome, concentric corners, reduced-transparency option. Slider values below are calibrated web CSS approximations.',
    values: {
      enableLiquidGlass: true,
      appearanceMode: 'dark',
      reduceMotion: false,
      glassIntensity: 68,
      blur: 20,
      transparency: 58,
      saturation: 162,
      refractionIntensity: 38,
      borderIntensity: 62,
      cornerRoundness: 20,
      animationIntensity: 75,
      shadowIntensity: 56,
      highlightIntensity: 64,
      animationSpeed: 105,
      materialTiers: {
        liquid: 'frosted',
        frosted: 'frosted',
        translucent: 'translucent',
      },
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
      shadowIntensity: 48,
      highlightIntensity: 25,
      animationSpeed: 110,
      materialTiers: {
        liquid: 'solid',
        frosted: 'solid',
        translucent: 'solid',
      },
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
      shadowIntensity: 50,
      highlightIntensity: 50,
      animationSpeed: 100,
      materialTiers: {
        liquid: 'frosted',
        frosted: 'frosted',
        translucent: 'translucent',
      },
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
  const rawPath = (match || BUILTIN_WALLPAPERS[0]).path;
  if (rawPath.startsWith('./')) {
    return `${getAppBasePath()}${rawPath.slice(1)}`;
  }
  return rawPath;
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

