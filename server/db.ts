import { createClient, type Client } from '@libsql/client';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  hashPassword,
  hashToken,
} from './crypto.js';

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
export type SurfaceMaterialTier = 'liquid' | 'frosted' | 'translucent' | 'solid';
export type WallpaperFit = 'cover' | 'contain' | 'fill';
export type BuiltinWallpaperId = 'mountain-twilight' | 'architectural-glass' | 'ocean-aurora' | 'desert-dusk';
export type TypographyScale = 'compact' | 'default' | 'comfortable';
export type AiTitleProviderId = 'auto' | 'cloudflare' | 'gemini' | 'openai' | 'deepseek';

export interface SavedAppearancePreset {
  id: string;
  name: string;
  createdAt: number;
  settings: Record<string, unknown>;
}

export interface WallpaperConfig {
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

export interface AppearanceConfig {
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
  wallpaper: WallpaperConfig;
}

export interface DbUser {
  id: string;
  email: string;
  displayName: string;
  companyName: string;
  role: UserRole;
  status: UserStatus;
  activeOrgId?: string | null;
  hasSeenWelcome: boolean;
  onboardingCompleted: boolean;
  onboardingStep: number;
  acceptedTermsVersion?: string | null;
  acceptedPrivacyVersion?: string | null;
  policyAcceptedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
}

export interface DbPreferences {
  appName: string;
  appSubtitle: string;
  avatarUrl: string;
  theme: 'black' | 'charcoal' | 'light';
  liquidGlass: boolean;
  sidebarCollapsed: boolean;
  preferredAiTitleProvider: AiTitleProviderId;
  appearance: AppearanceConfig;
}

export interface DbSessionInfo {
  id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  isCurrent: boolean;
}

export interface DbScheduledPost {
  id: string;
  organizationId?: string;
  createdByUserId?: string | null;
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
  videoUrl: string;
  platformOptions?: Record<string, unknown>;
  status?: 'draft' | 'scheduled' | 'published' | 'failed';
  mediaType?: 'video' | 'image';
  caption?: string;
  createdAt?: number;
  updatedAt?: number;
}

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  preset: 'frosted',
  enableLiquidGlass: true,
  appearanceMode: 'dark',
  reduceMotion: false,
  glassIntensity: 48,
  blur: 14,
  transparency: 42,
  saturation: 120,
  refractionIntensity: 0,
  borderIntensity: 44,
  cornerRoundness: 14,
  animationIntensity: 70,
  shadowIntensity: 36,
  highlightIntensity: 24,
  animationSpeed: 100,
  accentColor: '#18181b',
  typographyScale: 'default',
  materialTiers: {
    liquid: 'liquid',
    frosted: 'frosted',
    translucent: 'translucent',
  },
  savedPresets: [],
  wallpaper: {
    sourceType: 'builtin',
    builtinId: 'mountain-twilight',
    fit: 'cover',
    positionX: 50,
    positionY: 50,
    scale: 100,
    brightness: 98,
    overlayDarkness: 38,
    customVersion: null,
    customMimeType: null,
    customSizeBytes: null,
  },
};

