export type WebsitePageSlug = 'home' | 'about' | 'features' | 'pricing' | 'contact';

export type WebsiteSectionType =
  | 'hero'
  | 'feature_grid'
  | 'showcase_split'
  | 'steps'
  | 'pricing_cards'
  | 'faq'
  | 'cta_banner'
  | 'text_story'
  | 'contact_form';

export type WebsiteSectionBackground = 'glass' | 'wallpaper' | 'dark' | 'accent' | 'transparent';

export interface WebsiteButton {
  label: string;
  href: string;
  variant: 'primary' | 'secondary' | 'accent' | 'ghost';
}

export interface WebsiteSectionItem {
  id: string;
  eyebrow?: string;
  title: string;
  description: string;
  meta?: string;
  icon?: string;
  bullets?: string[];
  button?: WebsiteButton;
}

export interface WebsiteSection {
  id: string;
  type: WebsiteSectionType;
  eyebrow?: string;
  heading: string;
  subheading?: string;
  body?: string;
  imageUrl?: string;
  imageAlt?: string;
  imagePosition?: 'left' | 'right' | 'background';
  background?: WebsiteSectionBackground;
  accentColor?: string;
  textColor?: string;
  primaryButton?: WebsiteButton;
  secondaryButton?: WebsiteButton;
  items?: WebsiteSectionItem[];
}

export interface WebsiteThemeConfig {
  accentColor: string;
  headingFont: 'apple' | 'geometric' | 'editorial';
  bodyFont: 'apple' | 'geometric' | 'clean';
  surfaceStyle: 'glass' | 'frosted' | 'solid';
}

export interface WebsiteNavLink {
  id: string;
  label: string;
  href: string;
}

export interface WebsitePageContent {
  slug: WebsitePageSlug;
  title: string;
  seoDescription: string;
  theme: WebsiteThemeConfig;
  sections: WebsiteSection[];
}

export interface WebsiteVersionSummary {
  id: string;
  pageSlug: WebsitePageSlug;
  versionNumber: number;
  status: 'published';
  summary: string;
  publishedByEmail: string | null;
  publishedAt: number;
}

export interface WebsiteSiteSettings {
  brandName: string;
  tagline: string;
  navLinks: WebsiteNavLink[];
  footerNote: string;
  theme: WebsiteThemeConfig;
}

export interface WebsiteAssetItem {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: number;
}

// ==========================================
// Organizations, Roles & Invitations
// ==========================================

export type OrganizationRole = 'owner' | 'admin' | 'editor' | 'viewer';

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  logoUrl: string;
  role: OrganizationRole;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrganizationPublicMatch {
  id: string;
  name: string;
  description: string;
  logoUrl: string;
}

export interface OrganizationMember {
  userId: string;
  email: string;
  displayName: string;
  role: OrganizationRole;
  joinedAt: number;
}

export interface OrganizationInvitation {
  id: string;
  organizationId: string;
  role: OrganizationRole;
  maxUses: number;
  usesCount: number;
  expiresAt: number | null;
  revokedAt: number | null;
  createdAt: number;
  createdByEmail: string | null;
  status: 'pending' | 'expired' | 'revoked' | 'exhausted';
  /** Token preview is only returned once immediately on creation */
  inviteUrl?: string;
  code?: string;
}

export interface SharedTeamResourcesSummary {
  hasSharedBuffer: boolean;
  sharedBufferConnectionCount: number;
  sharedChannelCount: number;
  hasSharedGemini: boolean;
  sharedAiProviders: string[];
  allowMemberUseTeamKeys: boolean;
}

export interface OrganizationInvitationPreview {
  valid: boolean;
  reason?: string;
  organizationId?: string;
  organizationName?: string;
  organizationLogoUrl?: string;
  organizationDescription?: string;
  role?: OrganizationRole;
  expiresAt?: number | null;
  remainingUses?: number;
  sharedResources?: SharedTeamResourcesSummary;
}

// ==========================================
// Material Tier & Extended Appearance Types
// ==========================================

export type SurfaceMaterialTier = 'liquid' | 'frosted' | 'translucent' | 'solid';

export interface SavedAppearancePreset {
  id: string;
  name: string;
  createdAt: number;
  settings: Record<string, unknown>;
}

// ==========================================
// BufferPlus Website, Contact, Suggestions, Billing, Docs & Roadmap
// ==========================================

export type ContactCategory = 'general' | 'technical' | 'bug' | 'billing' | 'feature';

export type SuggestionCategory = 'feature' | 'integration' | 'ai' | 'mobile' | 'ui' | 'other';

export type BillingPlanId = 'free' | 'creator' | 'pro' | 'business';

export type BillingInterval = 'monthly' | 'yearly';

export interface BillingPlanConfig {
  id: BillingPlanId;
  name: string;
  summary: string;
  monthlyPriceUsd: number | null;
  yearlyPriceUsd: number | null;
  priceLabelMonthly: string;
  priceLabelYearly: string;
  trialDays: number | null;
  billingType: 'free' | 'subscription' | 'custom';
  highlighted?: boolean;
  ctaLabel: string;
  ctaHref: string;
  features: string[];
  clarificationNote?: string;
}

export interface BillingComparisonRow {
  feature: string;
  category: string;
  free: string;
  creator: string;
  pro: string;
  business: string;
}

export type RoadmapStatus = 'completed' | 'in_progress' | 'planned' | 'considering';

export interface RoadmapItem {
  id: string;
  title: string;
  summary: string;
  status: RoadmapStatus;
  area: 'Publishing' | 'Analytics' | 'AI Tools' | 'Mobile' | 'Teams' | 'Platform';
}

export interface PublicCapabilitiesPayload {
  brand: {
    name: string;
    tagline: string;
  };
  supportedPlatforms: Array<{
    id: string;
    name: string;
    notes: string;
  }>;
  aiCapabilities: {
    cloudflareTextConfigured: boolean;
    cloudflareTextModel: string;
    videoUnderstandingProvider: string;
    videoUnderstandingRequirement: string;
    titleStudioProviders: Array<{
      id: string;
      name: string;
      keySource: 'server-hosted' | 'byok';
      supportsVideoFiles: boolean;
      supportsTextTitles: boolean;
      notes: string;
    }>;
  };
  mobile: {
    pwaLive: boolean;
    androidAppStatus: 'available' | 'preview' | 'coming_soon';
    androidReleaseVersion?: string | null;
    androidReleaseChannel?: 'production' | 'preview' | null;
    androidDownloadUrl?: string | null;
    androidReleasesPageUrl?: string | null;
    androidBuildNotes: string;
  };
  billing: {
    providerConfigured: boolean;
    providerName: 'stripe' | 'unconfigured';
    trialDays: number;
    pricingOrderNotice: string;
    plans: BillingPlanConfig[];
    comparison: BillingComparisonRow[];
  };
  roadmap: RoadmapItem[];
}

export interface DocArticle {
  slug: string;
  title: string;
  category: 'Getting Started' | 'Scheduling & Calendar' | 'AI & Video' | 'Account & Support';
  summary: string;
  readTime: string;
  steps?: string[];
  sections: Array<{
    heading: string;
    body: string[];
    bullets?: string[];
  }>;
}
