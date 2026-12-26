import { expect, it } from "vitest";
import site from "./index";
import practice from "./practice";

const request = new Request("https://example.test/docs");
const ASSETS = {
  fetch: async () => Response.redirect("https://example.test/docs/getting-started/"),
};

it("marks only the practice entry point, even when the asset redirects", async () => {
  const copy = await practice.fetch(request, { ASSETS });
  expect(copy.headers.get("Practice-Copy")).toBe("invented data");
  expect(copy.status).toBe(302);
  expect(copy.headers.get("Location")).toBe("https://example.test/docs/getting-started/");

  for (const ENVIRONMENT of ["production", "staging"]) {
    for (const path of ["/", "/api/health"]) {
      const result = await site.fetch(new Request(new URL(path, request.url)), {
        ASSETS,
        ENVIRONMENT,
      });
      expect(result.headers.has("Practice-Copy")).toBe(false);
    }
  }
});

it("returns a marked error without exposing asset failures", async () => {
  const result = await practice.fetch(request, {
    ASSETS: { fetch: () => Promise.reject(new Error("internal details")) },
  });
  expect(result.status).toBe(503);
  expect(result.headers.get("Practice-Copy")).toBe("invented data");
  expect(await result.text()).not.toContain("internal details");
});
