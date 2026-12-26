import type { JoinRoomResult } from "../convex/rooms.js";
import type { MatchEnvelope, PlayerId, RoomId } from "../convex/runtime.js";

/**
 * Framework-agnostic Web Fetch (`Request -> Response`) Headless-by-Default HTTP
 * API, OpenAPI 3.1.0 generator, and `/llms.txt` discovery index for Parlor
 * games. Any game built on `@parlor/convex` can mount these routes in Next.js,
 * Convex HTTP actions, Cloudflare Workers, or Node's `http` server while
 * keeping route behavior, OpenAPI schemas, and agent docs locked to one source.
 */

export interface ParlorHealthEnv {
  readonly APP_ENV?: unknown;
  readonly ENVIRONMENT?: unknown;
  readonly RELEASE?: unknown;
  readonly GITHUB_SHA?: unknown;
  readonly CF_VERSION_METADATA?: { readonly tag?: unknown };
}

export interface ParlorRoomProjection {
  readonly id: string;
  readonly code: string;
  readonly hostPlayerId: string;
  readonly createdAt: number;
  readonly closedAt?: number;
}

export interface ParlorMemberProjection {
  readonly playerId: string;
  readonly displayName: string;
  readonly seatIndex: number;
  readonly joinedAt: number;
  readonly eligibleFromCycle: number;
  readonly lastSeenAt?: number;
  readonly isHost: boolean;
}

export interface ParlorActiveMatchProjection {
  readonly id: string;
  readonly roomId: string;
  readonly cycle: number;
  readonly status: "active";
  readonly startedAt: number;
  readonly hardDeadline?: boolean;
  readonly participantIds: readonly string[];
}

export interface ParlorRoomStateProjection {
  readonly viewerPlayerId: string;
  readonly room: ParlorRoomProjection;
  readonly members: readonly ParlorMemberProjection[];
  readonly activeMatch: ParlorActiveMatchProjection | null;
}

export interface ParlorCreateRoomResult {
  readonly roomId: string;
  readonly playerId: string;
  readonly code: string;
  readonly seatIndex: number;
  readonly eligibleFromCycle: number;
}

export interface ParlorHeartbeatResult {
  readonly roomId: string;
  readonly playerId: string;
  readonly hostPlayerId: string;
  readonly isHost: boolean;
  readonly lastSeenAt: number;
}

export interface ParlorHeadlessGuestResponse {
  readonly token: string;
  readonly expiresAt: number;
  readonly guestId?: string;
}

export interface ParlorGuestContinuityCookieSpec {
  readonly name: string;
  readonly productionName?: string;
  readonly maxLength?: number;
  readonly description?: string;
  readonly setCookieDescription?: string;
}

export interface ParlorGuestErrorResponseSpec {
  readonly description: string;
  readonly codes?: readonly string[];
}

export interface ParlorGuestOpenApiSpec {
  /** When true, POST /api/guest documents a required exact-match Origin header. */
  readonly requireOriginHeader?: boolean;
  readonly originExample?: string;
  readonly originDescription?: string;
  /** Signed HttpOnly continuity/renewal cookie set on 200 and sent back in Cookie for renewals. */
  readonly continuityCookie?: ParlorGuestContinuityCookieSpec;
  readonly description?: string;
  readonly requestSchema?: Record<string, unknown>;
  readonly responseSchema?: Record<string, unknown>;
  readonly errorSchema?: Record<string, unknown>;
  readonly responseHeaders?: Record<string, unknown>;
  readonly errorResponses?: Record<string, ParlorGuestErrorResponseSpec>;
}

export interface ParlorHeadlessBackend {
  /**
   * Direct passthrough for an application-owned HTTP guest issuer route
   * (such as Next.js app/api/guest/route.ts). Receives the untouched Request
   * so the route owns Origin checks, body limits, continuity cookies, and errors.
   */
  readonly handleGuestRequest?: (request: Request) => Promise<Response>;
  readonly issueGuest?: (input: {
    readonly request: Request;
    readonly mode: "acquire" | "refresh";
    readonly token?: string;
  }) => Promise<Response | ParlorHeadlessGuestResponse>;
  readonly createRoom: (input: {
    readonly displayName: string;
    readonly guestToken: string;
  }) => Promise<ParlorCreateRoomResult>;
  readonly joinRoom: (input: {
    readonly code: string;
    readonly displayName: string;
    readonly guestToken: string;
  }) => Promise<
    | JoinRoomResult
    | {
        readonly ok: true;
        readonly roomId: string;
        readonly playerId: string;
        readonly code: string;
        readonly seatIndex: number;
        readonly eligibleFromCycle: number;
      }
    | { readonly ok: false; readonly code: string }
  >;
  readonly getRoomState: (input: {
    readonly roomId: string;
    readonly guestToken: string;
  }) => Promise<ParlorRoomStateProjection>;
  readonly heartbeat: (input: {
    readonly roomId: string;
    readonly guestToken: string;
  }) => Promise<ParlorHeartbeatResult>;
  readonly startMatch: (input: {
    readonly roomId: string;
    readonly guestToken: string;
  }) => Promise<
    string | { readonly matchId: string } | Extract<MatchEnvelope, { status: "active" }>
  >;
  readonly leaveRoom: (input: {
    readonly roomId: string;
    readonly guestToken: string;
  }) => Promise<null | void>;
  readonly closeRoom: (input: {
    readonly roomId: string;
    readonly guestToken: string;
  }) => Promise<null | void>;
  /** Optional game-specific public projection returned alongside `getRoomState`. */
  readonly getGameState?: (input: {
    readonly roomId: string;
    readonly guestToken: string;
  }) => Promise<unknown>;
  /** Optional game-specific action handler mounted at `POST /api/rooms/{roomId}/actions`. */
  readonly performAction?: (input: {
    readonly roomId: string;
    readonly guestToken: string;
    readonly action: Record<string, unknown>;
  }) => Promise<unknown>;
}

