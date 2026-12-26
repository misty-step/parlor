import { describe, expect, it } from "vitest";
import project from "../../../../package.json";
import { healthEnvironment, healthRelease } from "./health";
import worker from "./index";

const sha = "0123456789ABCDEF0123456789abcdef01234567";
const assets = {
  fetch: (request: Request) =>
    Promise.resolve(new Response(`asset ${new URL(request.url).pathname}`)),
};

function call(env: Record<string, unknown>, method = "GET", path = "/api/health") {
  return worker.fetch(new Request(`https://parlor.mistystep.io${path}`, { method }), {
    ASSETS: assets,
    ...env,
  });
}

describe("/api/health", () => {
  it("returns the uncached JSON health contract", async () => {
    const response = await call({ ENVIRONMENT: "production", CF_VERSION_METADATA: { tag: sha } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      status: "ok",
      service: "parlor",
      environment: "production",
      release: sha.toLowerCase(),
    });
  });

  it("answers HEAD with the same headers and no body", async () => {
    const response = await call({ ENVIRONMENT: "staging" }, "HEAD");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).toBe("");
  });

  it("falls back to development and the package version without configuration", async () => {
    const body = await (await call({})).json();
    expect(body).toEqual({
      status: "ok",
      service: "parlor",
      environment: "development",
      release: project.version,
    });
  });

  it("never reflects credential-bearing release values or token-like environments", async () => {
    const credentialUrl = "https://deploy-bot:not-a-real-password@git.example.com/parlor.git";
    const token = "tok_FAKE0123456789abcdefABCDEF";
    const response = await call({
      APP_ENV: token,
      ENVIRONMENT: token,
      RELEASE: credentialUrl,
      GITHUB_SHA: credentialUrl,
      CF_VERSION_METADATA: { tag: `${sha}@evil.example` },
    });
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      status: "ok",
      environment: "development",
      release: project.version,
    });
    for (const leaked of [
      credentialUrl,
      token,
      "not-a-real-password",
      "deploy-bot",
      "example.com",
      "evil",
      "tok_",
    ]) {
      expect(text).not.toContain(leaked);
    }
  });

  it("rejects other methods without a body", async () => {
    const response = await call({}, "POST");
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("leaves every other route to the static assets", async () => {
    expect(await (await call({}, "GET", "/docs/")).text()).toBe("asset /docs/");
    expect(await (await call({}, "GET", "/api/health/extra")).text()).toBe(
      "asset /api/health/extra",
    );
  });
});

describe("health helpers", () => {
  it("allowlists environment labels", () => {
    expect(healthEnvironment("prod")).toBe("production");
    expect(healthEnvironment(" Dev ")).toBe("development");
    for (const label of ["production", "preview", "staging", "development", "test", "local"]) {
      expect(healthEnvironment(label)).toBe(label);
    }
    expect(healthEnvironment("production\n")).toBe("production");
    for (const value of [undefined, "", "qa", "prod; rm -rf", "ghp_token", 42]) {
      expect(healthEnvironment(value)).toBe("development");
    }
  });

  it("accepts only commit SHAs or clean semver releases", () => {
    expect(healthRelease("ABCDEF1")).toBe("abcdef1");
    expect(healthRelease("v1.2.3")).toBe("v1.2.3");
    expect(healthRelease("1.2.3-rc.1")).toBe("1.2.3-rc.1");
    expect(healthRelease("1.2.3+build.5")).toBe("1.2.3+build.5");
    expect(healthRelease("1.2.3-rc.1+build.05")).toBe("1.2.3-rc.1+build.05");
    for (const invalid of ["01.2.3", "1.02.3", "1.2.03", "1.2.3-01", "1.2.3-rc..1", "1.2.3+."]) {
      expect(healthRelease(invalid)).toBeUndefined();
    }
    for (const value of [
      "abc123",
      "g123456789",
      "0".repeat(41),
      "1.2",
      "1.2.3 extra",
      "https://user:pass@example.com/1.2.3",
      "user:pass@1.2.3",
      "",
      undefined,
    ]) {
      expect(healthRelease(value)).toBeUndefined();
    }
  });
});
