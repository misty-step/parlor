import { healthResponse, type HealthEnv } from "./health";

interface Env extends HealthEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

// Static assets stay the default path; wrangler.jsonc routes only /api/health
// through this Worker first.
export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    if (new URL(request.url).pathname === "/api/health") return healthResponse(request, env);
    return env.ASSETS.fetch(request);
  },
};