export interface ParlorHeadlessApiOptions {
  readonly service: string;
  readonly title: string;
  readonly version: string;
  readonly description: string;
  readonly serverUrl?: string;
  readonly env?: ParlorHealthEnv;
  readonly backend: ParlorHeadlessBackend;
  readonly actionSchema?: Record<string, unknown>;
  readonly actionResultSchema?: Record<string, unknown>;
  readonly gameStateSchema?: Record<string, unknown>;
  readonly actionSummary?: string;
  readonly actionExample?: Record<string, unknown>;
  readonly guestSpec?: ParlorGuestOpenApiSpec;
  readonly notes?: readonly string[];
}

export interface ParlorRouteDescriptor {
  readonly method: "GET" | "HEAD" | "POST";
  readonly path: string;
  readonly operationId: string;
  readonly summary: string;
  readonly auth: "none" | "guest-bearer";
}

export interface ParlorHeadlessApi {
  readonly routes: readonly ParlorRouteDescriptor[];
  readonly openApiSpec: (origin?: string) => Record<string, unknown>;
  readonly llmsTxt: (origin?: string) => string;
  readonly healthPayload: () => {
    readonly status: "ok";
    readonly service: string;
    readonly environment: string;
    readonly release: string;
  };
  readonly fetch: (request: Request) => Promise<Response>;
}

const MAX_BODY_BYTES = 16_384;

const HEALTH_ENVIRONMENTS = new Map([
  ["production", "production"],
  ["prod", "production"],
  ["preview", "preview"],
  ["staging", "staging"],
  ["development", "development"],
  ["dev", "development"],
  ["test", "test"],
  ["local", "local"],
]);

const COMMIT_SHA_PATTERN = /^[0-9a-fA-F]{7,40}$/;
const SEMVER_PATTERN =
  /^v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

export function sanitizeHealthEnvironment(value: unknown): string {
  if (typeof value !== "string") return "development";
  return HEALTH_ENVIRONMENTS.get(value.trim().toLowerCase()) ?? "development";
}

export function sanitizeHealthRelease(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const release = value.trim();
  if (COMMIT_SHA_PATTERN.test(release)) return release.toLowerCase();
  const match = SEMVER_PATTERN.exec(release);
  if (match && !match[1]?.split(".").some((id) => /^0\d+$/.test(id))) return release;
  return undefined;
}

class HttpApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

function errorResponse(status: number, code: string, message: string): Response {
  return jsonResponse({ ok: false, error: { code, message } }, status);
}

function extractCodeFromMessage(message: string): string | undefined {
  const match = /\b([A-Z][A-Z0-9_]{2,})\b/.exec(message);
  return match?.[1];
}

export function statusForErrorCode(code: string): number {
  switch (code) {
    case "INVALID_DISPLAY_NAME":
    case "INVALID_ROOM_CODE":
    case "INVALID_JSON":
    case "INVALID_REQUEST":
    case "INVALID_ACTION":
    case "MATCH_PLAYER_BOUNDS_INVALID":
    case "MATCH_TIMESTAMP_INVALID":
    case "MATCH_AUTHORIZATION_INVALID":
    case "MATCH_PARTICIPATION_INVALID":
    case "PRESENCE_TIME_INVALID":
    case "ROOM_CAPACITY_INVALID":
      return 400;
    case "UNAUTHORIZED":
    case "GUEST_TOKEN_REQUIRED":
    case "GUEST_TOKEN_INVALID":
    case "GUEST_TOKEN_EXPIRED":
    case "GUEST_TOKEN_MISCONFIGURED":
    case "GUEST_CONTINUITY_REQUIRED":
    case "GUEST_CONTINUITY_INVALID":
      return 401;
    case "HOST_REQUIRED":
    case "NOT_A_ROOM_MEMBER":
    case "MATCH_PARTICIPANT_REQUIRED":
    case "SAME_ORIGIN_REQUIRED":
      return 403;
    case "ROOM_NOT_FOUND":
    case "GAME_NOT_FOUND":
      return 404;
    case "ROOM_NOT_OPEN":
    case "ROOM_FULL":
    case "ROOM_CLOSED":
    case "MATCH_ALREADY_ACTIVE":
    case "MATCH_NOT_ACTIVE":
    case "MATCH_ROOM_MISMATCH":
    case "NOT_ENOUGH_PRESENT_PLAYERS":
    case "NOT_ENOUGH_ELIGIBLE_PLAYERS":
    case "TOO_MANY_PRESENT_PLAYERS":
    case "TOO_MANY_ELIGIBLE_PLAYERS":
    case "ROOM_CODE_EXHAUSTED":
      return 409;
    case "ROOM_JOIN_RATE_LIMIT":
    case "ROOM_CREATION_RATE_LIMIT":
      return 429;
    case "GUEST_ISSUER_UNCONFIGURED":
    case "GUEST_ISSUER_UNAVAILABLE":
    case "BACKEND_UNCONFIGURED":
      return 503;
    default:
      return 500;
  }
}

function messageForErrorCode(code: string): string {
  switch (code) {
    case "INVALID_DISPLAY_NAME":
      return "Display name must be 1 to 24 visible characters.";
    case "INVALID_ROOM_CODE":
      return "Room code must be four valid Parlor room characters.";
    case "ROOM_NOT_FOUND":
      return "Room was not found.";
    case "ROOM_NOT_OPEN":
      return "Room is not open.";
    case "ROOM_FULL":
      return "Room is full.";
    case "ROOM_CLOSED":
      return "Room is already closed.";
    case "HOST_REQUIRED":
      return "Only the current room host can perform this action.";
    case "NOT_A_ROOM_MEMBER":
      return "Caller is not a member of this room.";
    case "MATCH_ALREADY_ACTIVE":
      return "A match is already active in this room.";
    case "MATCH_NOT_ACTIVE":
      return "Match is not active.";
    case "MATCH_PARTICIPANT_REQUIRED":
      return "Only participants in the active match can take this action.";
    case "NOT_ENOUGH_PRESENT_PLAYERS":
      return "At least two present players are required to start a match.";
    case "NOT_ENOUGH_ELIGIBLE_PLAYERS":
      return "Not enough eligible players to start a match.";
    case "ROOM_JOIN_RATE_LIMIT":
      return "Too many room join attempts; try again shortly.";
    case "ROOM_CREATION_RATE_LIMIT":
      return "Room creation limit reached for this player.";
    case "GUEST_TOKEN_REQUIRED":
      return "Provide a guest token in Authorization: Bearer <token> or guestToken.";
    case "GUEST_TOKEN_INVALID":
      return "Guest token is invalid.";
    case "GUEST_TOKEN_EXPIRED":
      return "Guest token has expired.";
    case "GAME_NOT_FOUND":
      return "Game state for this match was not found.";
    default:
      return `Operation failed (${code}).`;
  }
}

