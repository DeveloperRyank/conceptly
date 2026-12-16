// Shared narrator: server-side neural TTS (Edge/Gemini) with a browser
// speechSynthesis fallback. Both paths honour the same done/onEnd contract so
// callers can auto-advance and resume exactly where they paused.
//
// elapsed() is what lets a player treat the voice as a clock rather than as an event:
// it reports how much of the sentence has actually been said, in sentence-seconds, so a
// whiteboard can be positioned against the words instead of against a timer that drifts.

window.Voice = (function () {
  const space = typeof VOICE_SPACE !== "undefined" && VOICE_SPACE;
  let audioEl = null;
  let token = 0;
  let done = true;
  let rate = 1.0;
  let blocked = false;   // browser refused to play audio (no user gesture yet)
  let serverDownUntil = 0;  // /api/tts failed recently; go straight to the browser voice
  let speechPath = null;    // "clip" | "browser" | null — decides how elapsed() is measured
  let speechStart = 0;      // performance.now() when the current line began
  let pauseAt = 0;          // performance.now() when it was paused, 0 while talking
  let paused = false;
  let started = false;
  let wordProgress = 0;
  let lineLength = 1;
  let heard = 0;            // sentence-seconds reported so far, kept after the line ends

  const useServer = () => typeof SERVER_TTS !== "undefined" && SERVER_TTS;
  const hasBrowser = () => typeof window !== "undefined" && "speechSynthesis" in window;

  function setRate(r) {
    rate = r;
    if (audioEl) audioEl.playbackRate = r;
  }

  function stopAudio() {
    if (audioEl) {
      try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) { /* already gone */ }
      audioEl.onended = null;
      audioEl.onerror = null;
      audioEl = null;
    }
  }

  function cancel() {
    token++;                       // invalidate any in-flight server fetch
    stopAudio();
    if (hasBrowser() && speechSynthesis.speaking) speechSynthesis.cancel();
    done = true;
    paused = false;
  }

  function pause() {
    paused = true;
    if (audioEl) { try { audioEl.pause(); } catch (e) { /* ignore */ } return; }
    pauseAt = performance.now();
    if (hasBrowser()) speechSynthesis.pause();
  }

  function resume() {
    paused = false;
    if (audioEl) { const p = audioEl.play(); if (p && p.catch) p.catch(() => {}); return; }
    // The browser voice has no position to read, so its clock is wall time: freeze the
    // paused stretch out of it rather than letting the sentence run ahead of the ink.
    if (pauseAt) speechStart += performance.now() - pauseAt;
    pauseAt = 0;
    if (hasBrowser()) speechSynthesis.resume();
  }

  // ---------- how far the sentence has actually got ----------

  /** Sentence-seconds spoken so far — the number a board can be positioned against. */
  function elapsed() {
    if (speechPath === "clip") {
      if (audioEl && isFinite(audioEl.currentTime)) heard = audioEl.currentTime;
    } else if (speechPath === "browser" && !done) {
      heard = Math.max(heard, (((pauseAt || performance.now()) - speechStart) / 1000) * rate);
    }
    return heard;
  }

  function beginLine() {
    speechPath = null;
    started = false;
    paused = false;
    wordProgress = 0;
    speechStart = performance.now();
    pauseAt = 0;
    heard = 0;
  }

  function browserSpeak(text, tk, onEnd) {
    if (!hasBrowser() || !text) { done = true; if (onEnd) onEnd(); return; }
    speechPath = "browser";
    const u = new SpeechSynthesisUtterance(text);
    {
      // Keep a consistent English speaker when server narration is unavailable.
      const choices = speechSynthesis.getVoices().filter(v => /^en[-_]/i.test(v.lang));
      const rank = v => (/natural|neural|premium|enhanced/i.test(v.name) ? 8 : 0)
        + (/^en[-_]US/i.test(v.lang) ? 24 : 0) + (/\b(guy|david|aaron|alex|andrew|ryan|christopher|josh|male)\b/i.test(v.name) ? 14 : 0)
        + (v.default ? 1 : 0);
      const best = choices.sort((a,b) => rank(b)-rank(a))[0];
      if (best) u.voice = best;
      u.lang = best?.lang || "en-US";
      u.pitch = /\?$/.test(text) ? 1.04 : 1.0;
    }
    u.rate = rate * (/\?$/.test(text) ? .96 : 1);
    lineLength = text.length;
    u.onstart = () => { if (tk === token) { blocked = false; started = true; speechStart = performance.now(); if (paused) speechSynthesis.pause(); } };
    u.onboundary = (e) => { if (tk === token && e.charIndex >= 0) wordProgress = Math.max(wordProgress, e.charIndex / lineLength); };
    const finish = () => { if (tk === token && !done) { done = true; if (onEnd) onEnd(); } };
    u.onend = finish;
    u.onerror = () => { if (tk === token) blocked = true; finish(); };
    speechSynthesis.speak(u);
    // Chrome drops speechSynthesis outright without a user gesture (and a few browsers
    // never fire onend). If nothing is actually talking shortly after, say so —
    // otherwise callers waiting on isDone() would hang forever.
    setTimeout(() => {
      if (tk !== token || done || paused) return;
      if (!speechSynthesis.speaking) { blocked = true; finish(); }
    }, 1500);
  }

  // ---------- 2.5: a line already paid for is never fetched twice ----------
  // Scrubbing back, replaying a step and the auto-advance all ask for the same clips.
  // A dozen covers one lesson; the oldest is dropped when a newer one arrives.
  const CLIPS_KEPT = 12;
  const clips = new Map();          // narration text -> object URL

  function clipFor(text) {
    const url = clips.get(text);
    if (!url) return null;
    clips.delete(text);             // re-insert last so the map stays oldest-first
    clips.set(text, url);
    return url;
  }

  function rememberClip(text, url) {
    clips.set(text, url);
    while (clips.size > CLIPS_KEPT) {
      const oldest = clips.keys().next().value;
      URL.revokeObjectURL(clips.get(oldest));
      clips.delete(oldest);
    }
  }

  function playClip(url, text, tk, onEnd) {
    stopAudio();
    speechPath = "clip";
    audioEl = new Audio(url);
    window.observeNarration?.(audioEl);
    audioEl.playbackRate = rate;
    audioEl.onplaying = () => { if (tk === token) started = true; };
    const finish = () => { if (tk === token && !done) { done = true; audioEl = null; if (onEnd) onEnd(); } };
    audioEl.onended = finish;
    audioEl.onerror = () => { if (tk === token) { audioEl = null; browserSpeak(text, tk, onEnd); } };
    const p = paused ? null : audioEl.play();
    if (p && p.then) {
      p.then(() => { if (tk === token) blocked = false; })
       .catch((e) => {
          if (tk !== token) return;
          if (e && e.name === "NotAllowedError") blocked = true;
          audioEl = null;
          browserSpeak(text, tk, onEnd);
        });
    }
  }

  async function serverSpeak(text, tk, onEnd, live) {
    // A prepared clip plays immediately. Give uncached live replies a short
    // head start, then use device speech while the neural clip warms.
    if (live && hasBrowser() && !clips.has(text)) {
      preload(text);
      await Promise.race([preloading.get(text),new Promise(resolve=>setTimeout(resolve,700))]);
      if (tk!==token) return;
      if (!clips.has(text)) { browserSpeak(text,tk,onEnd); return; }
    }
    if(preloading.has(text)){
      await Promise.race([preloading.get(text),new Promise(resolve=>setTimeout(resolve,space ? 8500 : 850))]);
      if(tk!==token)return;
      if(!clips.has(text)){browserSpeak(text,tk,onEnd);return}
    }
    const remembered = clipFor(text);
    if (remembered) { playClip(remembered, text, tk, onEnd); return; }
    try {
      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(space ? 10000 : 5500),
      });
      if (tk !== token) return;
      if (resp.status === 204) {          // server narrator is still generating this line
        browserSpeak(text, tk, onEnd);    // speak it now; don't blacklist the server
        return;
      }
      if (!resp.ok) throw new Error("tts " + resp.status);
      const blob = await resp.blob();
      if (tk !== token) return;                       // superseded while fetching
      const url = URL.createObjectURL(blob);
      rememberClip(text, url);
      playClip(url, text, tk, onEnd);
    } catch (e) {
      if (tk !== token) return;
      serverDownUntil = Date.now() + 60000;            // don't pay the round-trip every step
      browserSpeak(text, tk, onEnd);                   // network / provider failure -> browser voice
    }
  }

  function speak(text, onEnd, live=false) {
    if (!text) { done = true; speechPath = null; if (onEnd) onEnd(); return; }
    const tk = ++token;
    stopAudio();
    if (hasBrowser() && speechSynthesis.speaking) speechSynthesis.cancel();
    done = false;
    beginLine();
    if (useServer() && Date.now() >= serverDownUntil) serverSpeak(text, tk, onEnd, live);
    else browserSpeak(text, tk, onEnd);
  }

  // The line a scrub or a resume is about to need should already be paid for: a lesson
  // whose clock waits on a round trip is a lesson whose hand stops moving.
  const preloading = new Map();

  function preload(text) {
    const line = String(text || "").trim();
    if (!line || !useServer() || clips.has(line) || preloading.has(line)) return;
    if (Date.now() < serverDownUntil) return;
    const job=fetch("/api/tts", {
      method: "POST",
      headers: csrfHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ text: line }),
      signal: AbortSignal.timeout(space ? 12000 : 6000),
    }).then((resp) => {
      if (resp.status === 204) throw new Error("still warming");  // not worth a URL yet
      if (!resp.ok) throw new Error("tts " + resp.status);
      return resp.blob();
    }).then((blob) => {
      if (!clips.has(line)) rememberClip(line, URL.createObjectURL(blob));
    }).catch(() => { /* spoken later, fetched then */ })
      .finally(() => { preloading.delete(line); });
    preloading.set(line,job);
  }

  return {
    speak,
    cancel,
    pause,
    resume,
    setRate,
    elapsed,
    progress: (estimatedSeconds) => {
      if (done) return 1;
      if (!started) return 0;
      if (speechPath === "clip" && audioEl && isFinite(audioEl.duration) && audioEl.duration > 0)
        return Math.min(0.999, audioEl.currentTime / audioEl.duration);
      // Word boundaries are preferred. Browsers without them use a bounded estimate.
      return Math.min(0.98, Math.max(wordProgress, elapsed() / Math.max(1, estimatedSeconds * rate)));
    },
    preload,
    hasStarted: () => started,
    isPlaying: () => started && !done && (audioEl ? !audioEl.paused && !audioEl.ended
      : hasBrowser() && speechSynthesis.speaking),
    isDone: () => done,
    isBlocked: () => blocked,
    available: () => useServer() || hasBrowser(),
  };
})();
