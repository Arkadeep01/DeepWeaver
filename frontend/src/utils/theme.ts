export type ThemeId = 'blue' | 'red' | 'green' | 'yellow';

export const THEME_STORAGE_KEY = 'cobalt_index_theme_v1';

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

export function isValidThemeId(value: unknown): value is ThemeId {
  return value === 'blue' || value === 'red' || value === 'green' || value === 'yellow';
}

export function resolveThemeId(stored: string | null | undefined): ThemeId {
  if (isValidThemeId(stored)) return stored;
  return 'blue';
}
