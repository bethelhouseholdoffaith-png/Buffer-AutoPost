import { redactSecrets } from './cookies.js';
import { deleteSystemSetting, getSystemSetting, setSystemSetting } from './db.js';

export const DEFAULT_CLOUDFLARE_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const SYSTEM_SETTING_CF_MODEL_KEY = 'ai.cloudflare.text_model';

export interface SupportedCloudflareModel {
  id: string;
  label: string;
  description: string;
}

export const SUPPORTED_CLOUDFLARE_TEXT_MODELS: readonly SupportedCloudflareModel[] = [
  {
    id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    label: 'Llama 3.3 70B Instruct (FP8 Fast)',
    description: 'Recommended default for captions, rewrites, hooks, and polished social copy.',
  },
  {
    id: '@cf/meta/llama-3.1-8b-instruct-fast',
    label: 'Llama 3.1 8B Instruct (Fast)',
    description: 'Lightweight option optimized for lower Neuron usage and rapid responses.',
  },
] as const;

export type CloudflareAiErrorCode =
  | 'MISSING_CREDENTIALS'
  | 'INVALID_CREDENTIALS'
  | 'MODEL_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'BAD_REQUEST'
  | 'EMPTY_RESPONSE'
  | 'TRANSIENT_ERROR';

export class CloudflareAiError extends Error {
  errorCode: CloudflareAiErrorCode;
  httpStatus: number;
  retryable: boolean;
  model: string;
  cfCode?: number;

  constructor(params: {
    message: string;
    errorCode: CloudflareAiErrorCode;
    httpStatus: number;
    retryable: boolean;
    model: string;
    cfCode?: number;
  }) {
    super(params.message);
    this.name = 'CloudflareAiError';
    this.errorCode = params.errorCode;
    this.httpStatus = params.httpStatus;
    this.retryable = params.retryable;
    this.model = params.model;
    this.cfCode = params.cfCode;
  }
}

export interface CloudflareChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CloudflareConfigStatus {
  configured: boolean;
  hasAccountId: boolean;
  hasApiToken: boolean;
  missingEnvVars: string[];
  activeModel: string;
  modelSource: 'admin' | 'env' | 'default';
  envModel: string | null;
  defaultModel: string;
  supportedModels: readonly SupportedCloudflareModel[];
}

export interface CloudflareGenerationResult {
  text: string;
  model: string;
  provider: 'cloudflare';
  latencyMs: number;
}

export interface CloudflareConnectionTestResult {
  success: boolean;
  model: string;
  latencyMs: number;
  checkedAt: number;
  error?: string;
  errorCode?: CloudflareAiErrorCode;
}

let lastConnectionTest: CloudflareConnectionTestResult | null = null;

export function getLastCloudflareConnectionTest(): CloudflareConnectionTestResult | null {
  return lastConnectionTest;
}

