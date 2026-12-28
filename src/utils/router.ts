import type { WebsitePageSlug } from '../types/platform';

export type DashboardTab =
  | 'home'
  | 'studio'
  | 'library'
  | 'analytics'
  | 'calendar'
  | 'channels'
  | 'settings'
  | 'admin';

export type AppRoute =
  | { kind: 'public'; slug: WebsitePageSlug }
  | { kind: 'docs'; docSlug?: string }
  | { kind: 'roadmap'; tab?: 'board' | 'suggestions' | 'whats-new'; itemSlug?: string }
  | { kind: 'suggestions' }
  | { kind: 'faq' }
  | { kind: 'legal'; page: 'privacy' | 'terms' }
  | { kind: 'auth' }
  | { kind: 'login' }
  | { kind: 'register' }
  | { kind: 'invite'; code: string }
  | { kind: 'dashboard'; tab: DashboardTab }
  | { kind: 'not-found'; path: string };

export function getAppBasePath(): string {
  if (typeof window === 'undefined') return '';
  const host = window.location.hostname || '';
  const pathname = window.location.pathname || '/';
  if (host.endsWith('.github.io')) {
    const first = pathname.split('/').filter(Boolean)[0];
    return first ? `/${first}` : '';
  }
  const viteEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: { BASE_URL?: string } }).env
      : undefined;
  const rawBase = typeof viteEnv?.BASE_URL === 'string' ? viteEnv.BASE_URL : '';
  if (rawBase.startsWith('/') && rawBase !== '/') {
    const trimmed = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
    if (pathname === trimmed || pathname.startsWith(`${trimmed}/`)) {
      return trimmed;
    }
  }
  return '';
}

