import {
  CloudflareAiError,
  generateTextWithCloudflare,
  getCloudflareConfigStatus,
  getLastCloudflareConnectionTest,
  setAdminCloudflareTextModel,
  testCloudflareConnection,
  type CloudflareChatMessage,
  type CloudflareConfigStatus,
  type CloudflareConnectionTestResult,
} from './cloudflareAiService.js';
import { redactSecrets } from './cookies.js';
import { getSystemSetting, setSystemSetting, type AiTitleProviderId } from './db.js';
import { PREFERRED_GEMINI_VIDEO_MODEL } from './geminiService.js';

export type TextAiProviderId = 'cloudflare';
export type VideoAiProviderId = 'gemini';
export type ConcreteAiTitleProvider = 'cloudflare' | 'gemini' | 'openai' | 'deepseek';
export type { AiTitleProviderId };

export const SYSTEM_SETTING_DEFAULT_TITLE_PROVIDER = 'ai.default_title_provider';

export type TextGenerationTask = 'rewrite' | 'caption' | 'variations' | 'custom';

export interface TextGenerationRequest {
  task: TextGenerationTask;
  input: string;
  platform?: string;
  tone?: string;
  instructions?: string;
  maxTokens?: number;
}

export interface TextGenerationResponse {
  text: string;
  variations?: string[];
  provider: TextAiProviderId;
  model: string;
  latencyMs: number;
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

export interface AiTitleAlternativeStyle {
  style: string;
  title: string;
}

export interface AiTitleStudioResponse {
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

export class AiTitleProviderError extends Error {
  errorCode: string;
  httpStatus: number;
  provider: ConcreteAiTitleProvider;
  retryable: boolean;

