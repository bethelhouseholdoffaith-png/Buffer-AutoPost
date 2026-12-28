import type { DocArticle } from '../../types/platform';

export const DOC_ARTICLES: DocArticle[] = [
  {
    slug: 'getting-started',
    title: 'Getting started with BufferPlus',
    category: 'Getting Started',
    readTime: '3 min read',
    summary:
      'Overview of BufferPlus ("Giving Buffer the tools it needs"), supported channels, and how your account connects to Buffer and AI providers.',
    steps: [
      'Create a BufferPlus account at /register and review Privacy Policy and Terms of Service.',
      'Choose a personal workspace or create/join an Organization.',
      'Connect your Buffer Personal Access Token to load connected social channels.',
      'Upload a video clip or open AI Title Studio to start scheduling.',
    ],
    sections: [
      {
        heading: 'What BufferPlus handles',
        body: [
          'BufferPlus extends your existing Buffer account with a dedicated video upload wizard, visual calendar slot discovery, current-month published history sync, analytics viewing, and multi-provider AI title and video understanding tools.',
        ],
        bullets: [
          'Works with Buffer Free, Essentials, and Team plans within your Buffer account limits.',
          'Runs cleanly across desktop browsers, mobile browsers, and installable PWA.',
          'Keeps API credentials encrypted server-side per account using AES-256-GCM.',
        ],
      },
    ],
  },
  {
    slug: 'creating-an-account',
    title: 'Creating an account',
    category: 'Getting Started',
    readTime: '2 min read',
    summary: 'Register securely with email validation, password hashing, and multi-device cloud session sync.',
    steps: [
      'Visit /register and enter your display name, email address, and password (minimum 8 characters).',
      'Review and accept the current Privacy Policy and Terms of Service.',
      'Submit the form to create your account and receive an HttpOnly session cookie.',
    ],
    sections: [
      {
        heading: 'Security & sessions',
        body: [
          'Passwords are hashed on the backend and sessions use HttpOnly cookies with multi-device session listing in Account Settings so you can inspect or revoke active browsers anytime.',
        ],
      },
    ],
  },
  {
    slug: 'completing-onboarding',
    title: 'Completing onboarding',
    category: 'Getting Started',
    readTime: '3 min read',
    summary: 'Finish profile, workspace or team invite setup, Buffer connection, and starting theme.',
    steps: [
      'Enter your name, email address, and password during Steps 1 and 2.',
      'Join an existing team via invite link or enter a name to create a new team workspace in Step 3.',
      'Verify a valid Buffer API key in Step 4 when creating a new team (optional if joining via an active team invite).',
      'Pick your starting appearance theme in Step 5 to launch your workspace. Connect Google Gemini anytime later under Settings -> AI Providers.',
    ],
    sections: [
      {
        heading: 'Teams, invites, and optional AI keys',
        body: [
          'New teams verify a Buffer API token during onboarding so channels and queue slots load right away. Invited team members can join without entering their own Buffer key.',
          'Google Gemini and other BYOK AI providers are optional and configured inside Settings -> AI Providers whenever you need video analysis or custom title models.',
        ],
      },
    ],
  },
  {
    slug: 'connecting-buffer-accounts',
    title: 'Connecting Buffer accounts',
    category: 'Getting Started',
    readTime: '3 min read',
    summary: 'Generate a Buffer Personal Access Token and sync your Buffer organizations and channels safely.',
    steps: [
      'Open Buffer developer/account settings and copy your Personal Access Token.',
      'Paste your Buffer token in Onboarding Step 4, when creating a new organization, or under Settings -> Integrations.',
      'Submit to verify live with Buffer and sync your social channels.',
    ],
    sections: [
      {
        heading: 'What gets synced from Buffer',
        body: [
          'BufferPlus queries Buffer’s GraphQL endpoint server-side to load your organizations, active social channels, posting schedules, timezones, and queue pause status.',
          'When connecting inside a team Organization with Admin or Owner permissions, connected channels are shared securely across that Organization.',
        ],
      },
    ],
  },
  {
    slug: 'managing-social-accounts',
    title: 'Managing social accounts',
    category: 'Scheduling & Calendar',
    readTime: '3 min read',
    summary: 'Understand channel availability across YouTube, Instagram, TikTok, LinkedIn, Facebook, Pinterest, X, and Threads.',
    sections: [
      {
        heading: 'Dynamic channel availability',
        body: [
          'BufferPlus automatically displays whatever channels exist in your connected Buffer account—including YouTube Shorts, Instagram Reels, TikTok, LinkedIn, Facebook Video, Pinterest, X (Twitter), and Threads.',
          'To add or reconnect a social profile, connect it inside Buffer first, then click Refresh Channels inside the Social Accounts tab.',
        ],
      },
      {
        heading: 'Organization channel sharing',
        body: [
          'Viewers can inspect shared organization channels in read-only mode, Editors can schedule posts into shared channels, and Admins/Owners can refresh or replace connected Buffer tokens.',
        ],
      },
    ],
  },
  {
    slug: 'creating-posts',
    title: 'Creating posts',
    category: 'Scheduling & Calendar',
    readTime: '4 min read',
    summary: 'Use the 4-step Upload Wizard to prepare video clips, write titles or captions, and choose destination channels.',
    steps: [
      'Click Create Post from Home, Library, or Calendar.',
      'Select an MP4, MOV, or WebM video file (up to 200 MB).',
      'Choose manual title entry, Gemini video analysis, or AI Title Studio drafting.',
      'Configure destination channel options (e.g., YouTube Shorts privacy/category) and submit.',
    ],
    sections: [
      {
        heading: 'Media delivery safeguards',
        body: [
          'Uploaded video files remain in isolated temporary storage on the server and are served over cryptographically token-gated URLs strictly long enough for Buffer ingestion.',
        ],
      },
    ],
  },
  {
    slug: 'scheduling-posts',
    title: 'Scheduling posts',
    category: 'Scheduling & Calendar',
    readTime: '3 min read',
    summary: 'Schedule automatically into your next open Buffer queue slot or pick a custom date and time.',
    sections: [
      {
        heading: 'Next available slot vs. custom time',
        body: [
          'BufferPlus reads each channel’s Buffer postingSchedule and timezone to highlight the next open slot automatically.',
          'If you prefer an exact launch window, switch scheduling mode to Custom Date & Time before queuing your post to Buffer GraphQL.',
        ],
      },
    ],
  },
  {
    slug: 'using-the-calendar',
    title: 'Using the calendar',
    category: 'Scheduling & Calendar',
    readTime: '3 min read',
    summary: 'Filter posts by channel, inspect scheduled dates, and import current-month published Buffer history.',
    sections: [
      {
        heading: 'Importing Buffer history cleanly',
        body: [
          'Click Sync Month History in the Calendar toolbar to import published posts from the current calendar month.',
          'BufferPlus strictly requires verified sentAt timestamps from Buffer and never substitutes creation dates when placing historical posts on the calendar.',
        ],
      },
    ],
  },
  {
    slug: 'understanding-analytics',
    title: 'Understanding analytics',
    category: 'Scheduling & Calendar',
    readTime: '3 min read',
    summary: 'Review 30-day Buffer metrics and recent post performance with honest unavailable-state handling.',
    sections: [
      {
        heading: 'Real Buffer metrics only',
        body: [
          'The Analytics Viewer fetches live GraphQL daily metrics and recent sent/scheduled posts over a customizable date window (defaulting to the past 30 days).',
          'If a connected social network or Buffer plan tier does not expose certain metric fields, BufferPlus clearly labels them as unavailable rather than inventing estimates.',
        ],
      },
    ],
  },
  {
    slug: 'using-ai-title-generation',
    title: 'Using AI title generation',
    category: 'AI & Video',
    readTime: '4 min read',
    summary: 'Draft and refine SEO titles, captions, and variations inside AI Title Studio and text rewrite tools.',
    sections: [
      {
        heading: 'Server-hosted Cloudflare Workers AI',
        body: [
          'Out of the box, BufferPlus connects to Cloudflare Workers AI on the server for caption polishing, rewrites, variations, and YouTube SEO Title Studio suggestions—with zero extra API keys required from you.',
        ],
      },
      {
        heading: 'Switching to BYOK providers in Title Studio',
        body: [
          'Inside AI Title Studio, you can also select Google Gemini, OpenAI (gpt-4o-mini), or DeepSeek (deepseek-chat) whenever you have connected your own key in Account Settings.',
        ],
      },
    ],
  },
  {
    slug: 'uploading-and-analyzing-videos',
    title: 'Uploading and analyzing videos',
    category: 'AI & Video',
    readTime: '4 min read',
    summary: 'Let Google Gemini inspect actual video footage, dialogue, and visuals via the Gemini Files API.',
    sections: [
      {
        heading: 'Why Gemini is required for video files',
        body: [
          'Cloudflare Workers AI, OpenAI, and DeepSeek integrations in BufferPlus operate exclusively on text prompts and metadata.',
          'When you want the AI to actually watch an uploaded video file (spoken dialogue, on-screen text, pacing), BufferPlus routes that file securely through your personal encrypted Google Gemini key using the Gemini Files API.',
        ],
      },
    ],
  },
  {
    slug: 'managing-ai-providers',
    title: 'Managing AI providers',
    category: 'AI & Video',
    readTime: '3 min read',
    summary: 'Connect, test, prioritize, or clear your encrypted Gemini, OpenAI, and DeepSeek API keys.',
    steps: [
      'Navigate to Settings -> AI Providers.',
      'Choose your preferred default Title Studio generator (Auto, Cloudflare, Gemini, OpenAI, or DeepSeek).',
      'Paste any BYOK key and use Test Connection to verify it live without exposing secret tokens to the browser.',
      'Remove individual keys anytime using Clear Key.',
    ],
    sections: [
      {
        heading: 'Credential isolation',
        body: [
          'BYOK credentials are encrypted on the backend server using AES-256-GCM before storage in Turso and are never returned to the frontend in plaintext.',
        ],
      },
    ],
  },
  {
    slug: 'account-settings',
    title: 'Account settings',
    category: 'Account & Support',
    readTime: '3 min read',
    summary: 'Manage profile info, passwords, active browser sessions, Appearance Studio themes, and custom wallpapers.',
    sections: [
      {
        heading: 'Custom wallpapers & cross-device sync',
        body: [
          'Upload PNG, JPEG, or WebP wallpapers up to 1 MB (resized to max 1920px). Custom wallpapers persist in Turso BLOB storage linked to your user ID and cache locally via IndexedDB for instant offline startup.',
        ],
      },
      {
        heading: 'Session security',
        body: [
          'Review every active session under Account Settings and revoke individual sessions or sign out across all other devices anytime.',
        ],
      },
    ],
  },
  {
    slug: 'troubleshooting',
    title: 'Troubleshooting',
    category: 'Account & Support',
    readTime: '4 min read',
    summary: 'Quick fixes for Buffer rate limits, expired video uploads, missing sentAt history, or Gemini quota errors.',
    sections: [
      {
        heading: 'Common issues and resolutions',
        body: [
          'Most scheduling or AI errors return a concrete action hint from the backend proxy.',
        ],
        bullets: [
          'Buffer 401/Disconnected: Re-verify your Personal Access Token in Settings -> Integrations.',
          'Buffer 429 Rate Limit: Wait until the displayed retry timer clears before syncing channels or importing monthly history.',
          'Video session expired (404): Temporary upload files expire automatically after 30 minutes if not queued; re-select the file and submit.',
          'Gemini video errors: Confirm your Gemini API key has active quota and the file is a valid MP4, MOV, or WebM.',
        ],
      },
    ],
  },
  {
    slug: 'faq',
    title: 'Documentation FAQ',
    category: 'Account & Support',
    readTime: '2 min read',
    summary: 'Quick answers and direct links to the full BufferPlus FAQ, Pricing, and Contact pages.',
    sections: [
      {
        heading: 'Need more answers?',
        body: [
          'Visit our dedicated /faq page for comprehensive questions covering accounts, billing trials, supported social platforms, mobile access, and privacy.',
        ],
      },
    ],
  },
];
