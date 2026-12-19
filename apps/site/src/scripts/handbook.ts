const index = document.querySelector<HTMLElement>(".docs-index");
if (index) {
  const wide = window.matchMedia("(min-width: 1101px)");
  const menus = index.querySelectorAll("details");
  const layout = () => {
    index.toggleAttribute("data-wide", wide.matches);
    for (const menu of menus) menu.open = wide.matches;
  };
  layout();
  wide.addEventListener("change", layout);
  document.addEventListener("click", (event) => {
    if (wide.matches || !(event.target instanceof Element)) return;
    for (const menu of menus) {
      if (!menu.contains(event.target) || event.target.closest("a, button")) menu.open = false;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (wide.matches || event.key !== "Escape") return;
    for (const menu of menus) {
      if (menu.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    }
  });

  const outline = index.querySelector<HTMLElement>(".docs-rail")!;
  const links = [...index.querySelectorAll<HTMLAnchorElement>("[data-toc-link]")];
  let active: HTMLAnchorElement | undefined;
  const sync = () => {
    const next =
      links.findLast((link) => {
        const heading = document.getElementById(link.hash.slice(1));
        return heading && heading.getBoundingClientRect().top <= (wide.matches ? 110 : 144);
      }) ?? links[0];
    if (!next || active === next) return;
    active?.removeAttribute("aria-current");
    next.setAttribute("aria-current", "location");
    active = next;
    if (wide.matches) {
      const delta = next.getBoundingClientRect().top - outline.getBoundingClientRect().top;
      if (delta < 0 || delta + next.offsetHeight > outline.clientHeight)
        outline.scrollTop += delta - outline.clientHeight / 2;
    }
  };
  sync();
  document.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", sync);
  window.addEventListener("load", sync);

  // Font swaps and stacked tables can move a deep link after native fragment
  // navigation. Keep the destination in place until the reader takes control.
  const article = document.querySelector(".docs-main .prose");
  const target = document.getElementById(location.hash.slice(1));
  if (
    article?.contains(target) &&
    target &&
    performance
      .getEntriesByType("navigation")
      .every((entry) => (entry as PerformanceNavigationTiming).type !== "back_forward")
  ) {
    const controller = new AbortController();
    const observer = new ResizeObserver(() => {
      target.scrollIntoView({ behavior: "instant" });
    });
    observer.observe(article);
    const stop = () => {
      observer.disconnect();
      controller.abort();
    };
    for (const event of [
      "wheel",
      "touchstart",
      "keydown",
      "pointerdown",
      "hashchange",
      "pagehide",
    ]) {
      window.addEventListener(event, stop, { signal: controller.signal, passive: true });
    }
  }
}

for (const table of document.querySelectorAll<HTMLTableElement>(".docs-main table")) {
  const heads = table.tHead?.rows[0]?.cells;
  if (!heads) continue;
  for (const row of table.tBodies[0]?.rows ?? []) {
    for (const cell of row.cells) cell.dataset.label = heads[cell.cellIndex]?.textContent ?? "";
  }
  table.dataset.stack = "";
}

function preserveCliTokens(block: HTMLPreElement) {
  const code = block.querySelector("code");
  if (!code) return;
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && node.data.trim()) textNodes.push(node);
  }
  for (const textNode of textNodes) {
    const parts = textNode.data.split(/(\s+)/);
    if (!parts.some((part) => part && !/^\s+$/.test(part) && part.length > 1)) continue;
    const fragment = document.createDocumentFragment();
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        fragment.append(document.createTextNode(part));
      } else {
        const span = document.createElement("span");
        // Keep short CLI flags and arguments intact when wrapping; allow only extra-long
        // tokens (e.g. URLs or long env vars) to wrap internally so narrow screens never overflow.
        span.className = part.length <= 28 ? "cli-token" : "cli-long";
        span.textContent = part;
        fragment.append(span);
      }
    }
    textNode.replaceWith(fragment);
  }
}

export function codePanel(block: HTMLPreElement, copy: HTMLButtonElement) {
  const sample = document.createElement("div");
  sample.className = "sample mb-card";
  const tools = document.createElement("div");
  tools.className = "sample-tools mb";
  const language = document.createElement("span");
  language.className = "mb-meta";
  const lang = block.dataset.language;
  if (lang === "sh") preserveCliTokens(block);
  language.textContent = lang === "sh" ? "Terminal" : (lang?.toUpperCase() ?? "Code");
  const wrap = document.createElement("button");
  wrap.type = "button";
  wrap.className = "mb-pill mb-pill-ghost";
  wrap.textContent = "Wrap";
  wrap.setAttribute("aria-label", "Wrap lines");
  const setWrap = (on: boolean) => {
    block.toggleAttribute("data-wrap", on);
    wrap.setAttribute("aria-pressed", String(on));
  };
  setWrap(lang !== "text" && window.matchMedia("(max-width: 600px)").matches);
  wrap.addEventListener("click", () => setWrap(!block.hasAttribute("data-wrap")));
  copy.className = "mb-pill mb-pill-ghost";
  tools.append(language, wrap, copy);
  block.before(sample);
  sample.append(tools, block);
}
