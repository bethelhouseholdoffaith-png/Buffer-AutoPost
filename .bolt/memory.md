# Project memory

## Product intent & audience

- **AutoBuffer Video Studio** (Vite + React): social media scheduling app for video content.
- Features: sign-up/login, onboarding wizard, content calendar, video uploads, AI-generated video titles, analytics, admin console, PWA-style mobile-friendly design.
- Audience: creators/marketers scheduling videos; intended for real deployment, not just local demo.

## Brand personality & voice

- Polished, production-grade tool feel; helpful and direct in-app guidance (onboarding wizard suggests a guided, approachable tone).

## Visual design & UX direction

- Already-polished frontend; calendar-centric workflow with wizard-based onboarding.
- Responsive/PWA orientation — design must hold up on mobile as well as desktop.

## Decisions, constraints & rationale

- Backend currently uses a local SQLite file for users, sessions, posts, settings; it crashes on launch in this environment and won't survive hosting — migration to the provided hosted Supabase database is the recommended fix (persistent, multi-user).
- Keep existing login, calendar, and wizard flows intact during the storage migration.
- External integrations are user-supplied by design, not app-provided:
  - Scheduling requires each user's own Buffer API token (stored securely per user — never commit or hardcode tokens).
  - AI title generation requires a Gemini API key.
- Plumbing for both integrations is fully built; only key connection is missing.

## Open questions & assumptions

- Awaiting user approval to proceed with the SQLite → Supabase migration.
- Assumed: Supabase should replace (not supplement) local file storage.
- Unresolved: whether the product should provide default AI keys or remain strictly BYO-key for all integrations.
- Admin console scope/rules not yet examined in detail.