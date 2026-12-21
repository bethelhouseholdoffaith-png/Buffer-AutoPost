import { hashCredential, redactSecrets } from './cookies.js';

const BUFFER_GRAPHQL_URL = 'https://api.buffer.com';
const SESSION_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes per-session cache
const SCHEMA_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours schema introspection cache

export const GET_ACCOUNT_ORGANIZATIONS_QUERY = `
  query GetAccountOrganizations {
    account {
      organizations {
        id
        name
      }
    }
  }
`;

export const GET_ORGANIZATION_CHANNELS_QUERY = `
  query GetChannelPostingSlots($organizationId: OrganizationId!) {
    channels(input: { organizationId: $organizationId }) {
      id
      name
      displayName
      descriptor
      avatar
      service
      timezone
      isQueuePaused
      postingGoal {
        goal
      }
      postingSchedule {
        day
        paused
        times
      }
    }
  }
`;

export interface NormalizedPostingScheduleDay {
  day: string; // mon..sun
  rawDay: string;
  paused: boolean;
  times: string[];
}

export interface NormalizedBufferChannel {
  id: string;
  name: string;
  displayName?: string;
  handle: string;
  avatar?: string;
  service: string;
  timezone: string;
  isQueuePaused: boolean;
  organizationId: string;
  organizationName: string;
  postingSchedule: NormalizedPostingScheduleDay[];
  schedules: Array<{ days: string[]; times: string[]; paused: boolean }>;
  postingGoal: number;
}

export interface BufferRateLimitSnapshot {
  limit15m?: number;
  remaining15m?: number;
  limitDaily?: number;
  remainingDaily?: number;
  limitMonthly?: number;
  remainingMonthly?: number;
  resetSeconds?: number;
  retryAfterSeconds?: number;
  rawPolicy?: string;
  rawRateLimit?: string;
}

interface SessionCacheEntry {
  fetchedAt: number;
  organizations: Array<{ id: string; name: string }>;
  channels: NormalizedBufferChannel[];
  rateLimit: BufferRateLimitSnapshot;
}

interface SchemaCacheEntry {
  fetchedAt: number;
  createPostInputFields: Set<string>;
  mutationFields: Set<string>;
  postsArgs: Set<string>;
  postConnectionFields: Set<string>;
  pageInfoFields: Set<string>;
  postsFilterFields: Set<string>;
}

const sessionCache = new Map<string, SessionCacheEntry>();
const inFlightBootstrap = new Map<string, Promise<SessionCacheEntry>>();
const rateLimitedUntil = new Map<string, number>();
const schemaCache = new Map<string, SchemaCacheEntry>();
const inFlightMutations = new Set<string>();
const lastRateLimits = new Map<string, BufferRateLimitSnapshot>();

function normalizeDay(day: string): string {
  const clean = (day || '').trim().toLowerCase();
  if (clean.startsWith('sun')) return 'sun';
  if (clean.startsWith('mon')) return 'mon';
  if (clean.startsWith('tue')) return 'tue';
  if (clean.startsWith('wed')) return 'wed';
  if (clean.startsWith('thu')) return 'thu';
  if (clean.startsWith('fri')) return 'fri';
  if (clean.startsWith('sat')) return 'sat';
  return clean.slice(0, 3);
}

function deriveCleanHandle(ch: any): string {
  const raw = String(ch.descriptor || ch.displayName || '').trim();
  if (raw.startsWith('@') && raw.length > 1) return raw;
  if (raw && !raw.includes(' ')) return `@${raw.replace(/^@+/, '')}`;
  const slug = String(ch.name || ch.service || 'channel')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '') || 'channel';
  return `@${slug}`;
}

function parseRateLimitHeaders(headers: Headers, prev?: BufferRateLimitSnapshot): BufferRateLimitSnapshot {
  const snapshot: BufferRateLimitSnapshot = { ...(prev || {}) };

  const policy = headers.get('ratelimit-policy') || headers.get('x-ratelimit-policy');
  const rateLimit = headers.get('ratelimit') || headers.get('x-ratelimit');
  const retryAfter = headers.get('retry-after');
  const rem = headers.get('x-ratelimit-remaining');
  const lim = headers.get('x-ratelimit-limit');

  if (policy) snapshot.rawPolicy = policy;
  if (rateLimit) snapshot.rawRateLimit = rateLimit;

  if (rem && !isNaN(Number(rem))) {
    snapshot.remaining15m = Number(rem);
  }
  if (lim && !isNaN(Number(lim))) {
    snapshot.limit15m = Number(lim);
  }

  if (rateLimit) {
    const remMatch = rateLimit.match(/r(?:emaining)?=(\d+)/i);
    const resetMatch = rateLimit.match(/(?:t|reset)=(\d+)/i);
    if (remMatch) snapshot.remaining15m = Number(remMatch[1]);
    if (resetMatch) snapshot.resetSeconds = Number(resetMatch[1]);
  }
  if (policy) {
    const qMatches = Array.from(policy.matchAll(/q=(\d+)[^;]*;\s*w=(\d+)/gi));
    for (const m of qMatches) {
      const quota = Number(m[1]);
      const windowSec = Number(m[2]);
      if (windowSec <= 1200) snapshot.limit15m = quota;
      else if (windowSec <= 90000) snapshot.limitDaily = quota;
      else snapshot.limitMonthly = quota;
    }
  }

  if (retryAfter) {
    const secs = Number(retryAfter);
    snapshot.retryAfterSeconds = isNaN(secs) ? 60 : Math.max(1, secs);
  }

  return snapshot;
}

