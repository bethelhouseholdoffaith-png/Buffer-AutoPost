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
    subtitle: 'Muted slate peaks at dusk (Default)',
    path: './wallpapers/mountain-twilight.jpg',
  },
  {
    id: 'architectural-glass',
    label: 'Architectural Glass',
    subtitle: 'Minimal silver skylight geometry',
    path: './wallpapers/architectural-glass.jpg',
  },
  {
    id: 'ocean-aurora',
    label: 'Polar Horizon',
    subtitle: 'Quiet arctic fog and slate water',
    path: './wallpapers/ocean-aurora.jpg',
  },
  {
    id: 'desert-dusk',
    label: 'Monolith Dunes',
    subtitle: 'Clean neutral sandstone contours',
    path: './wallpapers/desert-dusk.jpg',
  },
];

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  preset: 'frosted',
  enableLiquidGlass: true,
  appearanceMode: 'dark',
  reduceMotion: false,
  glassIntensity: 48,
  blur: 14,
  transparency: 42,
  saturation: 120,
  refractionIntensity: 0,
  borderIntensity: 44,
  cornerRoundness: 14,
  animationIntensity: 60,
  shadowIntensity: 32,
  highlightIntensity: 18,
  animationSpeed: 100,
  accentColor: '#E5E7EB',
  customBgColor: '#0D0E11',
  customSurfaceColor: '#16181D',
  customBorderColor: '#2A2D35',
  typographyScale: 'default',
  materialTiers: {
    liquid: 'frosted',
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
    brightness: 82,
    overlayDarkness: 52,
    customVersion: null,
    customMimeType: null,
    customSizeBytes: null,
  },
};

export interface PresetDefinition {
  id: 'frosted' | 'monochrome' | 'midnight';
  label: string;
  description: string;
  note?: string;
  values: Omit<AppearanceSettings, 'wallpaper' | 'preset' | 'savedPresets'>;
}

export const APPEARANCE_PRESETS: PresetDefinition[] = [
  {
    id: 'frosted',
    label: 'Frosted',
    description: 'Default. Refined translucent neutral chrome with crisp borders and restrained motion.',
    values: {
      enableLiquidGlass: true,
      appearanceMode: 'dark',
      reduceMotion: false,
      glassIntensity: 48,
      blur: 14,
      transparency: 42,
      saturation: 120,
      refractionIntensity: 0,
      borderIntensity: 44,
      cornerRoundness: 14,
      animationIntensity: 60,
      shadowIntensity: 32,
      highlightIntensity: 18,
      animationSpeed: 100,
      accentColor: '#E5E7EB',
      customBgColor: '#0D0E11',
      customSurfaceColor: '#16181D',
      customBorderColor: '#2A2D35',
      typographyScale: 'default',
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
    description: 'Pure matte black and white studio surfaces. Zero backdrop blur for maximum speed.',
    values: {
      enableLiquidGlass: false,
      appearanceMode: 'black',
      reduceMotion: true,
      glassIntensity: 0,
      blur: 0,
      transparency: 0,
      saturation: 100,
      refractionIntensity: 0,
      borderIntensity: 40,
      cornerRoundness: 12,
      animationIntensity: 30,
      shadowIntensity: 20,
      highlightIntensity: 0,
      animationSpeed: 110,
      accentColor: '#FFFFFF',
      customBgColor: '#000000',
      customSurfaceColor: '#0D0E11',
      customBorderColor: '#24262B',
      typographyScale: 'default',
      materialTiers: {
        liquid: 'solid',
        frosted: 'solid',
        translucent: 'solid',
      },
    },
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep charcoal editorial workspace with low-glare neutral surfaces and crisp contrast.',
    values: {
      enableLiquidGlass: true,
      appearanceMode: 'dark',
      reduceMotion: false,
      glassIntensity: 34,
      blur: 12,
      transparency: 24,
      saturation: 110,
      refractionIntensity: 0,
      borderIntensity: 38,
      cornerRoundness: 14,
      animationIntensity: 55,
      shadowIntensity: 38,
      highlightIntensity: 12,
      animationSpeed: 100,
      accentColor: '#D4D4D8',
      customBgColor: '#0A0B0E',
      customSurfaceColor: '#13151B',
      customBorderColor: '#262932',
      typographyScale: 'default',
      materialTiers: {
        liquid: 'frosted',
        frosted: 'frosted',
        translucent: 'solid',
      },
    },
  },
];

export function normalizePresetId(
  id?: string | null
): 'frosted' | 'monochrome' | 'midnight' | 'custom' {
  if (id === 'monochrome' || id === 'midnight' || id === 'custom' || id === 'frosted') {
    return id;
  }
  return 'frosted';
}

export function applyAppearancePreset(
  current: AppearanceSettings,
  presetId: AppearancePresetId
): AppearanceSettings {
  const normalized = normalizePresetId(presetId);
  if (normalized === 'custom') {
    return {
      ...current,
      preset: 'custom',
      wallpaper: current.wallpaper,
    };
  }
  const found = APPEARANCE_PRESETS.find((p) => p.id === normalized) || APPEARANCE_PRESETS[0];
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

export function supportsChromiumBackdropSvgFilter(): boolean {
  return false;
}

export function toStudioTheme(
  mode: AppearanceSettings['appearanceMode']
): 'black' | 'charcoal' | 'light' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'charcoal';
  return 'black';
}

function parseHexColor(hex?: string | null): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  if (!a || !b) return 21;
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function ensureReadableAccentColor(
  accentHex: string | undefined,
  surfaceHex: string,
  isLight: boolean
): string {
  const candidate = parseHexColor(accentHex) ? accentHex! : isLight ? '#18181B' : '#F4F4F5';
  const ratio = getContrastRatio(candidate, surfaceHex);
  if (ratio >= 4.5) return candidate;
  return isLight ? '#111827' : '#F4F4F5';
}

export function pickReadableForeground(bgHex: string): string {
  const rgb = parseHexColor(bgHex);
  if (!rgb) return '#FFFFFF';
  return relativeLuminance(rgb) > 0.36 ? '#0F172A' : '#FFFFFF';
}
