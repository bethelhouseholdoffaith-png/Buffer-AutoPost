import type {
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSiteSettings,
} from '../src/types/platform.js';

export const DEFAULT_SITE_SETTINGS: WebsiteSiteSettings = {
  brandName: 'AutoBuffer Studio',
  tagline: 'Video scheduling, AI metadata, and Buffer publishing in one workspace.',
  navLinks: [
    { id: 'nav-home', label: 'Home', href: '/' },
    { id: 'nav-features', label: 'Features', href: '/features' },
    { id: 'nav-pricing', label: 'Pricing', href: '/pricing' },
    { id: 'nav-about', label: 'About', href: '/about' },
    { id: 'nav-contact', label: 'Contact', href: '/contact' },
  ],
  footerNote: 'Built with your own Buffer and Gemini API keys. Credentials stay encrypted on the server.',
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
    title: 'AutoBuffer Studio — Plan, Caption, and Schedule Video Across Buffer',
    seoDescription:
      'Upload videos, generate grounded titles and captions with Gemini AI, inspect publishing history, and schedule straight into your Buffer queues.',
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
        eyebrow: 'Video Scheduling Workspace',
        heading: 'Schedule every video with clarity and calm.',
        subheading:
          'AutoBuffer Studio connects your Buffer queues and Gemini API key in one focused workspace—upload footage, generate grounded titles, review history, and manage your team without clutter.',
        imageUrl: 'builtin:hero_studio',
        imageAlt: 'AutoBuffer Studio desk overlooking alpine peaks at twilight',
        imagePosition: 'right',
        background: 'glass',
        primaryButton: { label: 'Create Account', href: '/register', variant: 'accent' },
        secondaryButton: { label: 'Explore Features', href: '/features', variant: 'secondary' },
      },
      {
        id: 'home-features',
        type: 'feature_grid',
        eyebrow: 'What You Can Do Today',
        heading: 'Every part of your video publishing workflow, connected.',
        subheading:
          'Built directly on the real Buffer GraphQL API and Gemini video analysis—no invented metrics, no fabricated automation.',
        background: 'transparent',
        items: [
          {
            id: 'feat-upload',
            eyebrow: '01',
            title: 'Guided Video Upload & Scheduling',
            description:
              'Upload MP4, MOV, or WebM clips, choose target Buffer channels, and schedule directly into your next open queue slot or a custom time.',
            icon: 'upload',
          },
          {
            id: 'feat-gemini',
            eyebrow: '02',
            title: 'Gemini Video Analysis',
            description:
              'Inspect actual footage with your encrypted Gemini API key to propose concise summaries, publish-ready titles, and alternatives you can edit before posting.',
            icon: 'sparkles',
          },
          {
            id: 'feat-calendar',
            eyebrow: '03',
            title: 'Visual Calendar & History Sync',
            description:
              'See upcoming scheduled posts beside verified published history imported from Buffer using real sentAt timestamps.',
            icon: 'calendar',
          },
          {
            id: 'feat-library',
            eyebrow: '04',
            title: 'Content Library & Real Analytics',
            description:
              'Filter drafts, scheduled posts, published history, and failures in one place. Inspect real Buffer metrics and clearly flagged unavailable fields.',
            icon: 'chart',
          },
          {
            id: 'feat-orgs',
            eyebrow: '05',
            title: 'Organizations & Role Access',
            description:
              'Collaborate with Owner, Admin, Editor, and Viewer roles. Share expiring invitation links and keep each organization’s workspace isolated.',
            icon: 'users',
          },
          {
            id: 'feat-appearance',
            eyebrow: '06',
            title: 'Customizable Liquid Glass Studio',
            description:
              'Tune blur, transparency, saturation, shadows, corners, and custom wallpapers synced permanently to your account and cached offline.',
            icon: 'layers',
          },
        ],
      },
      {
        id: 'home-showcase',
        type: 'showcase_split',
        eyebrow: 'From Footage to Queue',
        heading: 'Upload once, review AI-grounded metadata, and publish on schedule.',
        body: 'Your Buffer token and Gemini API key are encrypted server-side per account and never stored in browser localStorage. Schedule across YouTube, Instagram, TikTok, LinkedIn, Facebook, Pinterest, or Threads whenever those channels exist in your connected Buffer account.',
        imageUrl: 'builtin:feature_workflow',
        imageAlt: 'Video editing desk with cinema lens and timeline display',
        imagePosition: 'left',
        background: 'glass',
        primaryButton: { label: 'View Features', href: '/features', variant: 'primary' },
      },
      {
        id: 'home-cta',
        type: 'cta_banner',
        eyebrow: 'Ready When You Are',
        heading: 'Bring your Buffer queue and Gemini key into one workspace.',
        subheading:
          'Create an account in a short step-by-step setup, connect your keys when ready, and start organizing your video calendar.',
        background: 'accent',
        primaryButton: { label: 'Create Free Account', href: '/register', variant: 'primary' },
        secondaryButton: { label: 'Sign In', href: '/login', variant: 'secondary' },
      },
    ],
  },
  about: {
    slug: 'about',
    title: 'About — AutoBuffer Studio',
    seoDescription:
      'Learn how AutoBuffer Studio pairs bring-your-own-key security with calm, tactile video scheduling tools.',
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
        eyebrow: 'About AutoBuffer Studio',
        heading: 'Built for creators and teams who value honest, calm software.',
        subheading:
          'AutoBuffer Studio brings together video uploads, real Buffer queue management, Gemini video understanding, and clean team permissions without hiding behind dark patterns or invented analytics.',
        imageUrl: 'builtin:about_studio',
        imageAlt: 'Minimal creative studio with curved frosted glass partitions',
        imagePosition: 'right',
        background: 'glass',
        primaryButton: { label: 'Explore Features', href: '/features', variant: 'accent' },
        secondaryButton: { label: 'Contact Us', href: '/contact', variant: 'secondary' },
      },
      {
        id: 'about-principles',
        type: 'feature_grid',
        eyebrow: 'Core Principles',
        heading: 'Three commitments that guide every screen.',
        background: 'transparent',
        items: [
          {
            id: 'prin-real-data',
            eyebrow: '01',
            title: 'Real Data Only',
            description:
              'When Buffer does not expose a metric or timestamp, AutoBuffer says so clearly instead of fabricating estimates or substituting dates.',
            icon: 'shield',
          },
          {
            id: 'prin-byok',
            eyebrow: '02',
            title: 'Encrypted Bring-Your-Own Keys',
            description:
              'Buffer and Gemini credentials are encrypted at rest on the backend and proxied server-side, never written to browser storage.',
            icon: 'lock',
          },
          {
            id: 'prin-isolation',
            eyebrow: '03',
            title: 'Organization Isolation',
            description:
              'Every team workspace enforces membership and role permissions on the server so drafts, channels, and schedules stay private.',
            icon: 'users',
          },
        ],
      },
      {
        id: 'about-story',
        type: 'text_story',
        eyebrow: 'Architecture',
        heading: 'Runs cleanly with your existing hosting stack.',
        body: 'AutoBuffer Studio pairs a fast React and Vite frontend (compatible with GitHub Pages SPA routing) with an Express backend and Turso database for persistent accounts, encrypted credentials, organization data, website content, and custom wallpaper BLOBs cached locally via IndexedDB for instant offline startup.',
        background: 'glass',
      },
    ],
  },
  features: {
    slug: 'features',
    title: 'Features — AutoBuffer Studio',
    seoDescription:
      'Explore video uploads, Gemini AI analysis, Buffer GraphQL calendar sync, Content Library, Analytics, Organizations, and the Website Builder.',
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
        eyebrow: 'Capabilities',
        heading: 'Real publishing tools built around Buffer and Gemini.',
        subheading:
          'Every capability below is wired to working backend endpoints and live data—ready to use once you connect your account keys.',
        imageUrl: 'builtin:feature_workflow',
        imageAlt: 'Video editing station showing timeline and camera lens',
        imagePosition: 'right',
        background: 'glass',
        primaryButton: { label: 'Create Account', href: '/register', variant: 'accent' },
      },
      {
        id: 'feat-steps',
        type: 'steps',
        eyebrow: 'Workflow',
        heading: 'From raw clip to published post in four clear steps.',
        background: 'transparent',
        items: [
          {
            id: 'step-1',
            eyebrow: 'Step 1',
            title: 'Create your account and organization',
            description: 'Start with your email address, set up a personal or team workspace, or join using an organization invitation link.',
          },
          {
            id: 'step-2',
            eyebrow: 'Step 2',
            title: 'Connect Buffer and Gemini',
            description: 'Store your Buffer Personal Access Token and Gemini API key encrypted on the server to sync connected channels and enable video understanding.',
          },
          {
            id: 'step-3',
            eyebrow: 'Step 3',
            title: 'Upload and review metadata',
            description: 'Upload supported video files, review Gemini-generated titles and summaries, and edit captions or platform-specific options.',
          },
          {
            id: 'step-4',
            eyebrow: 'Step 4',
            title: 'Schedule, sync, and analyze',
            description: 'Send to your next open Buffer slot, import current-month published history via verified sentAt timestamps, and review real analytics.',
          },
        ],
      },
      {
        id: 'feat-matrix',
        type: 'feature_grid',
        eyebrow: 'Included Modules',
        heading: 'Complete workspace modules included out of the box.',
        background: 'glass',
        items: [
          {
            id: 'mod-lib',
            title: 'Content Library',
            description: 'Organize drafts, scheduled posts, published history, and failures with search, channel filters, sorting, and post editing.',
            icon: 'folder',
          },
          {
            id: 'mod-analytics',
            title: 'Real Analytics Dashboard',
            description: 'Default 30-day view showing real Buffer GraphQL metrics, date ranges, channel filters, and honest unavailable-metric states.',
            icon: 'chart',
          },
          {
            id: 'mod-calendar',
            title: 'Calendar Grid & Slot Finder',
            description: 'Automatically highlights your next open Buffer queue slot and supports one-click monthly history import.',
            icon: 'calendar',
          },
          {
            id: 'mod-org',
            title: 'Multi-User Organizations',
            description: 'Owner, Admin, Editor, and Viewer roles with secure expiring invite tokens, usage limits, revocation, and custom org logos.',
            icon: 'users',
          },
          {
            id: 'mod-cms',
            title: 'Admin Website Builder',
            description: 'Visual editor inside the Admin Console with drafts, live desktop/mobile preview, drag-and-drop section ordering, and version history.',
            icon: 'layers',
          },
          {
            id: 'mod-appearance',
            title: 'Appearance Studio',
            description: 'Fine-tune corner radius, transparency, blur, saturation, refraction, borders, shadows, animations, and custom cloud-synced wallpapers.',
            icon: 'sparkles',
          },
        ],
      },
    ],
  },
  pricing: {
    slug: 'pricing',
    title: 'Pricing — AutoBuffer Studio',
    seoDescription:
      'Transparent bring-your-own-key access. AutoBuffer Studio does not add subscription markups or invent fake pricing tiers.',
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
        heading: 'Bring your own keys. No hidden studio fees.',
        subheading:
          'AutoBuffer Studio connects directly to the Buffer and Gemini accounts you already control. Plans and usage limits for publishing and AI analysis come directly from your Buffer and Google AI Studio accounts.',
        background: 'glass',
        primaryButton: { label: 'Create Account', href: '/register', variant: 'accent' },
        secondaryButton: { label: 'Ask a Question', href: '/contact', variant: 'secondary' },
      },
      {
        id: 'price-cards',
        type: 'pricing_cards',
        eyebrow: 'How Costs Work',
        heading: 'Clear breakdown of what powers your workspace.',
        background: 'transparent',
        items: [
          {
            id: 'tier-studio',
            eyebrow: 'Workspace Access',
            title: 'AutoBuffer Studio',
            meta: 'No paid studio tier listed',
            description: 'Access the web studio, calendar, content library, organizations, appearance studio, and website builder through your hosted deployment.',
            bullets: [
              'Multi-user organizations with Owner, Admin, Editor, and Viewer roles',
              'Content Library, Calendar Grid, and Buffer history import',
              'Encrypted server-side API key storage',
              'Custom wallpapers stored in Turso and cached in IndexedDB',
            ],
            button: { label: 'Create Account', href: '/register', variant: 'accent' },
          },
          {
            id: 'tier-buffer',
            eyebrow: 'Publishing Provider',
            title: 'Your Buffer Account',
            meta: 'Billed directly by Buffer',
            description: 'Channel counts, queue limits, and GraphQL rate limits are determined by the Buffer plan connected via your Personal Access Token.',
            bullets: [
              'Works with Free, Essentials, and Team Buffer plans',
              'Respects your real Buffer posting schedules and timezones',
              'Displays real API rate-limit status when returned',
            ],
            button: { label: 'Buffer Pricing', href: 'https://buffer.com/pricing', variant: 'secondary' },
          },
          {
            id: 'tier-gemini',
            eyebrow: 'AI Provider',
            title: 'Your Gemini API Key',
            meta: 'Billed directly by Google',
            description: 'Video understanding and title generation run only when you upload a video with your own Gemini API key connected.',
            bullets: [
              'Optional—manual scheduling works without a Gemini key',
              'Encrypted on your backend server per user account',
              'Usage stays under your own Google AI Studio quota',
            ],
            button: { label: 'View Features', href: '/features', variant: 'secondary' },
          },
        ],
      },
      {
        id: 'price-faq',
        type: 'faq',
        eyebrow: 'Questions',
        heading: 'Common pricing and setup questions.',
        background: 'glass',
        items: [
          {
            id: 'faq-1',
            title: 'Do I need a paid Buffer plan to use AutoBuffer Studio?',
            description:
              'No. AutoBuffer Studio works with Buffer Free accounts as well as Essentials and Team accounts, within whatever channel and queue limits Buffer applies to your account.',
          },
          {
            id: 'faq-2',
            title: 'Is a Gemini API key required?',
            description:
              'No. A Gemini key is optional and only used when you want automated video analysis and title suggestions. You can enter titles and captions manually anytime.',
          },
          {
            id: 'faq-3',
            title: 'Can an administrator update this pricing page later?',
            description:
              'Yes. Authorized administrators can edit, preview, publish, and restore previous versions of this page directly from the Admin Dashboard Website Builder.',
          },
        ],
      },
    ],
  },
  contact: {
    slug: 'contact',
    title: 'Contact — AutoBuffer Studio',
    seoDescription:
      'Send a message directly to the AutoBuffer Studio team for setup questions, organization onboarding, or feedback.',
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
        eyebrow: 'Contact',
        heading: 'Get in touch with the team.',
        subheading:
          'Have a question about connecting Buffer, setting up an organization, or self-hosting AutoBuffer Studio? Send a note below and it will be saved securely for an administrator to review.',
        background: 'glass',
      },
      {
        id: 'contact-form-section',
        type: 'contact_form',
        eyebrow: 'Send a Message',
        heading: 'Tell us how we can help.',
        subheading: 'Messages are validated and stored directly in the workspace database.',
        background: 'transparent',
      },
    ],
  },
};
