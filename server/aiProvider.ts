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
import { PREFERRED_GEMINI_VIDEO_MODEL } from './geminiService.js';

export type TextAiProviderId = 'cloudflare';
export type VideoAiProviderId = 'gemini';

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
}

export const AI_PROVIDER_ROUTING = {
  text: 'cloudflare' as TextAiProviderId,
  video: 'gemini' as VideoAiProviderId,
} as const;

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
    contextLines.length > 0
      ? `${contextLines.join('\n')}\n\nText:\n${input}`
      : input;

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
 * Routes all non-video text generation through Cloudflare Workers AI using server-side credentials.
 * Video uploads & visual analysis must continue calling analyzeVideoWithGemini() directly.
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

export async function getPublicAiStatus(): Promise<PublicAiStatus> {
  const cf = await getCloudflareConfigStatus();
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
  };
}

export async function getAdminAiProviderStatus(): Promise<AdminAiProviderStatus> {
  const cf = await getCloudflareConfigStatus();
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
  };
}

export {
  CloudflareAiError,
  setAdminCloudflareTextModel,
  testCloudflareConnection,
};