const DEFAULT_PREFS: DbPreferences = {
  appName: 'AutoBuffer',
  appSubtitle: 'Video Schedule Studio',
  avatarUrl: '',
  theme: 'black',
  liquidGlass: true,
  sidebarCollapsed: false,
  preferredAiTitleProvider: 'auto',
  appearance: DEFAULT_APPEARANCE,
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function sanitizeHexColor(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

export function normalizeAiTitleProvider(raw: unknown): AiTitleProviderId {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'auto' ||
    val === 'cloudflare' ||
    val === 'gemini' ||
    val === 'openai' ||
    val === 'deepseek'
  ) {
    return val;
  }
  return 'auto';
}

export function sanitizeAppearanceConfig(
  raw: any,
  fallback: AppearanceConfig = DEFAULT_APPEARANCE
): AppearanceConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const wpSrc = src.wallpaper && typeof src.wallpaper === 'object' ? src.wallpaper : {};

  let preset: AppearancePresetId = fallback.preset;
  if (
    src.preset === 'frosted' ||
    src.preset === 'monochrome' ||
    src.preset === 'midnight' ||
    src.preset === 'custom'
  ) {
    preset = src.preset;
  } else if (
    src.preset === 'apple-liquid-glass' ||
    src.preset === 'apple-settings' ||
    src.preset === 'balanced'
  ) {
    preset = 'frosted';
  }

  const sanitizeTier = (val: unknown, fb: SurfaceMaterialTier): SurfaceMaterialTier =>
    val === 'liquid' || val === 'frosted' || val === 'translucent' || val === 'solid' ? val : fb;

  const tierSrc = src.materialTiers && typeof src.materialTiers === 'object' ? src.materialTiers : {};
  const fbTiers = fallback.materialTiers || {
    liquid: 'liquid' as SurfaceMaterialTier,
    frosted: 'frosted' as SurfaceMaterialTier,
    translucent: 'translucent' as SurfaceMaterialTier,
  };

  const savedPresets: SavedAppearancePreset[] = Array.isArray(src.savedPresets)
    ? src.savedPresets
        .filter((p: any) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string')
        .slice(0, 12)
        .map((p: any) => ({
          id: String(p.id).slice(0, 64),
          name: String(p.name).trim().slice(0, 40) || 'Custom Preset',
          createdAt: Number.isFinite(Number(p.createdAt)) ? Number(p.createdAt) : Date.now(),
          settings: p.settings && typeof p.settings === 'object' ? p.settings : {},
        }))
    : fallback.savedPresets || [];

  const appearanceMode: 'dark' | 'light' | 'black' =
    src.appearanceMode === 'light' || src.appearanceMode === 'black' || src.appearanceMode === 'dark'
      ? src.appearanceMode
      : fallback.appearanceMode;

  const typographyScale: TypographyScale =
    src.typographyScale === 'compact' || src.typographyScale === 'comfortable' || src.typographyScale === 'default'
      ? src.typographyScale
      : fallback.typographyScale || 'default';

  const builtinId: BuiltinWallpaperId =
    wpSrc.builtinId === 'mountain-twilight' ||
    wpSrc.builtinId === 'architectural-glass' ||
    wpSrc.builtinId === 'ocean-aurora' ||
    wpSrc.builtinId === 'desert-dusk'
      ? wpSrc.builtinId
      : fallback.wallpaper.builtinId;

  const fit: WallpaperFit =
    wpSrc.fit === 'cover' || wpSrc.fit === 'contain' || wpSrc.fit === 'fill'
      ? wpSrc.fit
      : fallback.wallpaper.fit;

  const sourceType: 'builtin' | 'custom' =
    wpSrc.sourceType === 'custom' && wpSrc.customVersion
      ? 'custom'
      : wpSrc.sourceType === 'builtin'
      ? 'builtin'
      : fallback.wallpaper.sourceType;

  return {
    preset,
    enableLiquidGlass:
      typeof src.enableLiquidGlass === 'boolean'
        ? src.enableLiquidGlass
        : fallback.enableLiquidGlass,
    appearanceMode,
    reduceMotion:
      typeof src.reduceMotion === 'boolean' ? src.reduceMotion : fallback.reduceMotion,
    glassIntensity: clampInt(src.glassIntensity, 0, 100, fallback.glassIntensity),
    blur: clampInt(src.blur, 0, 40, fallback.blur),
    transparency: clampInt(src.transparency, 0, 100, fallback.transparency),
    saturation: clampInt(src.saturation, 100, 200, fallback.saturation),
    refractionIntensity: clampInt(src.refractionIntensity, 0, 100, fallback.refractionIntensity),
    borderIntensity: clampInt(src.borderIntensity, 0, 100, fallback.borderIntensity),
    cornerRoundness: clampInt(src.cornerRoundness, 0, 32, fallback.cornerRoundness),
    animationIntensity: clampInt(src.animationIntensity, 0, 100, fallback.animationIntensity),
    shadowIntensity: clampInt(src.shadowIntensity, 0, 100, fallback.shadowIntensity ?? 36),
    highlightIntensity: clampInt(src.highlightIntensity, 0, 100, fallback.highlightIntensity ?? 24),
    animationSpeed: clampInt(src.animationSpeed, 50, 200, fallback.animationSpeed ?? 100),
    accentColor: sanitizeHexColor(src.accentColor) ?? fallback.accentColor,
    customBgColor: sanitizeHexColor(src.customBgColor) ?? fallback.customBgColor,
    customSurfaceColor: sanitizeHexColor(src.customSurfaceColor) ?? fallback.customSurfaceColor,
    customBorderColor: sanitizeHexColor(src.customBorderColor) ?? fallback.customBorderColor,
    typographyScale,
    materialTiers: {
      liquid: sanitizeTier(tierSrc.liquid, fbTiers.liquid),
      frosted: sanitizeTier(tierSrc.frosted, fbTiers.frosted),
      translucent: sanitizeTier(tierSrc.translucent, fbTiers.translucent),
    },
    savedPresets,
    wallpaper: {
      sourceType,
      builtinId,
      fit,
      positionX: clampInt(wpSrc.positionX, 0, 100, fallback.wallpaper.positionX),
      positionY: clampInt(wpSrc.positionY, 0, 100, fallback.wallpaper.positionY),
      scale: clampInt(wpSrc.scale, 80, 200, fallback.wallpaper.scale),
      brightness: clampInt(wpSrc.brightness, 30, 140, fallback.wallpaper.brightness),
      overlayDarkness: clampInt(wpSrc.overlayDarkness, 0, 85, fallback.wallpaper.overlayDarkness),
      customVersion:
        wpSrc.customVersion === null
          ? null
          : typeof wpSrc.customVersion === 'string' && wpSrc.customVersion.trim()
          ? wpSrc.customVersion.trim().slice(0, 128)
          : fallback.wallpaper.customVersion,
      customMimeType:
        wpSrc.customMimeType === null
          ? null
          : typeof wpSrc.customMimeType === 'string' && wpSrc.customMimeType.trim()
          ? wpSrc.customMimeType.trim().slice(0, 64)
          : fallback.wallpaper.customMimeType,
      customSizeBytes:
        wpSrc.customSizeBytes === null
          ? null
          : Number.isFinite(Number(wpSrc.customSizeBytes))
          ? Math.max(0, Math.round(Number(wpSrc.customSizeBytes)))
          : fallback.wallpaper.customSizeBytes,
    },
  };
}

let dbClient: Client | null = null;
let initPromise: Promise<void> | null = null;

function resolveDatabaseUrl(): string {
  const configured = (process.env.DATABASE_URL || '').trim();
  if (configured) return configured;

  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return `file:${path.join(dataDir, 'autobuffer.db')}`;
}

export function getDb(): Client {
  if (!dbClient) {
    const url = resolveDatabaseUrl();
    const authToken = (process.env.DATABASE_AUTH_TOKEN || '').trim() || undefined;
    dbClient = createClient({ url, authToken });
  }
  return dbClient;
}

export function resetDbClientForTests(): void {
  if (dbClient) {
    try {
      dbClient.close();
    } catch {
      // ignore close errors
    }
    dbClient = null;
  }
  initPromise = null;
}

export async function initDatabase(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const db = getDb();
    await db.executeMultiple(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
        has_seen_welcome INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_login_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_agent TEXT,
        ip_address TEXT,
        created_at INTEGER NOT NULL,
        last_active_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        revoked_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);

      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at INTEGER NOT NULL,
        used_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_credentials (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        buffer_token_enc TEXT,
        gemini_key_enc TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        app_name TEXT NOT NULL DEFAULT 'AutoBuffer',
        app_subtitle TEXT NOT NULL DEFAULT 'Video Schedule Studio',
        avatar_url TEXT NOT NULL DEFAULT '',
        theme TEXT NOT NULL DEFAULT 'black',
        liquid_glass INTEGER NOT NULL DEFAULT 0,
        sidebar_collapsed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_channels (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE TABLE IF NOT EXISTS scheduled_posts (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL,
        service TEXT NOT NULL,
        avatar TEXT,
        time_label TEXT NOT NULL,
        title TEXT NOT NULL,
        date_key TEXT NOT NULL,
        video_url TEXT,
        buffer_post_ids_json TEXT,
        platform_options_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE INDEX IF NOT EXISTS idx_posts_user_date ON scheduled_posts(user_id, date_key);

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT,
        actor_email TEXT,
        action TEXT NOT NULL,
        target_user_id TEXT,
        target_email TEXT,
        details_json TEXT,
        ip_address TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_wallpapers (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        mime_type TEXT NOT NULL,
        data_blob BLOB NOT NULL,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_by_user_id TEXT,
        updated_at INTEGER NOT NULL
      );
    `);

    const additiveAlters = [
      `ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE users ADD COLUMN onboarding_step INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE users ADD COLUMN company_name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE users ADD COLUMN accepted_terms_version TEXT`,
      `ALTER TABLE users ADD COLUMN accepted_privacy_version TEXT`,
      `ALTER TABLE users ADD COLUMN policy_accepted_at INTEGER`,
      `ALTER TABLE user_preferences ADD COLUMN appearance_json TEXT`,
      `ALTER TABLE scheduled_posts ADD COLUMN status TEXT DEFAULT 'scheduled'`,
      `ALTER TABLE scheduled_posts ADD COLUMN media_type TEXT DEFAULT 'video'`,
      `ALTER TABLE scheduled_posts ADD COLUMN caption TEXT`,
      `ALTER TABLE scheduled_posts ADD COLUMN buffer_post_id TEXT`,
      `ALTER TABLE scheduled_posts ADD COLUMN is_imported INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE scheduled_posts ADD COLUMN imported_at INTEGER`,
      `ALTER TABLE scheduled_posts ADD COLUMN published_at INTEGER`,
      `ALTER TABLE user_credentials ADD COLUMN openai_key_enc TEXT`,
      `ALTER TABLE user_credentials ADD COLUMN deepseek_key_enc TEXT`,
      `ALTER TABLE user_preferences ADD COLUMN preferred_ai_provider TEXT DEFAULT 'auto'`,
    ];

    for (const stmt of additiveAlters) {
      try {
        await db.execute(stmt);
      } catch {
        // Column already exists
      }
    }

    try {
      await db.execute(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_user_channel_buffer_id
         ON scheduled_posts(user_id, channel_id, buffer_post_id)
         WHERE buffer_post_id IS NOT NULL`
      );
    } catch {
      // Index exists
    }

    // One-time non-hardcoded migration protecting ALL pre-existing user accounts
    const migRes = await db.execute({
      sql: `SELECT 1 FROM schema_migrations WHERE id = ? LIMIT 1`,
      args: ['2026_12_liquid_glass_onboarding_v1'],
    });
    if (migRes.rows.length === 0) {
      const migrationNow = Date.now();
      await db.execute({
        sql: `UPDATE users
              SET onboarding_completed = 1, onboarding_step = 7, updated_at = COALESCE(updated_at, ?)
              WHERE onboarding_completed = 0`,
        args: [migrationNow],
      });
      await db.execute({
        sql: `UPDATE users
              SET company_name = COALESCE(
                (SELECT app_name FROM user_preferences up WHERE up.user_id = users.id AND up.app_name != 'AutoBuffer'),
                company_name
              )
              WHERE (company_name IS NULL OR company_name = '')`,
        args: [],
      });
      await db.execute({
        sql: `INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)`,
        args: ['2026_12_liquid_glass_onboarding_v1', migrationNow],
      });
    }

    await bootstrapAdminFromEnv();
  })();

  return initPromise;
}

