export const LEGAL_POLICY_VERSION = '2026-12-20-draft-v1';
export const LEGAL_EFFECTIVE_DATE = '[EFFECTIVE_DATE — e.g., December 20, 2026]';
export const LEGAL_LAST_UPDATED = 'December 20, 2026 (Draft for Attorney Review)';

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalDocument {
  page: 'privacy' | 'terms';
  title: string;
  subtitle: string;
  sections: LegalSection[];
}

export const PRIVACY_POLICY_DOCUMENT: LegalDocument = {
  page: 'privacy',
  title: 'Privacy Policy',
  subtitle:
    'How AutoBuffer Studio collects, uses, stores, and protects information when you use the application.',
  sections: [
    {
      id: 'overview',
      heading: '1. Overview & Operator Details',
      paragraphs: [
        'AutoBuffer Studio ("the Service") is operated by [LEGAL_ENTITY_NAME], located at [BUSINESS_ADDRESS]. For privacy questions or data requests, contact [PRIVACY_CONTACT_EMAIL].',
        'Draft notice: this policy is grounded in the actual technical behavior of the AutoBuffer Studio codebase. Before publishing live, the operator and qualified legal counsel must replace all bracketed [PLACEHOLDER] fields and confirm jurisdiction-specific notices (such as GDPR, UK GDPR, or CCPA/CPRA where applicable).',
      ],
    },
    {
      id: 'data-collected',
      heading: '2. Information We Collect & Store',
      paragraphs: [
        'Depending on how you use AutoBuffer Studio, the backend database (Turso / libSQL) and your browser store the following categories of data:',
      ],
      bullets: [
        'Account & Profile Information: Your email address, display name, optional company/organization name, user role, account status, onboarding progress, login timestamps, and (for new registrations) accepted policy version and timestamp.',
        'Authentication & Sessions: Password hashes generated using salted scrypt hashing (plaintext passwords are never stored), HttpOnly session cookies, opaque hashed session tokens, session user agent, and IP address recorded on active sessions and password reset requests.',
        'Organizations & Invitations: Workspace names, descriptions, optional logos, member roles (Owner, Admin, Editor, Viewer), and invitation codes, expiry settings, and acceptance records.',
        'Third-Party API Credentials: If you connect Buffer or Gemini, your API tokens are encrypted at rest on the backend using AES-256-GCM before storage in Turso.',
        'Social Channels, Scheduled Posts & History: Connected Buffer channel identifiers, names, services, handles, schedule settings, scheduled/draft/published post metadata (titles, captions, dates, times, Buffer post IDs, and imported sentAt timestamps).',
        'Appearance & Custom Wallpapers: Theme, glass, motion, and wallpaper preferences synced to the backend. Custom uploaded wallpapers (PNG, JPEG, or WebP, max 1 MB) are stored in Turso under your user ID and cached locally in your browser via IndexedDB for faster loading and offline use.',
        'Local Browser Storage & Cookies: HttpOnly session cookies for authentication, localStorage for non-secret UI/appearance preferences and optional backend server URL, sessionStorage for temporary non-sensitive pre-registration draft fields (never passwords or API keys), and a service worker cache for static app assets.',
        'Administrative & Audit Logs: Basic security and admin event logs (actor, action, target user, timestamp, IP address) used to operate and secure the workspace.',
      ],
    },
    {
      id: 'ai-and-third-parties',
      heading: '3. Third-Party Services & AI Processing',
      paragraphs: [
        'AutoBuffer Studio integrates with external providers strictly to deliver requested features. When you use those features, relevant data is sent to the corresponding provider under that provider’s own terms and privacy policy:',
      ],
      bullets: [
        'Buffer (GraphQL API): Used to verify your connection, list connected channels, schedule/edit/delete posts, import published history, and retrieve analytics available via Buffer’s API.',
        'Google Gemini (Files API & Generation): When you upload a video and have connected a Gemini API key, the video file is uploaded to Gemini Files API so Gemini can analyze visual and audio content and suggest grounded titles, alternatives, and summaries.',
        'Cloudflare Workers AI: When you use text-only writing shortcuts (captioning, rewriting, polishing, or generating text variations), your text prompt is routed through the AutoBuffer Studio backend to Cloudflare Workers AI using server-configured credentials. Your personal Gemini key is not used for Cloudflare text requests.',
        'Turso / libSQL & Hosting Infrastructure: Application records, encrypted credentials, organizations, sessions, and custom wallpapers are hosted on Turso/libSQL and the configured backend hosting environment (e.g., Render). The static web frontend may be hosted on GitHub Pages.',
        'Transactional Email (Optional): If password reset emails are configured via Resend, your email address and reset link are transmitted to send that email.',
      ],
    },
    {
      id: 'retention-deletion',
      heading: '4. Data Retention & Deletion',
      paragraphs: [
        'Retention periods for accounts, audit logs, uploaded temporary video files, and backups are governed by [RETENTION_PERIOD_POLICY]. Active session tokens expire automatically and can be revoked at any time from Settings → Account.',
        'You can remove your connected Buffer or Gemini credentials, delete custom wallpapers, and remove scheduled posts inside the app. To request full account deletion or an export of your stored data, contact [PRIVACY_CONTACT_EMAIL].',
      ],
    },
    {
      id: 'security',
      heading: '5. Security Practices',
      paragraphs: [
        'We use standard application safeguards including salted scrypt password hashing, HttpOnly session cookies, AES-256-GCM encryption for stored Buffer and Gemini API keys, server-side role and organization membership checks, and parameterized database queries. No internet-connected service can guarantee absolute security, and you should protect your account credentials and API keys accordingly.',
      ],
    },
    {
      id: 'tracking-rights',
      heading: '6. Cookies, Tracking & Your Rights',
      paragraphs: [
        'AutoBuffer Studio does not include third-party advertising trackers or cross-site ad pixels. Authentication relies on session cookies, and appearance/offline features rely on browser storage and IndexedDB.',
        'Depending on your location ([GOVERNING_LAW_JURISDICTION]), you may have rights to access, correct, delete, or restrict processing of your personal information. Submit requests to [PRIVACY_CONTACT_EMAIL].',
      ],
    },
    {
      id: 'changes',
      heading: '7. Updates to This Policy',
      paragraphs: [
        'We may update this Privacy Policy as the Service evolves. Material changes will update the Last Updated date and version identifier at the top of this page.',
      ],
    },
  ],
};

