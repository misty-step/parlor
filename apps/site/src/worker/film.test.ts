import { expect, it } from "vitest";
import { filmResponse } from "./film";

it.each([
  ["bytes=0-1", 206, "bytes 0-1/6", "ab"],
  ["bytes=0-", 206, "bytes 0-5/6", "abcdef"],
  ["bytes=3-", 206, "bytes 3-5/6", "def"],
  ["bytes=2-30", 206, "bytes 2-5/6", "cdef"],
  ["bytes=-2", 206, "bytes 4-5/6", "ef"],
  ["bytes=8-", 416, "bytes */6", ""],
  ["bytes=3-1", 416, "bytes */6", ""],
  ["bytes=1-2,4-5", 200, null, "abcdef"],
] as const)("serves %s to a native video player", async (range, status, contentRange, body) => {
  const request = new Request("https://parlor.mistystep.io/film/whos-in-wide.mp4", {
    headers: { range },
  });
  const response = await filmResponse(
    request,
    new Response("abcdef", { headers: { "Content-Length": "6", "Content-Type": "video/mp4" } }),
  );
  expect(response.status).toBe(status);
  expect(response.headers.get("Content-Range")).toBe(contentRange);
  expect(response.headers.get("Content-Type")).toBe("video/mp4");
  expect(await response.text()).toBe(body);
});

it("advertises Accept-Ranges on HEAD requests and supports WebM byte ranges", async () => {
  const head = await filmResponse(
    new Request("https://parlor.mistystep.io/film/whos-in-wide.webm", { method: "HEAD" }),
    new Response(null, { headers: { "Content-Length": "6", "Content-Type": "video/webm" } }),
  );
  expect(head.status).toBe(200);
  expect(head.headers.get("Accept-Ranges")).toBe("bytes");
  expect(head.headers.get("Content-Type")).toBe("video/webm");

  const range = await filmResponse(
    new Request("https://parlor.mistystep.io/film/whos-in-wide.webm", {
      headers: { range: "bytes=0-3" },
    }),
    new Response("abcdef", { headers: { "Content-Length": "6", "Content-Type": "video/webm" } }),
  );
  expect(range.status).toBe(206);
  expect(range.headers.get("Content-Range")).toBe("bytes 0-3/6");
  expect(range.headers.get("Content-Type")).toBe("video/webm");
  expect(await range.text()).toBe("abcd");
});