async function bootstrapAdminFromEnv(): Promise<void> {
  const email = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const password = (process.env.ADMIN_BOOTSTRAP_PASSWORD || '').trim();
  if (!email) return;

  const db = getDb();
  const now = Date.now();
  const existing = await db.execute({
    sql: 'SELECT id, role FROM users WHERE email = ?',
    args: [email],
  });

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    if (row.role !== 'admin') {
      await db.execute({
        sql: `UPDATE users SET role = 'admin', status = 'active', updated_at = ? WHERE id = ?`,
        args: [now, String(row.id)],
      });
    }
    return;
  }

  if (!password || password.length < 8) {
    console.warn(
      '[AutoBuffer Admin] ADMIN_BOOTSTRAP_EMAIL is set, but ADMIN_BOOTSTRAP_PASSWORD is missing or under 8 characters.'
    );
    return;
  }

  const userId = crypto.randomUUID();
  const displayName = email.split('@')[0] || 'Administrator';
  await db.execute({
    sql: `INSERT INTO users (id, email, display_name, company_name, password_hash, role, status, has_seen_welcome, onboarding_completed, onboarding_step, created_at, updated_at)
          VALUES (?, ?, ?, 'AutoBuffer', ?, 'admin', 'active', 0, 1, 7, ?, ?)`,
    args: [userId, email, displayName, hashPassword(password), now, now],
  });

  await ensureUserDefaults(userId);
  await recordAuditLog({
    actorUserId: userId,
    actorEmail: email,
    action: 'admin.bootstrap_env',
    targetUserId: userId,
    targetEmail: email,
    details: { method: 'env' },
  });
}

function mapUserRow(row: any): DbUser {
  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    companyName: String(row.company_name || ''),
    role: row.role === 'admin' ? 'admin' : 'user',
    status: row.status === 'suspended' ? 'suspended' : 'active',
    activeOrgId: row.active_org_id ? String(row.active_org_id) : null,
    hasSeenWelcome: Boolean(row.has_seen_welcome),
    onboardingCompleted:
      row.onboarding_completed !== undefined ? Boolean(row.onboarding_completed) : true,
    onboardingStep: clampInt(row.onboarding_step, 1, 7, 7),
    acceptedTermsVersion: row.accepted_terms_version ? String(row.accepted_terms_version) : null,
    acceptedPrivacyVersion: row.accepted_privacy_version ? String(row.accepted_privacy_version) : null,
    policyAcceptedAt: row.policy_accepted_at != null ? Number(row.policy_accepted_at) : null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    lastLoginAt: row.last_login_at != null ? Number(row.last_login_at) : null,
  };
}

export async function ensureUserDefaults(
  userId: string,
  options?: { appName?: string; appearance?: AppearanceConfig; theme?: 'black' | 'charcoal' | 'light'; liquidGlass?: boolean }
): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const appName = (options?.appName || '').trim() || DEFAULT_PREFS.appName;
  const appearance = sanitizeAppearanceConfig(options?.appearance || DEFAULT_APPEARANCE);
  const theme = options?.theme || (appearance.appearanceMode === 'light' ? 'light' : 'black');
  const liquidGlass =
    options?.liquidGlass !== undefined ? options.liquidGlass : appearance.enableLiquidGlass;

  await db.execute({
    sql: `INSERT OR IGNORE INTO user_preferences
          (user_id, app_name, app_subtitle, avatar_url, theme, liquid_glass, sidebar_collapsed, appearance_json, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      userId,
      appName,
      DEFAULT_PREFS.appSubtitle,
      DEFAULT_PREFS.avatarUrl,
      theme,
      liquidGlass ? 1 : 0,
      0,
      JSON.stringify(appearance),
      now,
    ],
  });
  await db.execute({
    sql: `INSERT OR IGNORE INTO user_credentials (user_id, buffer_token_enc, gemini_key_enc, updated_at)
          VALUES (?, NULL, NULL, ?)`,
    args: [userId, now],
  });
}

export async function countAdmins(): Promise<number> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active'`,
    args: [],
  });
  return Number(res.rows[0]?.cnt || 0);
}

