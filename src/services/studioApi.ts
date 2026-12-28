import {
  AdminAiProviderStatus,
  AdminAuditLog,
  AdminStats,
  AdminUserSummary,
  AiTextTask,
  AiTitleProviderId,
  AiTitleStudioRequest,
  AiTitleStudioResponse,
  CloudflareConnectionTestResult,
  ConcreteAiTitleProvider,
  PublicAiStatus,
  AppearanceSettings,
  AuthSnapshot,
  AuthUser,
  BufferChannel,
  BufferHistoryImportResult,
  BufferRateLimitInfo,
  CloudScheduledPost,
  BufferAnalyticsData,
  KeyStatus,
  OrganizationInvitation,
  OrganizationInvitationPreview,
  OrganizationMember,
  OrganizationPublicMatch,
  OrganizationRole,
  OrganizationSummary,
  PlatformPostOptions,
  SessionInfo,
  UserPreferences,
  WebsiteAssetItem,
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSiteSettings,
  WebsiteVersionSummary,
} from '../types';

import {
  ApiConfigSource,
  BackendConnectionStatus,
  clearLegacyBackendUrlStorage,
  isLikelyStaticSplitHost,
  readConfiguredApiBaseUrl,
} from '../config/apiConfig';
import {
  formatWebsiteApiError,
  normalizeAdminWebsitePages,
} from '../utils/websiteNormalization';

export type RuntimeMode = 'backend' | 'unconfigured';
export type { ApiConfigSource, BackendConnectionStatus };

const ENV_API_CONFIG = readConfiguredApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
const CONFIGURED_API_BASE = ENV_API_CONFIG.valid ? ENV_API_CONFIG.url : '';
const HEALTH_PROBE_TIMEOUT_MS = 15000;

let currentRuntimeMode: RuntimeMode = 'unconfigured';
let currentBackendStatus: BackendConnectionStatus = ENV_API_CONFIG.valid
  ? 'unreachable'
  : 'misconfigured';
let currentConfigSource: ApiConfigSource = CONFIGURED_API_BASE ? 'env' : 'none';
let currentConfigError: string | null = ENV_API_CONFIG.valid ? null : ENV_API_CONFIG.error || null;
let currentApiBase = CONFIGURED_API_BASE;
let lastHealthLatencyMs: number | null = null;
let lastHealthModel: string | null = null;
let lastHealthTextAiConfigured: boolean | null = null;

export function scrubLegacyBrowserSecrets(): void {
  const keysToRemove = [
    'autobuffer_ghp_buffer_key',
    'autobuffer_ghp_gemini_key',
    'autobuffer_ghp_channels',
    'autobuffer_scheduled_posts',
    'buffer_api_key',
    'buffer_saved_channels',
    'autobuffer_api_usage',
    'autobuffer_settings',
  ];
  for (const key of keysToRemove) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore storage access issues
    }
  }
  // Remove legacy per-browser backend URL override so all users share the canonical config
  clearLegacyBackendUrlStorage();
}

export interface RuntimeInfoSnapshot {
  mode: RuntimeMode;
  status: BackendConnectionStatus;
  backendUrl: string;
  hasEnvBackend: boolean;
  configSource: ApiConfigSource;
  configError: string | null;
  latencyMs: number | null;
  model: string | null;
  textAiConfigured: boolean | null;
}

export function getRuntimeInfo(): RuntimeInfoSnapshot {
  return {
    mode: currentRuntimeMode,
    status: currentBackendStatus,
    backendUrl: currentApiBase || CONFIGURED_API_BASE,
    hasEnvBackend: Boolean(CONFIGURED_API_BASE),
    configSource: currentConfigSource,
    configError: currentConfigError,
    latencyMs: lastHealthLatencyMs,
    model: lastHealthModel,
    textAiConfigured: lastHealthTextAiConfigured,
  };
}

function apiUrl(path: string): string {
  return `${currentApiBase}${path}`;
}

export function resolveBackendAssetUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/')) {
    const base = currentApiBase || CONFIGURED_API_BASE || '';
    return `${base}${trimmed}`;
  }
  return trimmed;
}

interface ProbeHealthResult {
  ok: boolean;
  nonJsonResponse: boolean;
  latencyMs: number;
  model?: string;
  textAiConfigured?: boolean;
}

