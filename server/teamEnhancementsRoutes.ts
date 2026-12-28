import crypto from 'crypto';
import type { Express } from 'express';
import { getClientIp, requireAdmin, requireAuth } from './authRoutes.js';
import {
  createBufferGraphQLPosts,
  fetchBufferBootstrap,
  invalidateBufferSessionCache,
} from './bufferService.js';
import { redactSecrets } from './cookies.js';
import { decryptSecret, encryptSecret } from './crypto.js';
import {
  getDb,
  getOrgChannels,
  getUserCredentials,
  initDatabase,
  recordAuditLog,
  upsertOrgScheduledPost,
} from './db.js';
import {
  hasMinOrgRole,
  initOrganizationSchema,
  resolveActiveOrganization,
} from './organizationRoutes.js';
import { sanitizePlainText } from './sanitize.js';
import { testTitleProviderConnection } from './aiProvider.js';
import { validateGeminiApiKey } from './geminiService.js';

export type TeamAiProviderId = 'gemini' | 'openai' | 'deepseek';
export type OrgDefaultAiProvider = 'auto' | 'cloudflare' | 'gemini' | 'openai' | 'deepseek';

export interface PlatformFeatureFlags {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  multiBufferPublishing: boolean;
  sharedTeamAiKeys: boolean;
  publicSuggestionsEnabled: boolean;
  publicRegistrationEnabled: boolean;
  youtubeTitleStudioEnabled: boolean;
}

export const DEFAULT_FEATURE_FLAGS: PlatformFeatureFlags = {
  maintenanceMode: false,
  maintenanceMessage:
    'BufferPlus is currently performing scheduled maintenance. Please check back shortly.',
  multiBufferPublishing: true,
  sharedTeamAiKeys: true,
  publicSuggestionsEnabled: true,
  publicRegistrationEnabled: true,
  youtubeTitleStudioEnabled: true,
};

export interface NotificationPrefs {
  emailPublishFailures: boolean;
  emailWeeklyDigest: boolean;
  emailTeamInvites: boolean;
  inAppPublishAlerts: boolean;
  inAppAiUsageAlerts: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  emailPublishFailures: true,
  emailWeeklyDigest: false,
  emailTeamInvites: true,
  inAppPublishAlerts: true,
  inAppAiUsageAlerts: true,
};

let enhancementsInitPromise: Promise<void> | null = null;

export function resetPlatformEnhancementsInitForTests(): void {
  enhancementsInitPromise = null;
}

export async function initPlatformEnhancementsSchema(): Promise<void> {
  if (enhancementsInitPromise) return enhancementsInitPromise;

  enhancementsInitPromise = (async () => {
    await initDatabase();
    await initOrganizationSchema();
    const db = getDb();

    await db.executeMultiple(`
      CREATE TABLE IF NOT EXISTS organization_buffer_connections (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        label TEXT NOT NULL,
        token_enc TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'connected',
        last_validated_at INTEGER,
        last_error TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_org_buf_conn_org
        ON organization_buffer_connections(organization_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS organization_buffer_channels (
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        connection_id TEXT NOT NULL REFERENCES organization_buffer_connections(id) ON DELETE CASCADE,
        channel_id TEXT NOT NULL,
        owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        data_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (organization_id, channel_id)
      );

      CREATE INDEX IF NOT EXISTS idx_org_buf_ch_conn
        ON organization_buffer_channels(connection_id);

      CREATE TABLE IF NOT EXISTS post_publish_destinations (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        connection_id TEXT,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL,
        service TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        buffer_post_id TEXT,
        idempotency_key TEXT NOT NULL UNIQUE,
        caption_override TEXT,
        error_message TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        published_at INTEGER,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_pub_dest_post
        ON post_publish_destinations(organization_id, post_id);

      CREATE INDEX IF NOT EXISTS idx_pub_dest_status
        ON post_publish_destinations(organization_id, status);

      CREATE TABLE IF NOT EXISTS organization_ai_credentials (
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        provider TEXT NOT NULL CHECK (provider IN ('gemini', 'openai', 'deepseek')),
        api_key_enc TEXT NOT NULL,
        configured_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (organization_id, provider)
      );

      CREATE TABLE IF NOT EXISTS organization_ai_settings (
        organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
        default_provider TEXT NOT NULL DEFAULT 'auto',
        allow_member_use_team_keys INTEGER NOT NULL DEFAULT 1,
        updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_usage_logs (
        id TEXT PRIMARY KEY,
        organization_id TEXT,
        user_id TEXT,
        provider TEXT NOT NULL,
        model TEXT,
        task TEXT NOT NULL,
        key_source TEXT NOT NULL DEFAULT 'platform',
        latency_ms INTEGER,
        status TEXT NOT NULL DEFAULT 'ok',
        error_code TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ai_usage_org_created
        ON ai_usage_logs(organization_id, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_ai_usage_created
        ON ai_usage_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_by_user_id TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_posts_org_status
        ON scheduled_posts(organization_id, status);
    `);

    const additiveAlters = [
      `ALTER TABLE user_preferences ADD COLUMN notifications_json TEXT`,
      `ALTER TABLE contact_submissions ADD COLUMN status TEXT DEFAULT 'open'`,
    ];
    for (const sql of additiveAlters) {
      try {
        await db.execute(sql);
      } catch {
        // Already exists
      }
    }

    // One-time safe backfill: preserve existing per-user Buffer tokens inside org connection table
    const mig = await db.execute({
      sql: `SELECT 1 FROM schema_migrations WHERE id = ? LIMIT 1`,
      args: ['2026_12_multi_buffer_backfill_v1'],
    });
    if (mig.rows.length === 0) {
      const now = Date.now();
      const legacy = await db.execute({
        sql: `SELECT uc.user_id, uc.buffer_token_enc, u.active_org_id, u.display_name
              FROM user_credentials uc
              JOIN users u ON u.id = uc.user_id
              WHERE uc.buffer_token_enc IS NOT NULL AND uc.buffer_token_enc != ''`,
        args: [],
      });
      for (const row of legacy.rows) {
        const userId = String(row.user_id);
        const orgId = row.active_org_id ? String(row.active_org_id) : null;
        if (!orgId) continue;
        const orgCheck = await db.execute({
          sql: `SELECT 1 FROM organizations WHERE id = ? LIMIT 1`,
          args: [orgId],
        });
        if (orgCheck.rows.length === 0) continue;
        const existingConn = await db.execute({
          sql: `SELECT id FROM organization_buffer_connections WHERE organization_id = ? AND owner_user_id = ? LIMIT 1`,
          args: [orgId, userId],
        });
        if (existingConn.rows.length === 0) {
          const label = `${String(row.display_name || 'Primary').slice(0, 40)}'s Buffer`;
          await db.execute({
            sql: `INSERT INTO organization_buffer_connections
                  (id, organization_id, owner_user_id, label, token_enc, status, last_validated_at, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, 'connected', ?, ?, ?)`,
            args: [crypto.randomUUID(), orgId, userId, label, String(row.buffer_token_enc), now, now, now],
          });
        }
      }
      await db.execute({
        sql: `INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`,
        args: ['2026_12_multi_buffer_backfill_v1', now],
      });
    }
  })();

  return enhancementsInitPromise;
}

export async function getPlatformFeatureFlags(): Promise<PlatformFeatureFlags> {
  await initPlatformEnhancementsSchema();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT value_json FROM platform_settings WHERE key = 'feature_flags' LIMIT 1`,
    args: [],
  });
  if (res.rows.length === 0 || !res.rows[0].value_json) {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
  try {
    const parsed = JSON.parse(String(res.rows[0].value_json));
    return {
      maintenanceMode: Boolean(parsed.maintenanceMode),
      maintenanceMessage:
        typeof parsed.maintenanceMessage === 'string' && parsed.maintenanceMessage.trim()
          ? parsed.maintenanceMessage.trim().slice(0, 300)
          : DEFAULT_FEATURE_FLAGS.maintenanceMessage,
      multiBufferPublishing:
        parsed.multiBufferPublishing !== undefined ? Boolean(parsed.multiBufferPublishing) : true,
      sharedTeamAiKeys:
        parsed.sharedTeamAiKeys !== undefined ? Boolean(parsed.sharedTeamAiKeys) : true,
      publicSuggestionsEnabled:
        parsed.publicSuggestionsEnabled !== undefined ? Boolean(parsed.publicSuggestionsEnabled) : true,
      publicRegistrationEnabled:
        parsed.publicRegistrationEnabled !== undefined ? Boolean(parsed.publicRegistrationEnabled) : true,
      youtubeTitleStudioEnabled:
        parsed.youtubeTitleStudioEnabled !== undefined ? Boolean(parsed.youtubeTitleStudioEnabled) : true,
    };
  } catch {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
}

export async function logAiUsage(params: {
  organizationId?: string | null;
  userId?: string | null;
  provider: string;
  model?: string | null;
  task: string;
  keySource: 'personal' | 'team' | 'platform';
  latencyMs?: number | null;
  status: 'ok' | 'error';
  errorCode?: string | null;
}): Promise<void> {
  try {
    await initPlatformEnhancementsSchema();
    const db = getDb();
    await db.execute({
      sql: `INSERT INTO ai_usage_logs
            (id, organization_id, user_id, provider, model, task, key_source, latency_ms, status, error_code, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        params.organizationId || null,
        params.userId || null,
        String(params.provider).slice(0, 40),
        params.model ? String(params.model).slice(0, 100) : null,
        String(params.task).slice(0, 60),
        params.keySource,
        Number.isFinite(params.latencyMs) ? Math.max(0, Math.round(Number(params.latencyMs))) : null,
        params.status,
        params.errorCode ? String(params.errorCode).slice(0, 60) : null,
        Date.now(),
      ],
    });
  } catch {
    // Non-fatal telemetry logging
  }
}