async function executeBufferGraphQL(
  token: string,
  query: string,
  variables?: Record<string, unknown>
): Promise<{ data: any; rateLimit: BufferRateLimitSnapshot }> {
  const tokenHash = hashCredential(token);
  const blockedUntil = rateLimitedUntil.get(tokenHash);
  if (blockedUntil && Date.now() < blockedUntil) {
    const waitSec = Math.ceil((blockedUntil - Date.now()) / 1000);
    const err = new Error(
      `Buffer is temporarily rate-limiting requests. Try again in ${waitSec} seconds.`
    ) as Error & { statusCode?: number; retryAfterSeconds?: number };
    err.statusCode = 429;
    err.retryAfterSeconds = waitSec;
    throw err;
  }

  const response = await fetch(BUFFER_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(variables ? { query, variables } : { query }),
  });

  const parsedLimits = parseRateLimitHeaders(response.headers, lastRateLimits.get(tokenHash));
  lastRateLimits.set(tokenHash, parsedLimits);

  if (response.status === 429) {
    const waitSec = parsedLimits.retryAfterSeconds || 60;
    rateLimitedUntil.set(tokenHash, Date.now() + waitSec * 1000);
    const err = new Error(
      `Buffer is temporarily rate-limiting requests. Try again in ${waitSec} seconds.`
    ) as Error & { statusCode?: number; retryAfterSeconds?: number };
    err.statusCode = 429;
    err.retryAfterSeconds = waitSec;
    throw err;
  }

  let json: any = null;
  try {
    json = await response.json();
  } catch {
    const err = new Error('Buffer API returned an unreadable response.') as Error & {
      statusCode?: number;
    };
    err.statusCode = response.status >= 400 ? response.status : 502;
    throw err;
  }

  if (!response.ok || (Array.isArray(json?.errors) && json.errors.length > 0)) {
    const firstErr = json?.errors?.[0];
    const extCode = String(firstErr?.extensions?.code || '').toUpperCase();
    const rawMsg =
      firstErr?.message ||
      json?.message ||
      `Buffer request failed (HTTP ${response.status}).`;
    const safeMsg = redactSecrets(String(rawMsg), [token]);
    const isAuthError =
      response.status === 401 ||
      response.status === 403 ||
      extCode === 'UNAUTHENTICATED' ||
      extCode === 'FORBIDDEN' ||
      /access token|unauthorized|unauthenticated/i.test(safeMsg);

    const err = new Error(safeMsg) as Error & { statusCode?: number };
    err.statusCode = isAuthError ? 401 : response.status >= 400 ? response.status : 400;
    throw err;
  }

  return { data: json.data, rateLimit: parsedLimits };
}

export function invalidateBufferSessionCache(token?: string) {
  if (!token) {
    sessionCache.clear();
    return;
  }
  const tokenHash = hashCredential(token);
  sessionCache.delete(tokenHash);
}

export function getStoredRateLimit(token: string): BufferRateLimitSnapshot {
  return lastRateLimits.get(hashCredential(token)) || {};
}

