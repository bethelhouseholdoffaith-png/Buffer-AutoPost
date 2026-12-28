import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import multer from 'multer';
import dotenv from 'dotenv';
import {
  BUFFER_COOKIE_NAME,
  GEMINI_COOKIE_NAME,
  clearKeyCookie,
  verifySameOriginCsrf,
  getAllowedCorsOrigins,
  redactSecrets,
} from './server/cookies.js';
import {
  fetchBufferBootstrap,
  fetchBufferMonthlyHistory,
  invalidateBufferSessionCache,
  createBufferGraphQLPosts,
  deleteBufferGraphQLPost,
  updateBufferGraphQLPost,
  getStoredRateLimit,
  fetchBufferAnalytics,
  fetchBufferPosts,
} from './server/bufferService.js';
import {
  validateGeminiApiKey,
  analyzeVideoWithGemini,
  computeFileSha256,
  deleteRemoteGeminiFile,
  normalizeVideoMimeType,
  GeminiServiceError,
  PREFERRED_GEMINI_VIDEO_MODEL,
} from './server/geminiService.js';
import {
  findPostOrgsByBufferPostId,
  getOrgChannels,
  getOrgScheduledPosts,
  getUserCredentials,
  importOrgHistoricalBufferPosts,
  initDatabase,
  replaceOrgChannels,
  setUserBufferToken,
  setUserDeepseekKey,
  setUserGeminiKey,
  setUserOpenaiKey,
  updateUserOnboarding,
} from './server/db.js';
import { attachAuthContext, registerAuthRoutes, requireAuth } from './server/authRoutes.js';
import { registerAdminRoutes } from './server/adminRoutes.js';
import { registerAiRoutes } from './server/aiRoutes.js';
import { testTitleProviderConnection } from './server/aiProvider.js';
import { initWebsiteSchema, registerWebsiteRoutes } from './server/websiteRoutes.js';
import {
  hasMinOrgRole,
  initOrganizationSchema,
  registerOrganizationRoutes,
  resolveActiveOrganization,
} from './server/organizationRoutes.js';
import {
  initPlatformEnhancementsSchema,
  registerTeamEnhancementsRoutes,
  resolveEffectiveOrgAiCredentials,
} from './server/teamEnhancementsRoutes.js';
import { maskSecret } from './server/crypto.js';
import { initRoadmapSchema, registerRoadmapRoutes } from './server/roadmapRoutes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;

// Trust reverse proxy headers for accurate HTTPS cookie flags & Host validation
app.set('trust proxy', 1);

// Isolated temp upload directory outside any public/static directory
const tempMediaDir = path.resolve(__dirname, 'tmp_analysis');
if (!fs.existsSync(tempMediaDir)) {
  fs.mkdirSync(tempMediaDir, { recursive: true });
}

const ALLOWED_VIDEO_EXTS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.m4v',
  '.mpeg',
  '.mpg',
  '.avi',
  '.wmv',
  '.flv',
  '.3gp',
  '.ogv',
]);

