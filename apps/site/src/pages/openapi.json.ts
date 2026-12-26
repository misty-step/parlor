import { getCollection } from "astro:content";
import { buildSiteOpenApiSpec } from "../lib/openapi";

export async function GET() {
  const docs = (await getCollection("docs")).sort((a, b) => a.data.order - b.data.order);
  const spec = buildSiteOpenApiSpec({ docSlugs: docs.map((doc) => doc.id) });
  return Response.json(spec, {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