function mapParlorError(error: unknown): HttpApiError {
  if (error instanceof HttpApiError) return error;
  const data = isPlainObject(error) && isPlainObject(error["data"]) ? error["data"] : undefined;
  const rawCode =
    (typeof data?.["code"] === "string" ? data["code"] : undefined) ??
    (isPlainObject(error) && typeof error["code"] === "string" ? error["code"] : undefined);
  const message =
    error instanceof Error && error.message.length > 0 ? error.message : "Request failed.";
  const code = rawCode ?? extractCodeFromMessage(message) ?? "INTERNAL_ERROR";
  return new HttpApiError(statusForErrorCode(code), code, messageForErrorCode(code));
}

async function readJsonBody(
  request: Request,
  options: { readonly required: boolean },
): Promise<Record<string, unknown>> {
  const rawBytes = new Uint8Array(await request.arrayBuffer());
  if (rawBytes.byteLength === 0) {
    if (options.required) {
      throw new HttpApiError(400, "INVALID_REQUEST", "Request body must be a JSON object.");
    }
    return {};
  }
  if (rawBytes.byteLength > MAX_BODY_BYTES) {
    throw new HttpApiError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds 16 KiB limit.");
  }
  const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new HttpApiError(415, "JSON_REQUIRED", "Content-Type must be application/json.");
  }
  let parsed: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(rawBytes);
    parsed = JSON.parse(text);
  } catch {
    throw new HttpApiError(400, "INVALID_JSON", "Request body must be valid UTF-8 JSON.");
  }
  if (!isPlainObject(parsed)) {
    throw new HttpApiError(400, "INVALID_REQUEST", "Request body must be a JSON object.");
  }
  return parsed;
}

function extractGuestToken(request: Request, body?: Record<string, unknown>): string {
  const auth = request.headers.get("authorization");
  if (auth !== null) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    const token = match?.[1]?.trim();
    if (!token) {
      throw new HttpApiError(
        401,
        "GUEST_TOKEN_INVALID",
        "Authorization header must use Bearer <token>.",
      );
    }
    return token;
  }
  if (body && typeof body["guestToken"] === "string" && body["guestToken"].trim().length > 0) {
    return body["guestToken"].trim();
  }
  throw new HttpApiError(
    401,
    "GUEST_TOKEN_REQUIRED",
    "Provide a guest token in Authorization: Bearer <token> or guestToken.",
  );
}

function requireStringField(
  body: Record<string, unknown>,
  field: string,
  code = "INVALID_REQUEST",
): string {
  const value = body[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HttpApiError(400, code, `Field "${field}" must be a non-empty string.`);
  }
  return value;
}

function normalizeStartResult(
  started: string | { readonly matchId: string } | Extract<MatchEnvelope, { status: "active" }>,
): string {
  if (typeof started === "string") return started;
  if ("matchId" in started) return started.matchId;
  return started.id;
}

function buildRoutes(hasGuest: boolean, hasActions: boolean): readonly ParlorRouteDescriptor[] {
  return [
    {
      method: "GET",
      path: "/api/health",
      operationId: "getHealth",
      summary: "Check service health, environment, and release SHA or version.",
      auth: "none",
    },
    {
      method: "HEAD",
      path: "/api/health",
      operationId: "headHealth",
      summary: "Check service health headers without a response body.",
      auth: "none",
    },
    {
      method: "GET",
      path: "/openapi.json",
      operationId: "getOpenApiSpec",
      summary: "Fetch the OpenAPI 3.1.0 machine-readable API contract.",
      auth: "none",
    },
    {
      method: "GET",
      path: "/llms.txt",
      operationId: "getLlmsTxt",
      summary: "Fetch the plain-text agent discovery guide.",
      auth: "none",
    },
    ...(hasGuest
      ? [
          {
            method: "POST" as const,
            path: "/api/guest",
            operationId: "issueGuestCredential",
            summary: "Acquire or refresh an HMAC-SHA256 guest token.",
            auth: "none" as const,
          },
        ]
      : []),
    {
      method: "POST",
      path: "/api/rooms",
      operationId: "createRoom",
      summary: "Create a new open room and seat the calling player as host.",
      auth: "guest-bearer",
    },
    {
      method: "POST",
      path: "/api/rooms/join",
      operationId: "joinRoom",
      summary: "Join an open room by 4-character room code (idempotent on retry).",
      auth: "guest-bearer",
    },
    {
      method: "GET",
      path: "/api/rooms/{roomId}",
      operationId: "getRoomState",
      summary: "Read authenticated room, member, active match, and game state.",
      auth: "guest-bearer",
    },
    {
      method: "POST",
      path: "/api/rooms/{roomId}/heartbeat",
      operationId: "heartbeatRoom",
      summary: "Refresh caller presence and apply deterministic host self-healing.",
      auth: "guest-bearer",
    },
    {
      method: "POST",
      path: "/api/rooms/{roomId}/start",
      operationId: "startMatch",
      summary:
        "Start the next match cycle (refreshes caller presence atomically before selection).",
      auth: "guest-bearer",
    },
    ...(hasActions
      ? [
          {
            method: "POST" as const,
            path: "/api/rooms/{roomId}/actions",
            operationId: "performGameAction",
            summary: "Submit a game action for the active match.",
            auth: "guest-bearer" as const,
          },
        ]
      : []),
    {
      method: "POST",
      path: "/api/rooms/{roomId}/leave",
      operationId: "leaveRoom",
      summary: "Leave a room and trigger host migration or abandonment when required.",
      auth: "guest-bearer",
    },
    {
      method: "POST",
      path: "/api/rooms/{roomId}/close",
      operationId: "closeRoom",
      summary: "Close a room as host, abandoning any active match atomically.",
      auth: "guest-bearer",
    },
  ];
}