export interface ResolvedOrgAiCredentials {
  geminiKey: string;
  openaiKey: string;
  deepseekKey: string;
  keySources: {
    gemini: 'personal' | 'team' | 'none';
    openai: 'personal' | 'team' | 'none';
    deepseek: 'personal' | 'team' | 'none';
  };
  teamDefaultProvider: OrgDefaultAiProvider;
  allowMemberUseTeamKeys: boolean;
}

export async function resolveEffectiveOrgAiCredentials(
  userId: string,
  organizationId: string | null
): Promise<ResolvedOrgAiCredentials> {
  await initPlatformEnhancementsSchema();
  const personal = await getUserCredentials(userId);
  const result: ResolvedOrgAiCredentials = {
    geminiKey: personal.geminiKey,
    openaiKey: personal.openaiKey,
    deepseekKey: personal.deepseekKey,
    keySources: {
      gemini: personal.geminiKey ? 'personal' : 'none',
      openai: personal.openaiKey ? 'personal' : 'none',
      deepseek: personal.deepseekKey ? 'personal' : 'none',
    },
    teamDefaultProvider: 'auto',
    allowMemberUseTeamKeys: true,
  };

  if (!organizationId) return result;

  const flags = await getPlatformFeatureFlags();
  if (!flags.sharedTeamAiKeys) return result;

  const db = getDb();
  const settingsRes = await db.execute({
    sql: `SELECT default_provider, allow_member_use_team_keys
          FROM organization_ai_settings WHERE organization_id = ? LIMIT 1`,
    args: [organizationId],
  });
  const allowTeam =
    settingsRes.rows.length === 0 ? true : Boolean(settingsRes.rows[0].allow_member_use_team_keys);
  result.allowMemberUseTeamKeys = allowTeam;
  if (settingsRes.rows.length > 0 && settingsRes.rows[0].default_provider) {
    const raw = String(settingsRes.rows[0].default_provider);
    if (['auto', 'cloudflare', 'gemini', 'openai', 'deepseek'].includes(raw)) {
      result.teamDefaultProvider = raw as OrgDefaultAiProvider;
    }
  }

  if (!allowTeam) return result;

  const teamKeysRes = await db.execute({
    sql: `SELECT provider, api_key_enc FROM organization_ai_credentials WHERE organization_id = ?`,
    args: [organizationId],
  });

  for (const row of teamKeysRes.rows) {
    const provider = String(row.provider) as TeamAiProviderId;
    const decrypted = decryptSecret(row.api_key_enc as string | null);
    if (!decrypted) continue;
    if (provider === 'gemini' && !result.geminiKey) {
      result.geminiKey = decrypted;
      result.keySources.gemini = 'team';
    } else if (provider === 'openai' && !result.openaiKey) {
      result.openaiKey = decrypted;
      result.keySources.openai = 'team';
    } else if (provider === 'deepseek' && !result.deepseekKey) {
      result.deepseekKey = decrypted;
      result.keySources.deepseek = 'team';
    }
  }

  return result;
}

function normalizeTeamProvider(raw: unknown): TeamAiProviderId | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'gemini' || s === 'openai' || s === 'deepseek') return s;
  return null;
}

async function syncConnectionChannelsToDb(params: {
  organizationId: string;
  connectionId: string;
  ownerUserId: string;
  channels: any[];
}): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const tx = await db.transaction('write');
  try {
    await tx.execute({
      sql: `DELETE FROM organization_buffer_channels WHERE organization_id = ? AND connection_id = ?`,
      args: [params.organizationId, params.connectionId],
    });
    for (const ch of params.channels) {
      if (!ch?.id) continue;
      const chId = String(ch.id);
      const enriched = {
        ...ch,
        connectionId: params.connectionId,
      };
      await tx.execute({
        sql: `INSERT INTO organization_buffer_channels
              (organization_id, connection_id, channel_id, owner_user_id, data_json, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(organization_id, channel_id) DO UPDATE SET
                connection_id = excluded.connection_id,
                owner_user_id = excluded.owner_user_id,
                data_json = excluded.data_json,
                updated_at = excluded.updated_at`,
        args: [
          params.organizationId,
          params.connectionId,
          chId,
          params.ownerUserId,
          JSON.stringify(enriched),
          now,
        ],
      });
      // Mirror into user_channels so existing single-org views seamlessly display all team channels
      await tx.execute({
        sql: `INSERT INTO user_channels (id, user_id, organization_id, data_json, updated_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(organization_id, id) DO UPDATE SET
                data_json = excluded.data_json,
                updated_at = excluded.updated_at`,
        args: [chId, params.ownerUserId, params.organizationId, JSON.stringify(enriched), now],
      });
    }
    await tx.commit();
  } catch (err) {
    if (!tx.closed) await tx.rollback();
    throw err;
  }
}

export async function getEnrichedOrgChannels(organizationId: string): Promise<any[]> {
  await initPlatformEnhancementsSchema();
  const db = getDb();
  const connRes = await db.execute({
    sql: `SELECT c.id, c.label, c.owner_user_id, c.status, u.display_name AS owner_name
          FROM organization_buffer_connections c
          LEFT JOIN users u ON u.id = c.owner_user_id
          WHERE c.organization_id = ?`,
    args: [organizationId],
  });
  const connMap = new Map<string, { label: string; ownerName: string; status: string; ownerUserId: string }>();
  for (const r of connRes.rows) {
    connMap.set(String(r.id), {
      label: String(r.label),
      ownerName: r.owner_name ? String(r.owner_name) : 'Team member',
      status: String(r.status || 'connected'),
      ownerUserId: r.owner_user_id ? String(r.owner_user_id) : '',
    });
  }

  const chRes = await db.execute({
    sql: `SELECT channel_id, connection_id, data_json
          FROM organization_buffer_channels
          WHERE organization_id = ?
          ORDER BY updated_at DESC`,
    args: [organizationId],
  });

  if (chRes.rows.length > 0) {
    const list: any[] = [];
    for (const row of chRes.rows) {
      try {
        const parsed = JSON.parse(String(row.data_json));
        const meta = connMap.get(String(row.connection_id));
        list.push({
          ...parsed,
          connectionId: String(row.connection_id),
          connectionLabel: meta?.label || 'Buffer Connection',
          connectionOwnerName: meta?.ownerName || 'Team member',
          connectionStatus: meta?.status || 'connected',
        });
      } catch {
        // skip corrupt row
      }
    }
    return list;
  }

  // Backward-compatible fallback to legacy user_channels
  return await getOrgChannels(organizationId);
}

export interface TeamEnhancementsDeps {
  resolveMediaUrl?: (req: any, uploadId: string, userId: string, orgId: string) => string | null;
}

