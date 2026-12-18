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
  if (navigator.userActivation?.hasBeenActive) ctx.resume().catch(() => {});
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
  rec.onresult = (e) => {
    if (id !== turn) return;
    const result = e.results[e.resultIndex];
    if (result.isFinal) hearSpeech(result[0].transcript, result[0].confidence);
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
      const res = await fetch("/api/lesson/listen", {
        method: "POST",
        headers: csrfHeaders({ "Content-Type": "audio/webm" }),
        body: e.data,
        signal: AbortSignal.timeout(12000),
      });
      const data = await readJSON(res);
      if (!res.ok || !data.text) throw Error();
      if (id === turn) hearSpeech(data.text);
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
}
let optedOut = false;
orb.onclick = () => {
  optedOut = micOn;
  if (micOn) endMic();
  else startConversation();
};
async function startConversation() {
  if (micOn || completed || optedOut || document.hidden) return;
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
      window.SpeechRecognition ||
      window.webkitSpeechRecognition ||
      !WHISPER ||
      !inputMeter ||
      !window.MediaRecorder?.isTypeSupported("audio/webm")
    )
      browserListen(id);
    if (id !== turn || !micOn) return;
    if (Voice.isDone()) mode("Listening");
    monitorTimer = setInterval(monitor, 17);
  } catch {
    if (id === turn) {
      endMic();
      notify(
        "Allow microphone access or type your question in the lesson outline.",
      );
    }
  }
}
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
  else if (!document.hidden && course.length) startConversation();
});
window.addEventListener("pagehide", () => {
  endMic();
  Voice.cancel();
});

// Wait for a complete utterance. Noise levels and interim transcripts never
// pause the board. Filter the tutor's own words before routing student speech.
let lastHeard = "",
  lastHeardAt = 0,
  spokenLine = "";
const recentlySpoken = [];
let answeringMode = false;
function rememberNarration(line) {
  if (spokenLine)
    recentlySpoken.unshift({ line: spokenLine, at: performance.now() });
  recentlySpoken.length = Math.min(3, recentlySpoken.length);
  spokenLine = line;
}
// Detect if we're in answering mode (waiting for student answer)
function isAnsweringMode() {
  return orb.dataset.mode === "Answering";
}
function hearSpeech(raw, confidence) {
  if (
    !micOn ||
    document.hidden ||
    drawer.open ||
    !course.length ||
    tutorRequest !== null
  )
    return;
  const text = cleanInk(raw);
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const words = normalize(text);
  if (!words || (confidence > 0 && confidence < 0.55)) return;
  if (words === lastHeard && performance.now() - lastHeardAt < 1800) return;
  // Recognition can deliver the teacher's last sentence after the next
  // line has started. Do not turn that echo into a new question.
  const tokens = words.split(" ");
  const echoes = recentlySpoken
    .filter((r) => performance.now() - r.at < 3000)
    .map((r) => r.line);
  if (!Voice.isDone() || tokens.length >= 4) echoes.push(spokenLine);
  if (
    echoes.some((line) => {
      const source = normalize(line);
      if (tokens.length < 3) return source === words;
      const vocabulary = new Set(source.split(" "));
      return (
        source.includes(words) ||
        tokens.filter((w) => vocabulary.has(w)).length / tokens.length > 0.86
      );
    })
  )
    return;
  // Handle submit command in answering mode
  if (isAnsweringMode() && /^submit$/.test(words)) {
    const form = document.getElementById("check");
    if (form && !form.hidden) form.requestSubmit();
    return;
  }
  // Classify intent before routing
  const intent = classifyIntent(text);
  const answering = waiting && waiting.kind !== "explore";
  if (intent === "command") {
    askTutor(text, "speech"); // Commands go to tutor for execution
    return;
  }
  if (intent === "unclear") {
    // Ask for clarification, don't grade
    notify("I heard: " + text + ". Please say a full sentence or tap Send.");
    return;
  }
  if (!answering && intent !== "question") return;
  if (
    answering &&
    /^(music|applause|noise|laughter|coughing|silence|inaudible)$/.test(words)
  )
    return;
  lastHeard = words;
  lastHeardAt = performance.now();
  // In answering mode: capture one utterance, put in answer box, stop listening
  if (isAnsweringMode()) {
    const ans = document.getElementById("answer");
    if (ans && !ans.hidden) {
      ans.value = text;
      endMic();
      return;
    }
  }
  askTutor(text, "speech");
}
function questionIntent(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  if (words.length < 2 && !text.endsWith("?")) return false;
  const features = new Set(words);
  for (let i = 1; i < words.length; i++)
    features.add(words[i - 1] + " " + words[i]);
  let score = intentBias + (/\?$/.test(text) ? 1.8 : 0);
  for (const word of features)
    if (Object.hasOwn(intentWeights, word)) score += intentWeights[word];
  return score > 0.4;
}
// Classify intent: "command" | "question" | "answer" | "unclear"
function classifyIntent(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  const normalized = words.join(" ");
  // Commands (fast path)
  const commands = ["go back", "continue", "repeat", "slower", "pause", "stop", "resume", "i don't understand", "explain again", "re-explain", "simplify", "what", "why", "how"];
  for (const cmd of commands) {
    if (normalized.includes(cmd)) return "command";
  }
  // Unclear: fewer than 3 words, no content words
  const contentWords = words.filter(w => w.length > 2 && !["the", "and", "but", "for", "are", "you", "can", "not", "was", "did"].includes(w));
  if (words.length < 3 || contentWords.length === 0) return "unclear";
  // Question intent (uses existing classifier)
  if (questionIntent(text)) return "question";
  // Default to answer attempt
  return "answer";
}
