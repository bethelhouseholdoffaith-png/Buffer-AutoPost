import type {
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSiteSettings,
} from '../src/types/platform.js';

export const DEFAULT_SITE_SETTINGS: WebsiteSiteSettings = {
  brandName: 'BufferPlus',
  tagline: 'Giving Buffer the tools it needs',
  navLinks: [
    { id: 'nav-home', label: 'Home', href: '/' },
    { id: 'nav-features', label: 'Features', href: '/features' },
    { id: 'nav-pricing', label: 'Pricing', href: '/pricing' },
    { id: 'nav-about', label: 'About', href: '/about' },
    { id: 'nav-docs', label: 'Docs', href: '/docs' },
    { id: 'nav-roadmap', label: 'Roadmap', href: '/roadmap' },
    { id: 'nav-contact', label: 'Contact', href: '/contact' },
  ],
  footerNote: 'Giving Buffer the tools it needs. API keys stay encrypted server-side per account.',
  theme: {
    accentColor: '#0A84FF',
    headingFont: 'apple',
    bodyFont: 'apple',
    surfaceStyle: 'glass',
  },
};

export const DEFAULT_WEBSITE_PAGES: Record<WebsitePageSlug, WebsitePageContent> = {
  home: {
    slug: 'home',
    title: 'BufferPlus — Giving Buffer the tools it needs',
    seoDescription:
      'Everything you need to manage your social presence. Schedule posts, inspect Buffer analytics, generate AI titles and captions, and analyze video files.',
    theme: {
      accentColor: '#0A84FF',
      headingFont: 'apple',
      bodyFont: 'apple',
      surfaceStyle: 'glass',
    },
    sections: [
      {
        id: 'home-hero',
        type: 'hero',
        eyebrow: 'BufferPlus · Giving Buffer the tools it needs',
        heading: 'Everything you need to manage your social presence.',
        subheading:
          'BufferPlus brings social scheduling, visual calendar management, analytics review, and multi-provider AI assistance together in one calm, streamlined workspace.',
        imageUrl: 'builtin:hero_studio',
        imageAlt: 'BufferPlus content workspace overlooking dusk horizon',
        imagePosition: 'right',
        background: 'glass',
        primaryButton: { label: 'Get Started Free', href: '/register', variant: 'primary' },
        secondaryButton: { label: 'Explore Features', href: '/features', variant: 'secondary' },
      },
      {
        id: 'home-features',
        type: 'feature_grid',
        eyebrow: 'Core Platform',
        heading: 'Focused tools around your existing Buffer workflow.',
        subheading:
          'Every capability maps directly to working backend integrations—no inflated promises or invented metrics.',
        background: 'transparent',
        items: [
          {
            id: 'feat-scheduling',
            eyebrow: '01',
            title: 'Social Scheduling & Calendar',
            description:
              'Queue video posts directly into your next available Buffer slot or custom timestamps, with clear monthly calendar visibility and verified sentAt history import.',
            icon: 'calendar',
          },
          {
            id: 'feat-analytics',
            eyebrow: '02',
            title: 'Analytics Viewer',
            description:
              'Inspect connected channel metrics and recent post performance returned by your Buffer account, with honest states when a metric is unavailable.',
            icon: 'chart',
          },
          {
            id: 'feat-ai-titles',
            eyebrow: '03',
            title: 'AI Title Generator',
            description:
              'Draft click-worthy YouTube SEO titles, hooks, and variations using Cloudflare Workers AI out of the box or BYOK Gemini, OpenAI, and DeepSeek.',
            icon: 'sparkles',
          },
          {
            id: 'feat-video-analysis',
            eyebrow: '04',
            title: 'Video Analysis',
            description:
              'Upload MP4, MOV, or WebM files and let Google Gemini inspect the actual dialogue, visuals, and pacing via the Gemini Files API.',
            icon: 'video',
          },
          {
            id: 'feat-mobile',
            eyebrow: '05',
            title: 'Mobile & Installable Web',
            description:
              'Manage your queue cleanly from mobile browsers or install BufferPlus as a Progressive Web App. Signed Android release app is marked Coming Soon.',
            icon: 'globe',
          },
          {
            id: 'feat-easy',
            eyebrow: '06',
            title: 'Easy to Use & Secure',
            description:
              'Guided onboarding, keyboard-friendly navigation, organization role permissions, and AES-256-GCM encrypted server-side credential storage.',
            icon: 'shield',
          },
        ],
      },
      {
        id: 'home-cta',
        type: 'cta_banner',
        eyebrow: 'Start Building Your Queue',
        heading: 'Ready to bring clarity to your publishing workflow?',
        subheading:
          'Create a free BufferPlus account, connect your Buffer access token when ready, and organize every scheduled post in minutes.',
        background: 'accent',
        primaryButton: { label: 'Get Started Free', href: '/register', variant: 'primary' },
        secondaryButton: { label: 'View Pricing', href: '/pricing', variant: 'secondary' },
      },
    ],
  },
  about: {
    slug: 'about',
    title: 'About — BufferPlus',
    seoDescription:
      'BufferPlus exists to give social media management the tools, clarity, and flexibility it needs to grow.',
    theme: {
      accentColor: '#0A84FF',
      headingFont: 'apple',
      bodyFont: 'apple',
      surfaceStyle: 'glass',
    },
    sections: [
      {
        id: 'about-hero',
        type: 'hero',
        eyebrow: 'About BufferPlus',
        heading: 'Giving social media management the clarity and tools it needs to grow.',
        subheading:
          'BufferPlus brings scheduling, analytics review, AI-assisted drafting, and multi-channel organization into a quiet, intentional interface built for real publishing work.',
        imageUrl: 'builtin:about_studio',
        imageAlt: 'Minimal creative studio space',
        imagePosition: 'right',
        background: 'glass',
        primaryButton: { label: 'Explore Features', href: '/features', variant: 'primary' },
        secondaryButton: { label: 'Read Documentation', href: '/docs', variant: 'secondary' },
      },
      {
        id: 'about-principles',
        type: 'feature_grid',
        eyebrow: 'Our Principles',
        heading: 'Designed around honesty, control, and speed.',
        background: 'transparent',
        items: [
          {
            id: 'prin-clarity',
            eyebrow: '01',
            title: 'Honest Capabilities & Metrics',
            description:
              'When Buffer does not expose an analytic metric or historical timestamp, BufferPlus reports the real API state rather than guessing numbers.',
            icon: 'shield',
          },
          {
            id: 'prin-security',
            eyebrow: '02',
            title: 'Server-Encrypted Credentials',
            description:
              'Your Buffer Personal Access Token and optional AI keys are encrypted at rest on the backend with AES-256-GCM and never saved in browser localStorage.',
            icon: 'lock',
          },
          {
            id: 'prin-teams',
            eyebrow: '03',
            title: 'Built for Solo Creators & Teams',
            description:
              'Work from a private workspace or collaborate across Organizations with server-enforced Owner, Admin, Editor, and Viewer permissions.',
            icon: 'users',
          },
        ],
      },
      {
        id: 'about-story',
        type: 'text_story',
        eyebrow: 'Architecture',
        heading: 'Focused frontend paired with persistent cloud infrastructure.',
        body: 'BufferPlus runs on a fast React interface connected to a Node/Express proxy, Turso libSQL persistence, Buffer GraphQL publishing APIs, Cloudflare Workers AI text models, and Google Gemini video understanding. Preferences and custom wallpapers sync cleanly across devices with local IndexedDB caching.',
        background: 'glass',
      },
    ],
  },
  features: {
    slug: 'features',
    title: 'Features — BufferPlus',
    seoDescription:
      'Explore Buffer scheduling, Analytics Viewer, AI Title Generator, Gemini video analysis, organization roles, and mobile access in BufferPlus.',
    theme: {
      accentColor: '#0A84FF',
      headingFont: 'apple',
      bodyFont: 'apple',
      surfaceStyle: 'glass',
    },
    sections: [
      {
        id: 'feat-hero',
        type: 'hero',
        eyebrow: 'Features',
        heading: 'Tools built specifically to extend your Buffer publishing workflow.',
        subheading:
          'Publish consistently across channels, inspect performance metrics cleanly, generate SEO titles, and analyze full video files before queueing.',
        imageUrl: 'builtin:feature_workflow',
        imageAlt: 'Video editing and publishing workstation',
        imagePosition: 'right',
        background: 'glass',
        primaryButton: { label: 'Get Started Free', href: '/register', variant: 'primary' },
        secondaryButton: { label: 'View Roadmap', href: '/roadmap', variant: 'secondary' },
      },
      {
        id: 'feat-steps',
        type: 'steps',
        eyebrow: 'How It Works',
        heading: 'From raw clip to scheduled Buffer post in four steps.',
        background: 'transparent',
        items: [
          {
            id: 'step-1',
            eyebrow: 'Step 1',
            title: 'Create your account',
            description: 'Register an account, choose a personal or team workspace, and finish guided onboarding.',
          },
          {
            id: 'step-2',
            eyebrow: 'Step 2',
            title: 'Connect Buffer',
            description: 'Add your encrypted Buffer Personal Access Token to sync connected channels and posting schedules.',
          },
          {
            id: 'step-3',
            eyebrow: 'Step 3',
            title: 'Analyze or draft titles',
            description: 'Draft titles with Cloudflare Workers AI or BYOK providers, or upload video footage for Gemini frame and dialogue understanding.',
          },
          {
            id: 'step-4',
            eyebrow: 'Step 4',
            title: 'Schedule & monitor',
            description: 'Send posts directly to the next open slot on your calendar, import sent history, and monitor channel analytics.',
          },
        ],
      },
    ],
  },
  pricing: {
    slug: 'pricing',
    title: 'Pricing — BufferPlus',
    seoDescription:
      'Compare Free, Creator, Pro, and Business plans with monthly and yearly billing options and a 7-day trial on paid tiers.',
    theme: {
      accentColor: '#0A84FF',
      headingFont: 'apple',
      bodyFont: 'apple',
      surfaceStyle: 'glass',
    },
    sections: [
      {
        id: 'price-hero',
        type: 'hero',
        eyebrow: 'Pricing',
        heading: 'Simple plans built for every stage of growth.',
        subheading:
          'Start free with bring-your-own API flexibility, or explore paid tiers with a 7-day free trial and monthly or yearly billing options.',
        background: 'glass',
        primaryButton: { label: 'Get Started Free', href: '/register', variant: 'primary' },
        secondaryButton: { label: 'Contact Sales', href: '/contact?category=billing', variant: 'secondary' },
      },
    ],
  },
  contact: {
    slug: 'contact',
    title: 'Contact — BufferPlus',
    seoDescription:
      'Reach the BufferPlus support team with technical questions, bug reports, billing inquiries, or feature feedback.',
    theme: {
      accentColor: '#0A84FF',
      headingFont: 'apple',
      bodyFont: 'apple',
      surfaceStyle: 'glass',
    },
    sections: [
      {
        id: 'contact-hero',
        type: 'hero',
        eyebrow: 'Contact Support',
        heading: 'We’re here to help keep your schedule moving.',
        subheading:
          'Send a support inquiry, report a bug, or ask about team onboarding and Business plans. All submissions are validated and saved securely.',
        background: 'glass',
      },
      {
        id: 'contact-form-section',
        type: 'contact_form',
        eyebrow: 'Send a Message',
        heading: 'Send a message to BufferPlus.',
        subheading: 'Choose a category so your note routes cleanly.',
        background: 'transparent',
      },
    ],
  },
};