export function registerTeamEnhancementsRoutes(
  app: Express,
  deps: TeamEnhancementsDeps = {}
): void {
  // ==========================================
  // Public Non-Secret Runtime Feature Flags
  // ==========================================
  app.get('/api/public/runtime-flags', async (_req, res) => {
    try {
      const flags = await getPlatformFeatureFlags();
      return res.json({ success: true, flags });
    } catch {
      return res.json({ success: true, flags: DEFAULT_FEATURE_FLAGS });
    }
  });

  // ==========================================
  // Multi-Buffer Connections per Organization
  // ==========================================
  app.get('/api/org/buffer-connections', requireAuth, async (req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const db = getDb();
      const connRes = await db.execute({
        sql: `SELECT c.id, c.organization_id, c.owner_user_id, c.label, c.status, c.last_validated_at,
                     c.last_error, c.created_at, c.updated_at,
                     u.display_name AS owner_name, u.email AS owner_email
              FROM organization_buffer_connections c
              LEFT JOIN users u ON u.id = c.owner_user_id
              WHERE c.organization_id = ?
              ORDER BY c.created_at ASC`,
        args: [activeOrg.id],
      });

      const chRes = await db.execute({
        sql: `SELECT connection_id, channel_id, data_json
              FROM organization_buffer_channels
              WHERE organization_id = ?`,
        args: [activeOrg.id],
      });

      const channelsByConn = new Map<string, any[]>();
      for (const row of chRes.rows) {
        const cid = String(row.connection_id);
        const list = channelsByConn.get(cid) || [];
        try {
          list.push(JSON.parse(String(row.data_json)));
        } catch {
          // ignore
        }
        channelsByConn.set(cid, list);
      }

      const connections = connRes.rows.map((r) => {
        const cid = String(r.id);
        const chs = channelsByConn.get(cid) || [];
        return {
          id: cid,
          organizationId: String(r.organization_id),
          ownerUserId: r.owner_user_id ? String(r.owner_user_id) : null,
          ownerName: r.owner_name ? String(r.owner_name) : 'Team member',
          ownerEmail: r.owner_email ? String(r.owner_email) : '',
          label: String(r.label),
          status: String(r.status || 'connected'),
          lastValidatedAt: r.last_validated_at != null ? Number(r.last_validated_at) : null,
          lastError: r.last_error ? String(r.last_error) : null,
          channelCount: chs.length,
          channels: chs.map((c) => ({
            id: String(c.id),
            name: String(c.name || c.service || 'Channel'),
            service: String(c.service || 'social'),
            avatar: c.avatar ? String(c.avatar) : '',
            isQueuePaused: Boolean(c.isQueuePaused),
          })),
          canManage:
            hasMinOrgRole(activeOrg.role, 'admin') ||
            (r.owner_user_id && String(r.owner_user_id) === req.authUser!.id),
          createdAt: Number(r.created_at),
          updatedAt: Number(r.updated_at),
        };
      });

      return res.json({
        success: true,
        organizationId: activeOrg.id,
        role: activeOrg.role,
        connections,
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not load Buffer connections.',
      });
    }
  });

  app.get('/api/org/channels-enriched', requireAuth, async (req, res) => {
    try {
      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const channels = await getEnrichedOrgChannels(activeOrg.id);
      return res.json({ success: true, organizationId: activeOrg.id, channels });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load team channels.' });
    }
  });

  app.post('/api/org/buffer-connections', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (!hasMinOrgRole(activeOrg.role, 'editor')) {
      return res.status(403).json({
        success: false,
        error: 'Viewer role cannot add Buffer connections to this team.',
      });
    }

    const label = sanitizePlainText(req.body?.label || '', 60) || `${req.authUser!.displayName}'s Buffer`;
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const cleanedToken = rawToken.toLowerCase().startsWith('bearer ')
      ? rawToken.slice(7).trim()
      : rawToken;

    if (!cleanedToken || cleanedToken.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid Buffer Personal Access Token.',
      });
    }

    try {
      const bootstrap = await fetchBufferBootstrap(cleanedToken, { forceRefresh: true });
      const db = getDb();
      const now = Date.now();
      const connId = crypto.randomUUID();
      const tokenEnc = encryptSecret(cleanedToken);

      await db.execute({
        sql: `INSERT INTO organization_buffer_connections
              (id, organization_id, owner_user_id, label, token_enc, status, last_validated_at, last_error, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 'connected', ?, NULL, ?, ?)`,
        args: [connId, activeOrg.id, req.authUser!.id, label, tokenEnc, now, now, now],
      });

      await syncConnectionChannelsToDb({
        organizationId: activeOrg.id,
        connectionId: connId,
        ownerUserId: req.authUser!.id,
        channels: bootstrap.channels,
      });

      await recordAuditLog({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'org.buffer_connection_added',
        details: { organizationId: activeOrg.id, connectionId: connId, label, channelCount: bootstrap.channels.length },
        ipAddress: getClientIp(req),
      });

      return res.status(201).json({
        success: true,
        connection: {
          id: connId,
          organizationId: activeOrg.id,
          ownerUserId: req.authUser!.id,
          ownerName: req.authUser!.displayName,
          label,
          status: 'connected',
          lastValidatedAt: now,
          channelCount: bootstrap.channels.length,
          channels: bootstrap.channels,
        },
      });
    } catch (err: any) {
      const status = err?.statusCode === 429 ? 429 : err?.statusCode === 401 ? 401 : 400;
      return res.status(status).json({
        success: false,
        error: redactSecrets(
          err?.message || 'Buffer token could not be verified.',
          [cleanedToken]
        ),
      });
    }
  });

  app.patch('/api/org/buffer-connections/:id', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const connId = String(req.params.id || '').trim();
    await initPlatformEnhancementsSchema();
    const db = getDb();
    const found = await db.execute({
      sql: `SELECT id, organization_id, owner_user_id, label, token_enc
            FROM organization_buffer_connections
            WHERE id = ? AND organization_id = ? LIMIT 1`,
      args: [connId, activeOrg.id],
    });
    if (found.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Buffer connection not found in this organization.' });
    }
    const row = found.rows[0];
    const isOwner = row.owner_user_id && String(row.owner_user_id) === req.authUser!.id;
    if (!isOwner && !hasMinOrgRole(activeOrg.role, 'admin')) {
      return res.status(403).json({
        success: false,
        error: 'Only the connection owner or an organization Admin/Owner can update this connection.',
      });
    }

    const nextLabel =
      req.body?.label !== undefined
        ? sanitizePlainText(req.body.label, 60) || String(row.label)
        : String(row.label);
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const cleanedToken = rawToken.toLowerCase().startsWith('bearer ')
      ? rawToken.slice(7).trim()
      : rawToken;
    const now = Date.now();

    if (cleanedToken) {
      try {
        const bootstrap = await fetchBufferBootstrap(cleanedToken, { forceRefresh: true });
        const prevToken = decryptSecret(row.token_enc as string | null);
        if (prevToken) invalidateBufferSessionCache(prevToken);
        await db.execute({
          sql: `UPDATE organization_buffer_connections
                SET label = ?, token_enc = ?, status = 'connected', last_validated_at = ?, last_error = NULL, updated_at = ?
                WHERE id = ? AND organization_id = ?`,
          args: [nextLabel, encryptSecret(cleanedToken), now, now, connId, activeOrg.id],
        });
        await syncConnectionChannelsToDb({
          organizationId: activeOrg.id,
          connectionId: connId,
          ownerUserId: row.owner_user_id ? String(row.owner_user_id) : req.authUser!.id,
          channels: bootstrap.channels,
        });
      } catch (err: any) {
        return res.status(err?.statusCode === 401 ? 401 : 400).json({
          success: false,
          error: redactSecrets(err?.message || 'New Buffer token could not be verified.', [cleanedToken]),
        });
      }
    } else {
      await db.execute({
        sql: `UPDATE organization_buffer_connections SET label = ?, updated_at = ? WHERE id = ? AND organization_id = ?`,
        args: [nextLabel, now, connId, activeOrg.id],
      });
    }

    return res.json({ success: true, id: connId, label: nextLabel });
  });

  app.post('/api/org/buffer-connections/:id/test', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const connId = String(req.params.id || '').trim();
    await initPlatformEnhancementsSchema();
    const db = getDb();
    const found = await db.execute({
      sql: `SELECT id, owner_user_id, token_enc FROM organization_buffer_connections
            WHERE id = ? AND organization_id = ? LIMIT 1`,
      args: [connId, activeOrg.id],
    });
    if (found.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Connection not found.' });
    }
    const token = decryptSecret(found.rows[0].token_enc as string | null);
    if (!token) {
      return res.status(400).json({ success: false, error: 'Stored token could not be decrypted.' });
    }

    const now = Date.now();
    try {
      const bootstrap = await fetchBufferBootstrap(token, { forceRefresh: true });
      await db.execute({
        sql: `UPDATE organization_buffer_connections
              SET status = 'connected', last_validated_at = ?, last_error = NULL, updated_at = ?
              WHERE id = ?`,
        args: [now, now, connId],
      });
      await syncConnectionChannelsToDb({
        organizationId: activeOrg.id,
        connectionId: connId,
        ownerUserId: found.rows[0].owner_user_id ? String(found.rows[0].owner_user_id) : req.authUser!.id,
        channels: bootstrap.channels,
      });
      return res.json({
        success: true,
        status: 'connected',
        channelCount: bootstrap.channels.length,
        lastValidatedAt: now,
      });
    } catch (err: any) {
      const safeErr = redactSecrets(err?.message || 'Connection test failed.', [token]).slice(0, 240);
      await db.execute({
        sql: `UPDATE organization_buffer_connections
              SET status = 'error', last_validated_at = ?, last_error = ?, updated_at = ?
              WHERE id = ?`,
        args: [now, safeErr, now, connId],
      });
      return res.status(400).json({ success: false, status: 'error', error: safeErr });
    }
  });

  app.delete('/api/org/buffer-connections/:id', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const connId = String(req.params.id || '').trim();
    await initPlatformEnhancementsSchema();
    const db = getDb();
    const found = await db.execute({
      sql: `SELECT id, owner_user_id, label, token_enc FROM organization_buffer_connections
            WHERE id = ? AND organization_id = ? LIMIT 1`,
      args: [connId, activeOrg.id],
    });
    if (found.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Connection not found.' });
    }
    const isOwner = found.rows[0].owner_user_id && String(found.rows[0].owner_user_id) === req.authUser!.id;
    if (!isOwner && !hasMinOrgRole(activeOrg.role, 'admin')) {
      return res.status(403).json({
        success: false,
        error: 'Only the connection owner or an organization Admin/Owner can remove this connection.',
      });
    }

    const prevToken = decryptSecret(found.rows[0].token_enc as string | null);
    if (prevToken) invalidateBufferSessionCache(prevToken);

    const chRows = await db.execute({
      sql: `SELECT channel_id FROM organization_buffer_channels WHERE organization_id = ? AND connection_id = ?`,
      args: [activeOrg.id, connId],
    });

    const tx = await db.transaction('write');
    try {
      for (const row of chRows.rows) {
        await tx.execute({
          sql: `DELETE FROM user_channels WHERE organization_id = ? AND id = ?`,
          args: [activeOrg.id, String(row.channel_id)],
        });
      }
      await tx.execute({
        sql: `DELETE FROM organization_buffer_channels WHERE organization_id = ? AND connection_id = ?`,
        args: [activeOrg.id, connId],
      });
      await tx.execute({
        sql: `DELETE FROM organization_buffer_connections WHERE organization_id = ? AND id = ?`,
        args: [activeOrg.id, connId],
      });
      await tx.commit();
    } catch (err) {
      if (!tx.closed) await tx.rollback();
      throw err;
    }

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'org.buffer_connection_removed',
      details: { organizationId: activeOrg.id, connectionId: connId, label: String(found.rows[0].label) },
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true });
  });

  // ==========================================
  // Multi-Connection Publishing + Idempotency + Retry Failed
  // ==========================================
  app.post('/api/org/publish-multi', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (!hasMinOrgRole(activeOrg.role, 'editor')) {
      return res.status(403).json({
        success: false,
        error: 'Viewer role cannot publish posts in this organization.',
      });
    }

    const {
      channelIds,
      text,
      captionOverrides = {},
      uploadId,
      videoUrl: rawVideoUrl,
      thumbnailOffset = 1500,
      schedulingType = 'automatic',
      dueAt,
      dateKey,
      timeLabel,
      platformOptions = {},
      idempotencyKey: clientIdemKey,
      postId: requestedPostId,
    } = req.body || {};

    if (!Array.isArray(channelIds) || channelIds.length === 0) {
      return res.status(400).json({ success: false, error: 'Select at least one channel.' });
    }
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return res.status(400).json({ success: false, error: 'Post caption/title is required.' });
    }

    const resolvedUrl =
      uploadId && deps.resolveMediaUrl
        ? deps.resolveMediaUrl(req, String(uploadId), req.authUser!.id, activeOrg.id)
        : typeof rawVideoUrl === 'string' && /^https?:\/\//i.test(rawVideoUrl.trim())
        ? rawVideoUrl.trim()
        : null;

    if (!resolvedUrl) {
      return res.status(400).json({
        success: false,
        error: 'Provide a valid uploaded video session (uploadId) or HTTPS media URL.',
      });
    }

    await initPlatformEnhancementsSchema();
    const db = getDb();
    const uniqueChannelIds = Array.from(new Set(channelIds.map((id: any) => String(id).trim()).filter(Boolean)));
    const postId =
      typeof requestedPostId === 'string' && requestedPostId.trim()
        ? requestedPostId.trim().slice(0, 80)
        : crypto.randomUUID();
    const batchKey =
      typeof clientIdemKey === 'string' && clientIdemKey.trim()
        ? clientIdemKey.trim().slice(0, 80)
        : crypto.randomUUID();

    // Load org channel -> connection token mapping strictly scoped to activeOrg.id
    const mapRes = await db.execute({
      sql: `SELECT bc.channel_id, bc.connection_id, bc.data_json, c.token_enc, c.label AS connection_label
            FROM organization_buffer_channels bc
            JOIN organization_buffer_connections c ON c.id = bc.connection_id
            WHERE bc.organization_id = ? AND c.organization_id = ?`,
      args: [activeOrg.id, activeOrg.id],
    });

    const channelMap = new Map<
      string,
      { connectionId: string; connectionLabel: string; token: string; name: string; service: string; avatar: string }
    >();
    const secretsToRedact: string[] = [];

    for (const row of mapRes.rows) {
      const token = decryptSecret(row.token_enc as string | null);
      if (token) secretsToRedact.push(token);
      let meta: any = {};
      try {
        meta = JSON.parse(String(row.data_json));
      } catch {
        // ignore
      }
      channelMap.set(String(row.channel_id), {
        connectionId: String(row.connection_id),
        connectionLabel: String(row.connection_label || 'Buffer'),
        token,
        name: String(meta.name || meta.service || 'Channel'),
        service: String(meta.service || 'social'),
        avatar: meta.avatar ? String(meta.avatar) : '',
      });
    }

    // Fallback: user's own legacy Buffer token for any channel not yet linked in organization_buffer_channels
    const legacyCreds = await getUserCredentials(req.authUser!.id);
    if (legacyCreds.bufferToken) secretsToRedact.push(legacyCreds.bufferToken);

    const now = Date.now();
    const destinations: Array<{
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
      captionUsed: string;
    }> = [];

    const bufferPostIdsMap: Record<string, string> = {};

    for (const chId of uniqueChannelIds) {
      const destIdemKey = `${batchKey}:${activeOrg.id}:${chId}`;
      const existingDest = await db.execute({
        sql: `SELECT id, status, buffer_post_id, channel_name, service, connection_id, error_message, attempts, caption_override
              FROM post_publish_destinations WHERE idempotency_key = ? LIMIT 1`,
        args: [destIdemKey],
      });

      if (existingDest.rows.length > 0 && String(existingDest.rows[0].status) === 'scheduled') {
        const er = existingDest.rows[0];
        if (er.buffer_post_id) bufferPostIdsMap[chId] = String(er.buffer_post_id);
        destinations.push({
          id: String(er.id),
          channelId: chId,
          channelName: String(er.channel_name),
          service: String(er.service),
          connectionId: er.connection_id ? String(er.connection_id) : null,
          connectionLabel: channelMap.get(chId)?.connectionLabel || 'Buffer',
          status: 'scheduled',
          bufferPostId: er.buffer_post_id ? String(er.buffer_post_id) : null,
          errorMessage: null,
          attempts: Number(er.attempts || 1),
          captionUsed: er.caption_override ? String(er.caption_override) : cleanText,
        });
        continue;
      }

      const info = channelMap.get(chId);
      const tokenToUse = info?.token || legacyCreds.bufferToken;
      const chName = info?.name || chId;
      const chService = info?.service || 'social';
      const override =
        captionOverrides && typeof captionOverrides[chId] === 'string' && captionOverrides[chId].trim()
          ? String(captionOverrides[chId]).trim()
          : '';
      const finalCaption = override || cleanText;

      if (!tokenToUse) {
        const destId = crypto.randomUUID();
        const errMsg = 'No connected Buffer API token found for this channel.';
        await db.execute({
          sql: `INSERT INTO post_publish_destinations
                (id, post_id, organization_id, connection_id, channel_id, channel_name, service, status, buffer_post_id, idempotency_key, caption_override, error_message, attempts, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'failed', NULL, ?, ?, ?, 1, ?)
                ON CONFLICT(idempotency_key) DO UPDATE SET
                  status = 'failed', error_message = excluded.error_message, attempts = attempts + 1, updated_at = excluded.updated_at`,
          args: [destId, postId, activeOrg.id, info?.connectionId || null, chId, chName, chService, destIdemKey, override || null, errMsg, now],
        });
        destinations.push({
          id: destId,
          channelId: chId,
          channelName: chName,
          service: chService,
          connectionId: info?.connectionId || null,
          connectionLabel: info?.connectionLabel || 'Unlinked',
          status: 'failed',
          errorMessage: errMsg,
          attempts: 1,
          captionUsed: finalCaption,
        });
        continue;
      }

      const destId = existingDest.rows[0] ? String(existingDest.rows[0].id) : crypto.randomUUID();
      try {
        const result = await createBufferGraphQLPosts({
          token: tokenToUse,
          channelIds: [chId],
          channelServices: { [chId]: chService },
          text: finalCaption,
          videoUrl: resolvedUrl,
          thumbnailOffset,
          schedulingType,
          dueAt,
          platformOptions,
        });

        const firstResult = result.results?.[0];
        if (result.success && firstResult?.success) {
          const bpId = firstResult.post?.id || null;
          if (bpId) bufferPostIdsMap[chId] = bpId;
          await db.execute({
            sql: `INSERT INTO post_publish_destinations
                  (id, post_id, organization_id, connection_id, channel_id, channel_name, service, status, buffer_post_id, idempotency_key, caption_override, error_message, attempts, published_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, NULL, 1, ?, ?)
                  ON CONFLICT(idempotency_key) DO UPDATE SET
                    status = 'scheduled', buffer_post_id = excluded.buffer_post_id, error_message = NULL,
                    attempts = attempts + 1, published_at = excluded.published_at, updated_at = excluded.updated_at`,
            args: [destId, postId, activeOrg.id, info?.connectionId || null, chId, chName, chService, bpId, destIdemKey, override || null, now, now],
          });
          destinations.push({
            id: destId,
            channelId: chId,
            channelName: chName,
            service: chService,
            connectionId: info?.connectionId || null,
            connectionLabel: info?.connectionLabel || 'Buffer',
            status: 'scheduled',
            bufferPostId: bpId,
            errorMessage: null,
            attempts: existingDest.rows[0] ? Number(existingDest.rows[0].attempts || 0) + 1 : 1,
            captionUsed: finalCaption,
          });
        } else {
          const errMsg = redactSecrets(firstResult?.error || result.error || 'Buffer rejected this destination.', secretsToRedact).slice(0, 300);
          await db.execute({
            sql: `INSERT INTO post_publish_destinations
                  (id, post_id, organization_id, connection_id, channel_id, channel_name, service, status, buffer_post_id, idempotency_key, caption_override, error_message, attempts, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 'failed', NULL, ?, ?, ?, 1, ?)
                  ON CONFLICT(idempotency_key) DO UPDATE SET
                    status = 'failed', error_message = excluded.error_message, attempts = attempts + 1, updated_at = excluded.updated_at`,
            args: [destId, postId, activeOrg.id, info?.connectionId || null, chId, chName, chService, destIdemKey, override || null, errMsg, now],
          });
          destinations.push({
            id: destId,
            channelId: chId,
            channelName: chName,
            service: chService,
            connectionId: info?.connectionId || null,
            connectionLabel: info?.connectionLabel || 'Buffer',
            status: 'failed',
            errorMessage: errMsg,
            attempts: existingDest.rows[0] ? Number(existingDest.rows[0].attempts || 0) + 1 : 1,
            captionUsed: finalCaption,
          });
        }
      } catch (err: any) {
        const errMsg = redactSecrets(err?.message || 'Publishing failed for this channel.', secretsToRedact).slice(0, 300);
        await db.execute({
          sql: `INSERT INTO post_publish_destinations
                (id, post_id, organization_id, connection_id, channel_id, channel_name, service, status, buffer_post_id, idempotency_key, caption_override, error_message, attempts, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'failed', NULL, ?, ?, ?, 1, ?)
                ON CONFLICT(idempotency_key) DO UPDATE SET
                  status = 'failed', error_message = excluded.error_message, attempts = attempts + 1, updated_at = excluded.updated_at`,
          args: [destId, postId, activeOrg.id, info?.connectionId || null, chId, chName, chService, destIdemKey, override || null, errMsg, now],
        });
        destinations.push({
          id: destId,
          channelId: chId,
          channelName: chName,
          service: chService,
          connectionId: info?.connectionId || null,
          connectionLabel: info?.connectionLabel || 'Buffer',
          status: 'failed',
          errorMessage: errMsg,
          attempts: existingDest.rows[0] ? Number(existingDest.rows[0].attempts || 0) + 1 : 1,
          captionUsed: finalCaption,
        });
      }
    }

    const okCount = destinations.filter((d) => d.status === 'scheduled').length;
    const failCount = destinations.filter((d) => d.status === 'failed').length;
    const overallStatus = failCount === 0 ? 'scheduled' : okCount > 0 ? 'scheduled' : 'failed';

    const firstSuccessOrAny = destinations.find((d) => d.status === 'scheduled') || destinations[0];
    const resolvedDateKey =
      typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        ? dateKey
        : new Date().toISOString().slice(0, 10);

    await upsertOrgScheduledPost(activeOrg.id, req.authUser!.id, {
      id: postId,
      channelId: uniqueChannelIds.length > 1 ? 'all' : uniqueChannelIds[0],
      channelName:
        uniqueChannelIds.length > 1
          ? `${uniqueChannelIds.length} Channels`
          : firstSuccessOrAny?.channelName || 'Channel',
      service: uniqueChannelIds.length > 1 ? 'multi' : firstSuccessOrAny?.service || 'social',
      time: typeof timeLabel === 'string' && timeLabel.trim() ? timeLabel.trim() : 'Next Spot',
      title: cleanText.slice(0, 160),
      caption: cleanText,
      dateKey: resolvedDateKey,
      videoUrl: resolvedUrl,
      bufferPostIds: bufferPostIdsMap,
      status: overallStatus,
      mediaType: 'video',
      platformOptions,
    });

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'org.multi_publish',
      details: { organizationId: activeOrg.id, postId, total: destinations.length, okCount, failCount },
      ipAddress: getClientIp(req),
    });

    return res.status(okCount > 0 ? 200 : 400).json({
      success: okCount > 0,
      partialFailure: okCount > 0 && failCount > 0,
      postId,
      okCount,
      failCount,
      destinations,
      bufferPostIds: bufferPostIdsMap,
    });
  });

  app.get('/api/org/posts/:postId/destinations', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const postId = String(req.params.postId || '').trim();
    await initPlatformEnhancementsSchema();
    const db = getDb();
    const resRows = await db.execute({
      sql: `SELECT d.*, c.label AS connection_label
            FROM post_publish_destinations d
            LEFT JOIN organization_buffer_connections c ON c.id = d.connection_id
            WHERE d.organization_id = ? AND d.post_id = ?
            ORDER BY d.updated_at ASC`,
      args: [activeOrg.id, postId],
    });
    return res.json({
      success: true,
      destinations: resRows.rows.map((r) => ({
        id: String(r.id),
        postId: String(r.post_id),
        connectionId: r.connection_id ? String(r.connection_id) : null,
        connectionLabel: r.connection_label ? String(r.connection_label) : 'Buffer',
        channelId: String(r.channel_id),
        channelName: String(r.channel_name),
        service: String(r.service),
        status: String(r.status),
        bufferPostId: r.buffer_post_id ? String(r.buffer_post_id) : null,
        captionOverride: r.caption_override ? String(r.caption_override) : '',
        errorMessage: r.error_message ? String(r.error_message) : null,
        attempts: Number(r.attempts || 0),
        publishedAt: r.published_at != null ? Number(r.published_at) : null,
      })),
    });
  });

  app.post('/api/org/posts/:postId/retry-failed', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (!hasMinOrgRole(activeOrg.role, 'editor')) {
      return res.status(403).json({ success: false, error: 'Viewer role cannot retry publishing.' });
    }
    const postId = String(req.params.postId || '').trim();
    await initPlatformEnhancementsSchema();
    const db = getDb();

    const postRes = await db.execute({
      sql: `SELECT id, title, caption, video_url, buffer_post_ids_json, platform_options_json
            FROM scheduled_posts WHERE organization_id = ? AND id = ? LIMIT 1`,
      args: [activeOrg.id, postId],
    });
    if (postRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Post not found in this organization.' });
    }
    const postRow = postRes.rows[0];
    const videoUrl = String(postRow.video_url || '');
    if (!videoUrl) {
      return res.status(400).json({ success: false, error: 'Media URL missing; re-upload the video to retry.' });
    }

    const failedRes = await db.execute({
      sql: `SELECT d.*, c.token_enc, c.label AS connection_label
            FROM post_publish_destinations d
            LEFT JOIN organization_buffer_connections c ON c.id = d.connection_id
            WHERE d.organization_id = ? AND d.post_id = ? AND d.status = 'failed'`,
      args: [activeOrg.id, postId],
    });

    if (failedRes.rows.length === 0) {
      return res.json({ success: true, retriedCount: 0, message: 'No failed destinations to retry.' });
    }

    const legacyCreds = await getUserCredentials(req.authUser!.id);
    const bufferPostIdsMap: Record<string, string> = (() => {
      try {
        return JSON.parse(String(postRow.buffer_post_ids_json || '{}')) || {};
      } catch {
        return {};
      }
    })();

    const platformOptions = (() => {
      try {
        return JSON.parse(String(postRow.platform_options_json || '{}')) || {};
      } catch {
        return {};
      }
    })();

    const now = Date.now();
    const retried: any[] = [];
    for (const r of failedRes.rows) {
      const destId = String(r.id);
      const chId = String(r.channel_id);
      const chService = String(r.service || 'social');
      const token = decryptSecret(r.token_enc as string | null) || legacyCreds.bufferToken;
      const caption =
        r.caption_override && String(r.caption_override).trim()
          ? String(r.caption_override).trim()
          : String(postRow.caption || postRow.title || '');

      if (!token) {
        retried.push({
          id: destId,
          channelId: chId,
          status: 'failed',
          errorMessage: 'No Buffer API token available for this connection.',
        });
        continue;
      }

      try {
        const result = await createBufferGraphQLPosts({
          token,
          channelIds: [chId],
          channelServices: { [chId]: chService },
          text: caption,
          videoUrl,
          platformOptions,
        });
        const first = result.results?.[0];
        if (result.success && first?.success) {
          const bpId = first.post?.id || null;
          if (bpId) bufferPostIdsMap[chId] = bpId;
          await db.execute({
            sql: `UPDATE post_publish_destinations
                  SET status = 'scheduled', buffer_post_id = ?, error_message = NULL,
                      attempts = attempts + 1, published_at = ?, updated_at = ?
                  WHERE id = ? AND organization_id = ?`,
            args: [bpId, now, now, destId, activeOrg.id],
          });
          retried.push({ id: destId, channelId: chId, status: 'scheduled', bufferPostId: bpId });
        } else {
          const errMsg = redactSecrets(first?.error || result.error || 'Retry failed.', [token]).slice(0, 300);
          await db.execute({
            sql: `UPDATE post_publish_destinations
                  SET status = 'failed', error_message = ?, attempts = attempts + 1, updated_at = ?
                  WHERE id = ? AND organization_id = ?`,
            args: [errMsg, now, destId, activeOrg.id],
          });
          retried.push({ id: destId, channelId: chId, status: 'failed', errorMessage: errMsg });
        }
      } catch (err: any) {
        const errMsg = redactSecrets(err?.message || 'Retry failed.', [token]).slice(0, 300);
        await db.execute({
          sql: `UPDATE post_publish_destinations
                SET status = 'failed', error_message = ?, attempts = attempts + 1, updated_at = ?
                WHERE id = ? AND organization_id = ?`,
          args: [errMsg, now, destId, activeOrg.id],
        });
        retried.push({ id: destId, channelId: chId, status: 'failed', errorMessage: errMsg });
      }
    }

    const stillFailedRes = await db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM post_publish_destinations
            WHERE organization_id = ? AND post_id = ? AND status = 'failed'`,
      args: [activeOrg.id, postId],
    });
    const stillFailed = Number(stillFailedRes.rows[0]?.cnt || 0);
    await db.execute({
      sql: `UPDATE scheduled_posts SET buffer_post_ids_json = ?, status = ?, updated_at = ?
            WHERE organization_id = ? AND id = ?`,
      args: [JSON.stringify(bufferPostIdsMap), stillFailed === 0 ? 'scheduled' : 'scheduled', now, activeOrg.id, postId],
    });

    return res.json({
      success: true,
      retriedCount: retried.length,
      succeededCount: retried.filter((d) => d.status === 'scheduled').length,
      stillFailedCount: stillFailed,
      destinations: retried,
    });
  });

  // ==========================================
  // Shared Team AI Credentials & Settings
  // ==========================================
  app.get('/api/org/ai-config', requireAuth, async (req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const db = getDb();

      const [credsRes, settingsRes] = await Promise.all([
        db.execute({
          sql: `SELECT provider, updated_at, configured_by_user_id
                FROM organization_ai_credentials WHERE organization_id = ?`,
          args: [activeOrg.id],
        }),
        db.execute({
          sql: `SELECT default_provider, allow_member_use_team_keys, updated_at
                FROM organization_ai_settings WHERE organization_id = ? LIMIT 1`,
          args: [activeOrg.id],
        }),
      ]);

      const configuredMap: Record<TeamAiProviderId, { configured: boolean; updatedAt: number | null }> = {
        gemini: { configured: false, updatedAt: null },
        openai: { configured: false, updatedAt: null },
        deepseek: { configured: false, updatedAt: null },
      };

      for (const r of credsRes.rows) {
        const p = normalizeTeamProvider(r.provider);
        if (p) {
          configuredMap[p] = { configured: true, updatedAt: Number(r.updated_at) };
        }
      }

      const defaultProvider = settingsRes.rows[0]?.default_provider
        ? String(settingsRes.rows[0].default_provider)
        : 'auto';
      const allowMemberUseTeamKeys =
        settingsRes.rows.length === 0 ? true : Boolean(settingsRes.rows[0].allow_member_use_team_keys);

      return res.json({
        success: true,
        organizationId: activeOrg.id,
        role: activeOrg.role,
        canManage: hasMinOrgRole(activeOrg.role, 'admin'),
        defaultProvider,
        allowMemberUseTeamKeys,
        providers: {
          cloudflare: {
            configured: Boolean(
              (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim() &&
                (process.env.CLOUDFLARE_API_TOKEN || '').trim()
            ),
            source: 'platform',
          },
          ...configuredMap,
        },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load team AI configuration.' });
    }
  });

  app.put('/api/org/ai-config/:provider', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (!hasMinOrgRole(activeOrg.role, 'admin')) {
      return res.status(403).json({
        success: false,
        error: 'Only organization Owners and Admins can manage shared team AI keys.',
      });
    }
    const provider = normalizeTeamProvider(req.params.provider);
    if (!provider) {
      return res.status(400).json({
        success: false,
        error: 'Invalid provider. Choose gemini, openai, or deepseek.',
      });
    }
    const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (!rawKey || rawKey.length < 8) {
      return res.status(400).json({ success: false, error: 'Enter a valid API key.' });
    }

    const skipVerify = Boolean(req.body?.skipVerify);
    if (!skipVerify) {
      try {
        if (provider === 'gemini') {
          await validateGeminiApiKey(rawKey);
        } else {
          const test = await testTitleProviderConnection({ provider, apiKey: rawKey });
          if (!test.success) {
            return res.status(401).json({
              success: false,
              error: redactSecrets(test.error || `Could not verify ${provider} API key.`, [rawKey]),
            });
          }
        }
      } catch (err: any) {
        return res.status(401).json({
          success: false,
          error: redactSecrets(err?.message || `Could not verify ${provider} API key.`, [rawKey]),
        });
      }
    }

    await initPlatformEnhancementsSchema();
    const db = getDb();
    const now = Date.now();
    await db.execute({
      sql: `INSERT INTO organization_ai_credentials (organization_id, provider, api_key_enc, configured_by_user_id, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(organization_id, provider) DO UPDATE SET
              api_key_enc = excluded.api_key_enc,
              configured_by_user_id = excluded.configured_by_user_id,
              updated_at = excluded.updated_at`,
      args: [activeOrg.id, provider, encryptSecret(rawKey), req.authUser!.id, now],
    });

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'org.ai_key_saved',
      details: { organizationId: activeOrg.id, provider },
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, provider, configured: true, updatedAt: now });
  });

  app.delete('/api/org/ai-config/:provider', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (!hasMinOrgRole(activeOrg.role, 'admin')) {
      return res.status(403).json({
        success: false,
        error: 'Only organization Owners and Admins can remove shared team AI keys.',
      });
    }
    const provider = normalizeTeamProvider(req.params.provider);
    if (!provider) {
      return res.status(400).json({ success: false, error: 'Invalid provider.' });
    }
    await initPlatformEnhancementsSchema();
    const db = getDb();
    await db.execute({
      sql: `DELETE FROM organization_ai_credentials WHERE organization_id = ? AND provider = ?`,
      args: [activeOrg.id, provider],
    });
    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'org.ai_key_removed',
      details: { organizationId: activeOrg.id, provider },
      ipAddress: getClientIp(req),
    });
    return res.json({ success: true, provider, configured: false });
  });

  app.patch('/api/org/ai-config/settings', requireAuth, async (req, res) => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (!hasMinOrgRole(activeOrg.role, 'admin')) {
      return res.status(403).json({
        success: false,
        error: 'Only organization Owners and Admins can change team AI defaults.',
      });
    }
    await initPlatformEnhancementsSchema();
    const db = getDb();
    const cur = await db.execute({
      sql: `SELECT default_provider, allow_member_use_team_keys FROM organization_ai_settings WHERE organization_id = ? LIMIT 1`,
      args: [activeOrg.id],
    });

    const allowedProviders = new Set(['auto', 'cloudflare', 'gemini', 'openai', 'deepseek']);
    const nextDefault =
      req.body?.defaultProvider && allowedProviders.has(String(req.body.defaultProvider))
        ? String(req.body.defaultProvider)
        : cur.rows[0]?.default_provider
        ? String(cur.rows[0].default_provider)
        : 'auto';
    const nextAllow =
      req.body?.allowMemberUseTeamKeys !== undefined
        ? Boolean(req.body.allowMemberUseTeamKeys)
        : cur.rows.length === 0
        ? true
        : Boolean(cur.rows[0].allow_member_use_team_keys);

    const now = Date.now();
    await db.execute({
      sql: `INSERT INTO organization_ai_settings (organization_id, default_provider, allow_member_use_team_keys, updated_by_user_id, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(organization_id) DO UPDATE SET
              default_provider = excluded.default_provider,
              allow_member_use_team_keys = excluded.allow_member_use_team_keys,
              updated_by_user_id = excluded.updated_by_user_id,
              updated_at = excluded.updated_at`,
      args: [activeOrg.id, nextDefault, nextAllow ? 1 : 0, req.authUser!.id, now],
    });

    return res.json({
      success: true,
      defaultProvider: nextDefault,
      allowMemberUseTeamKeys: nextAllow,
    });
  });

  // ==========================================
  // Real Org-Scoped Usage Summary
  // ==========================================
  app.get('/api/usage/summary', requireAuth, async (req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const db = getDb();
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

      const [postsRes, aiRes, byProviderRes, destRes, connRes, chRes, wpRes] = await Promise.all([
        db.execute({
          sql: `SELECT status, COUNT(*) AS cnt FROM scheduled_posts WHERE organization_id = ? GROUP BY status`,
          args: [activeOrg.id],
        }),
        db.execute({
          sql: `SELECT COUNT(*) AS total,
                       SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_cnt,
                       SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS err_cnt
                FROM ai_usage_logs WHERE organization_id = ? AND created_at >= ?`,
          args: [activeOrg.id, thirtyDaysAgo],
        }),
        db.execute({
          sql: `SELECT provider, COUNT(*) AS cnt, AVG(latency_ms) AS avg_latency
                FROM ai_usage_logs WHERE organization_id = ? AND created_at >= ?
                GROUP BY provider ORDER BY cnt DESC`,
          args: [activeOrg.id, thirtyDaysAgo],
        }),
        db.execute({
          sql: `SELECT status, COUNT(*) AS cnt FROM post_publish_destinations WHERE organization_id = ? GROUP BY status`,
          args: [activeOrg.id],
        }),
        db.execute({
          sql: `SELECT COUNT(*) AS cnt FROM organization_buffer_connections WHERE organization_id = ?`,
          args: [activeOrg.id],
        }),
        db.execute({
          sql: `SELECT COUNT(*) AS cnt FROM organization_buffer_channels WHERE organization_id = ?`,
          args: [activeOrg.id],
        }),
        db.execute({
          sql: `SELECT COALESCE(size_bytes, 0) AS bytes FROM user_wallpapers WHERE user_id = ? LIMIT 1`,
          args: [req.authUser!.id],
        }),
      ]);

      const postCounts: Record<string, number> = { scheduled: 0, published: 0, draft: 0, failed: 0 };
      for (const r of postsRes.rows) {
        postCounts[String(r.status || 'scheduled')] = Number(r.cnt || 0);
      }

      const destCounts: Record<string, number> = { scheduled: 0, failed: 0, pending: 0 };
      for (const r of destRes.rows) {
        destCounts[String(r.status || 'pending')] = Number(r.cnt || 0);
      }

      return res.json({
        success: true,
        organizationId: activeOrg.id,
        windowDays: 30,
        posts: postCounts,
        publishDestinations: destCounts,
        bufferConnections: Number(connRes.rows[0]?.cnt || 0),
        connectedChannels: Number(chRes.rows[0]?.cnt || 0),
        wallpaperBytes: Number(wpRes.rows[0]?.bytes || 0),
        ai: {
          totalRequests30d: Number(aiRes.rows[0]?.total || 0),
          successful30d: Number(aiRes.rows[0]?.ok_cnt || 0),
          failed30d: Number(aiRes.rows[0]?.err_cnt || 0),
          byProvider: byProviderRes.rows.map((r) => ({
            provider: String(r.provider),
            requests: Number(r.cnt || 0),
            avgLatencyMs: r.avg_latency != null ? Math.round(Number(r.avg_latency)) : null,
          })),
        },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load usage metrics.' });
    }
  });

  // ==========================================
  // Persisted Notification Preferences
  // ==========================================
  app.get('/api/account/notifications', requireAuth, async (req, res) => {
    await initPlatformEnhancementsSchema();
    const db = getDb();
    const resRow = await db.execute({
      sql: `SELECT notifications_json FROM user_preferences WHERE user_id = ? LIMIT 1`,
      args: [req.authUser!.id],
    });
    let prefs = { ...DEFAULT_NOTIFICATION_PREFS };
    if (resRow.rows[0]?.notifications_json) {
      try {
        const parsed = JSON.parse(String(resRow.rows[0].notifications_json));
        prefs = {
          emailPublishFailures: parsed.emailPublishFailures !== undefined ? Boolean(parsed.emailPublishFailures) : true,
          emailWeeklyDigest: Boolean(parsed.emailWeeklyDigest),
          emailTeamInvites: parsed.emailTeamInvites !== undefined ? Boolean(parsed.emailTeamInvites) : true,
          inAppPublishAlerts: parsed.inAppPublishAlerts !== undefined ? Boolean(parsed.inAppPublishAlerts) : true,
          inAppAiUsageAlerts: parsed.inAppAiUsageAlerts !== undefined ? Boolean(parsed.inAppAiUsageAlerts) : true,
        };
      } catch {
        // default
      }
    }
    return res.json({ success: true, notifications: prefs });
  });

  app.put('/api/account/notifications', requireAuth, async (req, res) => {
    await initPlatformEnhancementsSchema();
    const raw = req.body?.notifications || req.body || {};
    const next: NotificationPrefs = {
      emailPublishFailures: Boolean(raw.emailPublishFailures),
      emailWeeklyDigest: Boolean(raw.emailWeeklyDigest),
      emailTeamInvites: Boolean(raw.emailTeamInvites),
      inAppPublishAlerts: Boolean(raw.inAppPublishAlerts),
      inAppAiUsageAlerts: Boolean(raw.inAppAiUsageAlerts),
    };
    const db = getDb();
    await db.execute({
      sql: `UPDATE user_preferences SET notifications_json = ?, updated_at = ? WHERE user_id = ?`,
      args: [JSON.stringify(next), Date.now(), req.authUser!.id],
    });
    return res.json({ success: true, notifications: next });
  });

  // ==========================================
  // Expanded Admin Panel APIs (Admin ONLY)
  // ==========================================
  app.get('/api/admin/system-health', requireAuth, requireAdmin, async (_req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const db = getDb();
      const start = Date.now();
      await db.execute({ sql: `SELECT 1 AS ok`, args: [] });
      const dbLatencyMs = Date.now() - start;

      const [usersCnt, orgsCnt, postsCnt, connsCnt, aiLogsCnt, openSupportCnt] = await Promise.all([
        db.execute({ sql: `SELECT COUNT(*) AS cnt FROM users`, args: [] }),
        db.execute({ sql: `SELECT COUNT(*) AS cnt FROM organizations`, args: [] }),
        db.execute({ sql: `SELECT COUNT(*) AS cnt FROM scheduled_posts`, args: [] }),
        db.execute({ sql: `SELECT COUNT(*) AS cnt FROM organization_buffer_connections`, args: [] }),
        db.execute({ sql: `SELECT COUNT(*) AS cnt FROM ai_usage_logs`, args: [] }),
        db.execute({
          sql: `SELECT COUNT(*) AS cnt FROM contact_submissions WHERE COALESCE(status, 'open') = 'open'`,
          args: [],
        }),
      ]);

      return res.json({
        success: true,
        checkedAt: Date.now(),
        database: {
          status: 'healthy',
          latencyMs: dbLatencyMs,
          usingTursoRemote: Boolean((process.env.DATABASE_URL || '').trim().startsWith('libsql://')),
        },
        capabilities: {
          cloudflareAiConfigured: Boolean(
            (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim() &&
              (process.env.CLOUDFLARE_API_TOKEN || '').trim()
          ),
          stripeConfigured: Boolean((process.env.STRIPE_SECRET_KEY || '').trim()),
          resendConfigured: Boolean(
            (process.env.RESEND_API_KEY || '').trim() && (process.env.SUPPORT_EMAIL_TO || '').trim()
          ),
          encryptionKeyConfigured: Boolean(
            (process.env.ENCRYPTION_KEY || process.env.SESSION_SECRET || '').trim()
          ),
        },
        counts: {
          users: Number(usersCnt.rows[0]?.cnt || 0),
          organizations: Number(orgsCnt.rows[0]?.cnt || 0),
          scheduledPosts: Number(postsCnt.rows[0]?.cnt || 0),
          bufferConnections: Number(connsCnt.rows[0]?.cnt || 0),
          aiRequestsLogged: Number(aiLogsCnt.rows[0]?.cnt || 0),
          openSupportTickets: Number(openSupportCnt.rows[0]?.cnt || 0),
        },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'System health check failed.' });
    }
  });

  app.get('/api/admin/organizations', requireAuth, requireAdmin, async (_req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const db = getDb();
      const resRows = await db.execute({
        sql: `SELECT o.id, o.name, o.slug, o.created_at, u.email AS owner_email,
                     (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id) AS member_count,
                     (SELECT COUNT(*) FROM organization_buffer_connections c WHERE c.organization_id = o.id) AS conn_count,
                     (SELECT COUNT(*) FROM scheduled_posts p WHERE p.organization_id = o.id) AS post_count,
                     (SELECT COUNT(*) FROM organization_ai_credentials a WHERE a.organization_id = o.id) AS ai_key_count
              FROM organizations o
              LEFT JOIN users u ON u.id = o.owner_user_id
              ORDER BY o.created_at DESC
              LIMIT 100`,
        args: [],
      });

      return res.json({
        success: true,
        organizations: resRows.rows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          slug: String(r.slug),
          ownerEmail: r.owner_email ? String(r.owner_email) : '—',
          memberCount: Number(r.member_count || 0),
          bufferConnections: Number(r.conn_count || 0),
          scheduledPosts: Number(r.post_count || 0),
          sharedAiKeys: Number(r.ai_key_count || 0),
          createdAt: Number(r.created_at),
        })),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load organizations.' });
    }
  });

  app.get('/api/admin/usage', requireAuth, requireAdmin, async (_req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const db = getDb();
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

      const [byProvider, recentLogs, destStats] = await Promise.all([
        db.execute({
          sql: `SELECT provider, COUNT(*) AS requests,
                       SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_count,
                       SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_count,
                       AVG(latency_ms) AS avg_latency
                FROM ai_usage_logs WHERE created_at >= ?
                GROUP BY provider ORDER BY requests DESC`,
          args: [thirtyDaysAgo],
        }),
        db.execute({
          sql: `SELECT id, provider, model, task, key_source, latency_ms, status, error_code, created_at
                FROM ai_usage_logs ORDER BY created_at DESC LIMIT 30`,
          args: [],
        }),
        db.execute({
          sql: `SELECT status, COUNT(*) AS cnt FROM post_publish_destinations GROUP BY status`,
          args: [],
        }),
      ]);

      return res.json({
        success: true,
        windowDays: 30,
        aiByProvider: byProvider.rows.map((r) => ({
          provider: String(r.provider),
          requests: Number(r.requests || 0),
          okCount: Number(r.ok_count || 0),
          errorCount: Number(r.error_count || 0),
          avgLatencyMs: r.avg_latency != null ? Math.round(Number(r.avg_latency)) : null,
        })),
        recentAiLogs: recentLogs.rows.map((r) => ({
          id: String(r.id),
          provider: String(r.provider),
          model: r.model ? String(r.model) : null,
          task: String(r.task),
          keySource: String(r.key_source || 'platform'),
          latencyMs: r.latency_ms != null ? Number(r.latency_ms) : null,
          status: String(r.status),
          errorCode: r.error_code ? String(r.error_code) : null,
          createdAt: Number(r.created_at),
        })),
        publishDestinations: destStats.rows.map((r) => ({
          status: String(r.status),
          count: Number(r.cnt || 0),
        })),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load usage stats.' });
    }
  });

  app.get('/api/admin/feature-flags', requireAuth, requireAdmin, async (_req, res) => {
    const flags = await getPlatformFeatureFlags();
    return res.json({ success: true, flags });
  });

  app.patch('/api/admin/feature-flags', requireAuth, requireAdmin, async (req, res) => {
    await initPlatformEnhancementsSchema();
    const current = await getPlatformFeatureFlags();
    const raw = req.body?.flags || req.body || {};
    const next: PlatformFeatureFlags = {
      maintenanceMode:
        raw.maintenanceMode !== undefined ? Boolean(raw.maintenanceMode) : current.maintenanceMode,
      maintenanceMessage:
        raw.maintenanceMessage !== undefined
          ? sanitizePlainText(raw.maintenanceMessage, 300) || DEFAULT_FEATURE_FLAGS.maintenanceMessage
          : current.maintenanceMessage,
      multiBufferPublishing:
        raw.multiBufferPublishing !== undefined
          ? Boolean(raw.multiBufferPublishing)
          : current.multiBufferPublishing,
      sharedTeamAiKeys:
        raw.sharedTeamAiKeys !== undefined ? Boolean(raw.sharedTeamAiKeys) : current.sharedTeamAiKeys,
      publicSuggestionsEnabled:
        raw.publicSuggestionsEnabled !== undefined
          ? Boolean(raw.publicSuggestionsEnabled)
          : current.publicSuggestionsEnabled,
      publicRegistrationEnabled:
        raw.publicRegistrationEnabled !== undefined
          ? Boolean(raw.publicRegistrationEnabled)
          : current.publicRegistrationEnabled,
      youtubeTitleStudioEnabled:
        raw.youtubeTitleStudioEnabled !== undefined
          ? Boolean(raw.youtubeTitleStudioEnabled)
          : current.youtubeTitleStudioEnabled,
    };

    const db = getDb();
    await db.execute({
      sql: `INSERT INTO platform_settings (key, value_json, updated_by_user_id, updated_at)
            VALUES ('feature_flags', ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              value_json = excluded.value_json,
              updated_by_user_id = excluded.updated_by_user_id,
              updated_at = excluded.updated_at`,
      args: [JSON.stringify(next), req.authUser!.id, Date.now()],
    });

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'admin.feature_flags_updated',
      details: { ...next },
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, flags: next });
  });

  app.get('/api/admin/support', requireAuth, requireAdmin, async (_req, res) => {
    try {
      await initPlatformEnhancementsSchema();
      const db = getDb();
      const [contacts, suggestions] = await Promise.all([
        db.execute({
          sql: `SELECT id, name, email, subject, category, company, message, email_delivered, COALESCE(status, 'open') AS status, created_at
                FROM contact_submissions ORDER BY created_at DESC LIMIT 80`,
          args: [],
        }),
        db.execute({
          sql: `SELECT id, user_email, title, category, description, supporting_info, status, created_at
                FROM website_suggestions ORDER BY created_at DESC LIMIT 80`,
          args: [],
        }),
      ]);

      return res.json({
        success: true,
        contacts: contacts.rows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          email: String(r.email),
          subject: r.subject ? String(r.subject) : 'Support Inquiry',
          category: r.category ? String(r.category) : 'general',
          company: r.company ? String(r.company) : '',
          message: String(r.message),
          emailDelivered: Boolean(r.email_delivered),
          status: String(r.status || 'open'),
          createdAt: Number(r.created_at),
        })),
        suggestions: suggestions.rows.map((r) => ({
          id: String(r.id),
          userEmail: r.user_email ? String(r.user_email) : 'Anonymous',
          title: String(r.title),
          category: String(r.category),
          description: String(r.description),
          supportingInfo: r.supporting_info ? String(r.supporting_info) : '',
          status: String(r.status || 'received'),
          createdAt: Number(r.created_at),
        })),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load support submissions.' });
    }
  });

  app.patch('/api/admin/support/:type/:id', requireAuth, requireAdmin, async (req, res) => {
    const type = String(req.params.type || '').trim();
    const id = String(req.params.id || '').trim();
    const status = sanitizePlainText(req.body?.status || '', 30).toLowerCase();
    await initPlatformEnhancementsSchema();
    const db = getDb();

    if (type === 'contact') {
      if (!['open', 'in_progress', 'resolved', 'archived'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Invalid contact status.' });
      }
      await db.execute({
        sql: `UPDATE contact_submissions SET status = ? WHERE id = ?`,
        args: [status, id],
      });
      return res.json({ success: true, type, id, status });
    }

    if (type === 'suggestion') {
      if (!['received', 'planned', 'in_progress', 'shipped', 'archived'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Invalid suggestion status.' });
      }
      await db.execute({
        sql: `UPDATE website_suggestions SET status = ? WHERE id = ?`,
        args: [status, id],
      });
      return res.json({ success: true, type, id, status });
    }

    return res.status(400).json({ success: false, error: 'Invalid support item type.' });
  });
}