export async function createUser(params: {
  email: string;
  displayName: string;
  companyName?: string;
  password: string;
  role?: UserRole;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  acceptedTermsVersion?: string | null;
  acceptedPrivacyVersion?: string | null;
  policyAcceptedAt?: number | null;
}): Promise<DbUser> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const id = crypto.randomUUID();
  const normalizedEmail = params.email.trim().toLowerCase();
  const role: UserRole = params.role === 'admin' ? 'admin' : 'user';
  const companyName = (params.companyName || '').trim().slice(0, 80);
  const onboardingCompleted = params.onboardingCompleted === true ? 1 : 0;
  const onboardingStep = clampInt(params.onboardingStep, 1, 7, onboardingCompleted ? 7 : 5);
  const acceptedTermsVersion = params.acceptedTermsVersion
    ? String(params.acceptedTermsVersion).trim().slice(0, 64)
    : null;
  const acceptedPrivacyVersion = params.acceptedPrivacyVersion
    ? String(params.acceptedPrivacyVersion).trim().slice(0, 64)
    : null;
  const policyAcceptedAt =
    acceptedTermsVersion || acceptedPrivacyVersion
      ? Number.isFinite(Number(params.policyAcceptedAt))
        ? Number(params.policyAcceptedAt)
        : now
      : null;

  await db.execute({
    sql: `INSERT INTO users (id, email, display_name, company_name, password_hash, role, status, has_seen_welcome, onboarding_completed, onboarding_step, accepted_terms_version, accepted_privacy_version, policy_accepted_at, created_at, updated_at, last_login_at)
          VALUES (?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      normalizedEmail,
      params.displayName.trim(),
      companyName,
      hashPassword(params.password),
      role,
      onboardingCompleted,
      onboardingStep,
      acceptedTermsVersion,
      acceptedPrivacyVersion,
      policyAcceptedAt,
      now,
      now,
      now,
    ],
  });

  await ensureUserDefaults(id, {
    appName: companyName || DEFAULT_PREFS.appName,
    appearance: DEFAULT_APPEARANCE,
    theme: 'black',
    liquidGlass: true,
  });

  const created = await getUserById(id);
  if (!created) throw new Error('Failed to create user.');
  return created;
}

export async function getUserByEmail(
  email: string
): Promise<(DbUser & { passwordHash: string }) | null> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM users WHERE email = ? LIMIT 1`,
    args: [email.trim().toLowerCase()],
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    ...mapUserRow(row),
    passwordHash: String(row.password_hash),
  };
}

export async function getUserById(id: string): Promise<DbUser | null> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM users WHERE id = ? LIMIT 1`,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  return mapUserRow(res.rows[0]);
}

export async function getUserWithPasswordById(
  id: string
): Promise<(DbUser & { passwordHash: string }) | null> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM users WHERE id = ? LIMIT 1`,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    ...mapUserRow(row),
    passwordHash: String(row.password_hash),
  };
}

export async function markWelcomeSeen(userId: string): Promise<void> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `UPDATE users SET has_seen_welcome = 1, updated_at = ? WHERE id = ?`,
    args: [Date.now(), userId],
  });
}

export async function updateUserOnboarding(
  userId: string,
  updates: {
    onboardingStep?: number;
    onboardingCompleted?: boolean;
    companyName?: string;
    advanceOnly?: boolean;
  }
): Promise<DbUser> {
  await initDatabase();
  const db = getDb();
  const existing = await getUserById(userId);
  if (!existing) throw new Error('User not found.');

  let nextStep = existing.onboardingStep;
  if (updates.onboardingStep !== undefined) {
    const requestedStep = clampInt(updates.onboardingStep, 1, 7, existing.onboardingStep);
    nextStep = updates.advanceOnly
      ? Math.max(existing.onboardingStep, requestedStep)
      : requestedStep;
  }
  const nextCompleted =
    updates.onboardingCompleted !== undefined
      ? updates.onboardingCompleted
      : existing.onboardingCompleted;

  const nextCompany =
    updates.companyName !== undefined
      ? updates.companyName.trim().slice(0, 80)
      : existing.companyName;

  const now = Date.now();
  await db.execute({
    sql: `UPDATE users
          SET onboarding_step = ?, onboarding_completed = ?, company_name = ?,
              has_seen_welcome = CASE WHEN ? = 1 THEN 1 ELSE has_seen_welcome END,
              updated_at = ?
          WHERE id = ?`,
    args: [nextStep, nextCompleted ? 1 : 0, nextCompany, nextCompleted ? 1 : 0, now, userId],
  });

  if (updates.companyName !== undefined && nextCompany) {
    await db.execute({
      sql: `UPDATE user_preferences SET app_name = ?, updated_at = ? WHERE user_id = ?`,
      args: [nextCompany, now, userId],
    });
  }

  return (await getUserById(userId))!;
}

export async function updateLastLogin(userId: string): Promise<void> {
  const db = getDb();
  const now = Date.now();
  await db.execute({
    sql: `UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`,
    args: [now, now, userId],
  });
}

export async function createSession(params: {
  userId: string;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ rawToken: string; sessionId: string; expiresAt: number }> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const expiresAt = now + 30 * 24 * 60 * 60 * 1000;
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const sessionId = crypto.randomUUID();

  await db.execute({
    sql: `INSERT INTO sessions (id, token_hash, user_id, user_agent, ip_address, created_at, last_active_at, expires_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      sessionId,
      tokenHash,
      params.userId,
      (params.userAgent || '').slice(0, 240),
      (params.ipAddress || '').slice(0, 64),
      now,
      now,
      expiresAt,
    ],
  });

  return { rawToken, sessionId, expiresAt };
}

export async function resolveSession(
  rawToken: string
): Promise<{ sessionId: string; user: DbUser } | null> {
  if (!rawToken) return null;
  await initDatabase();
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const now = Date.now();

  const res = await db.execute({
    sql: `SELECT s.id AS session_id, s.expires_at, s.revoked_at, s.last_active_at, u.*
          FROM sessions s
          JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ?
          LIMIT 1`,
    args: [tokenHash],
  });

  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  if (row.revoked_at != null || Number(row.expires_at) <= now) {
    return null;
  }

  const sessionId = String(row.session_id);
  const lastActive = Number(row.last_active_at || 0);
  if (now - lastActive > 60 * 1000) {
    db.execute({
      sql: `UPDATE sessions SET last_active_at = ? WHERE id = ?`,
      args: [now, sessionId],
    }).catch(() => {});
  }

  return {
    sessionId,
    user: mapUserRow(row),
  };
}

export async function revokeSessionById(sessionId: string, userId?: string): Promise<boolean> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const res = userId
    ? await db.execute({
        sql: `UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
        args: [now, sessionId, userId],
      })
    : await db.execute({
        sql: `UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`,
        args: [now, sessionId],
      });
  return res.rowsAffected > 0;
}

export async function revokeAllUserSessions(
  userId: string,
  exceptSessionId?: string
): Promise<number> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const res = exceptSessionId
    ? await db.execute({
        sql: `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL`,
        args: [now, userId, exceptSessionId],
      })
    : await db.execute({
        sql: `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
        args: [now, userId],
      });
  return res.rowsAffected;
}

export async function listUserSessions(
  userId: string,
  currentSessionId: string
): Promise<DbSessionInfo[]> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const res = await db.execute({
    sql: `SELECT id, user_agent, ip_address, created_at, last_active_at, expires_at
          FROM sessions
          WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
          ORDER BY last_active_at DESC`,
    args: [userId, now],
  });

  return res.rows.map((r) => ({
    id: String(r.id),
    userAgent: String(r.user_agent || 'Browser session'),
    ipAddress: String(r.ip_address || 'Unknown'),
    createdAt: Number(r.created_at),
    lastActiveAt: Number(r.last_active_at),
    expiresAt: Number(r.expires_at),
    isCurrent: String(r.id) === currentSessionId,
  }));
}

export async function createPasswordResetToken(userId: string): Promise<string> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const expiresAt = now + 30 * 60 * 1000;
  const rawToken = generateOpaqueToken(24);
  const id = crypto.randomUUID();

  await db.execute({
    sql: `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    args: [id, userId, hashToken(rawToken), expiresAt, now],
  });

  return rawToken;
}