export async function fetchBufferBootstrap(
  token: string,
  options: { forceRefresh?: boolean } = {}
): Promise<SessionCacheEntry> {
  const tokenHash = hashCredential(token);

  if (!options.forceRefresh) {
    const cached = sessionCache.get(tokenHash);
    if (cached && Date.now() - cached.fetchedAt < SESSION_CACHE_TTL_MS) {
      return cached;
    }
  }

  const existingFlight = inFlightBootstrap.get(tokenHash);
  if (existingFlight) {
    return existingFlight;
  }

  const requestPromise = (async () => {
    try {
      const orgResp = await executeBufferGraphQL(token, GET_ACCOUNT_ORGANIZATIONS_QUERY);
      let latestRateLimit = orgResp.rateLimit;

      const rawOrgs = Array.isArray(orgResp.data?.account?.organizations)
        ? orgResp.data.account.organizations
        : [];

      const organizations: Array<{ id: string; name: string }> = [];
      const channels: NormalizedBufferChannel[] = [];

      for (const org of rawOrgs) {
        if (!org?.id) continue;
        organizations.push({ id: org.id, name: org.name || 'Workspace' });

        const chResp = await executeBufferGraphQL(token, GET_ORGANIZATION_CHANNELS_QUERY, {
          organizationId: org.id,
        });
        latestRateLimit = chResp.rateLimit;

        const rawChannels = Array.isArray(chResp.data?.channels) ? chResp.data.channels : [];
        for (const ch of rawChannels) {
          const isQueuePaused = Boolean(ch.isQueuePaused);
          const rawSchedule = Array.isArray(ch.postingSchedule) ? ch.postingSchedule : [];
          const normalizedDays: NormalizedPostingScheduleDay[] = rawSchedule.map((entry: any) => ({
            day: normalizeDay(entry.day || ''),
            rawDay: String(entry.day || ''),
            paused: Boolean(entry.paused),
            times: Array.isArray(entry.times) ? entry.times.filter(Boolean) : [],
          }));

          const legacySchedules = normalizedDays
            .filter((d) => d.times.length > 0)
            .map((d) => ({
              days: [d.day],
              times: d.times,
              paused: d.paused || isQueuePaused,
            }));

          const activeWeeklyGoal = normalizedDays.reduce((sum, d) => {
            if (d.paused || isQueuePaused) return sum;
            return sum + d.times.length;
          }, 0);
          const totalSlotCount = normalizedDays.reduce((sum, d) => sum + d.times.length, 0);
          const goalNumber =
            typeof ch.postingGoal?.goal === 'number' && ch.postingGoal.goal > 0
              ? ch.postingGoal.goal
              : activeWeeklyGoal > 0
              ? activeWeeklyGoal
              : totalSlotCount || 5;

          channels.push({
            id: ch.id,
            name: ch.name || ch.displayName || 'Channel',
            displayName: ch.displayName || ch.name,
            handle: deriveCleanHandle(ch),
            avatar: ch.avatar || undefined,
            service: String(ch.service || 'social').toLowerCase(),
            timezone: ch.timezone || 'UTC',
            isQueuePaused,
            organizationId: org.id,
            organizationName: org.name || 'Workspace',
            postingSchedule: normalizedDays,
            schedules: legacySchedules,
            postingGoal: goalNumber,
          });
        }
      }

      const entry: SessionCacheEntry = {
        fetchedAt: Date.now(),
        organizations,
        channels,
        rateLimit: latestRateLimit,
      };
      sessionCache.set(tokenHash, entry);
      return entry;
    } finally {
      inFlightBootstrap.delete(tokenHash);
    }
  })();

  inFlightBootstrap.set(tokenHash, requestPromise);
  return requestPromise;
}

async function getSchemaCapabilities(token: string): Promise<SchemaCacheEntry> {
  const tokenHash = hashCredential(token);
  const existing = schemaCache.get(tokenHash);
  if (existing && Date.now() - existing.fetchedAt < SCHEMA_CACHE_TTL_MS) {
    return existing;
  }

  const createPostInputFields = new Set<string>([
    'channelId',
    'text',
    'schedulingType',
    'mode',
    'dueAt',
    'assets',
    'needsApproval',
    'metadata',
  ]);
  const mutationFields = new Set<string>(['createPost', 'deletePost', 'editPost']);
  const postsArgs = new Set<string>(['input', 'first', 'after']);
  const postConnectionFields = new Set<string>(['edges', 'pageInfo']);
  const pageInfoFields = new Set<string>(['hasNextPage', 'endCursor']);
  const postsFilterFields = new Set<string>(['channelIds', 'status']);

  try {
    const query = `
      query InspectBufferCapabilities {
        postInput: __type(name: "CreatePostInput") {
          inputFields { name }
        }
        postsFilterType: __type(name: "PostsFilter") {
          inputFields { name }
        }
        postConnType: __type(name: "PostConnection") {
          fields { name }
        }
        pageInfoType: __type(name: "PageInfo") {
          fields { name }
        }
        queryType: __schema {
          queryType {
            fields {
              name
              args { name }
            }
          }
          mutationType {
            fields { name }
          }
        }
      }
    `;
    const { data } = await executeBufferGraphQL(token, query);
    if (Array.isArray(data?.postInput?.inputFields)) {
      createPostInputFields.clear();
      for (const f of data.postInput.inputFields) {
        createPostInputFields.add(f.name);
      }
    }
    if (Array.isArray(data?.queryType?.mutationType?.fields)) {
      mutationFields.clear();
      for (const f of data.queryType.mutationType.fields) {
        mutationFields.add(f.name);
      }
    }
    if (Array.isArray(data?.queryType?.queryType?.fields)) {
      const postsField = data.queryType.queryType.fields.find((f: any) => f.name === 'posts');
      if (postsField && Array.isArray(postsField.args)) {
        postsArgs.clear();
        for (const a of postsField.args) {
          postsArgs.add(a.name);
        }
      }
    }
    if (Array.isArray(data?.postsFilterType?.inputFields)) {
      postsFilterFields.clear();
      for (const f of data.postsFilterType.inputFields) {
        postsFilterFields.add(f.name);
      }
    }
    if (Array.isArray(data?.postConnType?.fields)) {
      postConnectionFields.clear();
      for (const f of data.postConnType.fields) {
        postConnectionFields.add(f.name);
      }
    }
    if (Array.isArray(data?.pageInfoType?.fields)) {
      pageInfoFields.clear();
      for (const f of data.pageInfoType.fields) {
        pageInfoFields.add(f.name);
      }
    }
  } catch {
    // Use safe schema-verified defaults if introspection fails
  }

  const entry: SchemaCacheEntry = {
    fetchedAt: Date.now(),
    createPostInputFields,
    mutationFields,
    postsArgs,
    postConnectionFields,
    pageInfoFields,
    postsFilterFields,
  };
  schemaCache.set(tokenHash, entry);
  return entry;
}

