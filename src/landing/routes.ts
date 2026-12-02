/**
 * Tiny path-based router for the public marketing pages. The app has no router library, so the
 * marketing site keeps its own `path` state and moves between pages with the History API.
 * Every path here is public; anything else still goes to the sign-in screen.
 */
const STATIC_PATHS = ['/', '/features', '/security', '/how-it-works', '/pricing'];

export function normalizePath(path: string): string {
  const clean = (path || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

/** True for every page the marketing site can show. App.tsx uses this to decide when to show it. */
export function isMarketingPath(path: string): boolean {
  return STATIC_PATHS.includes(normalizePath(path));
}

export const NAVIGATE_EVENT = 'lp:navigate';

export function navigate(to: string): void {
  if (normalizePath(window.location.pathname) === normalizePath(to) && !to.includes('#')) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  window.history.pushState({}, '', to);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}
