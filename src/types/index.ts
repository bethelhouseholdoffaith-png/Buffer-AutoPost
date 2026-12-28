export * from './platform';
import type {
  OrganizationRole,
  OrganizationSummary,
  SavedAppearancePreset,
  SurfaceMaterialTier,
} from './platform';

export interface BufferScheduleSlot {
  days: string[]; // normalized ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
  times: string[]; // ["09:00", "13:00", "17:00"]
  paused?: boolean;
}

export interface BufferPostingScheduleDay {
  day: string; // e.g. "monday" -> normalized "mon"
  paused: boolean;
  times: string[];
}

export type BufferPlanTier = 'free' | 'essentials' | 'team';

export interface BufferChannel {
  id: string;
  name: string;
  displayName?: string;
  handle?: string;
  service: 'instagram' | 'tiktok' | 'youtube' | 'linkedin' | 'twitter' | 'facebook' | 'pinterest' | 'threads' | string;
  avatar?: string;
  isQueuePaused?: boolean;
  organizationId?: string;
  organizationName?: string;
  postingSchedule?: BufferPostingScheduleDay[];
  schedules?: BufferScheduleSlot[];
  timezone?: string;
  postingGoal?: number;
}

export interface BufferAccount {
  id: string;
  email?: string;
  name?: string;
  plan?: BufferPlanTier;
}

export interface BufferRateLimitInfo {
  limit15m?: number;
  remaining15m?: number;
  limitDaily?: number;
  remainingDaily?: number;
  limitMonthly?: number;
  remainingMonthly?: number;
  resetSeconds?: number;
  retryAfterSeconds?: number;
  rawPolicy?: string;
  rawRateLimit?: string;
}

export interface KeyStatus {
  hasBufferKey: boolean;
  hasGeminiKey: boolean;
  hasOpenaiKey?: boolean;
  hasDeepseekKey?: boolean;
  bufferKeyMask?: string | null;
  geminiKeyMask?: string | null;
  openaiKeyMask?: string | null;
  deepseekKeyMask?: string | null;
}

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'suspended';

export type AppearancePresetId =
  | 'frosted'
  | 'monochrome'
  | 'midnight'
  | 'custom'
  | 'apple-liquid-glass'
  | 'apple-settings'
  | 'balanced';
export type WallpaperFit = 'cover' | 'contain' | 'fill';
export type BuiltinWallpaperId =
  | 'mountain-twilight'
  | 'architectural-glass'
  | 'ocean-aurora'
  | 'desert-dusk';
export type TypographyScale = 'compact' | 'default' | 'comfortable';

export interface WallpaperSettings {
  sourceType: 'builtin' | 'custom';
  builtinId: BuiltinWallpaperId;
  fit: WallpaperFit;
  positionX: number;
  positionY: number;
  scale: number;
  brightness: number;
  overlayDarkness: number;
  customVersion: string | null;
  customMimeType: string | null;
  customSizeBytes: number | null;
}

export interface AppearanceSettings {
  preset: AppearancePresetId;
  enableLiquidGlass: boolean;
  appearanceMode: 'dark' | 'light' | 'black';
  reduceMotion: boolean;
  glassIntensity: number;
  blur: number;
  transparency: number;
  saturation: number;
  refractionIntensity: number;
  borderIntensity: number;
  cornerRoundness: number;
  animationIntensity: number;
  shadowIntensity?: number;
  highlightIntensity?: number;
  animationSpeed?: number;
  accentColor?: string;
  customBgColor?: string;
  customSurfaceColor?: string;
  customBorderColor?: string;
  typographyScale?: TypographyScale;
  materialTiers?: {
    liquid: SurfaceMaterialTier;
    frosted: SurfaceMaterialTier;
    translucent: SurfaceMaterialTier;
  };
  savedPresets?: SavedAppearancePreset[];
  wallpaper: WallpaperSettings;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  companyName?: string;
  role: UserRole;
  status: UserStatus;
  activeOrgId?: string | null;
  hasSeenWelcome: boolean;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  acceptedTermsVersion?: string | null;
  acceptedPrivacyVersion?: string | null;
  policyAcceptedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
}