export interface CreateBufferPostParams {
  token: string;
  channelIds: string[];
  channelServices: Record<string, string>;
  text: string;
  videoUrl: string;
  thumbnailOffset?: number;
  schedulingType?: 'automatic' | 'custom';
  dueAt?: string;
  platformOptions?: any;
}

export async function createBufferGraphQLPosts(params: CreateBufferPostParams) {
  const {
    token,
    channelIds,
    channelServices,
    text,
    videoUrl,
    thumbnailOffset = 1500,
    schedulingType = 'automatic',
    dueAt,
    platformOptions = {},
  } = params;

  const tokenHash = hashCredential(token);
  const lockKey = `${tokenHash}:${channelIds.join(',')}:${text.trim().slice(0, 48)}:${dueAt || schedulingType}`;

  if (inFlightMutations.has(lockKey)) {
    const err = new Error(
      'This post is already being submitted to Buffer. Please wait a moment.'
    ) as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  inFlightMutations.add(lockKey);
  try {
    const { createPostInputFields } = await getSchemaCapabilities(token);
    const isCustom = schedulingType === 'custom' && Boolean(dueAt);

    const createPostMutation = `
      mutation CreateQueueVideoPost($input: CreatePostInput!) {
        createPost(input: $input) {
          ... on PostActionSuccess {
            post {
              id
              text
              dueAt
              status
            }
          }
          ... on MutationError {
            message
          }
        }
      }
    `;

    const results: Array<{
      channelId: string;
      success: boolean;
      post?: { id: string; text: string; dueAt?: string; status?: string };
      error?: string;
    }> = [];

    for (const channelId of channelIds) {
      const service = (channelServices[channelId] || '').toLowerCase();
      const postInput: Record<string, any> = {
        channelId,
        text: text.trim(),
        schedulingType: 'automatic',
        mode: isCustom ? 'customScheduled' : 'addToQueue',
        needsApproval: false,
        assets: [
          {
            video: {
              url: videoUrl.trim(),
              metadata: {
                title: text.trim().slice(0, 100),
                thumbnailOffset: Math.max(0, Math.round(Number(thumbnailOffset) || 1500)),
              },
            },
          },
        ],
      };

      if (isCustom && dueAt) {
        postInput.dueAt = dueAt;
      }

      if (createPostInputFields.has('metadata') && platformOptions) {
        const meta: Record<string, any> = {};
        if (service.includes('youtube') && platformOptions.youtube) {
          const ytPrivacy = platformOptions.youtube.visibility;
          meta.youtube = {
            title: text.trim().slice(0, 100),
            ...(ytPrivacy === 'public' || ytPrivacy === 'unlisted' || ytPrivacy === 'private'
              ? { privacy: ytPrivacy }
              : {}),
            ...(typeof platformOptions.youtube.madeForKids === 'boolean'
              ? { madeForKids: platformOptions.youtube.madeForKids }
              : {}),
          };
        }
        if (service.includes('instagram') && platformOptions.instagram) {
          const igType = platformOptions.instagram.postType || 'reel';
          meta.instagram = {
            type: igType === 'story' || igType === 'post' || igType === 'reel' ? igType : 'reel',
            shouldShareToFeed: Boolean(
              platformOptions.instagram.shareToFeed !== undefined
                ? platformOptions.instagram.shareToFeed
                : true
            ),
            ...(platformOptions.instagram.firstComment
              ? { firstComment: String(platformOptions.instagram.firstComment) }
              : {}),
          };
        }
        if (service.includes('tiktok')) {
          meta.tiktok = {
            title: text.trim().slice(0, 100),
          };
        }
        if (Object.keys(meta).length > 0) {
          postInput.metadata = meta;
        }
      }

      try {
        const { data } = await executeBufferGraphQL(token, createPostMutation, { input: postInput });
        const resultPayload = data?.createPost;

        if (resultPayload?.message) {
          results.push({
            channelId,
            success: false,
            error: redactSecrets(String(resultPayload.message), [token]),
          });
        } else if (resultPayload?.post?.id) {
          results.push({
            channelId,
            success: true,
            post: resultPayload.post,
          });
        } else {
          results.push({
            channelId,
            success: false,
            error: 'Buffer did not confirm post creation.',
          });
        }
      } catch (err: any) {
        results.push({
          channelId,
          success: false,
          error: redactSecrets(err?.message || 'Failed to schedule post in Buffer.', [token]),
        });
      }
    }

    const anySuccessful = results.some((r) => r.success);
    if (anySuccessful) {
      invalidateBufferSessionCache(token);
    }

    return {
      success: anySuccessful,
      allSuccessful: results.every((r) => r.success),
      results,
      error: !anySuccessful ? results[0]?.error || 'Buffer rejected the scheduled post.' : undefined,
      rateLimit: getStoredRateLimit(token),
    };
  } finally {
    inFlightMutations.delete(lockKey);
  }
}

export async function deleteBufferGraphQLPost(token: string, postId: string) {
  const deleteMutation = `
    mutation DeleteBufferPost($input: DeletePostInput!) {
      deletePost(input: $input) {
        ... on DeletePostSuccess {
          id
        }
        ... on MutationError {
          message
        }
      }
    }
  `;

  const { data, rateLimit } = await executeBufferGraphQL(token, deleteMutation, {
    input: { id: postId },
  });
  const payload = data?.deletePost;
  if (payload?.message) {
    throw new Error(redactSecrets(String(payload.message), [token]));
  }
  invalidateBufferSessionCache(token);
  return { success: true, id: payload?.id || postId, rateLimit };
}

export async function updateBufferGraphQLPost(
  token: string,
  postId: string,
  updates: { text?: string; dueAt?: string }
) {
  const { mutationFields } = await getSchemaCapabilities(token);
  if (!mutationFields.has('editPost')) {
    const err = new Error(
      'Direct post rescheduling is not exposed by the current Buffer GraphQL schema for this account.'
    ) as Error & { statusCode?: number };
    err.statusCode = 501;
    throw err;
  }

  const editMutation = `
    mutation EditBufferPost($input: EditPostInput!) {
      editPost(input: $input) {
        ... on PostActionSuccess {
          post {
            id
            text
            dueAt
            status
          }
        }
        ... on MutationError {
          message
        }
      }
    }
  `;

  const input: Record<string, any> = { id: postId };
  if (updates.text) input.text = updates.text.trim();
  if (updates.dueAt) {
    input.dueAt = updates.dueAt;
    input.mode = 'customScheduled';
  }

  const { data, rateLimit } = await executeBufferGraphQL(token, editMutation, { input });
  const payload = data?.editPost;
  if (payload?.message) {
    throw new Error(redactSecrets(String(payload.message), [token]));
  }
  invalidateBufferSessionCache(token);
  return { success: true, post: payload?.post, rateLimit };
}

// ==========================================
// Buffer Real Analytics & Post Insights
// ==========================================

export const GET_AGGREGATED_METRICS_QUERY = `
  query GetAggregatedMetrics($input: AggregatedPostMetricsInput!) {
    aggregatedPostMetrics(input: $input) {
      metricsUpdatedAt
      metrics {
        name
        description
        type
        unit
        value
      }
    }
  }
`;

export const GET_CHANNEL_POSTS_QUERY = `
  query GetChannelPosts($input: PostsInput!, $first: Int) {
    posts(input: $input, first: $first) {
      edges {
        node {
          id
          text
          status
          dueAt
          sentAt
          channelId
          channelService
          createdAt
          metrics {
            name
            type
            value
            unit
            description
          }
          assets {
            ... on VideoAsset {
              source
              thumbnail
            }
            ... on ImageAsset {
              source
              thumbnail
            }
          }
        }
      }
    }
  }
`;

const analyticsCache = new Map<string, { fetchedAt: number; data: any }>();
const ANALYTICS_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

export async function fetchBufferAnalytics(
  token: string,
  params: {
    organizationId: string;
    channelIds?: string[];
    startDateTime: string;
    endDateTime: string;
  }
): Promise<{
  metricsUpdatedAt?: string;
  metrics: Array<{
    name: string;
    description: string;
    type: string;
    unit: string;
    value: number;
  }>;
  rateLimit: BufferRateLimitSnapshot;
}> {
  const tokenHash = hashCredential(token);
  const cacheKey = `${tokenHash}:${params.organizationId}:${(params.channelIds || []).sort().join(',')}:${params.startDateTime}:${params.endDateTime}`;

  const cached = analyticsCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < ANALYTICS_CACHE_TTL_MS) {
    return cached.data;
  }

  const input: Record<string, any> = {
    organizationId: params.organizationId,
    startDateTime: params.startDateTime,
    endDateTime: params.endDateTime,
  };
  if (Array.isArray(params.channelIds) && params.channelIds.length > 0) {
    input.channelIds = params.channelIds;
  }

  try {
    const { data, rateLimit } = await executeBufferGraphQL(token, GET_AGGREGATED_METRICS_QUERY, {
      input,
    });
    const result = {
      metricsUpdatedAt: data?.aggregatedPostMetrics?.metricsUpdatedAt,
      metrics: Array.isArray(data?.aggregatedPostMetrics?.metrics)
        ? data.aggregatedPostMetrics.metrics
        : [],
      rateLimit,
    };
    analyticsCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  } catch (err: any) {
    // If the account has no metrics permission or platform unsupported, return empty metrics gracefully with rateLimit
    if (/permission|not exposed|unsupported/i.test(err?.message || '')) {
      return { metrics: [], rateLimit: getStoredRateLimit(token) };
    }
    throw err;
  }
}