function stripBasePath(pathname: string): string {
  const pathOnly = (pathname || '/').split(/[?#]/)[0] || '/';
  const base = getAppBasePath();
  let rel = pathOnly;
  if (base && (rel === base || rel.startsWith(`${base}/`))) {
    rel = rel.slice(base.length);
  }
  if (!rel.startsWith('/')) rel = `/${rel}`;
  // Strip trailing slash except root
  if (rel.length > 1 && rel.endsWith('/')) {
    rel = rel.slice(0, -1);
  }
  return rel;
}

export function parseRoute(pathname: string): AppRoute {
  const rawRel = stripBasePath(pathname);
  const clean = rawRel.toLowerCase();

  if (clean === '/' || clean === '/home' || clean === '/index.html') {
    return { kind: 'public', slug: 'home' };
  }
  if (clean === '/about') return { kind: 'public', slug: 'about' };
  if (clean === '/features') return { kind: 'public', slug: 'features' };
  if (clean === '/pricing') return { kind: 'public', slug: 'pricing' };
  if (clean === '/contact') return { kind: 'public', slug: 'contact' };
  if (clean === '/docs' || clean === '/documentation') {
    return { kind: 'docs' };
  }
  const docsMatch = rawRel.match(/^\/docs\/([A-Za-z0-9-]+)$/i);
  if (docsMatch) {
    return { kind: 'docs', docSlug: docsMatch[1].toLowerCase() };
  }
  if (clean === '/roadmap') return { kind: 'roadmap' };
  if (clean === '/roadmap/suggestions' || clean === '/roadmap/boards') {
    return { kind: 'roadmap', tab: 'suggestions' };
  }
  if (clean === '/roadmap/whats-new' || clean === '/whats-new' || clean === '/changelog') {
    return { kind: 'roadmap', tab: 'whats-new' };
  }
  const roadmapItemMatch = rawRel.match(/^\/roadmap\/([A-Za-z0-9_-]+)$/i);
  if (roadmapItemMatch) {
    return { kind: 'roadmap', tab: 'board', itemSlug: roadmapItemMatch[1] };
  }
  if (clean === '/suggestions') return { kind: 'suggestions' };
  if (clean === '/faq') return { kind: 'faq' };
  if (clean === '/privacy' || clean === '/privacy-policy') return { kind: 'legal', page: 'privacy' };
  if (clean === '/terms' || clean === '/terms-of-service') return { kind: 'legal', page: 'terms' };
  if (clean === '/auth') return { kind: 'auth' };
  if (clean === '/login' || clean === '/signin') return { kind: 'login' };
  if (clean === '/register' || clean === '/signup' || clean === '/onboarding') {
    return { kind: 'register' };
  }

  const inviteMatch = rawRel.match(/^\/invite\/([A-Za-z0-9_-]+)$/i);
  if (inviteMatch) {
    return { kind: 'invite', code: inviteMatch[1] };
  }

  if (clean === '/admin' || clean === '/dashboard/admin') {
    return { kind: 'dashboard', tab: 'admin' };
  }
  if (clean === '/dashboard' || clean === '/dashboard/home') {
    return { kind: 'dashboard', tab: 'home' };
  }
  if (clean === '/dashboard/studio' || clean === '/dashboard/create') {
    return { kind: 'dashboard', tab: 'studio' };
  }
  if (clean === '/dashboard/library') {
    return { kind: 'dashboard', tab: 'library' };
  }
  if (clean === '/dashboard/analytics') {
    return { kind: 'dashboard', tab: 'analytics' };
  }
  if (clean === '/dashboard/calendar') {
    return { kind: 'dashboard', tab: 'calendar' };
  }
  if (clean === '/dashboard/social-accounts' || clean === '/dashboard/channels') {
    return { kind: 'dashboard', tab: 'channels' };
  }
  if (clean === '/dashboard/ai-studio' || clean === '/dashboard/ai') {
    return { kind: 'dashboard', tab: 'home' };
  }
  if (clean === '/dashboard/settings') {
    return { kind: 'dashboard', tab: 'settings' };
  }

  return { kind: 'not-found', path: rawRel };
}

export function routeToPath(route: AppRoute): string {
  switch (route.kind) {
    case 'public':
      return route.slug === 'home' ? '/' : `/${route.slug}`;
    case 'docs':
      return route.docSlug ? `/docs/${encodeURIComponent(route.docSlug)}` : '/docs';
    case 'roadmap':
      if (route.itemSlug) return `/roadmap/${encodeURIComponent(route.itemSlug)}`;
      if (route.tab === 'suggestions') return '/roadmap/suggestions';
      if (route.tab === 'whats-new') return '/roadmap/whats-new';
      return '/roadmap';
    case 'suggestions':
      return '/suggestions';
    case 'faq':
      return '/faq';
    case 'legal':
      return `/${route.page}`;
    case 'auth':
      return '/auth';
    case 'login':
      return '/login';
    case 'register':
      return '/register';
    case 'invite':
      return `/invite/${encodeURIComponent(route.code)}`;
    case 'dashboard': {
      switch (route.tab) {
        case 'home':
          return '/dashboard';
        case 'studio':
          return '/dashboard/studio';
        case 'library':
          return '/dashboard/library';
        case 'analytics':
          return '/dashboard/analytics';
        case 'calendar':
          return '/dashboard/calendar';
        case 'channels':
          return '/dashboard/social-accounts';
        case 'settings':
          return '/dashboard/settings';
        case 'admin':
          return '/dashboard/admin';
      }
    }
    case 'not-found':
      return route.path || '/404';
  }
}

export function tabToRoute(tab: DashboardTab): AppRoute {
  return { kind: 'dashboard', tab };
}

export function toAppHref(appPath: string): string {
  if (
    !appPath ||
    isExternalHref(appPath) ||
    appPath.startsWith('#') ||
    appPath.startsWith('mailto:')
  ) {
    return appPath;
  }
  const normalized = appPath.startsWith('/') ? appPath : `/${appPath}`;
  return `${getAppBasePath()}${normalized}`;
}

export function navigateToPath(appPath: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const full = toAppHref(appPath);
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (replace) {
    window.history.replaceState(null, '', full);
  } else if (current !== full) {
    window.history.pushState(null, '', full);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href) || /^mailto:/i.test(href);
}

export function restorePendingSpaPath(): string | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { __AUTOBUFFER_RESTORE_PATH__?: string };
  const restored = win.__AUTOBUFFER_RESTORE_PATH__;
  if (
    typeof restored === 'string' &&
    restored.startsWith('/') &&
    !restored.startsWith('//')
  ) {
    delete win.__AUTOBUFFER_RESTORE_PATH__;
    window.history.replaceState(null, '', `${getAppBasePath()}${restored}`);
    return restored;
  }
  return null;
}
