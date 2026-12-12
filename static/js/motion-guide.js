(() => {
  const root = document.querySelector("#motion-guide");
  const get = (s) => root.querySelector(s);
  const { Orb, Halo, Bloom, Ring, SpringToggle, SlidingPill } = ConceptMotion;
  const orb = new Orb(get("canvas")),
    mic = get("#mg-mic"),
    audio = get("audio"),
    note = get("#mg-note");
  const notes = {
    idle: "Ready for a question.",
    thinking: "Preparing an explanation.",
    speaking: "Previewing speech rhythm.",
    listening: "Test the microphone to see your voice.",
  };
  let context, url;
  const sound = async () => {
    context ??= new AudioContext();
    await context.resume();
    return context;
  };
  function stopMic() {
    orb.disconnectMic();
    mic.textContent = "Test microphone";
    mic.setAttribute("aria-pressed", "false");
  }
  function select(state) {
    if (state !== "speaking") audio.pause();
    if (state !== "listening") stopMic();
    orb.set(state);
    note.textContent = notes[state];
  }
  SlidingPill(get(".mg-rail"), select);
  const choose = (state) => get('[value="' + state + '"]').click();
  mic.onclick = async () => {
    if (orb.stream) {
      stopMic();
      choose("idle");
      return;
    }
    mic.disabled = true;
    choose("listening");
    try {
      const ctx = await sound();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true },
      });
      if (orb.state !== "listening") {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      orb.attach(ctx, null, stream);
      mic.textContent = "Stop microphone";
      mic.setAttribute("aria-pressed", "true");
      note.textContent = "Listening locally. Audio stays on this device.";
    } catch {
      note.textContent = "Microphone unavailable. Check browser permissions.";
    } finally {
      mic.disabled = false;
    }
  };
  get("#mg-file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (url) URL.revokeObjectURL(url);
    audio.src = url = URL.createObjectURL(file);
    audio.hidden = false;
    try {
      orb.attach(await sound(), audio);
      await audio.play();
    } catch {
      note.textContent = "Unable to play that file. Try a WAV or MP3.";
    }
  };
  audio.onplay = () => {
    choose("speaking");
    note.textContent = "Following the audio level.";
  };
  audio.onpause = () => {
    if (orb.state === "speaking" && audio.paused) choose("idle");
  };
  addEventListener("pagehide", () => {
    stopMic();
    audio.pause();
  });
  root.querySelectorAll(".mg-btn:not(.cm-halo)").forEach((el) => Bloom(el));
  root.querySelectorAll(".cm-ring").forEach((el) => {
    Ring(el);
    el.onclick = () =>
      el.setAttribute("aria-pressed", String(el.classList.toggle("on")));
  });
  root.querySelectorAll(".cm-halo").forEach(Halo);
  root.querySelectorAll("[data-toggle]").forEach(SpringToggle);
  const keys = root.querySelectorAll(".cm-key");
  keys.forEach(
    (el) =>
      (el.onclick = () =>
        keys.forEach((key) =>
          key.setAttribute("aria-pressed", String(key === el)),
        )),
  );
})();
