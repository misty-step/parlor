const ticket = document.querySelector<HTMLAnchorElement>("#film");
const screening = document.querySelector<HTMLDialogElement>("#screening");
const video = screening?.querySelector("video");

if (ticket && screening && video && typeof screening.showModal === "function") {
  const error = screening.querySelector<HTMLElement>('[role="status"]')!;
  const file = error.querySelector("a")!;
  ticket.setAttribute("aria-haspopup", "dialog");
  ticket.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    const tall = window.matchMedia("(max-aspect-ratio: 4/5)").matches;
    screening.classList.toggle("tall", tall);
    error.hidden = true;
    file.href = tall ? ticket.dataset.tall! : ticket.href;
    screening.showModal();
    video.src = file.href;
    // Keep the native controls available if the browser requires another tap.
    void video.play().catch(() => {});
  });
  video.addEventListener("error", () => {
    error.hidden = false;
  });
  screening.querySelector("button")?.addEventListener("click", () => screening.close());
  screening.querySelector("[data-after-film]")?.addEventListener("click", () => screening.close());
  screening.addEventListener("click", (event) => {
    if (event.target === screening) screening.close();
  });
  screening.addEventListener("close", () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  });
}
