import { createTheme, THEME_MODES } from "./manaburn/src/theme.mjs";

const theme = createTheme();
const toggle = document.querySelector("#appearance");
const canvas = document.querySelector("#table-field");
let field;
function sync() {
  const index = THEME_MODES.indexOf(theme.preference);
  const next = THEME_MODES[(index + 1) % 3];
  document.documentElement.dataset.look = theme.resolved;
  if (!toggle) return;
  toggle.textContent = ["◐", "☼", "☾"][index];
  toggle.title = "Theme · " + theme.preference + ". Switch to " + next;
  toggle.setAttribute("aria-label", toggle.title);
  field?.setTheme(theme.resolved);
}
sync();
theme.subscribe(sync);
toggle?.addEventListener("click", () =>
  theme.set(THEME_MODES[(THEME_MODES.indexOf(theme.preference) + 1) % 3]),
);
const examples = document.querySelector(".code-switcher [role=tablist]");
if (examples) {
  const { mountPillBar } = await import("./manaburn/src/navigation.mjs");
  const panels = examples.closest(".code-window").querySelectorAll('[role="tabpanel"]');
  mountPillBar(examples, (_, { button }) => {
    for (const panel of panels) panel.hidden = panel.id !== button.getAttribute("aria-controls");
  });
}
if (canvas) {
  const { mountField } = await import("./manaburn/src/field.mjs");
  const box = canvas.parentElement;
  field = mountField(box, canvas, theme.resolved);
  field.setForm("organic");
  box.addEventListener("pointermove", (e) => {
    const rect = box.getBoundingClientRect();
    field.pointer(e.clientX - rect.left, e.clientY - rect.top);
  });
  box.addEventListener("pointerleave", () => field.leave());
}