function buildOpenApiDocument(
  options: ParlorHeadlessApiOptions,
  hasGuest: boolean,
  hasActions: boolean,
  origin?: string,
): Record<string, unknown> {
  const serverUrl = origin ?? options.serverUrl ?? "http://127.0.0.1:3000";
  const bearerSecurity = [{ GuestBearer: [] }];

  const errorRef = { $ref: "#/components/schemas/ErrorResponse" };
  const errorResponseObj = (description: string) => ({
    description,
    content: { "application/json": { schema: errorRef } },
  });

  const roomIdParam = {
    name: "roomId",
    in: "path",
    required: true,
    description: "Parlor room identifier returned by createRoom or joinRoom.",
    schema: { type: "string", minLength: 1 },
  };

  const optionalTokenBody = {
    required: false,
    content: {
      "application/json": {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            guestToken: {
              type: "string",
              description: "Optional fallback when Authorization: Bearer is omitted.",
            },
          },
        },
      },
    },
  };

  const gameStateSchema = options.gameStateSchema ?? {
    type: ["object", "null"],
    description: "Optional game-specific public projection.",
  };

  const actionSchema = options.actionSchema ?? {
    type: "object",
    required: ["type"],
    properties: {
      type: { type: "string", minLength: 1 },
      matchId: { type: "string", minLength: 1 },
    },
  };

  const actionResultSchema = options.actionResultSchema ?? {
    type: "object",
    required: ["ok", "room"],
    properties: {
      ok: { const: true },
      result: {},
      room: { $ref: "#/components/schemas/RoomState" },
      game: { $ref: "#/components/schemas/GameState" },
    },
  };

  const paths: Record<string, unknown> = {
    "/api/health": {
      get: {
        operationId: "getHealth",
        summary: "Service health, environment, and release SHA or semver.",
        responses: {
          "200": {
            description: "Service is healthy.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/HealthResponse" },
              },
            },
          },
        },
      },
      head: {
        operationId: "headHealth",
        summary: "Uncached health headers without a body.",
        responses: {
          "200": { description: "Service is healthy." },
        },
      },
    },
    "/openapi.json": {
      get: {
        operationId: "getOpenApiSpec",
        summary: "OpenAPI 3.1.0 specification for this Parlor headless API.",
        responses: {
          "200": {
            description: "Valid OpenAPI 3.1.0 JSON document.",
            content: {
              "application/json": { schema: { type: "object" } },
            },
          },
        },
      },
    },
    "/llms.txt": {
      get: {
        operationId: "getLlmsTxt",
        summary: "Agent discovery guide in plain text.",
        responses: {
          "200": {
            description: "Plain-text guide for autonomous agents and native clients.",
            content: {
              "text/plain": { schema: { type: "string" } },
            },
          },
        },
      },
    },
  };

  const guestSpec = options.guestSpec;
  const guestResponseHeaders = guestSpec?.responseHeaders;
  const hasGuestErrorSchema = guestSpec?.errorSchema !== undefined;

  if (hasGuest) {
    const guestParameters: Array<Record<string, unknown>> = [];
    if (guestSpec?.requireOriginHeader) {
      guestParameters.push({
        name: "Origin",
        in: "header",
        required: true,
        description:
          guestSpec.originDescription ??
          "Required exact-match application origin (PARLOR_APP_ORIGIN). Missing or mismatched Origin returns 403 SAME_ORIGIN_REQUIRED.",
        schema: {
          type: "string",
          format: "uri",
          example: guestSpec.originExample ?? serverUrl,
        },
      });
    }
    if (guestSpec?.continuityCookie) {
      const cookie = guestSpec.continuityCookie;
      guestParameters.push({
        name: cookie.name,
        in: "cookie",
        required: false,
        description:
          cookie.description ??
          `Signed HttpOnly continuity cookie (${cookie.name}). Returned via Set-Cookie on 200; required when mode is "refresh" or when token is supplied, and optional on "acquire" to preserve the same guest identity.`,
        schema: {
          type: "string",
          minLength: 1,
          ...(cookie.maxLength === undefined ? {} : { maxLength: cookie.maxLength }),
        },
      });
    }

    const okHeaders: Record<string, unknown> = {
      ...guestResponseHeaders,
      ...(guestSpec?.continuityCookie
        ? {
            "Set-Cookie": {
              description:
                guestSpec.continuityCookie.setCookieDescription ??
                `Sets the signed HttpOnly SameSite=Lax Path=/ continuity cookie (${guestSpec.continuityCookie.name}) for guest identity renewal.`,
              schema: { type: "string", minLength: 1 },
            },
          }
        : {}),
    };

    const guestResponses: Record<string, unknown> = {
      "200": {
        description: "Issued guest credential.",
        ...(Object.keys(okHeaders).length > 0 ? { headers: okHeaders } : {}),
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/GuestTokenResponse" },
          },
        },
      },
    };

    if (guestSpec?.errorResponses) {
      const baseErrorRef = hasGuestErrorSchema
        ? { $ref: "#/components/schemas/GuestErrorResponse" }
        : errorRef;
      for (const [statusCode, spec] of Object.entries(guestSpec.errorResponses)) {
        const schema =
          spec.codes && spec.codes.length > 0 && hasGuestErrorSchema
            ? {
                allOf: [
                  baseErrorRef,
                  {
                    type: "object",
                    properties: {
                      code: { enum: [...spec.codes] },
                    },
                  },
                ],
              }
            : baseErrorRef;
        guestResponses[statusCode] = {
          description: spec.description,
          ...(guestResponseHeaders && Object.keys(guestResponseHeaders).length > 0
            ? { headers: guestResponseHeaders }
            : {}),
          content: {
            "application/json": {
              schema,
            },
          },
        };
      }
    } else {
      guestResponses["400"] = errorResponseObj("Malformed guest credential request.");
      guestResponses["401"] = errorResponseObj("Missing or invalid continuity credential.");
      guestResponses["403"] = errorResponseObj("Same-origin check failed.");
      guestResponses["415"] = errorResponseObj("JSON Content-Type required.");
    }

    paths["/api/guest"] = {
      post: {
        operationId: "issueGuestCredential",
        summary: "Acquire or refresh an HMAC-SHA256 guest token.",
        ...(guestSpec?.description ? { description: guestSpec.description } : {}),
        ...(guestParameters.length > 0 ? { parameters: guestParameters } : {}),
        ...(guestSpec?.continuityCookie ? { security: [{}, { GuestContinuityCookie: [] }] } : {}),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/GuestTokenRequest" },
            },
          },
        },
        responses: guestResponses,
      },
    };
  }

  paths["/api/rooms"] = {
    post: {
      operationId: "createRoom",
      summary: "Create a new open room and seat the calling player as host.",
      security: bearerSecurity,
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/CreateRoomRequest" },
          },
        },
      },
      responses: {
        "201": {
          description: "Open room created.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateRoomResponse" },
            },
          },
        },
        "400": errorResponseObj("Invalid display name or request body."),
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "429": errorResponseObj("Room creation rate limit reached."),
      },
    },
  };

  paths["/api/rooms/join"] = {
    post: {
      operationId: "joinRoom",
      summary: "Join an open room by 4-character room code (idempotent on retry).",
      security: bearerSecurity,
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/JoinRoomRequest" },
          },
        },
      },
      responses: {
        "200": {
          description: "Joined room (or returned existing seat on idempotent retry).",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/JoinRoomResponse" },
            },
          },
        },
        "400": errorResponseObj("Invalid room code or display name."),
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "409": errorResponseObj("Room is closed, not open, or full."),
        "429": errorResponseObj("Room join rate limit reached."),
      },
    },
  };

  paths["/api/rooms/{roomId}"] = {
    get: {
      operationId: "getRoomState",
      summary: "Read authenticated room, member, active match, and game state.",
      security: bearerSecurity,
      parameters: [roomIdParam],
      responses: {
        "200": {
          description: "Current room and game projection.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RoomStateEnvelope" },
            },
          },
        },
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "403": errorResponseObj("Caller is not a member of the room."),
        "404": errorResponseObj("Room not found."),
      },
    },
  };

  paths["/api/rooms/{roomId}/heartbeat"] = {
    post: {
      operationId: "heartbeatRoom",
      summary: "Refresh caller presence and apply deterministic host self-healing.",
      security: bearerSecurity,
      parameters: [roomIdParam],
      requestBody: optionalTokenBody,
      responses: {
        "200": {
          description: "Presence recorded.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/HeartbeatResponse" },
            },
          },
        },
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "403": errorResponseObj("Caller is not a member of the room."),
        "409": errorResponseObj("Room is not open."),
      },
    },
  };

  paths["/api/rooms/{roomId}/start"] = {
    post: {
      operationId: "startMatch",
      summary:
        "Start the next match cycle. Atomically refreshes the calling host's presence before participant selection so active hosts never self-exclude.",
      security: bearerSecurity,
      parameters: [roomIdParam],
      requestBody: optionalTokenBody,
      responses: {
        "201": {
          description: "Match started.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/StartMatchResponse" },
            },
          },
        },
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "403": errorResponseObj("Caller is not the host or room member."),
        "409": errorResponseObj(
          "Room not open, match already active, or not enough present players.",
        ),
      },
    },
  };

  if (hasActions) {
    paths["/api/rooms/{roomId}/actions"] = {
      post: {
        operationId: "performGameAction",
        summary: options.actionSummary ?? "Submit a game action for the active match.",
        security: bearerSecurity,
        parameters: [roomIdParam],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/GameActionRequest" },
              ...(options.actionExample === undefined ? {} : { example: options.actionExample }),
            },
          },
        },
        responses: {
          "200": {
            description: "Action accepted.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GameActionResponse" },
              },
            },
          },
          "400": errorResponseObj("Invalid action payload."),
          "401": errorResponseObj("Missing, expired, or invalid guest token."),
          "403": errorResponseObj("Caller is not an active match participant or room member."),
          "404": errorResponseObj("Room or match game record not found."),
          "409": errorResponseObj("Match is not active."),
        },
      },
    };
  }

  paths["/api/rooms/{roomId}/leave"] = {
    post: {
      operationId: "leaveRoom",
      summary: "Leave a room and migrate hosting or abandon empty matches deterministically.",
      security: bearerSecurity,
      parameters: [roomIdParam],
      requestBody: optionalTokenBody,
      responses: {
        "200": {
          description: "Caller left the room.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RoomMutationAck" },
            },
          },
        },
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "403": errorResponseObj("Caller is not a member of the room."),
        "404": errorResponseObj("Room not found."),
      },
    },
  };

  paths["/api/rooms/{roomId}/close"] = {
    post: {
      operationId: "closeRoom",
      summary: "Close a room as host, abandoning any active match atomically.",
      security: bearerSecurity,
      parameters: [roomIdParam],
      requestBody: optionalTokenBody,
      responses: {
        "200": {
          description: "Room closed.",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RoomMutationAck" },
            },
          },
        },
        "401": errorResponseObj("Missing, expired, or invalid guest token."),
        "403": errorResponseObj("Only the host can close the room."),
        "404": errorResponseObj("Room not found."),
        "409": errorResponseObj("Room is already closed."),
      },
    },
  };

  return {
    openapi: "3.1.0",
    info: {
      title: options.title,
      version: options.version,
      description: options.description,
      license: { name: "MIT", identifier: "MIT" },
    },
    servers: [{ url: serverUrl }],
    paths,
    components: {
      securitySchemes: {
        GuestBearer: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "Parlor HMAC-SHA256 guest token",
          description:
            "Signed guest token issued by POST /api/guest. Pass as `Authorization: Bearer <token>`.",
        },
        ...(guestSpec?.continuityCookie
          ? {
              GuestContinuityCookie: {
                type: "apiKey",
                in: "cookie",
                name: guestSpec.continuityCookie.name,
                description:
                  guestSpec.continuityCookie.description ??
                  `Signed HttpOnly continuity cookie set by POST /api/guest. Required on mode="refresh" or whenever token is provided; optional on mode="acquire" to preserve the same guest identity.`,
              },
            }
          : {}),
      },
      schemas: {
        HealthResponse: {
          type: "object",
          required: ["status", "service", "environment", "release"],
          additionalProperties: false,
          properties: {
            status: { const: "ok" },
            service: { type: "string", minLength: 1 },
            environment: {
              enum: ["production", "preview", "staging", "development", "test", "local"],
            },
            release: { type: "string", minLength: 1 },
          },
        },
        ErrorResponse: {
          type: "object",
          required: ["ok", "error"],
          additionalProperties: false,
          properties: {
            ok: { const: false },
            error: {
              type: "object",
              required: ["code", "message"],
              additionalProperties: false,
              properties: {
                code: { type: "string", minLength: 1 },
                message: { type: "string", minLength: 1 },
              },
            },
          },
        },
        ...(guestSpec?.errorSchema ? { GuestErrorResponse: guestSpec.errorSchema } : {}),
        GuestTokenRequest: guestSpec?.requestSchema ?? {
          type: "object",
          required: ["mode"],
          additionalProperties: false,
          properties: {
            mode: { enum: ["acquire", "refresh"] },
            token: { type: "string", minLength: 1 },
          },
        },
        GuestTokenResponse: guestSpec?.responseSchema ?? {
          type: "object",
          required: ["token", "expiresAt"],
          properties: {
            token: { type: "string", minLength: 1 },
            expiresAt: { type: "integer", minimum: 0 },
            guestId: { type: "string", minLength: 1 },
          },
        },
        CreateRoomRequest: {
          type: "object",
          required: ["displayName"],
          additionalProperties: false,
          properties: {
            displayName: { type: "string", minLength: 1, maxLength: 64 },
            guestToken: { type: "string", minLength: 1 },
          },
        },
        CreateRoomResponse: {
          type: "object",
          required: ["roomId", "playerId", "code", "seatIndex", "eligibleFromCycle"],
          additionalProperties: false,
          properties: {
            roomId: { type: "string", minLength: 1 },
            playerId: { type: "string", minLength: 1 },
            code: { type: "string", pattern: "^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$" },
            seatIndex: { type: "integer", minimum: 0, maximum: 11 },
            eligibleFromCycle: { type: "integer", minimum: 1 },
          },
        },
        JoinRoomRequest: {
          type: "object",
          required: ["code", "displayName"],
          additionalProperties: false,
          properties: {
            code: { type: "string", minLength: 4, maxLength: 16 },
            displayName: { type: "string", minLength: 1, maxLength: 64 },
            guestToken: { type: "string", minLength: 1 },
          },
        },
        JoinRoomResponse: {
          type: "object",
          required: ["ok", "roomId", "playerId", "code", "seatIndex", "eligibleFromCycle"],
          additionalProperties: false,
          properties: {
            ok: { const: true },
            roomId: { type: "string", minLength: 1 },
            playerId: { type: "string", minLength: 1 },
            code: { type: "string", pattern: "^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$" },
            seatIndex: { type: "integer", minimum: 0, maximum: 11 },
            eligibleFromCycle: { type: "integer", minimum: 1 },
          },
        },
        RoomSummary: {
          type: "object",
          required: ["id", "code", "hostPlayerId", "createdAt"],
          additionalProperties: false,
          properties: {
            id: { type: "string", minLength: 1 },
            code: { type: "string", pattern: "^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$" },
            hostPlayerId: { type: "string", minLength: 1 },
            createdAt: { type: "integer", minimum: 0 },
            closedAt: { type: "integer", minimum: 0 },
          },
        },
        RoomMember: {
          type: "object",
          required: [
            "playerId",
            "displayName",
            "seatIndex",
            "joinedAt",
            "eligibleFromCycle",
            "isHost",
          ],
          additionalProperties: false,
          properties: {
            playerId: { type: "string", minLength: 1 },
            displayName: { type: "string", minLength: 1 },
            seatIndex: { type: "integer", minimum: 0, maximum: 11 },
            joinedAt: { type: "integer", minimum: 0 },
            eligibleFromCycle: { type: "integer", minimum: 1 },
            lastSeenAt: { type: "integer", minimum: 0 },
            isHost: { type: "boolean" },
          },
        },
        ActiveMatch: {
          type: "object",
          required: ["id", "roomId", "cycle", "status", "startedAt", "participantIds"],
          additionalProperties: false,
          properties: {
            id: { type: "string", minLength: 1 },
            roomId: { type: "string", minLength: 1 },
            cycle: { type: "integer", minimum: 1 },
            status: { const: "active" },
            startedAt: { type: "integer", minimum: 0 },
            hardDeadline: { type: "boolean" },
            participantIds: {
              type: "array",
              items: { type: "string", minLength: 1 },
            },
          },
        },
        RoomState: {
          type: "object",
          required: ["viewerPlayerId", "room", "members", "activeMatch"],
          additionalProperties: false,
          properties: {
            viewerPlayerId: { type: "string", minLength: 1 },
            room: { $ref: "#/components/schemas/RoomSummary" },
            members: {
              type: "array",
              items: { $ref: "#/components/schemas/RoomMember" },
            },
            activeMatch: {
              oneOf: [{ $ref: "#/components/schemas/ActiveMatch" }, { type: "null" }],
            },
          },
        },
        GameState: gameStateSchema,
        RoomStateEnvelope: {
          type: "object",
          required: ["viewerPlayerId", "room", "members", "activeMatch"],
          additionalProperties: false,
          properties: {
            viewerPlayerId: { type: "string", minLength: 1 },
            room: { $ref: "#/components/schemas/RoomSummary" },
            members: {
              type: "array",
              items: { $ref: "#/components/schemas/RoomMember" },
            },
            activeMatch: {
              oneOf: [{ $ref: "#/components/schemas/ActiveMatch" }, { type: "null" }],
            },
            game: { $ref: "#/components/schemas/GameState" },
          },
        },
        HeartbeatResponse: {
          type: "object",
          required: ["roomId", "playerId", "hostPlayerId", "isHost", "lastSeenAt"],
          additionalProperties: false,
          properties: {
            roomId: { type: "string", minLength: 1 },
            playerId: { type: "string", minLength: 1 },
            hostPlayerId: { type: "string", minLength: 1 },
            isHost: { type: "boolean" },
            lastSeenAt: { type: "integer", minimum: 0 },
          },
        },
        StartMatchResponse: {
          type: "object",
          required: ["matchId", "room", "activeMatch"],
          additionalProperties: false,
          properties: {
            matchId: { type: "string", minLength: 1 },
            room: { $ref: "#/components/schemas/RoomState" },
            activeMatch: {
              oneOf: [{ $ref: "#/components/schemas/ActiveMatch" }, { type: "null" }],
            },
            game: { $ref: "#/components/schemas/GameState" },
          },
        },
        GameActionRequest: actionSchema,
        GameActionResponse: actionResultSchema,
        RoomMutationAck: {
          type: "object",
          required: ["ok", "roomId"],
          additionalProperties: false,
          properties: {
            ok: { const: true },
            roomId: { type: "string", minLength: 1 },
          },
        },
      },
    },
  };
}