export async function consumePasswordResetToken(
  rawToken: string,
  newPassword: string
): Promise<DbUser | null> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const res = await db.execute({
    sql: `SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ? LIMIT 1`,
    args: [hashToken(rawToken)],
  });

  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  if (row.used_at != null || Number(row.expires_at) <= now) {
    return null;
  }

  const userId = String(row.user_id);
  const resetId = String(row.id);

  await db.execute({
    sql: `UPDATE password_resets SET used_at = ? WHERE id = ?`,
    args: [now, resetId],
  });
  await db.execute({
    sql: `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`,
    args: [hashPassword(newPassword), now, userId],
  });
  await revokeAllUserSessions(userId);

  return await getUserById(userId);
}

export async function updateUserProfile(params: {
  userId: string;
  displayName?: string;
  email?: string;
}): Promise<DbUser> {
  await initDatabase();
  const db = getDb();
  const existing = await getUserById(params.userId);
  if (!existing) throw new Error('User not found.');

  const nextName =
    params.displayName !== undefined ? params.displayName.trim() : existing.displayName;
  const nextEmail =
    params.email !== undefined ? params.email.trim().toLowerCase() : existing.email;

  await db.execute({
    sql: `UPDATE users SET display_name = ?, email = ?, updated_at = ? WHERE id = ?`,
    args: [nextName, nextEmail, Date.now(), params.userId],
  });

  const updated = await getUserById(params.userId);
  if (!updated) throw new Error('User not found.');
  return updated;
}

export async function updateUserPassword(userId: string, newPassword: string): Promise<void> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`,
    args: [hashPassword(newPassword), Date.now(), userId],
  });
}

// ==========================================
// Encrypted User API Credentials
// ==========================================

export async function getUserCredentials(userId: string): Promise<{
  bufferToken: string;
  geminiKey: string;
  openaiKey: string;
  deepseekKey: string;
}> {
  await initDatabase();
  await ensureUserDefaults(userId);
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT buffer_token_enc, gemini_key_enc, openai_key_enc, deepseek_key_enc FROM user_credentials WHERE user_id = ? LIMIT 1`,
    args: [userId],
  });
  if (res.rows.length === 0) {
    return { bufferToken: '', geminiKey: '', openaiKey: '', deepseekKey: '' };
  }
  const row = res.rows[0];
  return {
    bufferToken: decryptSecret(row.buffer_token_enc as string | null),
    geminiKey: decryptSecret(row.gemini_key_enc as string | null),
    openaiKey: decryptSecret(row.openai_key_enc as string | null),
    deepseekKey: decryptSecret(row.deepseek_key_enc as string | null),
  };
}

export async function setUserBufferToken(userId: string, token: string | null): Promise<void> {
  await initDatabase();
  await ensureUserDefaults(userId);
  const db = getDb();
  const enc = token ? encryptSecret(token) : null;
  await db.execute({
    sql: `UPDATE user_credentials SET buffer_token_enc = ?, updated_at = ? WHERE user_id = ?`,
    args: [enc, Date.now(), userId],
  });
}

export async function setUserGeminiKey(userId: string, apiKey: string | null): Promise<void> {
  await initDatabase();
  await ensureUserDefaults(userId);
  const db = getDb();
  const enc = apiKey ? encryptSecret(apiKey) : null;
  await db.execute({
    sql: `UPDATE user_credentials SET gemini_key_enc = ?, updated_at = ? WHERE user_id = ?`,
    args: [enc, Date.now(), userId],
  });
}

export async function setUserOpenaiKey(userId: string, apiKey: string | null): Promise<void> {
  await initDatabase();
  await ensureUserDefaults(userId);
  const db = getDb();
  const enc = apiKey ? encryptSecret(apiKey) : null;
  await db.execute({
    sql: `UPDATE user_credentials SET openai_key_enc = ?, updated_at = ? WHERE user_id = ?`,
    args: [enc, Date.now(), userId],
  });
}

export async function setUserDeepseekKey(userId: string, apiKey: string | null): Promise<void> {
  await initDatabase();
  await ensureUserDefaults(userId);
  const db = getDb();
  const enc = apiKey ? encryptSecret(apiKey) : null;
  await db.execute({
    sql: `UPDATE user_credentials SET deepseek_key_enc = ?, updated_at = ? WHERE user_id = ?`,
    args: [enc, Date.now(), userId],
  });
}

// ==========================================
// User Preferences, Channels & Scheduled Posts
// ==========================================

function buildLegacyDerivedAppearance(
  theme: 'black' | 'charcoal' | 'light',
  liquidGlass: boolean
): AppearanceConfig {
  return sanitizeAppearanceConfig({
    ...DEFAULT_APPEARANCE,
    preset: liquidGlass ? 'apple-liquid-glass' : 'monochrome',
    enableLiquidGlass: liquidGlass,
    appearanceMode: theme === 'light' ? 'light' : theme === 'charcoal' ? 'dark' : 'black',
    blur: liquidGlass ? 24 : 0,
    transparency: liquidGlass ? 72 : 10,
    refractionIntensity: liquidGlass ? 55 : 0,
    borderIntensity: liquidGlass ? 68 : 28,
  });
}

