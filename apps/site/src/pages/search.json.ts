import { getCollection, render } from "astro:content";

export async function GET() {
  const docs = (await getCollection("docs")).sort((a, b) => a.data.order - b.data.order);
  const entries = await Promise.all(
    docs.map(async (doc) => {
      const { headings } = await render(doc);
      const body = doc.body ?? "";
      // Use Astro's actual slugs, including punctuation and duplicate heading suffixes.
      const sections = headings.filter(({ depth }) => depth === 2 || depth === 3);
      const offsets = [...body.matchAll(/^#{2,3} +/gm)].map((match) => match.index);
      return {
        title: doc.data.title,
        description: doc.data.description,
        url: `/docs/${doc.id}/`,
        body,
        signatures:
          doc.id === "api"
            ? [...new Set(Array.from(body.matchAll(/`([A-Za-z]\w*)\(/g), (match) => match[1]))]
            : undefined,
        sections: sections.map(({ slug, text }, i) => ({ slug, text, offset: offsets[i] })),
      };
    }),
  );
  return Response.json(entries);
}
