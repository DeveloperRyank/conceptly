// Only authenticated server audio can narrate. A missing clip never delegates
// to the device or counts as a completed sentence.
window.Voice = (() => {
  const clips = new Map(),
    pending = new Map();
  let player = null,
    stallTimer,
    current = null,
    audio = null,
    paused = false,
    blocked = false,
    rate = 1,
    started = false;
  const available = () => typeof SERVER_TTS !== "undefined" && SERVER_TTS;
  function split(text) {
    const parts = [];
    let rest = String(text || "").trim();
    while (rest.length > 450) {
      const block = rest.slice(0, 450);
      let end = Math.max(
        block.lastIndexOf(". "),
        block.lastIndexOf("? "),
        block.lastIndexOf("! "),
      );
      if (end < 180) end = block.lastIndexOf(" ");
      if (end < 1) end = 449;
      parts.push(rest.slice(0, end + 1).trim());
      rest = rest.slice(end + 1).trim();
    }
    if (rest) parts.push(rest);
    return parts.filter((part) => /[\p{L}\p{N}]/u.test(part));
  }
  function forget(text) {
    const url = clips.get(text);
    if (url) URL.revokeObjectURL(url);
    clips.delete(text);
  }
  // Give the current line priority over speculative clips. Keep one synthesis in flight.
  const queue = [];
  let busy = false;
  const active = (text) => current?.parts[current.index] === text;
  async function request(text) {
    if (!available()) throw Error("Narration is unavailable.");
    const delays = [550, 1400, 3000];
    for (let attempt = 0; ; attempt++) {
      let transient = true;
      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: csrfHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(
            typeof VOICE_SPACE !== "undefined" && VOICE_SPACE ? 40000 : 12000,
          ),
        });
        if (response.ok && response.status !== 204) {
          const blob = await response.blob();
          if (!blob.size || !blob.type.startsWith("audio/"))
            throw Error("Invalid narration clip.");
          const url = URL.createObjectURL(blob);
          clips.set(text, url);
          while (clips.size > 20) forget(clips.keys().next().value);
          return url;
        }

        transient =
          [204, 408, 429].includes(response.status) || response.status >= 500;
        throw Error("Narration could not load.");
      } catch (error) {
        if (!transient || attempt >= delays.length || !active(text))
          throw error;
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        if (!active(text)) throw error;
      }
    }
  }
  async function pump() {
    if (busy || !queue.length) return;
    const k = queue.findIndex((item) => active(item.text));
    const item = queue.splice(k < 0 ? 0 : k, 1)[0];
    busy = true;
    try {
      item.resolve(await request(item.text));
    } catch (error) {
      item.reject(error);
    } finally {
      pending.delete(item.text);
      busy = false;
      pump();
    }
  }
  function clip(text) {
    if (clips.has(text)) return Promise.resolve(clips.get(text));
    if (!pending.has(text)) {
      const promise = new Promise((resolve, reject) =>
        queue.push({ text, resolve, reject }),
      );
      pending.set(text, promise);
      pump();
    }
    return pending.get(text);
  }
  function preload(text) {
    const first = split(text)[0];
    if (first && available() && pending.size < 4) clip(first).catch(() => {});
  }
  function stop() {
    clearTimeout(stallTimer);
    if (!audio) return;
    audio.ontimeupdate = audio.onplaying = audio.onended = audio.onerror = null;
    audio.pause();
    audio = null;
  }
  function cancel() {
    current = null;
    stop();
    paused = blocked = started = false;
  }
  function failed(job, error) {
    if (job !== current || blocked) return;
    blocked = true;
    const permission = error?.name === "NotAllowedError";
    if (!permission) forget(job.parts[job.index]);
    stop();
    window.onNarrationBlocked?.(permission);
  }
  function play(job) {
    const el = audio;
    if (!el || paused) return;
    el.ontimeupdate = () => {
      clearTimeout(stallTimer);
      if (!paused) stallTimer = setTimeout(() => failed(job), 15000);
    };
    el.ontimeupdate();
    try {
      el.play()?.catch((e) => {
        if (el === audio && job === current) failed(job, e);
      });
    } catch (e) {
      failed(job, e);
    }
  }
  function attach(job, url) {
    if (job !== current) return;
    // A single media element keeps the original autoplay permission and
    // audio graph across sentences, questions and answers.
    player ??= new Audio();
    const el = (audio = player);
    el.src = url;
    el.playbackRate = rate;
    try {
      window.observeNarration?.(el);
    } catch {
      /* A failed visual meter must not stop audio. */
    }
    el.onplaying = () => {
      if (el === audio) started = true;
    };
    el.onerror = () => {
      if (el === audio) failed(job);
    };
    el.onended = () => {
      if (el !== audio || job !== current) return;
      stop();
      job.index++;
      if (job.index < job.parts.length) load(job);
      else {
        current = null;
        job.end?.();
      }
    };
    play(job);
  }
  function load(job) {
    const text = job.parts[job.index];
    // A cached clip must start synchronously inside an autoplay permission gesture.
    if (clips.has(text)) attach(job, clips.get(text));
    else
      clip(text)
        .then((url) => attach(job, url))
        .catch((e) => failed(job, e));
    if (job.parts[job.index + 1]) preload(job.parts[job.index + 1]);
  }
  function speak(text, end) {
    cancel();
    const parts = split(text);
    if (!parts.length) {
      end?.();
      return;
    }
    current = { parts, index: 0, end };
    load(current);
  }
  function retry() {
    if (!current || !blocked) return;
    blocked = false;
    load(current);
  }
  function elapsed() {
    return audio?.currentTime || 0;
  }
  return {
    speak,
    cancel,
    preload,
    retry,
    finishAsText() {
      if (!blocked || !current) return;
      const end = current.end;
      cancel();
      end?.(true);
    },
    available,
    elapsed,
    pause() {
      paused = true;
      clearTimeout(stallTimer);
      audio?.pause();
    },
    resume() {
      paused = false;
      if (blocked) retry();
      else if (current) play(current);
    },
    setRate(value) {
      rate = value;
      if (audio) audio.playbackRate = value;
    },
    progress(estimate) {
      if (!current) return 1;
      const duration = audio?.duration || estimate * rate;
      const fraction = duration > 0 ? Math.min(0.999, elapsed() / duration) : 0;
      return (current.index + fraction) / current.parts.length;
    },
    isPlaying: () => !!(audio && started && !audio.paused && !audio.ended),
    isDone: () => !current,
    isBlocked: () => blocked,
    hasStarted: () => started,
  };
})();