export async function fetchBufferPosts(
  token: string,
  params: {
    organizationId: string;
    channelIds?: string[];
    status?: string[];
    first?: number;
  }
): Promise<{
  posts: Array<{
    id: string;
    text: string;
    status: string;
    dueAt?: string;
    sentAt?: string;
    channelId: string;
    channelService: string;
    createdAt?: string;
    metrics?: Array<{ name: string; type: string; value: number; unit: string; description?: string }>;
    assets?: Array<{ source?: string; thumbnail?: string }>;
  }>;
  rateLimit: BufferRateLimitSnapshot;
}> {
  const tokenHash = hashCredential(token);
  const cacheKey = `posts:${tokenHash}:${params.organizationId}:${(params.channelIds || []).sort().join(',')}:${(params.status || []).sort().join(',')}:${params.first || 30}`;

  const cached = analyticsCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < ANALYTICS_CACHE_TTL_MS) {
    return cached.data;
  }

  const filter: Record<string, any> = {};
  if (Array.isArray(params.channelIds) && params.channelIds.length > 0) {
    filter.channelIds = params.channelIds;
  }
  if (Array.isArray(params.status) && params.status.length > 0) {
    filter.status = params.status;
  }

  const input: Record<string, any> = {
    organizationId: params.organizationId,
  };
  if (Object.keys(filter).length > 0) {
    input.filter = filter;
  }

  try {
    const { data, rateLimit } = await executeBufferGraphQL(token, GET_CHANNEL_POSTS_QUERY, {
      input,
      first: params.first || 30,
    });
    const edges = Array.isArray(data?.posts?.edges) ? data.posts.edges : [];
    const posts = edges.map((e: any) => e.node).filter(Boolean);
    const result = { posts, rateLimit };
    analyticsCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  } catch {
    return { posts: [], rateLimit: getStoredRateLimit(token) };
  }
}

