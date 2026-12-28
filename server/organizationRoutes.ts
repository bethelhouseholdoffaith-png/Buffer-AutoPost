import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import multer from 'multer';
import { getClientIp, requireAuth } from './authRoutes.js';
import { encryptSecret, generateOpaqueToken, hashToken, maskSecret } from './crypto.js';
import { getDb, initDatabase, recordAuditLog, setUserBufferToken } from './db.js';
import { fetchBufferBootstrap } from './bufferService.js';
import { redactSecrets } from './cookies.js';
import { sanitizePlainText, sanitizeSafeImageUrl } from './sanitize.js';
import type { OrganizationRole, SharedTeamResourcesSummary } from '../src/types/platform.js';

export async function loadOrgSharedResourceSummary(
  organizationId: string
): Promise<SharedTeamResourcesSummary> {
  const db = getDb();
  let sharedBufferConnectionCount = 0;
  let sharedChannelCount = 0;
  let hasSharedGemini = false;
  const sharedAiProviders: string[] = [];
  let allowMemberUseTeamKeys = true;

  try {
    const connRes = await db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM organization_buffer_connections WHERE organization_id = ?`,
      args: [organizationId],
    });
    sharedBufferConnectionCount = Number(connRes.rows[0]?.cnt || 0);
  } catch {
    // Table may not exist yet in legacy tests
  }

  try {
    const chRes = await db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM organization_buffer_channels WHERE organization_id = ?`,
      args: [organizationId],
    });
    sharedChannelCount = Number(chRes.rows[0]?.cnt || 0);
  } catch {
    // Fallback to user_channels count below
  }

  if (sharedChannelCount === 0) {
    try {
      const legCh = await db.execute({
        sql: `SELECT COUNT(*) AS cnt FROM user_channels WHERE organization_id = ?`,
        args: [organizationId],
      });
      sharedChannelCount = Number(legCh.rows[0]?.cnt || 0);
    } catch {
      // ignore
    }
  }

  try {
    const setRes = await db.execute({
      sql: `SELECT allow_member_use_team_keys FROM organization_ai_settings WHERE organization_id = ? LIMIT 1`,
      args: [organizationId],
    });
    if (setRes.rows.length > 0) {
      allowMemberUseTeamKeys = Boolean(setRes.rows[0].allow_member_use_team_keys);
    }
  } catch {
    // ignore
  }

  if (allowMemberUseTeamKeys) {
    try {
      const aiRes = await db.execute({
        sql: `SELECT provider FROM organization_ai_credentials WHERE organization_id = ?`,
        args: [organizationId],
      });
      for (const r of aiRes.rows) {
        const p = String(r.provider || '').toLowerCase();
        if (p && !sharedAiProviders.includes(p)) {
          sharedAiProviders.push(p);
        }
        if (p === 'gemini') hasSharedGemini = true;
      }
    } catch {
      // ignore
    }
  }

  return {
    hasSharedBuffer: sharedBufferConnectionCount > 0 || sharedChannelCount > 0,
    sharedBufferConnectionCount,
    sharedChannelCount,
    hasSharedGemini,
    sharedAiProviders,
    allowMemberUseTeamKeys,
  };
}

const LOGO_MAX_BYTES = 512 * 1024; // 512 KB logo limit
const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LOGO_MAX_BYTES },
});

export const ROLE_WEIGHT: Record<OrganizationRole, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
};

export function hasMinOrgRole(role: OrganizationRole, minRole: OrganizationRole): boolean {
  return ROLE_WEIGHT[role] >= ROLE_WEIGHT[minRole];
}

const VALID_ROLES = new Set<OrganizationRole>(['owner', 'admin', 'editor', 'viewer']);
const VALID_INVITE_ROLES = new Set<Exclude<OrganizationRole, 'owner'>>(['admin', 'editor', 'viewer']);

function isValidRole(val: unknown): val is OrganizationRole {
  return typeof val === 'string' && VALID_ROLES.has(val as OrganizationRole);
}

function isBusyError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const code = String((err as any)?.code || '').toUpperCase();
  return (
    code === 'SQLITE_BUSY' ||
    code === 'SQLITE_LOCKED' ||
    msg.includes('sqlite_busy') ||
    msg.includes('database is locked') ||
    msg.includes('busy')
  );
}