interface MediaUploadRecord {
  uploadId: string;
  ownerUserId: string;
  organizationId: string;
  mediaToken: string;
  filePath: string;
  originalName: string;
  mimeType: string;
  size: number;
  contentHash: string;
  createdAt: number;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

const mediaRegistry = new Map<string, MediaUploadRecord>();

function scheduleTempFileCleanup(uploadId: string, delayMs: number) {
  const rec = mediaRegistry.get(uploadId);
  if (!rec) return;
  if (rec.cleanupTimer) clearTimeout(rec.cleanupTimer);
  rec.cleanupTimer = setTimeout(() => {
    mediaRegistry.delete(uploadId);
    try {
      if (fs.existsSync(rec.filePath)) fs.unlinkSync(rec.filePath);
    } catch {
      // ignore unlink errors
    }
  }, delayMs);
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, tempMediaDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.mp4').toLowerCase();
    const safeExt = ALLOWED_VIDEO_EXTS.has(ext) ? ext : '.mp4';
    const randomId = crypto.randomBytes(12).toString('hex');
    cb(null, `vid-${Date.now()}-${randomId}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 200 * 1024 * 1024, // 200MB max
  },
  fileFilter: (_req, file, cb) => {
    const normalized = normalizeVideoMimeType(file.mimetype, file.originalname);
    if (normalized) {
      cb(null, true);
    } else {
      const err = new Error(
        'Video format unsupported. Upload a valid MP4, MOV, WebM, MPEG, AVI, or 3GP video.'
      ) as Error & { statusCode?: number; errorCode?: string };
      err.statusCode = 415;
      err.errorCode = 'UNSUPPORTED_VIDEO_FORMAT';
      cb(err);
    }
  },
});

app.use(
  express.json({
    limit: '5mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Optional explicit allowlisted CORS for pairing a GitHub Pages UI with a hosted Studio backend
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    const normalized = origin.toLowerCase().replace(/\/$/, '');
    if (getAllowedCorsOrigins().has(normalized)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-Requested-With,If-None-Match');
      res.setHeader('Access-Control-Expose-Headers', 'ETag,X-Wallpaper-Version');
    }
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

// Protect all state-changing API routes against CSRF
app.use('/api', verifySameOriginCsrf);

// Attach authenticated user + session context from HttpOnly session cookie
app.use('/api', attachAuthContext);

// Register Authentication, Account Settings, Cloud Sync, Organizations, Website CMS & Admin Routes
registerAuthRoutes(app);
registerOrganizationRoutes(app);
registerWebsiteRoutes(app);
registerRoadmapRoutes(app);
registerAdminRoutes(app);
registerAiRoutes(app);
registerTeamEnhancementsRoutes(app, {
  resolveMediaUrl: (req, uploadId, userId, orgId) => {
    const rec = mediaRegistry.get(uploadId);
    if (!rec || rec.ownerUserId !== userId || rec.organizationId !== orgId) return null;
    return buildPublicMediaUrl(req, rec.uploadId, rec.mediaToken);
  },
});

function buildPublicMediaUrl(req: express.Request, uploadId: string, mediaToken: string): string {
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const proto = protoHeader.split(',')[0].trim();
  const baseUrl = process.env.APP_URL
    ? process.env.APP_URL.replace(/\/$/, '')
    : `${proto}://${host}`;
  return `${baseUrl}/api/media/${encodeURIComponent(uploadId)}/${encodeURIComponent(mediaToken)}`;
}

// Controlled media delivery route for Buffer ingestion (no directory traversal or static exposure)
app.get('/api/media/:uploadId/:token', (req, res) => {
  const { uploadId, token } = req.params;
  const record = mediaRegistry.get(uploadId);
  const expectedBuf = record ? Buffer.from(record.mediaToken) : null;
  const actualBuf = Buffer.from(String(token || ''));
  if (
    !record ||
    !expectedBuf ||
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return res.status(404).json({ error: 'Media asset not found or expired.' });
  }

  const resolvedPath = path.resolve(record.filePath);
  if (!resolvedPath.startsWith(tempMediaDir + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Media file no longer available.' });
  }

  res.setHeader('Content-Type', record.mimeType || 'video/mp4');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.sendFile(resolvedPath);
});

// ==========================================
// 1. Key Status & Encrypted Database Vault Routes (Per-User)
// ==========================================

app.get('/api/keys/status', requireAuth, async (req, res) => {
  const creds = await getUserCredentials(req.authUser!.id);
  return res.json({
    hasBufferKey: Boolean(creds.bufferToken),
    hasGeminiKey: Boolean(creds.geminiKey),
    hasOpenaiKey: Boolean(creds.openaiKey),
    hasDeepseekKey: Boolean(creds.deepseekKey),
    bufferKeyMask: creds.bufferToken ? maskSecret(creds.bufferToken) : null,
    geminiKeyMask: creds.geminiKey ? maskSecret(creds.geminiKey) : null,
    openaiKeyMask: creds.openaiKey ? maskSecret(creds.openaiKey) : null,
    deepseekKeyMask: creds.deepseekKey ? maskSecret(creds.deepseekKey) : null,
  });
});

app.post('/api/keys/buffer', requireAuth, async (req, res) => {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const cleanedToken = rawToken.toLowerCase().startsWith('bearer ')
    ? rawToken.slice(7).trim()
    : rawToken;

  if (!cleanedToken) {
    return res.status(400).json({
      success: false,
      error: 'Please enter your Buffer Personal Access Token.',
    });
  }

  try {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const bootstrap = await fetchBufferBootstrap(cleanedToken, { forceRefresh: true });
    await setUserBufferToken(req.authUser!.id, cleanedToken);
    if (hasMinOrgRole(activeOrg.role, 'admin')) {
      await replaceOrgChannels(activeOrg.id, req.authUser!.id, bootstrap.channels);
    }
    if (!req.authUser!.onboardingCompleted && req.authUser!.onboardingStep < 5) {
      await updateUserOnboarding(req.authUser!.id, { onboardingStep: 5, advanceOnly: true });
    }
    const channels = hasMinOrgRole(activeOrg.role, 'admin')
      ? bootstrap.channels
      : await getOrgChannels(activeOrg.id);
    return res.json({
      success: true,
      maskedKey: maskSecret(cleanedToken),
      organizations: bootstrap.organizations,
      channels,
      rateLimit: bootstrap.rateLimit,
    });
  } catch (err: any) {
    const status = err?.statusCode === 429 ? 429 : err?.statusCode === 401 ? 401 : 400;
    const msg = redactSecrets(
      err?.message || 'Buffer key could not be verified. Check the key and try again.',
      [cleanedToken]
    );
    return res.status(status).json({
      success: false,
      error:
        status === 401
          ? 'Buffer key could not be verified. Check the key and try again.'
          : msg,
    });
  }
});

app.post('/api/keys/gemini', requireAuth, async (req, res) => {
  const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!rawKey) {
    return res.status(400).json({
      success: false,
      error: 'Please enter your Gemini API key.',
    });
  }

  try {
    const verified = await validateGeminiApiKey(rawKey);
    await setUserGeminiKey(req.authUser!.id, rawKey);
    return res.json({
      success: true,
      model: verified.model,
      maskedKey: maskSecret(rawKey),
    });
  } catch (err: any) {
    const status = err instanceof GeminiServiceError ? err.httpStatus : 401;
    const errorCode = err instanceof GeminiServiceError ? err.errorCode : 'INVALID_API_KEY';
    const safeMsg = redactSecrets(
      err?.message || 'Invalid API key. Check your Gemini API key and try again.',
      [rawKey]
    );
    return res.status(status).json({
      success: false,
      errorCode,
      retryable: err instanceof GeminiServiceError ? err.retryable : false,
      error: safeMsg,
    });
  }
});

app.post('/api/keys/openai', requireAuth, async (req, res) => {
  const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!rawKey) {
    return res.status(400).json({
      success: false,
      error: 'Please enter your OpenAI API key.',
    });
  }

  const test = await testTitleProviderConnection({ provider: 'openai', apiKey: rawKey });
  if (!test.success) {
    return res.status(401).json({
      success: false,
      error: redactSecrets(test.error || 'Could not verify your OpenAI API key.', [rawKey]),
    });
  }

  await setUserOpenaiKey(req.authUser!.id, rawKey);
  return res.json({ success: true, model: test.model, maskedKey: maskSecret(rawKey) });
});

app.post('/api/keys/deepseek', requireAuth, async (req, res) => {
  const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!rawKey) {
    return res.status(400).json({
      success: false,
      error: 'Please enter your DeepSeek API key.',
    });
  }

  const test = await testTitleProviderConnection({ provider: 'deepseek', apiKey: rawKey });
  if (!test.success) {
    return res.status(401).json({
      success: false,
      error: redactSecrets(test.error || 'Could not verify your DeepSeek API key.', [rawKey]),
    });
  }

  await setUserDeepseekKey(req.authUser!.id, rawKey);
  return res.json({ success: true, model: test.model, maskedKey: maskSecret(rawKey) });
});

