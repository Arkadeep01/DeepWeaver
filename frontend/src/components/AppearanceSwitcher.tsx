import { Sun, Moon, Monitor } from 'lucide-react';
import { APPEARANCE_OPTIONS, type Appearance } from '../utils/theme';

const APPEARANCE_ICONS: Record<Appearance, React.ComponentType<{size?:number}>> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};

interface AppearanceSwitcherProps {
  appearance: Appearance;
  onChange: (appearance: Appearance) => void;
}

export function AppearanceSwitcher({ appearance, onChange }: AppearanceSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Appearance mode"
      className="inline-flex items-center gap-1 rounded-lg border border-line bg-sidebar p-1 shrink-0"
    >
      {APPEARANCE_OPTIONS.map((opt) => {
        const Icon = APPEARANCE_ICONS[opt.id];
        const active = appearance === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-label={`Switch to ${opt.label} mode`}
            aria-pressed={active}
            title={`${opt.label} mode`}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${active ? 'bg-panel-elevated text-[var(--ci-foreground)] ring-1 ring-inset ring-accent/55' : 'text-[var(--ci-foreground-muted)] hover:text-[var(--ci-foreground)] hover:bg-panel/80'}`}
          >
            <Icon size={13} aria-hidden="true" />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