// ==========================================
// Timezone-Accurate Current Month Buffer History Sync (sentAt ONLY)
// ==========================================

export function resolveValidTimeZone(requested?: string, fallback?: string): string {
  const candidates = [requested, fallback, 'UTC'].filter(Boolean) as string[];
  for (const tz of candidates) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
      return tz;
    } catch {
      // Invalid IANA timezone string
    }
  }
  return 'UTC';
}

function getZonedDateParts(
  epochMs: number,
  timeZone: string
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(epochMs));

  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return {
    year: map.year || 1970,
    month: map.month || 1,
    day: map.day || 1,
    hour: map.hour === 24 ? 0 : map.hour || 0,
    minute: map.minute || 0,
    second: map.second || 0,
  };
}

export function getMonthStartEpochForTimeZone(nowMs: number, timeZone: string): {
  monthStartMs: number;
  year: number;
  month: number;
  monthLabel: string;
} {
  const nowParts = getZonedDateParts(nowMs, timeZone);
  // First-pass UTC guess refined by two offset corrections for DST exactness
  let guess = Date.UTC(nowParts.year, nowParts.month - 1, 1, 0, 0, 0);
  for (let i = 0; i < 2; i++) {
    const p = getZonedDateParts(guess, timeZone);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const targetAsUtc = Date.UTC(nowParts.year, nowParts.month - 1, 1, 0, 0, 0);
    guess += targetAsUtc - localAsUtc;
  }

  const monthLabel = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'long',
    year: 'numeric',
  }).format(new Date(nowMs));

  return {
    monthStartMs: guess,
    year: nowParts.year,
    month: nowParts.month,
    monthLabel,
  };
}

