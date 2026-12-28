import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import multer from 'multer';
import { getPublicAiStatus } from './aiProvider.js';
import { getClientIp, requireAdmin, requireAuth } from './authRoutes.js';
import {
  BILLING_PLANS,
  getBillingProviderStatus,
  getStripePriceIdForPlan,
  PLAN_COMPARISON_ROWS,
  PRICING_ORDER_NOTICE,
  PUBLIC_ROADMAP_ITEMS,
  VERIFIED_BUFFER_PLATFORMS,
  verifyStripeWebhookSignature,
} from './billingConfig.js';
import { getDb, initDatabase, recordAuditLog } from './db.js';
import { DEFAULT_SITE_SETTINGS, DEFAULT_WEBSITE_PAGES } from './defaultSiteContent.js';
import {
  ALLOWED_PAGE_SLUGS,
  isValidPageSlug,
  sanitizePlainText,
  sanitizeSiteSettings,
  sanitizeWebsitePageContent,
} from './sanitize.js';
import type {
  BillingInterval,
  BillingPlanId,
  ContactCategory,
  SuggestionCategory,
  WebsitePageContent,
  WebsitePageSlug,
} from '../src/types/platform.js';

const ASSET_MAX_BYTES = 1024 * 1024; // 1 MB Turso BLOB limit
const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ASSET_MAX_BYTES },
});

const ALLOWED_CONTACT_CATEGORIES = new Set<ContactCategory>([
  'general',
  'technical',
  'bug',
  'billing',
  'feature',
]);

const ALLOWED_SUGGESTION_CATEGORIES = new Set<SuggestionCategory>([
  'feature',
  'integration',
  'ai',
  'mobile',
  'ui',
  'other',
]);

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

// Sliding window rate limiters for public forms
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

const suggestionRateMap = new Map<string, number[]>();
function allowSuggestionSubmit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxReqs = 5;
  const recent = (suggestionRateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= maxReqs) return false;
  recent.push(now);
  suggestionRateMap.set(ip, recent);
  return true;
}

async function dispatchSupportEmailViaResend(params: {
  submissionId: string;
  name: string;
  email: string;
  subject: string;
  category: ContactCategory;
  company: string;
  message: string;
}): Promise<{ configured: boolean; delivered: boolean }> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const recipient = (process.env.SUPPORT_EMAIL_TO || '').trim();
  const mailFrom = (process.env.MAIL_FROM || '').trim() || 'BufferPlus <onboarding@resend.dev>';

  if (!resendKey || !recipient) {
    return { configured: false, delivered: false };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [recipient],
        reply_to: params.email,
        subject: `[BufferPlus ${params.category}] ${params.subject}`,
        text: [
          `Submission ID: ${params.submissionId}`,
          `Category: ${params.category}`,
          `From: ${params.name} <${params.email}>`,
          params.company ? `Organization: ${params.company}` : '',
          '',
          params.message,
        ]
          .filter(Boolean)
          .join('\n'),
      }),
    });
    return { configured: true, delivered: res.ok };
  } catch {
    return { configured: true, delivered: false };
  }
}

let websiteInitPromise: Promise<void> | null = null;

