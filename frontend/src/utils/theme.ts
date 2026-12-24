export type ThemeId = 'blue' | 'red' | 'green' | 'yellow';
export type Appearance = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'cobalt_index_theme_v1';
export const APPEARANCE_STORAGE_KEY = 'cobalt_index_appearance_v1';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  swatch: string;
  accent: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'blue', label: 'Blue', swatch: '#2563EB', accent: '#00E5FF' },
  { id: 'red', label: 'Red', swatch: '#DC2626', accent: '#FF4D6D' },
  { id: 'green', label: 'Green', swatch: '#059669', accent: '#00F59B' },
  { id: 'yellow', label: 'Yellow', swatch: '#FACC15', accent: '#FDE047' },
];

export interface AppearanceOption {
  id: Appearance;
  label: string;
}

export const APPEARANCE_OPTIONS: AppearanceOption[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

export const DEFAULT_APPEARANCE: Appearance = 'dark';

export function isValidThemeId(value: unknown): value is ThemeId {
  return value === 'blue' || value === 'red' || value === 'green' || value === 'yellow';
}

export function isValidAppearance(value: unknown): value is Appearance {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function resolveThemeId(stored: string | null | undefined): ThemeId {
  if (isValidThemeId(stored)) return stored;
  return 'blue';
}

export function resolveAppearance(stored: string | null | undefined): Appearance {
  if (isValidAppearance(stored)) return stored;
  return DEFAULT_APPEARANCE;
}

export function resolveSystemAppearance(): 'light' | 'dark' {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
    : 'dark';
}

export function resolvedAppearance(appearance: Appearance): 'light' | 'dark' {
  return appearance === 'system' ? resolveSystemAppearance() : appearance;
}