export function isValidCloudflareModelId(model: string): boolean {
  const trimmed = String(model || '').trim();
  if (!trimmed || trimmed.length > 140) return false;
  return /^@cf\/[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(trimmed);
}

function getRawCredentials(): { accountId: string; apiToken: string } {
  return {
    accountId: String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim(),
    apiToken: String(process.env.CLOUDFLARE_API_TOKEN || '').trim(),
  };
}

function safeRedact(message: string): string {
  const { accountId, apiToken } = getRawCredentials();
  return redactSecrets(message || '', [apiToken, accountId]);
}

function logSafeError(stage: string, model: string, errorCode: CloudflareAiErrorCode, status: number, detail: string) {
  console.error(
    `[Cloudflare AI] stage=${stage} model=${model} code=${errorCode} status=${status} msg=${safeRedact(detail).slice(0, 240)}`
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidAccountIdFormat(accountId: string): boolean {
  return /^[a-zA-Z0-9_-]{8,128}$/.test(accountId);
}

export async function resolveCloudflareTextModel(): Promise<{
  activeModel: string;
  modelSource: 'admin' | 'env' | 'default';
  envModel: string | null;
}> {
  const rawEnvModel = String(process.env.CLOUDFLARE_TEXT_MODEL || '').trim();
  const validEnvModel = rawEnvModel && isValidCloudflareModelId(rawEnvModel) ? rawEnvModel : null;

  try {
    const stored = await getSystemSetting<{ model?: string }>(SYSTEM_SETTING_CF_MODEL_KEY);
    const adminModel = typeof stored?.model === 'string' ? stored.model.trim() : '';
    if (adminModel && isValidCloudflareModelId(adminModel)) {
      return {
        activeModel: adminModel,
        modelSource: 'admin',
        envModel: validEnvModel,
      };
    }
  } catch {
    // Gracefully fall back to env/default if DB read is temporarily unavailable
  }

  if (validEnvModel) {
    return {
      activeModel: validEnvModel,
      modelSource: 'env',
      envModel: validEnvModel,
    };
  }

  return {
    activeModel: DEFAULT_CLOUDFLARE_TEXT_MODEL,
    modelSource: 'default',
    envModel: null,
  };
}

export async function setAdminCloudflareTextModel(
  model: string | null,
  actorUserId: string
): Promise<{
  activeModel: string;
  modelSource: 'admin' | 'env' | 'default';
  envModel: string | null;
}> {
  if (model === null || model.trim() === '') {
    await deleteSystemSetting(SYSTEM_SETTING_CF_MODEL_KEY);
    return await resolveCloudflareTextModel();
  }
  const trimmed = model.trim();
  if (!isValidCloudflareModelId(trimmed)) {
    throw new CloudflareAiError({
      message:
        'Invalid Cloudflare model ID. Use the format @cf/<vendor>/<model-name>, such as @cf/meta/llama-3.3-70b-instruct-fp8-fast.',
      errorCode: 'BAD_REQUEST',
      httpStatus: 400,
      retryable: false,
      model: trimmed.slice(0, 80),
    });
  }
  await setSystemSetting(SYSTEM_SETTING_CF_MODEL_KEY, { model: trimmed }, actorUserId);
  return await resolveCloudflareTextModel();
}

export async function getCloudflareConfigStatus(): Promise<CloudflareConfigStatus> {
  const { accountId, apiToken } = getRawCredentials();
  const hasAccountId = Boolean(accountId);
  const hasApiToken = Boolean(apiToken);
  const missingEnvVars: string[] = [];
  if (!hasAccountId) missingEnvVars.push('CLOUDFLARE_ACCOUNT_ID');
  if (!hasApiToken) missingEnvVars.push('CLOUDFLARE_API_TOKEN');

  const modelInfo = await resolveCloudflareTextModel();

  return {
    configured: hasAccountId && hasApiToken && isValidAccountIdFormat(accountId),
    hasAccountId,
    hasApiToken,
    missingEnvVars,
    activeModel: modelInfo.activeModel,
    modelSource: modelInfo.modelSource,
    envModel: modelInfo.envModel,
    defaultModel: DEFAULT_CLOUDFLARE_TEXT_MODEL,
    supportedModels: SUPPORTED_CLOUDFLARE_TEXT_MODELS,
  };
}

function classifyCloudflareHttpError(
  status: number,
  cfErrors: Array<{ code?: number; message?: string }> | undefined,
  model: string,
  stage: string
): CloudflareAiError {
  const firstErr = Array.isArray(cfErrors) && cfErrors.length > 0 ? cfErrors[0] : undefined;
  const cfCode = typeof firstErr?.code === 'number' ? firstErr.code : undefined;
  const rawMessage = safeRedact(String(firstErr?.message || `HTTP ${status}`));

  if (status === 401 || status === 403) {
    if (cfCode === 5035) {
      logSafeError(stage, model, 'MODEL_UNAVAILABLE', status, rawMessage);
      return new CloudflareAiError({
        message: 'The configured Cloudflare Workers AI model requires a paid Workers plan.',
        errorCode: 'MODEL_UNAVAILABLE',
        httpStatus: 403,
        retryable: false,
        model,
        cfCode,
      });
    }
    logSafeError(stage, model, 'INVALID_CREDENTIALS', status, rawMessage);
    return new CloudflareAiError({
      message: 'Cloudflare Workers AI authentication failed. Verify the backend API token and permissions.',
      errorCode: 'INVALID_CREDENTIALS',
      httpStatus: 502,
      retryable: false,
      model,
      cfCode,
    });
  }

  if (status === 429 || cfCode === 3036) {
    logSafeError(stage, model, 'RATE_LIMITED', status, rawMessage);
    return new CloudflareAiError({
      message: 'Cloudflare Workers AI rate limit or daily allocation reached. Please try again shortly.',
      errorCode: 'RATE_LIMITED',
      httpStatus: 429,
      retryable: cfCode !== 3036,
      model,
      cfCode,
    });
  }

  if (cfCode === 5007 || status === 404) {
    logSafeError(stage, model, 'MODEL_UNAVAILABLE', status, rawMessage);
    return new CloudflareAiError({
      message: `Cloudflare model "${model}" is unavailable or unrecognized. Select a supported instruct model.`,
      errorCode: 'MODEL_UNAVAILABLE',
      httpStatus: 400,
      retryable: false,
      model,
      cfCode,
    });
  }

  if (status >= 400 && status < 500) {
    logSafeError(stage, model, 'BAD_REQUEST', status, rawMessage);
    return new CloudflareAiError({
      message: `Cloudflare Workers AI rejected the request: ${rawMessage.slice(0, 160)}`,
      errorCode: 'BAD_REQUEST',
      httpStatus: 400,
      retryable: false,
      model,
      cfCode,
    });
  }

  logSafeError(stage, model, 'TRANSIENT_ERROR', status, rawMessage);
  return new CloudflareAiError({
    message: 'Cloudflare Workers AI is temporarily unavailable. Please retry in a moment.',
    errorCode: 'TRANSIENT_ERROR',
    httpStatus: 503,
    retryable: true,
    model,
    cfCode,
  });
}

function extractCloudflareText(payload: any): string {
  const result = payload?.result;
  if (typeof result === 'string') return result.trim();
  if (typeof result?.response === 'string') return result.response.trim();
  if (typeof result?.text === 'string') return result.text.trim();
  if (Array.isArray(result?.choices) && typeof result.choices[0]?.message?.content === 'string') {
    return result.choices[0].message.content.trim();
  }
  return '';
}

export async function generateTextWithCloudflare(params: {
  messages: CloudflareChatMessage[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
  stage?: string;
}): Promise<CloudflareGenerationResult> {
  const resolved = await resolveCloudflareTextModel();
  const model = params.model?.trim() || resolved.activeModel;
  const stage = params.stage || 'generateText';

  if (!isValidCloudflareModelId(model)) {
    throw new CloudflareAiError({
      message: 'Configured Cloudflare text model ID is invalid.',
      errorCode: 'BAD_REQUEST',
      httpStatus: 400,
      retryable: false,
      model: model.slice(0, 80),
    });
  }

  const { accountId, apiToken } = getRawCredentials();
  if (!accountId || !apiToken) {
    throw new CloudflareAiError({
      message:
        'Cloudflare Workers AI is not configured on the backend. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the server environment.',
      errorCode: 'MISSING_CREDENTIALS',
      httpStatus: 503,
      retryable: false,
      model,
    });
  }
  if (!isValidAccountIdFormat(accountId)) {
    throw new CloudflareAiError({
      message: 'Cloudflare account identifier in the backend environment is malformed.',
      errorCode: 'INVALID_CREDENTIALS',
      httpStatus: 503,
      retryable: false,
      model,
    });
  }

  const maxTokens = Math.min(1024, Math.max(8, Math.round(params.maxTokens ?? 400)));
  const temperature = Math.min(1.5, Math.max(0, params.temperature ?? 0.6));
  const timeoutMs = Math.min(60_000, Math.max(4_000, params.timeoutMs ?? 25_000));
  const maxRetries = Math.min(2, Math.max(0, params.maxRetries ?? 2));
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;

  const startedAt = Date.now();
  let lastError: CloudflareAiError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: params.messages,
          max_tokens: maxTokens,
          temperature,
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

      if (!response.ok || (json && json.success === false)) {
        throw classifyCloudflareHttpError(
          response.status,
          json?.errors,
          model,
          `${stage}:attempt_${attempt + 1}`
        );
      }

      const text = extractCloudflareText(json);
      if (!text) {
        logSafeError(`${stage}:attempt_${attempt + 1}`, model, 'EMPTY_RESPONSE', response.status, 'Empty response body');
        throw new CloudflareAiError({
          message: 'Cloudflare Workers AI returned an empty response. Please try again.',
          errorCode: 'EMPTY_RESPONSE',
          httpStatus: 502,
          retryable: true,
          model,
        });
      }

      return {
        text,
        model,
        provider: 'cloudflare',
        latencyMs: Date.now() - startedAt,
      };
    } catch (err: any) {
      let classified: CloudflareAiError;
      if (err instanceof CloudflareAiError) {
        classified = err;
      } else if (err?.name === 'AbortError') {
        logSafeError(`${stage}:attempt_${attempt + 1}`, model, 'TIMEOUT', 504, `Timed out after ${timeoutMs}ms`);
        classified = new CloudflareAiError({
          message: 'Cloudflare Workers AI request timed out. Please try again.',
          errorCode: 'TIMEOUT',
          httpStatus: 504,
          retryable: true,
          model,
        });
      } else {
        const msg = safeRedact(String(err?.message || 'Network error'));
        logSafeError(`${stage}:attempt_${attempt + 1}`, model, 'TRANSIENT_ERROR', 503, msg);
        classified = new CloudflareAiError({
          message: 'Could not reach Cloudflare Workers AI. Please retry shortly.',
          errorCode: 'TRANSIENT_ERROR',
          httpStatus: 503,
          retryable: true,
          model,
        });
      }

      lastError = classified;
      if (!classified.retryable || attempt >= maxRetries) {
        throw classified;
      }
      const backoffMs = 450 * Math.pow(2, attempt) + Math.floor(Math.random() * 200);
      await sleep(backoffMs);
    } finally {
      clearTimeout(timer);
    }
  }

  throw (
    lastError ||
    new CloudflareAiError({
      message: 'Cloudflare Workers AI request failed after retries.',
      errorCode: 'TRANSIENT_ERROR',
      httpStatus: 503,
      retryable: true,
      model,
    })
  );
}

export async function testCloudflareConnection(overrideModel?: string): Promise<CloudflareConnectionTestResult> {
  const checkedAt = Date.now();
  const startedAt = Date.now();
  const resolved = await resolveCloudflareTextModel();
  const model = overrideModel?.trim() || resolved.activeModel;

  try {
    const res = await generateTextWithCloudflare({
      model,
      messages: [
        { role: 'system', content: 'Respond with exactly OK.' },
        { role: 'user', content: 'Health check.' },
      ],
      maxTokens: 12,
      temperature: 0,
      timeoutMs: 12_000,
      maxRetries: 0,
      stage: 'connectionTest',
    });
    const outcome: CloudflareConnectionTestResult = {
      success: true,
      model: res.model,
      latencyMs: res.latencyMs,
      checkedAt,
    };
    lastConnectionTest = outcome;
    return outcome;
  } catch (err: any) {
    const outcome: CloudflareConnectionTestResult = {
      success: false,
      model,
      latencyMs: Date.now() - startedAt,
      checkedAt,
      error: safeRedact(err?.message || 'Cloudflare connection test failed.'),
      errorCode: err instanceof CloudflareAiError ? err.errorCode : 'TRANSIENT_ERROR',
    };
    lastConnectionTest = outcome;
    return outcome;
  }
}
