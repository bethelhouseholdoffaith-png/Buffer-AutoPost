import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { requireAdmin, requireAuth } from './authRoutes.js';
import { PUBLIC_ROADMAP_ITEMS } from './billingConfig.js';
import { getDb, recordAuditLog } from './db.js';
import { LEGAL_POLICY_VERSION } from '../src/features/legal/legalContent.js';

async function writeAuditLog(params: {
  actorUserId: string;
  actorEmail?: string | null;
  action: string;
  targetUserId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  await recordAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail ?? null,
    action: params.action,
    targetUserId: params.targetUserId ?? null,
    details: params.details,
  });
}

export type RoadmapColumnStatus = 'exploring' | 'planned' | 'in_progress' | 'beta' | 'released';
export type RoadmapItemKind = 'suggestion' | 'roadmap';
export type RoadmapModerationStatus = 'visible' | 'hidden' | 'flagged';

export const ROADMAP_STATUSES: RoadmapColumnStatus[] = [
  'exploring',
  'planned',
  'in_progress',
  'beta',
  'released',
];

export const ROADMAP_CATEGORIES = [
  'publishing',
  'ai',
  'analytics',
  'teams',
  'mobile',
  'integrations',
  'design',
  'platform',
  'other',
] as const;

export type RoadmapCategory = (typeof ROADMAP_CATEGORIES)[number];

let roadmapInitPromise: Promise<void> | null = null;

export function resetRoadmapInitForTests(): void {
  roadmapInitPromise = null;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const cur = rateBuckets.get(key);
  if (!cur || cur.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= max) return false;
  cur.count += 1;
  return true;
}

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLen);
}

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || 'item';
}

function mapCategory(raw: unknown): RoadmapCategory {
  const v = String(raw ?? '').toLowerCase().trim();
  if ((ROADMAP_CATEGORIES as readonly string[]).includes(v)) return v as RoadmapCategory;
  if (v.includes('publish')) return 'publishing';
  if (v.includes('ai') || v.includes('video')) return 'ai';
  if (v.includes('analytic')) return 'analytics';
  if (v.includes('team') || v.includes('org')) return 'teams';
  if (v.includes('mobile') || v.includes('android')) return 'mobile';
  if (v.includes('integrat') || v.includes('buffer')) return 'integrations';
  if (v.includes('ui') || v.includes('design')) return 'design';
  if (v.includes('platform') || v.includes('billing')) return 'platform';
  return 'other';
}

function mapLegacyStatus(raw: string): RoadmapColumnStatus {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed' || s === 'released') return 'released';
  if (s === 'beta') return 'beta';
  if (s === 'in_progress') return 'in_progress';
  if (s === 'planned') return 'planned';
  return 'exploring';
}

function isValidStatus(raw: unknown): raw is RoadmapColumnStatus {
  return ROADMAP_STATUSES.includes(String(raw ?? '') as RoadmapColumnStatus);
}

