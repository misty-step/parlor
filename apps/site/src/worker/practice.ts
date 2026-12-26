import site from "./index";

// Only the isolated practice Worker uses this entry point. The site and its
// staging rollback drill must never vouch for a simulated visit.
export default {
  async fetch(...args: Parameters<typeof site.fetch>): Promise<Response> {
    let response: Response;
    try {
      const result = await site.fetch(...args);
      response = new Response(result.body, result);
    } catch {
      response = new Response("Practice copy unavailable", { status: 503 });
    }
    response.headers.set("Practice-Copy", "invented data");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    );
    return response;
  },
};