export function resetWebsiteInitForTests(): void {
  websiteInitPromise = null;
}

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

      CREATE TABLE IF NOT EXISTS website_suggestions (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        user_email TEXT,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        supporting_info TEXT,
        status TEXT NOT NULL DEFAULT 'received',
        ip_hash TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_website_suggestions_created
        ON website_suggestions(created_at DESC);

      CREATE TABLE IF NOT EXISTS billing_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        organization_id TEXT,
        provider TEXT NOT NULL,
        customer_id TEXT,
        subscription_id TEXT,
        plan_id TEXT NOT NULL,
        billing_interval TEXT NOT NULL DEFAULT 'monthly',
        status TEXT NOT NULL,
        trial_ends_at INTEGER,
        current_period_end INTEGER,
        cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_billing_subscriptions_user
        ON billing_subscriptions(user_id, updated_at DESC);
    `);

    const contactAlters = [
      `ALTER TABLE contact_submissions ADD COLUMN subject TEXT`,
      `ALTER TABLE contact_submissions ADD COLUMN category TEXT DEFAULT 'general'`,
      `ALTER TABLE contact_submissions ADD COLUMN user_id TEXT`,
      `ALTER TABLE contact_submissions ADD COLUMN email_delivered INTEGER NOT NULL DEFAULT 0`,
    ];
    for (const stmt of contactAlters) {
      try {
        await db.execute(stmt);
      } catch {
        // Column already exists
      }
    }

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

    // One-time safe migration updating untouched version-1 seed rows from AutoBuffer Studio -> BufferPlus
    const migRes = await db.execute({
      sql: `SELECT 1 FROM schema_migrations WHERE id = ? LIMIT 1`,
      args: ['2026_12_bufferplus_rebrand_v1'],
    });
    if (migRes.rows.length === 0) {
      const settingsRow = await db.execute({
        sql: `SELECT published_json, draft_json FROM website_settings WHERE id = 1 LIMIT 1`,
        args: [],
      });
      if (settingsRow.rows.length > 0) {
        const pub = safeParseJson<any>(settingsRow.rows[0].published_json, {});
        const draft = safeParseJson<any>(settingsRow.rows[0].draft_json, {});
        if (pub.brandName === 'AutoBuffer Studio' && draft.brandName === 'AutoBuffer Studio') {
          const settingsJson = JSON.stringify(DEFAULT_SITE_SETTINGS);
          await db.execute({
            sql: `UPDATE website_settings SET draft_json = ?, published_json = ?, updated_at = ?, published_at = ? WHERE id = 1`,
            args: [settingsJson, settingsJson, now, now],
          });
        }
      }

      for (const slug of ALLOWED_PAGE_SLUGS) {
        const rowRes = await db.execute({
          sql: `SELECT current_version, published_json FROM website_pages WHERE slug = ? LIMIT 1`,
          args: [slug],
        });
        const ver = Number(rowRes.rows[0]?.current_version || 1);
        const pubStr = String(rowRes.rows[0]?.published_json || '');
        if (ver === 1 && pubStr.includes('AutoBuffer Studio')) {
          const json = JSON.stringify(DEFAULT_WEBSITE_PAGES[slug]);
          await db.execute({
            sql: `UPDATE website_pages SET draft_json = ?, published_json = ?, updated_at = ?, published_at = ? WHERE slug = ?`,
            args: [json, json, now, now, slug],
          });
        }
      }

      await db.execute({
        sql: `INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`,
        args: ['2026_12_bufferplus_rebrand_v1', now],
      });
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

  app.get('/api/public/capabilities', async (_req, res) => {
    try {
      const aiStatus = await getPublicAiStatus({
        hasGeminiKey: false,
        hasOpenaiKey: false,
        hasDeepseekKey: false,
        userPreferredTitleProvider: 'auto',
      });
      const billingStatus = getBillingProviderStatus();

      return res.json({
        success: true,
        brand: {
          name: 'BufferPlus',
          tagline: 'Giving Buffer the tools it needs',
        },
        supportedPlatforms: VERIFIED_BUFFER_PLATFORMS,
        aiCapabilities: {
          cloudflareTextConfigured: aiStatus.textProvider.available,
          cloudflareTextModel: aiStatus.textProvider.model,
          videoUnderstandingProvider: 'Google Gemini',
          videoUnderstandingRequirement: 'Bring your own Gemini API key encrypted per user',
          titleStudioProviders: [
            {
              id: 'cloudflare',
              name: 'Cloudflare Workers AI',
              keySource: 'server-hosted',
              supportsVideoFiles: false,
              supportsTextTitles: true,
              notes: 'Server-hosted text generation and YouTube SEO Title Studio drafting.',
            },
            {
              id: 'gemini',
              name: 'Google Gemini',
              keySource: 'byok',
              supportsVideoFiles: true,
              supportsTextTitles: true,
              notes: 'Analyzes uploaded video files via Gemini Files API and generates SEO titles.',
            },
            {
              id: 'openai',
              name: 'OpenAI',
              keySource: 'byok',
              supportsVideoFiles: false,
              supportsTextTitles: true,
              notes: 'Bring-your-own API key for YouTube SEO Title Studio text drafting.',
            },
            {
              id: 'deepseek',
              name: 'DeepSeek',
              keySource: 'byok',
              supportsVideoFiles: false,
              supportsTextTitles: true,
              notes: 'Bring-your-own API key for YouTube SEO Title Studio text drafting.',
            },
          ],
        },
        mobile: (() => {
          const releaseUrl = (process.env.ANDROID_RELEASE_DOWNLOAD_URL || '').trim();
          const releaseVersion = (process.env.ANDROID_RELEASE_VERSION || '').trim();
          const releaseChannel = (process.env.ANDROID_RELEASE_CHANNEL || 'preview').trim().toLowerCase();
          const releasesPageUrl = (
            process.env.ANDROID_RELEASE_PAGE_URL ||
            process.env.GITHUB_RELEASES_URL ||
            ''
          ).trim();
          const hasValidReleaseUrl = /^https:\/\//i.test(releaseUrl);
          const hasValidPageUrl = /^https:\/\//i.test(releasesPageUrl);
          const androidAppStatus = hasValidReleaseUrl
            ? releaseChannel === 'production'
              ? 'available'
              : 'preview'
            : 'coming_soon';
          return {
            pwaLive: true,
            androidAppStatus,
            androidReleaseVersion: hasValidReleaseUrl && releaseVersion ? releaseVersion : null,
            androidReleaseChannel: hasValidReleaseUrl
              ? releaseChannel === 'production'
                ? 'production'
                : 'preview'
              : null,
            androidDownloadUrl: hasValidReleaseUrl ? releaseUrl : null,
            androidReleasesPageUrl: hasValidPageUrl ? releasesPageUrl : null,
            androidBuildNotes:
              androidAppStatus === 'available'
                ? `BufferPlus Android ${releaseVersion || 'release'} is available via GitHub Releases.`
                : androidAppStatus === 'preview'
                ? `BufferPlus Android ${releaseVersion || 'preview'} build is available for testing via GitHub Releases.`
                : 'Responsive mobile web and PWA install are live. Signed Android APK distribution via GitHub Releases is coming soon.',
          };
        })(),
        billing: {
          providerConfigured: billingStatus.providerConfigured,
          providerName: billingStatus.providerName,
          trialDays: 7,
          pricingOrderNotice: PRICING_ORDER_NOTICE,
          plans: BILLING_PLANS,
          comparison: PLAN_COMPARISON_ROWS,
        },
        roadmap: PUBLIC_ROADMAP_ITEMS,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Could not load capability metadata.' });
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

  // Public contact form (validated + honeypot + rate-limited + Turso persistence + conditional Resend dispatch)
  app.post('/api/public/contact', async (req, res) => {
    try {
      await initWebsiteSchema();

      // Honeypot bot guard
      const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
      if (honeypot) {
        return res.status(400).json({
          success: false,
          error: 'Could not verify your submission.',
        });
      }

      const ip = getClientIp(req);
      if (!allowContactSubmit(ip)) {
        return res.status(429).json({
          success: false,
          error: 'Too many messages sent recently. Please wait a few minutes and try again.',
        });
      }

      const name = sanitizePlainText(req.body?.name, 100) || (req.authUser?.displayName || '');
      const rawEmail = sanitizePlainText(req.body?.email, 160).toLowerCase();
      const email = rawEmail || (req.authUser?.email || '').toLowerCase();
      const rawCategory = String(req.body?.category || 'general').trim().toLowerCase() as ContactCategory;
      const category: ContactCategory = ALLOWED_CONTACT_CATEGORIES.has(rawCategory)
        ? rawCategory
        : 'general';
      const subject = sanitizePlainText(req.body?.subject, 140) || 'Support Inquiry';
      const company = sanitizePlainText(req.body?.company, 120);
      const message = sanitizePlainText(req.body?.message, 3000);

      if (!name || name.length < 2) {
        return res.status(400).json({ success: false, error: 'Please enter your name.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ success: false, error: 'Please enter a valid reply email address.' });
      }
      if (subject.length < 3) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a short subject (at least 3 characters).',
        });
      }
      if (!message || message.length < 10) {
        return res.status(400).json({
          success: false,
          error: 'Please include a clear message (at least 10 characters).',
        });
      }

      const db = getDb();
      const id = crypto.randomUUID();
      const mailResult = await dispatchSupportEmailViaResend({
        submissionId: id,
        name,
        email,
        subject,
        category,
        company,
        message,
      });

      await db.execute({
        sql: `INSERT INTO contact_submissions (id, name, email, subject, category, company, message, user_id, email_delivered, ip_address, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          name,
          email,
          subject,
          category,
          company || null,
          message,
          req.authUser?.id || null,
          mailResult.delivered ? 1 : 0,
          ip.slice(0, 64),
          Date.now(),
        ],
      });

      return res.status(201).json({
        success: true,
        id,
        emailDelivered: mailResult.delivered,
        emailConfigured: mailResult.configured,
        message: mailResult.delivered
          ? 'Your message was saved and delivered to the BufferPlus support inbox.'
          : 'Your message was saved to the BufferPlus support database for team review.',
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not save your message right now. Please try again later.',
      });
    }
  });

  // Public & authenticated feature suggestions submission -> Turso website_suggestions
  app.post('/api/public/suggestions', async (req, res) => {
    try {
      await initWebsiteSchema();

      const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
      if (honeypot) {
        return res.status(400).json({
          success: false,
          error: 'Could not verify your suggestion submission.',
        });
      }

      const ip = getClientIp(req);
      if (!allowSuggestionSubmit(ip)) {
        return res.status(429).json({
          success: false,
          error: 'Rate limit reached for suggestions. Please wait a few minutes before submitting another idea.',
        });
      }

      const title = sanitizePlainText(req.body?.title, 120);
      const rawCat = String(req.body?.category || 'feature').trim().toLowerCase() as SuggestionCategory;
      const category: SuggestionCategory = ALLOWED_SUGGESTION_CATEGORIES.has(rawCat)
        ? rawCat
        : 'feature';
      const description = sanitizePlainText(req.body?.description, 3000);
      const supportingInfo = sanitizePlainText(req.body?.supportingInfo, 1500);

      if (!title || title.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a descriptive suggestion title (at least 4 characters).',
        });
      }
      if (!description || description.length < 15) {
        return res.status(400).json({
          success: false,
          error: 'Please describe your suggestion clearly (at least 15 characters).',
        });
      }

      const ipHash = crypto.createHash('sha256').update(ip || 'unknown').digest('hex').slice(0, 24);
      const db = getDb();
      const fifteenMinsAgo = Date.now() - 15 * 60 * 1000;

      const duplicate = await db.execute({
        sql: `SELECT id FROM website_suggestions
              WHERE LOWER(title) = LOWER(?) AND ip_hash = ? AND created_at > ?
              LIMIT 1`,
        args: [title, ipHash, fifteenMinsAgo],
      });
      if (duplicate.rows.length > 0) {
        return res.status(409).json({
          success: false,
          error: 'This exact suggestion was already submitted recently from your connection.',
        });
      }

      const id = crypto.randomUUID();
      await db.execute({
        sql: `INSERT INTO website_suggestions
              (id, user_id, user_email, title, category, description, supporting_info, status, ip_hash, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`,
        args: [
          id,
          req.authUser?.id || null,
          req.authUser?.email || null,
          title,
          category,
          description,
          supportingInfo || null,
          ipHash,
          Date.now(),
        ],
      });

      return res.status(201).json({
        success: true,
        id,
        message: 'Thank you. Your suggestion has been saved for product team review.',
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not save your suggestion right now. Please try again later.',
      });
    }
  });

  // ==========================================
  // BILLING PLANS, STATUS, CHECKOUT & WEBHOOKS
  // ==========================================

  app.get('/api/billing/plans', (_req, res) => {
    const provider = getBillingProviderStatus();
    return res.json({
      success: true,
      ...provider,
      trialDays: 7,
      pricingOrderNotice: PRICING_ORDER_NOTICE,
      plans: BILLING_PLANS,
      comparison: PLAN_COMPARISON_ROWS,
    });
  });

  app.get('/api/billing/status', requireAuth, async (req, res) => {
    try {
      await initWebsiteSchema();
      const db = getDb();
      const subRes = await db.execute({
        sql: `SELECT plan_id, billing_interval, status, trial_ends_at, current_period_end, cancel_at_period_end, updated_at
              FROM billing_subscriptions
              WHERE user_id = ?
              ORDER BY updated_at DESC
              LIMIT 1`,
        args: [req.authUser!.id],
      });
      const provider = getBillingProviderStatus();

      if (subRes.rows.length === 0) {
        return res.json({
          success: true,
          ...provider,
          subscription: {
            planId: 'free',
            billingInterval: 'monthly',
            status: 'active',
            trialEndsAt: null,
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
          },
        });
      }

      const row = subRes.rows[0];
      return res.json({
        success: true,
        ...provider,
        subscription: {
          planId: String(row.plan_id),
          billingInterval: String(row.billing_interval || 'monthly'),
          status: String(row.status),
          trialEndsAt: row.trial_ends_at != null ? Number(row.trial_ends_at) : null,
          currentPeriodEnd: row.current_period_end != null ? Number(row.current_period_end) : null,
          cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
        },
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to load billing status.' });
    }
  });

  app.post('/api/billing/checkout', requireAuth, async (req, res) => {
    try {
      await initWebsiteSchema();
      const planId = String(req.body?.planId || '').trim().toLowerCase() as BillingPlanId;
      const interval = (
        String(req.body?.interval || 'monthly').trim().toLowerCase() === 'yearly' ? 'yearly' : 'monthly'
      ) as BillingInterval;

      if (planId === 'business') {
        return res.status(400).json({
          success: false,
          errorCode: 'CONTACT_REQUIRED',
          error: 'Business plans use custom onboarding. Please submit an inquiry via /contact.',
        });
      }

      if (planId !== 'creator' && planId !== 'pro') {
        return res.status(400).json({
          success: false,
          errorCode: 'INVALID_PLAN',
          error: 'Select Creator or Pro to start a 7-day trial checkout.',
        });
      }

      const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
      const priceId = getStripePriceIdForPlan(planId, interval);
      if (!secretKey || !priceId) {
        return res.status(503).json({
          success: false,
          errorCode: 'BILLING_NOT_CONFIGURED',
          error:
            'Paid Stripe checkout is not enabled on this deployment yet. You can continue on the Free workspace or contact support.',
        });
      }

      const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim();
      const baseUrl = (process.env.APP_URL || `${proto}://${host}`).replace(/\/$/, '');

      const params = new URLSearchParams({
        mode: 'subscription',
        customer_email: req.authUser!.email,
        'line_items[0][price]': priceId,
        'line_items[0][quantity]': '1',
        'subscription_data[trial_period_days]': '7',
        'metadata[userId]': req.authUser!.id,
        'metadata[planId]': planId,
        'metadata[interval]': interval,
        success_url: `${baseUrl}/dashboard/settings?billing=success`,
        cancel_url: `${baseUrl}/pricing?billing=cancelled`,
      });

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const stripeData: any = await stripeRes.json().catch(() => ({}));
      if (!stripeRes.ok || !stripeData?.url) {
        return res.status(502).json({
          success: false,
          errorCode: 'BILLING_PROVIDER_ERROR',
          error: stripeData?.error?.message || 'Unable to start Stripe checkout session.',
        });
      }

      return res.json({
        success: true,
        checkoutUrl: stripeData.url,
        sessionId: stripeData.id,
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not initialize billing checkout.',
      });
    }
  });

  app.post('/api/billing/webhook', async (req, res) => {
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      return res.status(503).json({
        success: false,
        errorCode: 'BILLING_WEBHOOK_UNCONFIGURED',
        error: 'Stripe webhook secret is not configured.',
      });
    }

    const sigHeader = req.get('stripe-signature') || undefined;
    const rawBody: Buffer | string =
      (req as any).rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');

    if (!verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid Stripe webhook signature.',
      });
    }

    try {
      await initWebsiteSchema();
      const event: any =
        req.body && typeof req.body === 'object'
          ? req.body
          : JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));

      const eventType = String(event?.type || '');
      const obj = event?.data?.object || {};
      const metadata = obj?.metadata || {};
      const userId = typeof metadata.userId === 'string' ? metadata.userId.trim() : '';
      const planId = typeof metadata.planId === 'string' ? metadata.planId.trim() : '';
      const interval = metadata.interval === 'yearly' ? 'yearly' : 'monthly';
      const now = Date.now();
      const db = getDb();

      if (eventType === 'checkout.session.completed' && userId && planId) {
        const subId = obj.subscription ? String(obj.subscription) : null;
        const custId = obj.customer ? String(obj.customer) : null;
        await db.execute({
          sql: `INSERT INTO billing_subscriptions
                (id, user_id, provider, customer_id, subscription_id, plan_id, billing_interval, status, updated_at, created_at)
                VALUES (?, ?, 'stripe', ?, ?, ?, ?, 'trialing', ?, ?)`,
          args: [crypto.randomUUID(), userId, custId, subId, planId, interval, now, now],
        });
      } else if (
        (eventType === 'customer.subscription.updated' ||
          eventType === 'customer.subscription.deleted') &&
        obj?.id
      ) {
        const subId = String(obj.id);
        const status =
          eventType === 'customer.subscription.deleted'
            ? 'canceled'
            : String(obj.status || 'active');
        const trialEnd = obj.trial_end ? Number(obj.trial_end) * 1000 : null;
        const periodEnd = obj.current_period_end ? Number(obj.current_period_end) * 1000 : null;
        const cancelAtEnd = obj.cancel_at_period_end ? 1 : 0;

        await db.execute({
          sql: `UPDATE billing_subscriptions
                SET status = ?, trial_ends_at = ?, current_period_end = ?, cancel_at_period_end = ?, updated_at = ?
                WHERE subscription_id = ?`,
          args: [status, trialEnd, periodEnd, cancelAtEnd, now, subId],
        });
      }

      return res.json({ received: true });
    } catch {
      return res.status(400).json({ success: false, error: 'Malformed webhook payload.' });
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
          sql: `SELECT id, name, email, subject, category, company, message, email_delivered, created_at FROM contact_submissions ORDER BY created_at DESC LIMIT 50`,
          args: [],
        }),
      ]);

      const pages: Record<
        string,
        {
          slug: WebsitePageSlug;
          draft: WebsitePageContent;
          published: WebsitePageContent;
          version: number;
          currentVersion: number;
          hasUnpublishedChanges: boolean;
          updatedAt: number;
          publishedAt: number;
        }
      > = {};
      for (const row of pagesRes.rows) {
        const slug = String(row.slug) as WebsitePageSlug;
        if (!isValidPageSlug(slug)) continue;
        const fallback = DEFAULT_WEBSITE_PAGES[slug];
        const draftRaw = String(row.draft_json);
        const pubRaw = String(row.published_json);
        const versionNum = Number(row.current_version || 1);
        pages[slug] = {
          slug,
          draft: sanitizeWebsitePageContent(slug, safeParseJson(draftRaw, fallback), fallback),
          published: sanitizeWebsitePageContent(slug, safeParseJson(pubRaw, fallback), fallback),
          version: versionNum,
          currentVersion: versionNum,
          hasUnpublishedChanges: draftRaw !== pubRaw,
          updatedAt: Number(row.updated_at),
          publishedAt: Number(row.published_at),
        };
      }

      const settingsRow = settingsRes.rows[0];
      const settingsDraft = settingsRow
        ? sanitizeSiteSettings(
            safeParseJson(settingsRow.draft_json, DEFAULT_SITE_SETTINGS),
            DEFAULT_SITE_SETTINGS
          )
        : DEFAULT_SITE_SETTINGS;
      const settingsPublished = settingsRow
        ? sanitizeSiteSettings(
            safeParseJson(settingsRow.published_json, DEFAULT_SITE_SETTINGS),
            DEFAULT_SITE_SETTINGS
          )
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
        subject: r.subject ? String(r.subject) : 'Support Inquiry',
        category: r.category ? String(r.category) : 'general',
        company: r.company ? String(r.company) : '',
        message: String(r.message),
        emailDelivered: Boolean(r.email_delivered),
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

      const json = JSON.stringify(sanitized);
      const updateRes = await db.execute({
        sql: `UPDATE website_pages SET draft_json = ?, updated_at = ? WHERE slug = ?`,
        args: [json, now, slug],
      });
      if ((updateRes.rowsAffected ?? 0) === 0) {
        const pubJson = JSON.stringify(fallback);
        await db.execute({
          sql: `INSERT OR REPLACE INTO website_pages (slug, draft_json, published_json, current_version, updated_at, published_at)
                VALUES (?, ?, ?, 1, ?, ?)`,
          args: [slug, json, pubJson, now, now],
        });
      }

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

  const handleRestoreVersion = async (req: Request, res: Response) => {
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
  };

  app.post(
    '/api/admin/website/pages/:slug/versions/:versionId/restore',
    requireAuth,
    requireAdmin,
    handleRestoreVersion
  );

  app.post(
    '/api/admin/website/pages/:slug/restore/:versionId',
    requireAuth,
    requireAdmin,
    handleRestoreVersion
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
        const up = await db.execute({
          sql: `UPDATE website_settings SET draft_json = ?, published_json = ?, updated_at = ?, published_at = ? WHERE id = 1`,
          args: [json, json, now, now],
        });
        if ((up.rowsAffected ?? 0) === 0) {
          await db.execute({
            sql: `INSERT OR REPLACE INTO website_settings (id, draft_json, published_json, updated_at, published_at) VALUES (1, ?, ?, ?, ?)`,
            args: [json, json, now, now],
          });
        }
        await recordAuditLog({
          actorUserId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          action: 'website.settings_published',
          ipAddress: getClientIp(req),
        });
      } else {
        const up = await db.execute({
          sql: `UPDATE website_settings SET draft_json = ?, updated_at = ? WHERE id = 1`,
          args: [json, now],
        });
        if ((up.rowsAffected ?? 0) === 0) {
          const pubJson = JSON.stringify(DEFAULT_SITE_SETTINGS);
          await db.execute({
            sql: `INSERT OR REPLACE INTO website_settings (id, draft_json, published_json, updated_at, published_at) VALUES (1, ?, ?, ?, ?)`,
            args: [json, pubJson, now, now],
          });
        }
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
