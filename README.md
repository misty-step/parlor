# Parlor

An accountless, phone-first multiplayer toolkit for game night. Built on [Convex](https://convex.dev) and [React](https://react.dev).

Parlor handles rooms, guest credentials, presence, host transfer, frozen match participants, and abandonment sweeping. Each game keeps its own rules, prompts, scoring, and look.

Parlor is v0, pre-1.0 software: APIs can change. Release numbers label source snapshots, not a stability promise.

**[parlor.mistystep.io](https://parlor.mistystep.io)** · MIT licensed · [source releases](https://parlor.mistystep.io/changelog/)

## Try it

With Node.js 22.12+ and pnpm 11.25.0, run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Then type `http://127.0.0.1:4173/` into your browser. Let Cal join late. Watch Bea take over when the host drops out. The entire rehearsal runs in one tab.

For **real players**, [run First Tap](apps/site/src/content/docs/first-game.md#run-the-example) in two browser profiles with a local Convex backend. No account required. Both players see the same winner, and a late arrival can win the rematch.

Already have a game? [Install from a pinned checkout](https://parlor.mistystep.io/docs/installation/). The workspace packages are private. [API reference](https://parlor.mistystep.io/docs/api/) · [Agent guide](https://parlor.mistystep.io/docs/agents/)

## Packages

| Package          | Path                  | Description                                           |
| ---------------- | --------------------- | ----------------------------------------------------- |
| `@parlor/core`   | `packages/core`       | Domain types, presence classification, room bounds    |
| `@parlor/auth`   | `packages/auth`       | HMAC-SHA256 guest credentials (`@parlor/auth/server`) |
| `@parlor/convex` | `integrations/convex` | Schema, rooms, matches, presence, sweeper             |
| `@parlor/react`  | `packages/react`      | Room UI, QR, connection, avatars, audio, hooks        |
| `@parlor/web`    | `packages/web`        | Wake lock, audio, credential storage                  |

## Made with Parlor

[Play the games and read their source](https://parlor.mistystep.io/#in-the-wild). [The catalog](apps/site/src/data/games.json) owns the links.

## Development

```sh
pnpm check                 # formatting, types including First Tap, lint, unit tests
pnpm exec playwright install chromium
pnpm check:all             # also builds, browser tests and local Convex with First Tap
pnpm check:gallery-links   # public destinations, checked separately
pnpm dev:site
```

[Intent](intent/) owns Parlor's behavior. Start with [product boundaries, design and release](intent/product.md), then open [rooms and matches](intent/rooms.md), [phone controls and examples](intent/play.md) or [the website](intent/site.md). The [design contract](intent/design/contract.md) describes the look. [Automations](automations/) select studio packs and local checks. [Visitor walks](automations/simulacra/) map situations to promise IDs. [Verification](docs/verification.md) maps stories to checks.

For agent-led verification of this repository, read the canonical [`skills/parlor/SKILL.md`](skills/parlor/SKILL.md#inside-the-parlor-repository) directly; no self-import is needed. It selects the existing checks by changed surface. The [First Tap verification procedure](apps/site/src/content/docs/first-game.md#isolated-repository-verification) covers a fresh anonymous local backend, the real HTTP issuer and multiplayer browser journey, failure probes, and owned cleanup.

## License

[MIT](LICENSE) © Misty Step