app.post('/api/keys/clear', requireAuth, async (req, res) => {
  const target = req.body?.target || 'all';
  const prevCreds = await getUserCredentials(req.authUser!.id);

  if (target === 'buffer' || target === 'all') {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    if (prevCreds.bufferToken) invalidateBufferSessionCache(prevCreds.bufferToken);
    await setUserBufferToken(req.authUser!.id, null);
    if (hasMinOrgRole(activeOrg.role, 'admin')) {
      await replaceOrgChannels(activeOrg.id, req.authUser!.id, []);
    }
    clearKeyCookie(req, res, BUFFER_COOKIE_NAME);
  }
  if (target === 'gemini' || target === 'all') {
    await setUserGeminiKey(req.authUser!.id, null);
    clearKeyCookie(req, res, GEMINI_COOKIE_NAME);
  }
  if (target === 'openai' || target === 'all') {
    await setUserOpenaiKey(req.authUser!.id, null);
  }
  if (target === 'deepseek' || target === 'all') {
    await setUserDeepseekKey(req.authUser!.id, null);
  }

  const nextCreds = await getUserCredentials(req.authUser!.id);
  return res.json({
    success: true,
    hasBufferKey: Boolean(nextCreds.bufferToken),
    hasGeminiKey: Boolean(nextCreds.geminiKey),
    hasOpenaiKey: Boolean(nextCreds.openaiKey),
    hasDeepseekKey: Boolean(nextCreds.deepseekKey),
    bufferKeyMask: nextCreds.bufferToken ? maskSecret(nextCreds.bufferToken) : null,
    geminiKeyMask: nextCreds.geminiKey ? maskSecret(nextCreds.geminiKey) : null,
    openaiKeyMask: nextCreds.openaiKey ? maskSecret(nextCreds.openaiKey) : null,
    deepseekKeyMask: nextCreds.deepseekKey ? maskSecret(nextCreds.deepseekKey) : null,
  });
});

