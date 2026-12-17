import { reportDocsFailure } from "./errors";

interface SearchEntry {
  title: string;
  description: string;
  url: string;
  body: string;
  signatures?: string[];
  sections?: { text: string; slug: string; offset: number }[];
}

const dialog = document.querySelector<HTMLDialogElement>("#doc-search");
const query = document.querySelector<HTMLInputElement>("#search-query");
const results = document.querySelector<HTMLUListElement>(".search-results");
const status = document.querySelector<HTMLParagraphElement>(".search-status");
const triggers = document.querySelectorAll<HTMLButtonElement>(
  "[data-search-open], [data-doc-search]",
);
let entries: SearchEntry[] | undefined;
let loading: Promise<void> | undefined;

function matchGuide(
  entry: SearchEntry,
  terms: string[],
): { entry: SearchEntry; section: { slug: string; text: string } | undefined; rank: number }[] {
  const title = entry.title.toLowerCase();
  const intro = entry.description.toLowerCase();
  const body = entry.body.toLowerCase();
  if (!terms.every((term) => title.includes(term) || intro.includes(term) || body.includes(term)))
    return [];
  const phrase = terms.join(" ");
  const signature = entry.signatures?.find((name) => name.toLowerCase() === phrase);
  if (signature) {
    return [{ entry, section: { text: `${signature}()`, slug: `fn-${signature}` }, rank: 100 }];
  }
  const sections = entry.sections ?? [];
  const best = sections
    .map(({ text, slug, offset }, i) => {
      const section = body.slice(offset, sections[i + 1]?.offset);
      const heading = text.toLowerCase();
      const score = terms.reduce(
        (sum, term) => sum + (heading.includes(term) ? 6 : section.includes(term) ? 1 : 0),
        0,
      );
      return {
        text,
        slug,
        score:
          score +
          (heading === phrase ? 10 : 0) +
          (section.includes(phrase) ? 2 : 0) +
          (section.includes("`" + phrase + "`") ? 3 : 0),
      };
    })
    .sort((a, b) => b.score - a.score)[0];
  const exact = title.includes(phrase);
  const section = !exact && best?.score ? best : undefined;
  const rank =
    terms.reduce(
      (sum, term) => sum + (title.includes(term) ? 4 : intro.includes(term) ? 1 : 0),
      0,
    ) + (exact ? 12 : (section?.score ?? 0));
  return [{ entry, section, rank }];
}

function renderResults() {
  if (!query || !results || !status || !entries) return;
  const terms = query.value.toLowerCase().trim().replace(/\(\)$/, "").split(/\s+/).filter(Boolean);
  results.replaceChildren();
  const matches = terms.length
    ? entries
        .flatMap((entry) => matchGuide(entry, terms))
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 8)
    : entries
        .filter((entry) =>
          ["/docs/first-game/", "/docs/installation/", "/docs/api/"].includes(entry.url),
        )
        .map((entry) => ({ entry, section: undefined }));
  status.textContent = !terms.length
    ? "Quick links"
    : matches.length
      ? `${matches.length} ${matches.length === 1 ? "guide" : "guides"} found.`
      : "No guides found. Try “rooms”, “auth”, or “matches”.";
  for (const { entry, section } of matches) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = section ? `${entry.url}#${section.slug}` : entry.url;
    const title = document.createElement("strong");
    title.textContent = section?.text ?? entry.title;
    const description = document.createElement("span");
    description.textContent = section ? entry.title : entry.description;
    link.append(title, description);
    item.append(link);
    results.append(item);
  }
}

function moveSelection(delta: number) {
  if (!results) return;
  const links = [...results.querySelectorAll("a")];
  if (!links.length) return;
  const current = links.findIndex((link) => link === document.activeElement);
  const next =
    current < 0
      ? delta > 0
        ? 0
        : links.length - 1
      : (current + delta + links.length) % links.length;
  links[next]?.focus();
}

async function openSearch() {
  if (!dialog || !query || !status) return;
  if (!dialog.open) dialog.showModal();
  query.focus();
  query.select();
  if (!entries) {
    status.textContent = "Loading documentation…";
    loading ??= fetch("/search.json")
      .then(async (response) => {
        if (!response.ok) throw new Error("Search unavailable");
        entries = (await response.json()) as SearchEntry[];
      })
      .finally(() => {
        loading = undefined;
      });
    try {
      await loading;
    } catch {
      status.textContent = "Search could not load. Browse the documentation below.";
      reportDocsFailure("search");
      return;
    }
  }
  renderResults();
}

for (const trigger of triggers) {
  trigger.hidden = false;
  trigger.addEventListener("click", () => {
    void openSearch();
  });
}
query?.addEventListener("input", renderResults);
dialog?.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    dialog.close();
    return;
  }
  const target = event.target;
  const inResults = target instanceof Element && target.closest(".search-results");
  if (target !== query && !inResults) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(event.key === "ArrowDown" ? 1 : -1);
  } else if (event.key === "Enter" && target === query) {
    const first = results?.querySelector("a");
    if (first) {
      event.preventDefault();
      first.click();
    }
  }
});
document.querySelector("[data-search-close]")?.addEventListener("click", () => dialog?.close());
dialog?.addEventListener("click", (event) => {
  if (event.target === dialog || (event.target instanceof Element && event.target.closest("a")))
    dialog.close();
});
document.addEventListener("keydown", (event) => {
  const target = event.target;
  const editing =
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  if (
    (!editing && event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) ||
    ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")
  ) {
    event.preventDefault();
    void openSearch();
  }
});
