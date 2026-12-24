import { THEME_OPTIONS, type ThemeId } from '../utils/theme';

interface ThemeSwitcherProps {
  theme: ThemeId;
  onChange: (theme: ThemeId) => void;
}

export function ThemeSwitcher({ theme, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center gap-1 rounded-lg border border-line bg-sidebar p-1 shrink-0"
    >
      {THEME_OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-label={`Switch to ${opt.label} theme`}
            aria-pressed={active}
            title={`${opt.label} theme`}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              active
                ? 'bg-panel-elevated text-[var(--ci-foreground)] ring-1 ring-inset ring-accent/55'
                : 'text-[var(--ci-foreground-muted)] hover:text-[var(--ci-foreground)] hover:bg-panel/80'
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              aria-hidden="true"
              style={{
                background: `linear-gradient(135deg, ${opt.swatch} 0%, ${opt.accent} 100%)`,
                boxShadow: active ? `0 0 0 1px var(--ci-inset-shadow)` : undefined,
              }}
            />
            <span className="hidden xl:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