export async function initRoadmapSchema(): Promise<void> {
  if (roadmapInitPromise) return roadmapInitPromise;
  roadmapInitPromise = (async () => {
    const db = getDb();
    await db.executeMultiple(`
      CREATE TABLE IF NOT EXISTS roadmap_items (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        kind TEXT NOT NULL CHECK (kind IN ('suggestion', 'roadmap')) DEFAULT 'suggestion',
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        status TEXT NOT NULL CHECK (status IN ('exploring', 'planned', 'in_progress', 'beta', 'released')) DEFAULT 'exploring',
        is_published INTEGER NOT NULL DEFAULT 1,
        is_pinned INTEGER NOT NULL DEFAULT 0,
        merged_into_id TEXT REFERENCES roadmap_items(id) ON DELETE SET NULL,
        legacy_suggestion_id TEXT UNIQUE,
        author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        author_display_name TEXT,
        moderation_status TEXT NOT NULL CHECK (moderation_status IN ('visible', 'hidden', 'flagged')) DEFAULT 'visible',
        sort_order INTEGER NOT NULL DEFAULT 0,
        vote_count INTEGER NOT NULL DEFAULT 0,
        comment_count INTEGER NOT NULL DEFAULT 0,
        has_recent_update INTEGER NOT NULL DEFAULT 0,
        released_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_roadmap_items_kind_status
        ON roadmap_items(kind, status, is_published, moderation_status);

      CREATE INDEX IF NOT EXISTS idx_roadmap_items_votes
        ON roadmap_items(vote_count DESC, updated_at DESC);

      CREATE TABLE IF NOT EXISTS roadmap_votes (
        item_id TEXT NOT NULL REFERENCES roadmap_items(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (item_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS roadmap_follows (
        item_id TEXT NOT NULL REFERENCES roadmap_items(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (item_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS roadmap_comments (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES roadmap_items(id) ON DELETE CASCADE,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        author_display_name TEXT NOT NULL,
        is_official INTEGER NOT NULL DEFAULT 0,
        is_update INTEGER NOT NULL DEFAULT 0,
        body TEXT NOT NULL,
        is_hidden INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_roadmap_comments_item
        ON roadmap_comments(item_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS roadmap_status_history (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES roadmap_items(id) ON DELETE CASCADE,
        from_status TEXT,
        to_status TEXT NOT NULL,
        changed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        changed_by_name TEXT,
        note TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_roadmap_history_item
        ON roadmap_status_history(item_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS changelog_entries (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'platform',
        roadmap_item_id TEXT REFERENCES roadmap_items(id) ON DELETE SET NULL,
        image_url TEXT,
        published INTEGER NOT NULL DEFAULT 1,
        release_date TEXT NOT NULL,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_changelog_release_date
        ON changelog_entries(published, release_date DESC, created_at DESC);
    `);

    const now = Date.now();

    // Seed real existing BufferPlus milestones if roadmap_items is empty (zero fake votes or comments)
    const countRes = await db.execute({ sql: `SELECT COUNT(*) AS cnt FROM roadmap_items` });
    const existingCount = Number(countRes.rows[0]?.cnt || 0);
    if (existingCount === 0) {
      for (let i = 0; i < PUBLIC_ROADMAP_ITEMS.length; i++) {
        const item = PUBLIC_ROADMAP_ITEMS[i];
        const status = mapLegacyStatus(item.status);
        const category = mapCategory(item.area);
        const slug = slugify(item.id.replace(/^rm-/, '') || item.title);
        const releasedAt = status === 'released' ? now : null;
        await db.execute({
          sql: `INSERT OR IGNORE INTO roadmap_items
                (id, slug, kind, title, description, category, status, is_published, is_pinned,
                 author_display_name, moderation_status, sort_order, vote_count, comment_count,
                 has_recent_update, released_at, created_at, updated_at)
                VALUES (?, ?, 'roadmap', ?, ?, ?, ?, 1, 0, 'BufferPlus Team', 'visible', ?, 0, 0, 0, ?, ?, ?)`,
          args: [item.id, slug, item.title, item.summary, category, status, i * 10, releasedAt, now, now],
        });
        await db.execute({
          sql: `INSERT OR IGNORE INTO roadmap_status_history
                (id, item_id, from_status, to_status, changed_by_name, note, created_at)
                VALUES (?, ?, NULL, ?, 'BufferPlus Team', 'Initial roadmap baseline.', ?)`,
          args: [`hist-seed-${item.id}`, item.id, status, now],
        });
      }
    }

    // Seed real What's New entries ONLY for genuinely live released items (idempotent)
    const clCountRes = await db.execute({ sql: `SELECT COUNT(*) AS cnt FROM changelog_entries` });
    if (Number(clCountRes.rows[0]?.cnt || 0) === 0) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const releasedRes = await db.execute({
        sql: `SELECT id, slug, title, description, category FROM roadmap_items
              WHERE kind = 'roadmap' AND status = 'released' AND is_published = 1
              ORDER BY sort_order ASC`,
      });
      for (const row of releasedRes.rows) {
        const rid = String(row.id);
        await db.execute({
          sql: `INSERT OR IGNORE INTO changelog_entries
                (id, slug, title, description, category, roadmap_item_id, published, release_date, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          args: [
            `cl-seed-${rid}`,
            `release-${String(row.slug)}`,
            String(row.title),
            String(row.description),
            String(row.category),
            rid,
            todayIso,
            now,
            now,
          ],
        });
      }
    }

    // Sync any unimported community submissions from legacy website_suggestions table
    try {
      const legRes = await db.execute({
        sql: `SELECT id, user_id, title, category, description, supporting_info, created_at
              FROM website_suggestions ORDER BY created_at ASC LIMIT 200`,
      });
      for (const row of legRes.rows) {
        const legacyId = String(row.id);
        const already = await db.execute({
          sql: `SELECT id FROM roadmap_items WHERE legacy_suggestion_id = ? LIMIT 1`,
          args: [legacyId],
        });
        if (already.rows.length > 0) continue;
        const itemId = `sug-${legacyId.slice(0, 18)}`;
        const title = sanitizeText(row.title, 120);
        const support = sanitizeText(row.supporting_info, 1500);
        const desc = support
          ? `${sanitizeText(row.description, 3000)}\n\nAdditional context: ${support}`
          : sanitizeText(row.description, 3000);
        const slug = `${slugify(title)}-${legacyId.slice(0, 6).toLowerCase()}`;
        const createdAt = Number(row.created_at || now);
        await db.execute({
          sql: `INSERT OR IGNORE INTO roadmap_items
                (id, slug, kind, title, description, category, status, is_published, is_pinned,
                 legacy_suggestion_id, author_user_id, author_display_name, moderation_status,
                 sort_order, vote_count, comment_count, has_recent_update, created_at, updated_at)
                VALUES (?, ?, 'suggestion', ?, ?, ?, 'exploring', 1, 0, ?, ?, 'Community Member', 'visible', 0, 0, 0, 0, ?, ?)`,
          args: [
            itemId,
            slug,
            title,
            desc,
            mapCategory(row.category),
            legacyId,
            row.user_id ? String(row.user_id) : null,
            createdAt,
            createdAt,
          ],
        });
      }
    } catch {
      // website_suggestions table may not exist yet in isolated unit tests
    }
  })().catch((err) => {
    roadmapInitPromise = null;
    throw err;
  });
  return roadmapInitPromise;
}

async function generateUniqueSlug(table: 'roadmap_items' | 'changelog_entries', title: string): Promise<string> {
  const db = getDb();
  const base = slugify(title);
  const existing = await db.execute({
    sql: `SELECT slug FROM ${table} WHERE slug = ? LIMIT 1`,
    args: [base],
  });
  if (existing.rows.length === 0) return base;
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base.slice(0, 56)}-${suffix}`;
}

function formatRoadmapRow(
  row: Record<string, any>,
  votedSet: Set<string>,
  followedSet: Set<string>
) {
  const id = String(row.id);
  return {
    id,
    slug: String(row.slug),
    kind: (String(row.kind) === 'roadmap' ? 'roadmap' : 'suggestion') as RoadmapItemKind,
    title: String(row.title),
    description: String(row.description),
    category: mapCategory(row.category),
    status: mapLegacyStatus(String(row.status)),
    isPublished: Boolean(row.is_published),
    isPinned: Boolean(row.is_pinned),
    mergedIntoId: row.merged_into_id ? String(row.merged_into_id) : null,
    authorDisplayName: row.author_display_name ? String(row.author_display_name) : 'Community Member',
    moderationStatus: String(row.moderation_status || 'visible') as RoadmapModerationStatus,
    sortOrder: Number(row.sort_order || 0),
    voteCount: Number(row.vote_count || 0),
    commentCount: Number(row.comment_count || 0),
    hasRecentUpdate: Boolean(row.has_recent_update),
    userHasVoted: votedSet.has(id),
    userIsFollowing: followedSet.has(id),
    releasedAt: row.released_at ? Number(row.released_at) : null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

async function getUserInteractionSets(userId: string | undefined) {
  const votedSet = new Set<string>();
  const followedSet = new Set<string>();
  if (!userId) return { votedSet, followedSet };
  const db = getDb();
  const [vRes, fRes] = await Promise.all([
    db.execute({ sql: `SELECT item_id FROM roadmap_votes WHERE user_id = ?`, args: [userId] }),
    db.execute({ sql: `SELECT item_id FROM roadmap_follows WHERE user_id = ?`, args: [userId] }),
  ]);
  for (const r of vRes.rows) votedSet.add(String(r.item_id));
  for (const r of fRes.rows) followedSet.add(String(r.item_id));
  return { votedSet, followedSet };
}

async function recalculateCounts(itemId: string): Promise<{ voteCount: number; commentCount: number }> {
  const db = getDb();
  const [vRes, cRes] = await Promise.all([
    db.execute({ sql: `SELECT COUNT(*) AS cnt FROM roadmap_votes WHERE item_id = ?`, args: [itemId] }),
    db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM roadmap_comments WHERE item_id = ? AND is_hidden = 0`,
      args: [itemId],
    }),
  ]);
  const voteCount = Number(vRes.rows[0]?.cnt || 0);
  const commentCount = Number(cRes.rows[0]?.cnt || 0);
  await db.execute({
    sql: `UPDATE roadmap_items SET vote_count = ?, comment_count = ? WHERE id = ?`,
    args: [voteCount, commentCount, itemId],
  });
  return { voteCount, commentCount };
}

function isValidImageUrl(url: string): boolean {
  if (!url) return true;
  return /^https:\/\//i.test(url) || url.startsWith('/assets/') || url.startsWith('./assets/');
}

export function registerRoadmapRoutes(app: Express): void {
  // ------------------------------------------------------------------
  // PUBLIC READ: 5-Column Kanban Roadmap
  // ------------------------------------------------------------------
  app.get('/api/roadmap', async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const isAdmin = req.authUser?.role === 'admin';
      const includeDrafts = isAdmin && String(req.query.includeDrafts || '') === '1';
      const q = sanitizeText(req.query.q, 120).toLowerCase();
      const category = String(req.query.category || '').toLowerCase().trim();
      const status = String(req.query.status || '').toLowerCase().trim();

      const where: string[] = [`kind = 'roadmap'`, `merged_into_id IS NULL`];
      const args: any[] = [];

      if (!includeDrafts) {
        where.push(`is_published = 1`, `moderation_status = 'visible'`);
      }
      if (category && category !== 'all' && (ROADMAP_CATEGORIES as readonly string[]).includes(category)) {
        where.push(`category = ?`);
        args.push(category);
      }
      if (status && status !== 'all' && isValidStatus(status)) {
        where.push(`status = ?`);
        args.push(status);
      }
      if (q) {
        where.push(`(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?)`);
        const like = `%${q}%`;
        args.push(like, like, like);
      }

      const result = await db.execute({
        sql: `SELECT * FROM roadmap_items
              WHERE ${where.join(' AND ')}
              ORDER BY is_pinned DESC, sort_order ASC, vote_count DESC, updated_at DESC
              LIMIT 500`,
        args,
      });

      const { votedSet, followedSet } = await getUserInteractionSets(req.authUser?.id);
      const items = result.rows.map((r) => formatRoadmapRow(r, votedSet, followedSet));

      const counts: Record<RoadmapColumnStatus, number> = {
        exploring: 0,
        planned: 0,
        in_progress: 0,
        beta: 0,
        released: 0,
      };
      for (const item of items) {
        counts[item.status] += 1;
      }

      return res.json({
        success: true,
        columns: ROADMAP_STATUSES,
        counts,
        items,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load roadmap.' });
    }
  });

  // ------------------------------------------------------------------
  // PUBLIC READ: Suggestion Boards (unpromoted community feedback + filter)
  // ------------------------------------------------------------------
  app.get('/api/roadmap/suggestions', async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const isAdmin = req.authUser?.role === 'admin';
      const includeHidden = isAdmin && String(req.query.includeHidden || '') === '1';
      const includePromoted = String(req.query.includePromoted || '') === '1';
      const q = sanitizeText(req.query.q, 120).toLowerCase();
      const category = String(req.query.category || '').toLowerCase().trim();
      const status = String(req.query.status || '').toLowerCase().trim();
      const sort = String(req.query.sort || 'votes').toLowerCase();
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
      const offset = (page - 1) * limit;

      const where: string[] = [`merged_into_id IS NULL`];
      const args: any[] = [];

      if (!includePromoted) {
        where.push(`kind = 'suggestion'`);
      }
      if (!includeHidden) {
        where.push(`is_published = 1`, `moderation_status = 'visible'`);
      }
      if (category && category !== 'all' && (ROADMAP_CATEGORIES as readonly string[]).includes(category)) {
        where.push(`category = ?`);
        args.push(category);
      }
      if (status && status !== 'all' && isValidStatus(status)) {
        where.push(`status = ?`);
        args.push(status);
      }
      if (q) {
        where.push(`(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?)`);
        const like = `%${q}%`;
        args.push(like, like, like);
      }

      let orderBy = `is_pinned DESC, vote_count DESC, updated_at DESC`;
      if (sort === 'newest') orderBy = `is_pinned DESC, created_at DESC`;
      else if (sort === 'updated') orderBy = `is_pinned DESC, updated_at DESC`;

      const countRes = await db.execute({
        sql: `SELECT COUNT(*) AS cnt FROM roadmap_items WHERE ${where.join(' AND ')}`,
        args,
      });
      const total = Number(countRes.rows[0]?.cnt || 0);

      const rowsRes = await db.execute({
        sql: `SELECT * FROM roadmap_items
              WHERE ${where.join(' AND ')}
              ORDER BY ${orderBy}
              LIMIT ? OFFSET ?`,
        args: [...args, limit, offset],
      });

      const { votedSet, followedSet } = await getUserInteractionSets(req.authUser?.id);
      const items = rowsRes.rows.map((r) => formatRoadmapRow(r, votedSet, followedSet));

      return res.json({
        success: true,
        items,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load suggestions.' });
    }
  });

  // ------------------------------------------------------------------
  // PUBLIC READ: What's New (Changelog)
  // ------------------------------------------------------------------
  app.get('/api/roadmap/changelog', async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const isAdmin = req.authUser?.role === 'admin';
      const includeDrafts = isAdmin && String(req.query.includeDrafts || '') === '1';
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
      const offset = (page - 1) * limit;

      const where = includeDrafts ? '1=1' : 'c.published = 1';
      const countRes = await db.execute({
        sql: `SELECT COUNT(*) AS cnt FROM changelog_entries c WHERE ${where}`,
      });
      const total = Number(countRes.rows[0]?.cnt || 0);

      const rowsRes = await db.execute({
        sql: `SELECT c.*, r.slug AS roadmap_slug, r.title AS roadmap_title, r.status AS roadmap_status
              FROM changelog_entries c
              LEFT JOIN roadmap_items r ON r.id = c.roadmap_item_id
              WHERE ${where}
              ORDER BY c.release_date DESC, c.created_at DESC
              LIMIT ? OFFSET ?`,
        args: [limit, offset],
      });

      return res.json({
        success: true,
        entries: rowsRes.rows.map((r) => ({
          id: String(r.id),
          slug: String(r.slug),
          title: String(r.title),
          description: String(r.description),
          category: mapCategory(r.category),
          roadmapItemId: r.roadmap_item_id ? String(r.roadmap_item_id) : null,
          roadmapItemSlug: r.roadmap_slug ? String(r.roadmap_slug) : null,
          roadmapItemTitle: r.roadmap_title ? String(r.roadmap_title) : null,
          imageUrl: r.image_url ? String(r.image_url) : null,
          published: Boolean(r.published),
          releaseDate: String(r.release_date),
          createdAt: Number(r.created_at || 0),
          updatedAt: Number(r.updated_at || 0),
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load changelog.' });
    }
  });

  // ------------------------------------------------------------------
  // PUBLIC READ: Single Item Detail (by ID or shareable slug)
  // ------------------------------------------------------------------
  app.get('/api/roadmap/items/:idOrSlug', async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const isAdmin = req.authUser?.role === 'admin';
      const key = sanitizeText(req.params.idOrSlug, 100);
      if (!key) return res.status(400).json({ success: false, error: 'Invalid roadmap item ID.' });

      const itemRes = await db.execute({
        sql: `SELECT * FROM roadmap_items WHERE (id = ? OR slug = ?) LIMIT 1`,
        args: [key, key],
      });
      if (itemRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Roadmap item not found.' });
      }
      const row = itemRes.rows[0];
      if (!isAdmin && (!row.is_published || row.moderation_status !== 'visible')) {
        return res.status(404).json({ success: false, error: 'Roadmap item not found.' });
      }

      const itemId = String(row.id);
      const { votedSet, followedSet } = await getUserInteractionSets(req.authUser?.id);

      const [commentsRes, historyRes] = await Promise.all([
        db.execute({
          sql: isAdmin
            ? `SELECT * FROM roadmap_comments WHERE item_id = ? ORDER BY is_official DESC, created_at ASC LIMIT 200`
            : `SELECT * FROM roadmap_comments WHERE item_id = ? AND is_hidden = 0 ORDER BY is_official DESC, created_at ASC LIMIT 200`,
          args: [itemId],
        }),
        db.execute({
          sql: `SELECT * FROM roadmap_status_history WHERE item_id = ? ORDER BY created_at DESC LIMIT 50`,
          args: [itemId],
        }),
      ]);

      return res.json({
        success: true,
        item: formatRoadmapRow(row, votedSet, followedSet),
        comments: commentsRes.rows.map((c) => ({
          id: String(c.id),
          itemId: String(c.item_id),
          authorDisplayName: String(c.author_display_name || 'Member'),
          isOfficial: Boolean(c.is_official),
          isUpdate: Boolean(c.is_update),
          body: String(c.body),
          isHidden: Boolean(c.is_hidden),
          createdAt: Number(c.created_at || 0),
          updatedAt: Number(c.updated_at || 0),
        })),
        statusHistory: historyRes.rows.map((h) => ({
          id: String(h.id),
          fromStatus: h.from_status ? String(h.from_status) : null,
          toStatus: String(h.to_status),
          changedByName: h.changed_by_name ? String(h.changed_by_name) : 'BufferPlus Team',
          note: h.note ? String(h.note) : null,
          createdAt: Number(h.created_at || 0),
        })),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load item details.' });
    }
  });

  // ------------------------------------------------------------------
  // AUTH REQUIRED: Submit Community Suggestion
  // ------------------------------------------------------------------
  app.post('/api/roadmap/suggestions', requireAuth, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const user = req.authUser!;
      if (!checkRateLimit(`sug:${user.id}`, 10, 10 * 60 * 1000)) {
        return res.status(429).json({
          success: false,
          error: 'Too many submissions in a short window. Please wait a few minutes.',
        });
      }

      const title = sanitizeText(req.body?.title, 120);
      const description = sanitizeText(req.body?.description, 3000);
      const supportingInfo = sanitizeText(req.body?.supportingInfo, 1500);
      const category = mapCategory(req.body?.category);

      if (title.length < 4) {
        return res.status(400).json({ success: false, error: 'Title must be at least 4 characters.' });
      }
      if (description.length < 15) {
        return res.status(400).json({
          success: false,
          error: 'Description must be at least 15 characters.',
        });
      }

      const fullDescription = supportingInfo
        ? `${description}\n\nAdditional context: ${supportingInfo}`
        : description;

      const db = getDb();
      const id = `sug-${crypto.randomUUID()}`;
      const slug = await generateUniqueSlug('roadmap_items', title);
      const now = Date.now();
      const displayName = sanitizeText(user.displayName || 'Community Member', 60) || 'Community Member';

      await db.execute({
        sql: `INSERT INTO roadmap_items
              (id, slug, kind, title, description, category, status, is_published, is_pinned,
               author_user_id, author_display_name, moderation_status, sort_order, vote_count,
               comment_count, has_recent_update, created_at, updated_at)
              VALUES (?, ?, 'suggestion', ?, ?, ?, 'exploring', 1, 0, ?, ?, 'visible', 0, 1, 0, 0, ?, ?)`,
        args: [id, slug, title, fullDescription, category, user.id, displayName, now, now],
      });

      // Automatically record the submitter's initial vote (unique constraint enforced)
      await db.execute({
        sql: `INSERT OR IGNORE INTO roadmap_votes (item_id, user_id, created_at) VALUES (?, ?, ?)`,
        args: [id, user.id, now],
      });
      await db.execute({
        sql: `INSERT OR IGNORE INTO roadmap_follows (item_id, user_id, created_at) VALUES (?, ?, ?)`,
        args: [id, user.id, now],
      });
      await db.execute({
        sql: `INSERT INTO roadmap_status_history
              (id, item_id, from_status, to_status, changed_by_user_id, changed_by_name, note, created_at)
              VALUES (?, ?, NULL, 'exploring', ?, ?, 'Submitted to Suggestion Boards for review.', ?)`,
        args: [`hist-${crypto.randomUUID()}`, id, user.id, displayName, now],
      });

      const created = await db.execute({ sql: `SELECT * FROM roadmap_items WHERE id = ? LIMIT 1`, args: [id] });
      return res.status(201).json({
        success: true,
        item: formatRoadmapRow(created.rows[0], new Set([id]), new Set([id])),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not submit suggestion.' });
    }
  });

  // ------------------------------------------------------------------
  // AUTH REQUIRED: Vote Toggle (DB PK prevents duplicate votes)
  // ------------------------------------------------------------------
  app.post('/api/roadmap/items/:id/vote', requireAuth, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const user = req.authUser!;
      const itemId = sanitizeText(req.params.id, 100);
      const itemRes = await db.execute({
        sql: `SELECT id, is_published, moderation_status FROM roadmap_items WHERE id = ? LIMIT 1`,
        args: [itemId],
      });
      if (itemRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Roadmap item not found.' });
      }
      const mode = String(req.body?.action || 'toggle');
      const existing = await db.execute({
        sql: `SELECT 1 FROM roadmap_votes WHERE item_id = ? AND user_id = ? LIMIT 1`,
        args: [itemId, user.id],
      });

      let voted = false;
      if (mode === 'add') {
        await db.execute({
          sql: `INSERT OR IGNORE INTO roadmap_votes (item_id, user_id, created_at) VALUES (?, ?, ?)`,
          args: [itemId, user.id, Date.now()],
        });
        voted = true;
      } else if (mode === 'remove') {
        await db.execute({
          sql: `DELETE FROM roadmap_votes WHERE item_id = ? AND user_id = ?`,
          args: [itemId, user.id],
        });
        voted = false;
      } else if (existing.rows.length > 0) {
        await db.execute({
          sql: `DELETE FROM roadmap_votes WHERE item_id = ? AND user_id = ?`,
          args: [itemId, user.id],
        });
        voted = false;
      } else {
        await db.execute({
          sql: `INSERT OR IGNORE INTO roadmap_votes (item_id, user_id, created_at) VALUES (?, ?, ?)`,
          args: [itemId, user.id, Date.now()],
        });
        voted = true;
      }

      const counts = await recalculateCounts(itemId);
      return res.json({
        success: true,
        itemId,
        voted,
        voteCount: counts.voteCount,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not update vote.' });
    }
  });

  // ------------------------------------------------------------------
  // AUTH REQUIRED: Follow / Subscribe Toggle
  // ------------------------------------------------------------------
  app.post('/api/roadmap/items/:id/follow', requireAuth, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const user = req.authUser!;
      const itemId = sanitizeText(req.params.id, 100);
      const itemRes = await db.execute({
        sql: `SELECT id FROM roadmap_items WHERE id = ? LIMIT 1`,
        args: [itemId],
      });
      if (itemRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Roadmap item not found.' });
      }
      const existing = await db.execute({
        sql: `SELECT 1 FROM roadmap_follows WHERE item_id = ? AND user_id = ? LIMIT 1`,
        args: [itemId, user.id],
      });
      let following = false;
      if (existing.rows.length > 0) {
        await db.execute({
          sql: `DELETE FROM roadmap_follows WHERE item_id = ? AND user_id = ?`,
          args: [itemId, user.id],
        });
        following = false;
      } else {
        await db.execute({
          sql: `INSERT OR IGNORE INTO roadmap_follows (item_id, user_id, created_at) VALUES (?, ?, ?)`,
          args: [itemId, user.id, Date.now()],
        });
        following = true;
      }
      return res.json({ success: true, itemId, following });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not update follow status.' });
    }
  });

  // ------------------------------------------------------------------
  // AUTH REQUIRED: Add Comment (Official/Update restricted to Admins)
  // ------------------------------------------------------------------
  app.post('/api/roadmap/items/:id/comments', requireAuth, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const user = req.authUser!;
      if (!checkRateLimit(`cmt:${user.id}`, 20, 5 * 60 * 1000)) {
        return res.status(429).json({
          success: false,
          error: 'Please wait a moment before posting another comment.',
        });
      }

      const itemId = sanitizeText(req.params.id, 100);
      const body = sanitizeText(req.body?.body, 2000);
      if (body.length < 2) {
        return res.status(400).json({ success: false, error: 'Comment cannot be empty.' });
      }

      const itemRes = await db.execute({
        sql: `SELECT id FROM roadmap_items WHERE id = ? LIMIT 1`,
        args: [itemId],
      });
      if (itemRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Roadmap item not found.' });
      }

      const isAdmin = user.role === 'admin';
      const isOfficial = isAdmin && Boolean(req.body?.isOfficial);
      const isUpdate = isAdmin && Boolean(req.body?.isUpdate);
      const id = `cmt-${crypto.randomUUID()}`;
      const now = Date.now();
      const authorName = isOfficial
        ? `${sanitizeText(user.displayName || 'BufferPlus Team', 40)} (BufferPlus)`
        : sanitizeText(user.displayName || 'Member', 60) || 'Member';

      await db.execute({
        sql: `INSERT INTO roadmap_comments
              (id, item_id, user_id, author_display_name, is_official, is_update, body, is_hidden, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        args: [id, itemId, user.id, authorName, isOfficial ? 1 : 0, isUpdate ? 1 : 0, body, now, now],
      });

      if (isUpdate || isOfficial) {
        await db.execute({
          sql: `UPDATE roadmap_items SET has_recent_update = 1, updated_at = ? WHERE id = ?`,
          args: [now, itemId],
        });
      } else {
        await db.execute({
          sql: `UPDATE roadmap_items SET updated_at = ? WHERE id = ?`,
          args: [now, itemId],
        });
      }
      const counts = await recalculateCounts(itemId);

      return res.status(201).json({
        success: true,
        comment: {
          id,
          itemId,
          authorDisplayName: authorName,
          isOfficial,
          isUpdate,
          body,
          isHidden: false,
          createdAt: now,
          updatedAt: now,
        },
        commentCount: counts.commentCount,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not post comment.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN ONLY: Create Roadmap Item
  // ------------------------------------------------------------------
  app.post('/api/admin/roadmap/items', requireAdmin, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const admin = req.authUser!;
      const title = sanitizeText(req.body?.title, 120);
      const description = sanitizeText(req.body?.description, 3000);
      const category = mapCategory(req.body?.category);
      const status: RoadmapColumnStatus = isValidStatus(req.body?.status)
        ? req.body.status
        : 'exploring';
      const kind: RoadmapItemKind = req.body?.kind === 'suggestion' ? 'suggestion' : 'roadmap';
      const isPublished = req.body?.isPublished === false ? 0 : 1;
      const isPinned = req.body?.isPinned ? 1 : 0;

      if (title.length < 3 || description.length < 5) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid title and description.',
        });
      }

      const id = `rm-${crypto.randomUUID().slice(0, 12)}`;
      const slug = await generateUniqueSlug('roadmap_items', title);
      const now = Date.now();
      const releasedAt = status === 'released' ? now : null;

      await db.execute({
        sql: `INSERT INTO roadmap_items
              (id, slug, kind, title, description, category, status, is_published, is_pinned,
               author_user_id, author_display_name, moderation_status, sort_order, vote_count,
               comment_count, has_recent_update, released_at, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BufferPlus Team', 'visible', 0, 0, 0, 0, ?, ?, ?)`,
        args: [id, slug, kind, title, description, category, status, isPublished, isPinned, admin.id, releasedAt, now, now],
      });

      await db.execute({
        sql: `INSERT INTO roadmap_status_history
              (id, item_id, from_status, to_status, changed_by_user_id, changed_by_name, note, created_at)
              VALUES (?, ?, NULL, ?, ?, ?, 'Created by administrator.', ?)`,
        args: [`hist-${crypto.randomUUID()}`, id, status, admin.id, admin.displayName || 'Admin', now],
      });

      await writeAuditLog({
        actorUserId: admin.id,
        action: 'roadmap.create',
        targetUserId: id,
        details: { title, status, kind, isPublished: Boolean(isPublished) },
      });

      const created = await db.execute({ sql: `SELECT * FROM roadmap_items WHERE id = ? LIMIT 1`, args: [id] });
      return res.status(201).json({
        success: true,
        item: formatRoadmapRow(created.rows[0], new Set(), new Set()),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not create roadmap item.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN ONLY: Update / Move / Promote / Moderate Roadmap Item
  // ------------------------------------------------------------------
  app.patch('/api/admin/roadmap/items/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const admin = req.authUser!;
      const itemId = sanitizeText(req.params.id, 100);
      const existingRes = await db.execute({
        sql: `SELECT * FROM roadmap_items WHERE id = ? LIMIT 1`,
        args: [itemId],
      });
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Roadmap item not found.' });
      }
      const prev = existingRes.rows[0];
      const prevStatus = String(prev.status) as RoadmapColumnStatus;

      const title = req.body?.title !== undefined ? sanitizeText(req.body.title, 120) : String(prev.title);
      const description =
        req.body?.description !== undefined ? sanitizeText(req.body.description, 3000) : String(prev.description);
      const category =
        req.body?.category !== undefined ? mapCategory(req.body.category) : mapCategory(prev.category);
      const status: RoadmapColumnStatus =
        req.body?.status !== undefined && isValidStatus(req.body.status) ? req.body.status : prevStatus;
      const kind: RoadmapItemKind =
        req.body?.kind === 'roadmap' || req.body?.kind === 'suggestion'
          ? req.body.kind
          : (String(prev.kind) as RoadmapItemKind);
      const isPublished =
        req.body?.isPublished !== undefined ? (req.body.isPublished ? 1 : 0) : Number(prev.is_published);
      const isPinned = req.body?.isPinned !== undefined ? (req.body.isPinned ? 1 : 0) : Number(prev.is_pinned);
      const moderationStatus: RoadmapModerationStatus =
        req.body?.moderationStatus === 'hidden' ||
        req.body?.moderationStatus === 'flagged' ||
        req.body?.moderationStatus === 'visible'
          ? req.body.moderationStatus
          : (String(prev.moderation_status || 'visible') as RoadmapModerationStatus);
      const sortOrder =
        req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))
          ? Math.round(Number(req.body.sortOrder))
          : Number(prev.sort_order || 0);
      const hasRecentUpdate =
        req.body?.hasRecentUpdate !== undefined
          ? req.body.hasRecentUpdate
            ? 1
            : 0
          : status !== prevStatus
          ? 1
          : Number(prev.has_recent_update || 0);

      const now = Date.now();
      const releasedAt =
        status === 'released'
          ? prev.released_at
            ? Number(prev.released_at)
            : now
          : prevStatus === 'released'
          ? null
          : prev.released_at
          ? Number(prev.released_at)
          : null;

      await db.execute({
        sql: `UPDATE roadmap_items
              SET title = ?, description = ?, category = ?, status = ?, kind = ?,
                  is_published = ?, is_pinned = ?, moderation_status = ?, sort_order = ?,
                  has_recent_update = ?, released_at = ?, updated_at = ?
              WHERE id = ?`,
        args: [
          title,
          description,
          category,
          status,
          kind,
          isPublished,
          isPinned,
          moderationStatus,
          sortOrder,
          hasRecentUpdate,
          releasedAt,
          now,
          itemId,
        ],
      });

      if (status !== prevStatus || kind !== String(prev.kind)) {
        const note = sanitizeText(
          req.body?.statusNote ||
            (kind !== String(prev.kind) && kind === 'roadmap'
              ? `Promoted to official roadmap (${status}).`
              : `Moved from ${prevStatus} to ${status}.`),
          300
        );
        await db.execute({
          sql: `INSERT INTO roadmap_status_history
                (id, item_id, from_status, to_status, changed_by_user_id, changed_by_name, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [`hist-${crypto.randomUUID()}`, itemId, prevStatus, status, admin.id, admin.displayName || 'Admin', note, now],
        });
      }

      await writeAuditLog({
        actorUserId: admin.id,
        action: 'roadmap.update',
        targetUserId: itemId,
        details: { prevStatus, status, kind, isPublished: Boolean(isPublished), moderationStatus },
      });

      const updated = await db.execute({ sql: `SELECT * FROM roadmap_items WHERE id = ? LIMIT 1`, args: [itemId] });
      const { votedSet, followedSet } = await getUserInteractionSets(admin.id);
      return res.json({
        success: true,
        item: formatRoadmapRow(updated.rows[0], votedSet, followedSet),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not update roadmap item.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN ONLY: Delete Roadmap Item
  // ------------------------------------------------------------------
  app.delete('/api/admin/roadmap/items/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const admin = req.authUser!;
      const itemId = sanitizeText(req.params.id, 100);
      await db.execute({ sql: `DELETE FROM roadmap_items WHERE id = ?`, args: [itemId] });
      await writeAuditLog({
        actorUserId: admin.id,
        action: 'roadmap.delete',
        targetUserId: itemId,
      });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not delete roadmap item.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN ONLY: Merge Duplicate Suggestion into Target Item
  // ------------------------------------------------------------------
  app.post('/api/admin/roadmap/items/:id/merge', requireAdmin, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const admin = req.authUser!;
      const sourceId = sanitizeText(req.params.id, 100);
      const targetId = sanitizeText(req.body?.targetItemId, 100);
      if (!targetId || sourceId === targetId) {
        return res.status(400).json({ success: false, error: 'Select a different target item to merge into.' });
      }
      const [srcRes, tgtRes] = await Promise.all([
        db.execute({ sql: `SELECT id, title FROM roadmap_items WHERE id = ? LIMIT 1`, args: [sourceId] }),
        db.execute({ sql: `SELECT id, title FROM roadmap_items WHERE id = ? LIMIT 1`, args: [targetId] }),
      ]);
      if (srcRes.rows.length === 0 || tgtRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Source or target roadmap item not found.' });
      }
      const now = Date.now();
      // Transfer unique votes & follows without duplicating
      await db.execute({
        sql: `INSERT OR IGNORE INTO roadmap_votes (item_id, user_id, created_at)
              SELECT ?, user_id, created_at FROM roadmap_votes WHERE item_id = ?`,
        args: [targetId, sourceId],
      });
      await db.execute({
        sql: `INSERT OR IGNORE INTO roadmap_follows (item_id, user_id, created_at)
              SELECT ?, user_id, created_at FROM roadmap_follows WHERE item_id = ?`,
        args: [targetId, sourceId],
      });
      await db.execute({
        sql: `UPDATE roadmap_items SET merged_into_id = ?, moderation_status = 'hidden', updated_at = ? WHERE id = ?`,
        args: [targetId, now, sourceId],
      });
      await db.execute({
        sql: `INSERT INTO roadmap_comments
              (id, item_id, user_id, author_display_name, is_official, is_update, body, is_hidden, created_at, updated_at)
              VALUES (?, ?, ?, 'BufferPlus Team', 1, 1, ?, 0, ?, ?)`,
        args: [
          `cmt-${crypto.randomUUID()}`,
          targetId,
          admin.id,
          `Merged duplicate suggestion "${String(srcRes.rows[0].title)}" into this item.`,
          now,
          now,
        ],
      });
      await recalculateCounts(targetId);
      await writeAuditLog({
        actorUserId: admin.id,
        action: 'roadmap.merge',
        targetUserId: targetId,
        details: { mergedSourceId: sourceId },
      });
      return res.json({ success: true, mergedIntoId: targetId });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not merge duplicate item.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN ONLY: Moderate Comment (hide/show)
  // ------------------------------------------------------------------
  app.post(
    '/api/admin/roadmap/items/:id/comments/:commentId/moderate',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        await initRoadmapSchema();
        const db = getDb();
        const itemId = sanitizeText(req.params.id, 100);
        const commentId = sanitizeText(req.params.commentId, 100);
        const isHidden = req.body?.isHidden ? 1 : 0;
        await db.execute({
          sql: `UPDATE roadmap_comments SET is_hidden = ?, updated_at = ? WHERE id = ? AND item_id = ?`,
          args: [isHidden, Date.now(), commentId, itemId],
        });
        const counts = await recalculateCounts(itemId);
        return res.json({ success: true, isHidden: Boolean(isHidden), commentCount: counts.commentCount });
      } catch {
        return res.status(500).json({ success: false, error: 'Could not moderate comment.' });
      }
    }
  );

  // ------------------------------------------------------------------
  // ADMIN ONLY: What's New Changelog CRUD
  // ------------------------------------------------------------------
  app.post('/api/admin/roadmap/changelog', requireAdmin, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const admin = req.authUser!;
      const title = sanitizeText(req.body?.title, 120);
      const description = sanitizeText(req.body?.description, 4000);
      const category = mapCategory(req.body?.category);
      const roadmapItemId = req.body?.roadmapItemId ? sanitizeText(req.body.roadmapItemId, 100) : null;
      const imageUrl = sanitizeText(req.body?.imageUrl, 500);
      const published = req.body?.published === false ? 0 : 1;
      const releaseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.releaseDate || ''))
        ? String(req.body.releaseDate)
        : new Date().toISOString().slice(0, 10);

      if (title.length < 3 || description.length < 10) {
        return res.status(400).json({ success: false, error: 'Please provide a title and description.' });
      }
      if (!isValidImageUrl(imageUrl)) {
        return res.status(400).json({
          success: false,
          error: 'Image URL must use HTTPS or a local /assets/ path.',
        });
      }

      const id = `cl-${crypto.randomUUID().slice(0, 12)}`;
      const slug = await generateUniqueSlug('changelog_entries', title);
      const now = Date.now();

      await db.execute({
        sql: `INSERT INTO changelog_entries
              (id, slug, title, description, category, roadmap_item_id, image_url, published, release_date, created_by_user_id, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          slug,
          title,
          description,
          category,
          roadmapItemId || null,
          imageUrl || null,
          published,
          releaseDate,
          admin.id,
          now,
          now,
        ],
      });

      await writeAuditLog({
        actorUserId: admin.id,
        action: 'changelog.create',
        targetUserId: id,
        details: { title, published: Boolean(published), roadmapItemId },
      });

      return res.status(201).json({
        success: true,
        entry: {
          id,
          slug,
          title,
          description,
          category,
          roadmapItemId,
          imageUrl: imageUrl || null,
          published: Boolean(published),
          releaseDate,
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not publish What\'s New entry.' });
    }
  });

  app.delete('/api/admin/roadmap/changelog/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await initRoadmapSchema();
      const db = getDb();
      const id = sanitizeText(req.params.id, 100);
      await db.execute({ sql: `DELETE FROM changelog_entries WHERE id = ?`, args: [id] });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not delete changelog entry.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN ONLY: Connected Social Accounts Privacy Policy Check & Audit
  // ------------------------------------------------------------------
  app.get('/api/admin/connected-accounts-privacy-audit', requireAdmin, async (req: Request, res: Response) => {
    try {
      const db = getDb();
      const admin = req.authUser!;
      let totalUsersWithBuffer = 0;
      let totalOrgConnections = 0;

      try {
        const uRes = await db.execute({
          sql: `SELECT COUNT(*) AS cnt FROM users WHERE buffer_token_enc IS NOT NULL AND buffer_token_enc != ''`,
        });
        totalUsersWithBuffer = Number(uRes.rows[0]?.cnt || 0);
      } catch {
        // ignore if column unavailable
      }
      try {
        const cRes = await db.execute({
          sql: `SELECT COUNT(*) AS cnt FROM organization_buffer_connections`,
        });
        totalOrgConnections = Number(cRes.rows[0]?.cnt || 0);
      } catch {
        // ignore if table unavailable
      }

      await writeAuditLog({
        actorUserId: admin.id,
        action: 'admin.connected_accounts_privacy_check',
        details: { policyVersion: LEGAL_POLICY_VERSION, coverageConfirmed: false },
      });

      return res.json({
        success: true,
        policyVersion: LEGAL_POLICY_VERSION,
        policyStatus: 'draft_for_review',
        policyCoverageConfirmed: false,
        gapSummary:
          'Current Privacy Policy and Terms (2026-12-20-draft-v1) are still in draft status with placeholder operator details and describe organization-level role visibility rather than platform-wide admin access to individual users’ connected social handles. Individual account handles are therefore restricted and NOT exposed until legal policies are finalized and explicitly disclose that access.',
        aggregateCountsOnly: {
          usersWithEncryptedBufferToken: totalUsersWithBuffer,
          organizationBufferConnections: totalOrgConnections,
        },
        accounts: [],
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not inspect privacy policy coverage.' });
    }
  });
}
