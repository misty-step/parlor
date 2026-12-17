const ticket = document.querySelector<HTMLElement>("#film");
if (ticket) {
  const preview = ticket.querySelector<HTMLAnchorElement>(".preview")!;
  const player = ticket.querySelector<HTMLElement>(".player")!;
  const video = player.querySelector("video")!;
  const error = player.querySelector<HTMLElement>('[role="status"]')!;
  const file = error.querySelector("a")!;

  preview.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    const tall = window.matchMedia("(max-aspect-ratio: 4/5)").matches;
    ticket.classList.toggle("tall", tall);
    preview.hidden = true;
    player.hidden = false;
    error.hidden = true;
    file.href = tall ? preview.dataset.tall! : preview.href;
    video.src = file.href;
    // Start within the user gesture. Native controls remain if playback is blocked.
    void video.play().catch(() => {});
    video.focus({ preventScroll: true });
    ticket.scrollIntoView({ block: "nearest", behavior: "instant" });
  });

  video.addEventListener("error", () => {
    error.hidden = false;
  });
  player.querySelector("button")!.addEventListener("click", () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
    player.hidden = true;
    ticket.classList.remove("tall");
    preview.hidden = false;
    preview.focus({ preventScroll: true });
  });

  // Keep the page usable without leaving a soundtrack playing behind the games.
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting && document.pictureInPictureElement !== video) video.pause();
  }).observe(video);
}
