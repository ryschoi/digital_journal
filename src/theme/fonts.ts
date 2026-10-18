// Web: load Newsreader + Hanken Grotesk from Google Fonts (same request as
// docs/design-system.html), plus 42dot Sans for the day screen and Fragment Mono for its add-widget fan. The browser caches them, and until they arrive the
// fallback stacks in tokens.css apply, so rendering is never blocked.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,300..600;1,6..72,300..500&family=Hanken+Grotesk:wght@400;500;600&family=42dot+Sans:wght@400;600&family=Fragment+Mono&display=swap';

function addLink(attrs: Record<string, string>) {
  const link = document.createElement('link');
  Object.entries(attrs).forEach(([k, v]) => link.setAttribute(k, v));
  document.head.appendChild(link);
}

if (typeof document !== 'undefined' && !document.querySelector(`link[href="${FONTS_URL}"]`)) {
  addLink({ rel: 'preconnect', href: 'https://fonts.googleapis.com' });
  addLink({ rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' });
  addLink({ rel: 'stylesheet', href: FONTS_URL });
}

export function useAppFonts(): boolean {
  return true;
}
