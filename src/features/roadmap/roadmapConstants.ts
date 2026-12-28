import type { CommunityRoadmapCategory, CommunityRoadmapStatus } from '../../services/studioApi';

export const ROADMAP_COLUMNS: Array<{
  id: CommunityRoadmapStatus;
  label: string;
  heading: string;
  description: string;
  emptyText: string;
}> = [
  {
    id: 'exploring',
    label: 'Exploring',
    heading: 'EXPLORING',
    description: 'Ideas under early review and feedback.',
    emptyText: 'No ideas currently being explored.',
  },
  {
    id: 'planned',
    label: 'Planned',
    heading: 'PLANNED',
    description: 'Accepted and queued for upcoming work.',
    emptyText: 'Nothing queued here yet.',
  },
  {
    id: 'in_progress',
    label: 'In Progress',
    heading: 'IN PROGRESS',
    description: 'Actively being designed or built.',
    emptyText: 'No features currently in progress.',
  },
  {
    id: 'beta',
    label: 'Beta',
    heading: 'BETA',
    description: 'Available for testing before wide release.',
    emptyText: 'No items currently in beta.',
  },
  {
    id: 'released',
    label: 'Released',
    heading: 'RELEASED',
    description: 'Shipped and live in BufferPlus.',
    emptyText: 'No released items match this view.',
  },
];

export const ROADMAP_COLUMN_MAP: Record<
  CommunityRoadmapStatus,
  (typeof ROADMAP_COLUMNS)[number]
> = ROADMAP_COLUMNS.reduce(
  (acc, col) => {
    acc[col.id] = col;
    return acc;
  },
  {} as Record<CommunityRoadmapStatus, (typeof ROADMAP_COLUMNS)[number]>
);

export const CATEGORY_OPTIONS: Array<{ id: CommunityRoadmapCategory; label: string }> = [
  { id: 'publishing', label: 'Publishing' },
  { id: 'ai', label: 'AI Tools' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'teams', label: 'Teams' },
  { id: 'mobile', label: 'Mobile' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'design', label: 'Design' },
  { id: 'platform', label: 'Platform' },
  { id: 'other', label: 'Other' },
];

export function getCategoryLabel(category: string): string {
  return CATEGORY_OPTIONS.find((c) => c.id === category)?.label || 'Other';
}

export const PENDING_ROADMAP_ACTION_KEY = 'bufferplus_pending_roadmap_action_v1';

export type PendingRoadmapAction =
  | { type: 'vote'; itemId: string; itemSlug: string; returnTab: 'board' | 'suggestions' }
  | { type: 'follow'; itemId: string; itemSlug: string; returnTab: 'board' | 'suggestions' }
  | { type: 'comment'; itemId: string; itemSlug: string; returnTab: 'board' | 'suggestions' }
  | { type: 'submit_suggestion'; returnTab: 'suggestions' };

export function savePendingRoadmapAction(action: PendingRoadmapAction): void {
  try {
    sessionStorage.setItem(PENDING_ROADMAP_ACTION_KEY, JSON.stringify(action));
  } catch {
    // ignore storage failures
  }
}

export function consumePendingRoadmapAction(): PendingRoadmapAction | null {
  try {
    const raw = sessionStorage.getItem(PENDING_ROADMAP_ACTION_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_ROADMAP_ACTION_KEY);
    return JSON.parse(raw) as PendingRoadmapAction;
  } catch {
    return null;
  }
}

export function peekPendingRoadmapAction(): PendingRoadmapAction | null {
  try {
    const raw = sessionStorage.getItem(PENDING_ROADMAP_ACTION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingRoadmapAction;
  } catch {
    return null;
  }
}

export function formatRelativeDate(ms: number): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}
