import "./search";
import { codePanel } from "./handbook";
import "./film";
import { reportDocsFailure } from "./errors";

const copyStatus = document.querySelector<HTMLElement>("[data-copy-status]");
const copyIconTemplate = document.querySelector<HTMLTemplateElement>("#copy-icon");
const copyCheckIconTemplate = document.querySelector<HTMLTemplateElement>("#copy-check-icon");
let dismiss: number | undefined;
function announce(message: string, toast = true) {
  if (!copyStatus) return;
  copyStatus.textContent = message;
  copyStatus.toggleAttribute("data-toast", toast);
  window.clearTimeout(dismiss);
  dismiss = window.setTimeout(() => {
    copyStatus.textContent = "";
    copyStatus.removeAttribute("data-toast");
  }, 3600);
}

async function copyText(value: string, success: string, toast = true) {
  try {
    await navigator.clipboard.writeText(value);
    announce(success, toast);
    return true;
  } catch {
    announce("Copy failed. Select the text instead.", true);
    return false;
  }
}

for (const block of document.querySelectorAll<HTMLPreElement>(".prose pre, pre[data-copy]")) {
  const code = block.querySelector("code");
  if (!code) continue;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-button";
  const label = document.createElement("span");
  label.textContent = "Copy";
  let copyIcon: Element | null = null;
  let checkIcon: Element | null = null;
  if (copyIconTemplate) {
    const fragment = copyIconTemplate.content.cloneNode(true) as DocumentFragment;
    copyIcon = fragment.firstElementChild;
    button.append(fragment);
  }
  if (copyCheckIconTemplate) {
    const fragment = copyCheckIconTemplate.content.cloneNode(true) as DocumentFragment;
    checkIcon = fragment.firstElementChild;
    if (checkIcon instanceof SVGElement || checkIcon instanceof HTMLElement) {
      checkIcon.setAttribute("hidden", "");
    }
    button.append(fragment);
  }
  button.append(label);
  button.setAttribute("aria-label", "Copy code");
  let resetTimer: number | undefined;
  button.addEventListener("click", async () => {
    window.clearTimeout(resetTimer);
    if (await copyText(code.textContent ?? "", "Code copied", false)) {
      label.textContent = "Copied";
      button.dataset.copied = "";
      button.setAttribute("aria-label", "Code copied");
      copyIcon?.setAttribute("hidden", "");
      checkIcon?.removeAttribute("hidden");
    } else {
      label.textContent = "Select code";
      button.setAttribute("aria-label", "Select code");
      delete button.dataset.copied;
      copyIcon?.removeAttribute("hidden");
      checkIcon?.setAttribute("hidden", "");
      const range = document.createRange();
      range.selectNodeContents(code);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
    resetTimer = window.setTimeout(() => {
      label.textContent = "Copy";
      delete button.dataset.copied;
      button.setAttribute("aria-label", "Copy code");
      copyIcon?.removeAttribute("hidden");
      checkIcon?.setAttribute("hidden", "");
    }, 2500);
  });
  if (block.closest(".prose")) codePanel(block, button);
  else block.append(button);
}

const copyPage = document.querySelector<HTMLButtonElement>("[data-copy-page]");
if (copyPage) {
  copyPage.hidden = false;
  const copyPageLabel = copyPage.querySelector<HTMLElement>("[data-copy-label]");
  const originalLabel = copyPage.getAttribute("aria-label") ?? "Copy page";
  let resetPageTimer: number | undefined;
  const originalText = copyPageLabel?.textContent ?? "Copy page for your agent";
  const resetPageLabel = () => {
    copyPage.setAttribute("aria-label", originalLabel);
    if (copyPageLabel) copyPageLabel.textContent = originalText;
  };
  copyPage.addEventListener("click", async () => {
    window.clearTimeout(resetPageTimer);
    resetPageLabel();
    const path = copyPage.dataset.copyPage;
    if (!path) return;
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error("unavailable");
      if (await copyText(await response.text(), "Page copied as Markdown")) {
        if (copyPageLabel) copyPageLabel.textContent = "Copied";
        copyPage.setAttribute("aria-label", "Copied as Markdown");
        resetPageTimer = window.setTimeout(resetPageLabel, 2500);
      }
    } catch {
      announce("Could not copy this page. Open the Markdown link instead.");
      reportDocsFailure("markdown");
    }
  });
}

