/// <reference types="vite/client" />

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import { issueGuestToken } from "@parlor/auth/server";
import { defineSchema, defineTable, makeFunctionReference } from "convex/server";
import { ConvexError, type GenericId, v } from "convex/values";
import { convexTest } from "convex-test";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  beginMatch,
  completeMatch,
  createParlorHeadlessApi,
  parlorTables,
  requireActiveMatch,
  resolvePlayer,
  type ParlorCreateRoomResult,
  type ParlorHeartbeatResult,
  type ParlorRoomStateProjection,
} from "../src/index.js";

type RoomId = GenericId<"rooms">;
type MatchId = GenericId<"matches">;

const modules = {
  ...import.meta.glob("../convex/**/*.ts"),
  "../convex/_generated/index.ts": async () => ({}),
};

const gameSchema = defineSchema({
  ...parlorTables,
  races: defineTable({
    matchId: v.id("matches"),
    winner: v.optional(
      v.object({
        playerId: v.id("players"),
        displayName: v.string(),
      }),
    ),
  }).index("by_match", ["matchId"]),
});

const createRoomRef = makeFunctionReference<
  "mutation",
  { displayName: string; guestToken: string },
  ParlorCreateRoomResult
>("rooms:createRoom");

const joinRoomRef = makeFunctionReference<
  "mutation",
  { code: string; displayName: string; guestToken: string },
  ({ ok: true } & ParlorCreateRoomResult) | { ok: false; code: string }
>("rooms:joinRoom");

const roomStateRef = makeFunctionReference<
  "query",
  { roomId: RoomId; guestToken: string },
  ParlorRoomStateProjection
>("rooms:getRoomState");

const heartbeatRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; guestToken: string },
  ParlorHeartbeatResult
>("rooms:heartbeat");

const leaveRoomRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; guestToken: string },
  null
>("rooms:leaveRoom");

const closeRoomRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; guestToken: string },
  null
>("rooms:closeRoom");

const FIRST_TAP_GAME_SCHEMA = {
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
};

const FIRST_TAP_ACTION_SCHEMA = {
  type: "object",
  required: ["type"],
  additionalProperties: false,
  properties: {
    type: { const: "tap" },
    matchId: { type: "string", minLength: 1 },
  },
};

const FIRST_TAP_ACTION_RESULT_SCHEMA = {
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
};

interface JsonSchema {
  readonly $ref?: string;
  readonly type?: string | readonly string[];
  readonly const?: unknown;
  readonly enum?: readonly unknown[];
  readonly oneOf?: readonly JsonSchema[];
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly items?: JsonSchema;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly pattern?: string;
}

