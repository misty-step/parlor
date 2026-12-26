import project from "../../../../package.json";

export interface SiteOpenApiOptions {
  readonly docSlugs: readonly string[];
  readonly serverUrl?: string;
}

/**
 * Build the OpenAPI 3.1.0 specification for Parlor's public site and metadata
 * surface (`parlor.mistystep.io`). Generated from the same doc collection slugs
 * and health contract used by the site so spec and routes cannot drift.
 */
export function buildSiteOpenApiSpec(options: SiteOpenApiOptions): Record<string, unknown> {
  const serverUrl = options.serverUrl ?? "https://parlor.mistystep.io";
  const docSlugs = [...options.docSlugs].sort();

  return {
    openapi: "3.1.0",
    info: {
      title: "Parlor",
      version: project.version,
      description:
        "Accountless, phone-first multiplayer toolkit for game night. This specification documents parlor.mistystep.io's public health, discovery, release, and plain-Markdown documentation endpoints. Games built with @parlor/convex/http (including examples/first-tap) serve their own room and match OpenAPI 3.1.0 specification at /openapi.json.",
      license: {
        name: "MIT",
        identifier: "MIT",
      },
    },
    servers: [{ url: serverUrl, description: "Parlor documentation and metadata site" }],
    paths: {
      "/api/health": {
        get: {
          operationId: "getHealth",
          summary: "Uncached site health, environment, and release SHA or semver.",
          responses: {
            "200": {
              description: "Site Worker is healthy.",
              headers: {
                "Cache-Control": {
                  description: "Always no-store.",
                  schema: { const: "no-store" },
                },
              },
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthResponse" },
                },
              },
            },
            "405": {
              description: "Method not allowed; only GET and HEAD are supported.",
            },
          },
        },
        head: {
          operationId: "headHealth",
          summary: "Uncached site health headers without a body.",
          responses: {
            "200": {
              description: "Site Worker is healthy.",
            },
          },
        },
      },
      "/openapi.json": {
        get: {
          operationId: "getOpenApiSpec",
          summary: "OpenAPI 3.1.0 specification for Parlor's public site endpoints.",
          responses: {
            "200": {
              description: "Valid OpenAPI 3.1.0 JSON document.",
              content: {
                "application/json": {
                  schema: { type: "object" },
                },
              },
            },
          },
        },
      },
      "/llms.txt": {
        get: {
          operationId: "getLlmsTxt",
          summary: "Concise agent discovery index for Parlor guides and headless APIs.",
          responses: {
            "200": {
              description: "Plain-text discovery index.",
              content: {
                "text/plain": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
      "/llms-full.txt": {
        get: {
          operationId: "getLlmsFullTxt",
          summary: "Canonical agent skill and all guides concatenated as plain Markdown.",
          responses: {
            "200": {
              description: "Complete plain-Markdown documentation bundle.",
              content: {
                "text/plain": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
      "/skill.md": {
        get: {
          operationId: "getAgentSkill",
          summary: "Maintained portable Parlor agent skill in Markdown.",
          responses: {
            "200": {
              description: "Canonical Parlor SKILL.md.",
              content: {
                "text/plain": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
      "/release.json": {
        get: {
          operationId: "getRelease",
          summary: "Source package version and build revision for this site build.",
          responses: {
            "200": {
              description: "Release metadata.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ReleaseResponse" },
                },
              },
            },
          },
        },
      },
      "/search.json": {
        get: {
          operationId: "getSearchIndex",
          summary: "Structured documentation search index including API signatures and sections.",
          responses: {
            "200": {
              description: "Array of indexed documentation entries.",
              content: {
                "application/json": {
                  schema: {
                    type: "array",
                    items: { $ref: "#/components/schemas/SearchEntry" },
                  },
                },
              },
            },
          },
        },
      },
      "/changelog.md": {
        get: {
          operationId: "getChangelogMarkdown",
          summary: "Canonical source release history in Markdown.",
          responses: {
            "200": {
              description: "Markdown release notes.",
              content: {
                "text/plain": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
      "/docs/{slug}.md": {
        get: {
          operationId: "getGuideMarkdown",
          summary: "Plain-Markdown source for a single documentation guide.",
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              description: "Guide slug from the Parlor documentation collection.",
              schema: {
                type: "string",
                ...(docSlugs.length > 0 ? { enum: docSlugs } : {}),
              },
            },
          ],
          responses: {
            "200": {
              description: "Guide content in plain Markdown.",
              content: {
                "text/plain": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        HealthResponse: {
          type: "object",
          required: ["status", "service", "environment", "release"],
          additionalProperties: false,
          properties: {
            status: { const: "ok" },
            service: { const: "parlor" },
            environment: {
              enum: ["production", "preview", "staging", "development", "test", "local"],
            },
            release: { type: "string", minLength: 1 },
          },
        },
        ReleaseResponse: {
          type: "object",
          required: ["version", "source"],
          additionalProperties: false,
          properties: {
            version: { type: "string", minLength: 1 },
            source: { type: "string", minLength: 1 },
          },
        },
        SearchSection: {
          type: "object",
          required: ["slug", "text"],
          properties: {
            slug: { type: "string" },
            text: { type: "string" },
            offset: { type: "integer", minimum: 0 },
          },
        },
        SearchEntry: {
          type: "object",
          required: ["title", "description", "url", "body", "sections"],
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            url: { type: "string" },
            body: { type: "string" },
            signatures: {
              type: "array",
              items: { type: "string" },
            },
            sections: {
              type: "array",
              items: { $ref: "#/components/schemas/SearchSection" },
            },
          },
        },
      },
    },
  };
}