// ==========================================
// 2. Buffer GraphQL Proxy Routes (Authenticated & Per-User Encrypted Key)
// ==========================================

app.get('/api/buffer/bootstrap', requireAuth, async (req, res) => {
  const activeOrg = await resolveActiveOrganization(req.authUser!);
  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    const sharedChannels = await getOrgChannels(activeOrg.id);
    if (sharedChannels.length > 0) {
      return res.json({
        success: true,
        organizationId: activeOrg.id,
        sharedFromOrg: true,
        organizations: [],
        channels: sharedChannels,
        rateLimit: {},
      });
    }
    return res.status(401).json({ success: false, error: 'Buffer API key is not connected.' });
  }

  try {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await fetchBufferBootstrap(token, { forceRefresh });
    if (hasMinOrgRole(activeOrg.role, 'admin')) {
      await replaceOrgChannels(activeOrg.id, req.authUser!.id, data.channels);
      return res.json({
        success: true,
        organizationId: activeOrg.id,
        organizations: data.organizations,
        channels: data.channels,
        rateLimit: data.rateLimit,
      });
    }
    const sharedChannels = await getOrgChannels(activeOrg.id);
    return res.json({
      success: true,
      organizationId: activeOrg.id,
      sharedFromOrg: true,
      organizations: data.organizations,
      channels: sharedChannels.length > 0 ? sharedChannels : data.channels,
      rateLimit: data.rateLimit,
    });
  } catch (err: any) {
    const status = err?.statusCode || 400;
    return res.status(status).json({
      success: false,
      error: redactSecrets(err?.message || 'Failed to load Buffer account data.', [token]),
      retryAfterSeconds: err?.retryAfterSeconds,
      rateLimit: getStoredRateLimit(token),
    });
  }
});

app.get('/api/buffer/channels', requireAuth, async (req, res) => {
  const activeOrg = await resolveActiveOrganization(req.authUser!);
  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    const sharedChannels = await getOrgChannels(activeOrg.id);
    if (sharedChannels.length > 0) {
      return res.json({
        success: true,
        organizationId: activeOrg.id,
        sharedFromOrg: true,
        channels: sharedChannels,
        rateLimit: {},
      });
    }
    return res.status(401).json({ success: false, error: 'Buffer API key is not connected.' });
  }

  try {
    const forceRefresh = req.query.refresh === '1';
    const data = await fetchBufferBootstrap(token, { forceRefresh });
    if (hasMinOrgRole(activeOrg.role, 'admin')) {
      await replaceOrgChannels(activeOrg.id, req.authUser!.id, data.channels);
      return res.json({
        success: true,
        organizationId: activeOrg.id,
        channels: data.channels,
        rateLimit: data.rateLimit,
      });
    }
    const sharedChannels = await getOrgChannels(activeOrg.id);
    return res.json({
      success: true,
      organizationId: activeOrg.id,
      sharedFromOrg: true,
      channels: sharedChannels.length > 0 ? sharedChannels : data.channels,
      rateLimit: data.rateLimit,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: redactSecrets(err?.message || 'Failed to load channels.', [token]),
    });
  }
});

app.get('/api/buffer/schedule', requireAuth, async (req, res) => {
  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Buffer API key is not connected.' });
  }

  try {
    const data = await fetchBufferBootstrap(token);
    return res.json({
      success: true,
      schedules: data.channels.map((ch) => ({
        channelId: ch.id,
        channelName: ch.name,
        service: ch.service,
        timezone: ch.timezone,
        isQueuePaused: ch.isQueuePaused,
        postingSchedule: ch.postingSchedule,
      })),
      rateLimit: data.rateLimit,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: redactSecrets(err?.message || 'Failed to load Buffer schedules.', [token]),
    });
  }
});