export function formatZonedDateKeyAndTime(
  epochMs: number,
  timeZone: string
): { dateKey: string; timeLabel: string } {
  const p = getZonedDateParts(epochMs, timeZone);
  const dateKey = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  const timeLabel = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(epochMs));
  return { dateKey, timeLabel };
}

export interface ImportedHistoryCandidate {
  bufferPostId: string;
  channelId: string;
  channelName: string;
  service: string;
  avatar?: string;
  time: string;
  title: string;
  caption: string;
  dateKey: string;
  mediaUrl?: string;
  mediaType: 'video' | 'image';
  publishedAt: number;
}

export async function fetchBufferMonthlyHistory(
  token: string,
  params: {
    organizations: Array<{ id: string; name: string }>;
    channels: NormalizedBufferChannel[];
    timeZone?: string;
  }
): Promise<{
  candidates: ImportedHistoryCandidate[];
  pagesFetched: number;
  missingSentAtCount: number;
  partial: boolean;
  retryAfterSeconds?: number;
  channelWarnings: string[];
  rateLimit: BufferRateLimitSnapshot;
  monthLabel: string;
  resolvedTimeZone: string;
}> {
  const MAX_PAGES_PER_ORG = 8;
  const nowMs = Date.now();
  const resolvedTimeZone = resolveValidTimeZone(
    params.timeZone,
    params.channels[0]?.timezone || 'UTC'
  );
  const { monthStartMs, monthLabel } = getMonthStartEpochForTimeZone(nowMs, resolvedTimeZone);

  const schema = await getSchemaCapabilities(token);
  const supportsAfter = schema.postsArgs.has('after');
  const supportsPageInfo =
    schema.postConnectionFields.has('pageInfo') &&
    schema.pageInfoFields.has('hasNextPage') &&
    schema.pageInfoFields.has('endCursor');

  const query = supportsAfter && supportsPageInfo
    ? `
      query GetHistoricalPublishedPosts($input: PostsInput!, $first: Int, $after: String) {
        posts(input: $input, first: $first, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          edges {
            node {
              id
              text
              status
              sentAt
              channelId
              channelService
              assets {
                __typename
                ... on VideoAsset {
                  source
                  thumbnail
                }
                ... on ImageAsset {
                  source
                  thumbnail
                }
              }
            }
          }
        }
      }
    `
    : `
      query GetHistoricalPublishedPostsFallback($input: PostsInput!, $first: Int) {
        posts(input: $input, first: $first) {
          edges {
            node {
              id
              text
              status
              sentAt
              channelId
              channelService
              assets {
                __typename
                ... on VideoAsset {
                  source
                  thumbnail
                }
                ... on ImageAsset {
                  source
                  thumbnail
                }
              }
            }
          }
        }
      }
    `;

  const channelById = new Map(params.channels.map((c) => [c.id, c]));
  const orgIds =
    params.organizations.length > 0
      ? params.organizations.map((o) => o.id)
      : Array.from(new Set(params.channels.map((c) => c.organizationId).filter(Boolean)));

  const candidates: ImportedHistoryCandidate[] = [];
  const seenNodeIds = new Set<string>();
  const channelWarnings: string[] = [];
  let pagesFetched = 0;
  let missingSentAtCount = 0;
  let partial = false;
  let retryAfterSeconds: number | undefined;
  let latestRateLimit = getStoredRateLimit(token);

  for (const orgId of orgIds) {
    const orgChannels = params.channels.filter((c) => c.organizationId === orgId);
    const orgChannelIds = orgChannels.map((c) => c.id);
    if (orgChannelIds.length === 0) continue;

    let cursor: string | null = null;
    let hasMore = true;
    let orgPages = 0;

    while (hasMore && orgPages < MAX_PAGES_PER_ORG) {
      if (
        typeof latestRateLimit.remaining15m === 'number' &&
        latestRateLimit.remaining15m <= 2
      ) {
        partial = true;
        retryAfterSeconds = latestRateLimit.resetSeconds || 60;
        channelWarnings.push(
          'Paused history sync early to preserve Buffer rate-limit budget. You can safely resume sync in Calendar.'
        );
        break;
      }

      const filter: Record<string, any> = {};
      if (schema.postsFilterFields.has('channelIds')) {
        filter.channelIds = orgChannelIds;
      }
      if (schema.postsFilterFields.has('status')) {
        filter.status = ['sent'];
      }

      const input: Record<string, any> = { organizationId: orgId };
      if (Object.keys(filter).length > 0) {
        input.filter = filter;
      }

      const variables: Record<string, any> = {
        input,
        first: 40,
      };
      if (supportsAfter && cursor) {
        variables.after = cursor;
      }

      try {
        const resp = await executeBufferGraphQL(token, query, variables);
        latestRateLimit = resp.rateLimit;
        pagesFetched++;
        orgPages++;

        const edges = Array.isArray(resp.data?.posts?.edges) ? resp.data.posts.edges : [];
        if (edges.length === 0) {
          hasMore = false;
          break;
        }

        let earliestValidSentMsInPage: number | null = null;
        let newestValidSentMsInPage: number | null = null;

        for (const edge of edges) {
          const node = edge?.node;
          if (!node?.id || seenNodeIds.has(node.id)) continue;
          seenNodeIds.add(node.id);

          const statusNorm = String(node.status || '').toLowerCase();
          if (statusNorm && statusNorm !== 'sent' && statusNorm !== 'published') {
            continue;
          }

          // Strict requirement: use sentAt ONLY as publication date. Never substitute dueAt or createdAt.
          if (!node.sentAt) {
            missingSentAtCount++;
            continue;
          }
          const sentMs = Date.parse(String(node.sentAt));
          if (!Number.isFinite(sentMs)) {
            missingSentAtCount++;
            continue;
          }

          if (earliestValidSentMsInPage === null || sentMs < earliestValidSentMsInPage) {
            earliestValidSentMsInPage = sentMs;
          }
          if (newestValidSentMsInPage === null || sentMs > newestValidSentMsInPage) {
            newestValidSentMsInPage = sentMs;
          }

          if (sentMs < monthStartMs || sentMs > nowMs) {
            continue;
          }

          const ch = channelById.get(String(node.channelId || ''));
          const service = String(node.channelService || ch?.service || 'social').toLowerCase();
          const { dateKey, timeLabel } = formatZonedDateKeyAndTime(sentMs, resolvedTimeZone);
          const rawText = String(node.text || '').trim();
          const title = rawText
            ? rawText.split(/\r?\n/)[0].slice(0, 96)
            : `${ch?.name || service} Published Post`;

          const firstAsset = Array.isArray(node.assets) ? node.assets[0] : undefined;
          const mediaUrl = firstAsset?.thumbnail || firstAsset?.source || undefined;
          const isImageAsset =
            firstAsset?.__typename === 'ImageAsset' ||
            (typeof mediaUrl === 'string' && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(mediaUrl));

          candidates.push({
            bufferPostId: String(node.id),
            channelId: String(node.channelId || ch?.id || orgChannelIds[0]),
            channelName: ch?.name || ch?.displayName || 'Connected Channel',
            service,
            avatar: ch?.avatar,
            time: timeLabel,
            title,
            caption: rawText || title,
            dateKey,
            mediaUrl,
            mediaType: isImageAsset ? 'image' : 'video',
            publishedAt: sentMs,
          });
        }

        const pageInfo = resp.data?.posts?.pageInfo;
        const canContinueCursor = Boolean(
          supportsAfter && supportsPageInfo && pageInfo?.hasNextPage && pageInfo?.endCursor
        );
        // Stop cleanly if an entire page returned descending results older than monthStartMs
        const allBeforeMonth =
          newestValidSentMsInPage !== null && newestValidSentMsInPage < monthStartMs;

        if (!canContinueCursor || allBeforeMonth) {
          hasMore = false;
        } else {
          cursor = String(pageInfo.endCursor);
        }
      } catch (err: any) {
        partial = true;
        if (err?.statusCode === 429) {
          retryAfterSeconds = err.retryAfterSeconds || 60;
          channelWarnings.push(
            `Buffer rate limit reached. Try syncing again in ${retryAfterSeconds}s.`
          );
        } else {
          channelWarnings.push(
            redactSecrets(err?.message || 'Some channel history could not be loaded.', [token])
          );
        }
        break;
      }
    }

    if (orgPages >= MAX_PAGES_PER_ORG && hasMore) {
      partial = true;
      channelWarnings.push(
        `Synced first ${MAX_PAGES_PER_ORG} pages for workspace; additional older posts were capped to protect rate limits.`
      );
    }
  }

  return {
    candidates,
    pagesFetched,
    missingSentAtCount,
    partial,
    retryAfterSeconds,
    channelWarnings,
    rateLimit: latestRateLimit,
    monthLabel,
    resolvedTimeZone,
  };
}

