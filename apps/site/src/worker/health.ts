import project from "../../../../package.json";

// Only these labels ever leave the Worker. Anything else, including a mistyped
// or secret-looking value, reports "development" instead of being reflected.
const environments = new Map([
  ["production", "production"],
  ["prod", "production"],
  ["preview", "preview"],
  ["staging", "staging"],
  ["development", "development"],
  ["dev", "development"],
  ["test", "test"],
  ["local", "local"],
]);
const commit = /^[0-9a-fA-F]{7,40}$/;
// Numeric version and prerelease identifiers cannot have leading zeros.
// Build metadata may, and may follow a prerelease on the same tag.
const semver =
  /^v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export interface HealthEnv {
  APP_ENV?: unknown;
  ENVIRONMENT?: unknown;
  RELEASE?: unknown;
  GITHUB_SHA?: unknown;
  CF_VERSION_METADATA?: { tag?: unknown };
}

export function healthEnvironment(value: unknown): string {
  if (typeof value !== "string") return "development";
  return environments.get(value.trim().toLowerCase()) ?? "development";
}

export function healthRelease(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const release = value.trim();
  if (commit.test(release)) return release.toLowerCase();
  const match = semver.exec(release);
  if (match && !match[1]?.split(".").some((id) => /^0\d+$/.test(id))) return release;
  return undefined;
}

export function healthPayload(env: HealthEnv) {
  return {
    status: "ok",
    service: "parlor",
    environment: healthEnvironment(env.APP_ENV ?? env.ENVIRONMENT),
    release:
      healthRelease(env.RELEASE) ??
      healthRelease(env.GITHUB_SHA) ??
      healthRelease(env.CF_VERSION_METADATA?.tag) ??
      healthRelease(project.version) ??
      "unknown",
  } as const;
}

export function healthResponse(request: Request, env: HealthEnv): Response {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
  }
  const response = Response.json(healthPayload(env), { headers });
  return request.method === "HEAD" ? new Response(null, response) : response;
}
