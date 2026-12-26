import {
  createParlorHeadlessApi,
  type ParlorGuestOpenApiSpec,
  type ParlorHeadlessApi,
} from "@parlor/convex/http";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import packageJson from "../package.json";
import { POST as issueGuestRoute } from "./api/guest/route";

export const FIRST_TAP_GUEST_REQUEST_SCHEMA = {
  type: "object",
  required: ["mode"],
  additionalProperties: false,
  description:
    'JSON request body (max 8192 bytes; Content-Type must be application/json). Send {"mode":"acquire"} without a cookie to create a new guest identity and receive a signed continuity cookie in Set-Cookie. Send that continuity cookie in Cookie when calling {"mode":"refresh"}, whenever supplying "token", or with {"mode":"acquire"} to keep the same guest identity.',
  properties: {
    mode: {
      enum: ["acquire", "refresh"],
      description:
        '"acquire" issues a guest token (minting a new continuity cookie if absent, or reusing the cookie guestId if present); "refresh" renews the existing guest identity and requires the continuity cookie.',
    },
    token: {
      type: "string",
      minLength: 1,
      maxLength: 4096,
      description:
        "Optional previous guest token. Supplying token requires a valid continuity cookie; an access token alone cannot renew a guest identity.",
    },
  },
} as const;

export const FIRST_TAP_GUEST_RESPONSE_SCHEMA = {
  type: "object",
  required: ["token", "expiresAt"],
  additionalProperties: false,
  properties: {
    token: {
      type: "string",
      minLength: 1,
      description: "Signed HMAC-SHA256 Parlor guest token (15-minute lifetime).",
    },
    expiresAt: {
      type: "integer",
      minimum: 0,
      description: "Token expiration timestamp in Unix epoch milliseconds.",
    },
  },
} as const;

export const FIRST_TAP_GUEST_ERROR_SCHEMA = {
  type: "object",
  required: ["code"],
  additionalProperties: false,
  description:
    "Error body returned by First Tap's POST /api/guest issuer route (distinct from the { ok: false, error } envelope used by /api/rooms/*).",
  properties: {
    code: {
      type: "string",
      enum: [
        "INVALID_GUEST_REQUEST",
        "GUEST_CONTINUITY_REQUIRED",
        "GUEST_CONTINUITY_INVALID",
        "SAME_ORIGIN_REQUIRED",
        "GUEST_REQUEST_TOO_LARGE",
        "JSON_REQUIRED",
        "GUEST_ISSUER_UNCONFIGURED",
        "GUEST_ISSUER_UNAVAILABLE",
      ],
    },
  },
} as const;

export const FIRST_TAP_GAME_STATE_SCHEMA = {
  oneOf: [
    { type: "null" },
    {
      type: "object",
      required: ["matchId", "cycle", "status", "winner", "reason"],
      additionalProperties: false,
      properties: {
        matchId: { type: "string", minLength: 1 },
        cycle: { type: "integer", minimum: 1 },
        status: { enum: ["active", "completed", "abandoned"] },
        winner: {
          oneOf: [
            { type: "null" },
            {
              type: "object",
              required: ["playerId", "displayName"],
              additionalProperties: false,
              properties: {
                playerId: { type: "string", minLength: 1 },
                displayName: { type: "string", minLength: 1 },
              },
            },
          ],
        },
        reason: {
          oneOf: [{ type: "null" }, { enum: ["everyone-away", "hard-deadline", "host-ended"] }],
        },
      },
    },
  ],
} as const;

export const FIRST_TAP_ACTION_SCHEMA = {
  type: "object",
  required: ["type"],
  additionalProperties: false,
  properties: {
    type: { const: "tap" },
    matchId: {
      type: "string",
      minLength: 1,
      description: "Optional active match ID; defaults to the room's current active match.",
    },
    guestToken: {
      type: "string",
      minLength: 1,
      description: "Optional fallback when Authorization: Bearer is omitted.",
    },
  },
} as const;

export const FIRST_TAP_ACTION_RESULT_SCHEMA = {
  type: "object",
  required: ["ok", "result", "room", "game"],
  additionalProperties: false,
  properties: {
    ok: { const: true },
    result: {
      type: "object",
      required: ["action", "matchId"],
      additionalProperties: false,
      properties: {
        action: { const: "tap" },
        matchId: { type: "string", minLength: 1 },
      },
    },
    room: { $ref: "#/components/schemas/RoomState" },
    game: { $ref: "#/components/schemas/GameState" },
  },
} as const;

