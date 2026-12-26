import { getCollection } from "astro:content";
import project from "../../../../package.json";

export async function GET() {
  const docs = (await getCollection("docs")).sort((a, b) => a.data.order - b.data.order);
  const text = [
    "# Parlor",
    "",
    "> Open-source room, guest identity, presence, and match primitives for phone-first party games, built on Convex and React.",
    "",
    `Parlor ${project.version} is MIT-licensed and source-distributed. Packages are not published to npm. Run the First Tap example from a complete checkout, or follow the source-workspace installation guide and pin a source revision. The game owns its rules, scoring, authorization, private projections, and credential endpoint.`,
    "",
    "## Start here",
    "",
    "- [OpenAPI 3.1 specification](https://parlor.mistystep.io/openapi.json): Machine-readable contract for parlor.mistystep.io.",
    "- [Health check](https://parlor.mistystep.io/api/health): Uncached JSON status, environment, and release SHA or version.",
    "- [Agent skill](https://parlor.mistystep.io/skill.md): Portable canonical Parlor skill.",
    "- [Full documentation](https://parlor.mistystep.io/llms-full.txt): All guides as plain Markdown.",
    "- [First Tap example](https://github.com/misty-step/parlor/tree/master/examples/first-tap): Complete Convex and React game with headless HTTP JSON API.",
    "- [Source](https://github.com/misty-step/parlor): Package implementations and tests.",
    "- [Changelog](https://parlor.mistystep.io/changelog.md): Generated source release notes.",
    "- [Release metadata](https://parlor.mistystep.io/release.json): Source version and build revision.",
    "- [Search index](https://parlor.mistystep.io/search.json): Structured guide index and API signatures.",
    "",
    "## Headless HTTP API (@parlor/convex/http & First Tap)",
    "",
    "Games built on `@parlor/convex/http` (including `examples/first-tap`) expose a deterministic JSON HTTP API so agents and native clients can play without browser DOM scraping:",
    "",
    "- `GET /api/health` (`HEAD` supported): Service health, environment, and release SHA/version.",
    "- `GET /openapi.json`: OpenAPI 3.1.0 specification generated from the live routes.",
    "- `GET /llms.txt`: Plain-text game discovery guide.",
    "- `POST /api/guest`: Acquire or refresh an HMAC-SHA256 guest token (in First Tap, requires `Origin: <PARLOR_APP_ORIGIN>` and uses the signed HttpOnly continuity cookie for renewals).",
    "- `POST /api/rooms`: Create an open room as host (`Authorization: Bearer <token>`).",
    "- `POST /api/rooms/join`: Join an open room by 4-character room code (idempotent on retry).",
    "- `GET /api/rooms/{roomId}`: Read authenticated room, member, active match, and game state.",
    "- `POST /api/rooms/{roomId}/heartbeat`: Refresh presence and apply deterministic host self-healing.",
    "- `POST /api/rooms/{roomId}/start`: Start the next match cycle (atomically refreshes calling host presence before selection).",
    '- `POST /api/rooms/{roomId}/actions`: Submit an active-match game action (e.g. `{"type":"tap"}` in First Tap).',
    "- `POST /api/rooms/{roomId}/leave`: Leave a room and trigger host migration or abandonment if needed.",
    "- `POST /api/rooms/{roomId}/close`: Close a room as host.",
    "",
    "## Guides",
    "",
    ...docs.map(
      (doc) =>
        `- [${doc.data.title}](https://parlor.mistystep.io/docs/${doc.id}.md): ${doc.data.description}`,
    ),
    "",
  ].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