app.get('/api/buffer/analytics', requireAuth, async (req, res) => {
  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    return res.json({
      success: true,
      disconnected: true,
      metrics: [],
      posts: [],
      error: 'Buffer API key is not connected.',
    });
  }

  try {
    const bootstrap = await fetchBufferBootstrap(token);
    const orgId = bootstrap.organizations[0]?.id;
    if (!orgId) {
      return res.json({
        success: true,
        disconnected: false,
        metrics: [],
        posts: [],
        error: 'No organization found in connected Buffer account.',
      });
    }

    const { startDate, endDate, channelIds } = req.query;
    const endDateTime = endDate ? new Date(String(endDate)).toISOString() : new Date().toISOString();
    // Default to 30 days ago
    const startDateTime = startDate
      ? new Date(String(startDate)).toISOString()
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const selectedChannels = channelIds
      ? String(channelIds)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const [analyticsResult, postsResult] = await Promise.all([
      fetchBufferAnalytics(token, {
        organizationId: orgId,
        channelIds: selectedChannels,
        startDateTime,
        endDateTime,
      }),
      fetchBufferPosts(token, {
        organizationId: orgId,
        channelIds: selectedChannels,
        status: ['sent', 'scheduled'],
        first: 30,
      }),
    ]);

    return res.json({
      success: true,
      disconnected: false,
      metricsUpdatedAt: analyticsResult.metricsUpdatedAt,
      metrics: analyticsResult.metrics,
      posts: postsResult.posts,
      rateLimit: analyticsResult.rateLimit,
    });
  } catch (err: any) {
    return res.json({
      success: false,
      disconnected: false,
      metrics: [],
      posts: [],
      error: redactSecrets(err?.message || 'Failed to fetch Buffer analytics.', [token]),
      rateLimit: getStoredRateLimit(token),
    });
  }
});

// Idempotent current-month Buffer history import (uses sentAt ONLY)
app.post('/api/buffer/import-history', requireAuth, async (req, res) => {
  const activeOrg = await resolveActiveOrganization(req.authUser!);
  if (!hasMinOrgRole(activeOrg.role, 'editor')) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'Viewer role cannot import Buffer history into this organization.',
    });
  }

  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Buffer API key is not connected.',
    });
  }

  const timeZone = typeof req.body?.timeZone === 'string' ? req.body.timeZone.trim() : undefined;

  try {
    const bootstrap = await fetchBufferBootstrap(token);
    if (hasMinOrgRole(activeOrg.role, 'admin')) {
      await replaceOrgChannels(activeOrg.id, req.authUser!.id, bootstrap.channels);
    }

    const history = await fetchBufferMonthlyHistory(token, {
      organizations: bootstrap.organizations,
      channels: bootstrap.channels,
      timeZone,
    });

    const dbSummary = await importOrgHistoricalBufferPosts(
      activeOrg.id,
      req.authUser!.id,
      history.candidates
    );
    const updatedPosts = await getOrgScheduledPosts(activeOrg.id);

    return res.json({
      success: true,
      importedCount: dbSummary.importedCount,
      skippedCount: dbSummary.skippedCount,
      totalFoundInMonth: history.candidates.length,
      pagesFetched: history.pagesFetched,
      missingSentAtCount: history.missingSentAtCount,
      partial: history.partial,
      retryAfterSeconds: history.retryAfterSeconds,
      channelWarnings: history.channelWarnings,
      monthLabel: history.monthLabel,
      resolvedTimeZone: history.resolvedTimeZone,
      rateLimit: history.rateLimit,
      posts: updatedPosts,
    });
  } catch (err: any) {
    const status = err?.statusCode === 429 ? 429 : err?.statusCode === 401 ? 401 : 400;
    return res.status(status).json({
      success: false,
      error: redactSecrets(err?.message || 'Could not import historical Buffer posts.', [token]),
      retryAfterSeconds: err?.retryAfterSeconds,
      rateLimit: getStoredRateLimit(token),
    });
  }
});