async function runWriteTx<T>(fn: (tx: any) => Promise<T>, maxRetries = 8): Promise<T> {
  const db = getDb();
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let tx: any;
    try {
      tx = await db.transaction('write');
      const result = await fn(tx);
      if (!tx.closed) {
        await tx.commit();
      }
      return result;
    } catch (err) {
      if (tx && !tx.closed) {
        try {
          await tx.rollback();
        } catch {
          // ignore rollback errors
        }
      }
      lastErr = err;
      if (isBusyError(err) && attempt < maxRetries) {
        const delayMs = 15 + attempt * 20 + Math.floor(Math.random() * 25);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

class HttpFlowError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function detectImageMime(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (!buf || buf.length < 12) return null;
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'organization';
}

// Rate limiter for email availability checks & org search (prevents account enumeration abuse)
const emailCheckRate = new Map<string, number[]>();
function allowRateLimited(bucket: Map<string, number[]>, key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (bucket.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  bucket.set(key, list);
  return true;
}

const orgSearchRate = new Map<string, number[]>();

let orgInitPromise: Promise<void> | null = null;

export function resetOrganizationInitForTests(): void {
  orgInitPromise = null;
}

async function hasOrgInPrimaryKey(tableName: 'user_channels' | 'scheduled_posts'): Promise<boolean> {
  const db = getDb();
  const info = await db.execute({
    sql: `PRAGMA table_info(${tableName})`,
    args: [],
  });
  return info.rows.some((r) => String(r.name) === 'organization_id' && Number(r.pk || 0) > 0);
}

async function ensurePersonalWorkspaceForMigration(
  userId: string,
  displayName?: string | null,
  companyName?: string | null,
  createdAt?: number | null
): Promise<string> {
  const db = getDb();
  const existing = await db.execute({
    sql: `SELECT m.organization_id
          FROM organization_members m
          JOIN organizations o ON o.id = m.organization_id
          WHERE m.user_id = ?
          ORDER BY m.joined_at ASC
          LIMIT 1`,
    args: [userId],
  });
  if (existing.rows.length > 0) {
    return String(existing.rows[0].organization_id);
  }
  const now = Date.now();
  const orgName =
    String(companyName || '').trim() ||
    `${String(displayName || 'Personal').trim()}'s Workspace`;
  const orgId = crypto.randomUUID();
  await db.execute({
    sql: `INSERT INTO organizations (id, name, slug, description, logo_url, owner_user_id, created_at, updated_at)
          VALUES (?, ?, ?, 'Personal studio workspace', '', ?, ?, ?)`,
    args: [orgId, orgName.slice(0, 80), slugifyOrgName(orgName), userId, Number(createdAt || now), now],
  });
  await db.execute({
    sql: `INSERT OR IGNORE INTO organization_members (organization_id, user_id, role, joined_at)
          VALUES (?, ?, 'owner', ?)`,
    args: [orgId, userId, now],
  });
  return orgId;
}

export async function initOrganizationSchema(): Promise<void> {
  if (orgInitPromise) return orgInitPromise;

  orgInitPromise = (async () => {
    await initDatabase();
    const db = getDb();

    await db.executeMultiple(`
      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        logo_url TEXT NOT NULL DEFAULT '',
        logo_blob BLOB,
        logo_mime_type TEXT,
        owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_organizations_name_lower ON organizations(LOWER(name));

      CREATE TABLE IF NOT EXISTS organization_members (
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (organization_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id);

      CREATE TABLE IF NOT EXISTS organization_invitations (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('admin', 'editor', 'viewer')),
        max_uses INTEGER NOT NULL DEFAULT 1,
        uses_count INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER,
        revoked_at INTEGER,
        created_by_user_id TEXT,
        created_by_email TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_org_invites_org ON organization_invitations(organization_id);
      CREATE INDEX IF NOT EXISTS idx_org_invites_hash ON organization_invitations(token_hash);

      CREATE TABLE IF NOT EXISTS organization_invitation_accepts (
        id TEXT PRIMARY KEY,
        invitation_id TEXT NOT NULL REFERENCES organization_invitations(id) ON DELETE CASCADE,
        organization_id TEXT NOT NULL,
        accepted_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        accepted_at INTEGER NOT NULL
      );
    `);

    const additiveCols = [
      `ALTER TABLE users ADD COLUMN active_org_id TEXT`,
      `ALTER TABLE scheduled_posts ADD COLUMN organization_id TEXT`,
      `ALTER TABLE user_channels ADD COLUMN organization_id TEXT`,
    ];
    for (const stmt of additiveCols) {
      try {
        await db.execute(stmt);
      } catch {
        // Already exists
      }
    }

    // One-time safe migration v1: ensure every existing user has a personal organization
    const migRes = await db.execute({
      sql: `SELECT 1 FROM schema_migrations WHERE id = ? LIMIT 1`,
      args: ['2026_12_organizations_v1'],
    });
    if (migRes.rows.length === 0) {
      const usersRes = await db.execute({
        sql: `SELECT id, display_name, company_name, created_at FROM users`,
        args: [],
      });
      const now = Date.now();
      for (const u of usersRes.rows) {
        const userId = String(u.id);
        const orgId = await ensurePersonalWorkspaceForMigration(
          userId,
          u.display_name ? String(u.display_name) : null,
          u.company_name ? String(u.company_name) : null,
          u.created_at != null ? Number(u.created_at) : now
        );
        await db.execute({
          sql: `UPDATE users SET active_org_id = COALESCE(active_org_id, ?) WHERE id = ?`,
          args: [orgId, userId],
        });
        await db.execute({
          sql: `UPDATE scheduled_posts SET organization_id = COALESCE(organization_id, ?) WHERE user_id = ?`,
          args: [orgId, userId],
        });
        await db.execute({
          sql: `UPDATE user_channels SET organization_id = COALESCE(organization_id, ?) WHERE user_id = ?`,
          args: [orgId, userId],
        });
      }
      await db.execute({
        sql: `INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)`,
        args: ['2026_12_organizations_v1', now],
      });
    }

    // One-time safe migration v2: org-scoped PKs for channels & posts + unique invite accepts index
    const migV2Res = await db.execute({
      sql: `SELECT 1 FROM schema_migrations WHERE id = ? LIMIT 1`,
      args: ['2026_12_org_scoping_v2'],
    });
    if (migV2Res.rows.length === 0) {
      const now = Date.now();

      // 1) Deduplicate any pre-existing duplicate invitation accept records (keep earliest per invitation + user)
      await db.execute({
        sql: `DELETE FROM organization_invitation_accepts
              WHERE rowid NOT IN (
                SELECT MIN(rowid)
                FROM organization_invitation_accepts
                GROUP BY invitation_id, accepted_by_user_id
              )`,
        args: [],
      });
      await db.execute({
        sql: `CREATE UNIQUE INDEX IF NOT EXISTS idx_org_invite_accepts_unique
              ON organization_invitation_accepts(invitation_id, accepted_by_user_id)`,
        args: [],
      });

      // 2) Ensure every user has a valid organization membership and valid active_org_id
      const usersRes = await db.execute({
        sql: `SELECT id, display_name, company_name, active_org_id, created_at FROM users`,
        args: [],
      });
      const userDefaultOrg = new Map<string, string>();
      for (const u of usersRes.rows) {
        const userId = String(u.id);
        const fallbackOrgId = await ensurePersonalWorkspaceForMigration(
          userId,
          u.display_name ? String(u.display_name) : null,
          u.company_name ? String(u.company_name) : null,
          u.created_at != null ? Number(u.created_at) : now
        );
        const currentActive = u.active_org_id ? String(u.active_org_id) : null;
        let validActiveId = fallbackOrgId;
        if (currentActive) {
          const check = await db.execute({
            sql: `SELECT 1 FROM organization_members m
                  JOIN organizations o ON o.id = m.organization_id
                  WHERE m.user_id = ? AND m.organization_id = ? LIMIT 1`,
            args: [userId, currentActive],
          });
          if (check.rows.length > 0) {
            validActiveId = currentActive;
          }
        }
        if (currentActive !== validActiveId) {
          await db.execute({
            sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
            args: [validActiveId, now, userId],
          });
        }
        userDefaultOrg.set(userId, validActiveId);
      }

      // 3) Backfill any null or orphaned organization_id values on user_channels & scheduled_posts
      const orphanChannels = await db.execute({
        sql: `SELECT DISTINCT user_id FROM user_channels
              WHERE organization_id IS NULL
                 OR organization_id NOT IN (SELECT id FROM organizations)`,
        args: [],
      });
      for (const r of orphanChannels.rows) {
        const uid = r.user_id ? String(r.user_id) : null;
        if (!uid) continue;
        const orgId = userDefaultOrg.get(uid) || (await ensurePersonalWorkspaceForMigration(uid));
        await db.execute({
          sql: `UPDATE user_channels
                SET organization_id = ?
                WHERE user_id = ?
                  AND (organization_id IS NULL OR organization_id NOT IN (SELECT id FROM organizations))`,
          args: [orgId, uid],
        });
      }

      const orphanPosts = await db.execute({
        sql: `SELECT DISTINCT user_id FROM scheduled_posts
              WHERE organization_id IS NULL
                 OR organization_id NOT IN (SELECT id FROM organizations)`,
        args: [],
      });
      for (const r of orphanPosts.rows) {
        const uid = r.user_id ? String(r.user_id) : null;
        if (!uid) continue;
        const orgId = userDefaultOrg.get(uid) || (await ensurePersonalWorkspaceForMigration(uid));
        await db.execute({
          sql: `UPDATE scheduled_posts
                SET organization_id = ?
                WHERE user_id = ?
                  AND (organization_id IS NULL OR organization_id NOT IN (SELECT id FROM organizations))`,
          args: [orgId, uid],
        });
      }

      // 4) Rebuild user_channels with PRIMARY KEY (organization_id, id) if not yet migrated
      const channelsMigrated = await hasOrgInPrimaryKey('user_channels');
      const postsMigrated = await hasOrgInPrimaryKey('scheduled_posts');

      if (!channelsMigrated || !postsMigrated) {
        await db.execute('PRAGMA foreign_keys = OFF');
        try {
          if (!channelsMigrated) {
            await db.executeMultiple(`
              DROP TABLE IF EXISTS user_channels_v2;
              CREATE TABLE user_channels_v2 (
                id TEXT NOT NULL,
                user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
                organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
                data_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (organization_id, id)
              );
              INSERT OR IGNORE INTO user_channels_v2 (id, user_id, organization_id, data_json, updated_at)
              SELECT id, user_id, organization_id, data_json, updated_at
              FROM user_channels
              WHERE organization_id IS NOT NULL;
              DROP TABLE user_channels;
              ALTER TABLE user_channels_v2 RENAME TO user_channels;
              CREATE INDEX IF NOT EXISTS idx_channels_org ON user_channels(organization_id);
              CREATE INDEX IF NOT EXISTS idx_channels_user ON user_channels(user_id);
            `);
          }

          if (!postsMigrated) {
            await db.executeMultiple(`
              DROP TABLE IF EXISTS scheduled_posts_v2;
              CREATE TABLE scheduled_posts_v2 (
                id TEXT NOT NULL,
                user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
                organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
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
                status TEXT DEFAULT 'scheduled',
                media_type TEXT DEFAULT 'video',
                caption TEXT,
                buffer_post_id TEXT,
                is_imported INTEGER NOT NULL DEFAULT 0,
                imported_at INTEGER,
                published_at INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (organization_id, id)
              );
              INSERT OR IGNORE INTO scheduled_posts_v2
                (id, user_id, organization_id, channel_id, channel_name, service, avatar, time_label, title, date_key, video_url, buffer_post_ids_json, platform_options_json, status, media_type, caption, buffer_post_id, is_imported, imported_at, published_at, created_at, updated_at)
              SELECT
                id, user_id, organization_id, channel_id, channel_name, service, avatar, time_label, title, date_key, video_url, buffer_post_ids_json, platform_options_json, COALESCE(status, 'scheduled'), COALESCE(media_type, 'video'), caption, buffer_post_id, COALESCE(is_imported, 0), imported_at, published_at, created_at, updated_at
              FROM scheduled_posts
              WHERE organization_id IS NOT NULL;
              DROP TABLE scheduled_posts;
              ALTER TABLE scheduled_posts_v2 RENAME TO scheduled_posts;
              CREATE INDEX IF NOT EXISTS idx_posts_org_date ON scheduled_posts(organization_id, date_key);
              CREATE INDEX IF NOT EXISTS idx_posts_user_date ON scheduled_posts(user_id, date_key);
              CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_org_channel_buffer_id
                ON scheduled_posts(organization_id, channel_id, buffer_post_id)
                WHERE buffer_post_id IS NOT NULL;
            `);
          }
        } finally {
          await db.execute('PRAGMA foreign_keys = ON');
        }
      }

      await db.execute({
        sql: `INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)`,
        args: ['2026_12_org_scoping_v2', now],
      });
    } else {
      // Ensure critical indexes always exist even on fresh/re-initialized DBs
      await db.execute({
        sql: `CREATE UNIQUE INDEX IF NOT EXISTS idx_org_invite_accepts_unique
              ON organization_invitation_accepts(invitation_id, accepted_by_user_id)`,
        args: [],
      });
      await db.execute({
        sql: `CREATE INDEX IF NOT EXISTS idx_channels_org ON user_channels(organization_id)`,
        args: [],
      });
      await db.execute({
        sql: `CREATE INDEX IF NOT EXISTS idx_posts_org_date ON scheduled_posts(organization_id, date_key)`,
        args: [],
      });
    }
  })();

  return orgInitPromise;
}

export async function ensurePersonalOrganization(
  userId: string,
  orgName: string
): Promise<{ id: string; name: string; role: OrganizationRole }> {
  await initOrganizationSchema();
  const db = getDb();
  const existing = await db.execute({
    sql: `SELECT o.id, o.name, m.role
          FROM organization_members m
          JOIN organizations o ON o.id = m.organization_id
          WHERE m.user_id = ?
          ORDER BY m.joined_at ASC
          LIMIT 1`,
    args: [userId],
  });
  if (existing.rows.length > 0) {
    return {
      id: String(existing.rows[0].id),
      name: String(existing.rows[0].name),
      role: existing.rows[0].role as OrganizationRole,
    };
  }

  const now = Date.now();
  const cleanName = sanitizePlainText(orgName || 'Personal Workspace', 80) || 'Personal Workspace';
  const orgId = crypto.randomUUID();
  await runWriteTx(async (tx) => {
    await tx.execute({
      sql: `INSERT INTO organizations (id, name, slug, description, logo_url, owner_user_id, created_at, updated_at)
            VALUES (?, ?, ?, 'Organization workspace', '', ?, ?, ?)`,
      args: [orgId, cleanName, slugifyOrgName(cleanName), userId, now, now],
    });
    await tx.execute({
      sql: `INSERT INTO organization_members (organization_id, user_id, role, joined_at)
            VALUES (?, ?, 'owner', ?)`,
      args: [orgId, userId, now],
    });
    await tx.execute({
      sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
      args: [orgId, now, userId],
    });
  });
  return { id: orgId, name: cleanName, role: 'owner' };
}

export async function getUserOrgMembership(
  userId: string,
  organizationId: string
): Promise<{ role: OrganizationRole } | null> {
  await initOrganizationSchema();
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT m.role
          FROM organization_members m
          JOIN organizations o ON o.id = m.organization_id
          WHERE m.organization_id = ? AND m.user_id = ?
          LIMIT 1`,
    args: [organizationId, userId],
  });
  if (res.rows.length === 0) return null;
  return { role: res.rows[0].role as OrganizationRole };
}

/**
 * Authoritatively resolves the authenticated user's active organization & live DB role.
 * - If `users.active_org_id` is stale (user removed or org deleted), automatically falls back
 *   to the user's earliest valid membership and repairs `users.active_org_id`.
 * - If the user has zero memberships, provisions a personal workspace so personal accounts keep working.
 */
export async function resolveActiveOrganization(user: {
  id: string;
  displayName?: string;
  companyName?: string;
  activeOrgId?: string | null;
}): Promise<{ id: string; name: string; role: OrganizationRole }> {
  await initOrganizationSchema();
  const db = getDb();

  // Always read fresh active_org_id from DB in case another request removed/switched it
  const userRow = await db.execute({
    sql: `SELECT active_org_id, display_name, company_name FROM users WHERE id = ? LIMIT 1`,
    args: [user.id],
  });
  const storedActiveOrgId = userRow.rows[0]?.active_org_id
    ? String(userRow.rows[0].active_org_id)
    : null;

  if (storedActiveOrgId) {
    const activeCheck = await db.execute({
      sql: `SELECT o.id, o.name, m.role
            FROM organization_members m
            JOIN organizations o ON o.id = m.organization_id
            WHERE m.user_id = ? AND m.organization_id = ?
            LIMIT 1`,
      args: [user.id, storedActiveOrgId],
    });
    if (activeCheck.rows.length > 0) {
      return {
        id: String(activeCheck.rows[0].id),
        name: String(activeCheck.rows[0].name),
        role: activeCheck.rows[0].role as OrganizationRole,
      };
    }
  }

  // Fallback to earliest valid membership
  const fallbackRes = await db.execute({
    sql: `SELECT o.id, o.name, m.role
          FROM organization_members m
          JOIN organizations o ON o.id = m.organization_id
          WHERE m.user_id = ?
          ORDER BY m.joined_at ASC
          LIMIT 1`,
    args: [user.id],
  });
  if (fallbackRes.rows.length > 0) {
    const fbId = String(fallbackRes.rows[0].id);
    await db.execute({
      sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
      args: [fbId, Date.now(), user.id],
    });
    return {
      id: fbId,
      name: String(fallbackRes.rows[0].name),
      role: fallbackRes.rows[0].role as OrganizationRole,
    };
  }

  // Last resort: preserve personal workspace experience
  const fallbackName =
    String(userRow.rows[0]?.company_name || user.companyName || '').trim() ||
    `${String(userRow.rows[0]?.display_name || user.displayName || 'Personal').trim()}'s Workspace`;
  return await ensurePersonalOrganization(user.id, fallbackName);
}

function mapOrgLogoUrl(orgId: string, rawLogoUrl: string, hasBlob: boolean): string {
  if (hasBlob) {
    return `/api/organizations/${encodeURIComponent(orgId)}/logo`;
  }
  return rawLogoUrl || '';
}

function parseInviteCode(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  // Allow pasting a full invite URL such as https://domain.com/invite/CODE
  const match = trimmed.match(/\/invite\/([A-Za-z0-9_-]{8,128})/i);
  if (match) return match[1];
  return trimmed.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);
}

export function registerOrganizationRoutes(app: Express) {
  // ==========================================
  // Rate-limited Email Availability Check
  // (Never leaks user names, IDs, or profiles)
  // ==========================================
  app.post('/api/auth/check-email', async (req, res) => {
    try {
      await initOrganizationSchema();
      const ip = getClientIp(req);
      if (!allowRateLimited(emailCheckRate, ip, 30, 60 * 1000)) {
        return res.status(429).json({
          success: false,
          error: 'Too many email checks. Please wait a moment and try again.',
        });
      }

      const raw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) && raw.length <= 200;
      if (!valid) {
        return res.json({
          success: true,
          valid: false,
          available: false,
          normalizedEmail: raw,
          error: 'Enter a valid email address.',
        });
      }

      const db = getDb();
      const found = await db.execute({
        sql: `SELECT 1 FROM users WHERE email = ? LIMIT 1`,
        args: [raw],
      });

      return res.json({
        success: true,
        valid: true,
        available: found.rows.length === 0,
        normalizedEmail: raw,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not verify email right now.' });
    }
  });

  // ==========================================
  // Public / Onboarding Organization Search
  // (Exposes ONLY name, logoUrl, description — NEVER tokens or members!)
  // ==========================================
  app.get('/api/organizations/search', async (req, res) => {
    try {
      await initOrganizationSchema();
      const ip = getClientIp(req);
      if (!allowRateLimited(orgSearchRate, ip, 40, 60 * 1000)) {
        return res.status(429).json({ success: false, error: 'Too many searches. Slow down briefly.' });
      }

      const q = sanitizePlainText(req.query.q || '', 80).toLowerCase();
      if (q.length < 2) {
        return res.json({ success: true, matches: [] });
      }

      const db = getDb();
      const result = await db.execute({
        sql: `SELECT id, name, description, logo_url, CASE WHEN logo_blob IS NOT NULL THEN 1 ELSE 0 END AS has_blob
              FROM organizations
              WHERE LOWER(name) LIKE ?
              ORDER BY CASE WHEN LOWER(name) = ? THEN 0 ELSE 1 END, created_at ASC
              LIMIT 6`,
        args: [`%${q}%`, q],
      });

      return res.json({
        success: true,
        matches: result.rows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          description: String(r.description || ''),
          logoUrl: mapOrgLogoUrl(String(r.id), String(r.logo_url || ''), Boolean(r.has_blob)),
        })),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Organization search failed.' });
    }
  });

  // Public org logo serving (for onboarding confirmation & invite preview screens)
  app.get('/api/organizations/:orgId/logo', async (req, res) => {
    try {
      await initOrganizationSchema();
      const orgId = String(req.params.orgId || '').trim();
      const db = getDb();
      const result = await db.execute({
        sql: `SELECT logo_blob, logo_mime_type FROM organizations WHERE id = ? LIMIT 1`,
        args: [orgId],
      });
      if (result.rows.length === 0 || !result.rows[0].logo_blob || !result.rows[0].logo_mime_type) {
        return res.status(404).end();
      }
      const raw = result.rows[0].logo_blob;
      const bytes =
        raw instanceof Uint8Array
          ? raw
          : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : Buffer.isBuffer(raw)
          ? new Uint8Array(raw)
          : null;
      if (!bytes) return res.status(404).end();
      res.setHeader('Content-Type', String(result.rows[0].logo_mime_type));
      res.setHeader('Content-Length', String(bytes.byteLength));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(Buffer.from(bytes));
    } catch {
      return res.status(500).end();
    }
  });

  // ==========================================
  // Public Invitation Preview (hashed token lookup)
  // ==========================================
  app.get('/api/invitations/preview/:code', async (req, res) => {
    try {
      await initOrganizationSchema();
      const code = parseInviteCode(req.params.code || '');
      if (!code) {
        return res.status(400).json({ valid: false, reason: 'Invitation code is missing.' });
      }
      const db = getDb();
      const result = await db.execute({
        sql: `SELECT i.id, i.organization_id, i.role, i.max_uses, i.uses_count, i.expires_at, i.revoked_at,
                     o.name AS org_name, o.description AS org_desc, o.logo_url AS org_logo,
                     CASE WHEN o.logo_blob IS NOT NULL THEN 1 ELSE 0 END AS has_blob
              FROM organization_invitations i
              JOIN organizations o ON o.id = i.organization_id
              WHERE i.token_hash = ?
              LIMIT 1`,
        args: [hashToken(code)],
      });

      if (result.rows.length === 0) {
        return res.json({ valid: false, reason: 'Invitation code was not found.' });
      }
      const row = result.rows[0];
      const expectedOrgId = typeof req.query.orgId === 'string' ? req.query.orgId.trim() : '';
      if (expectedOrgId && expectedOrgId !== String(row.organization_id)) {
        return res.json({
          valid: false,
          reason: 'This invitation link belongs to a different organization.',
        });
      }
      if (row.revoked_at != null) {
        return res.json({ valid: false, reason: 'This invitation has been revoked.' });
      }
      if (row.expires_at != null && Number(row.expires_at) <= Date.now()) {
        return res.json({ valid: false, reason: 'This invitation has expired.' });
      }
      const maxUses = Number(row.max_uses || 1);
      const usesCount = Number(row.uses_count || 0);
      if (usesCount >= maxUses) {
        return res.json({ valid: false, reason: 'This invitation has reached its usage limit.' });
      }

      const orgId = String(row.organization_id);
      const sharedResources = await loadOrgSharedResourceSummary(orgId);

      return res.json({
        valid: true,
        organizationId: orgId,
        organizationName: String(row.org_name),
        organizationDescription: String(row.org_desc || ''),
        organizationLogoUrl: mapOrgLogoUrl(
          orgId,
          String(row.org_logo || ''),
          Boolean(row.has_blob)
        ),
        role: String(row.role) as OrganizationRole,
        expiresAt: row.expires_at != null ? Number(row.expires_at) : null,
        remainingUses: Math.max(0, maxUses - usesCount),
        sharedResources,
      });
    } catch {
      return res.status(500).json({ valid: false, reason: 'Could not verify invitation right now.' });
    }
  });

  // Accept invitation (requires authenticated user; strictly atomic libSQL write transaction)
  app.post('/api/invitations/accept', requireAuth, async (req, res) => {
    try {
      await initOrganizationSchema();
      const code = parseInviteCode(req.body?.code || '');
      const expectedOrgId =
        typeof req.body?.organizationId === 'string' ? req.body.organizationId.trim() : '';
      if (!code) {
        return res
          .status(400)
          .json({ success: false, error: 'Please paste an invitation link or code.' });
      }

      const tokenHash = hashToken(code);
      const userId = req.authUser!.id;
      const now = Date.now();

      const outcome = await runWriteTx(async (tx) => {
        const resInv = await tx.execute({
          sql: `SELECT i.id, i.organization_id, i.role, i.max_uses, i.uses_count, i.expires_at, i.revoked_at,
                       o.name AS org_name
                FROM organization_invitations i
                JOIN organizations o ON o.id = i.organization_id
                WHERE i.token_hash = ?
                LIMIT 1`,
          args: [tokenHash],
        });

        if (resInv.rows.length === 0) {
          throw new HttpFlowError(404, 'Invalid invitation code.');
        }

        const inv = resInv.rows[0];
        const invId = String(inv.id);
        const orgId = String(inv.organization_id);
        const orgName = String(inv.org_name);
        const inviteRole = String(inv.role) as Exclude<OrganizationRole, 'owner'>;

        if (expectedOrgId && expectedOrgId !== orgId) {
          throw new HttpFlowError(400, 'This invitation belongs to a different organization.');
        }
        if (inv.revoked_at != null) {
          throw new HttpFlowError(410, 'This invitation has been revoked.');
        }
        if (inv.expires_at != null && Number(inv.expires_at) <= now) {
          throw new HttpFlowError(410, 'This invitation has expired.');
        }
        if (!VALID_INVITE_ROLES.has(inviteRole)) {
          throw new HttpFlowError(400, 'This invitation has an invalid role.');
        }

        // Check membership inside the write transaction to prevent duplicate joins / double consumption
        const existingMem = await tx.execute({
          sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
          args: [orgId, userId],
        });
        if (existingMem.rows.length > 0) {
          await tx.execute({
            sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
            args: [orgId, now, userId],
          });
          return {
            alreadyMember: true,
            organizationId: orgId,
            organizationName: orgName,
            role: String(existingMem.rows[0].role) as OrganizationRole,
          };
        }

        // Check if this user already accepted this exact invitation (defensive check alongside UNIQUE index)
        const existingAccept = await tx.execute({
          sql: `SELECT 1 FROM organization_invitation_accepts
                WHERE invitation_id = ? AND accepted_by_user_id = ? LIMIT 1`,
          args: [invId, userId],
        });
        if (existingAccept.rows.length > 0) {
          throw new HttpFlowError(409, 'You have already redeemed this invitation.');
        }

        // Atomic conditional increment strictly guarding max_uses, revoked_at, and expires_at
        const inc = await tx.execute({
          sql: `UPDATE organization_invitations
                SET uses_count = uses_count + 1
                WHERE id = ?
                  AND revoked_at IS NULL
                  AND (expires_at IS NULL OR expires_at > ?)
                  AND uses_count < max_uses`,
          args: [invId, now],
        });
        if (inc.rowsAffected === 0) {
          throw new HttpFlowError(
            410,
            'This invitation is no longer valid or has reached its maximum uses.'
          );
        }

        await tx.execute({
          sql: `INSERT INTO organization_members (organization_id, user_id, role, joined_at)
                VALUES (?, ?, ?, ?)`,
          args: [orgId, userId, inviteRole, now],
        });
        await tx.execute({
          sql: `INSERT INTO organization_invitation_accepts (id, invitation_id, organization_id, accepted_by_user_id, accepted_at)
                VALUES (?, ?, ?, ?, ?)`,
          args: [crypto.randomUUID(), invId, orgId, userId, now],
        });
        await tx.execute({
          sql: `UPDATE users
                SET active_org_id = ?,
                    company_name = CASE WHEN company_name IS NULL OR company_name = '' THEN ? ELSE company_name END,
                    updated_at = ?
                WHERE id = ?`,
          args: [orgId, orgName, now, userId],
        });

        return {
          alreadyMember: false,
          organizationId: orgId,
          organizationName: orgName,
          role: inviteRole,
        };
      });

      const sharedResources = await loadOrgSharedResourceSummary(outcome.organizationId);

      return res.json({
        success: true,
        ...outcome,
        sharedResources,
      });
    } catch (err: any) {
      if (err instanceof HttpFlowError) {
        return res.status(err.status).json({ success: false, error: err.message });
      }
      return res.status(500).json({ success: false, error: 'Could not accept invitation.' });
    }
  });

  // ==========================================
  // Authenticated Organization Management Routes
  // ==========================================

  app.get('/api/organizations', requireAuth, async (req, res) => {
    try {
      await initOrganizationSchema();
      const db = getDb();
      let result = await db.execute({
        sql: `SELECT o.id, o.name, o.slug, o.description, o.logo_url, o.created_at, o.updated_at,
                     CASE WHEN o.logo_blob IS NOT NULL THEN 1 ELSE 0 END AS has_blob,
                     m.role,
                     (SELECT COUNT(*) FROM organization_members m2 WHERE m2.organization_id = o.id) AS member_count
              FROM organization_members m
              JOIN organizations o ON o.id = m.organization_id
              WHERE m.user_id = ?
              ORDER BY m.joined_at ASC`,
        args: [req.authUser!.id],
      });

      if (result.rows.length === 0) {
        await ensurePersonalOrganization(
          req.authUser!.id,
          req.authUser!.companyName || `${req.authUser!.displayName}'s Workspace`
        );
        result = await db.execute({
          sql: `SELECT o.id, o.name, o.slug, o.description, o.logo_url, o.created_at, o.updated_at,
                       CASE WHEN o.logo_blob IS NOT NULL THEN 1 ELSE 0 END AS has_blob,
                       m.role,
                       (SELECT COUNT(*) FROM organization_members m2 WHERE m2.organization_id = o.id) AS member_count
                FROM organization_members m
                JOIN organizations o ON o.id = m.organization_id
                WHERE m.user_id = ?
                ORDER BY m.joined_at ASC`,
          args: [req.authUser!.id],
        });
      }

      const activeRes = await db.execute({
        sql: `SELECT active_org_id FROM users WHERE id = ? LIMIT 1`,
        args: [req.authUser!.id],
      });
      const storedActiveId = activeRes.rows[0]?.active_org_id
        ? String(activeRes.rows[0].active_org_id)
        : null;

      const organizations = result.rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        slug: String(r.slug),
        description: String(r.description || ''),
        logoUrl: mapOrgLogoUrl(String(r.id), String(r.logo_url || ''), Boolean(r.has_blob)),
        role: String(r.role) as OrganizationRole,
        memberCount: Number(r.member_count || 1),
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
      }));

      const activeOrgId = organizations.some((o) => o.id === storedActiveId)
        ? storedActiveId
        : organizations[0]?.id || null;

      return res.json({ success: true, organizations, activeOrgId });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to load organizations.' });
    }
  });

  app.post('/api/organizations', requireAuth, async (req, res) => {
    try {
      await initOrganizationSchema();
      const name = sanitizePlainText(req.body?.name, 80);
      const description = sanitizePlainText(req.body?.description || '', 280);
      const logoUrl = sanitizeSafeImageUrl(req.body?.logoUrl || '');
      if (!name || name.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Organization name must be at least 2 characters.',
        });
      }

      const rawToken =
        typeof req.body?.bufferToken === 'string'
          ? req.body.bufferToken.trim()
          : typeof req.body?.bufferApiKey === 'string'
          ? req.body.bufferApiKey.trim()
          : '';
      const cleanedToken = rawToken.toLowerCase().startsWith('bearer ')
        ? rawToken.slice(7).trim()
        : rawToken;

      if (!cleanedToken) {
        return res.status(400).json({
          success: false,
          errorCode: 'BUFFER_KEY_REQUIRED',
          error: 'A valid Buffer API key is required to create a new team workspace.',
        });
      }

      let verifiedBuffer: Awaited<ReturnType<typeof fetchBufferBootstrap>>;
      try {
        verifiedBuffer = await fetchBufferBootstrap(cleanedToken, { forceRefresh: true });
      } catch (err: any) {
        const status = err?.statusCode === 429 ? 429 : 401;
        return res.status(status).json({
          success: false,
          errorCode: status === 429 ? 'BUFFER_RATE_LIMITED' : 'INVALID_BUFFER_KEY',
          error:
            status === 401
              ? 'Buffer API key could not be verified. Check your key and try again.'
              : redactSecrets(
                  err?.message || 'Buffer API key could not be verified right now.',
                  [cleanedToken]
                ),
        });
      }

      const orgId = crypto.randomUUID();
      const now = Date.now();
      const slug = slugifyOrgName(name);
      await runWriteTx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO organizations (id, name, slug, description, logo_url, owner_user_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [orgId, name, slug, description, logoUrl, req.authUser!.id, now, now],
        });
        await tx.execute({
          sql: `INSERT INTO organization_members (organization_id, user_id, role, joined_at)
                VALUES (?, ?, 'owner', ?)`,
          args: [orgId, req.authUser!.id, now],
        });
        await tx.execute({
          sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
          args: [orgId, now, req.authUser!.id],
        });
      });

      // Persist the verified Buffer token encrypted server-side for the new team
      const db = getDb();
      const connId = crypto.randomUUID();
      await setUserBufferToken(req.authUser!.id, cleanedToken);
      try {
        await db.execute({
          sql: `INSERT INTO organization_buffer_connections
                (id, organization_id, owner_user_id, label, token_enc, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'connected', ?, ?)`,
          args: [
            connId,
            orgId,
            req.authUser!.id,
            'Primary Buffer Connection',
            encryptSecret(cleanedToken),
            now,
            now,
          ],
        });
        for (const ch of verifiedBuffer.channels) {
          if (!ch?.id) continue;
          const chId = String(ch.id);
          const enriched = JSON.stringify({ ...ch, connectionId: connId });
          await db.execute({
            sql: `INSERT INTO organization_buffer_channels
                  (organization_id, connection_id, channel_id, owner_user_id, data_json, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?)
                  ON CONFLICT(organization_id, channel_id) DO UPDATE SET
                    connection_id = excluded.connection_id,
                    owner_user_id = excluded.owner_user_id,
                    data_json = excluded.data_json,
                    updated_at = excluded.updated_at`,
            args: [orgId, connId, chId, req.authUser!.id, enriched, now],
          });
          await db.execute({
            sql: `INSERT INTO user_channels (id, user_id, organization_id, data_json, updated_at)
                  VALUES (?, ?, ?, ?, ?)
                  ON CONFLICT(organization_id, id) DO UPDATE SET
                    data_json = excluded.data_json,
                    updated_at = excluded.updated_at`,
            args: [chId, req.authUser!.id, orgId, enriched, now],
          });
        }
      } catch {
        // Fallback: keep personal channel sync if enhancement tables are absent in minimal test DB
        for (const ch of verifiedBuffer.channels) {
          if (!ch?.id) continue;
          await db.execute({
            sql: `INSERT INTO user_channels (id, user_id, organization_id, data_json, updated_at)
                  VALUES (?, ?, ?, ?, ?)
                  ON CONFLICT(organization_id, id) DO UPDATE SET
                    data_json = excluded.data_json,
                    updated_at = excluded.updated_at`,
            args: [String(ch.id), req.authUser!.id, orgId, JSON.stringify(ch), now],
          });
        }
      }

      return res.status(201).json({
        success: true,
        bufferConnection: {
          connected: true,
          maskedKey: maskSecret(cleanedToken),
          channelCount: verifiedBuffer.channels.length,
        },
        organization: {
          id: orgId,
          name,
          slug,
          description,
          logoUrl,
          role: 'owner' as OrganizationRole,
          memberCount: 1,
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not create organization.' });
    }
  });

  app.post('/api/organizations/:orgId/switch', requireAuth, async (req, res) => {
    const orgId = String(req.params.orgId || '').trim();
    const mem = await getUserOrgMembership(req.authUser!.id, orgId);
    if (!mem) {
      return res.status(403).json({ success: false, error: 'You do not belong to that organization.' });
    }
    const db = getDb();
    await db.execute({
      sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
      args: [orgId, Date.now(), req.authUser!.id],
    });
    return res.json({ success: true, activeOrgId: orgId, role: mem.role });
  });

  app.patch('/api/organizations/:orgId', requireAuth, async (req, res) => {
    const orgId = String(req.params.orgId || '').trim();
    const mem = await getUserOrgMembership(req.authUser!.id, orgId);
    if (!mem || ROLE_WEIGHT[mem.role] < ROLE_WEIGHT.admin) {
      return res.status(403).json({
        success: false,
        error: 'Only organization Owners and Admins can update settings.',
      });
    }

    const db = getDb();
    const cur = await db.execute({
      sql: `SELECT name, description, logo_url FROM organizations WHERE id = ? LIMIT 1`,
      args: [orgId],
    });
    if (cur.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Organization not found.' });
    }
    const nextName =
      req.body?.name !== undefined
        ? sanitizePlainText(req.body.name, 80)
        : String(cur.rows[0].name);
    const nextDesc =
      req.body?.description !== undefined
        ? sanitizePlainText(req.body.description, 280)
        : String(cur.rows[0].description || '');
    const nextLogo =
      req.body?.logoUrl !== undefined
        ? sanitizeSafeImageUrl(req.body.logoUrl)
        : String(cur.rows[0].logo_url || '');

    if (!nextName || nextName.length < 2) {
      return res.status(400).json({ success: false, error: 'Organization name must be at least 2 characters.' });
    }

    await db.execute({
      sql: `UPDATE organizations SET name = ?, slug = ?, description = ?, logo_url = ?, updated_at = ? WHERE id = ?`,
      args: [nextName, slugifyOrgName(nextName), nextDesc, nextLogo, Date.now(), orgId],
    });

    return res.json({
      success: true,
      name: nextName,
      description: nextDesc,
      logoUrl: nextLogo,
    });
  });

  app.post('/api/organizations/:orgId/logo', requireAuth, (req: Request, res: Response) => {
    logoUpload.single('logo')(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        return res.status(400).json({
          success: false,
          error: uploadErr.code === 'LIMIT_FILE_SIZE' ? 'Logo must be 512 KB or smaller.' : 'Upload failed.',
        });
      }
      const orgId = String(req.params.orgId || '').trim();
      const mem = await getUserOrgMembership(req.authUser!.id, orgId);
      if (!mem || ROLE_WEIGHT[mem.role] < ROLE_WEIGHT.admin) {
        return res.status(403).json({ success: false, error: 'Only Owners and Admins can update the logo.' });
      }
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ success: false, error: 'No logo file provided.' });
      }
      const mime = detectImageMime(req.file.buffer);
      if (!mime) {
        return res.status(415).json({ success: false, error: 'Logo must be a valid PNG, JPEG, or WebP image.' });
      }

      const db = getDb();
      await db.execute({
        sql: `UPDATE organizations SET logo_blob = ?, logo_mime_type = ?, updated_at = ? WHERE id = ?`,
        args: [new Uint8Array(req.file.buffer), mime, Date.now(), orgId],
      });
      return res.json({
        success: true,
        logoUrl: `/api/organizations/${encodeURIComponent(orgId)}/logo?v=${Date.now()}`,
      });
    });
  });

  // Delete organization (OWNER ONLY — atomically cascades and cleans up active_org_id)
  app.delete('/api/organizations/:orgId', requireAuth, async (req, res) => {
    try {
      const orgId = String(req.params.orgId || '').trim();
      await runWriteTx(async (tx) => {
        const actorRes = await tx.execute({
          sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
          args: [orgId, req.authUser!.id],
        });
        if (actorRes.rows.length === 0 || String(actorRes.rows[0].role) !== 'owner') {
          throw new HttpFlowError(403, 'Only the organization Owner can delete this organization.');
        }

        // Collect affected members whose active_org_id points to this org
        const affectedUsers = await tx.execute({
          sql: `SELECT id FROM users WHERE active_org_id = ?`,
          args: [orgId],
        });

        await tx.execute({ sql: `DELETE FROM organization_invitation_accepts WHERE organization_id = ?`, args: [orgId] });
        await tx.execute({ sql: `DELETE FROM organization_invitations WHERE organization_id = ?`, args: [orgId] });
        await tx.execute({ sql: `DELETE FROM user_channels WHERE organization_id = ?`, args: [orgId] });
        await tx.execute({ sql: `DELETE FROM scheduled_posts WHERE organization_id = ?`, args: [orgId] });
        await tx.execute({ sql: `DELETE FROM organization_members WHERE organization_id = ?`, args: [orgId] });
        await tx.execute({ sql: `DELETE FROM organizations WHERE id = ?`, args: [orgId] });

        const now = Date.now();
        for (const row of affectedUsers.rows) {
          const uid = String(row.id);
          const nextOrg = await tx.execute({
            sql: `SELECT m.organization_id
                  FROM organization_members m
                  JOIN organizations o ON o.id = m.organization_id
                  WHERE m.user_id = ?
                  ORDER BY m.joined_at ASC
                  LIMIT 1`,
            args: [uid],
          });
          const nextOrgId = nextOrg.rows.length > 0 ? String(nextOrg.rows[0].organization_id) : null;
          await tx.execute({
            sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
            args: [nextOrgId, now, uid],
          });
        }
      });

      await recordAuditLog({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'organization.deleted',
        details: { organizationId: orgId },
        ipAddress: getClientIp(req),
      });
      return res.json({ success: true });
    } catch (err: any) {
      if (err instanceof HttpFlowError) {
        return res.status(err.status).json({ success: false, error: err.message });
      }
      return res.status(500).json({ success: false, error: 'Could not delete organization.' });
    }
  });

  // Members list (members of same org only)
  app.get('/api/organizations/:orgId/members', requireAuth, async (req, res) => {
    const orgId = String(req.params.orgId || '').trim();
    const mem = await getUserOrgMembership(req.authUser!.id, orgId);
    if (!mem) {
      return res.status(403).json({ success: false, error: 'Access denied to this organization.' });
    }
    const db = getDb();
    const result = await db.execute({
      sql: `SELECT m.user_id, m.role, m.joined_at, u.email, u.display_name
            FROM organization_members m
            JOIN users u ON u.id = m.user_id
            WHERE m.organization_id = ?
            ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, m.joined_at ASC`,
      args: [orgId],
    });
    return res.json({
      success: true,
      members: result.rows.map((r) => ({
        userId: String(r.user_id),
        email: String(r.email),
        displayName: String(r.display_name),
        role: String(r.role) as OrganizationRole,
        joinedAt: Number(r.joined_at),
      })),
    });
  });

  // Update member role / transfer ownership (strict server-side transactional checks)
  app.patch('/api/organizations/:orgId/members/:userId', requireAuth, async (req, res) => {
    try {
      const orgId = String(req.params.orgId || '').trim();
      const targetUserId = String(req.params.userId || '').trim();
      const nextRole = req.body?.role;
      if (!isValidRole(nextRole)) {
        return res.status(400).json({ success: false, error: 'Invalid organization role.' });
      }

      const result = await runWriteTx(async (tx) => {
        const actorRes = await tx.execute({
          sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
          args: [orgId, req.authUser!.id],
        });
        const actorRole = actorRes.rows.length > 0 ? (String(actorRes.rows[0].role) as OrganizationRole) : null;
        if (!actorRole || ROLE_WEIGHT[actorRole] < ROLE_WEIGHT.admin) {
          throw new HttpFlowError(403, 'Insufficient permissions to manage roles.');
        }

        const targetRes = await tx.execute({
          sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
          args: [orgId, targetUserId],
        });
        const targetRole = targetRes.rows.length > 0 ? (String(targetRes.rows[0].role) as OrganizationRole) : null;
        if (!targetRole) {
          throw new HttpFlowError(404, 'Member not found in this organization.');
        }

        const isSelf = targetUserId === req.authUser!.id;
        if (targetRole === 'owner' && actorRole !== 'owner') {
          throw new HttpFlowError(403, 'Admins cannot modify the organization Owner.');
        }
        if (targetRole === 'admin' && actorRole !== 'owner' && !isSelf) {
          throw new HttpFlowError(403, 'Only the Owner can change another Admin role.');
        }
        if (nextRole === 'owner' && actorRole !== 'owner') {
          throw new HttpFlowError(403, 'Only the Owner can transfer ownership.');
        }

        if (nextRole === 'owner' && actorRole === 'owner') {
          if (isSelf) {
            return { transferredOwnership: false, role: 'owner' as OrganizationRole };
          }
          // Atomic ownership transfer: target becomes owner, current owner becomes admin
          await tx.execute({
            sql: `UPDATE organization_members SET role = 'owner' WHERE organization_id = ? AND user_id = ?`,
            args: [orgId, targetUserId],
          });
          await tx.execute({
            sql: `UPDATE organization_members SET role = 'admin' WHERE organization_id = ? AND user_id = ?`,
            args: [orgId, req.authUser!.id],
          });
          await tx.execute({
            sql: `UPDATE organizations SET owner_user_id = ?, updated_at = ? WHERE id = ?`,
            args: [targetUserId, Date.now(), orgId],
          });
          return { transferredOwnership: true, role: 'owner' as OrganizationRole };
        }

        if (targetRole === 'owner' && nextRole !== 'owner') {
          throw new HttpFlowError(
            400,
            'Transfer ownership to another member before changing your own role.'
          );
        }

        await tx.execute({
          sql: `UPDATE organization_members SET role = ? WHERE organization_id = ? AND user_id = ?`,
          args: [nextRole, orgId, targetUserId],
        });
        return { transferredOwnership: false, role: nextRole };
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      if (err instanceof HttpFlowError) {
        return res.status(err.status).json({ success: false, error: err.message });
      }
      return res.status(500).json({ success: false, error: 'Could not update member role.' });
    }
  });

  // Remove member or leave organization (atomically clears stale active_org_id)
  app.delete('/api/organizations/:orgId/members/:userId', requireAuth, async (req, res) => {
    try {
      const orgId = String(req.params.orgId || '').trim();
      const targetUserId = String(req.params.userId || '').trim();

      await runWriteTx(async (tx) => {
        const actorRes = await tx.execute({
          sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
          args: [orgId, req.authUser!.id],
        });
        const actorRole = actorRes.rows.length > 0 ? (String(actorRes.rows[0].role) as OrganizationRole) : null;
        if (!actorRole) {
          throw new HttpFlowError(403, 'Access denied.');
        }

        const targetRes = await tx.execute({
          sql: `SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
          args: [orgId, targetUserId],
        });
        const targetRole = targetRes.rows.length > 0 ? (String(targetRes.rows[0].role) as OrganizationRole) : null;
        if (!targetRole) {
          throw new HttpFlowError(404, 'Member not found.');
        }

        const isSelf = targetUserId === req.authUser!.id;
        if (!isSelf && ROLE_WEIGHT[actorRole] < ROLE_WEIGHT.admin) {
          throw new HttpFlowError(403, 'Only Owners and Admins can remove members.');
        }
        if (targetRole === 'owner') {
          throw new HttpFlowError(
            400,
            'Transfer ownership or delete the organization before the Owner can leave.'
          );
        }
        if (!isSelf && actorRole === 'admin' && targetRole === 'admin') {
          throw new HttpFlowError(403, 'Only the Owner can remove another Admin.');
        }

        await tx.execute({
          sql: `DELETE FROM organization_members WHERE organization_id = ? AND user_id = ?`,
          args: [orgId, targetUserId],
        });

        // If the removed/departed user's active_org_id was this org, switch them to another valid org or NULL
        const targetUserRow = await tx.execute({
          sql: `SELECT active_org_id FROM users WHERE id = ? LIMIT 1`,
          args: [targetUserId],
        });
        if (
          targetUserRow.rows.length > 0 &&
          String(targetUserRow.rows[0].active_org_id || '') === orgId
        ) {
          const nextOrg = await tx.execute({
            sql: `SELECT m.organization_id
                  FROM organization_members m
                  JOIN organizations o ON o.id = m.organization_id
                  WHERE m.user_id = ?
                  ORDER BY m.joined_at ASC
                  LIMIT 1`,
            args: [targetUserId],
          });
          const nextOrgId = nextOrg.rows.length > 0 ? String(nextOrg.rows[0].organization_id) : null;
          await tx.execute({
            sql: `UPDATE users SET active_org_id = ?, updated_at = ? WHERE id = ?`,
            args: [nextOrgId, Date.now(), targetUserId],
          });
        }
      });

      return res.json({ success: true });
    } catch (err: any) {
      if (err instanceof HttpFlowError) {
        return res.status(err.status).json({ success: false, error: err.message });
      }
      return res.status(500).json({ success: false, error: 'Could not remove member.' });
    }
  });

  // ==========================================
  // Invitations CRUD (Owner & Admin ONLY)
  // ==========================================
  app.get('/api/organizations/:orgId/invitations', requireAuth, async (req, res) => {
    const orgId = String(req.params.orgId || '').trim();
    const actor = await getUserOrgMembership(req.authUser!.id, orgId);
    if (!actor || ROLE_WEIGHT[actor.role] < ROLE_WEIGHT.admin) {
      return res.status(403).json({ success: false, error: 'Only Owners and Admins can view invitations.' });
    }
    const db = getDb();
    const now = Date.now();
    const result = await db.execute({
      sql: `SELECT id, organization_id, role, max_uses, uses_count, expires_at, revoked_at, created_by_email, created_at
            FROM organization_invitations
            WHERE organization_id = ?
            ORDER BY created_at DESC`,
      args: [orgId],
    });
    const acceptsRes = await db.execute({
      sql: `SELECT a.id, a.invitation_id, a.accepted_at, u.display_name, u.email
            FROM organization_invitation_accepts a
            JOIN users u ON u.id = a.accepted_by_user_id
            WHERE a.organization_id = ?
            ORDER BY a.accepted_at DESC
            LIMIT 50`,
      args: [orgId],
    });

    const invitations = result.rows.map((r) => {
      const revoked = r.revoked_at != null;
      const expired = r.expires_at != null && Number(r.expires_at) <= now;
      const exhausted = Number(r.uses_count || 0) >= Number(r.max_uses || 1);
      const status = revoked ? 'revoked' : expired ? 'expired' : exhausted ? 'exhausted' : 'pending';
      return {
        id: String(r.id),
        organizationId: String(r.organization_id),
        role: String(r.role) as OrganizationRole,
        maxUses: Number(r.max_uses || 1),
        usesCount: Number(r.uses_count || 0),
        expiresAt: r.expires_at != null ? Number(r.expires_at) : null,
        revokedAt: r.revoked_at != null ? Number(r.revoked_at) : null,
        createdAt: Number(r.created_at),
        createdByEmail: r.created_by_email ? String(r.created_by_email) : null,
        status,
      };
    });

    return res.json({
      success: true,
      invitations,
      acceptances: acceptsRes.rows.map((r) => ({
        id: String(r.id),
        invitationId: String(r.invitation_id),
        displayName: String(r.display_name),
        email: String(r.email),
        acceptedAt: Number(r.accepted_at),
      })),
    });
  });

  app.post('/api/organizations/:orgId/invitations', requireAuth, async (req, res) => {
    const orgId = String(req.params.orgId || '').trim();
    const actor = await getUserOrgMembership(req.authUser!.id, orgId);
    if (!actor || ROLE_WEIGHT[actor.role] < ROLE_WEIGHT.admin) {
      return res.status(403).json({
        success: false,
        error: 'Only Owners and Admins can generate invitations.',
      });
    }

    const roleRaw = req.body?.role;
    const role: 'admin' | 'editor' | 'viewer' =
      roleRaw === 'admin' || roleRaw === 'editor' || roleRaw === 'viewer' ? roleRaw : 'editor';
    const rawMaxUses = Number(req.body?.maxUses ?? 5);
    const maxUses = Number.isFinite(rawMaxUses)
      ? Math.min(100, Math.max(1, Math.round(rawMaxUses)))
      : 5;
    const rawExpiresDays =
      req.body?.expiresDays === null || req.body?.expiresDays === 0
        ? null
        : Number(req.body?.expiresDays ?? 7);
    const expiresDays =
      rawExpiresDays === null
        ? null
        : Number.isFinite(rawExpiresDays)
        ? Math.min(90, Math.max(1, Math.round(rawExpiresDays)))
        : 7;

    const rawCode = generateOpaqueToken(16);
    const now = Date.now();
    const expiresAt = expiresDays ? now + expiresDays * 24 * 60 * 60 * 1000 : null;
    const id = crypto.randomUUID();
    const db = getDb();

    await db.execute({
      sql: `INSERT INTO organization_invitations
            (id, organization_id, token_hash, role, max_uses, uses_count, expires_at, revoked_at, created_by_user_id, created_by_email, created_at)
            VALUES (?, ?, ?, ?, ?, 0, ?, NULL, ?, ?, ?)`,
      args: [id, orgId, hashToken(rawCode), role, maxUses, expiresAt, req.authUser!.id, req.authUser!.email, now],
    });

    const origin = String(req.headers.origin || process.env.APP_URL || '').replace(/\/$/, '');
    const inviteUrl = origin ? `${origin}/invite/${rawCode}` : `/invite/${rawCode}`;

    return res.status(201).json({
      success: true,
      invitation: {
        id,
        organizationId: orgId,
        role,
        maxUses,
        usesCount: 0,
        expiresAt,
        revokedAt: null,
        createdAt: now,
        createdByEmail: req.authUser!.email,
        status: 'pending' as const,
        code: rawCode,
        inviteUrl,
      },
    });
  });

  app.post('/api/organizations/:orgId/invitations/:inviteId/revoke', requireAuth, async (req, res) => {
    const orgId = String(req.params.orgId || '').trim();
    const inviteId = String(req.params.inviteId || '').trim();
    const actor = await getUserOrgMembership(req.authUser!.id, orgId);
    if (!actor || ROLE_WEIGHT[actor.role] < ROLE_WEIGHT.admin) {
      return res.status(403).json({ success: false, error: 'Insufficient permissions.' });
    }
    const db = getDb();
    const rev = await db.execute({
      sql: `UPDATE organization_invitations SET revoked_at = ? WHERE id = ? AND organization_id = ?`,
      args: [Date.now(), inviteId, orgId],
    });
    if (rev.rowsAffected === 0) {
      return res.status(404).json({ success: false, error: 'Invitation not found in this organization.' });
    }
    return res.json({ success: true });
  });
}
