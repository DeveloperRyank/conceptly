window.ConceptMotion = (() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Only an explicit lesson preference can override the device setting.
  const preference = "conceptly.lesson.motion";
  const html = document.documentElement;
  try {
    if (localStorage.getItem(preference) === "on") html.dataset.lessonMotion = "on";
  } catch {}
  const lessonStill = () => reduced.matches && html.dataset.lessonMotion !== "on";
  function setLessonMotion(enabled) {
    if (enabled) html.dataset.lessonMotion = "on";
    else delete html.dataset.lessonMotion;
    try {
      if (enabled) localStorage.setItem(preference, "on");
      else localStorage.removeItem(preference);
    } catch {}
    window.dispatchEvent(new Event("lessonmotionchange"));
  }
  function point(el, e) {
    const b = el.getBoundingClientRect();
    const x = e ? e.clientX - b.left : b.width / 2,
      y = e ? e.clientY - b.top : b.height / 2;
    el.style.setProperty("--cm-x", x + "px");
    el.style.setProperty("--cm-y", y + "px");
  }
  function Bloom(el, follow = false) {
    el.classList.add(follow ? "cm-halo" : "cm-bloom");
    function press(e) {
      if (el.matches(":disabled")) return;
      point(el, e);
      el.classList.add("lit");
    }
    function release() {
      el.classList.remove("lit", "cm-down");
    }
    el.addEventListener("pointerdown", press);
    if (follow) el.addEventListener("pointermove", press);
    for (const type of ["pointerup", "pointerleave", "pointercancel", "blur"])
      el.addEventListener(type, release);
    el.addEventListener("keydown", (e) => {
      if (!e.repeat && ["Enter", " "].includes(e.key)) {
        press();
        el.classList.add("cm-down");
      }
    });
    el.addEventListener("keyup", release);
  }
  const Halo = (el) => Bloom(el, true);
  function observe(el, change) {
    let visible = false;
    const sync = () => change(visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }
  function Ring(el) {
    el.classList.add("cm-ring");
    if (window.CSS?.registerProperty) el.classList.add("cm-spin");
    return observe(el, (active) => el.classList.toggle("cm-away", !active));
  }
  function SpringToggle(input) {
    input.setAttribute("role", "switch");
    input.parentElement.classList.add("cm-toggle");
    const track = document.createElement("span");
    track.className = "cm-track";
    input.after(track);
  }
  function SlidingPill(group, change = () => {}) {
    group.classList.add("cm-pill");
    const indicator = document.createElement("i");
    group.prepend(indicator);
    const buttons = [...group.querySelectorAll("button,a")];
    function position(animate = false) {
      const active = buttons.find((b) =>
        b.matches("[aria-pressed=true],.active"),
      );
      if (!active) return;
      const before = indicator.getBoundingClientRect(),
        w = active.offsetWidth,
        x = active.offsetLeft;
      if (
        !animate &&
        indicator.offsetWidth === w &&
        indicator.style.transform === "translateX(" + x + "px)"
      )
        return;
      indicator.getAnimations().forEach((a) => a.cancel());
      indicator.style.width = w + "px";
      indicator.style.transform = "translateX(" + x + "px)";
      if (animate && !reduced.matches && w && before.width) {
        const from = before.left - indicator.getBoundingClientRect().left + x;
        indicator.animate(
          [
            {
              transform:
                "translateX(" + from + "px) scaleX(" + before.width / w + ")",
            },
            { transform: "translateX(" + x + "px)" },
          ],
          {
            duration: parseFloat(
              getComputedStyle(group).getPropertyValue("--cm-slide"),
            ),
            easing: getComputedStyle(group)
              .getPropertyValue("--cm-spring")
              .trim(),
          },
        );
      }
    }
    buttons.forEach((b) =>
      b.addEventListener("click", (event) => {
        if (b.matches("a")) {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
          buttons.forEach((item) =>
            item.classList.toggle("active", item === b),
          );
          position(true);
          return;
        }
        if (b.getAttribute("aria-pressed") === "true") return;
        buttons.forEach((item) =>
          item.setAttribute("aria-pressed", String(b === item)),
        );
        position(true);
        change(b.value);
      }),
    );
    position();
    const resize = new ResizeObserver(() => position());
    resize.observe(group);
    document.fonts.ready.then(() => position());
    return () => resize.disconnect();
  }
  class Orb {
    constructor(canvas) {
      this.canvas = canvas;
      const size = canvas.width;
      canvas.width = canvas.height = size * 2;
      this.ctx = canvas.getContext("2d");
      this.ctx.scale(size / 100, size / 100);
      this.state = "idle";
      this.amp = 0.06;
      this.buffer = new Float32Array(512);
      this.sync = () => {
        cancelAnimationFrame(this.frame);
        if (this.active) this.draw(performance.now());
      };
      this.stop = observe(canvas, (active) => {
        this.active = active;
        this.sync();
      });
      reduced.addEventListener("change", this.sync);
      window.addEventListener("lessonmotionchange", this.sync);
    }
    set(state) {
      this.state = state;
      this.mute();
      this.sync();
    }
    mute() {
      this.stream
        ?.getAudioTracks()
        .forEach(
          (track) =>
            (track.enabled =
              this.state !== "speaking" ||
              track.getSettings().echoCancellation === true),
        );
    }
    attach(context, audio, stream) {
      if (audio && audio !== this.audio) {
        this.output?.disconnect();
        this.audio = audio;
        this.output = context.createAnalyser();
        context.createMediaElementSource(audio).connect(this.output);
        this.output.connect(context.destination);
      }
      if (stream) {
        this.disconnectMic();
        this.stream = stream;
        this.input = context.createAnalyser();
        this.mic = context.createMediaStreamSource(stream);
        this.mic.connect(this.input);
        this.mute();
      }
    }
    disconnectMic() {
      this.mic?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.input = this.stream = this.mic = null;
    }
    level(node) {
      if (!node) return 0;
      node.getFloatTimeDomainData(this.buffer);
      let sum = 0;
      for (const x of this.buffer) sum += x * x;
      return Math.min(1, 7 * Math.sqrt(sum / this.buffer.length));
    }
    draw(now) {
      const still = this.canvas.closest("#studio") ? lessonStill() : reduced.matches,
        t = still ? 0 : now / 1000,
        thinking = this.state === "thinking";
      const gate =
        this.output && !this.audio.paused
          ? Math.min(1, this.level(this.output) * 3)
          : 1;
      const target = thinking
        ? 0.14
        : this.state === "listening"
          ? this.level(this.input)
          : this.state === "speaking"
            ? (0.3 + 0.35 * Math.abs(Math.sin(6.3 * t) * Math.sin(1.9 * t))) *
                gate +
              0.05
            : 0.06;
      this.amp = still
        ? { idle: 0.06, thinking: 0.14, listening: 0.32, speaking: 0.52 }[
            this.state
          ]
        : this.amp + (target - this.amp) * 0.18;
      const a = this.amp,
        c = this.ctx;
      c.clearRect(0, 0, 200, 200);
      const halo = c.createRadialGradient(100, 100, 28, 100, 100, 100);
      halo.addColorStop(0, "rgba(255,121,108," + (0.3 + a * 0.5) + ")");
      halo.addColorStop(1, "rgba(255,121,108,0)");
      c.fillStyle = halo;
      c.fillRect(0, 0, 200, 200);
      for (let k = 0; k < 3; k++) {
        c.beginPath();
        for (let j = 0; j < 120; j++) {
          const angle = (j * Math.PI) / 60,
            u = angle + k,
            v = t + k;
          const noise =
            Math.sin(3 * u + 2.1 * v) +
            0.6 * Math.sin(5 * u - 1.7 * v) +
            0.35 * Math.sin(8 * u + 3.3 * v);
          const bump = thinking
            ? Math.max(0, Math.cos(angle - 3 * t)) * 0.6
            : 0;
          const r =
            50 +
            k * 8 +
            a * 24 * (noise * 0.5 + bump) +
            Math.sin(1.3 * t + k) * 2.4;
          c.lineTo(100 + r * Math.cos(angle), 100 + r * Math.sin(angle));
        }
        c.closePath();
        c.lineWidth = [1.8, 1.4, 1][k];
        c.strokeStyle = ["#f6f3eef2", "#ff9b9099", "#f6f3ee47"][k];
        c.stroke();
      }
      const radius = 42 + a * 9,
        core = c.createRadialGradient(86, 85, 1, 100, 100, radius);
      core.addColorStop(0, "#F6F3EE");
      core.addColorStop(0.52, "#ffaba2");
      core.addColorStop(1, "#ff796c");
      c.beginPath();
      c.arc(100, 100, radius, 0, 2 * Math.PI);
      c.fillStyle = core;
      c.fill();
      if (!still) this.frame = requestAnimationFrame((time) => this.draw(time));
    }
    destroy() {
      this.stop();
      cancelAnimationFrame(this.frame);
      reduced.removeEventListener("change", this.sync);
      window.removeEventListener("lessonmotionchange", this.sync);
      this.disconnectMic();
      this.output?.disconnect();
    }
  }
  return { lessonStill, setLessonMotion, Bloom, Halo, Ring, SpringToggle, SlidingPill, Orb };
})();
