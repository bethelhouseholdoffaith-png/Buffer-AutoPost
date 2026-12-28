# BufferPlus — Design System & Editorial Architecture

**System Identity:** Frosted Monochrome Editorial  
**Primary Token Reference:** `src/index.css` & `src/styles/appearanceTheme.ts`

---

## 1. Visual Polarity & Palette Strategy

BufferPlus uses an atmospheric dark obsidian canvas (`#0C0D10`) anchored by high-contrast monochromatic ink (`#FFFFFF`, `#F4F4F5`) and restrained cool neutral secondary text (`rgba(255, 255, 255, 0.72)` / `rgba(255, 255, 255, 0.50)`).

- **60% Background Canvas:** Deep matte charcoal (`#0C0D10` / `#080A0F`) layered subtly over the user/ambient backdrop gradient without noisy grid patterns or glowing purple SaaS blobs.
- **30% Surface Materials:** Three hierarchical translucent tiers:
  - `.liquid-glass` (Reserved for top sticky header and floating navigation surfaces)
  - `.frosted-glass` (Feature cards, documentation panels, interactive dashboard preview, forms)
  - `.solid-surface` (High-legibility data rows, pricing comparison matrix, code/endpoint blocks)
- **10% Interactive Accents:** Crisp high-contrast primary CTAs (`bg-white text-[#0C0D10]`), single subtle interactive highlight (`#0A84FF` focus rings / active indicators), and semantic green (`#34D399`) / amber (`#FBBF24`) status markers used sparingly only for real functional states.

---

## 2. Typography Hierarchy (2+1 Font Discipline)

- **Primary UI & Display Sans:** `"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif`
  - **Hero H1:** `clamp(2.25rem, 4vw, 3.6rem)` (`leading-[1.06] tracking-[-0.03em] font-semibold`)
  - **Section H2:** `clamp(1.65rem, 2.6vw, 2.35rem)` (`leading-[1.12] tracking-[-0.025em] font-semibold`)
  - **Card Title H3:** `1rem–1.125rem` (`font-semibold tracking-[-0.015em]`)
  - **Body Copy:** `0.9375rem–1rem` (`leading-relaxed text-white/75`)
- **Numeric Precision:** `tabular-nums` applied to all prices, trial durations, billing toggles, calendar timestamps, and character counters.
- **Monospace Metadata:** Used strictly for keyboard hints, technical slugs, API model identifiers, and submission reference IDs (`font-mono text-xs`).

---

## 3. Anti-Pattern Guardrails

1. **Zero Pill Overload:** Static labels, section eyebrows, and categories use plain uppercase tracked micro-type (`text-[11px] font-semibold uppercase tracking-[0.18em]`), never pill badges. Pills are reserved strictly for interactive controls (`Monthly` / `Yearly` segmented toggle or active capability status markers).
2. **Zero Decorative Pulsing Dots:** No `animate-pulse` dots next to headings, section titles, or brand words.
3. **Zero Left-Accent Stripes:** No `border-l-4` accent bars on callout cards.
4. **Zero Invented Proof:** No fake customer logos, invented subscriber metrics, or fabricated testimonials. Product screenshots and dashboard previews render real BufferPlus workspace patterns with empty/sample-labeled states.
5. **Single-Line Navigation:** Top nav items use `whitespace-nowrap`, clean horizontal rhythm, and zero multi-line wrapping inside `<header>`.
6. **Reduced Motion & Mobile 60fps Compliance:** All Motion animations honor `effectiveReduceMotion` / `prefers-reduced-motion`, and mobile viewports disable heavy nested `backdrop-filter` blur where needed.
