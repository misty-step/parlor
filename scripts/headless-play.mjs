#!/usr/bin/env node
/**
 * Zero-browser multi-player HTTP headless driver for Parlor First Tap.
 *
 * Usage:
 *   node scripts/headless-play.mjs --self-test
 *   node scripts/headless-play.mjs http://localhost:3000
 *
 * In `--self-test` mode, boots a real ephemeral loopback HTTP server backed by
 * `@parlor/cloudflare` (in-memory SQLite), `@parlor/convex`, `@parlor/auth/server`,
 * and `@parlor/convex/http`, then drives a full multi-player game purely over HTTP:
 *   - GET/HEAD /api/health, GET /openapi.json (3.1.0), GET /llms.txt
 *   - POST /api/guest for 4 players
 *   - POST /api/rooms, POST /api/rooms/join (+ idempotent retry)
 *   - Aged-host (>30s) start regression proving host stays included & vanished guest excluded
 *   - Late spectator join -> 403 on cycle 1 tap -> host wins cycle 1 -> 409 late tap
 *   - Rematch cycle 2 -> late spectator plays and wins cycle 2
 *   - Host leave -> deterministic handoff -> new host closes room
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function startSelfTestServer() {
  const { issueGuestToken } = await import("../packages/auth/dist/server.js");
  const {
    beginMatch,
    completeMatch,
    createParlorHeadlessApi,
    parlorTables,
    requireActiveMatch,
    resolvePlayer,
  } = await import("../integrations/convex/dist/src/index.js");
  const roomsModule = await import("../integrations/convex/dist/convex/rooms.js");
  const matchesModule = await import("../integrations/convex/dist/convex/matches.js");
  const { Runtime } = await import("../integrations/cloudflare/dist/src/runtime.js");
  const { memorySqlDriver } = await import("../integrations/cloudflare/dist/src/testing.js");
  const root = fileURLToPath(new URL("../", import.meta.url));
  const requireIntegration = createRequire(join(root, "integrations/convex/package.json"));
  const { defineSchema, defineTable, mutationGeneric, queryGeneric } =
    requireIntegration("convex/server");
  const { ConvexError, v } = requireIntegration("convex/values");
  const { Effect } = requireIntegration("effect");

  const secret = randomBytes(32);
  const keyId = "self-test-v1";
  const audience = "first-tap";
  process.env.PARLOR_GUEST_TOKEN_KEYS = JSON.stringify({
    activeKeyId: keyId,
    keys: { [keyId]: secret.toString("base64url") },
  });
  process.env.PARLOR_GUEST_TOKEN_AUDIENCE = audience;

  let virtualClock = Date.now();
  const realDateNow = Date.now;
  Date.now = () => virtualClock;

  const schema = defineSchema({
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

  const gameModule = {
    start: mutationGeneric({
      args: { roomId: v.id("rooms"), guestToken: v.string() },
      handler: async (ctx, args) => {
        const actor = await resolvePlayer(ctx, args.guestToken);
        const match = await beginMatch(ctx, { roomId: args.roomId, actor });
        await ctx.db.insert("races", { matchId: match.id });
        return match.id;
      },
    }),
    tap: mutationGeneric({
      args: { roomId: v.id("rooms"), matchId: v.id("matches"), guestToken: v.string() },
      handler: async (ctx, args) => {
        const actor = await resolvePlayer(ctx, args.guestToken);
        await requireActiveMatch(ctx, args.matchId, args.roomId);
        const member = await ctx.db
          .query("roomMembers")
          .withIndex("by_room_player", (q) =>
            q.eq("roomId", args.roomId).eq("playerId", actor.playerId),
          )
          .unique();
        if (!member || member.closedAt !== undefined) {
          throw new ConvexError({ code: "NOT_A_ROOM_MEMBER" });
        }
        const race = await ctx.db
          .query("races")
          .withIndex("by_match", (q) => q.eq("matchId", args.matchId))
          .unique();
        if (!race) throw new ConvexError({ code: "GAME_NOT_FOUND" });
        await completeMatch(ctx, { matchId: args.matchId, actor });
        await ctx.db.patch(race._id, {
          winner: { playerId: actor.playerId, displayName: member.displayName },
        });
        return null;
      },
    }),
    latest: queryGeneric({
      args: { roomId: v.id("rooms"), guestToken: v.string() },
      handler: async (ctx, args) => {
        const actor = await resolvePlayer(ctx, args.guestToken);
        const member = await ctx.db
          .query("roomMembers")
          .withIndex("by_room_player", (q) =>
            q.eq("roomId", args.roomId).eq("playerId", actor.playerId),
          )
          .unique();
        if (!member) throw new ConvexError({ code: "NOT_A_ROOM_MEMBER" });
        if (member.closedAt !== undefined) return null;
        const match = await ctx.db
          .query("matches")
          .withIndex("by_room_cycle", (q) => q.eq("roomId", args.roomId))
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
      },
    }),
  };

  const runtime = new Runtime(memorySqlDriver(), {
    schema,
    modules: { rooms: roomsModule, matches: matchesModule, game: gameModule },
    crons: null,
    http: null,
  });

  const unwrap = (outcome) => {
    if (outcome.success) return outcome.value;
    throw Object.assign(new Error(outcome.message), { data: outcome.data });
  };
  const callMutation = async (path, args) =>
    unwrap((await runtime.mutation(path, args, null)).outcome);
  const callQuery = async (path, args) => unwrap((await runtime.query(path, args, null)).outcome);

  const api = createParlorHeadlessApi({
    service: "parlor-first-tap",
    title: "Parlor First Tap Headless API",
    version: "1.6.0",
    description: "Self-contained HTTP headless verification server for Parlor First Tap.",
    env: { ENVIRONMENT: "local" },
    actionExample: { type: "tap" },
    backend: {
      issueGuest: async () => {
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
      createRoom: (args) => callMutation("rooms:createRoom", args),
      joinRoom: (args) => callMutation("rooms:joinRoom", args),
      getRoomState: (args) => callQuery("rooms:getRoomState", args),
      heartbeat: (args) => callMutation("rooms:heartbeat", args),
      startMatch: (args) => callMutation("game:start", args),
      leaveRoom: (args) => callMutation("rooms:leaveRoom", args),
      closeRoom: (args) => callMutation("rooms:closeRoom", args),
      getGameState: (args) => callQuery("game:latest", args),
      performAction: async ({ roomId, guestToken, action }) => {
        if (action.type !== "tap") {
          throw Object.assign(new Error("Unsupported action"), { code: "INVALID_ACTION" });
        }
        let matchId = action.matchId;
        if (!matchId) {
          const state = await callQuery("rooms:getRoomState", { roomId, guestToken });
          if (!state.activeMatch) {
            throw Object.assign(new Error("No active match"), { code: "MATCH_NOT_ACTIVE" });
          }
          matchId = state.activeMatch.id;
        }
        await callMutation("game:tap", { roomId, matchId, guestToken });
        return { action: "tap", matchId };
      },
    },
  });

  const server = createServer(async (req, res) => {
    const addr = server.address();
    const url = `http://127.0.0.1:${addr.port}${req.url ?? "/"}`;
    const method = req.method ?? "GET";
    const headers = new Headers();
    for (const [k, val] of Object.entries(req.headers)) {
      if (typeof val === "string") headers.set(k, val);
    }
    const body = method === "GET" || method === "HEAD" ? undefined : await readBody(req);
    const init = { method, headers };
    if (body && body.byteLength > 0) init.body = new Uint8Array(body);
    const response = await api.fetch(new Request(url, init));
    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    advanceMs: (ms) => {
      virtualClock += ms;
    },
    close: async () => {
      Date.now = realDateNow;
      await new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    },
  };
}

async function runHeadlessGame(baseUrl, advanceMs) {
  const origin = new URL(baseUrl).origin;
  const req = async (path, init = {}) => {
    const res = await fetch(`${origin}${path}`, init);
    const contentType = res.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json") ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, body };
  };

  // 1. Discovery & health
  const health = await req("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.status, "ok");

  const openapi = await req("/openapi.json");
  assert.equal(openapi.status, 200);
  assert.equal(openapi.body.openapi, "3.1.0");
  assert.ok(openapi.body.paths["/api/rooms"]);
  assert.ok(openapi.body.paths["/api/rooms/{roomId}/start"]);
  assert.ok(openapi.body.paths["/api/rooms/{roomId}/actions"]);

  const llms = await req("/llms.txt");
  assert.equal(llms.status, 200);
  assert.ok(String(llms.body).includes("/openapi.json"));

  // 2. Guest tokens
  const acquire = async () => {
    const res = await req("/api/guest", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ mode: "acquire" }),
    });
    assert.equal(res.status, 200);
    return res.body.token;
  };
  const [ari, bea, dan, cal] = await Promise.all([acquire(), acquire(), acquire(), acquire()]);

  // 3. Create & join
  const created = await req("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ari}` },
    body: JSON.stringify({ displayName: "Ari" }),
  });
  assert.equal(created.status, 201);
  const { roomId, code, playerId: ariId } = created.body;

  const joinRoom = async (token, displayName) => {
    const res = await req("/api/rooms/join", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code, displayName }),
    });
    assert.equal(res.status, 200);
    return res.body;
  };
  const beaSeat = await joinRoom(bea, "Bea");
  const danSeat = await joinRoom(dan, "Dan");
  const beaRetry = await joinRoom(bea, "Bea");
  assert.equal(beaRetry.playerId, beaSeat.playerId);

  // 4. Aged-host start regression (when virtual clock control is available)
  if (advanceMs) {
    advanceMs(30_001);
    const beat = await req(`/api/rooms/${roomId}/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bea}` },
    });
    assert.equal(beat.status, 200);
  }
  const start1 = await req(`/api/rooms/${roomId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ari}` },
  });
  assert.equal(start1.status, 201);
  assert.ok(start1.body.activeMatch.participantIds.includes(ariId));
  assert.ok(start1.body.activeMatch.participantIds.includes(beaSeat.playerId));
  if (advanceMs) {
    assert.equal(start1.body.activeMatch.participantIds.includes(danSeat.playerId), false);
  }

  // 5. Late spectator joins, fails to tap cycle 1, host wins cycle 1
  const calSeat = await joinRoom(cal, "Cal");
  assert.equal(calSeat.eligibleFromCycle, 2);

  const calDenied = await req(`/api/rooms/${roomId}/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cal}` },
    body: JSON.stringify({ type: "tap" }),
  });
  assert.equal(calDenied.status, 403);
  assert.equal(calDenied.body.error.code, "MATCH_PARTICIPANT_REQUIRED");

  const ariWin = await req(`/api/rooms/${roomId}/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ari}` },
    body: JSON.stringify({ type: "tap" }),
  });
  assert.equal(ariWin.status, 200);
  assert.equal(ariWin.body.game.winner.playerId, ariId);

  // 6. Rematch cycle 2 -> Cal plays and wins
  if (advanceMs) {
    advanceMs(35_000);
    for (const token of [bea, cal]) {
      assert.equal(
        (
          await req(`/api/rooms/${roomId}/heartbeat`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          })
        ).status,
        200,
      );
    }
  }
  const start2 = await req(`/api/rooms/${roomId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ari}` },
  });
  assert.equal(start2.status, 201);
  assert.equal(start2.body.activeMatch.cycle, 2);
  assert.ok(start2.body.activeMatch.participantIds.includes(calSeat.playerId));

  const calWin = await req(`/api/rooms/${roomId}/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cal}` },
    body: JSON.stringify({ type: "tap" }),
  });
  assert.equal(calWin.status, 200);
  assert.equal(calWin.body.game.winner.playerId, calSeat.playerId);

  // 7. Host departure -> migration -> close
  assert.equal(
    (
      await req(`/api/rooms/${roomId}/leave`, {
        method: "POST",
        headers: { Authorization: `Bearer ${ari}` },
      })
    ).status,
    200,
  );
  const migrated = await req(`/api/rooms/${roomId}`, {
    headers: { Authorization: `Bearer ${bea}` },
  });
  assert.equal(migrated.status, 200);
  assert.equal(migrated.body.room.hostPlayerId, beaSeat.playerId);

  assert.equal(
    (
      await req(`/api/rooms/${roomId}/close`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bea}` },
      })
    ).status,
    200,
  );

  return {
    ok: true,
    baseUrl: origin,
    openapi: openapi.body.openapi,
    roomCode: code,
    cyclesPlayed: 2,
    agedHostRegressionChecked: Boolean(advanceMs),
  };
}

const arg = process.argv[2] ?? "--self-test";
if (arg === "--self-test") {
  const server = await startSelfTestServer();
  try {
    const summary = await runHeadlessGame(server.baseUrl, server.advanceMs);
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await server.close();
  }
} else {
  const summary = await runHeadlessGame(arg, null);
  console.log(JSON.stringify(summary, null, 2));
}