function resolveRef(root: Record<string, unknown>, ref: string): JsonSchema {
  if (!ref.startsWith("#/")) throw new Error(`Unsupported $ref: ${ref}`);
  let cursor: unknown = root;
  for (const segment of ref.slice(2).split("/")) {
    if (cursor === null || typeof cursor !== "object") {
      throw new Error(`Unresolvable $ref ${ref}`);
    }
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  if (cursor === null || typeof cursor !== "object") {
    throw new Error(`Unresolvable $ref ${ref}`);
  }
  return cursor;
}

/** Strict Draft 2020-12 / OpenAPI 3.1 subset validator used to verify every live HTTP payload. */
function validateAgainstSchema(
  root: Record<string, unknown>,
  schema: JsonSchema,
  value: unknown,
  path = "$",
): string[] {
  if (schema.$ref !== undefined) {
    return validateAgainstSchema(root, resolveRef(root, schema.$ref), value, path);
  }
  if (schema.oneOf !== undefined) {
    const matches = schema.oneOf.filter(
      (branch) => validateAgainstSchema(root, branch, value, path).length === 0,
    );
    if (matches.length !== 1) {
      return [`${path}: expected exactly one oneOf branch to match, got ${matches.length}`];
    }
    return [];
  }
  if ("const" in schema) {
    return value === schema.const
      ? []
      : [`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`];
  }
  if (schema.enum !== undefined) {
    return schema.enum.includes(value)
      ? []
      : [`${path}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`];
  }
  const errors: string[] = [];
  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = allowed.some((kind) => {
      if (kind === "null") return value === null;
      if (kind === "array") return Array.isArray(value);
      if (kind === "integer") return typeof value === "number" && Number.isInteger(value);
      if (kind === "object")
        return value !== null && typeof value === "object" && !Array.isArray(value);
      return typeof value === kind;
    });
    if (!ok) {
      return [
        `${path}: expected type ${allowed.join("|")}, got ${value === null ? "null" : typeof value}`,
      ];
    }
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: string shorter than minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path}: string longer than maxLength ${schema.maxLength}`);
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) {
      errors.push(`${path}: string ${JSON.stringify(value)} does not match /${schema.pattern}/`);
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path}: number ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${path}: number ${value} > maximum ${schema.maximum}`);
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    for (const [index, entry] of value.entries()) {
      errors.push(...validateAgainstSchema(root, schema.items, entry, `${path}[${index}]`));
    }
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in record)) errors.push(`${path}: missing required key "${key}"`);
    }
    if (schema.properties !== undefined) {
      for (const [key, propValue] of Object.entries(record)) {
        const propSchema = schema.properties[key];
        if (propSchema !== undefined) {
          errors.push(...validateAgainstSchema(root, propSchema, propValue, `${path}.${key}`));
        } else if (schema.additionalProperties === false) {
          errors.push(`${path}: unexpected additional property "${key}"`);
        }
      }
    }
  }
  return errors;
}

function collectRefs(node: unknown, out: string[] = []): string[] {
  if (node === null || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, out);
    return out;
  }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === "$ref" && typeof value === "string") out.push(value);
    else collectRefs(value, out);
  }
  return out;
}

async function readIncomingBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function startLoopbackServer(handler: (request: Request) => Promise<Response>) {
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const address = server.address() as AddressInfo;
      const url = `http://127.0.0.1:${address.port}${req.url ?? "/"}`;
      const method = req.method ?? "GET";
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(name, value);
        else if (Array.isArray(value)) headers.set(name, value.join(", "));
      }
      const body = method === "GET" || method === "HEAD" ? undefined : await readIncomingBody(req);
      const init: RequestInit = { method, headers };
      if (body && body.byteLength > 0) {
        init.body = new Uint8Array(body);
      }
      const response = await handler(new Request(url, init));
      res.statusCode = response.status;
      response.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const responseBytes = Buffer.from(await response.arrayBuffer());
      res.end(responseBytes);
    } catch (error) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({ ok: false, error: { code: "INTERNAL_ERROR", message: String(error) } }),
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}