export async function getUserPreferences(userId: string): Promise<DbPreferences> {
  await initDatabase();
  await ensureUserDefaults(userId);
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1`,
    args: [userId],
  });
  if (res.rows.length === 0) return DEFAULT_PREFS;
  const row = res.rows[0];
  const theme: 'black' | 'charcoal' | 'light' =
    row.theme === 'light' || row.theme === 'charcoal' || row.theme === 'black'
      ? row.theme
      : 'black';
  const liquidGlass = Boolean(row.liquid_glass);

  let appearance: AppearanceConfig;
  if (row.appearance_json) {
    try {
      appearance = sanitizeAppearanceConfig(JSON.parse(String(row.appearance_json)));
    } catch {
      appearance = buildLegacyDerivedAppearance(theme, liquidGlass);
    }
  } else {
    appearance = buildLegacyDerivedAppearance(theme, liquidGlass);
  }

  return {
    appName: String(row.app_name || DEFAULT_PREFS.appName),
    appSubtitle: String(row.app_subtitle || DEFAULT_PREFS.appSubtitle),
    avatarUrl: String(row.avatar_url || ''),
    theme,
    liquidGlass: appearance.enableLiquidGlass,
    sidebarCollapsed: Boolean(row.sidebar_collapsed),
    preferredAiTitleProvider: normalizeAiTitleProvider(row.preferred_ai_provider),
    appearance,
  };
}

export async function saveUserPreferences(
  userId: string,
  prefs: Partial<DbPreferences>
): Promise<DbPreferences> {
  const current = await getUserPreferences(userId);
  const nextAppearance = prefs.appearance
    ? sanitizeAppearanceConfig(
        {
          ...current.appearance,
          ...prefs.appearance,
          wallpaper: {
            ...current.appearance.wallpaper,
            ...(prefs.appearance.wallpaper || {}),
          },
        },
        current.appearance
      )
    : sanitizeAppearanceConfig({
        ...current.appearance,
        ...(prefs.theme !== undefined
          ? { appearanceMode: prefs.theme === 'light' ? 'light' : prefs.theme === 'charcoal' ? 'dark' : 'black' }
          : {}),
        ...(prefs.liquidGlass !== undefined ? { enableLiquidGlass: Boolean(prefs.liquidGlass) } : {}),
      });

  const nextTheme: 'black' | 'charcoal' | 'light' =
    prefs.appearance?.appearanceMode !== undefined
      ? nextAppearance.appearanceMode === 'light'
        ? 'light'
        : nextAppearance.appearanceMode === 'dark'
        ? 'charcoal'
        : 'black'
      : prefs.theme === 'light' || prefs.theme === 'charcoal' || prefs.theme === 'black'
      ? prefs.theme
      : current.theme;

  const nextPreferredAi =
    prefs.preferredAiTitleProvider !== undefined
      ? normalizeAiTitleProvider(prefs.preferredAiTitleProvider)
      : current.preferredAiTitleProvider;

  const next: DbPreferences = {
    appName: (prefs.appName ?? current.appName).trim().slice(0, 80) || DEFAULT_PREFS.appName,
    appSubtitle: (prefs.appSubtitle ?? current.appSubtitle).trim().slice(0, 100) || DEFAULT_PREFS.appSubtitle,
    avatarUrl: prefs.avatarUrl !== undefined ? String(prefs.avatarUrl) : current.avatarUrl,
    theme: nextTheme,
    liquidGlass: nextAppearance.enableLiquidGlass,
    sidebarCollapsed:
      prefs.sidebarCollapsed !== undefined
        ? Boolean(prefs.sidebarCollapsed)
        : current.sidebarCollapsed,
    preferredAiTitleProvider: nextPreferredAi,
    appearance: nextAppearance,
  };

  const db = getDb();
  await db.execute({
    sql: `UPDATE user_preferences
          SET app_name = ?, app_subtitle = ?, avatar_url = ?, theme = ?, liquid_glass = ?, sidebar_collapsed = ?, preferred_ai_provider = ?, appearance_json = ?, updated_at = ?
          WHERE user_id = ?`,
    args: [
      next.appName,
      next.appSubtitle,
      next.avatarUrl,
      next.theme,
      next.liquidGlass ? 1 : 0,
      next.sidebarCollapsed ? 1 : 0,
      next.preferredAiTitleProvider,
      JSON.stringify(next.appearance),
      Date.now(),
      userId,
    ],
  });

  return next;
}

export interface DbWallpaperRecord {
  userId: string;
  mimeType: string;
  data: Uint8Array;
  sha256: string;
  sizeBytes: number;
  updatedAt: number;
}

export async function getSystemSetting<T = Record<string, unknown>>(
  key: string
): Promise<T | null> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT value_json FROM system_settings WHERE key = ? LIMIT 1`,
    args: [key],
  });
  if (res.rows.length === 0 || !res.rows[0].value_json) return null;
  try {
    return JSON.parse(String(res.rows[0].value_json)) as T;
  } catch {
    return null;
  }
}

export async function setSystemSetting(
  key: string,
  value: unknown,
  updatedByUserId?: string | null
): Promise<void> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  await db.execute({
    sql: `INSERT INTO system_settings (key, value_json, updated_by_user_id, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET
            value_json = excluded.value_json,
            updated_by_user_id = excluded.updated_by_user_id,
            updated_at = excluded.updated_at`,
    args: [key, JSON.stringify(value), updatedByUserId || null, now],
  });
}

export async function deleteSystemSetting(key: string): Promise<void> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `DELETE FROM system_settings WHERE key = ?`,
    args: [key],
  });
}

export async function saveUserWallpaper(
  userId: string,
  params: { mimeType: string; data: Uint8Array; sha256: string }
): Promise<{ sha256: string; mimeType: string; sizeBytes: number; updatedAt: number; preferences: DbPreferences }> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const sizeBytes = params.data.byteLength;

  await db.execute({
    sql: `INSERT INTO user_wallpapers (user_id, mime_type, data_blob, sha256, size_bytes, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            mime_type = excluded.mime_type,
            data_blob = excluded.data_blob,
            sha256 = excluded.sha256,
            size_bytes = excluded.size_bytes,
            updated_at = excluded.updated_at`,
    args: [userId, params.mimeType, params.data, params.sha256, sizeBytes, now],
  });

  const currentPrefs = await getUserPreferences(userId);
  const updatedPrefs = await saveUserPreferences(userId, {
    appearance: {
      ...currentPrefs.appearance,
      wallpaper: {
        ...currentPrefs.appearance.wallpaper,
        sourceType: 'custom',
        customVersion: params.sha256,
        customMimeType: params.mimeType,
        customSizeBytes: sizeBytes,
      },
    },
  });

  return {
    sha256: params.sha256,
    mimeType: params.mimeType,
    sizeBytes,
    updatedAt: now,
    preferences: updatedPrefs,
  };
}

