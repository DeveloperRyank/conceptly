const orb = document.getElementById("orb");
let micOn = false,
  stream,
  recognition,
  recorder,
  ctx,
  inputMeter,
  outputMeter,
  echo = false,
  turn = 0;
function mode(value) {
  orb.dataset.mode = value;
  document.getElementById("mode").textContent = value;
}
function audioReady() {
  if (!window.AudioContext) return;
  ctx ??= new AudioContext();
  ctx.resume().catch(() => {});
}
window.observeNarration = (el) => {
  if (ctx?.state !== "running") return;
  outputMeter ??= ctx.createAnalyser();
  ctx.createMediaElementSource(el).connect(outputMeter);
  outputMeter.connect(ctx.destination);
};
const samples = new Uint8Array(256);
function amplitude(node) {
  if (!node) return 0;
  node.getByteTimeDomainData(samples);
  return (
    Math.sqrt(
      samples.reduce((a, b) => a + (b - 128) ** 2, 0) / samples.length,
    ) / 128
  );
}
function endMic() {
  turn++;
  micOn = false;
  recognition?.abort();
  recognition = null;
  if (recorder?.state === "recording") recorder.stop();
  stream?.getTracks().forEach((t) => t.stop());
  inputMeter = null;
  orb.setAttribute("aria-pressed", "false");
  mode(Voice.isDone() ? "Ready" : "Speaking");
}
function browserListen(id) {
  const API = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!API) {
    endMic();
    notify(
      "Voice recognition is unavailable. Type a question in the lesson outline.",
    );
    return;
  }
  const rec = (recognition = new API());
  rec.lang = "en-KE";
  rec.continuous = true;
  rec.interimResults = true;
  rec.onspeechstart = () => {
    if (id === turn && (echo || Voice.isDone())) interrupt();
  };
  rec.onresult = (e) => {
    if (id !== turn || (!echo && !Voice.isDone())) return;
    const result = e.results[e.resultIndex];
    const text = cleanInk(result[0].transcript);
    if (!text) return;
    interrupt();
    if (result.isFinal) askTutor(text, "speech");
  };
  rec.onerror = (e) => {
    if (id === turn && !["aborted", "no-speech"].includes(e.error)) {
      endMic();
      notify(
        "Voice recognition stopped. Check microphone access or type in the lesson outline.",
      );
    }
  };
  rec.onend = () =>
    setTimeout(() => {
      if (id === turn && micOn) browserListen(id);
    }, 450);
  rec.start();
}
async function capture(id) {
  const r = (recorder = new MediaRecorder(stream, { mimeType: "audio/webm" }));
  r.ondataavailable = async (e) => {
    if (id !== turn) return;
    try {
      mode("Thinking");
      const res = await fetch("/api/lesson/listen", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "audio/webm" }),
        body: e.data,
        signal: AbortSignal.timeout(12000),
      });
      const data = await readJSON(res);
      if (!res.ok || !data.text) throw Error();
      if (id === turn) askTutor(cleanInk(data.text), "speech");
    } catch {
      if (id === turn) {
        notify(
          "Switching to browser recognition. Please repeat your question.",
        );
        browserListen(id);
      }
    }
  };
  r.start();
  interrupt();
}
orb.onclick = async () => {
  if (micOn) {
    endMic();
    return;
  }
  audioReady();
  const id = ++turn;
  micOn = true;
  orb.setAttribute("aria-pressed", "true");
  try {
    if (navigator.mediaDevices?.getUserMedia) {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (id !== turn) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      echo = !!s.getAudioTracks()[0].getSettings().echoCancellation;
      if (ctx) {
        inputMeter = ctx.createAnalyser();
        ctx.createMediaStreamSource(s).connect(inputMeter);
      }
    }
    if (
      !WHISPER ||
      !inputMeter ||
      !window.MediaRecorder?.isTypeSupported("audio/webm")
    )
      browserListen(id);
    if (!echo) interrupt();
    mode("Listening");
  } catch {
    if (id === turn) {
      endMic();
      notify(
        "Allow microphone access or type your question in the lesson outline.",
      );
    }
  }
};
let lastContour = 0;
let loud = 0,
  quiet = 0;
function monitor() {
  const speaking = !Voice.isDone(),
    hear = micOn && (echo || !speaking);
  if (stream?.active) stream.getAudioTracks()[0].enabled = hear;
  const level = hear ? amplitude(inputMeter) : 0;
  if (
    hear &&
    WHISPER &&
    !recognition &&
    inputMeter &&
    window.MediaRecorder?.isTypeSupported("audio/webm")
  ) {
    loud = level > 0.045 ? loud + 1 : 0;
    quiet = level > 0.025 ? 0 : quiet + 1;
    if (
      loud === 6 &&
      recorder?.state !== "recording" &&
      orb.dataset.mode !== "Thinking"
    )
      capture(turn);
    if (recorder?.state === "recording" && quiet > 42) recorder.stop();
  }
  const power =
    level ||
    (speaking
      ? amplitude(outputMeter) ||
        0.035 * (1 + Math.sin(performance.now() / 110))
      : 0);
  if (
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    performance.now() - lastContour >= 30 &&
    !document.hidden
  ) {
    lastContour = performance.now();
    const t = performance.now() / 1000;
    const active = orb.dataset.mode;
    const pausedOrb = active === "Paused";
    const energy = pausedOrb ? 0 : Math.min(1, power * 7);
    const motion = active === "Thinking" ? 3 : active === "Listening" ? 1.6 : 1;
    orb.style.setProperty(
      "--level",
      pausedOrb ? 0.88 : 1 + 0.04 * Math.sin(t * 2) + 0.12 * energy,
    );
    orb.querySelectorAll("path").forEach((path, i) => {
      const points = [];
      for (let j = 0; j < 80; j++) {
        const a = (j * Math.PI) / 40;
        const r =
          33 +
          i * 3 +
          (pausedOrb
            ? 0
            : (1.3 + 4 * energy + motion) *
                Math.sin(a * (3 + i) + i + t * motion) +
              1.5 * Math.cos(a * 2 - t * 1.6));
        points.push(
          (50 + r * Math.cos(a)).toFixed(2) +
            "," +
            (50 + r * Math.sin(a)).toFixed(2),
        );
      }
      path.setAttribute("d", "M" + points.join("L") + "Z");
    });
  }
  requestAnimationFrame(monitor);
}
monitor();
window.addEventListener("pagehide", () => {
  endMic();
  Voice.cancel();
});
