import type {
  WebsiteButton,
  WebsiteNavLink,
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSection,
  WebsiteSectionBackground,
  WebsiteSectionItem,
  WebsiteSectionType,
  WebsiteSiteSettings,
  WebsiteThemeConfig,
} from '../src/types/platform.js';

export const ALLOWED_PAGE_SLUGS: WebsitePageSlug[] = ['home', 'about', 'features', 'pricing', 'contact'];

const ALLOWED_SECTION_TYPES = new Set<WebsiteSectionType>([
  'hero',
  'feature_grid',
  'showcase_split',
  'steps',
  'pricing_cards',
  'faq',
  'cta_banner',
  'text_story',
  'contact_form',
]);

const ALLOWED_BACKGROUNDS = new Set<WebsiteSectionBackground>([
  'glass',
  'wallpaper',
  'dark',
  'accent',
  'transparent',
]);

const ALLOWED_BUTTON_VARIANTS = new Set(['primary', 'secondary', 'accent', 'ghost']);
const ALLOWED_HEADING_FONTS = new Set(['apple', 'geometric', 'editorial']);
const ALLOWED_BODY_FONTS = new Set(['apple', 'geometric', 'clean']);
const ALLOWED_SURFACE_STYLES = new Set(['glass', 'frosted', 'solid']);

export function isValidPageSlug(slug: string): slug is WebsitePageSlug {
  return ALLOWED_PAGE_SLUGS.includes(slug as WebsitePageSlug);
}