function buildLlmsTxt(
  options: ParlorHeadlessApiOptions,
  routes: readonly ParlorRouteDescriptor[],
  origin?: string,
): string {
  const base = (origin ?? options.serverUrl ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
  const lines = [
    `# ${options.title}`,
    "",
    `> ${options.description}`,
    "",
    "## Discovery",
    "",
    `- OpenAPI 3.1.0: ${base}/openapi.json`,
    `- Health: ${base}/api/health`,
    "",
    "## Authentication",
    "",
    options.guestSpec?.requireOriginHeader
      ? `- Acquire a signed guest token via \`POST /api/guest\` with \`Content-Type: application/json\`, \`Origin: ${options.guestSpec.originExample ?? base}\`, and \`{"mode":"acquire"}\`.`
      : '- Acquire a signed guest token via `POST /api/guest` with `{"mode":"acquire"}`.',
    ...(options.guestSpec?.continuityCookie
      ? [
          `- Persist the \`Set-Cookie\` continuity cookie (\`${options.guestSpec.continuityCookie.name}\`${options.guestSpec.continuityCookie.productionName && options.guestSpec.continuityCookie.productionName !== options.guestSpec.continuityCookie.name ? `, or \`${options.guestSpec.continuityCookie.productionName}\` in production` : ""}) and send it in \`Cookie\` when calling \`POST /api/guest\` with \`{"mode":"refresh"}\` or supplying \`token\`, or on \`acquire\` to keep the same guest identity.`,
        ]
      : []),
    "- Pass the token on every room/match call via `Authorization: Bearer <token>` (or `guestToken` in JSON POST bodies).",
    "- Optional-body POST routes (`heartbeat`, `start`, `leave`, `close`) accept an empty body.",
    "",
    "## Endpoints",
    "",
    ...routes.map(
      (route) =>
        `- \`${route.method} ${route.path}\` (${route.auth === "none" ? "public" : "Bearer guest token"}): ${route.summary}`,
    ),
    "",
    "## Standard multiplayer loop",
    "",
    "1. Each player acquires a guest token (`POST /api/guest`).",
    "2. Host creates a room (`POST /api/rooms` with `{ displayName }`) and shares the 4-character `code`.",
    "3. Guests join with `POST /api/rooms/join` (`{ code, displayName }`). Retries keep the same seat.",
    "4. Players refresh presence with `POST /api/rooms/{roomId}/heartbeat` and inspect state with `GET /api/rooms/{roomId}`.",
    "5. Host starts a match with `POST /api/rooms/{roomId}/start` (atomically refreshes host presence before selecting present players).",
    ...(options.backend.performAction
      ? [
          `6. Active participants submit actions via \`POST /api/rooms/{roomId}/actions\`${options.actionExample ? ` (e.g. \`${JSON.stringify(options.actionExample)}\`)` : ""}.`,
          "7. Start a rematch with `POST /api/rooms/{roomId}/start`, leave with `POST /api/rooms/{roomId}/leave`, or close with `POST /api/rooms/{roomId}/close`.",
        ]
      : [
          "6. Start a rematch with `POST /api/rooms/{roomId}/start`, leave with `POST /api/rooms/{roomId}/leave`, or close with `POST /api/rooms/{roomId}/close`.",
        ]),
    ...(options.notes && options.notes.length > 0 ? ["", "## Notes", "", ...options.notes] : []),
    "",
  ];
  return lines.join("\n");
}

/**
 * Create a deterministic, Web Fetch Headless-by-Default HTTP API for a Parlor
 * room/match backend, with zero-drift OpenAPI 3.1.0 and `/llms.txt` endpoints.
 */
export function createParlorHeadlessApi(options: ParlorHeadlessApiOptions): ParlorHeadlessApi {
  const hasGuest =
    options.backend.handleGuestRequest !== undefined || options.backend.issueGuest !== undefined;
  const hasActions = options.backend.performAction !== undefined;
  const routes = buildRoutes(hasGuest, hasActions);

  const healthPayload = () => {
    const env = options.env ?? {};
    return {
      status: "ok" as const,
      service: options.service,
      environment: sanitizeHealthEnvironment(env.APP_ENV ?? env.ENVIRONMENT),
      release:
        sanitizeHealthRelease(env.RELEASE) ??
        sanitizeHealthRelease(env.GITHUB_SHA) ??
        sanitizeHealthRelease(env.CF_VERSION_METADATA?.tag) ??
        sanitizeHealthRelease(options.version) ??
        "unknown",
    };
  };

  const openApiSpec = (origin?: string) =>
    buildOpenApiDocument(options, hasGuest, hasActions, origin);

  const llmsTxt = (origin?: string) => buildLlmsTxt(options, routes, origin);

  const fetch = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    const method = request.method.toUpperCase();

    try {
      if (path === "/api/health") {
        if (method !== "GET" && method !== "HEAD") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "GET, HEAD" },
          });
        }
        const response = jsonResponse(healthPayload(), 200);
        return method === "HEAD" ? new Response(null, response) : response;
      }

      if (path === "/openapi.json") {
        if (method !== "GET" && method !== "HEAD") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "GET, HEAD" },
          });
        }
        const response = jsonResponse(openApiSpec(url.origin), 200);
        return method === "HEAD" ? new Response(null, response) : response;
      }

      if (path === "/llms.txt") {
        if (method !== "GET" && method !== "HEAD") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "GET, HEAD" },
          });
        }
        const response = new Response(llmsTxt(url.origin), {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            ...NO_STORE_HEADERS,
          },
        });
        return method === "HEAD" ? new Response(null, response) : response;
      }

      if (path === "/api/guest" && hasGuest) {
        if (method !== "POST") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "POST" },
          });
        }
        if (options.backend.handleGuestRequest) {
          return await options.backend.handleGuestRequest(request);
        }
        if (!options.backend.issueGuest) {
          return errorResponse(404, "NOT_FOUND", "Guest issuer is not enabled on this server.");
        }
        const rawRequest = request.clone();
        const body = await readJsonBody(request, { required: true });
        const mode = body["mode"];
        if (mode !== "acquire" && mode !== "refresh") {
          throw new HttpApiError(
            400,
            "INVALID_REQUEST",
            'Field "mode" must be "acquire" or "refresh".',
          );
        }
        const token = body["token"];
        if (token !== undefined && (typeof token !== "string" || token.length === 0)) {
          throw new HttpApiError(
            400,
            "INVALID_REQUEST",
            'Field "token" must be a non-empty string.',
          );
        }
        const issued = await options.backend.issueGuest({
          request: rawRequest,
          mode,
          ...(token === undefined ? {} : { token }),
        });
        return issued instanceof Response ? issued : jsonResponse(issued, 200);
      }

      if (path === "/api/rooms") {
        if (method !== "POST") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "POST" },
          });
        }
        const body = await readJsonBody(request, { required: true });
        const guestToken = extractGuestToken(request, body);
        const displayName = requireStringField(body, "displayName", "INVALID_DISPLAY_NAME");
        const created = await options.backend.createRoom({ displayName, guestToken });
        return jsonResponse(created, 201);
      }

      if (path === "/api/rooms/join") {
        if (method !== "POST") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "POST" },
          });
        }
        const body = await readJsonBody(request, { required: true });
        const guestToken = extractGuestToken(request, body);
        const code = requireStringField(body, "code", "INVALID_ROOM_CODE");
        const displayName = requireStringField(body, "displayName", "INVALID_DISPLAY_NAME");
        const joined = await options.backend.joinRoom({ code, displayName, guestToken });
        if (!joined.ok) {
          throw new HttpApiError(
            statusForErrorCode(joined.code),
            joined.code,
            messageForErrorCode(joined.code),
          );
        }
        return jsonResponse(joined, 200);
      }

      const roomMatch = /^\/api\/rooms\/([^/]+)(?:\/(heartbeat|start|actions|leave|close))?$/.exec(
        path,
      );
      if (roomMatch) {
        const rawRoomId = roomMatch[1];
        const subroute = roomMatch[2];
        if (!rawRoomId) {
          return errorResponse(404, "NOT_FOUND", "Route not found.");
        }
        let roomId: string;
        try {
          roomId = decodeURIComponent(rawRoomId);
        } catch {
          return errorResponse(400, "INVALID_REQUEST", "Invalid roomId encoding.");
        }

        if (subroute === undefined) {
          if (method !== "GET") {
            return new Response(null, {
              status: 405,
              headers: { ...NO_STORE_HEADERS, Allow: "GET" },
            });
          }
          const guestToken = extractGuestToken(request);
          const state = await options.backend.getRoomState({ roomId, guestToken });
          const game = options.backend.getGameState
            ? await options.backend.getGameState({ roomId, guestToken })
            : undefined;
          return jsonResponse(game === undefined ? state : { ...state, game }, 200);
        }

        if (method !== "POST") {
          return new Response(null, {
            status: 405,
            headers: { ...NO_STORE_HEADERS, Allow: "POST" },
          });
        }

        if (subroute === "heartbeat") {
          const body = await readJsonBody(request, { required: false });
          const guestToken = extractGuestToken(request, body);
          const result = await options.backend.heartbeat({ roomId, guestToken });
          return jsonResponse(result, 200);
        }

        if (subroute === "start") {
          const body = await readJsonBody(request, { required: false });
          const guestToken = extractGuestToken(request, body);
          const started = await options.backend.startMatch({ roomId, guestToken });
          const matchId = normalizeStartResult(started);
          const room = await options.backend.getRoomState({ roomId, guestToken });
          const game = options.backend.getGameState
            ? await options.backend.getGameState({ roomId, guestToken })
            : undefined;
          return jsonResponse(
            {
              matchId,
              room,
              activeMatch: room.activeMatch,
              ...(game === undefined ? {} : { game }),
            },
            201,
          );
        }

        if (subroute === "actions") {
          if (!options.backend.performAction) {
            return errorResponse(404, "NOT_FOUND", "Game actions are not enabled on this server.");
          }
          const body = await readJsonBody(request, { required: true });
          const guestToken = extractGuestToken(request, body);
          const action: Record<string, unknown> = { ...body };
          delete action["guestToken"];
          const result = await options.backend.performAction({ roomId, guestToken, action });
          const room = await options.backend.getRoomState({ roomId, guestToken });
          const game = options.backend.getGameState
            ? await options.backend.getGameState({ roomId, guestToken })
            : undefined;
          return jsonResponse(
            {
              ok: true,
              ...(result === undefined ? {} : { result }),
              room,
              ...(game === undefined ? {} : { game }),
            },
            200,
          );
        }

        if (subroute === "leave") {
          const body = await readJsonBody(request, { required: false });
          const guestToken = extractGuestToken(request, body);
          await options.backend.leaveRoom({ roomId, guestToken });
          return jsonResponse({ ok: true, roomId }, 200);
        }

        if (subroute === "close") {
          const body = await readJsonBody(request, { required: false });
          const guestToken = extractGuestToken(request, body);
          await options.backend.closeRoom({ roomId, guestToken });
          return jsonResponse({ ok: true, roomId }, 200);
        }
      }

      return errorResponse(404, "NOT_FOUND", "Route not found.");
    } catch (error) {
      const mapped = mapParlorError(error);
      return errorResponse(mapped.status, mapped.code, mapped.message);
    }
  };

  return {
    routes,
    openApiSpec,
    llmsTxt,
    healthPayload,
    fetch,
  };
}

export type { PlayerId, RoomId };
