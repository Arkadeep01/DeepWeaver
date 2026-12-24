import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BrandLogoMark } from './BrandLogo';

interface IntroOverlayProps {
  onComplete: () => void;
}

const HERO_BANNER_SRC = '/src/assets/images/cobalt_mesh_banner_1797687214608.jpg';

type IntroPhase = 'assembling' | 'holding' | 'docking';

export function IntroOverlay({ onComplete }: IntroOverlayProps) {
  const [phase, setPhase] = useState<IntroPhase>('assembling');
  const [dockStyle, setDockStyle] = useState<CSSProperties>({});
  const lockupRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);

  const finish = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const holdTimer = window.setTimeout(() => {
      setPhase('holding');
    }, 950);

    const dockTimer = window.setTimeout(() => {
      const anchor = document.querySelector<HTMLElement>('[data-brand-anchor="true"]');
      const lockup = lockupRef.current;

      if (anchor && lockup) {
        const aRect = anchor.getBoundingClientRect();
        const lRect = lockup.getBoundingClientRect();
        // Only glide to anchor when it is actually visible on screen (desktop sidebar / mobile topbar)
        if (aRect.width > 0 && aRect.height > 0) {
          const dx = aRect.left - lRect.left;
          const dy = aRect.top - lRect.top;
          const scale = Math.max(0.38, Math.min(0.8, aRect.height / Math.max(lRect.height, 1)));
          setDockStyle({
            transformOrigin: 'top left',
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
            transition: 'transform 680ms cubic-bezier(0.16, 1, 0.3, 1)',
          });
        }
      }
      setPhase('docking');
    }, 1480);

    const doneTimer = window.setTimeout(() => {
      finish();
    }, 2200);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(dockTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  const isDocking = phase === 'docking';

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-label="DeepWeaver loading screen"
      style={{
        pointerEvents: isDocking ? 'none' : 'auto',
      }}
    >
      {/* Fading obsidian backdrop with subtle cobalt fiber-optic depth */}
      <div
        className="absolute inset-0 bg-canvas transition-opacity duration-500 ease-out"
        style={{ opacity: isDocking ? 0 : 1 }}
      >
        <img
          src={HERO_BANNER_SRC}
          alt=""
          referrerPolicy="no-referrer"
          className="theme-banner-filter h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-canvas/85 via-canvas/70 to-canvas/95" />
      </div>

      {/* Assembling logo lockup that glides smoothly to the permanent top-left anchor */}
      <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
        <div
          ref={lockupRef}
          style={dockStyle}
          className="flex items-center gap-3.5 will-change-transform"
        >
          <div className="intro-mark">
            <BrandLogoMark size={48} />
          </div>
          <div className="relative">
            <div className="font-display text-4xl font-semibold tracking-tight leading-none sm:text-5xl">
              <span
                className="intro-fragment inline-block text-[var(--ci-foreground)]"
                style={{ '--tx': '-44px', '--ty': '-26px', '--delay': '0ms' } as CSSProperties}
              >
                De
              </span>
              <span
                className="intro-fragment inline-block text-[var(--ci-foreground)]"
                style={{ '--tx': '-22px', '--ty': '30px', '--delay': '110ms' } as CSSProperties}
              >
                ep
              </span>
              <span
                className="intro-fragment inline-block text-accent"
                style={{ '--tx': '26px', '--ty': '-28px', '--delay': '220ms' } as CSSProperties}
              >
                Wea
              </span>
              <span
                className="intro-fragment inline-block text-accent"
                style={{ '--tx': '48px', '--ty': '24px', '--delay': '330ms' } as CSSProperties}
              >
                ver
              </span>
            </div>
            <div
              className="intro-sweep absolute -bottom-2 left-0 right-0 h-[2px] origin-left bg-gradient-to-r from-primary via-accent to-transparent"
              aria-hidden="true"
            />
          </div>
        </div>

        <p
          className="mt-6 text-sm text-[var(--ci-foreground-muted)] transition-opacity duration-300"
          style={{
            opacity: phase === 'holding' ? 1 : 0,
          }}
        >
          Coordinating parser, vector, retriever, and synthesis agents
        </p>
      </div>

      {/* Skip control */}
      <div
        className="absolute bottom-6 right-6 transition-opacity duration-200"
        style={{ opacity: isDocking ? 0 : 1 }}
      >
        <button
          type="button"
          onClick={finish}
          className="rounded-lg border border-line-strong bg-panel/80 px-4 py-2 text-xs font-medium text-[var(--ci-foreground-subtle)] transition-colors hover:border-accent/50 hover:text-[var(--ci-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Skip intro
        </button>
      </div>
    </div>
  );
}