  constructor(params: {
    message: string;
    errorCode: string;
    httpStatus: number;
    provider: ConcreteAiTitleProvider;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = 'AiTitleProviderError';
    this.errorCode = params.errorCode;
    this.httpStatus = params.httpStatus;
    this.provider = params.provider;
    this.retryable = Boolean(params.retryable);
  }
}

export interface PublicAiStatus {
  textProvider: {
    provider: TextAiProviderId;
    available: boolean;
    model: string;
    requiresUserKey: false;
  };
  videoProvider: {
    provider: VideoAiProviderId;
    preferredModel: string;
    requiresUserKey: true;
  };
  defaultTitleProvider: ConcreteAiTitleProvider;
  userPreferredTitleProvider?: AiTitleProviderId;
  titleProviders: {
    cloudflare: { available: boolean; model: string; requiresUserKey: false };
    gemini: { available: boolean; model: string; requiresUserKey: true };
    openai: { available: boolean; model: string; requiresUserKey: true };
    deepseek: { available: boolean; model: string; requiresUserKey: true };
  };
}

export interface AdminAiProviderStatus {
  textProvider: {
    provider: TextAiProviderId;
    capability: 'text-generation';
    cloudflare: CloudflareConfigStatus;
    lastTest: CloudflareConnectionTestResult | null;
  };
  videoProvider: {
    provider: VideoAiProviderId;
    capability: 'video-understanding';
    preferredModel: string;
    keyStorage: 'per-user-encrypted';
    note: string;
  };
  defaultTitleProvider: ConcreteAiTitleProvider;
}

export const AI_PROVIDER_ROUTING = {
  text: 'cloudflare' as TextAiProviderId,
  video: 'gemini' as VideoAiProviderId,
} as const;

const OPENAI_DEFAULT_MODEL = 'gpt-4o-mini';
const DEEPSEEK_DEFAULT_MODEL = 'deepseek-chat';
const GEMINI_TEXT_MODEL = 'gemini-2.5-flash';

const SYSTEM_PROMPTS: Record<TextGenerationTask, string> = {
  rewrite:
    'You are a concise social media editor. Rewrite the user text clearly and engagingly without adding hashtags unless already present, without quotes, and without preamble. Keep meaning intact and return only the rewritten text.',
  caption:
    'You are a concise social media copywriter. Polish the user input into one publish-ready caption/title tailored to the requested platform and tone. Do not invent facts or claim to have watched a video. Return only the caption text.',
  variations:
    'You are a concise social media copywriter. Generate exactly 3 distinct, punchy variations of the provided text on separate lines. No numbering, no bullets, no quotes, no preamble. Do not invent facts not present in the input.',
  custom:
    'You are a helpful, concise writing assistant for social media creators. Return clean plain text with no markdown code fences.',
};

const VALID_TASKS = new Set<TextGenerationTask>(['rewrite', 'caption', 'variations', 'custom']);

export function normalizeTextTask(raw: unknown): TextGenerationTask {
  const val = String(raw || 'rewrite').trim().toLowerCase() as TextGenerationTask;
  return VALID_TASKS.has(val) ? val : 'rewrite';
}

export function normalizeConcreteTitleProvider(raw: unknown): ConcreteAiTitleProvider | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'cloudflare' || val === 'gemini' || val === 'openai' || val === 'deepseek') {
    return val;
  }
  return null;
}

export async function getDefaultTitleProvider(): Promise<ConcreteAiTitleProvider> {
  try {
    const stored = await getSystemSetting<{ provider?: string }>(SYSTEM_SETTING_DEFAULT_TITLE_PROVIDER);
    const parsed = normalizeConcreteTitleProvider(stored?.provider);
    if (parsed) return parsed;
  } catch {
    // fallback cleanly
  }
  return 'cloudflare';
}

export async function setDefaultTitleProvider(
  provider: ConcreteAiTitleProvider,
  actorUserId: string
): Promise<ConcreteAiTitleProvider> {
  const normalized = normalizeConcreteTitleProvider(provider) || 'cloudflare';
  await setSystemSetting(SYSTEM_SETTING_DEFAULT_TITLE_PROVIDER, { provider: normalized }, actorUserId);
  return normalized;
}

function buildMessages(req: TextGenerationRequest): CloudflareChatMessage[] {
  const task = normalizeTextTask(req.task);
  const input = String(req.input || '').trim().slice(0, 4000);
  const platform = String(req.platform || '').trim().slice(0, 40);
  const tone = String(req.tone || '').trim().slice(0, 40);
  const instructions = String(req.instructions || '').trim().slice(0, 500);

  const contextLines: string[] = [];
  if (platform) contextLines.push(`Target platform: ${platform}`);
  if (tone) contextLines.push(`Tone: ${tone}`);
  if (instructions) contextLines.push(`Additional guidance: ${instructions}`);

  const userContent =
    contextLines.length > 0 ? `${contextLines.join('\n')}\n\nText:\n${input}` : input;

  return [
    { role: 'system', content: SYSTEM_PROMPTS[task] },
    { role: 'user', content: userContent },
  ];
}

function parseVariations(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["']|["']$/g, '').trim())
    .filter(Boolean)
    .slice(0, 3);
}

/**
 * Centralized text-generation entry point.
 * Video uploads & visual analysis always remain on geminiService.ts.
 */
export async function generateAiText(req: TextGenerationRequest): Promise<TextGenerationResponse> {
  const input = String(req.input || '').trim();
  if (!input) {
    throw new CloudflareAiError({
      message: 'Enter some text before asking AI to rewrite or generate copy.',
      errorCode: 'BAD_REQUEST',
      httpStatus: 400,
      retryable: false,
      model: '',
    });
  }

  const task = normalizeTextTask(req.task);
  const result = await generateTextWithCloudflare({
    messages: buildMessages({ ...req, task, input }),
    maxTokens: task === 'variations' ? 320 : req.maxTokens ?? 260,
    temperature: task === 'variations' ? 0.8 : 0.55,
    stage: `aiProvider:${task}`,
  });

  if (task === 'variations') {
    const variations = parseVariations(result.text);
    return {
      text: variations[0] || result.text,
      variations,
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
    };
  }

  const cleaned = result.text.replace(/^["']|["']$/g, '').trim();
  return {
    text: cleaned || result.text,
    provider: result.provider,
    model: result.model,
    latencyMs: result.latencyMs,
  };
}

const YOUTUBE_SEO_SYSTEM_PROMPT = `You are an expert YouTube SEO strategist and video title copywriter.
Analyze the video topic, description, channel niche, target audience, keywords, transcript notes, and tone.
Create searchable, clickable, non-clickbait YouTube video titles optimized for search intent, clarity, and mobile truncation (~60 characters).
Rules:
- Avoid ALL CAPS spam, exaggerated lies, or guaranteeing #1 search rankings.
- Focus on real search keywords naturally combined with a clear viewer curiosity or value proposition.
- Respond strictly as valid JSON with this exact schema:
{
  "recommendedTitle": "string (the #1 best balanced SEO + CTR title)",
  "titles": ["array of 6 to 10 distinct high-performing YouTube titles"],
  "seoReasoning": "string (concise 2-4 sentence explanation of search keyword placement and click-through appeal without inventing metrics)",
  "mainKeywords": ["4 to 8 primary & long-tail SEO keywords extracted or suggested for this video"],
  "alternativeStyles": [
    { "style": "Search / How-To", "title": "string" },
    { "style": "Curiosity / Story", "title": "string" },
    { "style": "Concise / Short-Form", "title": "string" },
    { "style": "List / Breakdown", "title": "string" }
  ]
}`;

function buildTitleStudioPrompt(req: AiTitleStudioRequest): string {
  const lines: string[] = [];
  if (req.channelName) lines.push(`Channel Name: ${req.channelName.trim().slice(0, 120)}`);
  if (req.niche) lines.push(`Channel Niche: ${req.niche.trim().slice(0, 160)}`);
  if (req.targetAudience) lines.push(`Target Audience: ${req.targetAudience.trim().slice(0, 180)}`);
  if (req.platform) lines.push(`Primary Platform: ${req.platform.trim().slice(0, 60)}`);
  if (req.tone) lines.push(`Desired Tone: ${req.tone.trim().slice(0, 80)}`);
  if (req.existingTitle) lines.push(`Existing Draft Title: ${req.existingTitle.trim().slice(0, 180)}`);
  lines.push(`Video Topic / Summary: ${req.topic.trim().slice(0, 1500)}`);
  if (req.videoDescription) {
    lines.push(`Video Description / Notes: ${req.videoDescription.trim().slice(0, 2000)}`);
  }
  if (req.transcript) {
    lines.push(`Transcript / Key Moments: ${req.transcript.trim().slice(0, 2500)}`);
  }
  if (req.keywords) {
    lines.push(`Target Keywords: ${req.keywords.trim().slice(0, 300)}`);
  }
  lines.push('\nReturn only the JSON object matching the required schema.');
  return lines.join('\n');
}

function parseTitleStudioJson(rawText: string, topicFallback: string): Omit<
  AiTitleStudioResponse,
  'provider' | 'requestedProvider' | 'model'
> {
  const cleanedFence = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: any = null;
  try {
    parsed = JSON.parse(cleanedFence);
  } catch {
    const startIdx = cleanedFence.indexOf('{');
    const endIdx = cleanedFence.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      try {
        parsed = JSON.parse(cleanedFence.slice(startIdx, endIdx + 1));
      } catch {
        parsed = null;
      }
    }
  }

  if (parsed && typeof parsed === 'object') {
    const titlesRaw: unknown[] = Array.isArray(parsed.titles) ? parsed.titles : [];
    const titles = titlesRaw
      .map((t) => String(t || '').trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean)
      .slice(0, 10);

    const recommendedTitle =
      typeof parsed.recommendedTitle === 'string' && parsed.recommendedTitle.trim()
        ? parsed.recommendedTitle.trim().replace(/^["']|["']$/g, '')
        : titles[0] || topicFallback.slice(0, 80);

    const mergedTitles = titles.includes(recommendedTitle)
      ? titles
      : [recommendedTitle, ...titles].slice(0, 10);

    const mainKeywords = Array.isArray(parsed.mainKeywords)
      ? parsed.mainKeywords.map((k: unknown) => String(k || '').trim()).filter(Boolean).slice(0, 10)
      : [];

    const alternativeStyles: AiTitleAlternativeStyle[] = Array.isArray(parsed.alternativeStyles)
      ? parsed.alternativeStyles
          .filter((item: any) => item && typeof item.title === 'string' && item.title.trim())
          .map((item: any) => ({
            style: String(item.style || 'Variation').trim(),
            title: String(item.title).trim(),
          }))
          .slice(0, 6)
      : [];

    return {
      recommendedTitle,
      titles: mergedTitles,
      seoReasoning:
        typeof parsed.seoReasoning === 'string' && parsed.seoReasoning.trim()
          ? parsed.seoReasoning.trim()
          : 'Balanced search keywords up front with a clear outcome suited for YouTube browse and search results.',
      mainKeywords,
      alternativeStyles,
      rawText,
    };
  }

  // Fallback line parser if model didn't return strict JSON
  const lines = cleanedFence
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["']|["']$/g, '').trim())
    .filter((l) => l.length > 4 && l.length <= 120)
    .slice(0, 8);
  const recommendedTitle = lines[0] || topicFallback.slice(0, 80);

  return {
    recommendedTitle,
    titles: lines.length > 0 ? lines : [recommendedTitle],
    seoReasoning: 'Generated structured title suggestions from the provided video details.',
    mainKeywords: [],
    alternativeStyles: [],
    rawText,
  };
}

async function callOpenAiCompatibleProvider(params: {
  provider: 'openai' | 'deepseek';
  apiKey: string;
  endpoint: string;
  model: string;
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  maxTokens?: number;
  temperature?: number;
}): Promise<{ text: string; model: string }> {
  const { provider, apiKey, endpoint, model, messages } = params;
  if (!apiKey.trim()) {
    throw new AiTitleProviderError({
      provider,
      errorCode: 'MISSING_API_KEY',
      httpStatus: 400,
      message:
        provider === 'openai'
          ? 'OpenAI (ChatGPT) is not connected. Add your OpenAI API key in Settings -> AI Providers.'
          : 'DeepSeek is not connected. Add your DeepSeek API key in Settings -> AI Providers.',
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: params.maxTokens ?? 700,
        temperature: params.temperature ?? 0.65,
      }),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let json: any = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }

    if (!response.ok) {
      const upstreamMsg = redactSecrets(
        String(json?.error?.message || json?.message || `HTTP ${response.status}`),
        [apiKey]
      );
      if (response.status === 401 || response.status === 403) {
        throw new AiTitleProviderError({
          provider,
          errorCode: 'INVALID_API_KEY',
          httpStatus: 401,
          message: `${provider === 'openai' ? 'OpenAI' : 'DeepSeek'} rejected the API key. Check your key in Settings -> AI Providers.`,
        });
      }
      if (response.status === 429) {
        throw new AiTitleProviderError({
          provider,
          errorCode: 'RATE_LIMITED',
          httpStatus: 429,
          retryable: true,
          message: `${provider === 'openai' ? 'OpenAI' : 'DeepSeek'} rate limit or quota exceeded: ${upstreamMsg}`,
        });
      }
      throw new AiTitleProviderError({
        provider,
        errorCode: 'UPSTREAM_ERROR',
        httpStatus: response.status >= 500 ? 502 : 400,
        retryable: response.status >= 500,
        message: `${provider === 'openai' ? 'OpenAI' : 'DeepSeek'} error: ${upstreamMsg}`,
      });
    }

    const text = String(json?.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      throw new AiTitleProviderError({
        provider,
        errorCode: 'EMPTY_RESPONSE',
        httpStatus: 502,
        retryable: true,
        message: `${provider === 'openai' ? 'OpenAI' : 'DeepSeek'} returned an empty response.`,
      });
    }

    return { text, model: String(json?.model || model) };
  } catch (err: any) {
    if (err instanceof AiTitleProviderError) throw err;
    if (err?.name === 'AbortError') {
      throw new AiTitleProviderError({
        provider,
        errorCode: 'TIMEOUT',
        httpStatus: 504,
        retryable: true,
        message: `${provider === 'openai' ? 'OpenAI' : 'DeepSeek'} request timed out. Please try again.`,
      });
    }
    throw new AiTitleProviderError({
      provider,
      errorCode: 'NETWORK_ERROR',
      httpStatus: 503,
      retryable: true,
      message: redactSecrets(
        `Could not reach ${provider === 'openai' ? 'OpenAI' : 'DeepSeek'}: ${err?.message || 'Network error'}`,
        [apiKey]
      ),
    });
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiTextProvider(params: {
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ text: string; model: string }> {
  const { apiKey, systemPrompt, userPrompt } = params;
  if (!apiKey.trim()) {
    throw new AiTitleProviderError({
      provider: 'gemini',
      errorCode: 'MISSING_API_KEY',
      httpStatus: 400,
      message: 'Gemini is not connected. Add your Gemini API key in Settings -> AI Providers.',
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TEXT_MODEL}:generateContent?key=${encodeURIComponent(
    apiKey.trim()
  )}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 900,
        },
      }),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let json: any = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }

    if (!response.ok) {
      const upstreamMsg = redactSecrets(
        String(json?.error?.message || `HTTP ${response.status}`),
        [apiKey]
      );
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new AiTitleProviderError({
          provider: 'gemini',
          errorCode: response.status === 400 && !/api key/i.test(upstreamMsg) ? 'BAD_REQUEST' : 'INVALID_API_KEY',
          httpStatus: response.status === 400 && !/api key/i.test(upstreamMsg) ? 400 : 401,
          message: `Gemini error: ${upstreamMsg}`,
        });
      }
      if (response.status === 429) {
        throw new AiTitleProviderError({
          provider: 'gemini',
          errorCode: 'RATE_LIMITED',
          httpStatus: 429,
          retryable: true,
          message: `Gemini rate limit exceeded: ${upstreamMsg}`,
        });
      }
      throw new AiTitleProviderError({
        provider: 'gemini',
        errorCode: 'UPSTREAM_ERROR',
        httpStatus: 502,
        retryable: true,
        message: `Gemini request failed: ${upstreamMsg}`,
      });
    }

    const parts = json?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p: any) => String(p?.text || '')).join('').trim()
      : '';
    if (!text) {
      throw new AiTitleProviderError({
        provider: 'gemini',
        errorCode: 'EMPTY_RESPONSE',
        httpStatus: 502,
        retryable: true,
        message: 'Gemini returned an empty response.',
      });
    }
    return { text, model: GEMINI_TEXT_MODEL };
  } catch (err: any) {
    if (err instanceof AiTitleProviderError) throw err;
    if (err?.name === 'AbortError') {
      throw new AiTitleProviderError({
        provider: 'gemini',
        errorCode: 'TIMEOUT',
        httpStatus: 504,
        retryable: true,
        message: 'Gemini request timed out. Please try again.',
      });
    }
    throw new AiTitleProviderError({
      provider: 'gemini',
      errorCode: 'NETWORK_ERROR',
      httpStatus: 503,
      retryable: true,
      message: redactSecrets(`Could not reach Gemini: ${err?.message || 'Network error'}`, [apiKey]),
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate YouTube SEO titles using the selected AI provider.
 * IMPORTANT: When the user explicitly selects 'gemini', 'openai', or 'deepseek',
 * this function will NEVER silently fall back to Cloudflare or another provider.
 */
export async function generateYouTubeSeoTitles(params: {
  request: AiTitleStudioRequest;
  credentials: {
    geminiKey: string;
    openaiKey: string;
    deepseekKey: string;
  };
  userPreferredProvider?: AiTitleProviderId;
}): Promise<AiTitleStudioResponse> {
  const { request, credentials, userPreferredProvider } = params;
  const topic = String(request.topic || '').trim();
  if (!topic) {
    throw new AiTitleProviderError({
      provider: 'cloudflare',
      errorCode: 'BAD_REQUEST',
      httpStatus: 400,
      message: 'Describe your video topic before generating YouTube SEO titles.',
    });
  }

  const rawRequested = String(request.provider || 'auto').trim().toLowerCase();
  const requestedProvider: AiTitleProviderId =
    rawRequested === 'cloudflare' ||
    rawRequested === 'gemini' ||
    rawRequested === 'openai' ||
    rawRequested === 'deepseek'
      ? rawRequested
      : 'auto';

  let targetProvider: ConcreteAiTitleProvider;
  if (requestedProvider === 'auto') {
    const preferredExplicit = normalizeConcreteTitleProvider(userPreferredProvider);
    if (preferredExplicit) {
      targetProvider = preferredExplicit;
    } else {
      targetProvider = await getDefaultTitleProvider();
    }
  } else {
    targetProvider = requestedProvider;
  }

  const userPrompt = buildTitleStudioPrompt(request);

  if (targetProvider === 'cloudflare') {
    const cfRes = await generateTextWithCloudflare({
      messages: [
        { role: 'system', content: YOUTUBE_SEO_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      maxTokens: 780,
      temperature: 0.65,
      stage: 'aiProvider:titleStudio',
    });
    const parsed = parseTitleStudioJson(cfRes.text, topic);
    return {
      provider: 'cloudflare',
      requestedProvider,
      model: cfRes.model,
      ...parsed,
    };
  }

  if (targetProvider === 'gemini') {
    const geminiRes = await callGeminiTextProvider({
      apiKey: credentials.geminiKey,
      systemPrompt: YOUTUBE_SEO_SYSTEM_PROMPT,
      userPrompt,
    });
    const parsed = parseTitleStudioJson(geminiRes.text, topic);
    return {
      provider: 'gemini',
      requestedProvider,
      model: geminiRes.model,
      ...parsed,
    };
  }

  if (targetProvider === 'openai') {
    const openAiRes = await callOpenAiCompatibleProvider({
      provider: 'openai',
      apiKey: credentials.openaiKey,
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: OPENAI_DEFAULT_MODEL,
      messages: [
        { role: 'system', content: YOUTUBE_SEO_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      maxTokens: 780,
      temperature: 0.65,
    });
    const parsed = parseTitleStudioJson(openAiRes.text, topic);
    return {
      provider: 'openai',
      requestedProvider,
      model: openAiRes.model,
      ...parsed,
    };
  }

  const deepseekRes = await callOpenAiCompatibleProvider({
    provider: 'deepseek',
    apiKey: credentials.deepseekKey,
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: DEEPSEEK_DEFAULT_MODEL,
    messages: [
      { role: 'system', content: YOUTUBE_SEO_SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    maxTokens: 780,
    temperature: 0.65,
  });
  const parsed = parseTitleStudioJson(deepseekRes.text, topic);
  return {
    provider: 'deepseek',
    requestedProvider,
    model: deepseekRes.model,
    ...parsed,
  };
}

export async function testTitleProviderConnection(params: {
  provider: ConcreteAiTitleProvider;
  apiKey?: string;
}): Promise<{
  success: boolean;
  provider: ConcreteAiTitleProvider;
  model: string;
  latencyMs: number;
  error?: string;
}> {
  const startedAt = Date.now();
  const { provider, apiKey } = params;

  if (provider === 'cloudflare') {
    const res = await testCloudflareConnection();
    return {
      success: res.success,
      provider: 'cloudflare',
      model: res.model,
      latencyMs: res.latencyMs,
      error: res.error,
    };
  }

  try {
    if (provider === 'gemini') {
      const out = await callGeminiTextProvider({
        apiKey: apiKey || '',
        systemPrompt: 'Respond with OK.',
        userPrompt: 'Ping.',
      });
      return {
        success: true,
        provider: 'gemini',
        model: out.model,
        latencyMs: Date.now() - startedAt,
      };
    }

    if (provider === 'openai') {
      const out = await callOpenAiCompatibleProvider({
        provider: 'openai',
        apiKey: apiKey || '',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        model: OPENAI_DEFAULT_MODEL,
        messages: [
          { role: 'system', content: 'Respond with OK.' },
          { role: 'user', content: 'Ping.' },
        ],
        maxTokens: 8,
        temperature: 0,
      });
      return {
        success: true,
        provider: 'openai',
        model: out.model,
        latencyMs: Date.now() - startedAt,
      };
    }

    const out = await callOpenAiCompatibleProvider({
      provider: 'deepseek',
      apiKey: apiKey || '',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: DEEPSEEK_DEFAULT_MODEL,
      messages: [
        { role: 'system', content: 'Respond with OK.' },
        { role: 'user', content: 'Ping.' },
      ],
      maxTokens: 8,
      temperature: 0,
    });
    return {
      success: true,
      provider: 'deepseek',
      model: out.model,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    return {
      success: false,
      provider,
      model:
        provider === 'openai'
          ? OPENAI_DEFAULT_MODEL
          : provider === 'deepseek'
          ? DEEPSEEK_DEFAULT_MODEL
          : GEMINI_TEXT_MODEL,
      latencyMs: Date.now() - startedAt,
      error: redactSecrets(err?.message || 'Connection test failed.', [apiKey]),
    };
  }
}

export async function getPublicAiStatus(options?: {
  hasGeminiKey?: boolean;
  hasOpenaiKey?: boolean;
  hasDeepseekKey?: boolean;
  userPreferredTitleProvider?: AiTitleProviderId;
}): Promise<PublicAiStatus> {
  const [cf, defaultTitleProvider] = await Promise.all([
    getCloudflareConfigStatus(),
    getDefaultTitleProvider(),
  ]);
  return {
    textProvider: {
      provider: AI_PROVIDER_ROUTING.text,
      available: cf.configured,
      model: cf.activeModel,
      requiresUserKey: false,
    },
    videoProvider: {
      provider: AI_PROVIDER_ROUTING.video,
      preferredModel: PREFERRED_GEMINI_VIDEO_MODEL,
      requiresUserKey: true,
    },
    defaultTitleProvider,
    userPreferredTitleProvider: options?.userPreferredTitleProvider || 'auto',
    titleProviders: {
      cloudflare: {
        available: cf.configured,
        model: cf.activeModel,
        requiresUserKey: false,
      },
      gemini: {
        available: Boolean(options?.hasGeminiKey),
        model: GEMINI_TEXT_MODEL,
        requiresUserKey: true,
      },
      openai: {
        available: Boolean(options?.hasOpenaiKey),
        model: OPENAI_DEFAULT_MODEL,
        requiresUserKey: true,
      },
      deepseek: {
        available: Boolean(options?.hasDeepseekKey),
        model: DEEPSEEK_DEFAULT_MODEL,
        requiresUserKey: true,
      },
    },
  };
}

export async function getAdminAiProviderStatus(): Promise<AdminAiProviderStatus> {
  const [cf, defaultTitleProvider] = await Promise.all([
    getCloudflareConfigStatus(),
    getDefaultTitleProvider(),
  ]);
  return {
    textProvider: {
      provider: AI_PROVIDER_ROUTING.text,
      capability: 'text-generation',
      cloudflare: cf,
      lastTest: getLastCloudflareConnectionTest(),
    },
    videoProvider: {
      provider: AI_PROVIDER_ROUTING.video,
      capability: 'video-understanding',
      preferredModel: PREFERRED_GEMINI_VIDEO_MODEL,
      keyStorage: 'per-user-encrypted',
      note: 'Uploaded videos always stay on the Gemini Files API workflow and are never sent to text-only Cloudflare models.',
    },
    defaultTitleProvider,
  };
}

export {
  CloudflareAiError,
  setAdminCloudflareTextModel,
  testCloudflareConnection,
};