export async function getUserWallpaper(userId: string): Promise<DbWallpaperRecord | null> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT user_id, mime_type, data_blob, sha256, size_bytes, updated_at
          FROM user_wallpapers WHERE user_id = ? LIMIT 1`,
    args: [userId],
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  const rawBlob = row.data_blob;
  let bytes: Uint8Array;
  if (rawBlob instanceof Uint8Array) {
    bytes = rawBlob;
  } else if (rawBlob instanceof ArrayBuffer) {
    bytes = new Uint8Array(rawBlob);
  } else if (Buffer.isBuffer(rawBlob)) {
    bytes = new Uint8Array(rawBlob);
  } else {
    return null;
  }
  return {
    userId: String(row.user_id),
    mimeType: String(row.mime_type),
    data: bytes,
    sha256: String(row.sha256),
    sizeBytes: Number(row.size_bytes),
    updatedAt: Number(row.updated_at),
  };
}

export async function deleteUserWallpaper(userId: string): Promise<DbPreferences> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `DELETE FROM user_wallpapers WHERE user_id = ?`,
    args: [userId],
  });
  const currentPrefs = await getUserPreferences(userId);
  return await saveUserPreferences(userId, {
    appearance: {
      ...currentPrefs.appearance,
      wallpaper: {
        ...currentPrefs.appearance.wallpaper,
        sourceType: 'builtin',
        customVersion: null,
        customMimeType: null,
        customSizeBytes: null,
      },
    },
  });
}

function mapScheduledPostRow(r: any): DbScheduledPost {
  let bufferPostIds: Record<string, string> | undefined;
  if (r.buffer_post_ids_json) {
    try {
      bufferPostIds = JSON.parse(String(r.buffer_post_ids_json));
    } catch {
      bufferPostIds = undefined;
    }
  }
  let platformOptions: Record<string, unknown> | undefined;
  if (r.platform_options_json) {
    try {
      platformOptions = JSON.parse(String(r.platform_options_json));
    } catch {
      platformOptions = undefined;
    }
  }
  return {
    id: String(r.id),
    organizationId: r.organization_id ? String(r.organization_id) : undefined,
    createdByUserId: r.user_id != null ? String(r.user_id) : null,
    bufferPostIds,
    bufferPostId: r.buffer_post_id ? String(r.buffer_post_id) : undefined,
    isImported: Boolean(r.is_imported),
    importedAt: r.imported_at != null ? Number(r.imported_at) : undefined,
    publishedAt: r.published_at != null ? Number(r.published_at) : undefined,
    channelId: String(r.channel_id),
    channelName: String(r.channel_name),
    service: String(r.service),
    avatar: r.avatar ? String(r.avatar) : undefined,
    time: String(r.time_label),
    title: String(r.title),
    dateKey: String(r.date_key),
    videoUrl: String(r.video_url || ''),
    platformOptions,
    status: (r.status as 'draft' | 'scheduled' | 'published' | 'failed') || 'scheduled',
    mediaType: (r.media_type as 'video' | 'image') || 'video',
    caption: r.caption ? String(r.caption) : String(r.title),
    createdAt: r.created_at ? Number(r.created_at) : undefined,
    updatedAt: r.updated_at ? Number(r.updated_at) : undefined,
  };
}

export async function getOrgChannels(organizationId: string): Promise<any[]> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT data_json FROM user_channels WHERE organization_id = ? ORDER BY updated_at DESC`,
    args: [organizationId],
  });
  return res.rows
    .map((r) => {
      try {
        return JSON.parse(String(r.data_json));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export async function replaceOrgChannels(
  organizationId: string,
  actorUserId: string,
  channels: any[]
): Promise<void> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  const tx = await db.transaction('write');
  try {
    await tx.execute({
      sql: `DELETE FROM user_channels WHERE organization_id = ?`,
      args: [organizationId],
    });
    const seen = new Set<string>();
    for (const ch of channels) {
      if (!ch?.id) continue;
      const chId = String(ch.id);
      if (seen.has(chId)) continue;
      seen.add(chId);
      await tx.execute({
        sql: `INSERT INTO user_channels (id, user_id, organization_id, data_json, updated_at)
              VALUES (?, ?, ?, ?, ?)`,
        args: [chId, actorUserId, organizationId, JSON.stringify(ch), now],
      });
    }
    await tx.commit();
  } catch (err) {
    if (!tx.closed) {
      await tx.rollback();
    }
    throw err;
  }
}

export async function removeOrgChannel(
  organizationId: string,
  channelId: string
): Promise<boolean> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `DELETE FROM user_channels WHERE organization_id = ? AND id = ?`,
    args: [organizationId, channelId],
  });
  return res.rowsAffected > 0;
}

export async function getUserChannels(userId: string): Promise<any[]> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT data_json FROM user_channels WHERE user_id = ? ORDER BY updated_at DESC`,
    args: [userId],
  });
  return res.rows
    .map((r) => {
      try {
        return JSON.parse(String(r.data_json));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export async function replaceUserChannels(userId: string, channels: any[]): Promise<void> {
  await initDatabase();
  const db = getDb();
  const userRes = await db.execute({
    sql: `SELECT active_org_id FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  const activeOrgId = userRes.rows[0]?.active_org_id
    ? String(userRes.rows[0].active_org_id)
    : null;
  if (activeOrgId) {
    await replaceOrgChannels(activeOrgId, userId, channels);
    return;
  }
  const now = Date.now();
  const tx = await db.transaction('write');
  try {
    await tx.execute({
      sql: `DELETE FROM user_channels WHERE user_id = ?`,
      args: [userId],
    });
    for (const ch of channels) {
      if (!ch?.id) continue;
      await tx.execute({
        sql: `INSERT INTO user_channels (id, user_id, data_json, updated_at) VALUES (?, ?, ?, ?)`,
        args: [String(ch.id), userId, JSON.stringify(ch), now],
      });
    }
    await tx.commit();
  } catch (err) {
    if (!tx.closed) await tx.rollback();
    throw err;
  }
}

export async function removeUserChannel(userId: string, channelId: string): Promise<void> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `DELETE FROM user_channels WHERE user_id = ? AND id = ?`,
    args: [userId, channelId],
  });
}

export async function getOrgScheduledPosts(organizationId: string): Promise<DbScheduledPost[]> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM scheduled_posts WHERE organization_id = ? ORDER BY created_at DESC`,
    args: [organizationId],
  });
  return res.rows.map(mapScheduledPostRow);
}

export async function getOrgScheduledPostById(
  organizationId: string,
  postId: string
): Promise<DbScheduledPost | null> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM scheduled_posts WHERE organization_id = ? AND id = ? LIMIT 1`,
    args: [organizationId, postId],
  });
  if (res.rows.length === 0) return null;
  return mapScheduledPostRow(res.rows[0]);
}

export async function findPostOrgsByBufferPostId(bufferPostId: string): Promise<string[]> {
  await initDatabase();
  const db = getDb();
  const trimmed = String(bufferPostId || '').trim();
  if (!trimmed) return [];
  const res = await db.execute({
    sql: `SELECT DISTINCT organization_id
          FROM scheduled_posts
          WHERE organization_id IS NOT NULL
            AND (buffer_post_id = ? OR buffer_post_ids_json LIKE ?)`,
    args: [trimmed, `%"${trimmed.replace(/[%_\\]/g, '')}"%`],
  });
  return res.rows.map((r) => String(r.organization_id));
}

export async function getUserScheduledPosts(userId: string): Promise<DbScheduledPost[]> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM scheduled_posts WHERE user_id = ? ORDER BY created_at DESC`,
    args: [userId],
  });
  return res.rows.map(mapScheduledPostRow);
}

export async function upsertOrgScheduledPost(
  organizationId: string,
  actorUserId: string,
  post: DbScheduledPost
): Promise<DbScheduledPost> {
  await initDatabase();
  const db = getDb();
  const now = Date.now();
  await db.execute({
    sql: `INSERT INTO scheduled_posts
          (id, user_id, organization_id, channel_id, channel_name, service, avatar, time_label, title, date_key, video_url, buffer_post_ids_json, buffer_post_id, is_imported, imported_at, published_at, platform_options_json, status, media_type, caption, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(organization_id, id) DO UPDATE SET
            channel_id = excluded.channel_id,
            channel_name = excluded.channel_name,
            service = excluded.service,
            avatar = excluded.avatar,
            time_label = excluded.time_label,
            title = excluded.title,
            date_key = excluded.date_key,
            video_url = excluded.video_url,
            buffer_post_ids_json = excluded.buffer_post_ids_json,
            buffer_post_id = COALESCE(scheduled_posts.buffer_post_id, excluded.buffer_post_id),
            platform_options_json = excluded.platform_options_json,
            status = excluded.status,
            media_type = excluded.media_type,
            caption = excluded.caption,
            updated_at = excluded.updated_at`,
    args: [
      post.id,
      post.createdByUserId || actorUserId,
      organizationId,
      post.channelId,
      post.channelName,
      post.service,
      post.avatar || null,
      post.time,
      post.title,
      post.dateKey,
      post.videoUrl || '',
      post.bufferPostIds ? JSON.stringify(post.bufferPostIds) : null,
      post.bufferPostId || null,
      post.isImported ? 1 : 0,
      post.importedAt || null,
      post.publishedAt || null,
      post.platformOptions ? JSON.stringify(post.platformOptions) : null,
      post.status || 'scheduled',
      post.mediaType || 'video',
      post.caption || post.title || '',
      post.createdAt || now,
      now,
    ],
  });
  return {
    ...post,
    organizationId,
    createdByUserId: post.createdByUserId || actorUserId,
    updatedAt: now,
  };
}

export async function upsertUserScheduledPost(
  userId: string,
  post: DbScheduledPost
): Promise<DbScheduledPost> {
  await initDatabase();
  const db = getDb();
  const userRes = await db.execute({
    sql: `SELECT active_org_id FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  const activeOrgId = userRes.rows[0]?.active_org_id
    ? String(userRes.rows[0].active_org_id)
    : null;
  if (!activeOrgId) {
    throw new Error('Active organization is required to save scheduled posts.');
  }
  return await upsertOrgScheduledPost(activeOrgId, userId, post);
}

