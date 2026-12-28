# BufferPlus — Public Website Specification

**Product:** BufferPlus  
**Tagline:** Giving Buffer the tools it needs  
**Document Purpose:** Canonical specification for the BufferPlus public marketing website, pricing architecture, searchable documentation portal, roadmap, community suggestions intake, FAQ, and supporting server endpoints.

---

## 1. Brand Identity & Editorial Rules

- **Product Name:** BufferPlus
- **Tagline:** `"Giving Buffer the tools it needs"`
- **Target Audience:** Broad — creators, individuals, businesses, organizations, social media managers, and teams.
- **Visual Direction:** Modern editorial minimalism built on the Frosted Monochrome surface system (`#0C0D10` atmospheric canvas, high-contrast typography, restrained translucent panels, zero pill clutter on static metadata, zero decorative pulsing dots, zero fake testimonials or invented metrics).
- **Privacy & Security Posture:** API credentials (`Buffer`, `Gemini`, `OpenAI`, `DeepSeek`) are encrypted server-side per user account via AES-256-GCM. No plaintext secret keys are exposed in frontend localStorage or public responses.

---

## 2. Public Route Map & Navigation

All routes operate identically on root Express hosting and GitHub Pages subpath hosting (`vite.config.ts` `404.html` redirect restoration via `src/utils/router.ts`):

| Route | View | Description |
| --- | --- | --- |
| `/` | Homepage | Hero showcase, interactive dashboard preview, 6 core capabilities, supported Buffer platforms, AI provider comparison, mobile & Android status, CTA |
| `/features` | Features | Detailed workflow, verified platform integrations, AI provider breakdown, live vs. Coming Soon capability matrix |
| `/pricing` | Pricing | Monthly / Yearly billing toggle, Free / Creator / Pro / Business plans, 7-day trial terms, grounded comparison table, Stripe-ready billing API status |
| `/about` | About | Brand purpose and architectural transparency (zero invented team bios or founder names) |
| `/contact` | Contact | Subject, category selector, pre-filled email for signed-in users, organization field, validation, rate limiting, Turso persistence, conditional Resend dispatch |
| `/docs` & `/docs/:slug` | Documentation | 15 structured searchable documentation guides with responsive desktop/mobile navigation |
| `/roadmap` | Roadmap | Completed, In Progress, Planned, and Considering milestones tied to live codebase capabilities |
| `/suggestions` | Suggestions | Authenticated or guest feature idea submission stored in Turso (`website_suggestions`) with spam/duplicate protection |
| `/faq` | FAQ | Comprehensive 12-question FAQ covering onboarding, Buffer connection, scheduling, analytics, AI providers, mobile/Android, and pricing |
| `/privacy` | Privacy Policy | Legal privacy documentation linked from footer & onboarding |
| `/terms` | Terms of Service | Legal terms documentation linked from footer & onboarding |

### Navigation Links
- **Desktop / Mobile Header:** `Home`, `Features`, `Pricing`, `About`, `Docs`, `Roadmap`, `Contact` + `Log In` / `Get Started Free` (or `Open Dashboard` when signed in).
- **Footer Columns:** Product (`Features`, `Pricing`, `About`, `Dashboard`), Resources (`Docs`, `Roadmap`, `Suggestions`, `FAQ`, `Contact`), Legal (`Privacy Policy`, `Terms of Service`).

---

## 3. Verified Integrations & Capability Truthfulness

1. **Buffer GraphQL Publishing & Analytics:**
   - Supports connecting channels exposed by the user's Buffer account: **YouTube Shorts**, **Instagram**, **TikTok**, **LinkedIn**, **Facebook**, **Pinterest**, **X (Twitter)**, and **Threads**.
   - Supports scheduling videos into the next open queue slot or custom timestamps, visual calendar management, current-month published history imports using verified `sentAt` timestamps, and Analytics inspection showing honest unavailable-metric states where Buffer does not return data.
2. **Hybrid AI Providers:**
   - **Cloudflare Workers AI** (`@cf/meta/llama-3.3-70b-instruct-fp8-fast` / `llama-3.1-8b-instruct-fast`): Server-hosted text generation (`rewrite`, `caption`, `variations`, `custom`) and YouTube SEO Title Studio drafting. Does **not** analyze video files.
   - **Google Gemini** (`gemini-4-hydrogen` / `gemini-3.1-flash-lite` / `gemini-2.5-flash`): Bring-your-own encrypted key. Supports actual video understanding (dialogue, visuals, on-screen text) via Gemini Files API plus SEO Title Studio text generation.
   - **OpenAI (`gpt-4o-mini`) & DeepSeek (`deepseek-chat`)**: Bring-your-own encrypted key for YouTube SEO Title Studio text generation. Do **not** process video uploads.
3. **Mobile & Android App Status:**
   - Responsive mobile web & Progressive Web App (PWA installable with offline cached wallpapers via IndexedDB) are **Live today**.
   - Android native wrapper (Capacitor) builds unsigned debug artifacts via CI (`android-apk.yml`); signed public Android APK / Play Store distribution is marked **Coming Soon**.

---

## 4. Pricing Structure & Flagged Verification Item

| Plan | Monthly | Yearly | Trial | Notes |
| --- | --- | --- | --- | --- |
| **Free** | `$0 / month` | `$0 / year` | — | Core workspace, calendar, manual scheduling, bring-your-own keys |
| **Creator** | `$15 / month` | `$150 / year` | 7-day free trial | Listed above Pro per project brief specification |
| **Pro** | `$5 / month` | `$50 / year` | 7-day free trial | Listed below Creator per project brief specification |
| **Business** | `Custom` | `Custom` | Custom | Multi-user organization setups, contact-sales workflow |

> **Flagged for Confirmation:** As supplied in the project brief, **Creator (`$15/mo`, `$150/yr`)** is priced higher than **Pro (`$5/mo`, `$50/yr`)** while appearing above Pro. Both price points and ordering are preserved exactly as specified and marked cleanly with an explicit clarification note so stakeholders can confirm whether tiers or pricing should be swapped before activating live Stripe billing.

---

## 5. Backend Persistence & Integration Architecture

- **`contact_submissions` (Turso):** Stores `id`, `name`, `email`, `subject`, `category`, `company`, `message`, `user_id`, `email_delivered`, `ip_address`, `created_at`. Uses Resend (`RESEND_API_KEY` + `SUPPORT_EMAIL_TO`) only when both are configured; returns honest `emailDelivered` status.
- **`website_suggestions` (Turso):** Stores `id`, `user_id`, `user_email`, `title`, `category`, `description`, `supporting_info`, `status`, `ip_hash`, `created_at` with per-IP rate limiting, honeypot filtering, and 15-minute duplicate submission checks.
- **`billing_subscriptions` + `server/billingConfig.ts`:** Stores customer/subscription status synced via verified HMAC-SHA256 `Stripe-Signature` webhooks (`/api/billing/webhook`). Checkout route (`/api/billing/checkout`) enforces server-side key presence (`STRIPE_SECRET_KEY`) and returns `503 BILLING_NOT_CONFIGURED` rather than simulating fake paid upgrades.
