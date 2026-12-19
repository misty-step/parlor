import { filmResponse } from "./film";
import { healthResponse, type HealthEnv } from "./health";

interface Env extends HealthEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const FILM_PATHS = new Set([
  "/film/whos-in-wide.mp4",
  "/film/whos-in-tall.mp4",
  "/film/whos-in-wide.webm",
  "/film/whos-in-tall.webm",
]);

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/api/health") return healthResponse(request, env);
    if (FILM_PATHS.has(path)) {
      return env.ASSETS.fetch(request).then((asset) => filmResponse(request, asset));
    }
    return env.ASSETS.fetch(request);
  },
};