async function probeHealth(baseUrl: string): Promise<ProbeHealthResult> {
  const controller = new AbortController();
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const timer = window.setTimeout(() => controller.abort(), HEALTH_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/api/health`, {
      credentials: baseUrl ? 'include' : 'same-origin',
      signal: controller.signal,
    });
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(0, Math.round(endedAt - startedAt));
    if (!res.ok) {
      return { ok: false, nonJsonResponse: false, latencyMs };
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, nonJsonResponse: true, latencyMs };
    }
    const data = await res.json();
    if (data?.status === 'ok') {
      return {
        ok: true,
        nonJsonResponse: false,
        latencyMs,
        model: typeof data.model === 'string' ? data.model : undefined,
        textAiConfigured:
          typeof data.textAiConfigured === 'boolean' ? data.textAiConfigured : undefined,
      };
    }
    return { ok: false, nonJsonResponse: false, latencyMs };
  } catch {
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      ok: false,
      nonJsonResponse: false,
      latencyMs: Math.max(0, Math.round(endedAt - startedAt)),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ResolveBackendResult {
  connected: boolean;
  mode: RuntimeMode;
  status: BackendConnectionStatus;
  backendUrl: string;
  configSource: ApiConfigSource;
  error?: string;
  latencyMs?: number;
  model?: string;
  textAiConfigured?: boolean;
}

export async function resolveStudioBackend(): Promise<ResolveBackendResult> {
  // Always discard any stale per-user backend override from earlier builds
  clearLegacyBackendUrlStorage();

  // 1. Invalid build-time VITE_API_BASE_URL -> explicit configuration error
  if (!ENV_API_CONFIG.valid) {
    currentRuntimeMode = 'unconfigured';
    currentBackendStatus = 'misconfigured';
    currentConfigSource = 'none';
    currentConfigError =
      ENV_API_CONFIG.error || 'The deployment backend URL (VITE_API_BASE_URL) is invalid.';
    currentApiBase = '';
    lastHealthLatencyMs = null;
    lastHealthModel = null;
    lastHealthTextAiConfigured = null;
    return {
      connected: false,
      mode: 'unconfigured',
      status: 'misconfigured',
      backendUrl: '',
      configSource: 'none',
      error: currentConfigError,
    };
  }

  // 2. Canonical build-time backend URL (GitHub Pages, Android APK, split hosting)
  if (CONFIGURED_API_BASE) {
    const probe = await probeHealth(CONFIGURED_API_BASE);
    currentApiBase = CONFIGURED_API_BASE;
    currentConfigSource = 'env';
    lastHealthLatencyMs = probe.latencyMs;

    if (probe.ok) {
      currentRuntimeMode = 'backend';
      currentBackendStatus = 'connected';
      currentConfigError = null;
      lastHealthModel = probe.model ?? null;
      lastHealthTextAiConfigured = probe.textAiConfigured ?? null;
      return {
        connected: true,
        mode: 'backend',
        status: 'connected',
        backendUrl: CONFIGURED_API_BASE,
        configSource: 'env',
        latencyMs: probe.latencyMs,
        model: probe.model,
        textAiConfigured: probe.textAiConfigured,
      };
    }

    currentRuntimeMode = 'unconfigured';
    currentBackendStatus = 'unreachable';
    currentConfigError =
      'The configured backend server did not respond. It may be starting up or temporarily unavailable.';
    lastHealthModel = null;
    lastHealthTextAiConfigured = null;
    return {
      connected: false,
      mode: 'unconfigured',
      status: 'unreachable',
      backendUrl: CONFIGURED_API_BASE,
      configSource: 'env',
      error: currentConfigError,
      latencyMs: probe.latencyMs,
    };
  }

  // 3. No build-time VITE_API_BASE_URL set: probe same-origin API (local dev / unified deployment)
  const sameOriginProbe = await probeHealth('');
  lastHealthLatencyMs = sameOriginProbe.latencyMs;

  if (sameOriginProbe.ok) {
    currentRuntimeMode = 'backend';
    currentBackendStatus = 'connected';
    currentConfigSource = 'same-origin';
    currentConfigError = null;
    currentApiBase = '';
    lastHealthModel = sameOriginProbe.model ?? null;
    lastHealthTextAiConfigured = sameOriginProbe.textAiConfigured ?? null;
    return {
      connected: true,
      mode: 'backend',
      status: 'connected',
      backendUrl: '',
      configSource: 'same-origin',
      latencyMs: sameOriginProbe.latencyMs,
      model: sameOriginProbe.model,
      textAiConfigured: sameOriginProbe.textAiConfigured,
    };
  }

  currentRuntimeMode = 'unconfigured';
  currentConfigSource = 'none';
  currentApiBase = '';
  lastHealthModel = null;
  lastHealthTextAiConfigured = null;

  // On static split hosts (GitHub Pages / Capacitor) or when SPA HTML is returned for /api/health,
  // treat this as missing build-time configuration rather than prompting end users.
  if (isLikelyStaticSplitHost() || sameOriginProbe.nonJsonResponse) {
    currentBackendStatus = 'misconfigured';
    currentConfigError =
      'This deployment is missing its canonical backend URL (VITE_API_BASE_URL). Configure it in the deployment build variables and rebuild the site.';
    return {
      connected: false,
      mode: 'unconfigured',
      status: 'misconfigured',
      backendUrl: '',
      configSource: 'none',
      error: currentConfigError,
      latencyMs: sameOriginProbe.latencyMs,
    };
  }

  currentBackendStatus = 'unreachable';
  currentConfigError =
    'The studio backend server is currently unreachable. It may be starting up or offline.';
  return {
    connected: false,
    mode: 'unconfigured',
    status: 'unreachable',
    backendUrl: '',
    configSource: 'none',
    error: currentConfigError,
    latencyMs: sameOriginProbe.latencyMs,
  };
}

export async function probeBackendHealthDetailed(): Promise<ResolveBackendResult> {
  return resolveStudioBackend();
}

async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T & { success?: boolean; error?: string; errorCode?: string; status?: number }> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };

  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-Requested-With'] = 'AutoBuffer';
    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    method,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  return {
    ...data,
    status: res.status,
    success: typeof data.success === 'boolean' ? data.success : res.ok,
  };
}

// ==========================================
// Authentication & Session APIs
// ==========================================

export async function fetchCurrentSession(): Promise<
  AuthSnapshot & {
    backendReachable: boolean;
    backendStatus: BackendConnectionStatus;
    backendError?: string;
  }
> {
  const backend = await resolveStudioBackend();
  if (!backend.connected) {
    return {
      backendReachable: false,
      backendStatus: backend.status,
      backendError: backend.error,
      authenticated: false,
    };
  }

  try {
    const data = await apiFetch<AuthSnapshot>('/api/auth/me');
    return {
      backendReachable: true,
      backendStatus: 'connected',
      authenticated: Boolean(data.authenticated),
      needsAdminBootstrap: Boolean(data.needsAdminBootstrap),
      isNewUser: Boolean(data.isNewUser),
      user: data.user,
      preferences: data.preferences,
      keyStatus: data.keyStatus,
      channels: data.channels,
      scheduledPosts: data.scheduledPosts,
      organizations: data.organizations,
      activeOrgId: data.activeOrgId,
      activeOrgRole: data.activeOrgRole,
    };
  } catch {
    return {
      backendReachable: false,
      backendStatus: 'unreachable',
      backendError:
        'Could not complete session check against the studio backend. Please retry in a moment.',
      authenticated: false,
    };
  }
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<AuthSnapshot & { success: boolean; error?: string; errorCode?: string }> {
  const data = await apiFetch<AuthSnapshot>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return {
    ...data,
    success: Boolean(data.success),
    authenticated: Boolean(data.success && data.user),
  };
}

export async function registerAccount(
  displayName: string,
  email: string,
  password: string,
  companyName?: string,
  options?: {
    skipPersonalOrg?: boolean;
    bufferToken?: string;
    requireBufferKey?: boolean;
    acceptedTermsVersion?: string;
    acceptedPrivacyVersion?: string;
  }
): Promise<AuthSnapshot & { success: boolean; error?: string; errorCode?: string; status?: number }> {
  const data = await apiFetch<AuthSnapshot>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      displayName,
      email,
      password,
      companyName,
      skipPersonalOrg: options?.skipPersonalOrg,
      bufferToken: options?.bufferToken,
      requireBufferKey: options?.requireBufferKey,
      acceptedTermsVersion: options?.acceptedTermsVersion,
      acceptedPrivacyVersion: options?.acceptedPrivacyVersion,
    }),
  });
  return {
    ...data,
    success: Boolean(data.success),
    authenticated: Boolean(data.success && data.user),
  };
}

export async function bootstrapFirstAdmin(
  displayName: string,
  email: string,
  password: string,
  companyName?: string
): Promise<AuthSnapshot & { success: boolean; error?: string }> {
  const data = await apiFetch<AuthSnapshot>('/api/auth/bootstrap-admin', {
    method: 'POST',
    body: JSON.stringify({ displayName, email, password, companyName }),
  });
  return {
    ...data,
    success: Boolean(data.success),
    authenticated: Boolean(data.success && data.user),
  };
}

export async function logoutSession(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
}

export async function markWelcomeAnimationSeen(): Promise<void> {
  await apiFetch('/api/auth/welcome-seen', { method: 'POST', body: '{}' }).catch(() => {});
}

export async function requestPasswordReset(email: string): Promise<{
  success: boolean;
  message?: string;
  error?: string;
}> {
  const data = await apiFetch<{ message?: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return {
    success: Boolean(data.success),
    message: data.message,
    error: data.error,
  };
}

export async function completePasswordReset(
  token: string,
  newPassword: string
): Promise<AuthSnapshot & { success: boolean; error?: string }> {
  const data = await apiFetch<AuthSnapshot>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
  return {
    ...data,
    success: Boolean(data.success),
    authenticated: Boolean(data.success && data.user),
  };
}

// ==========================================
// Account Settings, Sessions & Cloud Sync
// ==========================================

export async function updateAccountProfile(payload: {
  displayName?: string;
  email?: string;
  currentPassword?: string;
}): Promise<{ success: boolean; user?: AuthUser; error?: string }> {
  const data = await apiFetch<{ user?: AuthUser }>('/api/account/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return { success: Boolean(data.success), user: data.user, error: data.error };
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  const data = await apiFetch('/api/account/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return { success: Boolean(data.success), error: data.error };
}

export async function listActiveSessions(): Promise<{
  success: boolean;
  sessions: SessionInfo[];
  error?: string;
}> {
  const data = await apiFetch<{ sessions?: SessionInfo[] }>('/api/account/sessions');
  return {
    success: Boolean(data.success),
    sessions: data.sessions || [],
    error: data.error,
  };
}

export async function revokeActiveSession(sessionId: string): Promise<{ success: boolean }> {
  const data = await apiFetch(`/api/account/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  return { success: Boolean(data.success) };
}

export async function saveCloudPreferences(
  prefs: Partial<UserPreferences>
): Promise<{ success: boolean; preferences?: UserPreferences }> {
  const data = await apiFetch<{ preferences?: UserPreferences }>('/api/account/preferences', {
    method: 'PUT',
    body: JSON.stringify(prefs),
  });
  return { success: Boolean(data.success), preferences: data.preferences };
}

export async function updateOnboardingProgress(payload: {
  onboardingStep?: number;
  onboardingCompleted?: boolean;
  companyName?: string;
}): Promise<{ success: boolean; user?: AuthUser; error?: string }> {
  const data = await apiFetch<{ user?: AuthUser }>('/api/account/onboarding', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return { success: Boolean(data.success), user: data.user, error: data.error };
}

export async function uploadCustomWallpaper(
  blob: Blob,
  filename = 'wallpaper.webp'
): Promise<{
  success: boolean;
  version?: string;
  mimeType?: string;
  sizeBytes?: number;
  appearance?: AppearanceSettings;
  error?: string;
}> {
  const form = new FormData();
  form.append('wallpaper', blob, filename);
  const data = await apiFetch<{
    version?: string;
    mimeType?: string;
    sizeBytes?: number;
    appearance?: AppearanceSettings;
  }>('/api/account/wallpaper', {
    method: 'POST',
    body: form,
  });
  return {
    success: Boolean(data.success),
    version: data.version,
    mimeType: data.mimeType,
    sizeBytes: data.sizeBytes,
    appearance: data.appearance,
    error: data.error,
  };
}

export async function fetchCustomWallpaperBlob(ifNoneMatch?: string | null): Promise<{
  status: number;
  notModified?: boolean;
  version?: string;
  mimeType?: string;
  blob?: Blob;
}> {
  const headers: Record<string, string> = {};
  if (ifNoneMatch) {
    headers['If-None-Match'] = `"${ifNoneMatch.replace(/^"|"$/g, '')}"`;
  }
  const res = await fetch(apiUrl('/api/account/wallpaper'), {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  if (res.status === 304) {
    return {
      status: 304,
      notModified: true,
      version: res.headers.get('X-Wallpaper-Version') || ifNoneMatch || undefined,
    };
  }
  if (!res.ok) {
    return { status: res.status };
  }
  const blob = await res.blob();
  const etag = res.headers.get('ETag')?.replace(/^"|"$/g, '');
  const version = res.headers.get('X-Wallpaper-Version') || etag || undefined;
  const mimeType = res.headers.get('Content-Type') || blob.type || 'image/webp';
  return { status: res.status, version, mimeType, blob };
}

export async function deleteCustomWallpaperApi(): Promise<{
  success: boolean;
  appearance?: AppearanceSettings;
  error?: string;
}> {
  const data = await apiFetch<{ appearance?: AppearanceSettings }>('/api/account/wallpaper', {
    method: 'DELETE',
  });
  return { success: Boolean(data.success), appearance: data.appearance, error: data.error };
}

export async function removeSavedChannel(channelId: string): Promise<{
  success: boolean;
  channels?: BufferChannel[];
  error?: string;
}> {
  const data = await apiFetch<{ channels?: BufferChannel[] }>(
    `/api/account/channels/${encodeURIComponent(channelId)}`,
    { method: 'DELETE' }
  );
  return {
    success: Boolean(data.success),
    channels: data.channels,
    error: data.error,
  };
}

export async function createCloudPost(
  post: CloudScheduledPost
): Promise<{ success: boolean; post?: CloudScheduledPost; error?: string }> {
  const data = await apiFetch<{ post?: CloudScheduledPost }>('/api/posts', {
    method: 'POST',
    body: JSON.stringify(post),
  });
  return { success: Boolean(data.success), post: data.post, error: data.error };
}

export async function updateCloudPost(
  postId: string,
  updates: Partial<CloudScheduledPost>
): Promise<{ success: boolean; post?: CloudScheduledPost; error?: string }> {
  const data = await apiFetch<{ post?: CloudScheduledPost }>(
    `/api/posts/${encodeURIComponent(postId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return { success: Boolean(data.success), post: data.post, error: data.error };
}

export async function deleteCloudPost(postId: string): Promise<{ success: boolean; error?: string }> {
  const data = await apiFetch(`/api/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  });
  return { success: Boolean(data.success), error: data.error };
}

// ==========================================
// Per-User Encrypted Buffer & Gemini Keys
// ==========================================

export async function connectBufferKey(token: string): Promise<{
  success: boolean;
  channels?: BufferChannel[];
  rateLimit?: BufferRateLimitInfo;
  maskedKey?: string;
  error?: string;
}> {
  const cleaned = token.trim().replace(/^bearer\s+/i, '');
  const data = await apiFetch<{
    channels?: BufferChannel[];
    rateLimit?: BufferRateLimitInfo;
    maskedKey?: string;
  }>('/api/keys/buffer', {
    method: 'POST',
    body: JSON.stringify({ token: cleaned }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'Buffer key could not be verified.' };
  }
  return {
    success: true,
    channels: data.channels || [],
    rateLimit: data.rateLimit,
    maskedKey: data.maskedKey,
  };
}

export async function loadBufferBootstrap(forceRefresh = false): Promise<{
  success: boolean;
  unauthorized?: boolean;
  channels: BufferChannel[];
  rateLimit?: BufferRateLimitInfo;
  error?: string;
}> {
  const path = forceRefresh ? '/api/buffer/channels?refresh=true' : '/api/buffer/bootstrap';
  const data = await apiFetch<{
    channels?: BufferChannel[];
    rateLimit?: BufferRateLimitInfo;
  }>(path);
  if (data.status === 401) {
    return { success: false, unauthorized: true, channels: [] };
  }
  if (!data.success) {
    return { success: false, channels: [], error: data.error };
  }
  return {
    success: true,
    channels: data.channels || [],
    rateLimit: data.rateLimit,
  };
}

export async function fetchBufferAnalytics(params?: {
  startDate?: string;
  endDate?: string;
  channelIds?: string[];
}): Promise<BufferAnalyticsData> {
  const qs = new URLSearchParams();
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  if (params?.channelIds && params.channelIds.length > 0) {
    qs.set('channelIds', params.channelIds.join(','));
  }
  const query = qs.toString();
  const data = await apiFetch<BufferAnalyticsData>(`/api/buffer/analytics${query ? `?${query}` : ''}`);
  return {
    metricsUpdatedAt: data.metricsUpdatedAt,
    metrics: Array.isArray(data.metrics) ? data.metrics : [],
    posts: Array.isArray(data.posts) ? data.posts : [],
    rateLimit: data.rateLimit,
    disconnected: Boolean(data.disconnected),
    error: data.error,
  };
}

export async function importBufferMonthlyHistory(
  timeZone?: string
): Promise<BufferHistoryImportResult> {
  const tz =
    timeZone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC') ||
    'UTC';
  const data = await apiFetch<BufferHistoryImportResult>('/api/buffer/import-history', {
    method: 'POST',
    body: JSON.stringify({ timeZone: tz }),
  });
  return {
    success: Boolean(data.success),
    importedCount: Number(data.importedCount || 0),
    skippedCount: Number(data.skippedCount || 0),
    totalFoundInMonth: Number(data.totalFoundInMonth || 0),
    pagesFetched: Number(data.pagesFetched || 0),
    missingSentAtCount: Number(data.missingSentAtCount || 0),
    partial: Boolean(data.partial),
    retryAfterSeconds: data.retryAfterSeconds,
    channelWarnings: Array.isArray(data.channelWarnings) ? data.channelWarnings : [],
    monthLabel: data.monthLabel,
    resolvedTimeZone: data.resolvedTimeZone,
    rateLimit: data.rateLimit,
    posts: Array.isArray(data.posts) ? data.posts : undefined,
    error: data.error,
  };
}

export async function connectGeminiKey(apiKey: string): Promise<{
  success: boolean;
  model?: string;
  maskedKey?: string;
  error?: string;
}> {
  const data = await apiFetch<{ model?: string; maskedKey?: string }>('/api/keys/gemini', {
    method: 'POST',
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'Gemini key could not be verified.' };
  }
  return { success: true, model: data.model, maskedKey: data.maskedKey };
}

export async function connectOpenaiKey(apiKey: string): Promise<{
  success: boolean;
  model?: string;
  maskedKey?: string;
  error?: string;
}> {
  const data = await apiFetch<{ model?: string; maskedKey?: string }>('/api/keys/openai', {
    method: 'POST',
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'OpenAI key could not be verified.' };
  }
  return { success: true, model: data.model, maskedKey: data.maskedKey };
}

export async function connectDeepseekKey(apiKey: string): Promise<{
  success: boolean;
  model?: string;
  maskedKey?: string;
  error?: string;
}> {
  const data = await apiFetch<{ model?: string; maskedKey?: string }>('/api/keys/deepseek', {
    method: 'POST',
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'DeepSeek key could not be verified.' };
  }
  return { success: true, model: data.model, maskedKey: data.maskedKey };
}

export async function clearIntegrationKey(
  target: 'buffer' | 'gemini' | 'openai' | 'deepseek' | 'all'
): Promise<KeyStatus> {
  const data = await apiFetch<KeyStatus>('/api/keys/clear', {
    method: 'POST',
    body: JSON.stringify({ target }),
  });
  return {
    hasBufferKey: Boolean(data.hasBufferKey),
    hasGeminiKey: Boolean(data.hasGeminiKey),
    hasOpenaiKey: Boolean(data.hasOpenaiKey),
    hasDeepseekKey: Boolean(data.hasDeepseekKey),
    bufferKeyMask: data.bufferKeyMask ?? null,
    geminiKeyMask: data.geminiKeyMask ?? null,
    openaiKeyMask: data.openaiKeyMask ?? null,
    deepseekKeyMask: data.deepseekKeyMask ?? null,
  };
}

// ==========================================
// Video Upload & Gemini Files API Analysis
// ==========================================

export interface VideoUploadProgress {
  pct: number | null;
  loaded: number;
  total: number;
  computable: boolean;
}

export interface VideoAnalysisResponse {
  success: boolean;
  uploadId?: string;
  publicVideoUrl?: string;
  title?: string;
  alternatives?: string[];
  content_summary?: string;
  model?: string;
  requiresGeminiKey?: boolean;
  errorCode?: string;
  error?: string;
}

export function uploadVideoFile(params: {
  file: File;
  onUploadProgress: (progress: VideoUploadProgress) => void;
  registerXhr?: (xhr: XMLHttpRequest | null) => void;
}): Promise<VideoAnalysisResponse> {
  const { file, onUploadProgress, registerXhr } = params;

  if (currentRuntimeMode !== 'backend') {
    return Promise.resolve({
      success: false,
      errorCode: 'BACKEND_UNREACHABLE',
      error:
        'BufferPlus server is temporarily unreachable. Please try again in a moment.',
    });
  }

  return new Promise((resolve) => {
    const formData = new FormData();
    formData.append('video', file);
    const endpoint = apiUrl('/api/videos/upload');

    const xhr = new XMLHttpRequest();
    registerXhr?.(xhr);
    xhr.open('POST', endpoint, true);
    xhr.withCredentials = true;
    xhr.timeout = 180_000;
    xhr.setRequestHeader('X-Requested-With', 'AutoBuffer');

    let settled = false;
    let lastProgressAt = Date.now();
    const stallTimer = window.setInterval(() => {
      if (!settled && Date.now() - lastProgressAt > 45_000) {
        try {
          xhr.abort();
        } catch {
          // ignore
        }
        finish({
          success: false,
          errorCode: 'UPLOAD_TIMEOUT',
          error: 'Upload stalled for 45 seconds without progress. Check your network and try again.',
        });
      }
    }, 5000);

    const finish = (result: VideoAnalysisResponse) => {
      if (settled) return;
      settled = true;
      window.clearInterval(stallTimer);
      registerXhr?.(null);
      resolve(result);
    };

    xhr.upload.onprogress = (evt) => {
      lastProgressAt = Date.now();
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(100, Math.max(0, Math.round((evt.loaded / evt.total) * 100)));
        onUploadProgress({
          pct,
          loaded: evt.loaded,
          total: evt.total,
          computable: true,
        });
      } else {
        onUploadProgress({
          pct: null,
          loaded: evt.loaded || 0,
          total: file.size || 0,
          computable: false,
        });
      }
    };

    xhr.upload.onload = () => {
      lastProgressAt = Date.now();
      onUploadProgress({
        pct: 100,
        loaded: file.size,
        total: file.size,
        computable: true,
      });
    };

    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = null;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const errCode =
          data?.errorCode ||
          (xhr.status === 401
            ? 'UNAUTHENTICATED'
            : xhr.status === 413
            ? 'FILE_TOO_LARGE'
            : 'TRANSIENT_ERROR');
        finish({
          success: false,
          errorCode: errCode,
          error:
            data?.error ||
            `Upload failed (HTTP ${xhr.status || 0}). Verify your backend connection and retry.`,
        });
        return;
      }

      if (!data || typeof data.success !== 'boolean') {
        finish({
          success: false,
          errorCode: 'TRANSIENT_ERROR',
          error: 'Upload server returned an invalid response. Please retry.',
        });
        return;
      }

      finish(data);
    };

    xhr.ontimeout = () => {
      finish({
        success: false,
        errorCode: 'UPLOAD_TIMEOUT',
        error: 'Video upload timed out. Try a faster connection or a smaller video file.',
      });
    };

    xhr.onabort = () => {
      finish({
        success: false,
        errorCode: 'UPLOAD_ABORTED',
        error: 'Video upload was cancelled.',
      });
    };

    xhr.onerror = () => {
      finish({
        success: false,
        errorCode: 'TRANSIENT_ERROR',
        error: 'Network connection interrupted while uploading the video. Please try again.',
      });
    };

    xhr.send(formData);
  });
}

export async function analyzeExistingVideo(params: {
  uploadId: string;
  regenerate: boolean;
  onPhaseChange: (phase: 'processing' | 'analyzing' | 'generating') => void;
  signal?: AbortSignal;
}): Promise<VideoAnalysisResponse> {
  const { uploadId, regenerate, onPhaseChange, signal } = params;

  onPhaseChange('processing');
  const controller = new AbortController();
  const abortTimer = window.setTimeout(() => controller.abort(), 180_000);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const t1 = window.setTimeout(() => onPhaseChange('analyzing'), 1800);
  const t2 = window.setTimeout(() => onPhaseChange('generating'), 6000);
  try {
    return await apiFetch<VideoAnalysisResponse>('/api/gemini/analyze-video', {
      method: 'POST',
      signal: controller.signal,
      body: JSON.stringify({ uploadId, regenerate }),
    });
  } catch (err: any) {
    return {
      success: false,
      uploadId,
      errorCode: err?.name === 'AbortError' ? 'UPLOAD_ABORTED' : 'TRANSIENT_ERROR',
      error:
        err?.name === 'AbortError'
          ? 'Video analysis was cancelled or timed out. Your video is still uploaded — click Retry analysis.'
          : 'Network error communicating with Gemini service. Please retry.',
    };
  } finally {
    window.clearTimeout(abortTimer);
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function uploadAndAnalyzeVideo(params: {
  file: File;
  hasGeminiKey: boolean;
  onUploadProgress: (pct: number, info?: VideoUploadProgress) => void;
  onPhaseChange: (phase: 'uploading' | 'processing' | 'analyzing' | 'generating') => void;
  registerXhr?: (xhr: XMLHttpRequest | null) => void;
}): Promise<VideoAnalysisResponse> {
  const { file, hasGeminiKey, onUploadProgress, onPhaseChange, registerXhr } = params;

  onPhaseChange('uploading');
  const uploadRes = await uploadVideoFile({
    file,
    onUploadProgress: (progress) => {
      onUploadProgress(progress.pct ?? 0, progress);
    },
    registerXhr,
  });

  if (!uploadRes.success || !uploadRes.uploadId) {
    return uploadRes;
  }

  if (!hasGeminiKey) {
    return uploadRes;
  }

  const analysisRes = await analyzeExistingVideo({
    uploadId: uploadRes.uploadId,
    regenerate: false,
    onPhaseChange: (phase) => onPhaseChange(phase),
  });

  return {
    ...analysisRes,
    uploadId: uploadRes.uploadId,
    publicVideoUrl: analysisRes.publicVideoUrl || uploadRes.publicVideoUrl,
  };
}

// ==========================================
// Buffer Scheduling, Editing, Deleting
// ==========================================

export async function scheduleBufferPosts(payload: {
  channelIds: string[];
  channelServices: Record<string, string>;
  text: string;
  uploadId: string;
  thumbnailOffset: number;
  schedulingType: 'automatic' | 'custom';
  dueAt?: string;
  platformOptions: PlatformPostOptions;
}): Promise<{
  success: boolean;
  results?: Array<{ channelId: string; success: boolean; post?: { id: string } }>;
  rateLimit?: BufferRateLimitInfo;
  localOnlyStatic?: boolean;
  error?: string;
}> {
  return await apiFetch('/api/buffer/posts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateBufferPostRemote(
  postId: string,
  updates: { text: string; dueAt: string }
): Promise<{ success: boolean; error?: string; rateLimit?: BufferRateLimitInfo }> {
  return await apiFetch(`/api/buffer/posts/${encodeURIComponent(postId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function deleteBufferPostRemote(
  postId: string
): Promise<{ success: boolean; rateLimit?: BufferRateLimitInfo }> {
  return await apiFetch(`/api/buffer/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  });
}

// ==========================================
// Admin Console APIs (Strictly Verified Server-Side)
// ==========================================

export async function fetchAdminOverview(): Promise<{
  success: boolean;
  stats?: AdminStats;
  auditLogs?: AdminAuditLog[];
  error?: string;
  status?: number;
}> {
  return await apiFetch('/api/admin/overview');
}

export async function fetchAdminUsers(params?: {
  q?: string;
  status?: 'all' | 'active' | 'suspended' | 'admin';
}): Promise<{
  success: boolean;
  users?: AdminUserSummary[];
  error?: string;
  status?: number;
}> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.status) qs.set('status', params.status);
  const query = qs.toString();
  return await apiFetch(`/api/admin/users${query ? `?${query}` : ''}`);
}

export async function adminSuspendUser(
  userId: string
): Promise<{ success: boolean; revokedSessions?: number; error?: string }> {
  return await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/suspend`, {
    method: 'POST',
    body: '{}',
  });
}

export async function adminReactivateUser(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/reactivate`, {
    method: 'POST',
    body: '{}',
  });
}

