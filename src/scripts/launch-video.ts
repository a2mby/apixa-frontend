/**
 * The launch video on the home page.
 *
 * - Plays only while at least a third of it is on screen, and pauses when it leaves.
 * - Under prefers-reduced-motion it never starts by itself: the poster shows with a play button.
 * - Autoplay is muted (browsers require it). Pressing play, or the speaker button, turns sound on.
 * - The visitor can always pause it (WCAG "Pause, Stop, Hide"), and chapter buttons seek to a moment.
 * - Without JavaScript the markup keeps native controls, so the video still works.
 */
export function mountLaunchVideo(): void {
  document.querySelectorAll<HTMLElement>("[data-launch]").forEach((root) => {
    const video = root.querySelector<HTMLVideoElement>("video");
    const toggle = root.querySelector<HTMLButtonElement>("[data-launch-toggle]");
    const sound = root.querySelector<HTMLButtonElement>("[data-launch-sound]");
    if (!video || !toggle || !sound) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    // Whether the video should be playing whenever it is on screen.
    let wanted = !reduced.matches;
    let visible = false;
    // Set once the visitor uses the sound button, so pressing play does not override it.
    let soundChosen = false;

    video.controls = false;
    toggle.hidden = false;
    sound.hidden = false;

    const play = () => {
      video.play().catch(() => {
        // Browsers refuse playback with sound when there was no recent click. Retry muted.
        if (!video.muted) {
          video.muted = true;
          video.play().catch(sync);
          return;
        }
        // Refused even muted (for example Low Power Mode). Leave the play button showing.
        sync();
      });
    };

    const sync = () => {
      const playing = !video.paused && !video.ended;
      root.dataset.state = playing ? "playing" : "paused";
      toggle.setAttribute("aria-label", playing ? "Pause the launch video" : "Play the launch video");
      toggle.setAttribute("aria-pressed", String(playing));
      root.dataset.sound = video.muted ? "off" : "on";
      sound.setAttribute("aria-label", video.muted ? "Turn sound on" : "Turn sound off");
      sound.setAttribute("aria-pressed", String(!video.muted));
    };

    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    video.addEventListener("volumechange", sync);
    sync();

    toggle.addEventListener("click", () => {
      if (video.paused) {
        wanted = true;
        // Pressing play is a choice to watch, so it plays with sound unless the visitor muted it.
        if (!soundChosen) video.muted = false;
        play();
      } else {
        wanted = false;
        video.pause();
      }
    });

    sound.addEventListener("click", () => {
      soundChosen = true;
      video.muted = !video.muted;
      if (!video.muted && video.paused) {
        wanted = true;
        play();
      }
    });

    reduced.addEventListener("change", () => {
      if (reduced.matches) {
        wanted = false;
        video.pause();
      }
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        ([entry]) => {
          visible = entry.isIntersecting;
          if (visible && wanted) play();
          else if (!visible && !video.paused) video.pause();
        },
        { threshold: 0.35 },
      ).observe(video);
    } else {
      visible = true;
      if (wanted) play();
    }

    // Chapters: seek, start playing, and mark the chapter that is showing.
    const chapters = [...document.querySelectorAll<HTMLButtonElement>("[data-seek]")];
    const starts = chapters.map((button) => Number(button.dataset.seek));
    // With preload="none" nothing is loaded until the first play, and a seek before the metadata
    // arrives can be dropped, which restarts the video at 0:00. Hold the target until it can land.
    let target: number | null = null;
    const land = () => {
      if (target === null || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
      video.currentTime = target;
      target = null;
    };
    video.addEventListener("loadedmetadata", land);
    // A failed load or decode resets the element. Reload once and return to where it was.
    let recovered = false;
    video.addEventListener("error", () => {
      if (recovered) return;
      recovered = true;
      if (target === null) target = video.currentTime;
      video.load();
      if (wanted) play();
    });

    for (const [index, button] of chapters.entries()) {
      button.disabled = false;
      button.addEventListener("click", () => {
        target = starts[index];
        land();
        wanted = true;
        play();
        if (!visible) video.scrollIntoView({ block: "center", behavior: reduced.matches ? "auto" : "smooth" });
      });
    }

    let current = -1;
    video.addEventListener("timeupdate", () => {
      let next = 0;
      for (let i = 0; i < starts.length; i++) if (video.currentTime >= starts[i]) next = i;
      if (next === current) return;
      current = next;
      chapters.forEach((button, i) => {
        if (i === next) button.setAttribute("aria-current", "true");
        else button.removeAttribute("aria-current");
      });
    });
  });
}
