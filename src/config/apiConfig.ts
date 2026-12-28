export type BackendConnectionStatus = 'connected' | 'unreachable' | 'misconfigured';
export type ApiConfigSource = 'same-origin' | 'env' | 'none';

/**
 * Legacy localStorage key from earlier builds that stored the backend URL per browser.
 * Kept solely so startup cleanup removes stale values.
 */
export const LEGACY_BACKEND_URL_STORAGE_KEY = 'autobuffer_backend_url';

export interface NormalizedApiUrlResult {
  valid: boolean;
  url: string;
  error?: string;
}

function isLocalhostHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '[::1]' ||
    lower === '::1'
  );
}

/**
 * Validates and normalizes a canonical backend API base URL (no trailing slash,
 * no embedded credentials, no query string or fragment, HTTPS required outside localhost).
 */
export function normalizeApiBaseUrl(raw?: string | null): NormalizedApiUrlResult {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    return { valid: true, url: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      valid: false,
      url: '',
      error: 'VITE_API_BASE_URL must be a valid absolute URL (for example https://your-backend.onrender.com).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      url: '',
      error: 'VITE_API_BASE_URL must use https:// (or http:// for localhost development).',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      url: '',
      error: 'VITE_API_BASE_URL must not include credentials.',
    };
  }

  if (parsed.search || parsed.hash) {
    return {
      valid: false,
      url: '',
      error: 'VITE_API_BASE_URL must not include query parameters or hash fragments.',
    };
  }

  if (parsed.protocol === 'http:' && !isLocalhostHostname(parsed.hostname)) {
    return {
      valid: false,
      url: '',
      error: 'VITE_API_BASE_URL must use https:// for non-localhost deployments.',
    };
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const normalized = `${parsed.origin}${normalizedPath === '/' ? '' : normalizedPath}`;
  return { valid: true, url: normalized };
}

export function readConfiguredApiBaseUrl(rawEnvValue?: string | null): NormalizedApiUrlResult {
  return normalizeApiBaseUrl(rawEnvValue);
}

/**
 * Identifies static hosting environments (GitHub Pages, Capacitor native shell, file://)
 * that cannot serve /api/* on the same origin and require VITE_API_BASE_URL at build time.
 */
export function isLikelyStaticSplitHost(
  hostname?: string,
  protocol?: string
): boolean {
  const host = (hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase();
  const proto = (protocol ?? (typeof window !== 'undefined' ? window.location.protocol : '')).toLowerCase();

  if (proto === 'file:' || proto === 'capacitor:' || proto === 'ionic:') {
    return true;
  }

  if (host.endsWith('.github.io')) {
    return true;
  }

  return false;
}

export function clearLegacyBackendUrlStorage(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_BACKEND_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage access errors
  }
}