export async function adminUpdateUserRole(
  userId: string,
  role: 'admin' | 'user'
): Promise<{ success: boolean; role?: 'admin' | 'user'; error?: string }> {
  return await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
}

export async function adminRevokeUserSessions(
  userId: string
): Promise<{ success: boolean; revokedCount?: number; error?: string }> {
  return await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, {
    method: 'POST',
    body: '{}',
  });
}

export async function adminIssueResetLink(
  userId: string
): Promise<{ success: boolean; resetUrl?: string; token?: string; error?: string }> {
  return await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-link`, {
    method: 'POST',
    body: '{}',
  });
}

export async function adminDeleteUser(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

// ==========================================
// Centralized AI Text Generation (Cloudflare)
// Video analysis stays on /api/gemini/analyze-video
// ==========================================

export async function fetchAiStatus(): Promise<{
  success: boolean;
  error?: string;
} & Partial<PublicAiStatus>> {
  return await apiFetch('/api/ai/status');
}

export async function saveAiProviderPreference(
  preferredAiTitleProvider: AiTitleProviderId
): Promise<{ success: boolean; preferredAiTitleProvider?: AiTitleProviderId; error?: string }> {
  return await apiFetch('/api/ai/preference', {
    method: 'PUT',
    body: JSON.stringify({ preferredAiTitleProvider }),
  });
}

export async function testAiProviderApi(payload: {
  provider: ConcreteAiTitleProvider;
  apiKey?: string;
}): Promise<{
  success: boolean;
  provider?: ConcreteAiTitleProvider;
  model?: string;
  latencyMs?: number;
  error?: string;
}> {
  return await apiFetch('/api/ai/test-provider', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function generateSeoTitlesApi(
  payload: AiTitleStudioRequest
): Promise<Partial<AiTitleStudioResponse> & { success: boolean; error?: string; errorCode?: string }> {
  return await apiFetch('/api/ai/generate-titles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function generateAiTextApi(payload: {
  task: AiTextTask;
  input: string;
  platform?: string;
  tone?: string;
  instructions?: string;
}): Promise<{
  success: boolean;
  text?: string;
  variations?: string[];
  provider?: 'cloudflare';
  model?: string;
  latencyMs?: number;
  errorCode?: string;
  error?: string;
}> {
  return await apiFetch('/api/ai/generate-text', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminAiStatus(): Promise<{
  success: boolean;
  error?: string;
  status?: number;
} & Partial<AdminAiProviderStatus>> {
  return await apiFetch('/api/admin/ai/status');
}

export async function testAdminCloudflareAi(model?: string): Promise<{
  success: boolean;
  testResult?: CloudflareConnectionTestResult;
  textProvider?: AdminAiProviderStatus['textProvider'];
  error?: string;
}> {
  return await apiFetch('/api/admin/ai/cloudflare/test', {
    method: 'POST',
    body: JSON.stringify(model ? { model } : {}),
  });
}

export async function updateAdminAiModel(payload: {
  textModel?: string;
  resetToEnv?: boolean;
  defaultTitleProvider?: ConcreteAiTitleProvider;
}): Promise<{
  success: boolean;
  error?: string;
} & Partial<AdminAiProviderStatus>> {
  return await apiFetch('/api/admin/ai/config', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// ==========================================
// Public Website CMS & Admin Website Builder
// ==========================================

export interface AdminWebsitePageBundle {
  slug: WebsitePageSlug;
  draft: WebsitePageContent;
  published: WebsitePageContent;
  currentVersion: number;
  hasUnpublishedChanges: boolean;
  updatedAt: number;
  publishedAt: number;
}

export interface ContactSubmissionItem {
  id: string;
  name: string;
  email: string;
  subject?: string;
  category?: string;
  company: string;
  message: string;
  emailDelivered?: boolean;
  createdAt: number;
}

export async function fetchPublicWebsiteNav(): Promise<{
  success: boolean;
  settings?: WebsiteSiteSettings;
  publishedAt?: number;
}> {
  if (currentRuntimeMode !== 'backend' && !CONFIGURED_API_BASE) {
    return { success: false };
  }
  return await apiFetch('/api/public/website-nav');
}

export async function fetchPublicWebsitePage(slug: WebsitePageSlug): Promise<{
  success: boolean;
  page?: WebsitePageContent;
  settings?: WebsiteSiteSettings;
  version?: number;
  publishedAt?: number;
}> {
  if (currentRuntimeMode !== 'backend' && !CONFIGURED_API_BASE) {
    return { success: false };
  }
  return await apiFetch(`/api/public/website/${encodeURIComponent(slug)}`);
}

export async function fetchPublicCapabilities(): Promise<{
  success: boolean;
  [key: string]: any;
}> {
  if (currentRuntimeMode !== 'backend' && !CONFIGURED_API_BASE) {
    return { success: false };
  }
  return await apiFetch('/api/public/capabilities');
}

export async function submitContactForm(payload: {
  name: string;
  email: string;
  subject?: string;
  category?: 'general' | 'technical' | 'bug' | 'billing' | 'feature';
  company?: string;
  message: string;
  website?: string;
}): Promise<{
  success: boolean;
  id?: string;
  emailDelivered?: boolean;
  emailConfigured?: boolean;
  message?: string;
  error?: string;
}> {
  return await apiFetch('/api/public/contact', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitSuggestionForm(payload: {
  title: string;
  category: 'feature' | 'integration' | 'ai' | 'mobile' | 'ui' | 'other';
  description: string;
  supportingInfo?: string;
  website?: string;
}): Promise<{ success: boolean; id?: string; message?: string; error?: string }> {
  return await apiFetch('/api/public/suggestions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchBillingPlans(): Promise<{
  success: boolean;
  providerConfigured?: boolean;
  providerName?: 'stripe' | 'unconfigured';
  trialDays?: number;
  pricingOrderNotice?: string;
  plans?: any[];
  comparison?: any[];
}> {
  if (currentRuntimeMode !== 'backend' && !CONFIGURED_API_BASE) {
    return { success: false };
  }
  return await apiFetch('/api/billing/plans');
}

export async function fetchBillingStatus(): Promise<{
  success: boolean;
  providerConfigured?: boolean;
  subscription?: {
    planId: string;
    billingInterval: 'monthly' | 'yearly';
    status: string;
    trialEndsAt: number | null;
    currentPeriodEnd: number | null;
    cancelAtPeriodEnd: boolean;
  };
  error?: string;
}> {
  return await apiFetch('/api/billing/status');
}

export async function startBillingCheckout(payload: {
  planId: 'creator' | 'pro';
  interval: 'monthly' | 'yearly';
}): Promise<{
  success: boolean;
  checkoutUrl?: string;
  errorCode?: string;
  error?: string;
}> {
  return await apiFetch('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export { normalizeAdminWebsitePages };

export async function fetchAdminWebsiteData(): Promise<{
  success: boolean;
  status?: number;
  pages?: AdminWebsitePageBundle[];
  settings?: {
    draft: WebsiteSiteSettings;
    published: WebsiteSiteSettings;
    hasUnpublishedChanges: boolean;
  };
  assets?: WebsiteAssetItem[];
  contactSubmissions?: ContactSubmissionItem[];
  error?: string;
}> {
  const res = await apiFetch<any>('/api/admin/website/pages');
  if (!res.success) {
    return {
      success: false,
      status: res.status,
      error: formatWebsiteApiError(res, 'Could not load website editor data'),
    };
  }

  const normalizedPages = normalizeAdminWebsitePages(res.pages);
  if (normalizedPages.length === 0) {
    return {
      success: false,
      status: res.status,
      error: 'Website editor data returned no editable pages.',
    };
  }

  return {
    success: true,
    status: res.status,
    pages: normalizedPages,
    settings: res.settings,
    assets: Array.isArray(res.assets) ? res.assets : [],
    contactSubmissions: Array.isArray(res.contactSubmissions) ? res.contactSubmissions : [],
  };
}

export async function saveWebsiteDraft(
  slug: WebsitePageSlug,
  page: WebsitePageContent
): Promise<{ success: boolean; status?: number; page?: WebsitePageContent; error?: string }> {
  const res = await apiFetch<{ page?: WebsitePageContent }>(
    `/api/admin/website/pages/${encodeURIComponent(slug)}/draft`,
    {
      method: 'PUT',
      body: JSON.stringify({ page }),
    }
  );
  if (!res.success) {
    return { ...res, success: false, error: formatWebsiteApiError(res, 'Could not save draft') };
  }
  return { ...res, success: true };
}

export async function publishWebsitePage(
  slug: WebsitePageSlug,
  page?: WebsitePageContent,
  summary?: string
): Promise<{
  success: boolean;
  status?: number;
  page?: WebsitePageContent;
  version?: number;
  error?: string;
}> {
  const res = await apiFetch<{ page?: WebsitePageContent; version?: number }>(
    `/api/admin/website/pages/${encodeURIComponent(slug)}/publish`,
    {
      method: 'POST',
      body: JSON.stringify({ page, summary }),
    }
  );
  if (!res.success) {
    return { ...res, success: false, error: formatWebsiteApiError(res, 'Could not publish page') };
  }
  return { ...res, success: true };
}

export async function fetchWebsiteVersions(slug: WebsitePageSlug): Promise<{
  success: boolean;
  status?: number;
  versions?: WebsiteVersionSummary[];
  error?: string;
}> {
  const res = await apiFetch<{ versions?: WebsiteVersionSummary[] }>(
    `/api/admin/website/pages/${encodeURIComponent(slug)}/versions`
  );
  if (!res.success) {
    return {
      ...res,
      success: false,
      error: formatWebsiteApiError(res, 'Could not load version history'),
    };
  }
  return { ...res, success: true };
}

export async function restoreWebsiteVersion(
  slug: WebsitePageSlug,
  versionId: string
): Promise<{
  success: boolean;
  status?: number;
  page?: WebsitePageContent;
  version?: number;
  error?: string;
}> {
  const primaryRes = await apiFetch<{ page?: WebsitePageContent; version?: number }>(
    `/api/admin/website/pages/${encodeURIComponent(slug)}/versions/${encodeURIComponent(versionId)}/restore`,
    { method: 'POST', body: '{}' }
  );
  if (primaryRes.success) return { ...primaryRes, success: true };

  // Backward-compatible fallback if talking to an older backend exposing /restore/:versionId
  if (primaryRes.status === 404) {
    const legacyRes = await apiFetch<{ page?: WebsitePageContent; version?: number }>(
      `/api/admin/website/pages/${encodeURIComponent(slug)}/restore/${encodeURIComponent(versionId)}`,
      { method: 'POST', body: '{}' }
    );
    if (!legacyRes.success) {
      return {
        ...legacyRes,
        success: false,
        error: formatWebsiteApiError(legacyRes, 'Could not restore version'),
      };
    }
    return { ...legacyRes, success: true };
  }

  return {
    ...primaryRes,
    success: false,
    error: formatWebsiteApiError(primaryRes, 'Could not restore version'),
  };
}

export async function saveWebsiteSettings(
  settings: WebsiteSiteSettings,
  publish = false
): Promise<{
  success: boolean;
  status?: number;
  settings?: WebsiteSiteSettings;
  published?: boolean;
  error?: string;
}> {
  const res = await apiFetch<{ settings?: WebsiteSiteSettings; published?: boolean }>(
    '/api/admin/website/settings',
    {
      method: 'PUT',
      body: JSON.stringify({ settings, publish }),
    }
  );
  if (!res.success) {
    return {
      ...res,
      success: false,
      error: formatWebsiteApiError(res, 'Failed to save website settings'),
    };
  }
  return { ...res, success: true };
}

export async function uploadWebsiteAsset(
  file: Blob,
  filename = 'image.webp'
): Promise<{ success: boolean; status?: number; asset?: WebsiteAssetItem; error?: string }> {
  const form = new FormData();
  form.append('image', file, filename);
  const res = await apiFetch<{ asset?: WebsiteAssetItem }>('/api/admin/website/assets', {
    method: 'POST',
    body: form,
  });
  if (!res.success) {
    return { ...res, success: false, error: formatWebsiteApiError(res, 'Image upload failed') };
  }
  return { ...res, success: true };
}

export async function deleteWebsiteAsset(
  assetId: string
): Promise<{ success: boolean; status?: number; error?: string }> {
  const res = await apiFetch(`/api/admin/website/assets/${encodeURIComponent(assetId)}`, {
    method: 'DELETE',
  });
  if (!res.success) {
    return { ...res, success: false, error: formatWebsiteApiError(res, 'Failed to delete image') };
  }
  return { ...res, success: true };
}

// ==========================================
// Email Check, Organizations, Roles & Invites
// ==========================================

export async function checkEmailAvailability(email: string): Promise<{
  success: boolean;
  valid?: boolean;
  available?: boolean;
  normalizedEmail?: string;
  error?: string;
}> {
  return await apiFetch('/api/auth/check-email', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function searchOrganizationsPublic(query: string): Promise<{
  success: boolean;
  organizations?: OrganizationPublicMatch[];
  error?: string;
}> {
  const qs = new URLSearchParams({ q: query });
  return await apiFetch(`/api/organizations/search?${qs.toString()}`);
}

export async function previewInvitation(
  code: string
): Promise<{ success: boolean } & OrganizationInvitationPreview> {
  return await apiFetch(`/api/invitations/preview/${encodeURIComponent(code)}`);
}

export async function acceptInvitation(
  code: string,
  organizationId?: string
): Promise<{
  success: boolean;
  organizationId?: string;
  organizationName?: string;
  role?: OrganizationRole;
  sharedResources?: import('../types/platform').SharedTeamResourcesSummary;
  error?: string;
}> {
  return await apiFetch('/api/invitations/accept', {
    method: 'POST',
    body: JSON.stringify({ code, organizationId }),
  });
}

export async function fetchOrganizations(): Promise<{
  success: boolean;
  organizations?: OrganizationSummary[];
  activeOrgId?: string | null;
  error?: string;
}> {
  return await apiFetch('/api/organizations');
}

export async function createOrganization(payload: {
  name: string;
  description?: string;
  logoUrl?: string;
  bufferToken: string;
}): Promise<{
  success: boolean;
  organization?: OrganizationSummary;
  bufferConnection?: { connected: boolean; maskedKey?: string; channelCount?: number };
  errorCode?: string;
  error?: string;
}> {
  return await apiFetch('/api/organizations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function switchOrganization(
  orgId: string
): Promise<{ success: boolean; activeOrgId?: string; role?: OrganizationRole; error?: string }> {
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}/switch`, {
    method: 'POST',
    body: '{}',
  });
}