/** Strips HTML angle brackets and control chars so stored CMS text stays strictly plain text. */
export function sanitizePlainText(input: unknown, maxLen = 2000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

/** Validates href/src URLs strictly allowing relative paths, https:, http:, mailto:, and anchors. */
export function sanitizeSafeUrl(input: unknown, options?: { allowMailto?: boolean }): string {
  if (typeof input !== 'string') return '';
  const raw = input.trim().slice(0, 600);
  if (!raw) return '';
  if (raw.startsWith('#') || raw.startsWith('./') || (raw.startsWith('/') && !raw.startsWith('//'))) {
    return raw.replace(/[\r\n"']/g, '');
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    if (options?.allowMailto && parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

/** Validates uploaded asset URLs or safe http/https/relative image paths. Blocks SVG scripts & javascript:. */
export function sanitizeSafeImageUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const raw = input.trim().slice(0, 600);
  if (!raw) return '';
  if (raw.startsWith('data:image/')) {
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw) && raw.length <= 250000) {
      return raw;
    }
    return '';
  }
  return sanitizeSafeUrl(raw);
}

export function sanitizeHexColor(input: unknown, fallback = '#0A84FF'): string {
  if (typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeWebsiteTheme(raw: any, fallback?: WebsiteThemeConfig): WebsiteThemeConfig {
  const base: WebsiteThemeConfig = fallback || {
    accentColor: '#0A84FF',
    headingFont: 'apple',
    bodyFont: 'apple',
    surfaceStyle: 'glass',
  };
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    accentColor: src.accentColor ? sanitizeHexColor(src.accentColor, base.accentColor) : base.accentColor,
    headingFont: ALLOWED_HEADING_FONTS.has(src.headingFont) ? src.headingFont : base.headingFont,
    bodyFont: ALLOWED_BODY_FONTS.has(src.bodyFont) ? src.bodyFont : base.bodyFont,
    surfaceStyle: ALLOWED_SURFACE_STYLES.has(src.surfaceStyle) ? src.surfaceStyle : base.surfaceStyle,
  };
}

function sanitizeButton(raw: any): WebsiteButton | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const label = sanitizePlainText(raw.label, 60);
  const href = sanitizeSafeUrl(raw.href, { allowMailto: true });
  if (!label || !href) return undefined;
  const variant = ALLOWED_BUTTON_VARIANTS.has(raw.variant) ? raw.variant : 'primary';
  return { label, href, variant };
}

function sanitizeItem(raw: any, idx: number): WebsiteSectionItem {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = sanitizePlainText(src.id || `item-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `item-${idx + 1}`;
  const bullets = Array.isArray(src.bullets)
    ? src.bullets.map((b: any) => sanitizePlainText(b, 160)).filter(Boolean).slice(0, 12)
    : undefined;
  return {
    id,
    eyebrow: src.eyebrow ? sanitizePlainText(src.eyebrow, 60) : undefined,
    title: sanitizePlainText(src.title, 120) || 'Untitled Item',
    description: sanitizePlainText(src.description, 600),
    meta: src.meta ? sanitizePlainText(src.meta, 80) : undefined,
    icon: src.icon ? sanitizePlainText(src.icon, 40).replace(/[^a-zA-Z0-9_-]/g, '') : undefined,
    bullets: bullets && bullets.length > 0 ? bullets : undefined,
    button: sanitizeButton(src.button),
  };
}

export function sanitizeWebsiteSection(raw: any, idx: number): WebsiteSection {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id =
    sanitizePlainText(src.id || `sec-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `sec-${idx + 1}`;
  const type: WebsiteSectionType = ALLOWED_SECTION_TYPES.has(src.type) ? src.type : 'text_story';
  const background: WebsiteSectionBackground = ALLOWED_BACKGROUNDS.has(src.background)
    ? src.background
    : 'glass';
  const imagePosition =
    src.imagePosition === 'left' || src.imagePosition === 'right' || src.imagePosition === 'background'
      ? src.imagePosition
      : 'right';

  const items = Array.isArray(src.items)
    ? src.items.slice(0, 16).map((item: any, i: number) => sanitizeItem(item, i))
    : undefined;

  return {
    id,
    type,
    eyebrow: src.eyebrow ? sanitizePlainText(src.eyebrow, 80) : undefined,
    heading: sanitizePlainText(src.heading, 180) || 'Section Heading',
    subheading: src.subheading ? sanitizePlainText(src.subheading, 400) : undefined,
    body: src.body ? sanitizePlainText(src.body, 3000) : undefined,
    imageUrl: src.imageUrl ? sanitizeSafeImageUrl(src.imageUrl) : undefined,
    imageAlt: src.imageAlt ? sanitizePlainText(src.imageAlt, 180) : undefined,
    imagePosition,
    background,
    accentColor: src.accentColor ? sanitizeHexColor(src.accentColor, '#0A84FF') : undefined,
    textColor: src.textColor ? sanitizeHexColor(src.textColor, '#ffffff') : undefined,
    primaryButton: sanitizeButton(src.primaryButton),
    secondaryButton: sanitizeButton(src.secondaryButton),
    items: items && items.length > 0 ? items : undefined,
  };
}

export function sanitizeWebsitePageContent(
  slug: WebsitePageSlug,
  raw: any,
  fallback: WebsitePageContent
): WebsitePageContent {
  const src = raw && typeof raw === 'object' ? raw : {};
  const sections = Array.isArray(src.sections)
    ? src.sections.slice(0, 24).map((sec: any, idx: number) => sanitizeWebsiteSection(sec, idx))
    : fallback.sections;

  return {
    slug,
    title: sanitizePlainText(src.title, 120) || fallback.title,
    seoDescription: sanitizePlainText(src.seoDescription, 280) || fallback.seoDescription,
    theme: sanitizeWebsiteTheme(src.theme, fallback.theme),
    sections,
  };
}

export function sanitizeSiteSettings(raw: any, fallback: WebsiteSiteSettings): WebsiteSiteSettings {
  const src = raw && typeof raw === 'object' ? raw : {};
  const navLinks: WebsiteNavLink[] = Array.isArray(src.navLinks)
    ? src.navLinks
        .slice(0, 8)
        .map((n: any, i: number) => {
          const label = sanitizePlainText(n?.label, 40);
          const href = sanitizeSafeUrl(n?.href);
          if (!label || !href) return null;
          return {
            id: sanitizePlainText(n?.id || `nav-${i + 1}`, 40).replace(/[^a-zA-Z0-9_-]/g, '') || `nav-${i + 1}`,
            label,
            href,
          };
        })
        .filter((x: WebsiteNavLink | null): x is WebsiteNavLink => Boolean(x))
    : fallback.navLinks;

  return {
    brandName: sanitizePlainText(src.brandName, 60) || fallback.brandName,
    tagline: sanitizePlainText(src.tagline, 160) || fallback.tagline,
    navLinks: navLinks.length > 0 ? navLinks : fallback.navLinks,
    footerNote: sanitizePlainText(src.footerNote, 240) || fallback.footerNote,
    theme: sanitizeWebsiteTheme(src.theme, fallback.theme),
  };
}
