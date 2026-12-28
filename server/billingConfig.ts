import crypto from 'crypto';
import type {
  BillingComparisonRow,
  BillingInterval,
  BillingPlanConfig,
  BillingPlanId,
  RoadmapItem,
} from '../src/types/platform.js';

/**
 * Notice flagged for product owner confirmation:
 * The supplied brief specifies Creator ($15/mo, $150/yr) and Pro ($5/mo, $50/yr),
 * ordered Free -> Creator -> Pro -> Business. Both exact figures and ordering are
 * preserved here with a clear note for future confirmation before enabling live billing.
 */
export const PRICING_ORDER_NOTICE =
  'Creator ($15/mo, $150/yr) is currently listed above Pro ($5/mo, $50/yr) per the current plan schedule.';

export const BILLING_PLANS: BillingPlanConfig[] = [
  {
    id: 'free',
    name: 'Free',
    summary: 'Core scheduling, visual calendar, and bring-your-own API access for getting started.',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
    priceLabelMonthly: '$0',
    priceLabelYearly: '$0',
    trialDays: null,
    billingType: 'free',
    ctaLabel: 'Get Started Free',
    ctaHref: '/register',
    features: [
      'Connect your Buffer account via Personal Access Token',
      'Visual content calendar & next open slot scheduling',
      'Current-month Buffer history import using sentAt',
      'Analytics viewer for Buffer metrics returned by your account',
      'Bring-your-own Gemini, OpenAI, or DeepSeek API keys',
    ],
  },
  {
    id: 'creator',
    name: 'Creator',
    summary: 'Expanded publishing workflows and priority AI drafting support for active solo creators.',
    monthlyPriceUsd: 15,
    yearlyPriceUsd: 150,
    priceLabelMonthly: '$15',
    priceLabelYearly: '$150',
    trialDays: 7,
    billingType: 'subscription',
    highlighted: true,
    ctaLabel: 'Start 7-Day Trial',
    ctaHref: '/register?plan=creator',
    features: [
      'Everything in Free',
      '7-day free trial prior to recurring billing',
      'Cloudflare Workers AI text & caption drafting',
      'Full YouTube SEO Title Studio multi-provider access',
      'Gemini file-based video understanding (with your key)',
      'Cloud-synced Appearance Studio & custom wallpaper BLOBs',
    ],
    clarificationNote: PRICING_ORDER_NOTICE,
  },
  {
    id: 'pro',
    name: 'Pro',
    summary: 'Streamlined individual creator tier for consistent daily publishing and analytics tracking.',
    monthlyPriceUsd: 5,
    yearlyPriceUsd: 50,
    priceLabelMonthly: '$5',
    priceLabelYearly: '$50',
    trialDays: 7,
    billingType: 'subscription',
    ctaLabel: 'Start 7-Day Trial',
    ctaHref: '/register?plan=pro',
    features: [
      'Everything in Free',
      '7-day free trial prior to recurring billing',
      'Unlimited calendar slot lookups across Buffer schedules',
      'Cloud-synced preferences & session security controls',
      'Installable mobile web app (PWA) with offline wallpaper cache',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    summary: 'Custom workspaces for teams, organizations, and managed multi-channel coordination.',
    monthlyPriceUsd: null,
    yearlyPriceUsd: null,
    priceLabelMonthly: 'Custom',
    priceLabelYearly: 'Custom',
    trialDays: null,
    billingType: 'custom',
    ctaLabel: 'Contact Sales',
    ctaHref: '/contact?category=billing',
    features: [
      'Multi-user organizations with Owner, Admin, Editor & Viewer roles',
      'Expiring organization invitation links & member permissions',
      'Dedicated team onboarding & rollout assistance',
      'Custom volume coordination & invoicing',
    ],
  },
];

export const PLAN_COMPARISON_ROWS: BillingComparisonRow[] = [
  {
    category: 'Publishing',
    feature: 'Buffer GraphQL scheduling & visual calendar',
    free: 'Included',
    creator: 'Included',
    pro: 'Included',
    business: 'Included',
  },
  {
    category: 'Publishing',
    feature: 'Current-month published history import (sentAt)',
    free: 'Included',
    creator: 'Included',
    pro: 'Included',
    business: 'Included',
  },
  {
    category: 'Analytics',
    feature: 'Buffer Analytics Viewer (account metrics)',
    free: 'Included',
    creator: 'Included',
    pro: 'Included',
    business: 'Included',
  },
  {
    category: 'AI Tools',
    feature: 'Cloudflare Workers AI text & caption drafting',
    free: 'Rate-limited',
    creator: 'Included',
    pro: 'Included',
    business: 'Priority quota',
  },
  {
    category: 'AI Tools',
    feature: 'Gemini video analysis (upload & frame/dialogue inspection)',
    free: 'BYOK Gemini key',
    creator: 'BYOK Gemini key',
    pro: 'BYOK Gemini key',
    business: 'BYOK Gemini key',
  },
  {
    category: 'AI Tools',
    feature: 'YouTube SEO Title Studio (Gemini / OpenAI / DeepSeek / Cloudflare)',
    free: 'Included',
    creator: 'Included',
    pro: 'Included',
    business: 'Included',
  },
  {
    category: 'Collaboration',
    feature: 'Organizations & role-based permissions',
    free: 'Personal workspace',
    creator: 'Up to team invites',
    pro: 'Personal + shared',
    business: 'Custom team structure',
  },
  {
    category: 'Mobile & Access',
    feature: 'Responsive Web + Installable PWA',
    free: 'Live',
    creator: 'Live',
    pro: 'Live',
    business: 'Live',
  },
  {
    category: 'Mobile & Access',
    feature: 'Android release app (Google Play / signed APK)',
    free: 'Coming Soon',
    creator: 'Coming Soon',
    pro: 'Coming Soon',
    business: 'Coming Soon',
  },
];

export const VERIFIED_BUFFER_PLATFORMS = [
  {
    id: 'youtube',
    name: 'YouTube',
    notes: 'Supports YouTube Shorts metadata, category/privacy options, and SEO Title Studio.',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    notes: 'Schedule Reels and video posts directly into connected Instagram Business/Creator profiles.',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    notes: 'Queue short-form vertical clips through connected Buffer TikTok channels.',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    notes: 'Publish professional video updates to connected personal or organization pages.',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    notes: 'Schedule Facebook video posts across connected pages in your Buffer account.',
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    notes: 'Queue vertical video pins to Pinterest boards configured in Buffer.',
  },
  {
    id: 'twitter',
    name: 'X (Twitter)',
    notes: 'Schedule native video posts alongside concise captions for X accounts.',
  },
  {
    id: 'threads',
    name: 'Threads',
    notes: 'Publish Threads video posts alongside your cross-channel calendar.',
  },
];

export const PUBLIC_ROADMAP_ITEMS: RoadmapItem[] = [
  {
    id: 'rm-calendar-sync',
    title: 'Visual Calendar & Buffer Queue Slot Finder',
    summary:
      'Automatic detection of the next available slot across connected Buffer posting schedules plus current-month history import using verified sentAt timestamps.',
    status: 'completed',
    area: 'Publishing',
  },
  {
    id: 'rm-hybrid-ai',
    title: 'Hybrid Multi-Provider AI Studio',
    summary:
      'Server-hosted Cloudflare Workers AI for fast text/caption drafting paired with BYOK Gemini video understanding and OpenAI/DeepSeek SEO title generation.',
    status: 'completed',
    area: 'AI Tools',
  },
  {
    id: 'rm-orgs-rbac',
    title: 'Organizations & Role-Based Permissions',
    summary:
      'Shared team channels and scheduled posts scoped by organization with backend Owner, Admin, Editor, and Viewer enforcement plus expiring invitation links.',
    status: 'completed',
    area: 'Teams',
  },
  {
    id: 'rm-wallpaper-sync',
    title: 'Cloud Wallpaper BLOBs & Offline Cache',
    summary:
      'Persistent Turso wallpaper storage (PNG, JPEG, WebP up to 1 MB) synced across devices and cached locally via IndexedDB for instant startup.',
    status: 'completed',
    area: 'Platform',
  },
  {
    id: 'rm-android-apk',
    title: 'Signed Android App & Play Store Release',
    summary:
      'Capacitor Android project and CI debug APK workflow exist in the repository; signed production release packaging and store rollout are currently underway.',
    status: 'in_progress',
    area: 'Mobile',
  },
  {
    id: 'rm-stripe-billing',
    title: 'Live Self-Serve Plan Subscriptions (7-Day Trial)',
    summary:
      'Server-side subscription tables, HMAC webhook verification, and plan configs are integrated and awaiting live merchant Stripe price keys before charging cards.',
    status: 'planned',
    area: 'Platform',
  },
  {
    id: 'rm-analytics-exports',
    title: 'Extended Historical Range & CSV Analytics Export',
    summary:
      'Export verified Buffer performance snapshots and multi-month publishing logs for team reporting.',
    status: 'planned',
    area: 'Analytics',
  },
  {
    id: 'rm-batch-queue',
    title: 'Multi-Clip Batch Queue Drafting',
    summary:
      'Upload and queue several video drafts in one session with per-channel caption review.',
    status: 'considering',
    area: 'Publishing',
  },
];

export function getBillingProviderStatus() {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const configured = Boolean(secretKey);
  return {
    providerConfigured: configured,
    webhookConfigured: Boolean(webhookSecret),
    providerName: configured ? ('stripe' as const) : ('unconfigured' as const),
  };
}

export function getStripePriceIdForPlan(planId: BillingPlanId, interval: BillingInterval): string | null {
  if (planId === 'creator') {
    const key =
      interval === 'yearly' ? process.env.STRIPE_PRICE_CREATOR_YEARLY : process.env.STRIPE_PRICE_CREATOR_MONTHLY;
    return (key || '').trim() || null;
  }
  if (planId === 'pro') {
    const key =
      interval === 'yearly' ? process.env.STRIPE_PRICE_PRO_YEARLY : process.env.STRIPE_PRICE_PRO_MONTHLY;
    return (key || '').trim() || null;
  }
  return null;
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<ts>,v1=<hmac_sha256>`)
 * against the exact raw request body Buffer using constant-time comparison.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  sigHeader: string | undefined,
  secret: string,
  toleranceSeconds = 300
): boolean {
  if (!sigHeader || !secret) return false;
  const parts = sigHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === 't') timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || signatures.length === 0) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > toleranceSeconds) return false;

  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const signedPayload = `${timestamp}.${payload}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const candidate of signatures) {
    try {
      const candidateBuf = Buffer.from(candidate, 'hex');
      if (
        candidateBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(candidateBuf, expectedBuf)
      ) {
        return true;
      }
    } catch {
      // Ignore malformed signature hex
    }
  }

  return false;
}
