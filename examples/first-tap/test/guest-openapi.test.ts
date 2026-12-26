import { randomBytes } from "node:crypto";
import { verifyGuestToken } from "@parlor/auth/server";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { POST as postGuest } from "../app/api/guest/route";
import { createFirstTapHeadlessApi } from "../app/headless-api";
import { GET as getLlmsTxt } from "../app/llms.txt/route";
import { GET as getOpenApi } from "../app/openapi.json/route";

type JsonSchema = Record<string, unknown>;

const ENV_KEYS = [
  "PARLOR_GUEST_TOKEN_KEYS",
  "PARLOR_GUEST_TOKEN_AUDIENCE",
  "PARLOR_CONTINUITY_SECRET",
  "PARLOR_APP_ORIGIN",
  "NODE_ENV",
] as const;

const savedEnv = new Map<string, string | undefined>();
for (const key of ENV_KEYS) {
  savedEnv.set(key, process.env[key]);
}

afterEach(() => {
  for (const key of ENV_KEYS) {
    const prev = savedEnv.get(key);
    if (prev === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = prev;
    }
  }
});

function configureGuestEnv(options?: { origin?: string; nodeEnv?: string }) {
  const tokenSecret = randomBytes(32);
  const cookieSecret = randomBytes(32);
  const keyId = "first-tap-test-v1";
  const origin = options?.origin ?? "http://localhost:3000";
  process.env["PARLOR_GUEST_TOKEN_KEYS"] = JSON.stringify({
    activeKeyId: keyId,
    keys: { [keyId]: tokenSecret.toString("base64url") },
  });
  process.env["PARLOR_GUEST_TOKEN_AUDIENCE"] = "first-tap";
  process.env["PARLOR_CONTINUITY_SECRET"] = cookieSecret.toString("base64url");
  process.env["PARLOR_APP_ORIGIN"] = origin;
  if (options?.nodeEnv !== undefined) {
    process.env["NODE_ENV"] = options.nodeEnv;
  } else {
    process.env["NODE_ENV"] = "test";
  }
  return { keyId, tokenSecret, origin };
}

function collectRefs(node: unknown, out: string[] = []): string[] {
  if (node === null || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === "$ref" && typeof v === "string") out.push(v);
    else collectRefs(v, out);
  }
  return out;
}