app.post('/api/buffer/posts', requireAuth, async (req, res) => {
  const activeOrg = await resolveActiveOrganization(req.authUser!);
  if (!hasMinOrgRole(activeOrg.role, 'editor')) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'Viewer role has read-only access in this organization.',
    });
  }
  const creds = await getUserCredentials(req.authUser!.id);
  const token = creds.bufferToken;
  if (!token) {
    return res.status(401).json({ success: false, error: 'Buffer API key is not connected.' });
  }

  const {
    channelIds,
    channelServices = {},
    text,
    uploadId,
    thumbnailOffset = 1500,
    schedulingType = 'automatic',
    dueAt,
    platformOptions = {},
  } = req.body || {};

  if (!Array.isArray(channelIds) || channelIds.length === 0) {
    return res.status(400).json({ success: false, error: 'Select at least one channel.' });
  }
  if (!text || !String(text).trim()) {
    return res.status(400).json({ success: false, error: 'Post title is required.' });
  }

  const mediaRec = uploadId ? mediaRegistry.get(String(uploadId)) : undefined;
  if (
    !mediaRec ||
    mediaRec.ownerUserId !== req.authUser!.id ||
    mediaRec.organizationId !== activeOrg.id
  ) {
    return res.status(400).json({
      success: false,
      error: 'Uploaded video session expired. Re-upload the video and try again.',
    });
  }

  const publicVideoUrl = buildPublicMediaUrl(req, mediaRec.uploadId, mediaRec.mediaToken);

  try {
    const result = await createBufferGraphQLPosts({
      token,
      channelIds,
      channelServices,
      text: String(text),
      videoUrl: publicVideoUrl,
      thumbnailOffset,
      schedulingType,
      dueAt,
      platformOptions,
    });

    if (result.success) {
      scheduleTempFileCleanup(mediaRec.uploadId, 6 * 60 * 60 * 1000);
      if (creds.geminiKey) {
        deleteRemoteGeminiFile(mediaRec.uploadId, creds.geminiKey);
      }
    }

    return res.status(result.success ? 200 : 400).json(result);
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: redactSecrets(err?.message || 'The post was not scheduled.', [token]),
    });
  }
});

app.patch('/api/buffer/posts/:id', requireAuth, async (req, res) => {
  const activeOrg = await resolveActiveOrganization(req.authUser!);
  if (!hasMinOrgRole(activeOrg.role, 'editor')) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'Viewer role cannot edit posts in this organization.',
    });
  }
  const bufferPostId = String(req.params.id || '');
  const owningOrgs = await findPostOrgsByBufferPostId(bufferPostId);
  if (owningOrgs.length > 0 && !owningOrgs.includes(activeOrg.id)) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'This post belongs to a different organization.',
    });
  }
  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Buffer API key is not connected.' });
  }

  try {
    const result = await updateBufferGraphQLPost(token, bufferPostId, {
      text: req.body?.text,
      dueAt: req.body?.dueAt,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: redactSecrets(err?.message || 'Could not update post in Buffer.', [token]),
    });
  }
});

app.delete('/api/buffer/posts/:id', requireAuth, async (req, res) => {
  const activeOrg = await resolveActiveOrganization(req.authUser!);
  if (!hasMinOrgRole(activeOrg.role, 'editor')) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'Viewer role cannot delete posts in this organization.',
    });
  }
  const bufferPostId = String(req.params.id || '');
  const owningOrgs = await findPostOrgsByBufferPostId(bufferPostId);
  if (owningOrgs.length > 0 && !owningOrgs.includes(activeOrg.id)) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN',
      error: 'This post belongs to a different organization.',
    });
  }
  const { bufferToken: token } = await getUserCredentials(req.authUser!.id);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Buffer API key is not connected.' });
  }

  try {
    const result = await deleteBufferGraphQLPost(token, bufferPostId);
    return res.json(result);
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: redactSecrets(err?.message || 'Could not delete post in Buffer.', [token]),
    });
  }
});

// ==========================================
// 3. Video Upload & Gemini Real Video Analysis
// ==========================================