export const TERMS_OF_SERVICE_DOCUMENT: LegalDocument = {
  page: 'terms',
  title: 'Terms of Service',
  subtitle:
    'The rules and responsibilities for accessing and using AutoBuffer Studio.',
  sections: [
    {
      id: 'acceptance',
      heading: '1. Acceptance of Terms',
      paragraphs: [
        'These Terms of Service ("Terms") govern your access to and use of AutoBuffer Studio, operated by [LEGAL_ENTITY_NAME] ([BUSINESS_ADDRESS]). By creating an account or using the Service, you agree to these Terms.',
        'Draft notice: bracketed [PLACEHOLDER] details must be completed and reviewed by legal counsel prior to live enforcement.',
      ],
    },
    {
      id: 'accounts',
      heading: '2. Accounts, Security & Organizations',
      paragraphs: [
        'You must provide accurate account information and keep your login credentials confidential. You are responsible for activity that occurs under your account and for managing roles and invitations within organizations you own or administer.',
        'Organization roles (Owner, Admin, Editor, Viewer) control who can view, edit, or manage shared channels, scheduled posts, and team invitations.',
      ],
    },
    {
      id: 'third-party-integrations',
      heading: '3. Third-Party Integrations & API Keys',
      paragraphs: [
        'AutoBuffer Studio connects to third-party platforms including Buffer, Google Gemini, and Cloudflare Workers AI. You are responsible for ensuring your use of those platforms complies with their respective terms, API rate limits, and acceptable use policies.',
        'We are not responsible for outages, schema changes, rate limits, pricing changes, or data handling decisions made by third-party providers.',
      ],
    },
    {
      id: 'user-content',
      heading: '4. Your Content & AI-Generated Output',
      paragraphs: [
        'You retain ownership of the videos, images, captions, custom wallpapers, and other materials you upload or submit to the Service. You represent that you have the rights and permissions necessary to upload, analyze, and schedule that content.',
        'AI-generated titles, captions, summaries, and text variations produced via Gemini or Cloudflare Workers AI may contain inaccuracies or require editing. You are solely responsible for reviewing all content before publishing to social platforms.',
      ],
    },
    {
      id: 'acceptable-use',
      heading: '5. Acceptable Use',
      paragraphs: [
        'You agree not to:',
      ],
      bullets: [
        'Attempt to access another user’s or organization’s data without authorization.',
        'Upload unlawful, infringing, malicious, or abusive content.',
        'Interfere with service availability, bypass rate limits, or attempt to extract server-side secrets or other users’ credentials.',
        'Use the Service in violation of applicable laws or third-party social network rules.',
      ],
    },
    {
      id: 'availability-liability',
      heading: '6. Availability, Warranties & Limitation of Liability',
      paragraphs: [
        'The Service is provided on an "as is" and "as available" basis without warranties of uninterrupted availability or error-free scheduling. To the maximum extent permitted by law, [LEGAL_ENTITY_NAME] disclaims liability for indirect, incidental, consequential, or lost-profit damages arising from your use of the Service or missed/delayed social media posts.',
        '[INSERT_LIABILITY_CAP_CLAUSE_WITH_LEGAL_COUNSEL]',
      ],
    },
    {
      id: 'termination-law',
      heading: '7. Termination, Governing Law & Contact',
      paragraphs: [
        'Accounts may be suspended or terminated for violations of these Terms or security abuse. These Terms are governed by the laws of [GOVERNING_LAW_JURISDICTION], without regard to conflict-of-law principles.',
        'Questions regarding these Terms should be sent to [LEGAL_CONTACT_EMAIL].',
      ],
    },
  ],
};
