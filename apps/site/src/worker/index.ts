import { filmResponse } from "./film";
import { healthResponse, type HealthEnv } from "./health";

interface Env extends HealthEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/api/health") return healthResponse(request, env);
    if (path === "/film/whos-in-wide.mp4" || path === "/film/whos-in-tall.mp4") {
      return env.ASSETS.fetch(request).then((asset) => filmResponse(request, asset));
    }
    return env.ASSETS.fetch(request);
  },
};