for (const menu of document.querySelectorAll<HTMLDetailsElement>(
  ".mobile-menu, .legal-toc-mobile",
)) {
  menu.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  });
}

const headerTooltips = document.querySelectorAll<HTMLElement>(".site-header [data-tooltip]");
for (const control of headerTooltips) {
  const resetTooltip = () => control.classList.remove("tooltip-dismissed");
  control.addEventListener("pointerleave", resetTooltip);
  control.addEventListener("blur", resetTooltip);
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    for (const control of headerTooltips) control.classList.add("tooltip-dismissed");
  }
});
const externalLinkTemplate = document.querySelector<HTMLTemplateElement>("#external-link-icon");
if (externalLinkTemplate) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    ".prose a[href^='http://'], .prose a[href^='https://']",
  )) {
    if (link.hostname !== window.location.hostname && !link.querySelector(".external-link__icon")) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.classList.add("external-link");
      link.append(externalLinkTemplate.content.cloneNode(true));
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = " (opens in a new tab)";
      link.append(sr);
    }
  }
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const roomPhases = {
  lobby: {
    label: "Come on in.",
    status: "Four friends. One room.",
    ticket: "Everyone starts here",
    late: "",
  },
  match: {
    label: "This match is locked.",
    status: "The lineup is frozen. Jo arrived late, so Jo watches this one.",
    ticket: "Match in progress",
    late: "Jo is watching",
  },
  rematch: {
    label: "Same room. New round.",
    status: "All five friends. Same code, next match.",
    ticket: "Next match includes Jo",
    late: "",
  },
} as const;
type RoomPhase = keyof typeof roomPhases;
const isRoomPhase = (value: string | undefined): value is RoomPhase =>
  value === "lobby" || value === "match" || value === "rematch";

