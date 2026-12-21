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

export type RuntimeMode = 'backend' | 'unconfigured';

const STORAGE_BACKEND_URL = 'autobuffer_backend_url';
const ENV_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');

let currentRuntimeMode: RuntimeMode = 'unconfigured';
let currentApiBase = '';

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
}

export function getSavedBackendUrl(): string {
  try {
    return (localStorage.getItem(STORAGE_BACKEND_URL) || '').trim().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export function getRuntimeInfo(): { mode: RuntimeMode; backendUrl: string; hasEnvBackend: boolean } {
  return {
    mode: currentRuntimeMode,
    backendUrl: currentApiBase || getSavedBackendUrl() || ENV_API_BASE,
    hasEnvBackend: Boolean(ENV_API_BASE),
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
    const base = currentApiBase || getSavedBackendUrl() || ENV_API_BASE || '';
    return `${base}${trimmed}`;
  }
  return trimmed;
}

async function probeHealth(baseUrl: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${baseUrl}/api/health`, {
      credentials: baseUrl ? 'include' : 'same-origin',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const data = await res.json();
    return data?.status === 'ok';
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function resolveStudioBackend(): Promise<{
  connected: boolean;
  mode: RuntimeMode;
  backendUrl: string;
}> {
  // 1. Same-origin API (local dev server or unified full-stack deployment)
  if (await probeHealth('')) {
    currentRuntimeMode = 'backend';
    currentApiBase = '';
    return { connected: true, mode: 'backend', backendUrl: '' };
  }

  // 2. Build-time configured backend (GitHub Pages VITE_API_BASE_URL)
  if (ENV_API_BASE && (await probeHealth(ENV_API_BASE))) {
    currentRuntimeMode = 'backend';
    currentApiBase = ENV_API_BASE;
    return { connected: true, mode: 'backend', backendUrl: ENV_API_BASE };
  }

  // 3. Optional user-specified HTTPS backend URL
  const saved = getSavedBackendUrl();
  if (saved && (await probeHealth(saved))) {
    currentRuntimeMode = 'backend';
    currentApiBase = saved;
    return { connected: true, mode: 'backend', backendUrl: saved };
  }

  currentRuntimeMode = 'unconfigured';
  currentApiBase = saved || ENV_API_BASE || '';
  return { connected: false, mode: 'unconfigured', backendUrl: currentApiBase };
}

export async function testAndSaveBackendUrl(
  rawUrl: string
): Promise<{ success: boolean; mode: RuntimeMode; error?: string }> {
  const cleaned = rawUrl.trim().replace(/\/$/, '');
  if (!cleaned) {
    try {
      localStorage.removeItem(STORAGE_BACKEND_URL);
    } catch {
      // ignore
    }
    const probe = await resolveStudioBackend();
    return { success: probe.connected, mode: probe.mode };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        success: false,
        mode: currentRuntimeMode,
        error: 'Backend URL must start with https:// or http://',
      };
    }
  } catch {
    return { success: false, mode: currentRuntimeMode, error: 'Enter a valid server URL.' };
  }

  const normalized = parsed.toString().replace(/\/$/, '');
  const ok = await probeHealth(normalized);
  if (!ok) {
    return {
      success: false,
      mode: currentRuntimeMode,
      error:
        'Could not reach /api/health at that URL. Verify the backend is running and allows this origin in ALLOWED_CORS_ORIGINS.',
    };
  }

  try {
    localStorage.setItem(STORAGE_BACKEND_URL, normalized);
  } catch {
    // ignore
  }
  currentRuntimeMode = 'backend';
  currentApiBase = normalized;
  return { success: true, mode: 'backend' };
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

export async function fetchCurrentSession(): Promise<AuthSnapshot & { backendReachable: boolean }> {
  const backend = await resolveStudioBackend();
  if (!backend.connected) {
    return { backendReachable: false, authenticated: false };
  }

  try {
    const data = await apiFetch<AuthSnapshot>('/api/auth/me');
    return {
      backendReachable: true,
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
    return { backendReachable: false, authenticated: false };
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
    acceptedTermsVersion?: string;
    acceptedPrivacyVersion?: string;
  }
): Promise<AuthSnapshot & { success: boolean; error?: string; status?: number }> {
  const data = await apiFetch<AuthSnapshot>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      displayName,
      email,
      password,
      companyName,
      skipPersonalOrg: options?.skipPersonalOrg,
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
  error?: string;
}> {
  const cleaned = token.trim().replace(/^bearer\s+/i, '');
  const data = await apiFetch<{
    channels?: BufferChannel[];
    rateLimit?: BufferRateLimitInfo;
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
  error?: string;
}> {
  const data = await apiFetch<{ model?: string }>('/api/keys/gemini', {
    method: 'POST',
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'Gemini key could not be verified.' };
  }
  return { success: true, model: data.model };
}

export async function connectOpenaiKey(apiKey: string): Promise<{
  success: boolean;
  model?: string;
  error?: string;
}> {
  const data = await apiFetch<{ model?: string }>('/api/keys/openai', {
    method: 'POST',
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'OpenAI key could not be verified.' };
  }
  return { success: true, model: data.model };
}

export async function connectDeepseekKey(apiKey: string): Promise<{
  success: boolean;
  model?: string;
  error?: string;
}> {
  const data = await apiFetch<{ model?: string }>('/api/keys/deepseek', {
    method: 'POST',
    body: JSON.stringify({ apiKey: apiKey.trim() }),
  });
  if (!data.success) {
    return { success: false, error: data.error || 'DeepSeek key could not be verified.' };
  }
  return { success: true, model: data.model };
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
        'Studio backend is not reachable. Check your backend connection in Onboarding or Settings before uploading videos.',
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
  company: string;
  message: string;
  createdAt: number;
}

export async function fetchPublicWebsiteNav(): Promise<{
  success: boolean;
  settings?: WebsiteSiteSettings;
  publishedAt?: number;
}> {
  if (currentRuntimeMode !== 'backend' && !ENV_API_BASE && !getSavedBackendUrl()) {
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
  if (currentRuntimeMode !== 'backend' && !ENV_API_BASE && !getSavedBackendUrl()) {
    return { success: false };
  }
  return await apiFetch(`/api/public/website/${encodeURIComponent(slug)}`);
}

export async function submitContactForm(payload: {
  name: string;
  email: string;
  company?: string;
  message: string;
}): Promise<{ success: boolean; message?: string; error?: string }> {
  return await apiFetch('/api/public/contact', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminWebsiteData(): Promise<{
  success: boolean;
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
  return await apiFetch('/api/admin/website/pages');
}

export async function saveWebsiteDraft(
  slug: WebsitePageSlug,
  page: WebsitePageContent
): Promise<{ success: boolean; page?: WebsitePageContent; error?: string }> {
  return await apiFetch(`/api/admin/website/pages/${encodeURIComponent(slug)}/draft`, {
    method: 'PUT',
    body: JSON.stringify({ page }),
  });
}

export async function publishWebsitePage(
  slug: WebsitePageSlug,
  page?: WebsitePageContent,
  summary?: string
): Promise<{ success: boolean; page?: WebsitePageContent; version?: number; error?: string }> {
  return await apiFetch(`/api/admin/website/pages/${encodeURIComponent(slug)}/publish`, {
    method: 'POST',
    body: JSON.stringify({ page, summary }),
  });
}

export async function fetchWebsiteVersions(
  slug: WebsitePageSlug
): Promise<{ success: boolean; versions?: WebsiteVersionSummary[]; error?: string }> {
  return await apiFetch(`/api/admin/website/pages/${encodeURIComponent(slug)}/versions`);
}

export async function restoreWebsiteVersion(
  slug: WebsitePageSlug,
  versionId: string
): Promise<{ success: boolean; page?: WebsitePageContent; version?: number; error?: string }> {
  return await apiFetch(
    `/api/admin/website/pages/${encodeURIComponent(slug)}/versions/${encodeURIComponent(versionId)}/restore`,
    { method: 'POST', body: '{}' }
  );
}

export async function saveWebsiteSettings(
  settings: WebsiteSiteSettings,
  publish = false
): Promise<{ success: boolean; settings?: WebsiteSiteSettings; published?: boolean; error?: string }> {
  return await apiFetch('/api/admin/website/settings', {
    method: 'PUT',
    body: JSON.stringify({ settings, publish }),
  });
}

export async function uploadWebsiteAsset(
  file: Blob,
  filename = 'image.webp'
): Promise<{ success: boolean; asset?: WebsiteAssetItem; error?: string }> {
  const form = new FormData();
  form.append('image', file, filename);
  return await apiFetch('/api/admin/website/assets', {
    method: 'POST',
    body: form,
  });
}

export async function deleteWebsiteAsset(assetId: string): Promise<{ success: boolean; error?: string }> {
  return await apiFetch(`/api/admin/website/assets/${encodeURIComponent(assetId)}`, {
    method: 'DELETE',
  });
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
}): Promise<{ success: boolean; organization?: OrganizationSummary; error?: string }> {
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

