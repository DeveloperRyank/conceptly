const byId = (id) => document.getElementById(id);
const drawer = byId("drawer"),
  caption = byId("spoken"),
  paper = byId("paper");
const keyLesson = ["lesson", CACHE_SCOPE, SUBJECT, TOPIC, LESSON_REVISION].join(
  ".",
);
const endpoint =
  "/api/lesson/" +
  encodeURIComponent(SUBJECT) +
  "/" +
  encodeURIComponent(TOPIC);
let questionId = null;
let course = [],
  index = 0,
  chunk = 0,
  epoch = 0,
  timer,
  watchdog,
  paused = false,
  slow = false,
  completed = false,
  shown,
  noticeTimer;
const log = [],
  recent = [],
  detours = [],
  boundaries = new Set();
function notify(text) {
  clearTimeout(noticeTimer);
  byId("notice").textContent = cleanInk(text);
  noticeTimer = setTimeout(() => (byId("notice").textContent = ""), 7000);
}
function halt() {
  epoch++;
  clearTimeout(timer);
  clearTimeout(watchdog);
  Voice.cancel();
  mode(micOn ? "Listening" : "Ready");
}
function interrupt() {
  halt();
  mode("Listening");
  timer = setTimeout(() => {
    if (!paused) playPart();
  }, 15000);
}
function post(path, data) {
  return fetch("/api/lesson/" + path, {
    method: "POST",
    headers: csrfHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ subject: SUBJECT, topic: TOPIC, ...data }),
    signal: AbortSignal.timeout(11000),
  });
}
function recordActivity(done) {
  post("activity", { completed: done })
    .then((r) => {
      if (!r.ok) throw Error();
    })
    .catch(() =>
      notify("Lesson progress could not be saved. Check your connection."),
    );
}
function paint(b) {
  if (shown === b) return;
  shown = b;
  byId("heading").textContent = b.title;
  const marks = byId("milestones"),
    sections = [...new Set(course.map((c) => c.sheet))],
    position = sections.indexOf(b.sheet);
  const n = Math.min(8, sections.length),
    current = Math.round(
      (position * (n - 1)) / Math.max(1, sections.length - 1),
    );
  marks.replaceChildren(
    ...Array.from({ length: n }, (_, i) => {
      const dot = document.createElement("i");
      dot.className = i === current ? "present" : i < current ? "past" : "";
      return dot;
    }),
  );
  marks.setAttribute(
    "aria-valuenow",
    Math.round((100 * (index + 1)) / course.length),
  );
  const working = byId("working");
  working.replaceChildren(
    ...b.lines.map((l) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "ink-line";
      el.title = "Explain this line";
      el.onclick = () =>
        askTutor("Explain this line: " + l.text, "simplify", b);
      const target = l.emphasis
        ? el.appendChild(document.createElement("strong"))
        : el;
      typeset(target, l.text);
      return el;
    }),
  );
  try {
    illustration(byId("illustration"), b, (state, user) => {
      b.saved = state;
      if (user) {
        b.lastInteraction = Date.now();
        log.push(state);
        if (log.length > 8) log.shift();
      }
    });
  } catch {
    byId("illustration").replaceChildren();
    notify("This diagram could not load. The explanation will continue.");
  }
  working.scrollTop = working.scrollHeight;
}
function speakLine(text, after) {
  const id = epoch,
    start = performance.now(),
    duration = Math.max(1700, text.split(/\s+/).length * (slow ? 490 : 335));
  caption.textContent = text;
  caption.scrollTop = 0;
  mode("Speaking");
  let finished = false;
  function end() {
    if (id !== epoch || finished) return;
    finished = true;
    clearTimeout(watchdog);
    mode(micOn ? "Listening" : "Ready");
    const delay = /[?]$/.test(text) ? 850 : /[,;]$/.test(text) ? 160 : 320;
    timer = setTimeout(
      after,
      delay + Math.max(0, duration - (performance.now() - start)),
    );
  }
  watchdog = setTimeout(
    () => {
      if (id === epoch) {
        Voice.cancel();
        end();
      }
    },
    duration * 2 + 8000,
  );
  Voice.setRate(slow ? 0.88 : 1.18);
  Voice.speak(text, end);
}
function playPart() {
  halt();
  if (!course.length || paused) return;
  const b = course[index];
  paint(b);
  const next = b.chunks[chunk + 1] || course[index + 1]?.chunks[0];
  if (next) Voice.preload(next);
  speakLine(b.chunks[chunk] || b.title, () => {
    if (chunk + 1 < b.chunks.length) {
      chunk++;
      playPart();
      return;
    }
    if (
      index < course.length - 1 &&
      b.saved &&
      Date.now() - b.lastInteraction < 3000
    ) {
      timer = setTimeout(() => {
        if (!paused) jump(Math.min(index + 1, course.length - 1));
      }, 3500);
      return;
    }
    if (index === course.length - 1) {
      if (!completed) recordActivity(true);
      completed = true;
      mode("Ready");
      if (byId("drawer").querySelector("a"))
        notify("Lesson complete. Open the outline for practice questions.");
      return;
    }
    index++;
    chunk = 0;
    if (
      micOn &&
      b.sheet !== course[index].sheet &&
      boundaries.size < 2 &&
      !boundaries.has(b.sheet) &&
      !b.section
    ) {
      boundaries.add(b.sheet);
      askTutor("", "boundary", b);
    } else playPart();
  });
}
function jump(i, c = 0) {
  if (!course[i]) return;
  drawer.close();
  index = i;
  chunk = c;
  paused = false;
  byId("freeze").textContent = "Pause";
  playPart();
}
async function askTutor(text, intent, b = course[index]) {
  if (!b) return;
  if (/^(repeat|say that again|replay)[.!?]?$/i.test(text)) {
    jump(index, chunk);
    return;
  }
  halt();
  const id = epoch;
  mode("Thinking");
  if (text) caption.textContent = text;
  if (text) {
    recent.push(text);
    if (recent.length > 3) recent.shift();
  }
  try {
    if (intent === "boundary")
      timer = setTimeout(() => {
        if (id === epoch) playPart();
      }, 2600);
    const response = await post("respond", {
      intent,
      question_id: questionId,
      step: b.text || b.chunks.join(" "),
      concept: b.concept,
      scene: b.saved,
      log,
      recent,
      speech: text,
    });
    const data = await readJSON(response);
    if (id !== epoch) return;
    clearTimeout(timer);
    const reply = cleanInk(data.say);
    if (!response.ok || !reply)
      throw Error(data.error || "No explanation was returned.");
    questionId = data.question_id || null;
    detours.push({ text, reply });
    const parts = reply.split(/(?<=[.!?])\s+/);
    function respond() {
      if (parts.length) speakLine(parts.shift(), respond);
      else timer = setTimeout(playPart, data.move === "ask_open" ? 4500 : 400);
    }
    respond();
  } catch (e) {
    if (id === epoch) {
      if (intent !== "boundary") notify(e.message);
      playPart();
    }
  }
}
function openDrawer(full) {
  byId("drawer-title").textContent = full ? "Transcript" : "Lesson outline";
  const entries = byId("entries");
  entries.replaceChildren();
  course.forEach((b, i) => {
    if (!full && i && b.sheet === course[i - 1].sheet) return;
    const btn = document.createElement("button");
    btn.textContent = full ? b.chunks.join(" ") : b.title;
    btn.setAttribute(
      "aria-current",
      String(full ? i === index : b.sheet === course[index].sheet),
    );
    btn.onclick = () => jump(i);
    entries.append(btn);
  });
  if (full)
    for (const item of detours) {
      const p = document.createElement("p");
      p.textContent = [item.text, item.reply].join(" ");
      entries.append(p);
    }
  drawer.showModal();
  entries
    .querySelector("[aria-current=true]")
    ?.scrollIntoView({ block: "center" });
}
byId("contents").onclick = () => openDrawer(false);
byId("transcript").onclick = () => openDrawer(true);
byId("dismiss").onclick = () => drawer.close();
byId("query").onsubmit = (e) => {
  e.preventDefault();
  const input = e.target.querySelector("input"),
    text = cleanInk(input.value);
  if (!text) return;
  drawer.close();
  input.value = "";
  askTutor(text, "speech");
};
byId("back-part").onclick = () => jump(index);
byId("simplify").onclick = () => askTutor("", "simplify");
byId("slower").onclick = (e) => {
  slow = !slow;
  e.currentTarget.setAttribute("aria-pressed", String(slow));
  Voice.setRate(slow ? 0.88 : 1.18);
};
byId("freeze").onclick = () => {
  paused = !paused;
  byId("freeze").textContent = paused ? "Resume" : "Pause";
  if (paused) halt();
  else {
    drawer.close();
    playPart();
  }
};
byId("expand").onclick = async () => {
  drawer.close();
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await byId("studio").requestFullscreen();
  } catch {
    notify(
      "Your browser already shows the board at its largest available size.",
    );
  }
};
document.onfullscreenchange = () =>
  (byId("expand").textContent = document.fullscreenElement
    ? "Exit fullscreen"
    : "Fullscreen");
