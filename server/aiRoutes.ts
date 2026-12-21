import type { Express } from 'express';
import {
  CloudflareAiError,
  generateAiText,
  getPublicAiStatus,
  normalizeTextTask,
} from './aiProvider.js';
import { requireAuth } from './authRoutes.js';
import { redactSecrets } from './cookies.js';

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
  app.get('/api/ai/status', requireAuth, async (_req, res) => {
    try {
      const status = await getPublicAiStatus();
      return res.json({ success: true, ...status });
    } catch {
      return res.status(500).json({
        success: false,
        error: 'Could not determine AI provider availability.',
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