export interface UserPreferences {
  appName: string;
  appSubtitle: string;
  avatarUrl: string;
  theme: 'black' | 'charcoal' | 'light';
  liquidGlass: boolean;
  sidebarCollapsed: boolean;
  preferredAiTitleProvider?: AiTitleProviderId;
  appearance?: AppearanceSettings;
}

export interface SessionInfo {
  id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  isCurrent: boolean;
}

export interface CloudScheduledPost {
  id: string;
  bufferPostIds?: Record<string, string>;
  bufferPostId?: string;
  isImported?: boolean;
  importedAt?: number;
  publishedAt?: number;
  channelId: string;
  channelName: string;
  service: string;
  avatar?: string;
  time: string;
  title: string;
  dateKey: string;
  videoUrl?: string;
  platformOptions?: PlatformPostOptions;
  status?: 'draft' | 'scheduled' | 'published' | 'failed';
  mediaType?: 'video' | 'image';
  caption?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface BufferHistoryImportResult {
  success: boolean;
  importedCount: number;
  skippedCount: number;
  totalFoundInMonth: number;
  pagesFetched: number;
  missingSentAtCount: number;
  partial: boolean;
  retryAfterSeconds?: number;
  channelWarnings: string[];
  monthLabel?: string;
  resolvedTimeZone?: string;
  rateLimit?: BufferRateLimitInfo;
  posts?: CloudScheduledPost[];
  error?: string;
}

export interface BufferPostMetric {
  name: string;
  description?: string;
  type: string;
  unit?: string;
  value: number;
}

export interface BufferPostItem {
  id: string;
  text: string;
  status: string;
  dueAt?: string;
  sentAt?: string;
  channelId: string;
  channelService: string;
  createdAt?: string;
  metrics?: BufferPostMetric[];
  assets?: Array<{ source?: string; thumbnail?: string }>;
}

export interface BufferAnalyticsData {
  metricsUpdatedAt?: string;
  metrics: BufferPostMetric[];
  posts: BufferPostItem[];
  rateLimit?: BufferRateLimitInfo;
  disconnected?: boolean;
  error?: string;
}

export interface AuthSnapshot {
  authenticated: boolean;
  needsAdminBootstrap?: boolean;
  isNewUser?: boolean;
  user?: AuthUser;
  preferences?: UserPreferences;
  keyStatus?: KeyStatus;
  channels?: BufferChannel[];
  scheduledPosts?: CloudScheduledPost[];
  organizations?: OrganizationSummary[];
  activeOrgId?: string | null;
  activeOrgRole?: OrganizationRole | null;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  activeAdmins: number;
  newRegistrations7d: number;
  activeSessions: number;
  totalScheduledPosts: number;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  createdAt: number;
  lastLoginAt: number | null;
  hasBufferKey: boolean;
  hasGeminiKey: boolean;
  activeSessions: number;
  postCount: number;
}

export interface AdminAuditLog {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetUserId: string | null;
  targetEmail: string | null;
  details?: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: number;
}

export type AiTextTask = 'rewrite' | 'caption' | 'variations' | 'custom';

export type AiTitleProviderId = 'auto' | 'cloudflare' | 'gemini' | 'openai' | 'deepseek';
export type ConcreteAiTitleProvider = 'cloudflare' | 'gemini' | 'openai' | 'deepseek';

export interface AiTitleAlternativeStyle {
  style: string;
  title: string;
}

export interface AiTitleStudioRequest {
  provider?: AiTitleProviderId;
  channelName?: string;
  niche?: string;
  targetAudience?: string;
  topic: string;
  videoDescription?: string;
  transcript?: string;
  keywords?: string;
  tone?: string;
  existingTitle?: string;
  platform?: string;
}

export interface AiTitleStudioResponse {
  success: boolean;
  provider: ConcreteAiTitleProvider;
  requestedProvider: AiTitleProviderId;
  model: string;
  recommendedTitle: string;
  titles: string[];
  seoReasoning: string;
  mainKeywords: string[];
  alternativeStyles: AiTitleAlternativeStyle[];
  rawText?: string;
}

export interface PublicAiStatus {
  textProvider: {
    provider: 'cloudflare';
    available: boolean;
    model: string;
    requiresUserKey: false;
  };
  videoProvider: {
    provider: 'gemini';
    preferredModel: string;
    requiresUserKey: true;
  };
  defaultTitleProvider?: AiTitleProviderId;
  userPreferredTitleProvider?: AiTitleProviderId;
  titleProviders?: {
    cloudflare: { available: boolean; model: string; requiresUserKey: false };
    gemini: { available: boolean; model: string; requiresUserKey: true };
    openai: { available: boolean; model: string; requiresUserKey: true };
    deepseek: { available: boolean; model: string; requiresUserKey: true };
  };
}

export interface SupportedCloudflareModel {
  id: string;
  label: string;
  description: string;
}

export interface CloudflareConnectionTestResult {
  success: boolean;
  model: string;
  latencyMs: number;
  checkedAt: number;
  error?: string;
  errorCode?: string;
}

export interface AdminAiProviderStatus {
  textProvider: {
    provider: 'cloudflare';
    capability: 'text-generation';
    cloudflare: {
      configured: boolean;
      hasAccountId: boolean;
      hasApiToken: boolean;
      missingEnvVars: string[];
      activeModel: string;
      modelSource: 'admin' | 'env' | 'default';
      envModel: string | null;
      defaultModel: string;
      supportedModels: SupportedCloudflareModel[];
    };
    lastTest: CloudflareConnectionTestResult | null;
  };
  videoProvider: {
    provider: 'gemini';
    capability: 'video-understanding';
    preferredModel: string;
    keyStorage: 'per-user-encrypted';
    note: string;
  };
  defaultTitleProvider?: ConcreteAiTitleProvider;
}

export interface PlatformPostOptions {
  youtube?: {
    playlist?: string;
    visibility?: 'public' | 'unlisted' | 'private';
    isPremiere?: boolean;
    madeForKids?: boolean;
    notifySubscribers?: boolean;
    category?: string;
  };
  instagram?: {
    postType?: 'reel' | 'story' | 'post';
    shareToFeed?: boolean;
    firstComment?: string;
    location?: string;
  };
  tiktok?: {
    privacy?: 'public' | 'friends' | 'private';
    allowComments?: boolean;
    allowDuet?: boolean;
    allowStitch?: boolean;
  };
  facebook?: {
    postType?: 'reel' | 'video' | 'story';
  };
  linkedin?: {
    visibility?: 'anyone' | 'connections';
  };
  pinterest?: {
    board?: string;
    destinationLink?: string;
  };
  twitter?: {
    replySettings?: 'everyone' | 'mentioned' | 'verified';
  };
}

export interface VideoMetadata {
  file?: File;
  filename: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  mimeType: string;
  localPreviewUrl: string;
  uploadId?: string;
  publicVideoUrl?: string;
}

export interface GeminiTitleAnalysisResult {
  title: string;
  alternatives: string[];
  content_summary: string;
  uploadId?: string;
  publicVideoUrl?: string;
  model?: string;
  cached?: boolean;
  fileRetentionMinutes?: number;
}

export interface TitleVariation {
  style: string;
  title: string;
}

export interface TitleGenerationResult {
  primaryTitle: string;
  alternativeTitles: TitleVariation[];
  fullCaption: string;
  hashtags: string[];
  callToAction: string;
  hookAngle?: string;
}