function buildFirstTapGuestSpec(appOrigin: string, secure: boolean): ParlorGuestOpenApiSpec {
  const cookieName = secure ? "__Host-first-tap-continuity" : "first-tap-continuity";
  return {
    requireOriginHeader: true,
    originExample: appOrigin,
    originDescription:
      "Required exact-match application origin (PARLOR_APP_ORIGIN). In local development this must be http://localhost:3000; in production it must be the configured https:// origin. Missing or mismatched Origin returns 403 SAME_ORIGIN_REQUIRED.",
    description:
      'Acquire a new HMAC-SHA256 guest token or renew an existing guest identity. Requires Content-Type: application/json (max 8192 bytes) and an exact-match Origin header equal to PARLOR_APP_ORIGIN. Sets a signed HttpOnly continuity cookie on 200; send that cookie back in Cookie to renew with {"mode":"refresh"} or whenever supplying "token".',
    continuityCookie: {
      name: cookieName,
      productionName: "__Host-first-tap-continuity",
      maxLength: 2048,
      description: `Signed HttpOnly continuity cookie (${cookieName}; "__Host-first-tap-continuity" with Secure in production, "first-tap-continuity" locally, 30-day lifetime). Returned via Set-Cookie on 200. Required for mode="refresh" or whenever token is supplied (otherwise 401 GUEST_CONTINUITY_REQUIRED); optional on mode="acquire" to keep the same guest identity. Duplicate, malformed, expired, or tampered cookies return 401 GUEST_CONTINUITY_INVALID.`,
      setCookieDescription: `Sets the signed HttpOnly SameSite=Lax Path=/ continuity cookie (${cookieName}${secure ? "; Secure" : "; Secure in production"}) for a 30-day renewal window.`,
    },
    requestSchema: { ...FIRST_TAP_GUEST_REQUEST_SCHEMA },
    responseSchema: { ...FIRST_TAP_GUEST_RESPONSE_SCHEMA },
    errorSchema: { ...FIRST_TAP_GUEST_ERROR_SCHEMA },
    responseHeaders: {
      "Cache-Control": {
        description: "Always no-store.",
        schema: { const: "no-store" },
      },
      Vary: {
        description:
          "Includes Origin and Cookie in any order. Next.js may add routing fields. Compare comma-separated field names case-insensitively.",
        schema: {
          type: "string",
          allOf: [
            { pattern: "(^|,)[ \\t]*[Oo][Rr][Ii][Gg][Ii][Nn][ \\t]*(,|$)" },
            { pattern: "(^|,)[ \\t]*[Cc][Oo][Oo][Kk][Ii][Ee][ \\t]*(,|$)" },
          ],
        },
      },
    },
    errorResponses: {
      "400": {
        description:
          "Missing body, invalid UTF-8 or JSON, unknown fields, invalid mode, or invalid token length.",
        codes: ["INVALID_GUEST_REQUEST"],
      },
      "401": {
        description:
          'Missing continuity cookie on mode="refresh" or when token is supplied (GUEST_CONTINUITY_REQUIRED), or duplicate, malformed, expired, or tampered continuity cookie (GUEST_CONTINUITY_INVALID).',
        codes: ["GUEST_CONTINUITY_REQUIRED", "GUEST_CONTINUITY_INVALID"],
      },
      "403": {
        description:
          "Missing or mismatched Origin header; Origin must exactly match PARLOR_APP_ORIGIN.",
        codes: ["SAME_ORIGIN_REQUIRED"],
      },
      "413": {
        description: "Request body exceeded the 8192-byte limit.",
        codes: ["GUEST_REQUEST_TOO_LARGE"],
      },
      "415": {
        description: "Missing or non-application/json Content-Type header.",
        codes: ["JSON_REQUIRED"],
      },
      "503": {
        description:
          "Server guest-issuer environment variables are missing or invalid (GUEST_ISSUER_UNCONFIGURED), or an unexpected issuer failure occurred (GUEST_ISSUER_UNAVAILABLE).",
        codes: ["GUEST_ISSUER_UNCONFIGURED", "GUEST_ISSUER_UNAVAILABLE"],
      },
    },
  };
}

function convexClient(): ConvexHttpClient {
  const url = process.env["PARLOR_CONVEX_URL"] ?? process.env["NEXT_PUBLIC_CONVEX_URL"];
  if (!url || url.trim().length === 0) {
    throw Object.assign(new Error("Convex URL is not configured."), {
      code: "BACKEND_UNCONFIGURED",
    });
  }
  return new ConvexHttpClient(url);
}