document.addEventListener("keydown", (e) => {
  if (!course.length || drawer.open || e.target.closest("button,input,a,.grip")) return;
  if (e.key === " ") {
    e.preventDefault();
    byId("freeze").click();
  }
  if (e.key === "ArrowRight") jump(index + 1);
  if (e.key === "ArrowLeft") jump(index - 1);
});
document.addEventListener("pointerdown", () => {
  audioReady();
  if (Voice.isBlocked() && !paused && course.length) playPart();
});
function load(data) {
  course = prepareCourse(data, SUBJECT, TOPIC);
  if (!course.length) throw Error("This lesson has no playable steps.");
  cacheWrite(keyLesson, data);
  byId("studio").classList.remove("preparing");
  recordActivity(false);
  playPart();
}
function failed(message) {
  const old = cacheRead(keyLesson);
  if (old?.steps?.length && !course.length) {
    try {
      load(old);
      notify("Playing the previously saved lesson.");
      return;
    } catch {}
  }
  byId("studio").classList.remove("preparing");
  byId("heading").textContent = "Lesson unavailable";
  caption.textContent = cleanInk(message);
  const retry = document.createElement("button");
  retry.textContent = "Redraw lesson";
  retry.onclick = async () => {
    retry.disabled = true;
    try {
      const r = await post(
        encodeURIComponent(SUBJECT) +
          "/" +
          encodeURIComponent(TOPIC) +
          "/regenerate",
        {},
      );
      if (!r.ok) throw Error((await readJSON(r)).error);
      location.reload();
    } catch (e) {
      retry.disabled = false;
      notify(e.message);
    }
  };
  byId("working").replaceChildren(retry);
}
async function boot() {
  try {
    if (INITIAL_STATUS === "ready")
      return load(JSON.parse(byId("lesson-data").textContent));
    if (INITIAL_STATUS === "error") return failed(INITIAL_ERROR);
    mode("Thinking");
    for (let i = 0; i < 90; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const status = await readJSON(await fetch(endpoint + "/status"));
      if (status.status === "ready")
        return load((await readJSON(await fetch(endpoint + "/data"))).lesson);
      if (status.error) return failed(status.error);
    }
    failed("Preparation timed out. Please retry.");
  } catch (e) {
    failed(e.message);
  }
}
document.addEventListener("DOMContentLoaded", boot);