export async function updateOrganization(
  orgId: string,
  payload: { name?: string; description?: string; logoUrl?: string }
): Promise<{ success: boolean; organization?: OrganizationSummary; error?: string }> {
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function uploadOrganizationLogo(
  orgId: string,
  blob: Blob,
  filename = 'logo.webp'
): Promise<{ success: boolean; logoUrl?: string; error?: string }> {
  const form = new FormData();
  form.append('logo', blob, filename);
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}/logo`, {
    method: 'POST',
    body: form,
  });
}

export async function deleteOrganization(orgId: string): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}`, {
    method: 'DELETE',
  });
}

export async function fetchOrgMembers(
  orgId: string
): Promise<{ success: boolean; members?: OrganizationMember[]; error?: string }> {
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}/members`);
}

export async function updateOrgMemberRole(
  orgId: string,
  userId: string,
  role: OrganizationRole
): Promise<{ success: boolean; role?: OrganizationRole; error?: string }> {
  return await apiFetch(
    `/api/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }
  );
}

export async function removeOrgMember(
  orgId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(
    `/api/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
    { method: 'DELETE' }
  );
}

export async function fetchOrgInvitations(
  orgId: string
): Promise<{ success: boolean; invitations?: OrganizationInvitation[]; error?: string }> {
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}/invitations`);
}

