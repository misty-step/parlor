const ticket = document.querySelector<HTMLElement>("#film");
if (ticket) {
  const preview = ticket.querySelector<HTMLAnchorElement>(".preview")!;
  const player = ticket.querySelector<HTMLElement>(".player")!;
  const video = player.querySelector("video")!;
  const error = player.querySelector<HTMLElement>('[role="status"]')!;
  const file = error.querySelector("a")!;

  let candidates: string[] = [];
  let attempt = 0;

  const startPlayback = () => {
    void video.play().catch((err: unknown) => {
      if (err instanceof DOMException && err.name === "NotAllowedError" && !video.muted) {
        video.muted = true;
        void video.play().catch(() => {});
      }
    });
  };

  const loadCandidate = (index: number) => {
    const src = candidates[index];
    if (!src) {
      error.hidden = false;
      return;
    }
    attempt = index;
    error.hidden = true;
    video.preload = "auto";
    video.src = src;
    video.load();
    startPlayback();
  };

  preview.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    const tall = window.matchMedia("(max-aspect-ratio: 4/5)").matches;
    const mp4 = tall ? preview.dataset.tall! : preview.href;
    const webm = tall ? preview.dataset.tallWebm : preview.dataset.wideWebm;
    const supportsMp4 = video.canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"') !== "";
    const supportsWebm =
      Boolean(webm) && video.canPlayType('video/webm; codecs="vp9, opus"') !== "";
    // Prefer H.264 MP4 when the browser decodes it, and VP9 WebM on open-source Chromium builds
    // without proprietary H.264 codecs so the film plays instead of stalling at 0:00.
    candidates = supportsMp4 || !supportsWebm || !webm ? (webm ? [mp4, webm] : [mp4]) : [webm, mp4];

    ticket.classList.toggle("tall", tall);
    preview.hidden = true;
    player.hidden = false;
    file.href = mp4;
    loadCandidate(0);
    video.focus({ preventScroll: true });
    ticket.scrollIntoView({ block: "nearest", behavior: "instant" });
  });

  video.addEventListener("error", () => {
    if (player.hidden || !video.getAttribute("src")) return;
    if (attempt + 1 < candidates.length) {
      loadCandidate(attempt + 1);
      return;
    }
    error.hidden = false;
  });

  player.querySelector("button")!.addEventListener("click", () => {
    candidates = [];
    attempt = 0;
    video.pause();
    video.muted = false;
    video.removeAttribute("src");
    video.preload = "none";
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
