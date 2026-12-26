import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import project from "../../../../package.json";
import { buildSiteOpenApiSpec } from "../lib/openapi";
import { healthPayload } from "./health";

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

function resolveRef(root: Record<string, unknown>, ref: string): unknown {
  let cursor: unknown = root;
  for (const segment of ref.slice(2).split("/")) {
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return cursor;
}

describe("site OpenAPI 3.1.0 & /llms.txt parity", () => {
  const docsDir = join(process.cwd(), "apps/site/src/content/docs");
  const docSlugs = readdirSync(docsDir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.replace(/\.md$/, ""))
    .sort();

  it("generates a valid OpenAPI 3.1.0 spec covering every site route and doc slug", () => {
    const spec = buildSiteOpenApiSpec({ docSlugs });
    expect(spec["openapi"]).toBe("3.1.0");
    expect(spec["info"]).toMatchObject({
      title: "Parlor",
      version: project.version,
      license: { name: "MIT", identifier: "MIT" },
    });

    for (const ref of collectRefs(spec)) {
      expect(resolveRef(spec, ref), `unresolved $ref ${ref}`).toBeDefined();
    }

    const paths = spec["paths"] as Record<string, Record<string, unknown>>;
    expect(Object.keys(paths).sort()).toEqual([
      "/api/health",
      "/changelog.md",
      "/docs/{slug}.md",
      "/llms-full.txt",
      "/llms.txt",
      "/openapi.json",
      "/release.json",
      "/search.json",
      "/skill.md",
    ]);

    expect(paths["/api/health"]?.["get"]).toBeDefined();
    expect(paths["/api/health"]?.["head"]).toBeDefined();

    const docGet = paths["/docs/{slug}.md"]?.["get"] as
      | { parameters: Array<{ schema: { enum: string[] } }> }
      | undefined;
    expect(docGet).toBeDefined();
    const docParams = docGet!.parameters;
    expect(docParams[0]?.schema.enum).toEqual(docSlugs);
  });

  it("matches the live Worker healthPayload contract", () => {
    const spec = buildSiteOpenApiSpec({ docSlugs });
    const healthSchema = (
      spec["components"] as {
        schemas: {
          HealthResponse: {
            required: string[];
            properties: {
              status: { const: string };
              service: { const: string };
              environment: { enum: string[] };
            };
          };
        };
      }
    ).schemas.HealthResponse;

    const payload = healthPayload({ ENVIRONMENT: "production" });
    expect(Object.keys(payload).sort()).toEqual([...healthSchema.required].sort());
    expect(payload.status).toBe(healthSchema.properties.status.const);
    expect(payload.service).toBe(healthSchema.properties.service.const);
    expect(healthSchema.properties.environment.enum).toContain(payload.environment);
  });

  it("indexes /openapi.json, /api/health, and the headless HTTP routes in llms.txt.ts", () => {
    const llmsSource = readFileSync(join(process.cwd(), "apps/site/src/pages/llms.txt.ts"), "utf8");
    for (const expected of [
      "https://parlor.mistystep.io/openapi.json",
      "https://parlor.mistystep.io/api/health",
      "https://parlor.mistystep.io/skill.md",
      "https://parlor.mistystep.io/llms-full.txt",
      "https://parlor.mistystep.io/release.json",
      "https://parlor.mistystep.io/search.json",
      "POST /api/rooms",
      "POST /api/rooms/join",
      "GET /api/rooms/{roomId}",
      "POST /api/rooms/{roomId}/start",
      "POST /api/rooms/{roomId}/actions",
    ]) {
      expect(llmsSource).toContain(expected);
    }
  });
});