describe("Parlor Headless-by-Default HTTP API, OpenAPI 3.1.0 & aged-host regression", () => {
  const originalKeys = process.env["PARLOR_GUEST_TOKEN_KEYS"];
  const originalAudience = process.env["PARLOR_GUEST_TOKEN_AUDIENCE"];

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalKeys === undefined) delete process.env["PARLOR_GUEST_TOKEN_KEYS"];
    else process.env["PARLOR_GUEST_TOKEN_KEYS"] = originalKeys;
    if (originalAudience === undefined) delete process.env["PARLOR_GUEST_TOKEN_AUDIENCE"];
    else process.env["PARLOR_GUEST_TOKEN_AUDIENCE"] = originalAudience;
  });

  function setupHeadlessHarness(releaseSha = "a1b2c3d4e5f678901234567890abcdef12345678") {
    const secret = randomBytes(32);
    const keyId = "headless-test-v1";
    const audience = "first-tap";
    process.env["PARLOR_GUEST_TOKEN_KEYS"] = JSON.stringify({
      activeKeyId: keyId,
      keys: { [keyId]: secret.toString("base64url") },
    });
    process.env["PARLOR_GUEST_TOKEN_AUDIENCE"] = audience;

    const t = convexTest(gameSchema, modules);

    const api = createParlorHeadlessApi({
      service: "parlor-first-tap",
      title: "Parlor First Tap Headless API",
      version: "1.6.0",
      description: "Deterministic headless HTTP API for Parlor First Tap.",
      env: { ENVIRONMENT: "test", GITHUB_SHA: releaseSha },
      gameStateSchema: FIRST_TAP_GAME_SCHEMA,
      actionSchema: FIRST_TAP_ACTION_SCHEMA,
      actionResultSchema: FIRST_TAP_ACTION_RESULT_SCHEMA,
      actionExample: { type: "tap" },
      backend: {
        issueGuest: async ({ mode }) => {
          if (mode === "refresh") {
            throw Object.assign(new Error("Refresh requires continuity."), {
              code: "GUEST_CONTINUITY_REQUIRED",
            });
          }
          const guestId = randomUUID();
          const issued = await Effect.runPromise(
            issueGuestToken({
              keyId,
              secret,
              audience,
              guestId,
              lifetimeMs: 15 * 60_000,
              now: () => Date.now(),
            }),
          );
          return { token: issued.token, expiresAt: issued.claims.expiresAt, guestId };
        },
        createRoom: ({ displayName, guestToken }) =>
          t.mutation(createRoomRef, { displayName, guestToken }),
        joinRoom: ({ code, displayName, guestToken }) =>
          t.mutation(joinRoomRef, { code, displayName, guestToken }),
        getRoomState: ({ roomId, guestToken }) =>
          t.query(roomStateRef, { roomId: roomId as RoomId, guestToken }),
        heartbeat: ({ roomId, guestToken }) =>
          t.mutation(heartbeatRef, { roomId: roomId as RoomId, guestToken }),
        startMatch: async ({ roomId, guestToken }) =>
          t.mutation(async (ctx) => {
            const actor = await resolvePlayer(ctx, guestToken);
            const match = await beginMatch(ctx, { roomId: roomId as RoomId, actor });
            await ctx.db.insert("races", { matchId: match.id });
            return match.id;
          }),
        leaveRoom: ({ roomId, guestToken }) =>
          t.mutation(leaveRoomRef, { roomId: roomId as RoomId, guestToken }),
        closeRoom: ({ roomId, guestToken }) =>
          t.mutation(closeRoomRef, { roomId: roomId as RoomId, guestToken }),
        getGameState: async ({ roomId, guestToken }) =>
          t.query(async (ctx) => {
            const actor = await resolvePlayer(ctx, guestToken);
            const member = await ctx.db
              .query("roomMembers")
              .withIndex("by_room_player", (q) =>
                q.eq("roomId", roomId as RoomId).eq("playerId", actor.playerId),
              )
              .unique();
            if (!member) throw new ConvexError({ code: "NOT_A_ROOM_MEMBER" });
            if (member.closedAt !== undefined) return null;
            const match = await ctx.db
              .query("matches")
              .withIndex("by_room_cycle", (q) => q.eq("roomId", roomId as RoomId))
              .order("desc")
              .first();
            if (!match) return null;
            const race = await ctx.db
              .query("races")
              .withIndex("by_match", (q) => q.eq("matchId", match._id))
              .unique();
            if (!race) throw new ConvexError({ code: "GAME_NOT_FOUND" });
            return {
              matchId: match._id,
              cycle: match.cycle,
              status: match.status,
              winner: match.status === "completed" ? (race.winner ?? null) : null,
              reason: match.status === "abandoned" ? match.reason : null,
            };
          }),
        performAction: async ({ roomId, guestToken, action }) => {
          if (action["type"] !== "tap") {
            throw Object.assign(new Error("Unsupported action"), { code: "INVALID_ACTION" });
          }
          const state = await t.query(roomStateRef, { roomId: roomId as RoomId, guestToken });
          const matchId =
            typeof action["matchId"] === "string" && action["matchId"].length > 0
              ? (action["matchId"] as MatchId)
              : (state.activeMatch?.id as MatchId | undefined);
          if (!matchId) {
            throw Object.assign(new Error("No active match"), { code: "MATCH_NOT_ACTIVE" });
          }
          await t.mutation(async (ctx) => {
            const actor = await resolvePlayer(ctx, guestToken);
            await requireActiveMatch(ctx, matchId, roomId as RoomId);
            const member = await ctx.db
              .query("roomMembers")
              .withIndex("by_room_player", (q) =>
                q.eq("roomId", roomId as RoomId).eq("playerId", actor.playerId),
              )
              .unique();
            if (!member || member.closedAt !== undefined) {
              throw new ConvexError({ code: "NOT_A_ROOM_MEMBER" });
            }
            const race = await ctx.db
              .query("races")
              .withIndex("by_match", (q) => q.eq("matchId", matchId))
              .unique();
            if (!race) throw new ConvexError({ code: "GAME_NOT_FOUND" });
            await completeMatch(ctx, { matchId, actor });
            await ctx.db.patch(race._id, {
              winner: {
                playerId: actor.playerId,
                displayName: member.displayName,
              },
            });
          });
          return { action: "tap", matchId };
        },
      },
    });

    return { api, t };
  }

  it("drives a complete multi-player headless game over real HTTP, validates OpenAPI 3.1.0, and proves aged-host start stays included while vanished guests stay excluded", async () => {
    const startTime = 2_000_000_000_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(startTime);
    const sha = "0123456789abcdef0123456789abcdef01234567";
    const { api } = setupHeadlessHarness(sha);
    const server = await startLoopbackServer(api.fetch);

    try {
      const url = (path: string) => `${server.baseUrl}${path}`;

      // 1. Health check (GET & HEAD)
      const healthRes = await fetch(url("/api/health"));
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get("cache-control")).toBe("no-store");
      const health = (await healthRes.json()) as Record<string, unknown>;
      expect(health).toEqual({
        status: "ok",
        service: "parlor-first-tap",
        environment: "test",
        release: sha,
      });
      const headHealthRes = await fetch(url("/api/health"), { method: "HEAD" });
      expect(headHealthRes.status).toBe(200);
      expect(await headHealthRes.text()).toBe("");

      // 2. OpenAPI 3.1.0 contract validation & zero-drift route check
      const openApiRes = await fetch(url("/openapi.json"));
      expect(openApiRes.status).toBe(200);
      const spec = (await openApiRes.json()) as Record<string, unknown>;
      expect(spec["openapi"]).toBe("3.1.0");
      expect((spec["servers"] as Array<{ url: string }>)[0]?.url).toBe(server.baseUrl);
      for (const ref of collectRefs(spec)) {
        expect(() => resolveRef(spec, ref)).not.toThrow();
      }
      const specPaths = spec["paths"] as Record<string, Record<string, unknown>>;
      for (const route of api.routes) {
        expect(specPaths[route.path]?.[route.method.toLowerCase()]).toBeDefined();
      }
      const schemas = (spec["components"] as { schemas: Record<string, JsonSchema> }).schemas;
      const assertSchema = (name: string, payload: unknown) => {
        const schema = schemas[name];
        expect(schema, `missing schema ${name}`).toBeDefined();
        const errors = validateAgainstSchema(spec, schema!, payload);
        expect(errors, `schema ${name} validation failed`).toEqual([]);
      };
      assertSchema("HealthResponse", health);

      // 3. /llms.txt agent discovery guide
      const llmsRes = await fetch(url("/llms.txt"));
      expect(llmsRes.status).toBe(200);
      expect(llmsRes.headers.get("content-type")).toContain("text/plain");
      const llms = await llmsRes.text();
      expect(llms).toContain(`${server.baseUrl}/openapi.json`);
      expect(llms).toContain(`${server.baseUrl}/api/health`);
      for (const route of api.routes) {
        expect(llms).toContain(`${route.method} ${route.path}`);
      }

      // 4. Acquire real HMAC-SHA256 guest tokens for 4 players via HTTP
      const acquireGuest = async () => {
        const res = await fetch(url("/api/guest"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "acquire" }),
        });
        expect(res.status).toBe(200);
        const data = (await res.json()) as { token: string; expiresAt: number; guestId: string };
        assertSchema("GuestTokenResponse", data);
        return data.token;
      };
      const [ariToken, beaToken, danToken, calToken] = await Promise.all([
        acquireGuest(),
        acquireGuest(),
        acquireGuest(),
        acquireGuest(),
      ]);

      // 5. Ari creates a room; Bea and Dan join; Bea retries idempotently
      const createRes = await fetch(url("/api/rooms"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ariToken}`,
        },
        body: JSON.stringify({ displayName: "Ari" }),
      });
      expect(createRes.status).toBe(201);
      const room = (await createRes.json()) as ParlorCreateRoomResult;
      assertSchema("CreateRoomResponse", room);
      expect(room.seatIndex).toBe(0);

      const joinPlayer = async (token: string, displayName: string) => {
        const res = await fetch(url("/api/rooms/join"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ code: room.code, displayName }),
        });
        expect(res.status).toBe(200);
        const joined = (await res.json()) as { ok: true } & ParlorCreateRoomResult;
        assertSchema("JoinRoomResponse", joined);
        return joined;
      };
      const bea = await joinPlayer(beaToken, "Bea");
      const dan = await joinPlayer(danToken, "Dan");
      const beaRetry = await joinPlayer(beaToken, "Bea");
      expect(beaRetry.playerId).toBe(bea.playerId);
      expect(beaRetry.seatIndex).toBe(bea.seatIndex);

      // 6. Blood-verified aged-host self-exclusion counterexample over HTTP:
      // Advance clock 30,001 ms (beyond 30s presence window). Only Bea heartbeats;
      // Ari (host) waits >30s without heartbeating and clicks Start; Dan truly vanished.
      const cycle1StartAt = startTime + 30_001;
      clock.mockReturnValue(cycle1StartAt);

      const beaBeatRes = await fetch(url(`/api/rooms/${room.roomId}/heartbeat`), {
        method: "POST",
        headers: { Authorization: `Bearer ${beaToken}` },
      });
      expect(beaBeatRes.status).toBe(200);
      const beaBeat = (await beaBeatRes.json()) as ParlorHeartbeatResult;
      assertSchema("HeartbeatResponse", beaBeat);
      expect(beaBeat.hostPlayerId).toBe(room.playerId);

      // Ari calls POST /start with an empty body while aged 30,001 ms.
      const start1Res = await fetch(url(`/api/rooms/${room.roomId}/start`), {
        method: "POST",
        headers: { Authorization: `Bearer ${ariToken}` },
      });
      expect(start1Res.status).toBe(201);
      const start1 = (await start1Res.json()) as {
        matchId: string;
        room: ParlorRoomStateProjection;
        activeMatch: ParlorRoomStateProjection["activeMatch"];
        game: unknown;
      };
      assertSchema("StartMatchResponse", start1);
      expect(start1.activeMatch?.cycle).toBe(1);
      expect(start1.activeMatch?.participantIds).toEqual([room.playerId, bea.playerId]);
      expect(start1.activeMatch?.participantIds).not.toContain(dan.playerId);
      expect(start1.room.members.find((m) => m.playerId === room.playerId)?.lastSeenAt).toBe(
        cycle1StartAt,
      );
      expect(
        start1.room.members.find((m) => m.playerId === dan.playerId)?.lastSeenAt,
      ).toBeUndefined();

      // 7. Cal joins late during active match 1 (spectator until cycle 2)
      const cal = await joinPlayer(calToken, "Cal");
      expect(cal.eligibleFromCycle).toBe(2);

      const calStateRes = await fetch(url(`/api/rooms/${room.roomId}`), {
        headers: { Authorization: `Bearer ${calToken}` },
      });
      expect(calStateRes.status).toBe(200);
      const calState = (await calStateRes.json()) as ParlorRoomStateProjection & { game: unknown };
      assertSchema("RoomStateEnvelope", calState);
      expect(calState.activeMatch?.participantIds).not.toContain(cal.playerId);

      // Cal cannot tap in cycle 1 -> 403 MATCH_PARTICIPANT_REQUIRED
      const calTapRes = await fetch(url(`/api/rooms/${room.roomId}/actions`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${calToken}`,
        },
        body: JSON.stringify({ type: "tap" }),
      });
      expect(calTapRes.status).toBe(403);
      const calTapErr = (await calTapRes.json()) as { ok: false; error: { code: string } };
      assertSchema("ErrorResponse", calTapErr);
      expect(calTapErr.error.code).toBe("MATCH_PARTICIPANT_REQUIRED");

      // 8. Ari taps and wins cycle 1; Bea's subsequent tap is rejected with 409 MATCH_NOT_ACTIVE
      const ariTapRes = await fetch(url(`/api/rooms/${room.roomId}/actions`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ariToken}`,
        },
        body: JSON.stringify({ type: "tap" }),
      });
      expect(ariTapRes.status).toBe(200);
      const ariTap = (await ariTapRes.json()) as {
        ok: true;
        result: { action: "tap"; matchId: string };
        room: ParlorRoomStateProjection;
        game: { status: string; winner: { playerId: string; displayName: string } | null };
      };
      assertSchema("GameActionResponse", ariTap);
      expect(ariTap.room.activeMatch).toBeNull();
      expect(ariTap.game.status).toBe("completed");
      expect(ariTap.game.winner).toEqual({ playerId: room.playerId, displayName: "Ari" });

      const lateTapRes = await fetch(url(`/api/rooms/${room.roomId}/actions`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${beaToken}`,
        },
        body: JSON.stringify({ type: "tap", matchId: start1.matchId }),
      });
      expect(lateTapRes.status).toBe(409);
      const lateTapErr = (await lateTapRes.json()) as { ok: false; error: { code: string } };
      assertSchema("ErrorResponse", lateTapErr);
      expect(lateTapErr.error.code).toBe("MATCH_NOT_ACTIVE");

      // 9. Rematch (Cycle 2) with 45,000 ms aged host: Ari stays included, Cal joins lineup, Dan stays excluded
      const cycle2StartAt = cycle1StartAt + 45_000;
      clock.mockReturnValue(cycle2StartAt);
      for (const token of [beaToken, calToken]) {
        const beat = await fetch(url(`/api/rooms/${room.roomId}/heartbeat`), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        expect(beat.status).toBe(200);
      }
      const start2Res = await fetch(url(`/api/rooms/${room.roomId}/start`), {
        method: "POST",
        headers: { Authorization: `Bearer ${ariToken}` },
      });
      expect(start2Res.status).toBe(201);
      const start2 = (await start2Res.json()) as {
        matchId: string;
        activeMatch: ParlorRoomStateProjection["activeMatch"];
      };
      assertSchema("StartMatchResponse", start2);
      expect(start2.activeMatch?.cycle).toBe(2);
      expect(start2.activeMatch?.participantIds).toEqual([
        room.playerId,
        bea.playerId,
        cal.playerId,
      ]);
      expect(start2.activeMatch?.participantIds).not.toContain(dan.playerId);

      // Cal wins cycle 2!
      const calWinRes = await fetch(url(`/api/rooms/${room.roomId}/actions`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${calToken}`,
        },
        body: JSON.stringify({ type: "tap" }),
      });
      expect(calWinRes.status).toBe(200);
      const calWin = (await calWinRes.json()) as {
        game: { status: string; winner: { playerId: string; displayName: string } | null };
      };
      assertSchema("GameActionResponse", calWin);
      expect(calWin.game.winner).toEqual({ playerId: cal.playerId, displayName: "Cal" });

      // 10. Host leaves -> deterministic host handoff to Bea -> Bea closes room
      const ariLeaveRes = await fetch(url(`/api/rooms/${room.roomId}/leave`), {
        method: "POST",
        headers: { Authorization: `Bearer ${ariToken}` },
      });
      expect(ariLeaveRes.status).toBe(200);
      assertSchema("RoomMutationAck", await ariLeaveRes.json());

      const afterLeaveRes = await fetch(url(`/api/rooms/${room.roomId}`), {
        headers: { Authorization: `Bearer ${beaToken}` },
      });
      expect(afterLeaveRes.status).toBe(200);
      const afterLeave = (await afterLeaveRes.json()) as ParlorRoomStateProjection;
      expect(afterLeave.room.hostPlayerId).toBe(bea.playerId);

      // Non-host Cal cannot close room -> 403 HOST_REQUIRED
      const calCloseRes = await fetch(url(`/api/rooms/${room.roomId}/close`), {
        method: "POST",
        headers: { Authorization: `Bearer ${calToken}` },
      });
      expect(calCloseRes.status).toBe(403);
      const calCloseErr = (await calCloseRes.json()) as { ok: false; error: { code: string } };
      assertSchema("ErrorResponse", calCloseErr);
      expect(calCloseErr.error.code).toBe("HOST_REQUIRED");

      // New host Bea closes room -> 200
      const beaCloseRes = await fetch(url(`/api/rooms/${room.roomId}/close`), {
        method: "POST",
        headers: { Authorization: `Bearer ${beaToken}` },
      });
      expect(beaCloseRes.status).toBe(200);
      assertSchema("RoomMutationAck", await beaCloseRes.json());

      const closedStateRes = await fetch(url(`/api/rooms/${room.roomId}`), {
        headers: { Authorization: `Bearer ${beaToken}` },
      });
      expect(closedStateRes.status).toBe(200);
      const closedState = (await closedStateRes.json()) as ParlorRoomStateProjection;
      expect(typeof closedState.room.closedAt).toBe("number");
    } finally {
      clock.mockRestore();
      await server.close();
    }
  });

  it("enforces strict HTTP content-type, JSON, method, auth, and secret-safe health contracts", async () => {
    const { api } = setupHeadlessHarness("https://bot:secret@git.example/repo.git");

    // Health never reflects hostile credentials
    const healthRes = await api.fetch(new Request("http://127.0.0.1:3000/api/health"));
    expect(healthRes.status).toBe(200);
    const healthText = await healthRes.text();
    expect(healthText).not.toContain("secret");
    expect(JSON.parse(healthText)).toEqual({
      status: "ok",
      service: "parlor-first-tap",
      environment: "test",
      release: "1.6.0",
    });

    // Method not allowed on health
    const badHealthMethod = await api.fetch(
      new Request("http://127.0.0.1:3000/api/health", { method: "POST" }),
    );
    expect(badHealthMethod.status).toBe(405);
    expect(badHealthMethod.headers.get("allow")).toBe("GET, HEAD");

    // Missing Bearer token -> 401
    const unauth = await api.fetch(
      new Request("http://127.0.0.1:3000/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Ari" }),
      }),
    );
    expect(unauth.status).toBe(401);
    expect(((await unauth.json()) as { error: { code: string } }).error.code).toBe(
      "GUEST_TOKEN_REQUIRED",
    );

    // Non-JSON content-type -> 415
    const wrongType = await api.fetch(
      new Request("http://127.0.0.1:3000/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "text/plain", Authorization: "Bearer tok" },
        body: "displayName=Ari",
      }),
    );
    expect(wrongType.status).toBe(415);

    // Malformed JSON -> 400
    const badJson = await api.fetch(
      new Request("http://127.0.0.1:3000/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
        body: "{broken",
      }),
    );
    expect(badJson.status).toBe(400);

    // Unknown route -> 404
    const notFound = await api.fetch(new Request("http://127.0.0.1:3000/api/does-not-exist"));
    expect(notFound.status).toBe(404);
  });
});
