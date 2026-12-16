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