export async function createOrgInvitation(
  orgId: string,
  payload: { role: 'admin' | 'editor' | 'viewer'; maxUses: number; expiresDays: number | null }
): Promise<{ success: boolean; invitation?: OrganizationInvitation; error?: string }> {
  return await apiFetch(`/api/organizations/${encodeURIComponent(orgId)}/invitations`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeOrgInvitation(
  orgId: string,
  inviteId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(
    `/api/organizations/${encodeURIComponent(orgId)}/invitations/${encodeURIComponent(inviteId)}/revoke`,
    { method: 'POST', body: '{}' }
  );
}

// ==========================================
// Multi-Buffer Connections & Multi-Publish
// ==========================================

export interface OrgBufferConnectionItem {
  id: string;
  organizationId: string;
  ownerUserId: string | null;
  ownerName: string;
  ownerEmail: string;
  label: string;
  status: string;
  lastValidatedAt: number | null;
  lastError: string | null;
  channelCount: number;
  channels: Array<{
    id: string;
    name: string;
    service: string;
    avatar: string;
    isQueuePaused: boolean;
  }>;
  canManage: boolean;
  createdAt: number;
  updatedAt: number;
}

export async function fetchOrgBufferConnections(): Promise<{
  success: boolean;
  organizationId?: string;
  role?: string;
  connections?: OrgBufferConnectionItem[];
  error?: string;
}> {
  return await apiFetch('/api/org/buffer-connections');
}

export async function addOrgBufferConnection(payload: {
  label: string;
  token: string;
}): Promise<{ success: boolean; connection?: OrgBufferConnectionItem; error?: string }> {
  return await apiFetch('/api/org/buffer-connections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateOrgBufferConnection(
  connectionId: string,
  payload: { label?: string; token?: string }
): Promise<{ success: boolean; id?: string; label?: string; error?: string }> {
  return await apiFetch(`/api/org/buffer-connections/${encodeURIComponent(connectionId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function testOrgBufferConnection(connectionId: string): Promise<{
  success: boolean;
  status?: string;
  channelCount?: number;
  error?: string;
}> {
  return await apiFetch(`/api/org/buffer-connections/${encodeURIComponent(connectionId)}/test`, {
    method: 'POST',
    body: '{}',
  });
}

export async function deleteOrgBufferConnection(
  connectionId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/org/buffer-connections/${encodeURIComponent(connectionId)}`, {
    method: 'DELETE',
  });
}

export async function fetchEnrichedOrgChannels(): Promise<{
  success: boolean;
  channels?: any[];
  error?: string;
}> {
  return await apiFetch('/api/org/channels-enriched');
}

export interface PublishDestinationResult {
  id: string;
  channelId: string;
  channelName: string;
  service: string;
  connectionId: string | null;
  connectionLabel: string;
  status: 'scheduled' | 'failed' | 'skipped';
  bufferPostId?: string | null;
  errorMessage?: string | null;
  attempts: number;
  captionUsed?: string;
}

export async function publishMultiOrgPost(payload: {
  channelIds: string[];
  text: string;
  captionOverrides?: Record<string, string>;
  uploadId?: string;
  videoUrl?: string;
  dateKey?: string;
  timeLabel?: string;
  dueAt?: string;
  schedulingType?: 'automatic' | 'notification';
  platformOptions?: Record<string, unknown>;
  idempotencyKey?: string;
}): Promise<{
  success: boolean;
  partialFailure?: boolean;
  postId?: string;
  okCount?: number;
  failCount?: number;
  destinations?: PublishDestinationResult[];
  bufferPostIds?: Record<string, string>;
  error?: string;
}> {
  return await apiFetch('/api/org/publish-multi', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function retryFailedPostDestinations(postId: string): Promise<{
  success: boolean;
  retriedCount?: number;
  succeededCount?: number;
  stillFailedCount?: number;
  destinations?: any[];
  error?: string;
}> {
  return await apiFetch(`/api/org/posts/${encodeURIComponent(postId)}/retry-failed`, {
    method: 'POST',
    body: '{}',
  });
}

// ==========================================
// Shared Team AI Config, Usage & Notifications
// ==========================================

export async function fetchOrgAiConfig(): Promise<{
  success: boolean;
  role?: string;
  canManage?: boolean;
  defaultProvider?: string;
  allowMemberUseTeamKeys?: boolean;
  providers?: Record<string, { configured: boolean; updatedAt?: number | null; source?: string }>;
  error?: string;
}> {
  return await apiFetch('/api/org/ai-config');
}

export async function saveOrgAiKey(
  provider: 'gemini' | 'openai' | 'deepseek',
  apiKey: string,
  skipVerify = false
): Promise<{ success: boolean; provider?: string; configured?: boolean; error?: string }> {
  return await apiFetch(`/api/org/ai-config/${encodeURIComponent(provider)}`, {
    method: 'PUT',
    body: JSON.stringify({ apiKey, skipVerify }),
  });
}

export async function removeOrgAiKey(
  provider: 'gemini' | 'openai' | 'deepseek'
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/org/ai-config/${encodeURIComponent(provider)}`, {
    method: 'DELETE',
  });
}

export async function updateOrgAiSettings(payload: {
  defaultProvider?: string;
  allowMemberUseTeamKeys?: boolean;
}): Promise<{
  success: boolean;
  defaultProvider?: string;
  allowMemberUseTeamKeys?: boolean;
  error?: string;
}> {
  return await apiFetch('/api/org/ai-config/settings', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export interface UsageSummaryData {
  windowDays: number;
  posts: Record<string, number>;
  publishDestinations: Record<string, number>;
  bufferConnections: number;
  connectedChannels: number;
  wallpaperBytes: number;
  ai: {
    totalRequests30d: number;
    successful30d: number;
    failed30d: number;
    byProvider: Array<{
      provider: string;
      requests: number;
      avgLatencyMs: number | null;
    }>;
  };
}

export async function fetchUsageSummary(): Promise<{
  success: boolean;
  error?: string;
} & Partial<UsageSummaryData>> {
  return await apiFetch('/api/usage/summary');
}

export interface NotificationPreferences {
  emailPublishFailures: boolean;
  emailWeeklyDigest: boolean;
  emailTeamInvites: boolean;
  inAppPublishAlerts: boolean;
  inAppAiUsageAlerts: boolean;
}

export async function fetchNotificationPrefs(): Promise<{
  success: boolean;
  notifications?: NotificationPreferences;
  error?: string;
}> {
  return await apiFetch('/api/account/notifications');
}

export async function saveNotificationPrefs(
  notifications: NotificationPreferences
): Promise<{ success: boolean; notifications?: NotificationPreferences; error?: string }> {
  return await apiFetch('/api/account/notifications', {
    method: 'PUT',
    body: JSON.stringify({ notifications }),
  });
}

// ==========================================
// Expanded Admin Health, Teams, Support & Flags
// ==========================================

export interface PlatformFlags {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  multiBufferPublishing: boolean;
  sharedTeamAiKeys: boolean;
  publicSuggestionsEnabled: boolean;
  publicRegistrationEnabled: boolean;
  youtubeTitleStudioEnabled: boolean;
}

export async function fetchPublicRuntimeFlags(): Promise<{
  success: boolean;
  flags?: PlatformFlags;
}> {
  return await apiFetch('/api/public/runtime-flags');
}

export async function fetchAdminSystemHealth(): Promise<{
  success: boolean;
  checkedAt?: number;
  database?: { status: string; latencyMs: number; usingTursoRemote: boolean };
  capabilities?: Record<string, boolean>;
  counts?: Record<string, number>;
  error?: string;
}> {
  return await apiFetch('/api/admin/system-health');
}

export async function fetchAdminOrganizations(): Promise<{
  success: boolean;
  organizations?: Array<{
    id: string;
    name: string;
    slug: string;
    ownerEmail: string;
    memberCount: number;
    bufferConnections: number;
    scheduledPosts: number;
    sharedAiKeys: number;
    createdAt: number;
  }>;
  error?: string;
}> {
  return await apiFetch('/api/admin/organizations');
}

export async function fetchAdminUsage(): Promise<{
  success: boolean;
  windowDays?: number;
  aiByProvider?: Array<{
    provider: string;
    requests: number;
    okCount: number;
    errorCount: number;
    avgLatencyMs: number | null;
  }>;
  recentAiLogs?: Array<{
    id: string;
    provider: string;
    model: string | null;
    task: string;
    keySource: string;
    latencyMs: number | null;
    status: string;
    errorCode: string | null;
    createdAt: number;
  }>;
  publishDestinations?: Array<{ status: string; count: number }>;
  error?: string;
}> {
  return await apiFetch('/api/admin/usage');
}

export async function fetchAdminFeatureFlags(): Promise<{
  success: boolean;
  flags?: PlatformFlags;
  error?: string;
}> {
  return await apiFetch('/api/admin/feature-flags');
}

export async function updateAdminFeatureFlags(
  flags: Partial<PlatformFlags>
): Promise<{ success: boolean; flags?: PlatformFlags; error?: string }> {
  return await apiFetch('/api/admin/feature-flags', {
    method: 'PATCH',
    body: JSON.stringify({ flags }),
  });
}

export async function fetchAdminSupportInbox(): Promise<{
  success: boolean;
  contacts?: Array<{
    id: string;
    name: string;
    email: string;
    subject: string;
    category: string;
    company: string;
    message: string;
    emailDelivered: boolean;
    status: string;
    createdAt: number;
  }>;
  suggestions?: Array<{
    id: string;
    userEmail: string;
    title: string;
    category: string;
    description: string;
    supportingInfo: string;
    status: string;
    createdAt: number;
  }>;
  error?: string;
}> {
  return await apiFetch('/api/admin/support');
}

export async function updateAdminSupportStatus(
  type: 'contact' | 'suggestion',
  id: string,
  status: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/admin/support/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

// =========================================================================
// Public Interactive Roadmap, Suggestion Boards, What's New & Admin Editing
// =========================================================================

export type CommunityRoadmapStatus =
  | 'exploring'
  | 'planned'
  | 'in_progress'
  | 'beta'
  | 'released';

export type CommunityRoadmapCategory =
  | 'publishing'
  | 'ai'
  | 'analytics'
  | 'teams'
  | 'mobile'
  | 'integrations'
  | 'design'
  | 'platform'
  | 'other';

export interface CommunityRoadmapItem {
  id: string;
  slug: string;
  kind: 'suggestion' | 'roadmap';
  title: string;
  description: string;
  category: CommunityRoadmapCategory;
  status: CommunityRoadmapStatus;
  isPublished: boolean;
  isPinned: boolean;
  mergedIntoId: string | null;
  authorDisplayName: string;
  moderationStatus: 'visible' | 'hidden' | 'flagged';
  sortOrder: number;
  voteCount: number;
  commentCount: number;
  hasRecentUpdate: boolean;
  userHasVoted: boolean;
  userIsFollowing: boolean;
  releasedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CommunityRoadmapComment {
  id: string;
  itemId: string;
  authorDisplayName: string;
  isOfficial: boolean;
  isUpdate: boolean;
  body: string;
  isHidden: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CommunityRoadmapHistoryEntry {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  changedByName: string;
  note: string | null;
  createdAt: number;
}

export interface CommunityChangelogEntry {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: CommunityRoadmapCategory;
  roadmapItemId: string | null;
  roadmapItemSlug?: string | null;
  roadmapItemTitle?: string | null;
  imageUrl: string | null;
  published: boolean;
  releaseDate: string;
  createdAt: number;
  updatedAt: number;
}

export async function fetchRoadmapBoard(params?: {
  q?: string;
  category?: string;
  status?: string;
  includeDrafts?: boolean;
}): Promise<{
  success: boolean;
  columns?: CommunityRoadmapStatus[];
  counts?: Record<CommunityRoadmapStatus, number>;
  items?: CommunityRoadmapItem[];
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.category && params.category !== 'all') qs.set('category', params.category);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.includeDrafts) qs.set('includeDrafts', '1');
  const query = qs.toString();
  return await apiFetch(`/api/roadmap${query ? `?${query}` : ''}`);
}

export async function fetchRoadmapSuggestions(params?: {
  q?: string;
  category?: string;
  status?: string;
  sort?: 'votes' | 'newest' | 'updated';
  page?: number;
  limit?: number;
  includePromoted?: boolean;
  includeHidden?: boolean;
}): Promise<{
  success: boolean;
  items?: CommunityRoadmapItem[];
  pagination?: { page: number; limit: number; total: number; totalPages: number };
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.category && params.category !== 'all') qs.set('category', params.category);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.includePromoted) qs.set('includePromoted', '1');
  if (params?.includeHidden) qs.set('includeHidden', '1');
  const query = qs.toString();
  return await apiFetch(`/api/roadmap/suggestions${query ? `?${query}` : ''}`);
}

export async function fetchRoadmapChangelog(params?: {
  page?: number;
  limit?: number;
  includeDrafts?: boolean;
}): Promise<{
  success: boolean;
  entries?: CommunityChangelogEntry[];
  pagination?: { page: number; limit: number; total: number; totalPages: number };
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.includeDrafts) qs.set('includeDrafts', '1');
  const query = qs.toString();
  return await apiFetch(`/api/roadmap/changelog${query ? `?${query}` : ''}`);
}

export async function fetchRoadmapItemDetail(idOrSlug: string): Promise<{
  success: boolean;
  item?: CommunityRoadmapItem;
  comments?: CommunityRoadmapComment[];
  statusHistory?: CommunityRoadmapHistoryEntry[];
  error?: string;
}> {
  return await apiFetch(`/api/roadmap/items/${encodeURIComponent(idOrSlug)}`);
}

export async function submitCommunitySuggestion(payload: {
  title: string;
  category: CommunityRoadmapCategory;
  description: string;
  supportingInfo?: string;
}): Promise<{ success: boolean; item?: CommunityRoadmapItem; error?: string }> {
  return await apiFetch('/api/roadmap/suggestions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function toggleRoadmapVote(
  itemId: string,
  action: 'toggle' | 'add' | 'remove' = 'toggle'
): Promise<{ success: boolean; itemId?: string; voted?: boolean; voteCount?: number; error?: string }> {
  return await apiFetch(`/api/roadmap/items/${encodeURIComponent(itemId)}/vote`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export async function toggleRoadmapFollow(
  itemId: string
): Promise<{ success: boolean; itemId?: string; following?: boolean; error?: string }> {
  return await apiFetch(`/api/roadmap/items/${encodeURIComponent(itemId)}/follow`, {
    method: 'POST',
  });
}

export async function postRoadmapComment(
  itemId: string,
  payload: { body: string; isOfficial?: boolean; isUpdate?: boolean }
): Promise<{
  success: boolean;
  comment?: CommunityRoadmapComment;
  commentCount?: number;
  error?: string;
}> {
  return await apiFetch(`/api/roadmap/items/${encodeURIComponent(itemId)}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminCreateRoadmapItem(payload: {
  title: string;
  description: string;
  category: CommunityRoadmapCategory;
  status: CommunityRoadmapStatus;
  kind?: 'roadmap' | 'suggestion';
  isPublished?: boolean;
  isPinned?: boolean;
}): Promise<{ success: boolean; item?: CommunityRoadmapItem; error?: string }> {
  return await apiFetch('/api/admin/roadmap/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateRoadmapItem(
  itemId: string,
  payload: {
    title?: string;
    description?: string;
    category?: CommunityRoadmapCategory;
    status?: CommunityRoadmapStatus;
    kind?: 'roadmap' | 'suggestion';
    isPublished?: boolean;
    isPinned?: boolean;
    moderationStatus?: 'visible' | 'hidden' | 'flagged';
    statusNote?: string;
  }
): Promise<{ success: boolean; item?: CommunityRoadmapItem; error?: string }> {
  return await apiFetch(`/api/admin/roadmap/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteRoadmapItem(
  itemId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/admin/roadmap/items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

export async function adminMergeRoadmapItem(
  sourceItemId: string,
  targetItemId: string
): Promise<{ success: boolean; mergedIntoId?: string; error?: string }> {
  return await apiFetch(`/api/admin/roadmap/items/${encodeURIComponent(sourceItemId)}/merge`, {
    method: 'POST',
    body: JSON.stringify({ targetItemId }),
  });
}

export async function adminModerateRoadmapComment(
  itemId: string,
  commentId: string,
  isHidden: boolean
): Promise<{ success: boolean; isHidden?: boolean; commentCount?: number; error?: string }> {
  return await apiFetch(
    `/api/admin/roadmap/items/${encodeURIComponent(itemId)}/comments/${encodeURIComponent(commentId)}/moderate`,
    {
      method: 'POST',
      body: JSON.stringify({ isHidden }),
    }
  );
}

export async function adminCreateChangelogEntry(payload: {
  title: string;
  description: string;
  category: CommunityRoadmapCategory;
  roadmapItemId?: string | null;
  imageUrl?: string | null;
  published?: boolean;
  releaseDate?: string;
}): Promise<{ success: boolean; entry?: CommunityChangelogEntry; error?: string }> {
  return await apiFetch('/api/admin/roadmap/changelog', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteChangelogEntry(
  entryId: string
): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/admin/roadmap/changelog/${encodeURIComponent(entryId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminConnectedAccountsPrivacyAudit(): Promise<{
  success: boolean;
  policyVersion?: string;
  policyStatus?: string;
  policyCoverageConfirmed?: boolean;
  gapSummary?: string;
  aggregateCountsOnly?: {
    usersWithEncryptedBufferToken: number;
    organizationBufferConnections: number;
  };
  accounts?: Array<Record<string, unknown>>;
  error?: string;
}> {
  return await apiFetch('/api/admin/connected-accounts-privacy-audit');
}

