import type { WebsitePageContent, WebsitePageSlug } from '../types/platform';

export interface NormalizedAdminWebsitePageBundle {
  slug: WebsitePageSlug;
  draft: WebsitePageContent;
  published: WebsitePageContent;
  currentVersion: number;
  hasUnpublishedChanges: boolean;
  updatedAt: number;
  publishedAt: number;
}

export function normalizeAdminWebsitePages(
  rawPages: unknown
): NormalizedAdminWebsitePageBundle[] {
  if (!rawPages) return [];

  const toBundle = (
    raw: any,
    fallbackSlug?: WebsitePageSlug
  ): NormalizedAdminWebsitePageBundle | null => {
    if (!raw || typeof raw !== 'object') return null;
    const slug = (raw.slug || fallbackSlug) as WebsitePageSlug | undefined;
    if (!slug || !raw.draft || !raw.published) return null;
    const parsedVersion = Number(raw.currentVersion ?? raw.version ?? 1);
    return {
      slug,
      draft: raw.draft as WebsitePageContent,
      published: raw.published as WebsitePageContent,
      currentVersion: Number.isFinite(parsedVersion) && parsedVersion > 0 ? parsedVersion : 1,
      hasUnpublishedChanges: Boolean(raw.hasUnpublishedChanges),
      updatedAt: Number(raw.updatedAt || 0),
      publishedAt: Number(raw.publishedAt || 0),
    };
  };

  if (Array.isArray(rawPages)) {
    return rawPages
      .map((entry) => toBundle(entry))
      .filter((entry): entry is NormalizedAdminWebsitePageBundle => entry !== null);
  }

  if (typeof rawPages === 'object') {
    return Object.entries(rawPages as Record<string, any>)
      .map(([slugKey, entry]) => toBundle(entry, slugKey as WebsitePageSlug))
      .filter((entry): entry is NormalizedAdminWebsitePageBundle => entry !== null);
  }

  return [];
}

export function formatWebsiteApiError(
  res: { status?: number; error?: string },
  fallback: string
): string {
  if (res.error && res.error.trim()) return res.error.trim();
  if (typeof res.status === 'number' && res.status > 0) {
    return `${fallback} (HTTP ${res.status}).`;
  }
  return fallback;
}
