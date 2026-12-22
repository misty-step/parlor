# DP-R2 Polish: Light-Mode Contrast, Playground Link Honesty & Mobile Diagram

Dark Phaedrus Round 2 scored https://parlor.mistystep.io **8/10** with one High failure (light-mode contrast fails 4.5:1 across all 16 pages) and concrete Medium docs/mobile issues. Fix these live on parlor.mistystep.io:

1. **Light-mode contrast >= 4.5:1 everywhere (HIGH)**:
   - Darken syntax highlighting colors on `#f3efe5` (`#e36209` 3.03:1, `#d73a49` 3.98:1, `#22863a` 4.02:1, `#6a737d` 4.19:1) to an accessible high-contrast light theme.
   - Darken coral `#bb381b` on tinted `#dfdbcf` backgrounds (currently 4.10:1 — footer "Release notes" badge, inline code links, home rematch symbol).
   - Verify 0 axe-core contrast violations in both Light and Dark across desktop and mobile.
2. **No dead localhost playground links (MEDIUM)**:
   - `/docs/getting-started/` links to `http://127.0.0.1:4173/` and `/docs/first-game/` links to `localhost:3000`. A stranger gets a refused connection. Replace clickable localhost links with copyable commands or link to a hosted live playground.
3. **Readable mobile architecture diagram (MEDIUM)**:
   - At 390px the architecture diagram either cuts off horizontally or breaks connectors when wrapped. Provide a clean vertical narrow-screen layout.
4. **First-fold clarity & accessibility**:
   - Surface pre-1.0 / Convex + React dependency posture clearly near the top, and align primary hero CTA with the builder headline.
   - Fix `label-content-name-mismatch` on home/docs cards and invalid `<dl>` nesting on Privacy/Terms.
   - Raise hero meta line font size above `10.72px` on mobile.

Verification: fresh isolated blind review confirming 0 contrast violations across Light/Dark desktop & mobile, 0 broken public/localhost links, readable 390px diagram, and live deploy.
