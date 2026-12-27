# Verify Parlor's promises

Read the affected promise in [rooms](../intent/rooms.md), [play](../intent/play.md),
[site](../intent/site.md) or [product](../intent/product.md). Compare fresh
observations with its numbered criteria. For example, a remote peer last seen
30,000 ms ago qualifies under US-006.1. At 30,001 ms the default start must
exclude that peer. The actor starting the match refreshes their own presence.

Use the [scheduled walks](../automations/simulacra/) for a fresh, independent visit. Give the visitor
only their situation, device and practice limits. Use separate browser identities
and invented rooms. Match observations to the `verifies` IDs afterwards.
Keep observer notes private. A scheduled walk alone proves nothing. Overmind needs
a practice address and the `Practice-Copy: invented data` header on every response
before automated visits can start. Until the hosted check passes, label visits
as local role play. Record the version and observed
journey. Leave missing, stale or partial evidence unproven. A simulated visit
cannot establish a universal invariant. For a formal claim, record the rule,
its checked scope and the implementation revision it covers.

## Practice visits

The practice Worker serves the site and the one-tab rehearsal from a separate
build. It uses no database, account or guest issuer. The copy has no shared
rooms, real guest credentials, Convex backend or local checkout. The rehearsal
resets on reload. External games and source repositories are outside the copy. The browser check limits
requests to that host and plays through host transfer and the rematch.

After installing dependencies and Chromium as below, run from the repository root:

```sh
pnpm build:practice
pnpm --filter @parlor/site exec wrangler dev --env practice --local --ip 127.0.0.1 --port 4175
# In another terminal
node scripts/verify-practice.mjs http://127.0.0.1:4175
```

For the dedicated publish step, use the reviewed revision and the key scoped
to `parlor-practice`. Build and check it as above, then stop the local server.
Record the previous Worker version if one exists.

```sh
pnpm --filter @parlor/site exec wrangler deploy --env practice --tag "$(git rev-parse HEAD)"
# Use the exact workers.dev origin returned by Wrangler, without a trailing slash.
node scripts/verify-practice.mjs https://parlor-practice.misty-step.workers.dev "$(git rev-parse HEAD)"
```

Use the verified origin in each walk’s `told` field. Compare the health release
to the reviewed practice deployment, which can differ from production. Run
the hosted check before enabling visits. Suspend dispatch in Overmind if
the origin or marker fails verification. If a replacement fails verification,
restore the previous
version with `wrangler rollback <version-id> --env practice` from `apps/site`
and check the restored revision. On a first deployment with no prior version,
keep visits disabled and disable the practice Worker’s workers.dev route.

## Existing executable checks