const sketch = document.querySelector<HTMLElement>("[data-room-sketch]");
if (sketch) {
  const text = (selector: string, value: string) => {
    const element = sketch.querySelector(selector);
    if (element) element.textContent = value;
  };
  const dealButton = sketch.querySelector<HTMLButtonElement>("[data-deal-code]");
  const codeDisplay = sketch.querySelector<HTMLElement>("[data-room-code]");
  const tiles = [...sketch.querySelectorAll<HTMLElement>(".code-tile")];
  const alphabet = sketch.dataset.alphabet ?? "";
  const codeLength = Number(sketch.dataset.codeLength);
  const confusables = [
    ["0", "zero"],
    ["O", "O"],
    ["1", "one"],
    ["I", "I"],
  ] as const;
  const skipped = confusables
    .filter(([character]) => !alphabet.includes(character))
    .map(([, name]) => name);
  const skippedNote = skipped.length
    ? ` No ${new Intl.ListFormat("en", { type: "disjunction" }).format(skipped)}, so it reads cleanly.`
    : "";
  let dealing = false;

  const setPhase = (phase: RoomPhase) => {
    const next = roomPhases[phase];
    sketch.dataset.phase = phase;
    text("[data-room-label]", next.label);
    text("[data-room-status]", next.status);
    text("[data-ticket]", next.ticket);
    if (next.late) text("[data-late-copy]", next.late);
    text("[data-open-seat-label]", phase === "rematch" ? "Jo" : "Open seat");
    if (dealButton) {
      dealButton.disabled = phase !== "lobby";
      dealButton.title = dealButton.disabled
        ? "Go back to Gather to change the code"
        : "Deal a new room code";
    }
    for (const icon of sketch.querySelectorAll<HTMLElement>("[data-phase-icon]")) {
      icon.hidden = icon.dataset.phaseIcon !== phase;
    }
    for (const control of sketch.querySelectorAll("[data-phase-button]")) {
      control.setAttribute(
        "aria-pressed",
        String(control.getAttribute("data-phase-button") === phase),
      );
    }
  };

  for (const button of sketch.querySelectorAll<HTMLButtonElement>("[data-phase-button]")) {
    button.addEventListener("click", () => {
      const phase = button.dataset.phaseButton;
      if (isRoomPhase(phase)) setPhase(phase);
    });
  }

  const randomCode = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(codeLength));
    return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
  };

  dealButton?.addEventListener("click", () => {
    if (dealing || !alphabet || tiles.length !== codeLength) return;
    const current = tiles.map((tile) => tile.textContent).join("");
    let code = randomCode();
    while (code === current) code = randomCode();
    const finish = () => {
      codeDisplay?.setAttribute("aria-label", `Room code ${code}`);
      if (sketch.dataset.phase === "lobby") {
        text("[data-room-status]", `Dealt ${code}.${skippedNote}`);
      }
      dealing = false;
    };
    if (reducedMotion.matches) {
      tiles.forEach((tile, index) => (tile.textContent = code[index] ?? ""));
      finish();
      return;
    }
    dealing = true;
    tiles.forEach((tile, index) => {
      window.setTimeout(() => {
        tile.classList.remove("is-flipping");
        void tile.offsetWidth;
        tile.classList.add("is-flipping");
        window.setTimeout(() => (tile.textContent = code[index] ?? ""), 170);
      }, index * 80);
    });
    window.setTimeout(finish, tiles.length * 80 + 340);
  });

  const table = sketch.querySelector<HTMLElement>("[data-room-table]");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (table) {
    table.addEventListener("pointermove", (event) => {
      if (reducedMotion.matches || !finePointer.matches) return;
      const bounds = table.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      table.style.setProperty("--tilt-x", `${(-y * 5).toFixed(2)}deg`);
      table.style.setProperty("--tilt-y", `${(x * 7).toFixed(2)}deg`);
    });
    table.addEventListener("pointerleave", () => {
      table.style.removeProperty("--tilt-x");
      table.style.removeProperty("--tilt-y");
    });
  }
}

const poppy = document.querySelector<HTMLElement>("[data-poppy]");
if (poppy) {
  const result = poppy.querySelector<HTMLElement>("[data-poppy-result]");
  const reset = poppy.querySelector<HTMLButtonElement>("[data-poppy-reset]");
  const choices = [...poppy.querySelectorAll<HTMLInputElement>("input[name='poppy-answer']")];
  const prompt = result?.textContent ?? "";
  for (const choice of choices) {
    choice.addEventListener("change", () => {
      poppy.dataset.revealed = "";
      const author = choice.dataset.author;
      if (result) {
        result.textContent = author
          ? `Fooled! That one was ${author}’s bluff. Otters hold pups for ransom.`
          : "The truth, at last! Otters really do hold pups for ransom.";
      }
      if (reset) reset.hidden = false;
    });
  }
  reset?.addEventListener("click", () => {
    delete poppy.dataset.revealed;
    for (const choice of choices) choice.checked = false;
    if (result) result.textContent = prompt;
    reset.hidden = true;
    choices[0]?.focus();
  });
}

for (const heading of document.querySelectorAll<HTMLHeadingElement>(".prose :is(h2, h3)[id]")) {
  const anchor = document.createElement("a");
  anchor.className = "heading-anchor";
  anchor.href = `#${heading.id}`;
  anchor.textContent = "#";
  anchor.setAttribute("aria-label", `Copy link to “${heading.textContent?.trim() ?? ""}”`);
  anchor.addEventListener("click", () => {
    void copyText(location.origin + location.pathname + anchor.hash, "Section link copied");
  });
  heading.append(anchor);
}
