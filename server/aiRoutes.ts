import type { Express } from 'express';
import {
  AiTitleProviderError,
  CloudflareAiError,
  generateAiText,
  generateYouTubeSeoTitles,
  getPublicAiStatus,
  normalizeConcreteTitleProvider,
  normalizeTextTask,
  testTitleProviderConnection,
} from './aiProvider.js';
import { requireAuth } from './authRoutes.js';
import { redactSecrets } from './cookies.js';
import { getUserPreferences, normalizeAiTitleProvider, saveUserPreferences } from './db.js';
import { resolveActiveOrganization } from './organizationRoutes.js';
import { logAiUsage, resolveEffectiveOrgAiCredentials } from './teamEnhancementsRoutes.js';

// Simple per-user sliding window rate limiter to protect shared Cloudflare Workers AI Neurons
const userTextRateLimit = new Map<string, number[]>();
const TEXT_RATE_MAX = 20;
const TEXT_RATE_WINDOW_MS = 60 * 1000;

function allowTextGeneration(userId: string): boolean {
  const now = Date.now();
  const timestamps = (userTextRateLimit.get(userId) || []).filter(
    (ts) => now - ts < TEXT_RATE_WINDOW_MS
  );
  if (timestamps.length >= TEXT_RATE_MAX) {
    userTextRateLimit.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  userTextRateLimit.set(userId, timestamps);
  return true;
}

export function registerAiRoutes(app: Express) {
  // Safe, non-secret capability overview for authenticated studio users
  app.get('/api/ai/status', requireAuth, async (req, res) => {
    try {
      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const [creds, prefs] = await Promise.all([
        resolveEffectiveOrgAiCredentials(req.authUser!.id, activeOrg.id),
        getUserPreferences(req.authUser!.id),
      ]);
      const status = await getPublicAiStatus({
        hasGeminiKey: Boolean(creds.geminiKey),
        hasOpenaiKey: Boolean(creds.openaiKey),
        hasDeepseekKey: Boolean(creds.deepseekKey),
        userPreferredTitleProvider:
          prefs.preferredAiTitleProvider === 'auto' && creds.teamDefaultProvider !== 'auto'
            ? creds.teamDefaultProvider
            : prefs.preferredAiTitleProvider,
      });
      return res.json({
        success: true,
        ...status,
        keySources: creds.keySources,
        teamDefaultProvider: creds.teamDefaultProvider,
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not determine AI provider availability.',
      });
    }
  });

  // Update user's default Title Studio AI provider preference
  app.put('/api/ai/preference', requireAuth, async (req, res) => {
    try {
      const preferred = normalizeAiTitleProvider(req.body?.preferredAiTitleProvider);
      const updated = await saveUserPreferences(req.authUser!.id, {
        preferredAiTitleProvider: preferred,
      });
      return res.json({
        success: true,
        preferredAiTitleProvider: updated.preferredAiTitleProvider,
      });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Failed to save AI provider preference.',
      });
    }
  });

  // Live connection test for any supported provider (never exposes API keys)
  app.post('/api/ai/test-provider', requireAuth, async (req, res) => {
    const provider = normalizeConcreteTitleProvider(req.body?.provider);
    if (!provider) {
      return res.status(400).json({
        success: false,
        error: 'Choose a valid provider (cloudflare, gemini, openai, or deepseek).',
      });
    }

    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const creds = await resolveEffectiveOrgAiCredentials(req.authUser!.id, activeOrg.id);
    const suppliedKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const apiKey =
      suppliedKey ||
      (provider === 'gemini'
        ? creds.geminiKey
        : provider === 'openai'
        ? creds.openaiKey
        : provider === 'deepseek'
        ? creds.deepseekKey
        : '');

    const result = await testTitleProviderConnection({ provider, apiKey });
    return res.status(result.success ? 200 : 400).json(result);
  });

  // Multi-provider YouTube SEO Title Studio generator
  app.post('/api/ai/generate-titles', requireAuth, async (req, res) => {
    const userId = req.authUser!.id;
    if (!allowTextGeneration(userId)) {
      return res.status(429).json({
        success: false,
        errorCode: 'RATE_LIMITED',
        retryable: true,
        error: 'Too many AI title requests. Please wait a minute before trying again.',
      });
    }

    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    if (!topic) {
      return res.status(400).json({
        success: false,
        errorCode: 'BAD_REQUEST',
        error: 'Describe your video topic or summary before generating titles.',
      });
    }

    const activeOrg = await resolveActiveOrganization(req.authUser!);
    const [creds, prefs] = await Promise.all([
      resolveEffectiveOrgAiCredentials(userId, activeOrg.id),
      getUserPreferences(userId),
    ]);
    const startedAt = Date.now();

    try {
      const result = await generateYouTubeSeoTitles({
        request: {
          provider: req.body?.provider,
          channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
          niche: typeof req.body?.niche === 'string' ? req.body.niche : undefined,
          targetAudience:
            typeof req.body?.targetAudience === 'string' ? req.body.targetAudience : undefined,
          topic,
          videoDescription:
            typeof req.body?.videoDescription === 'string' ? req.body.videoDescription : undefined,
          transcript: typeof req.body?.transcript === 'string' ? req.body.transcript : undefined,
          keywords: typeof req.body?.keywords === 'string' ? req.body.keywords : undefined,
          tone: typeof req.body?.tone === 'string' ? req.body.tone : undefined,
          existingTitle:
            typeof req.body?.existingTitle === 'string' ? req.body.existingTitle : undefined,
          platform: typeof req.body?.platform === 'string' ? req.body.platform : undefined,
        },
        credentials: {
          geminiKey: creds.geminiKey,
          openaiKey: creds.openaiKey,
          deepseekKey: creds.deepseekKey,
        },
        userPreferredProvider:
          prefs.preferredAiTitleProvider === 'auto' && creds.teamDefaultProvider !== 'auto'
            ? creds.teamDefaultProvider
            : prefs.preferredAiTitleProvider,
      });

      const usedSource =
        result.provider === 'gemini' || result.provider === 'openai' || result.provider === 'deepseek'
          ? creds.keySources[result.provider] === 'team'
            ? 'team'
            : 'personal'
          : 'platform';

      logAiUsage({
        organizationId: activeOrg.id,
        userId,
        provider: result.provider,
        model: result.model,
        task: 'youtube_seo_titles',
        keySource: usedSource,
        latencyMs: Date.now() - startedAt,
        status: 'ok',
      });

      return res.json({
        success: true,
        ...result,
        keySource: usedSource,
      });
    } catch (err: any) {
      if (err instanceof AiTitleProviderError) {
        return res.status(err.httpStatus).json({
          success: false,
          provider: err.provider,
          errorCode: err.errorCode,
          retryable: err.retryable,
          error: redactSecrets(err.message, [
            creds.geminiKey,
            creds.openaiKey,
            creds.deepseekKey,
            process.env.CLOUDFLARE_API_TOKEN,
            process.env.CLOUDFLARE_ACCOUNT_ID,
          ]),
        });
      }
      if (err instanceof CloudflareAiError) {
        return res.status(err.httpStatus).json({
          success: false,
          provider: 'cloudflare',
          errorCode: err.errorCode,
          retryable: err.retryable,
          error: redactSecrets(err.message, [
            process.env.CLOUDFLARE_API_TOKEN,
            process.env.CLOUDFLARE_ACCOUNT_ID,
          ]),
        });
      }
      return res.status(503).json({
        success: false,
        errorCode: 'TRANSIENT_ERROR',
        retryable: true,
        error: redactSecrets(err?.message || 'AI Title Studio failed.', [
          creds.geminiKey,
          creds.openaiKey,
          creds.deepseekKey,
          process.env.CLOUDFLARE_API_TOKEN,
          process.env.CLOUDFLARE_ACCOUNT_ID,
        ]),
      });
    }
  });

  // Centralized text generation via Cloudflare Workers AI (no per-user API key required)
  // Note: Video uploads & visual analysis always remain on /api/gemini/analyze-video
  app.post('/api/ai/generate-text', requireAuth, async (req, res) => {
    const userId = req.authUser!.id;
    if (!allowTextGeneration(userId)) {
      return res.status(429).json({
        success: false,
        errorCode: 'RATE_LIMITED',
        retryable: true,
        error: 'Too many AI text requests. Please wait a minute before trying again.',
      });
    }

    const input =
      typeof req.body?.input === 'string'
        ? req.body.input
        : typeof req.body?.text === 'string'
        ? req.body.text
        : '';

    if (!input.trim()) {
      return res.status(400).json({
        success: false,
        errorCode: 'BAD_REQUEST',
        retryable: false,
        error: 'Enter some text before asking AI to rewrite or polish it.',
      });
    }

    if (input.length > 4000) {
      return res.status(400).json({
        success: false,
        errorCode: 'BAD_REQUEST',
        retryable: false,
        error: 'Text is too long. Keep it under 4,000 characters.',
      });
    }

    try {
      const activeOrg = await resolveActiveOrganization(req.authUser!);
      const result = await generateAiText({
        task: normalizeTextTask(req.body?.task),
        input,
        platform: typeof req.body?.platform === 'string' ? req.body.platform : undefined,
        tone: typeof req.body?.tone === 'string' ? req.body.tone : undefined,
        instructions:
          typeof req.body?.instructions === 'string' ? req.body.instructions : undefined,
        maxTokens:
          req.body?.maxTokens !== undefined ? Number(req.body.maxTokens) : undefined,
      });

      logAiUsage({
        organizationId: activeOrg.id,
        userId,
        provider: result.provider,
        model: result.model,
        task: normalizeTextTask(req.body?.task),
        keySource: 'platform',
        latencyMs: result.latencyMs,
        status: 'ok',
      });

      return res.json({
        success: true,
        text: result.text,
        variations: result.variations,
        provider: result.provider,
        model: result.model,
        latencyMs: result.latencyMs,
      });
    } catch (err: any) {
      const cfErr = err instanceof CloudflareAiError ? err : null;
      const status = cfErr ? cfErr.httpStatus : 503;
      const errorCode = cfErr ? cfErr.errorCode : 'TRANSIENT_ERROR';
      logAiUsage({
        organizationId: req.authUser?.activeOrgId || null,
        userId,
        provider: 'cloudflare',
        model: null,
        task: normalizeTextTask(req.body?.task),
        keySource: 'platform',
        status: 'error',
        errorCode,
      });
      const safeError = redactSecrets(
        err?.message || 'AI text generation is currently unavailable.',
        [process.env.CLOUDFLARE_API_TOKEN, process.env.CLOUDFLARE_ACCOUNT_ID]
      );
      return res.status(status).json({
        success: false,
        errorCode,
        retryable: cfErr ? cfErr.retryable : true,
        provider: 'cloudflare',
        error: safeError,
      });
    }
  });
}
