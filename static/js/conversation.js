const tutorOrb = new ConceptMotion.Orb(document.querySelector("#orb canvas"));
const orb = document.getElementById("orb");
let micOn = false,
  stream,
  recognition,
  recorder,
  ctx,
  inputMeter,
  echo = false,
  turn = 0;
function mode(value) {
  orb.dataset.mode = value;
  const state = value.toLowerCase();
  tutorOrb.set(
    ["thinking", "speaking", "listening"].includes(state) ? state : "idle",
  );
  document.getElementById("mode").textContent = value;
}
function audioReady() {
  if (!window.AudioContext) return;
  ctx ??= new AudioContext();
  ctx.resume().catch(() => {});
}
window.observeNarration = (el) => {
  if (ctx?.state !== "running") return;
  tutorOrb.attach(ctx, el);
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
  clearInterval(monitorTimer);
  recognition?.abort();
  recognition = null;
  if (recorder?.state === "recording") recorder.stop();
  stream?.getTracks().forEach((t) => t.stop());
  tutorOrb.disconnectMic();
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
        tutorOrb.attach(ctx, null, s);
        inputMeter = tutorOrb.input;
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
    monitorTimer = setInterval(monitor, 17);
  } catch {
    if (id === turn) {
      endMic();
      notify(
        "Allow microphone access or type your question in the lesson outline.",
      );
    }
  }
};
let monitorTimer;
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
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && micOn) endMic();
});
window.addEventListener("pagehide", () => {
  endMic();
  Voice.cancel();
});