From the repository root with its pinned toolchain:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm check:all
```

The gate includes formatting, types, lint, deterministic tests, builds, the mobile
playground walk, and a real anonymous local Convex consumer. For focused debugging:

| Stories                                | Executable check                                                                                                                                   | Boundary / limitation                                                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| US-001, US-002, US-003, US-006, US-007 | `pnpm exec vitest run integrations/convex/test/lifecycle.test.ts integrations/convex/test/room-operations.test.ts packages/core/test/core.test.ts` | Deterministic room, identity, presence, deadline, opt-out and paginated-maintenance cases; not an HTTP/browser journey                        |
| US-005                                 | `pnpm exec vitest run packages/auth/test/auth.test.ts packages/web/test/browser.test.ts packages/react/test/hooks.test.tsx`                        | Signed-proof failures, storage/renewal/cancellation; injected issuer/timers do not prove hosted cookies                                       |
| US-006, US-008                         | `pnpm exec vitest run packages/web/test/browser.test.ts packages/react/test/hooks.test.tsx`                                                        | Heartbeat visibility, send failure/recovery, no overlap; wake-lock unsupported, release/reacquire and unmount cleanup; simulated              |
| US-009                                 | `pnpm exec vitest run packages/web/test/audio.test.ts`                                                                                             | Mute, finite-volume clamping, cue mapping, successful preference persistence/restoration and notifications; no claim of audible output        |
| US-010                                 | `pnpm exec vitest run packages/react/test/components.test.tsx`                                                                                     | Rendered semantics, input/paste, completion, QR and avatars; use browser checks for actual interaction                                        |
| US-011                                 | `pnpm test:e2e`                                                                                                                                    | Local rehearsal and website, without a shared game backend                                                                                    |
| US-014                                 | `pnpm test:e2e`                                                                                                                                    | Emulated system preference and live switch on home, one guide and legal pages; other pages and states need screenshots                        |
| US-001, US-002, US-003, US-005, US-007 | `pnpm build:packages && pnpm smoke:convex`                                                                                                         | Real disposable backend, signed identities, renewal, expiry rejection with no stored winner, scheduled sweep, closure; not First Tap's issuer |

Inspect the smoke JSON's `ok`, `backendVersion`, and `proved` fields. A nonzero
exit or missing proof is not a pass. Keep `pnpm check:all` as the one full gate,
not another synchronized wrapper.

US-008.3 and US-009 use injected browser capabilities to check denied requests,
failed releases, late grants, nonfinite volume, playback errors and failed
preference writes. They cannot establish physical wake lock or audible output.

## Real issuer and multiplayer browser

Follow [First Tap's isolated verification procedure](../apps/site/src/content/docs/first-game.md#isolated-repository-verification).
It owns the HOME, backend, origin, setup, readiness, three separate identities,
refresh/rejoin, late arrival/rematch, host departure, closure, stored-state check,
wrong-origin rejection, and owned cleanup. Compare results with US-001–003,
US-005–006 and US-011 rather than copying their criteria here.

For US-008–010, also inspect the running room's invitation/QR, code entry,
connection announcement, avatar names/decorative behavior, and audio toggle.
Capture the active-match UI with wake-lock unavailable and verify that tapping
still works. Use denied/unsupported capability injection only in disposable
browser contexts and label it as fault injection. Test visibility with real browser
events; an overridden visibility getter is a controlled probe, not a physical
backgrounding claim. Never log credentials, cookies, signing keys, or environment
files. QR screenshots alone do not prove a physical scanner can open localhost.

## Website and agent surfaces

For US-004, US-012 and US-014, use the live site or a freshly built local site,
recording which. Drive phase/deal/reduced-motion controls, gallery links, bluff
reset and code tabs in light and dark system preferences. For agent surfaces
request `/skill.md`, `/llms.txt`, `/llms-full.txt`,
`/search.json`, and a guide's HTML/Markdown pair; compare skill bytes with the
tested revision only when testing a matching build. Search with a known term,
an impossible term, and a failed search-index request in a fresh context. Exercise
keyboard result navigation and clipboard denial, recording exact visible text.

`tests/e2e/docs-errors.spec.ts` exercises US-012.4 against built assets: actual
browser envelopes, privacy canaries, per-page limits, and a held/failed sink while
search and Markdown recover. These intercepted envelopes are not a Sentry receipt.
For a receipt, fault only a disposable browser's documentation requests, let its
report reach [Parlor's Sentry project](https://misty-step.sentry.io/settings/projects/parlor/),
and read back that exact event and the existing organization-wide intake action.
CI stamps `PUBLIC_SITE_ENVIRONMENT` and `PUBLIC_SITE_RELEASE` into the build;
local builds default to `development`. The public DSN lives in `errors.ts`.
Automatic instrumentation is off; only the two fixed messages are sent, without
raw exceptions. Sentry owns retention, scrubbing and org quota/spike protection;
this plan does not support per-key rate caps. The browser sends at most two reports
per page load and does not retry failed telemetry.

The reusable audit runners `scripts/story-*.mjs` are retained in task t_1133c3dc's
`parlor-audit-evidence.tar.gz`, not installed programs or an alternative contract.
Run them with the checkout's pinned Playwright/Convex dependencies on the isolated
target. They collect observations; assert those observations against the current
intent (some original runners only log), and retain the assertion results with the
run. Additional capability probes and screenshots belong in the same evidence
bundle. Do not count an old audit receipt as a fresh candidate check.

## Live Feel and waterfall

Use the Foundations probe from the pinned Supercortex checkout against the
reviewed HTTPS preview. Record its health revision first. Use the invitation’s
reversible Play control and return to Gather after inspection.

```sh
node scripts/live-feel-probe.mjs "$PREVIEW_URL" --selector '[data-phase-button=match]'
```

Save cold and warm TTFB, overlapping asset requests, cache headers, ETags,
conditional responses and the five-second click trace. Require zero document
reloads and zero scroll movement even if the probe tolerates a small shift.
Check that the controls themselves stay put at 1440×900 and 390×844.
A local browser run cannot establish the deployed candidate’s performance.

## Site review and release

- For site/13 and site/20, use the changelog, home and theme browser tests. Compare source notes, navigation, Markdown and release links. Try both default and explicit appearance across pages. Check that the shelf explains each game's use of Parlor. Exercise the [catalog review](decisions/gallery-catalog.md) with `pnpm check:gallery-links` separately. Every Play and Source URL must return 200 directly. Inspect the live entry controls and linked code independently.
- For site/15 run `pnpm exec vitest run apps/site/src/worker/health.test.ts apps/site/src/worker/film.test.ts`. Check the deployed health headers and GET body against the shipped revision. HEAD has the same metadata without a body. Inspect Worker observability and static asset delivery, including film range requests.
- For product/1–4 use the home, handbook, legal and theme tests, then have a fresh reviewer try the build at 1440×900, 390×844 and 320×700 in both appearances. Inspect every page for overflow, console and page errors, stalled media, dead links, label mismatches and axe contrast violations. Check the invitation, art and typography against /design/, inspect Copy, hover and keyboard focus, and verify /changelog/ in the sitemap.
- Sample visible inline text with `elementFromPoint` and actual clicks or taps in First game, Agents, Installation, Getting started, API and Terms. No adjacent link may steal a hit. Try the room boundary and maintenance filenames and the “Start here” link in particular.
- For product/5 inspect the [site workflow](../.github/workflows/site-deploy.yml). Confirm both candidate checks, the deployment dry run, the current source revision and the saved previous version before promotion. Check the [public artifacts](../scripts/verify-site-deploy.mjs) after promotion or rollback. The forced rollback drill belongs on staging only. A local pass gives no deployment receipt.

## Handoff

Record revision and dirty diff, command exit/output, story/criterion sampled,
concrete input and observed result, screenshots inspected, and known failures or
unexercised cases. In particular distinguish physical-device wake lock/audio,
real backgrounding, hosted secure cookies, and a consuming game's private rules
from emulated or local evidence. Report a failing criterion without weakening the
contract or silently implementing an out-of-scope behavior fix.
