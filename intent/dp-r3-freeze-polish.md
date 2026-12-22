# Parlor — Dark Phaedrus Round-3 Freeze Polish

**Goal:** Resolve the 1 HIGH tap-stealing defect (plus 3 tiny low-severity nits) found in Dark Phaedrus Round 3 (`8.5/10`, live `v1.5.2`) to push `https://parlor.mistystep.io` to **9+/10 ready to freeze**.

## Required Changes (all measured on desktop 1440×900 + mobile 390×844 & 320×700, Light & Dark)

1. **N1 (HIGH) — Inline link hit areas overlap and steal adjacent clicks/taps (50–63% stolen!):**
   - Confirmed on `/docs/first-game/` (desktop mouse & mobile touch: clicking `app/room-boundary.tsx` opens `app/error-message.ts`; tapping `convex/maintenance.ts` opens `convex/crons.ts`) and `/docs/agents/` (tapping `"Start here"` opens `/docs/installation/`).
   - Remove vertical hit-area padding that expands inline prose/table links beyond their line height (WCAG exempts inline text links from target size). Where `44px` standalone tap targets are needed (e.g., list items or table file links), stack them as block rows with real gap spacing.
   - Verify with `elementFromPoint` sampled across the visible text glyphs of inline links in `/docs/first-game/`, `/docs/agents/`, `/docs/installation/`, `/docs/getting-started/`, `/docs/api/`, and `/terms/` — **0% tap theft**!

2. **N2 (LOW) — Dark-mode docs sidebar `"v0"` badge hover contrast:**
   - Currently `#e85b3a` 12px text on the hovered pill computes to `4.26:1` (just under `4.5:1`). Adjust hover contrast to `>=4.5:1`.

3. **N3 (LOW) — `"Install from source"` looks like a link under hero buttons but isn't:**
   - Link `"Install from source"` directly to `/docs/installation/`.

4. **N4 (LOW) — `/changelog/` missing from `sitemap.xml`:**
   - Include `/changelog/` in `sitemap.xml`.

## Verification
- Fresh isolated blind review required with real `elementFromPoint` + click/tap verification on desktop & mobile (Light & Dark) before shipping live.
