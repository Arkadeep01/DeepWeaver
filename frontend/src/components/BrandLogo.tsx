interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="ci-hex-stroke" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--ci-accent)" />
          <stop offset="55%" stopColor="var(--ci-primary-hover)" />
          <stop offset="100%" stopColor="var(--ci-primary)" />
        </linearGradient>
        <linearGradient id="ci-hex-fill" x1="20" y1="2" x2="20" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--ci-panel-elevated)" />
          <stop offset="100%" stopColor="var(--ci-input)" />
        </linearGradient>
      </defs>
      {/* Precision chamfered hex frame */}
      <path
        d="M20 2.5L35.2 11.25V28.75L20 37.5L4.8 28.75V11.25L20 2.5Z"
        fill="url(#ci-hex-fill)"
        stroke="url(#ci-hex-stroke)"
        strokeWidth="1.6"
      />
      {/* Four parallel research agent vectors converging to center index */}
      <path d="M11 12.5L17.2 17.5" stroke="var(--ci-accent-soft)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M29 12.5L22.8 17.5" stroke="var(--ci-accent-soft)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M11 27.5L17.2 22.5" stroke="var(--ci-primary)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M29 27.5L22.8 22.5" stroke="var(--ci-primary)" strokeWidth="1.5" strokeLinecap="round" />
      {/* Outer agent nodes */}
      <circle cx="10.5" cy="12" r="2" fill="var(--ci-accent)" />
      <circle cx="29.5" cy="12" r="2" fill="var(--ci-accent-soft)" />
      <circle cx="10.5" cy="28" r="2" fill="var(--ci-primary-hover)" />
      <circle cx="29.5" cy="28" r="2" fill="var(--ci-primary-hover)" />
      {/* Central diamond core index */}
      <path
        d="M20 14.5L25.2 20L20 25.5L14.8 20L20 14.5Z"
        fill="var(--ci-canvas)"
        stroke="var(--ci-accent)"
        strokeWidth="1.75"
      />
      <circle cx="20" cy="20" r="2.2" fill="var(--ci-accent)" />
    </svg>
  );
}

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const iconSize = size === 'lg' ? 44 : size === 'sm' ? 28 : 32;
  const textClass =
    size === 'lg'
      ? 'text-3xl tracking-tight'
      : size === 'sm'
        ? 'text-[17px] tracking-tight'
        : 'text-[19px] tracking-tight';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <BrandLogoMark size={iconSize} />
      <span className={`font-display font-semibold leading-none ${textClass}`}>
        <span className="text-[var(--ci-foreground)]">Deep</span>
        <span className="text-accent">Weaver</span>
      </span>
    </div>
  );
}
