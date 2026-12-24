export function syncFavicon() {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  const accent = v('--ci-accent', '#00e5ff');
  const accentSoft = v('--ci-accent-soft', '#38bdf8');
  const primary = v('--ci-primary', '#2563eb');
  const primaryHover = v('--ci-primary-hover', '#3b82f6');
  const panelElevated = v('--ci-panel-elevated', '#101e36');
  const input = v('--ci-input', '#060d1b');
  const canvas = v('--ci-canvas', '#050911');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">` +
    `<defs><linearGradient id="s" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0%" stop-color="${accent}"/><stop offset="55%" stop-color="${primaryHover}"/><stop offset="100%" stop-color="${primary}"/>` +
    `</linearGradient><linearGradient id="f" x1="20" y1="2" x2="20" y2="38" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0%" stop-color="${panelElevated}"/><stop offset="100%" stop-color="${input}"/></linearGradient></defs>` +
    `<path d="M20 2.5L35.2 11.25V28.75L20 37.5L4.8 28.75V11.25L20 2.5Z" fill="url(#f)" stroke="url(#s)" stroke-width="1.6"/>` +
    `<path d="M11 12.5L17.2 17.5" stroke="${accentSoft}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M29 12.5L22.8 17.5" stroke="${accentSoft}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M11 27.5L17.2 22.5" stroke="${primary}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M29 27.5L22.8 22.5" stroke="${primary}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<circle cx="10.5" cy="12" r="2" fill="${accent}"/><circle cx="29.5" cy="12" r="2" fill="${accentSoft}"/>` +
    `<circle cx="10.5" cy="28" r="2" fill="${primaryHover}"/><circle cx="29.5" cy="28" r="2" fill="${primaryHover}"/>` +
    `<path d="M20 14.5L25.2 20L20 25.5L14.8 20L20 14.5Z" fill="${canvas}" stroke="${accent}" stroke-width="1.75"/>` +
    `<circle cx="20" cy="20" r="2.2" fill="${accent}"/></svg>`;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    document.head.append(link);
  }
  link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
}
