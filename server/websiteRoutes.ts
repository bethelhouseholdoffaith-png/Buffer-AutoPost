import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import multer from 'multer';
import { getClientIp, requireAdmin, requireAuth } from './authRoutes.js';
import { getDb, initDatabase, recordAuditLog } from './db.js';
import { DEFAULT_SITE_SETTINGS, DEFAULT_WEBSITE_PAGES } from './defaultSiteContent.js';
import {
  ALLOWED_PAGE_SLUGS,
  isValidPageSlug,
  sanitizePlainText,
  sanitizeSiteSettings,
  sanitizeWebsitePageContent,
} from './sanitize.js';
import type { WebsitePageContent, WebsitePageSlug } from '../src/types/platform.js';

const ASSET_MAX_BYTES = 1024 * 1024; // 1 MB Turso BLOB limit
const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ASSET_MAX_BYTES },
});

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

// Simple in-memory sliding window rate limiter for public contact form
const contactRateMap = new Map<string, number[]>();
function allowContactSubmit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxReqs = 6;
  const recent = (contactRateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= maxReqs) return false;
  recent.push(now);
  contactRateMap.set(ip, recent);
  return true;
}

let websiteInitPromise: Promise<void> | null = null;

export async function initWebsiteSchema(): Promise<void> {
  if (websiteInitPromise) return websiteInitPromise;

  websiteInitPromise = (async () => {
    await initDatabase();
    const db = getDb();
    await db.executeMultiple(`
      CREATE TABLE IF NOT EXISTS website_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        draft_json TEXT NOT NULL,
        published_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        published_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS website_pages (
        slug TEXT PRIMARY KEY,
        draft_json TEXT NOT NULL,
        published_json TEXT NOT NULL,
        current_version INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL,
        published_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS website_versions (
        id TEXT PRIMARY KEY,
        page_slug TEXT NOT NULL,
        version_number INTEGER NOT NULL,
        content_json TEXT NOT NULL,
        summary TEXT,
        published_by_user_id TEXT,
        published_by_email TEXT,
        published_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_website_versions_slug
        ON website_versions(page_slug, version_number DESC);

      CREATE TABLE IF NOT EXISTS website_assets (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        data_blob BLOB NOT NULL,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by_user_id TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contact_submissions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        company TEXT,
        message TEXT NOT NULL,
        ip_address TEXT,
        created_at INTEGER NOT NULL
      );
    `);

    const now = Date.now();
    await db.execute({
      sql: `INSERT OR IGNORE INTO website_settings (id, draft_json, published_json, updated_at, published_at)
            VALUES (1, ?, ?, ?, ?)`,
      args: [
        JSON.stringify(DEFAULT_SITE_SETTINGS),
        JSON.stringify(DEFAULT_SITE_SETTINGS),
        now,
        now,
      ],
    });

    for (const slug of ALLOWED_PAGE_SLUGS) {
      const defPage = DEFAULT_WEBSITE_PAGES[slug];
      const existing = await db.execute({
        sql: `SELECT slug FROM website_pages WHERE slug = ? LIMIT 1`,
        args: [slug],
      });
      if (existing.rows.length === 0) {
        const json = JSON.stringify(defPage);
        await db.execute({
          sql: `INSERT INTO website_pages (slug, draft_json, published_json, current_version, updated_at, published_at)
                VALUES (?, ?, ?, 1, ?, ?)`,
          args: [slug, json, json, now, now],
        });
        await db.execute({
          sql: `INSERT INTO website_versions (id, page_slug, version_number, content_json, summary, published_by_user_id, published_by_email, published_at)
                VALUES (?, ?, 1, ?, 'Initial default page', NULL, 'system', ?)`,
          args: [crypto.randomUUID(), slug, json, now],
        });
      }
    }
  })();

  return websiteInitPromise;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    if (typeof raw !== 'string') return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function registerWebsiteRoutes(app: Express) {
  // ==========================================
  // PUBLIC READ-ONLY ROUTES (Published ONLY)
  // ==========================================

  app.get('/api/public/website-nav', async (_req, res) => {
    try {
      await initWebsiteSchema();
      const db = getDb();
      const rowRes = await db.execute({
        sql: `SELECT published_json, published_at FROM website_settings WHERE id = 1 LIMIT 1`,
        args: [],
      });
      const published = rowRes.rows[0]
        ? sanitizeSiteSettings(
            safeParseJson(rowRes.rows[0].published_json, DEFAULT_SITE_SETTINGS),
            DEFAULT_SITE_SETTINGS
          )
        : DEFAULT_SITE_SETTINGS;
      return res.json({
        success: true,
        settings: published,
        publishedAt: Number(rowRes.rows[0]?.published_at || Date.now()),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load website navigation.' });
    }
  });

  app.get('/api/public/website/:slug', async (req, res) => {
    try {
      await initWebsiteSchema();
      const slug = String(req.params.slug || '').trim().toLowerCase();
      if (!isValidPageSlug(slug)) {
        return res.status(404).json({ success: false, error: 'Website page not found.' });
      }
      const db = getDb();
      const [pageRes, settingsRes] = await Promise.all([
        db.execute({
          sql: `SELECT published_json, current_version, published_at FROM website_pages WHERE slug = ? LIMIT 1`,
          args: [slug],
        }),
        db.execute({
          sql: `SELECT published_json FROM website_settings WHERE id = 1 LIMIT 1`,
          args: [],
        }),
      ]);

      const fallbackPage = DEFAULT_WEBSITE_PAGES[slug];
      const page = pageRes.rows[0]
        ? sanitizeWebsitePageContent(
            slug,
            safeParseJson(pageRes.rows[0].published_json, fallbackPage),
            fallbackPage
          )
        : fallbackPage;
      const settings = settingsRes.rows[0]
        ? sanitizeSiteSettings(
            safeParseJson(settingsRes.rows[0].published_json, DEFAULT_SITE_SETTINGS),
            DEFAULT_SITE_SETTINGS
          )
        : DEFAULT_SITE_SETTINGS;

      return res.json({
        success: true,
        page,
        settings,
        version: Number(pageRes.rows[0]?.current_version || 1),
        publishedAt: Number(pageRes.rows[0]?.published_at || Date.now()),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load website page.' });
    }
  });

  app.get('/api/public/website/assets/:id', async (req, res) => {
    try {
      await initWebsiteSchema();
      const assetId = String(req.params.id || '').trim();
      if (!assetId) return res.status(404).end();
      const db = getDb();
      const result = await db.execute({
        sql: `SELECT mime_type, data_blob, sha256, size_bytes FROM website_assets WHERE id = ? LIMIT 1`,
        args: [assetId],
      });
      if (result.rows.length === 0) return res.status(404).json({ error: 'Asset not found.' });
      const row = result.rows[0];
      const raw = row.data_blob;
      const bytes =
        raw instanceof Uint8Array
          ? raw
          : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : Buffer.isBuffer(raw)
          ? new Uint8Array(raw)
          : null;
      if (!bytes) return res.status(404).end();

      const etag = `"${String(row.sha256)}"`;
      if (String(req.headers['if-none-match'] || '').trim() === etag) {
        return res.status(304).end();
      }
      res.setHeader('Content-Type', String(row.mime_type));
      res.setHeader('Content-Length', String(bytes.byteLength));
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(Buffer.from(bytes));
    } catch {
      return res.status(500).end();
    }
  });

  // Public contact form (validated + rate-limited + saved to Turso)
  app.post('/api/public/contact', async (req, res) => {
    try {
      await initWebsiteSchema();
      const ip = getClientIp(req);
      if (!allowContactSubmit(ip)) {
        return res.status(429).json({
          success: false,
          error: 'Too many messages sent recently. Please wait a few minutes and try again.',
        });
      }

      const name = sanitizePlainText(req.body?.name, 100);
      const email = sanitizePlainText(req.body?.email, 160).toLowerCase();
      const company = sanitizePlainText(req.body?.company, 120);
      const message = sanitizePlainText(req.body?.message, 2500);

      if (!name || name.length < 2) {
        return res.status(400).json({ success: false, error: 'Please enter your name.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
      }
      if (!message || message.length < 10) {
        return res.status(400).json({
          success: false,
          error: 'Please include a short message (at least 10 characters).',
        });
      }

      const db = getDb();
      const id = crypto.randomUUID();
      await db.execute({
        sql: `INSERT INTO contact_submissions (id, name, email, company, message, ip_address, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [id, name, email, company || null, message, ip.slice(0, 64), Date.now()],
      });

      return res.status(201).json({
        success: true,
        id,
        message: 'Your message has been received. Thank you for reaching out.',
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not save your message right now. Please try again later.',
      });
    }
  });

  // ==========================================
  // ADMIN WEBSITE BUILDER ROUTES (Admin ONLY)
  // ==========================================

  app.get('/api/admin/website/pages', requireAuth, requireAdmin, async (_req, res) => {
    try {
      await initWebsiteSchema();
      const db = getDb();
      const [pagesRes, settingsRes, assetsRes, messagesRes] = await Promise.all([
        db.execute({
          sql: `SELECT slug, draft_json, published_json, current_version, updated_at, published_at FROM website_pages`,
          args: [],
        }),
        db.execute({
          sql: `SELECT draft_json, published_json, updated_at, published_at FROM website_settings WHERE id = 1 LIMIT 1`,
          args: [],
        }),
        db.execute({
          sql: `SELECT id, filename, mime_type, size_bytes, created_at FROM website_assets ORDER BY created_at DESC LIMIT 60`,
          args: [],
        }),
        db.execute({
          sql: `SELECT id, name, email, company, message, created_at FROM contact_submissions ORDER BY created_at DESC LIMIT 50`,
          args: [],
        }),
      ]);

      const pages: Record<string, { draft: WebsitePageContent; published: WebsitePageContent; version: number; hasUnpublishedChanges: boolean; updatedAt: number; publishedAt: number }> = {};
      for (const row of pagesRes.rows) {
        const slug = String(row.slug) as WebsitePageSlug;
        if (!isValidPageSlug(slug)) continue;
        const fallback = DEFAULT_WEBSITE_PAGES[slug];
        const draftRaw = String(row.draft_json);
        const pubRaw = String(row.published_json);
        pages[slug] = {
          draft: sanitizeWebsitePageContent(slug, safeParseJson(draftRaw, fallback), fallback),
          published: sanitizeWebsitePageContent(slug, safeParseJson(pubRaw, fallback), fallback),
          version: Number(row.current_version || 1),
          hasUnpublishedChanges: draftRaw !== pubRaw,
          updatedAt: Number(row.updated_at),
          publishedAt: Number(row.published_at),
        };
      }

      const settingsRow = settingsRes.rows[0];
      const settingsDraft = settingsRow
        ? sanitizeSiteSettings(safeParseJson(settingsRow.draft_json, DEFAULT_SITE_SETTINGS), DEFAULT_SITE_SETTINGS)
        : DEFAULT_SITE_SETTINGS;
      const settingsPublished = settingsRow
        ? sanitizeSiteSettings(safeParseJson(settingsRow.published_json, DEFAULT_SITE_SETTINGS), DEFAULT_SITE_SETTINGS)
        : DEFAULT_SITE_SETTINGS;

      const assets = assetsRes.rows.map((r) => ({
        id: String(r.id),
        filename: String(r.filename),
        mimeType: String(r.mime_type),
        sizeBytes: Number(r.size_bytes),
        url: `/api/public/website/assets/${encodeURIComponent(String(r.id))}`,
        createdAt: Number(r.created_at),
      }));

      const messages = messagesRes.rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        email: String(r.email),
        company: r.company ? String(r.company) : '',
        message: String(r.message),
        createdAt: Number(r.created_at),
      }));

      return res.json({
        success: true,
        pages,
        settings: {
          draft: settingsDraft,
          published: settingsPublished,
          hasUnpublishedChanges:
            Boolean(settingsRow) && String(settingsRow.draft_json) !== String(settingsRow.published_json),
        },
        assets,
        contactSubmissions: messages,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to load website editor data.' });
    }
  });

  app.put('/api/admin/website/pages/:slug/draft', requireAuth, requireAdmin, async (req, res) => {
    try {
      await initWebsiteSchema();
      const slug = String(req.params.slug || '').trim().toLowerCase();
      if (!isValidPageSlug(slug)) {
        return res.status(400).json({ success: false, error: 'Invalid page slug.' });
      }
      const fallback = DEFAULT_WEBSITE_PAGES[slug];
      const sanitized = sanitizeWebsitePageContent(slug, req.body?.page || req.body, fallback);
      const db = getDb();
      const now = Date.now();

      await db.execute({
        sql: `UPDATE website_pages SET draft_json = ?, updated_at = ? WHERE slug = ?`,
        args: [JSON.stringify(sanitized), now, slug],
      });

      return res.json({ success: true, page: sanitized, updatedAt: now });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to save draft.' });
    }
  });

  app.post('/api/admin/website/pages/:slug/publish', requireAuth, requireAdmin, async (req, res) => {
    try {
      await initWebsiteSchema();
      const slug = String(req.params.slug || '').trim().toLowerCase();
      if (!isValidPageSlug(slug)) {
        return res.status(400).json({ success: false, error: 'Invalid page slug.' });
      }
      const db = getDb();
      const existing = await db.execute({
        sql: `SELECT draft_json, current_version FROM website_pages WHERE slug = ? LIMIT 1`,
        args: [slug],
      });
      if (existing.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Page not found.' });
      }

      const fallback = DEFAULT_WEBSITE_PAGES[slug];
      const source = req.body?.page
        ? sanitizeWebsitePageContent(slug, req.body.page, fallback)
        : sanitizeWebsitePageContent(
            slug,
            safeParseJson(existing.rows[0].draft_json, fallback),
            fallback
          );

      const nextVersion = Number(existing.rows[0].current_version || 0) + 1;
      const summary = sanitizePlainText(req.body?.summary || `Published version ${nextVersion}`, 160);
      const now = Date.now();
      const json = JSON.stringify(source);

      await db.execute({
        sql: `UPDATE website_pages
              SET draft_json = ?, published_json = ?, current_version = ?, updated_at = ?, published_at = ?
              WHERE slug = ?`,
        args: [json, json, nextVersion, now, now, slug],
      });

      await db.execute({
        sql: `INSERT INTO website_versions
              (id, page_slug, version_number, content_json, summary, published_by_user_id, published_by_email, published_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          crypto.randomUUID(),
          slug,
          nextVersion,
          json,
          summary,
          req.authUser!.id,
          req.authUser!.email,
          now,
        ],
      });

      await recordAuditLog({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'website.page_published',
        details: { slug, version: nextVersion, summary },
        ipAddress: getClientIp(req),
      });

      return res.json({
        success: true,
        page: source,
        version: nextVersion,
        publishedAt: now,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to publish page.' });
    }
  });

  app.get('/api/admin/website/pages/:slug/versions', requireAuth, requireAdmin, async (req, res) => {
    try {
      await initWebsiteSchema();
      const slug = String(req.params.slug || '').trim().toLowerCase();
      if (!isValidPageSlug(slug)) {
        return res.status(400).json({ success: false, error: 'Invalid page slug.' });
      }
      const db = getDb();
      const result = await db.execute({
        sql: `SELECT id, page_slug, version_number, summary, published_by_email, published_at
              FROM website_versions
              WHERE page_slug = ?
              ORDER BY version_number DESC
              LIMIT 40`,
        args: [slug],
      });

      return res.json({
        success: true,
        versions: result.rows.map((r) => ({
          id: String(r.id),
          pageSlug: String(r.page_slug) as WebsitePageSlug,
          versionNumber: Number(r.version_number),
          status: 'published' as const,
          summary: String(r.summary || ''),
          publishedByEmail: r.published_by_email ? String(r.published_by_email) : null,
          publishedAt: Number(r.published_at),
        })),
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to load version history.' });
    }
  });

  app.post(
    '/api/admin/website/pages/:slug/restore/:versionId',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      try {
        await initWebsiteSchema();
        const slug = String(req.params.slug || '').trim().toLowerCase();
        const versionId = String(req.params.versionId || '').trim();
        if (!isValidPageSlug(slug) || !versionId) {
          return res.status(400).json({ success: false, error: 'Invalid restore parameters.' });
        }

        const db = getDb();
        const vRes = await db.execute({
          sql: `SELECT content_json, version_number FROM website_versions WHERE id = ? AND page_slug = ? LIMIT 1`,
          args: [versionId, slug],
        });
        if (vRes.rows.length === 0) {
          return res.status(404).json({ success: false, error: 'Version not found.' });
        }

        const fallback = DEFAULT_WEBSITE_PAGES[slug];
        const restored = sanitizeWebsitePageContent(
          slug,
          safeParseJson(vRes.rows[0].content_json, fallback),
          fallback
        );
        const restoredFromNum = Number(vRes.rows[0].version_number);
        const pageRes = await db.execute({
          sql: `SELECT current_version FROM website_pages WHERE slug = ? LIMIT 1`,
          args: [slug],
        });
        const nextVersion = Number(pageRes.rows[0]?.current_version || 0) + 1;
        const now = Date.now();
        const json = JSON.stringify(restored);

        // Save restored snapshot as both draft and published (preserving full immutable history)
        await db.execute({
          sql: `UPDATE website_pages
                SET draft_json = ?, published_json = ?, current_version = ?, updated_at = ?, published_at = ?
                WHERE slug = ?`,
          args: [json, json, nextVersion, now, now, slug],
        });

        await db.execute({
          sql: `INSERT INTO website_versions
                (id, page_slug, version_number, content_json, summary, published_by_user_id, published_by_email, published_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            crypto.randomUUID(),
            slug,
            nextVersion,
            json,
            `Restored from version ${restoredFromNum}`,
            req.authUser!.id,
            req.authUser!.email,
            now,
          ],
        });

        await recordAuditLog({
          actorUserId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          action: 'website.version_restored',
          details: { slug, restoredFromVersion: restoredFromNum, newVersion: nextVersion },
          ipAddress: getClientIp(req),
        });

        return res.json({
          success: true,
          page: restored,
          version: nextVersion,
          publishedAt: now,
        });
      } catch {
        return res.status(500).json({ success: false, error: 'Failed to restore version.' });
      }
    }
  );

  app.put('/api/admin/website/settings', requireAuth, requireAdmin, async (req, res) => {
    try {
      await initWebsiteSchema();
      const publishNow = Boolean(req.body?.publish);
      const sanitized = sanitizeSiteSettings(req.body?.settings || req.body, DEFAULT_SITE_SETTINGS);
      const json = JSON.stringify(sanitized);
      const now = Date.now();
      const db = getDb();

      if (publishNow) {
        await db.execute({
          sql: `UPDATE website_settings SET draft_json = ?, published_json = ?, updated_at = ?, published_at = ? WHERE id = 1`,
          args: [json, json, now, now],
        });
        await recordAuditLog({
          actorUserId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          action: 'website.settings_published',
          ipAddress: getClientIp(req),
        });
      } else {
        await db.execute({
          sql: `UPDATE website_settings SET draft_json = ?, updated_at = ? WHERE id = 1`,
          args: [json, now],
        });
      }

      return res.json({ success: true, settings: sanitized, published: publishNow });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to save website settings.' });
    }
  });

  app.post('/api/admin/website/assets', requireAuth, requireAdmin, (req: Request, res: Response) => {
    assetUpload.single('image')(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            success: false,
            error: 'Image must be 1 MB or smaller.',
          });
        }
        return res.status(400).json({ success: false, error: uploadErr.message || 'Upload failed.' });
      }
      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        return res.status(400).json({ success: false, error: 'No image file provided.' });
      }
      const mimeType = detectImageMime(req.file.buffer);
      if (!mimeType) {
        return res.status(415).json({
          success: false,
          error: 'Only PNG, JPEG, and WebP images are supported.',
        });
      }

      try {
        await initWebsiteSchema();
        const id = crypto.randomUUID();
        const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
        const filename = sanitizePlainText(req.file.originalname || 'image', 80) || 'image';
        const now = Date.now();
        const db = getDb();

        await db.execute({
          sql: `INSERT INTO website_assets (id, filename, mime_type, data_blob, sha256, size_bytes, uploaded_by_user_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id,
            filename,
            mimeType,
            new Uint8Array(req.file.buffer),
            sha256,
            req.file.buffer.length,
            req.authUser!.id,
            now,
          ],
        });

        return res.status(201).json({
          success: true,
          asset: {
            id,
            filename,
            mimeType,
            sizeBytes: req.file.buffer.length,
            url: `/api/public/website/assets/${encodeURIComponent(id)}`,
            createdAt: now,
          },
        });
      } catch {
        return res.status(500).json({ success: false, error: 'Could not save uploaded image.' });
      }
    });
  });

  app.delete('/api/admin/website/assets/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      await initWebsiteSchema();
      const db = getDb();
      await db.execute({
        sql: `DELETE FROM website_assets WHERE id = ?`,
        args: [String(req.params.id || '')],
      });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to delete asset.' });
    }
  });
}