// Single-upload helper when user wants to upload a video for scheduling (e.g. manual title mode)
app.post('/api/videos/upload', requireAuth, (req, res) => {
  upload.single('video')(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      return res.status(uploadErr?.statusCode || 415).json({
        success: false,
        errorCode: uploadErr?.errorCode || 'UNSUPPORTED_VIDEO_FORMAT',
        retryable: false,
        error:
          uploadErr?.message ||
          'Video format unsupported. Upload a valid MP4, MOV, WebM, MPEG, AVI, or 3GP video.',
      });
    }

    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          errorCode: 'UNSUPPORTED_VIDEO_FORMAT',
          retryable: false,
          error: 'No video file provided.',
        });
      }
      if (req.file.size <= 0) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore
        }
        return res.status(415).json({
          success: false,
          errorCode: 'UNSUPPORTED_VIDEO_FORMAT',
          retryable: false,
          error: 'Video format unsupported: Uploaded file is empty (0 bytes).',
        });
      }

      const activeOrg = await resolveActiveOrganization(req.authUser!);
      if (!hasMinOrgRole(activeOrg.role, 'editor')) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore
        }
        return res.status(403).json({
          success: false,
          errorCode: 'FORBIDDEN',
          error: 'Viewer role cannot upload videos in this organization.',
        });
      }

      const normalizedMime =
        normalizeVideoMimeType(req.file.mimetype, req.file.originalname) || 'video/mp4';
      const uploadId = crypto.randomBytes(10).toString('hex');
      const mediaToken = crypto.randomBytes(18).toString('hex');
      const contentHash = await computeFileSha256(req.file.path);

      mediaRegistry.set(uploadId, {
        uploadId,
        ownerUserId: req.authUser!.id,
        organizationId: activeOrg.id,
        mediaToken,
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: normalizedMime,
        size: req.file.size,
        contentHash,
        createdAt: Date.now(),
      });
      scheduleTempFileCleanup(uploadId, 30 * 60 * 1000);

      return res.json({
        success: true,
        uploadId,
        publicVideoUrl: buildPublicMediaUrl(req, uploadId, mediaToken),
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        errorCode: 'VIDEO_PROCESSING_FAILED',
        retryable: false,
        error: err?.message || 'This video could not be processed. Try a supported video file.',
      });
    }
  });
});