export async function importOrgHistoricalBufferPosts(
  organizationId: string,
  actorUserId: string,
  candidates: Array<{
    bufferPostId: string;
    channelId: string;
    channelName: string;
    service: string;
    avatar?: string;
    time: string;
    title: string;
    caption: string;
    dateKey: string;
    mediaUrl?: string;
    mediaType: 'video' | 'image';
    publishedAt: number;
  }>
): Promise<{ importedCount: number; skippedCount: number }> {
  await initDatabase();
  const db = getDb();

  const existingRes = await db.execute({
    sql: `SELECT channel_id, buffer_post_id, buffer_post_ids_json
          FROM scheduled_posts
          WHERE organization_id = ?`,
    args: [organizationId],
  });

  const knownKeys = new Set<string>();
  const knownGlobalIds = new Set<string>();
  for (const r of existingRes.rows) {
    const chId = String(r.channel_id || '');
    if (r.buffer_post_id) {
      const bid = String(r.buffer_post_id);
      knownKeys.add(`${chId}::${bid}`);
      knownGlobalIds.add(bid);
    }
    if (r.buffer_post_ids_json) {
      try {
        const parsed = JSON.parse(String(r.buffer_post_ids_json));
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v) {
              knownKeys.add(`${k}::${v}`);
              knownGlobalIds.add(v);
            }
          }
        }
      } catch {
        // ignore malformed json
      }
    }
  }

  let importedCount = 0;
  let skippedCount = 0;
  const now = Date.now();

  for (const item of candidates) {
    const compositeKey = `${item.channelId}::${item.bufferPostId}`;
    if (knownKeys.has(compositeKey) || knownGlobalIds.has(item.bufferPostId)) {
      skippedCount++;
      continue;
    }

    const rowId = `buf-hist-${item.channelId}-${item.bufferPostId}`.slice(0, 140);
    const res = await db.execute({
      sql: `INSERT INTO scheduled_posts
            (id, user_id, organization_id, channel_id, channel_name, service, avatar, time_label, title, date_key, video_url, buffer_post_ids_json, buffer_post_id, is_imported, imported_at, published_at, platform_options_json, status, media_type, caption, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, 'published', ?, ?, ?, ?)
            ON CONFLICT DO NOTHING`,
      args: [
        rowId,
        actorUserId,
        organizationId,
        item.channelId,
        item.channelName,
        item.service,
        item.avatar || null,
        item.time,
        item.title,
        item.dateKey,
        item.mediaUrl || '',
        JSON.stringify({ [item.channelId]: item.bufferPostId }),
        item.bufferPostId,
        now,
        item.publishedAt,
        item.mediaType,
        item.caption,
        item.publishedAt,
        now,
      ],
    });

    if (res.rowsAffected > 0) {
      knownKeys.add(compositeKey);
      knownGlobalIds.add(item.bufferPostId);
      importedCount++;
    } else {
      skippedCount++;
    }
  }

  return { importedCount, skippedCount };
}

export async function importHistoricalBufferPosts(
  userId: string,
  candidates: Array<{
    bufferPostId: string;
    channelId: string;
    channelName: string;
    service: string;
    avatar?: string;
    time: string;
    title: string;
    caption: string;
    dateKey: string;
    mediaUrl?: string;
    mediaType: 'video' | 'image';
    publishedAt: number;
  }>
): Promise<{ importedCount: number; skippedCount: number }> {
  await initDatabase();
  const db = getDb();
  const userRes = await db.execute({
    sql: `SELECT active_org_id FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  const activeOrgId = userRes.rows[0]?.active_org_id
    ? String(userRes.rows[0].active_org_id)
    : null;
  if (!activeOrgId) {
    throw new Error('Active organization is required to import historical Buffer posts.');
  }
  return await importOrgHistoricalBufferPosts(activeOrgId, userId, candidates);
}

export async function deleteOrgScheduledPost(
  organizationId: string,
  postId: string
): Promise<boolean> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `DELETE FROM scheduled_posts WHERE organization_id = ? AND id = ?`,
    args: [organizationId, postId],
  });
  return res.rowsAffected > 0;
}

export async function deleteUserScheduledPost(userId: string, postId: string): Promise<void> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `DELETE FROM scheduled_posts WHERE user_id = ? AND id = ?`,
    args: [userId, postId],
  });
}

// ==========================================
// Admin Queries & Audit Log
// ==========================================

export async function recordAuditLog(params: {
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetUserId?: string | null;
  targetEmail?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  await initDatabase();
  const db = getDb();
  await db.execute({
    sql: `INSERT INTO admin_audit_logs
          (id, actor_user_id, actor_email, action, target_user_id, target_email, details_json, ip_address, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      crypto.randomUUID(),
      params.actorUserId,
      params.actorEmail,
      params.action,
      params.targetUserId || null,
      params.targetEmail || null,
      params.details ? JSON.stringify(params.details) : null,
      (params.ipAddress || '').slice(0, 64),
      Date.now(),
    ],
  });
}

export async function listAuditLogs(limit = 50): Promise<any[]> {
  await initDatabase();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?`,
    args: [limit],
  });
  return res.rows.map((r) => ({
    id: String(r.id),
    actorUserId: r.actor_user_id ? String(r.actor_user_id) : null,
    actorEmail: r.actor_email ? String(r.actor_email) : null,
    action: String(r.action),
    targetUserId: r.target_user_id ? String(r.target_user_id) : null,
    targetEmail: r.target_email ? String(r.target_email) : null,
    details: r.details_json ? JSON.parse(String(r.details_json)) : undefined,
    ipAddress: r.ip_address ? String(r.ip_address) : null,
    createdAt: Number(r.created_at),
  }));
}