export function createFirstTapHeadlessApi(): ParlorHeadlessApi {
  const secure = process.env.NODE_ENV === "production";
  const appOrigin = process.env["PARLOR_APP_ORIGIN"] ?? "http://localhost:3000";

  return createParlorHeadlessApi({
    service: "parlor-first-tap",
    title: "Parlor First Tap Headless API",
    version: packageJson.version,
    description:
      "Deterministic Headless-by-Default JSON HTTP API for First Tap, the reference multiplayer party game built on @parlor/convex.",
    serverUrl: appOrigin,
    env: {
      APP_ENV: process.env["APP_ENV"],
      ENVIRONMENT: process.env["ENVIRONMENT"] ?? process.env["NODE_ENV"],
      RELEASE: process.env["RELEASE"],
      GITHUB_SHA: process.env["GITHUB_SHA"],
    },
    guestSpec: buildFirstTapGuestSpec(appOrigin, secure),
    gameStateSchema: { ...FIRST_TAP_GAME_STATE_SCHEMA },
    actionSchema: { ...FIRST_TAP_ACTION_SCHEMA },
    actionResultSchema: { ...FIRST_TAP_ACTION_RESULT_SCHEMA },
    actionSummary: "Tap during an active First Tap race; the first active participant to tap wins.",
    actionExample: { type: "tap" },
    notes: [
      '- `POST /api/guest` returns `{ "code": "..." }` error responses (`400 INVALID_GUEST_REQUEST`, `401 GUEST_CONTINUITY_REQUIRED` / `GUEST_CONTINUITY_INVALID`, `403 SAME_ORIGIN_REQUIRED`, `413 GUEST_REQUEST_TOO_LARGE`, `415 JSON_REQUIRED`, `503 GUEST_ISSUER_UNCONFIGURED` / `GUEST_ISSUER_UNAVAILABLE`).',
      '- `POST /api/rooms/{roomId}/actions` with `{"type":"tap"}` automatically targets the room\'s current active match if `matchId` is omitted.',
    ],
    backend: {
      handleGuestRequest: (request) => issueGuestRoute(request),
      createRoom: ({ displayName, guestToken }) =>
        convexClient().mutation(api.rooms.createRoom, { displayName, guestToken }),
      joinRoom: ({ code, displayName, guestToken }) =>
        convexClient().mutation(api.rooms.joinRoom, { code, displayName, guestToken }),
      getRoomState: ({ roomId, guestToken }) =>
        convexClient().query(api.rooms.getRoomState, {
          roomId: roomId as Id<"rooms">,
          guestToken,
        }),
      heartbeat: ({ roomId, guestToken }) =>
        convexClient().mutation(api.rooms.heartbeat, {
          roomId: roomId as Id<"rooms">,
          guestToken,
        }),
      startMatch: ({ roomId, guestToken }) =>
        convexClient().mutation(api.game.start, {
          roomId: roomId as Id<"rooms">,
          guestToken,
        }),
      leaveRoom: ({ roomId, guestToken }) =>
        convexClient().mutation(api.rooms.leaveRoom, {
          roomId: roomId as Id<"rooms">,
          guestToken,
        }),
      closeRoom: ({ roomId, guestToken }) =>
        convexClient().mutation(api.rooms.closeRoom, {
          roomId: roomId as Id<"rooms">,
          guestToken,
        }),
      getGameState: ({ roomId, guestToken }) =>
        convexClient().query(api.game.latest, {
          roomId: roomId as Id<"rooms">,
          guestToken,
        }),
      performAction: async ({ roomId, guestToken, action }) => {
        if (action["type"] !== "tap") {
          throw Object.assign(new Error('Unsupported action type; expected "tap".'), {
            code: "INVALID_ACTION",
          });
        }
        const client = convexClient();
        let matchId: string;
        if (typeof action["matchId"] === "string" && action["matchId"].trim().length > 0) {
          matchId = action["matchId"].trim();
        } else {
          const state = await client.query(api.rooms.getRoomState, {
            roomId: roomId as Id<"rooms">,
            guestToken,
          });
          if (!state.activeMatch) {
            throw Object.assign(new Error("No active match in this room."), {
              code: "MATCH_NOT_ACTIVE",
            });
          }
          matchId = state.activeMatch.id;
        }
        await client.mutation(api.game.tap, {
          roomId: roomId as Id<"rooms">,
          matchId: matchId as Id<"matches">,
          guestToken,
        });
        return { action: "tap", matchId };
      },
    },
  });
}

export function handleFirstTapHeadless(request: Request): Promise<Response> {
  return createFirstTapHeadlessApi().fetch(request);
}
