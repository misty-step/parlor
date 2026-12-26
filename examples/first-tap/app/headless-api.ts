import { createParlorHeadlessApi, type ParlorHeadlessApi } from "@parlor/convex/http";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import packageJson from "../package.json";
import { POST as issueGuestRoute } from "./api/guest/route";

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
  return createParlorHeadlessApi({
    service: "parlor-first-tap",
    title: "Parlor First Tap Headless API",
    version: packageJson.version,
    description:
      "Deterministic Headless-by-Default JSON HTTP API for First Tap, the reference multiplayer party game built on @parlor/convex.",
    serverUrl: process.env["PARLOR_APP_ORIGIN"] ?? "http://localhost:3000",
    env: {
      APP_ENV: process.env["APP_ENV"],
      ENVIRONMENT: process.env["ENVIRONMENT"] ?? process.env["NODE_ENV"],
      RELEASE: process.env["RELEASE"],
      GITHUB_SHA: process.env["GITHUB_SHA"],
    },
    gameStateSchema: { ...FIRST_TAP_GAME_STATE_SCHEMA },
    actionSchema: { ...FIRST_TAP_ACTION_SCHEMA },
    actionResultSchema: { ...FIRST_TAP_ACTION_RESULT_SCHEMA },
    actionSummary: "Tap during an active First Tap race; the first active participant to tap wins.",
    actionExample: { type: "tap" },
    notes: [
      "- When calling `POST /api/guest` against the First Tap Next.js server, include `Origin: <PARLOR_APP_ORIGIN>` (default `http://localhost:3000`).",
      '- `POST /api/rooms/{roomId}/actions` with `{"type":"tap"}` automatically targets the room\'s current active match if `matchId` is omitted.',
    ],
    backend: {
      issueGuest: ({ request }) => issueGuestRoute(request),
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