function resolveRef(doc: Record<string, unknown>, ref: string): JsonSchema {
  if (!ref.startsWith("#/")) {
    throw new Error(`Unsupported $ref: ${ref}`);
  }
  let cursor: unknown = doc;
  for (const part of ref.slice(2).split("/")) {
    if (cursor === null || typeof cursor !== "object" || !(part in cursor)) {
      throw new Error(`Unresolved $ref: ${ref}`);
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  if (cursor === null || typeof cursor !== "object" || Array.isArray(cursor)) {
    throw new Error(`$ref did not resolve to a schema object: ${ref}`);
  }
  return cursor as JsonSchema;
}

function validateSchema(
  doc: Record<string, unknown>,
  schema: JsonSchema,
  value: unknown,
  path = "$",
): string[] {
  if (typeof schema["$ref"] === "string") {
    return validateSchema(doc, resolveRef(doc, schema["$ref"]), value, path);
  }
  if (Array.isArray(schema["allOf"])) {
    const errors: string[] = [];
    for (const sub of schema["allOf"]) {
      errors.push(...validateSchema(doc, sub as JsonSchema, value, path));
    }
    if (errors.length > 0) return errors;
  }
  if (Array.isArray(schema["oneOf"])) {
    const matches = (schema["oneOf"] as JsonSchema[]).filter(
      (sub) => validateSchema(doc, sub, value, path).length === 0,
    );
    return matches.length === 1
      ? []
      : [
          `${path}: expected value to match exactly one schema in oneOf (matched ${matches.length})`,
        ];
  }
  if ("const" in schema && value !== schema["const"]) {
    return [
      `${path}: expected const ${JSON.stringify(schema["const"])}, got ${JSON.stringify(value)}`,
    ];
  }
  if (Array.isArray(schema["enum"]) && !schema["enum"].includes(value)) {
    return [
      `${path}: expected one of ${JSON.stringify(schema["enum"])}, got ${JSON.stringify(value)}`,
    ];
  }
  const expectedType = schema["type"];
  if (expectedType !== undefined) {
    const types = Array.isArray(expectedType) ? expectedType : [expectedType];
    const matchesType = types.some((t) => {
      if (t === "null") return value === null;
      if (t === "array") return Array.isArray(value);
      if (t === "object")
        return value !== null && typeof value === "object" && !Array.isArray(value);
      if (t === "integer") return typeof value === "number" && Number.isInteger(value);
      return typeof value === t;
    });
    if (!matchesType) {
      return [`${path}: expected type ${JSON.stringify(expectedType)}, got ${typeof value}`];
    }
  }
  if (typeof value === "string") {
    if (typeof schema["pattern"] === "string" && !new RegExp(schema["pattern"]).test(value)) {
      return [`${path}: string does not match pattern ${schema["pattern"]}`];
    }
    if (typeof schema["minLength"] === "number" && value.length < schema["minLength"]) {
      return [`${path}: string shorter than minLength ${schema["minLength"]}`];
    }
    if (typeof schema["maxLength"] === "number" && value.length > schema["maxLength"]) {
      return [`${path}: string longer than maxLength ${schema["maxLength"]}`];
    }
  }
  if (typeof value === "number") {
    if (typeof schema["minimum"] === "number" && value < schema["minimum"]) {
      return [`${path}: number below minimum ${schema["minimum"]}`];
    }
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const errors: string[] = [];
    if (Array.isArray(schema["required"])) {
      for (const reqKey of schema["required"]) {
        if (typeof reqKey === "string" && !(reqKey in obj)) {
          errors.push(`${path}: missing required key "${reqKey}"`);
        }
      }
    }
    const props = (schema["properties"] ?? {}) as Record<string, JsonSchema>;
    if (schema["additionalProperties"] === false) {
      for (const k of Object.keys(obj)) {
        if (!(k in props)) {
          errors.push(`${path}: unexpected additional property "${k}"`);
        }
      }
    }
    for (const [k, propSchema] of Object.entries(props)) {
      if (k in obj) {
        errors.push(...validateSchema(doc, propSchema, obj[k], `${path}.${k}`));
      }
    }
    return errors;
  }
  return [];
}

function getGuestResponseSchema(spec: Record<string, unknown>, status: number): JsonSchema {
  const paths = spec["paths"] as Record<string, Record<string, unknown>>;
  const guestPost = paths["/api/guest"]?.["post"] as Record<string, unknown>;
  const responses = guestPost["responses"] as Record<string, Record<string, unknown>>;
  const responseDef = responses[String(status)];
  if (!responseDef) {
    throw new Error(`OpenAPI spec does not define status ${status} for POST /api/guest`);
  }
  const content = responseDef["content"] as Record<string, Record<string, unknown>>;
  return content["application/json"]?.["schema"] as JsonSchema;
}

function extractCookiePair(setCookieHeader: string | null, expectedName: string): string {
  expect(setCookieHeader).toBeTruthy();
  const pair = (setCookieHeader ?? "").split(";", 1)[0]?.trim() ?? "";
  expect(pair.startsWith(`${expectedName}=`)).toBe(true);
  return pair;
}

describe("First Tap /openapi.json and /llms.txt vs real POST /api/guest route", () => {
  it("documents the required Origin header, renewal cookie, and actual guest errors, and succeeds when followed verbatim", async () => {
    const { keyId, tokenSecret } = configureGuestEnv({
      origin: "http://localhost:3000",
      nodeEnv: "test",
    });

    // 1. Fetch live OpenAPI 3.1.0 spec from the real First Tap route handler.
    const specRes = await getOpenApi(new Request("http://localhost:3000/openapi.json"));
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as Record<string, unknown>;
    expect(spec["openapi"]).toBe("3.1.0");

    // Every $ref in the spec resolves cleanly.
    const refs = collectRefs(spec);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(() => resolveRef(spec, ref)).not.toThrow();
    }

    const paths = spec["paths"] as Record<string, Record<string, unknown>>;
    const guestPost = paths["/api/guest"]?.["post"] as {
      parameters: Array<{
        name: string;
        in: string;
        required: boolean;
        schema: { example?: string };
      }>;
      security: Array<Record<string, unknown>>;
      responses: Record<string, { headers?: Record<string, unknown> }>;
    };
    expect(guestPost).toBeDefined();

    // Spec explicitly declares required Origin header + optional continuity cookie.
    const originParam = guestPost.parameters.find((p) => p.in === "header" && p.name === "Origin");
    expect(originParam).toBeDefined();
    expect(originParam?.required).toBe(true);
    expect(originParam?.schema.example).toBe("http://localhost:3000");

    const cookieParam = guestPost.parameters.find((p) => p.in === "cookie");
    expect(cookieParam).toBeDefined();
    expect(cookieParam?.name).toBe("first-tap-continuity");
    expect(cookieParam?.required).toBe(false);

    const components = spec["components"] as {
      securitySchemes: Record<string, { type: string; in?: string; name?: string }>;
    };
    expect(components.securitySchemes["GuestContinuityCookie"]).toMatchObject({
      type: "apiKey",
      in: "cookie",
      name: "first-tap-continuity",
    });
    expect(guestPost.security).toEqual([{}, { GuestContinuityCookie: [] }]);
    expect(guestPost.responses["200"]?.headers).toHaveProperty("Set-Cookie");
    expect(guestPost.responses["200"]?.headers).toHaveProperty("Cache-Control");
    const expectGuestVary = (response: Response) => {
      const header = guestPost.responses[response.status]?.headers?.["Vary"] as {
        schema: JsonSchema;
      };
      const vary = response.headers.get("vary");
      expect(validateSchema(spec, header.schema, vary)).toEqual([]);
      // Next.js adds routing fields when serving the handler over HTTP.
      const routed = `rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch, ${vary}`;
      expect(validateSchema(spec, header.schema, routed)).toEqual([]);
      expect(validateSchema(spec, header.schema, "cookie, RSC, ORIGIN")).toEqual([]);
      expect(validateSchema(spec, header.schema, "X-Origin, Cookie")).not.toEqual([]);
      expect(validateSchema(spec, header.schema, "Origin, Cookie-Extra")).not.toEqual([]);
    };

    // 2. Follow ONLY the required header parameters from /openapi.json to call real POST /api/guest.
    const specHeaders: Record<string, string> = { "Content-Type": "application/json" };
    for (const param of guestPost.parameters) {
      if (param.in === "header" && param.required && param.schema.example) {
        specHeaders[param.name] = param.schema.example;
      }
    }

    const acquireRes = await postGuest(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: JSON.stringify({ mode: "acquire" }),
      }),
    );
    expect(acquireRes.status).toBe(200);
    expect(acquireRes.headers.get("cache-control")).toBe("no-store");
    expectGuestVary(acquireRes);
    const acquireBody = (await acquireRes.json()) as { token: string; expiresAt: number };
    expect(validateSchema(spec, getGuestResponseSchema(spec, 200), acquireBody)).toEqual([]);

    const setCookie = acquireRes.headers.get("set-cookie");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    const cookiePair = extractCookiePair(setCookie, cookieParam!.name);

    const verified1 = await Effect.runPromise(
      verifyGuestToken(acquireBody.token, {
        audience: "first-tap",
        keyRing: { activeKeyId: keyId, keys: { [keyId]: tokenSecret } },
      }),
    );

    // 3. Renew using the documented cookie name and mode: "refresh".
    const refreshRes = await postGuest(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: { ...specHeaders, Cookie: cookiePair },
        body: JSON.stringify({ mode: "refresh", token: acquireBody.token }),
      }),
    );
    expect(refreshRes.status).toBe(200);
    const refreshBody = (await refreshRes.json()) as { token: string; expiresAt: number };
    expect(validateSchema(spec, getGuestResponseSchema(spec, 200), refreshBody)).toEqual([]);

    const verified2 = await Effect.runPromise(
      verifyGuestToken(refreshBody.token, {
        audience: "first-tap",
        keyRing: { activeKeyId: keyId, keys: { [keyId]: tokenSecret } },
      }),
    );
    expect(verified2.guestId).toBe(verified1.guestId);

    // Acquire with the continuity cookie also keeps the same guest identity.
    const reacquireRes = await postGuest(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: { ...specHeaders, Cookie: cookiePair },
        body: JSON.stringify({ mode: "acquire" }),
      }),
    );
    expect(reacquireRes.status).toBe(200);
    const reacquireBody = (await reacquireRes.json()) as { token: string; expiresAt: number };
    const verified3 = await Effect.runPromise(
      verifyGuestToken(reacquireBody.token, {
        audience: "first-tap",
        keyRing: { activeKeyId: keyId, keys: { [keyId]: tokenSecret } },
      }),
    );
    expect(verified3.guestId).toBe(verified1.guestId);

    // 4. Validate EVERY actual error response from real POST /api/guest against the OpenAPI spec.
    const expectSpecError = async (
      request: Request,
      expectedStatus: number,
      expectedCode: string,
    ) => {
      const res = await postGuest(request);
      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expectGuestVary(res);
      const body = (await res.json()) as { code: string };
      expect(body).toEqual({ code: expectedCode });
      expect(validateSchema(spec, getGuestResponseSchema(spec, expectedStatus), body)).toEqual([]);
    };

    // 403 SAME_ORIGIN_REQUIRED (missing Origin and mismatched Origin)
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "acquire" }),
      }),
      403,
      "SAME_ORIGIN_REQUIRED",
    );
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:3000" },
        body: JSON.stringify({ mode: "acquire" }),
      }),
      403,
      "SAME_ORIGIN_REQUIRED",
    );

    // 415 JSON_REQUIRED
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: { "Content-Type": "text/plain", Origin: "http://localhost:3000" },
        body: '{"mode":"acquire"}',
      }),
      415,
      "JSON_REQUIRED",
    );

    // 400 INVALID_GUEST_REQUEST (invalid JSON, unknown key, invalid mode)
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: "{bad-json",
      }),
      400,
      "INVALID_GUEST_REQUEST",
    );
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: JSON.stringify({ mode: "acquire", extra: true }),
      }),
      400,
      "INVALID_GUEST_REQUEST",
    );

    // 413 GUEST_REQUEST_TOO_LARGE (> 8192 bytes)
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: JSON.stringify({ mode: "acquire", token: "a".repeat(9000) }),
      }),
      413,
      "GUEST_REQUEST_TOO_LARGE",
    );

    // 401 GUEST_CONTINUITY_REQUIRED (refresh or token without continuity cookie)
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: JSON.stringify({ mode: "refresh" }),
      }),
      401,
      "GUEST_CONTINUITY_REQUIRED",
    );
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: JSON.stringify({ mode: "acquire", token: acquireBody.token }),
      }),
      401,
      "GUEST_CONTINUITY_REQUIRED",
    );

    // 401 GUEST_CONTINUITY_INVALID (tampered cookie)
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: { ...specHeaders, Cookie: `${cookieParam!.name}=tampered.invalid` },
        body: JSON.stringify({ mode: "refresh" }),
      }),
      401,
      "GUEST_CONTINUITY_INVALID",
    );

    // 503 GUEST_ISSUER_UNCONFIGURED
    delete process.env["PARLOR_CONTINUITY_SECRET"];
    await expectSpecError(
      new Request("http://localhost:3000/api/guest", {
        method: "POST",
        headers: specHeaders,
        body: JSON.stringify({ mode: "acquire" }),
      }),
      503,
      "GUEST_ISSUER_UNCONFIGURED",
    );
  });

  it("matches production __Host-first-tap-continuity cookie, /llms.txt guidance, and direct headless router passthrough", async () => {
    configureGuestEnv({
      origin: "https://first-tap.example",
      nodeEnv: "production",
    });

    const specRes = await getOpenApi(new Request("https://first-tap.example/openapi.json"));
    const spec = (await specRes.json()) as Record<string, unknown>;
    const paths = spec["paths"] as Record<string, Record<string, unknown>>;
    const guestPost = paths["/api/guest"]?.["post"] as {
      parameters: Array<{
        name: string;
        in: string;
        required: boolean;
        schema: { example?: string };
      }>;
    };

    const originParam = guestPost.parameters.find((p) => p.in === "header" && p.name === "Origin");
    const cookieParam = guestPost.parameters.find((p) => p.in === "cookie");
    expect(originParam?.schema.example).toBe("https://first-tap.example");
    expect(cookieParam?.name).toBe("__Host-first-tap-continuity");

    // Calling createFirstTapHeadlessApi().fetch() directly on /api/guest delegates cleanly
    // to the real route without disturbing request.body or rewriting error envelopes.
    const api = createFirstTapHeadlessApi();
    const denied = await api.fetch(
      new Request("https://first-tap.example/api/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "acquire" }),
      }),
    );
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ code: "SAME_ORIGIN_REQUIRED" });

    const acquired = await api.fetch(
      new Request("https://first-tap.example/api/guest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://first-tap.example",
        },
        body: JSON.stringify({ mode: "acquire" }),
      }),
    );
    expect(acquired.status).toBe(200);
    const setCookie = acquired.headers.get("set-cookie");
    expect(setCookie).toContain("__Host-first-tap-continuity=");
    expect(setCookie).toContain("Secure");

    const cookiePair = extractCookiePair(setCookie, "__Host-first-tap-continuity");
    const renewed = await api.fetch(
      new Request("https://first-tap.example/api/guest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://first-tap.example",
          Cookie: cookiePair,
        },
        body: JSON.stringify({ mode: "refresh" }),
      }),
    );
    expect(renewed.status).toBe(200);
    expect(validateSchema(spec, getGuestResponseSchema(spec, 200), await renewed.json())).toEqual(
      [],
    );

    const llmsRes = await getLlmsTxt(new Request("https://first-tap.example/llms.txt"));
    expect(llmsRes.status).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain("Origin: https://first-tap.example");
    expect(llmsText).toContain("__Host-first-tap-continuity");
    expect(llmsText).toContain("SAME_ORIGIN_REQUIRED");
  });
});
