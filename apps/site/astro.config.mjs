import { defineConfig } from "astro/config";

import { satteri } from "@astrojs/markdown-satteri";

// Attach native fragment targets at build time so signature links survive a reload.
const signatureLinks = {
  name: "parlor-signature-links",
  element: {
    filter: ["code"],
    visit(node, ctx) {
      const name = /^([A-Za-z]\w*)\(/.exec(ctx.textContent(node))?.[1];
      if (!name) return;
      const seen = (ctx.data.signatures ??= new Set());
      if (seen.has(name)) return;
      seen.add(name);
      ctx.setProperty(node, "id", `fn-${name}`);
    },
  },
};

export default defineConfig({
  site: "https://parlor.mistystep.io",
  output: "static",
  trailingSlash: "always",
  devToolbar: { enabled: false },
  markdown: {
    processor: satteri({ hastPlugins: [signatureLinks] }),
    shikiConfig: { themes: { light: "github-light-high-contrast", dark: "github-dark-default" } },
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
});
