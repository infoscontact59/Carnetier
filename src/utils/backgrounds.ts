import React from 'react';

export interface WallBackgroundStyle {
  mode: 'preset' | 'custom-color' | 'photo';
  presetId: string;
  customColor?: string;
  photoDataUrl?: string;
}

export type ShelfWallsByCategory = Record<string, WallBackgroundStyle>;

export interface BackgroundPreset {
  id: string;
  label: string;
  bg: string;
  swatch: string;
  isDark: boolean;
}

export const SHELF_WALL_STORAGE_KEY = 'carnetier_shelf_wall_v1';
export const SHELF_WALLS_MAP_STORAGE_KEY = 'carnetier_shelf_walls_by_category_v1';
export const APP_BG_STORAGE_KEY = 'carnetier_app_background_v1';
export const APP_BG_CHANGED_EVENT = 'carnetier:app-bg-changed';

export const WALL_PRESETS: BackgroundPreset[] = [
  { id: 'night-slate', label: 'Ardoise nuit', bg: '#2E3742', swatch: '#2E3742', isDark: true },
  { id: 'warm-paper', label: 'Papier chaud', bg: '#FFF1ED', swatch: '#FFF1ED', isDark: false },
  { id: 'sand-linen', label: 'Lin sable', bg: '#EFE4D4', swatch: '#EFE4D4', isDark: false },
  { id: 'sage', label: 'Sauge douce', bg: '#D8E4DC', swatch: '#D8E4DC', isDark: false },
  { id: 'slate-blue', label: 'Bleu ardoise', bg: '#DCE4EC', swatch: '#DCE4EC', isDark: false },
  { id: 'terracotta', label: 'Terre douce', bg: '#F4D7CC', swatch: '#F4D7CC', isDark: false },
  {
    id: 'wood',
    label: 'Lambris bois',
    bg: 'repeating-linear-gradient(90deg, #9C704D 0px, #9C704D 44px, #855C3C 44px, #855C3C 46px, #A97D59 46px, #A97D59 90px, #855C3C 90px, #855C3C 92px)',
    swatch: '#9C704D',
    isDark: true,
  },
];

export const APP_BG_PRESETS: BackgroundPreset[] = [
  { id: 'paper-rose', label: 'Papier ivoire', bg: '#FFF8F6', swatch: '#FFF8F6', isDark: false },
  { id: 'cream-linen', label: 'Crème lin', bg: '#F6EFE3', swatch: '#F6EFE3', isDark: false },
  { id: 'soft-stone', label: 'Pierre claire', bg: '#ECEFF3', swatch: '#ECEFF3', isDark: false },
  { id: 'mist-sage', label: 'Brume sauge', bg: '#E7EFEA', swatch: '#E7EFEA', isDark: false },
  { id: 'evening-slate', label: 'Soir ardoise', bg: '#222A35', swatch: '#222A35', isDark: true },
  { id: 'warm-espresso', label: 'Noyer sombre', bg: '#2C211D', swatch: '#2C211D', isDark: true },
];

export function isHexColorDark(hex?: string): boolean {
  if (!hex) return false;
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length !== 6 && cleaned.length !== 3) return false;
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
  if ([r, g, b].some((v) => Number.isNaN(v))) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

export function resolveBackgroundStyle(
  style: WallBackgroundStyle,
  presets: BackgroundPreset[],
  fallbackPresetId: string
): { css: React.CSSProperties; isDark: boolean } {
  if (style.mode === 'photo' && style.photoDataUrl) {
    return {
      css: {
        backgroundImage: `linear-gradient(rgba(20, 14, 12, 0.18), rgba(20, 14, 12, 0.28)), url(${style.photoDataUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
      isDark: true,
    };
  }
  if (style.mode === 'custom-color' && style.customColor) {
    return {
      css: { backgroundColor: style.customColor },
      isDark: isHexColorDark(style.customColor),
    };
  }
  const preset =
    presets.find((p) => p.id === style.presetId) ||
    presets.find((p) => p.id === fallbackPresetId) ||
    presets[0];
  return {
    css: { background: preset.bg },
    isDark: preset.isDark,
  };
}

export function loadDefaultShelfWall(): WallBackgroundStyle {
  try {
    const raw = localStorage.getItem(SHELF_WALL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WallBackgroundStyle;
      if (parsed && parsed.mode) return parsed;
    }
  } catch {
    // Ignore storage error
  }
  return { mode: 'preset', presetId: 'night-slate' };
}

export function saveDefaultShelfWall(style: WallBackgroundStyle): void {
  localStorage.setItem(SHELF_WALL_STORAGE_KEY, JSON.stringify(style));
}

export function loadShelfWallOverrides(): ShelfWallsByCategory {
  try {
    const raw = localStorage.getItem(SHELF_WALLS_MAP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ShelfWallsByCategory;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Ignore storage error
  }
  return {};
}

export function saveShelfWallOverrides(map: ShelfWallsByCategory): void {
  localStorage.setItem(SHELF_WALLS_MAP_STORAGE_KEY, JSON.stringify(map));
}

export function loadAppBackground(): WallBackgroundStyle {
  try {
    const raw = localStorage.getItem(APP_BG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WallBackgroundStyle;
      if (parsed && parsed.mode) return parsed;
    }
  } catch {
    // Ignore storage error
  }
  return { mode: 'preset', presetId: 'paper-rose' };
}

export function saveAppBackground(style: WallBackgroundStyle): void {
  localStorage.setItem(APP_BG_STORAGE_KEY, JSON.stringify(style));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_BG_CHANGED_EVENT, { detail: style }));
  }
}
