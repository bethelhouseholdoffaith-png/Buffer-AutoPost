export interface FaqEntry {
  id: string;
  topic: 'Platform' | 'Buffer' | 'AI & Video' | 'Pricing & Mobile' | 'Privacy & Support';
  question: string;
  answer: string;
}

export const FAQ_ENTRIES: FaqEntry[] = [
  {
    id: 'what-is-bufferplus',
    topic: 'Platform',
    question: 'What is BufferPlus?',
    answer:
      'BufferPlus is a focused social scheduling and content workspace built around your existing Buffer account. It pairs visual calendar planning, verified sentAt history import, analytics viewing, Cloudflare/BYOK AI title tools, and Gemini video file understanding inside one clean interface.',
  },
  {
    id: 'buffer-connection',
    topic: 'Buffer',
    question: 'How does BufferPlus connect to Buffer?',
    answer:
      'Inside Settings -> Integrations (or during onboarding), you paste your Buffer Personal Access Token. BufferPlus encrypts that token per user with AES-256-GCM on the backend and uses it solely to fetch channels, posting schedules, analytics, and schedule posts via Buffer’s GraphQL API.',
  },
  {
    id: 'supported-platforms',
    topic: 'Buffer',
    question: 'What social platforms are supported?',
    answer:
      'BufferPlus dynamically displays channels connected inside your Buffer account, including YouTube, Instagram, TikTok, LinkedIn, Facebook, Pinterest, X (Twitter), and Threads. Channel availability mirrors what is active in Buffer.',
  },
  {
    id: 'ai-title-generation',
    topic: 'AI & Video',
    question: 'How does AI title generation work?',
    answer:
      'BufferPlus includes server-hosted Cloudflare Workers AI out of the box for text rewrites, captions, variations, and YouTube SEO Title Studio suggestions. You can also connect optional personal Google Gemini, OpenAI, or DeepSeek keys in Settings -> AI Providers.',
  },
  {
    id: 'video-analysis',
    topic: 'AI & Video',
    question: 'How does video analysis work?',
    answer:
      'When you upload an MP4, MOV, or WebM video in the Upload Wizard and request video analysis, BufferPlus uploads the clip via your encrypted Google Gemini API key to the Gemini Files API. Gemini inspects spoken dialogue, on-screen text, and visuals to propose grounded titles and summaries.',
  },
  {
    id: 'supported-ai-providers',
    topic: 'AI & Video',
    question: 'Which AI providers are supported and what can each do?',
    answer:
      'Cloudflare Workers AI runs server-side for text drafting and Title Studio without a user key. Google Gemini handles both full video file analysis (with your encrypted key) and SEO Title Studio. OpenAI and DeepSeek are supported as BYOK providers specifically inside YouTube SEO Title Studio—neither analyzes video files directly.',
  },
  {
    id: 'mobile-android',
    topic: 'Pricing & Mobile',
    question: 'Can I use BufferPlus on mobile and is there an Android app?',
    answer:
      'Yes—BufferPlus runs smoothly on iOS and Android browsers today and can be installed as a Progressive Web App (PWA). A Capacitor Android project and automated debug APK build pipeline exist in our repository, while the signed public Android release / Play Store version is Coming Soon.',
  },
  {
    id: 'free-plan-pricing',
    topic: 'Pricing & Mobile',
    question: 'Is there a free plan and how do Creator, Pro, and Business plans work?',
    answer:
      'Yes. The Free plan ($0) includes core scheduling, calendar tools, analytics viewing, and bring-your-own API keys. Paid tiers list Creator ($15/month or $150/year) and Pro ($5/month or $50/year), each backed by a 7-day trial architecture, plus custom Business onboarding. Please note our pricing page flags that Creator currently sits above Pro per the current plan schedule while live Stripe keys are finalized.',
  },
  {
    id: 'free-trial',
    topic: 'Pricing & Mobile',
    question: 'How does the 7-day trial work?',
    answer:
      'When Stripe checkout keys are active on a deployment, paid Creator and Pro checkouts configure a 7-day trial period prior to the first subscription charge. Until live Stripe merchant keys are enabled on this host, only the Free workspace activates self-serve without fake billing.',
  },
  {
    id: 'suggestions-and-bugs',
    topic: 'Privacy & Support',
    question: 'How do I suggest a feature or report a bug?',
    answer:
      'Use /suggestions to submit new feature ideas directly into our database, or visit /contact and choose "Bug report" or "Technical support" so the team can review your note.',
  },
  {
    id: 'privacy-credentials',
    topic: 'Privacy & Support',
    question: 'How are my account data and API keys protected?',
    answer:
      'API tokens for Buffer, Gemini, OpenAI, and DeepSeek are encrypted server-side per user account and are never written to browser localStorage. Multi-user Organizations enforce membership and role checks strictly on the backend. Full details are published in our Privacy Policy (/privacy) and Terms of Service (/terms).',
  },
  {
    id: 'contact-support',
    topic: 'Privacy & Support',
    question: 'How can I contact BufferPlus support?',
    answer:
      'Visit /contact to submit a categorized support message. If you are logged in, your account email fills automatically as the reply address.',
  },
];
