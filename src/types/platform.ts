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

export interface OrganizationInvitationPreview {
  valid: boolean;
  reason?: string;
  organizationName?: string;
  organizationLogoUrl?: string;
  organizationDescription?: string;
  role?: OrganizationRole;
  expiresAt?: number | null;
  remainingUses?: number;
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