// Upload + Real Gemini Files API Video Understanding (also supports { uploadId, regenerate })
app.post('/api/gemini/analyze-video', requireAuth, (req, res) => {
  req.setTimeout(240000);
  res.setTimeout(240000);

  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    upload.single('video')(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        return res.status(uploadErr?.statusCode || 415).json({
          success: false,
          errorCode: uploadErr?.errorCode || 'UNSUPPORTED_VIDEO_FORMAT',
          retryable: false,
          error:
            uploadErr?.message ||
            'Video format unsupported. Upload a valid MP4, MOV, WebM, MPEG, AVI, or 3GP video.',
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          errorCode: 'UNSUPPORTED_VIDEO_FORMAT',
          retryable: false,
          error: 'No video file provided.',
        });
      }

      if (req.file.size <= 0) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore
        }
        return res.status(415).json({
          success: false,
          errorCode: 'UNSUPPORTED_VIDEO_FORMAT',
          retryable: false,
          error: 'Video format unsupported: Uploaded file is empty (0 bytes).',
        });
      }

      const normalizedMime = normalizeVideoMimeType(req.file.mimetype, req.file.originalname);
      if (!normalizedMime) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore
        }
        return res.status(415).json({
          success: false,
          errorCode: 'UNSUPPORTED_VIDEO_FORMAT',
          retryable: false,
          error:
            'Video format unsupported. Upload a valid MP4, MOV, WebM, MPEG, AVI, or 3GP video.',
        });
      }

      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const uploadId = crypto.randomBytes(10).toString('hex');
      const mediaToken = crypto.randomBytes(18).toString('hex');
      const contentHash = await computeFileSha256(req.file.path);

      mediaRegistry.set(uploadId, {
        uploadId,
        ownerUserId: req.authUser!.id,
        organizationId: activeOrg.id,
        mediaToken,
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: normalizedMime,
        size: req.file.size,
        contentHash,
        createdAt: Date.now(),
      });
      scheduleTempFileCleanup(uploadId, 30 * 60 * 1000);

      const publicVideoUrl = buildPublicMediaUrl(req, uploadId, mediaToken);
      const effectiveAiCreds = await resolveEffectiveOrgAiCredentials(
        req.authUser!.id,
        activeOrg.id
      );
      const geminiKey = effectiveAiCreds.geminiKey;

      if (!geminiKey) {
        return res.status(401).json({
          success: false,
          errorCode: 'INVALID_API_KEY',
          retryable: false,
          requiresGeminiKey: true,
          uploadId,
          publicVideoUrl,
          error: 'Google Gemini API key is not configured. Add your key in Settings → AI Providers → Google Gemini to enable video analysis.',
        });
      }

      try {
        const analysis = await analyzeVideoWithGemini({
          apiKey: geminiKey,
          uploadId,
          filePath: req.file.path,
          mimeType: normalizedMime,
          originalName: req.file.originalname,
          contentHash,
          regenerate: false,
        });

        return res.json({
          success: true,
          uploadId,
          publicVideoUrl,
          ...analysis,
        });
      } catch (err: any) {
        const isServiceErr = err instanceof GeminiServiceError;
        const status = isServiceErr ? err.httpStatus : 500;
        const errorCode = isServiceErr ? err.errorCode : 'UNKNOWN_ERROR';
        return res.status(status).json({
          success: false,
          errorCode,
          retryable: isServiceErr ? err.retryable : true,
          requiresGeminiKey: errorCode === 'INVALID_API_KEY',
          model: isServiceErr ? err.model : undefined,
          uploadId,
          publicVideoUrl,
          error: redactSecrets(
            err?.message || 'Gemini failed to analyze this video. Please retry.',
            [geminiKey]
          ),
        });
      }
    });
    return;
  }

  // JSON retry or regeneration using existing uploadId (verified against ownerUserId)
  (async () => {
    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const effectiveAiCreds = await resolveEffectiveOrgAiCredentials(
      req.authUser!.id,
      activeOrg.id
    );
    const geminiKey = effectiveAiCreds.geminiKey;
    const { uploadId, regenerate = true } = req.body || {};

    if (!geminiKey) {
      return res.status(401).json({
        success: false,
        errorCode: 'INVALID_API_KEY',
        retryable: false,
        requiresGeminiKey: true,
        error: 'Google Gemini API key is not configured. Add your key in Settings → AI Providers → Google Gemini to enable video analysis.',
      });
    }
    const mediaRec = uploadId ? mediaRegistry.get(String(uploadId)) : undefined;
    if (
      !mediaRec ||
      mediaRec.ownerUserId !== req.authUser!.id ||
      mediaRec.organizationId !== activeOrg.id
    ) {
      return res.status(404).json({
        success: false,
        errorCode: 'VIDEO_EXPIRED',
        retryable: false,
        error: 'Video session expired. Please re-select the video file.',
      });
    }

    try {
      const analysis = await analyzeVideoWithGemini({
        apiKey: geminiKey,
        uploadId: mediaRec.uploadId,
        filePath: mediaRec.filePath,
        mimeType: mediaRec.mimeType,
        originalName: mediaRec.originalName,
        contentHash: mediaRec.contentHash,
        regenerate: Boolean(regenerate),
      });

      return res.json({
        success: true,
        uploadId: mediaRec.uploadId,
        publicVideoUrl: buildPublicMediaUrl(req, mediaRec.uploadId, mediaRec.mediaToken),
        ...analysis,
      });
    } catch (err: any) {
      const isServiceErr = err instanceof GeminiServiceError;
      const status = isServiceErr ? err.httpStatus : 500;
      const errorCode = isServiceErr ? err.errorCode : 'UNKNOWN_ERROR';
      return res.status(status).json({
        success: false,
        errorCode,
        retryable: isServiceErr ? err.retryable : true,
        requiresGeminiKey: errorCode === 'INVALID_API_KEY',
        model: isServiceErr ? err.model : undefined,
        uploadId: mediaRec.uploadId,
        publicVideoUrl: buildPublicMediaUrl(req, mediaRec.uploadId, mediaRec.mediaToken),
        error: redactSecrets(
          err?.message || 'Gemini failed to analyze this video. Please retry.',
          [geminiKey]
        ),
      });
    }
  })();
});

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    model: PREFERRED_GEMINI_VIDEO_MODEL,
    textAiConfigured: Boolean(
      (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim() &&
        (process.env.CLOUDFLARE_API_TOKEN || '').trim()
    ),
  });
});

// Setup Vite middleware in dev or static serving in prod
async function startServer() {
  await initDatabase();
  await initOrganizationSchema();
  await initWebsiteSchema();
  await initPlatformEnhancementsSchema();
  await initRoadmapSchema();

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.join(__dirname, 'dist');

  if (!isProd && !fs.existsSync(distPath)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use('/Buffer-AutoPost', express.static(distPath));
    app.use(express.static(distPath));
    const indexHtmlPath = path.join(distPath, 'index.html');
    const expressIndexHtml = fs.existsSync(indexHtmlPath)
      ? fs
          .readFileSync(indexHtmlPath, 'utf8')
          .replace(/(href|src)="(\.\/|\/Buffer-AutoPost\/)/g, '$1="/')
      : null;
    app.get('*', (_req, res) => {
      if (expressIndexHtml) {
        res.type('html').send(expressIndexHtml);
      } else {
        res.sendFile(indexHtmlPath);
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AutoBuffer Video Studio server running at http://0.0.0.0:${port}`);
  });
}

startServer();
