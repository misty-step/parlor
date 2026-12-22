---
title: Start here
description: Build a party game with TypeScript, React and Convex. Parlor handles guest identity, room codes, presence and rematches. You write the rules.
section: Start
order: 10
---

## Choose your path

- [**Run First Tap locally** Clone the repo, start a local Convex backend, and race two browser profiles.](/docs/first-game/)
- [**Install from source** Add Parlor to an existing React and Convex app.](/docs/installation/)
- [**Build with an agent** Give Codex or Claude Code the skill and a game brief.](/docs/agents/)

## Is Parlor a fit?

Use Parlor for small, room-based games where friends join by code or invite link, play repeated matches, and may refresh or put their phones down. Rooms have up to **12 seats**. Guest access lets players join without creating an account.

Your app hosts the game and owns its data. For high-frequency movement, large persistent worlds or public matchmaking, choose infrastructure designed for those workloads.

## Source distribution

Parlor is v0, pre-1.0 software: APIs can change between releases, so pin a commit. Release numbers label source snapshots, not a stability promise.

Parlor is MIT-licensed and [source-versioned](/changelog/). The `@parlor/*` packages are private **workspace packages distributed from this repository**, not npm releases. Install a complete checkout, build its packages, and keep the reviewed commit with your game. The website describes current source; an installed revision's export maps and signatures remain your contract.

The [First Tap source](https://github.com/misty-step/parlor/tree/master/examples/first-tap) is included in the checkout. The example requires **Node.js 22.12+**, **pnpm 11** (the repository pins **11.25.0**), Git, and a Convex development backend. [First Tap's run guide](/docs/first-game/#run-the-example) walks through the commands and environment setup.

## How the pieces fit

```text
React game ── guest request ──> your trusted HTTP issuer
     │                              │
     │ guestToken                   │ signed continuity cookie
     ▼                              ▼
your Convex backend             same browser identity
     ├─ Parlor: players, rooms, members, matches, participants
     └─ Your game: rules, phases, submissions, results
```

Parlor's Convex tables and helpers run **inside your application's backend**. Start a match and initialize game state in one mutation; validate player intentions and calculate results on the server. A room's membership can change while the current match keeps its frozen participant roster.

React components and browser hooks handle room-code input, QR invitations, heartbeat lifetimes, wake lock, and audio. Your app supplies the Convex connection, guest-credential owner, navigation, and game screens.

Read [architecture and ownership](/docs/architecture/) for the five packages and their boundaries, or keep the [API reference](/docs/api/) alongside your editor.

## Go deeper

- [Rooms and presence](/docs/rooms-and-presence/): join results, seats, reconnects, and host transfer.
- [Matches and rematches](/docs/matches/): frozen eligibility, deadlines, authorization, and paginated cleanup.
- [Guest authentication](/docs/authentication/): signing, same-player continuity, key rotation, and issuer policy.
- [React and browser capabilities](/docs/react/): hook contracts, styling, connection state, and optional capabilities.
- [Agent onboarding](/docs/agents/): the [portable skill](/skill.md), [documentation index](/llms.txt), and [full documentation](/llms-full.txt).

To try the room without a backend, run `pnpm install` and `pnpm dev` from the repository root. Open [the local playground](http://127.0.0.1:4173/) to rehearse a host change and rematch in one tab. The [game gallery](/#in-the-wild) links to public games and their source.
