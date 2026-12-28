import type { RoadmapItem, RoadmapStatus } from '../../types/platform';

export const ROADMAP_STATUS_META: Record<
  RoadmapStatus,
  { label: string; description: string; dotClass: string; textClass: string }
> = {
  completed: {
    label: 'Completed',
    description: 'Live in the current BufferPlus codebase and ready to use today.',
    dotClass: 'bg-emerald-400',
    textClass: 'text-emerald-300',
  },
  in_progress: {
    label: 'In Progress',
    description: 'Actively under development or final release packaging.',
    dotClass: 'bg-sky-400',
    textClass: 'text-sky-300',
  },
  planned: {
    label: 'Planned',
    description: 'Scoped with database/API foundations ready or queued next.',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
  },
  considering: {
    label: 'Considering',
    description: 'Open for user feedback before scheduling implementation.',
    dotClass: 'bg-white/40',
    textClass: 'text-white/65',
  },
};

export const FALLBACK_ROADMAP_ITEMS: RoadmapItem[] = [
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
