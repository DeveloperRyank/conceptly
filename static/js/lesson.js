const byId = (id) => document.getElementById(id);
const drawer = byId("drawer"),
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
  paused = false,
  slow = false,
  completed = false,
  shown,
  noticeTimer;
const log = [],
  recent = [],
  asked = new Set();
function notify(text) {
  clearTimeout(noticeTimer);
  byId("notice").textContent = cleanInk(text);
  const notice = byId("notice");
  notice.classList.remove("cm-out");
  noticeTimer = setTimeout(() => {
    notice.classList.add("cm-out");
    noticeTimer = setTimeout(() => (notice.textContent = ""), 240);
  }, 6760);
}
let tutorRequest = null;
function halt() {
  tutorRequest = null;
  epoch++;
  reading = false;
  cancelAnimationFrame(inkFrame);
  clearTimeout(timer);
  Voice.cancel();
  byId("audio-retry").hidden = true;
  mode(micOn ? "Listening" : "Ready");
}
function interrupt() {
  if (tutorRequest !== null) return;
  halt();
  mode("Listening");
  timer = setTimeout(() => {
    if (!paused && !waiting) playPart();
  }, 15000);
}
function post(path, data) {
  return fetch("/api/lesson/" + path, {
    method: "POST",
    headers: csrfHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ subject: SUBJECT, topic: TOPIC, ...data }),
    signal: AbortSignal.timeout(path === "respond" ? 26000 : 11000),
  });
}
let reviewing = false;
function recordActivity(done) {
  if (reviewing) return;
  post("activity", { completed: done })
    .then((r) => {
      if (!r.ok) throw Error();
    })
    .catch(() => {
      const issue =
        "Lesson progress could not be saved. Check your connection.";
      if (done && completed) byId("finish-status").textContent = issue;
      else notify(issue);
    });
}
// Measure after layout. Reveal the typeset line in reading order without reflow.
function fitBoard() {
  const box = byId("working");
  box.style.fontSize = "";
  for (const line of box.children) line.hidden = false;
  const overflows = () =>
    box.scrollHeight > box.clientHeight + 1 ||
    box.scrollWidth > box.clientWidth + 1;
  let size = parseFloat(getComputedStyle(box).fontSize);
  // Retire older working before shrinking the current explanation.
  for (const line of box.querySelectorAll("[data-prior]:not([data-problem])")) {
    if (box.scrollHeight <= box.clientHeight + 1) break;
    line.hidden = true;
  }
  // On very short screens keep the current operation readable first.
  for (const line of box.querySelectorAll("[data-prior][data-problem]")) {
    if (box.scrollHeight <= box.clientHeight + 1) break;
    line.hidden = true;
  }
  while (overflows() && size > 15) box.style.fontSize = --size + "px";
  for (const formula of box.querySelectorAll(".katex")) {
    formula.style.fontSize = "";
    const width = Math.max(
      ...Array.from(
        formula.querySelectorAll(".base"),
        (e) => e.getBoundingClientRect().width,
      ),
      0,
    );
    if (width > box.clientWidth)
      formula.style.fontSize = (box.clientWidth / width) * 0.98 + "em";
  }
}
function revealLine(el) {
  const range = document.createRange(),
    rect = el.getBoundingClientRect();
  range.selectNodeContents(el);
  const rows = [];
  for (const r of range.getClientRects()) {
    if (!r.width || !r.height) continue;
    const last = rows.at(-1);
    if (last && r.top < last.bottom - 2 && r.bottom > last.top + 2) {
      last.right = Math.max(last.right, r.right);
      last.bottom = Math.max(last.bottom, r.bottom);
    } else if (!last || r.top >= last.bottom - 2)
      rows.push({ top: r.top, right: r.right, bottom: r.bottom });
  }
  const widths = rows.map((r) => Math.max(1, r.right - rect.left));
  const total = widths.reduce((a, b) => a + b, 0);
  return (p) => {
    if (p >= 1 || !rows.length) {
      el.removeAttribute("data-writing");
      el.style.clipPath = "";
      return;
    }
    let remaining = total * Math.max(0, p),
      i = 0;
    while (i < rows.length - 1 && remaining > widths[i])
      remaining -= widths[i++];
    const y = i ? Math.max(0, rows[i].top - rect.top) : 0;
    const bottom =
      i + 1 === rows.length ? rect.height : rows[i].bottom - rect.top;
    const x = Math.round(remaining);
    if (p > 0) {
      el.dataset.writing = "";
      el.style.setProperty("--pen-x", Math.max(0, x - 3) + "px");
      el.style.setProperty("--pen-y", Math.max(0, bottom - 6) + "px");
    }
    el.style.clipPath =
      "polygon(0 0,100% 0,100% " +
      y +
      "px," +
      x +
      "px " +
      y +
      "px," +
      x +
      "px " +
      bottom +
      "px,0 " +
      bottom +
      "px)";
  };
}
function sceneInk(host) {
  const paths = Array.from(
    host.querySelectorAll(
      "svg > g:first-child path,svg > g:first-child ellipse,svg > g:first-child circle",
    ),
  );
  const lengths = paths.map((p) => p.getTotalLength());
  const total = lengths.reduce((a, b) => a + b, 0);
  const labels = host.querySelectorAll("text,canvas,small,rect");
  return (p) => {
    let distance = total * p;
    paths.forEach((path, i) => {
      const length = lengths[i];
      if (distance >= length || p >= 1) path.style.cssText = "";
      else {
        path.style.animation = "none";
        path.style.strokeDasharray = length + " " + length;
        path.style.strokeDashoffset = length - Math.max(0, distance);
        path.style.fillOpacity = Math.max(0, distance / length);
      }
      distance -= length;
    });
    for (const label of labels)
      label.style.opacity = Math.max(0, Math.min(1, (p - 0.52) * 3));
  };
}
let drawBoard,
  remeasureInk,
  inkFrame,
  inkProgress = 0;
function renderInk(p) {
  inkProgress = Math.max(inkProgress, Math.min(1, p));
  drawBoard?.(inkProgress);
  // The hidden board has its final layout. Reveal it in the same paint as
  // the first ink, even when speech is buffering.
  if (
    shown &&
    inkProgress > 0 &&
    byId("studio").classList.contains("preparing")
  )
    byId("studio").classList.remove("preparing");
  if (inkProgress === 1) drawBoard = null;
}
function followVoice(beat, ms) {
  if (!drawBoard) return;
  const id = epoch,
    start = performance.now();
  const elapsed = beat.chunks.slice(0, chunk).join(" ").length;
  const length = beat.chunks.join(" ").length || 1;
  function frame() {
    if (epoch !== id || !drawBoard) return;
    // Begin the first strokes even while the server buffers the next sentence.
    // Cap that lead, then follow the voice without ever erasing existing ink.
    const elapsedFraction = (performance.now() - start) / ms;
    const progress = Voice.isDone()
      ? Math.min(1, elapsedFraction)
      : Math.max(Math.min(0.15, elapsedFraction), Voice.progress(ms / 1000));
    renderInk(
      (elapsed + progress * (beat.chunks[chunk]?.length || length)) /
        (length * 0.83),
    );
    if (drawBoard) inkFrame = requestAnimationFrame(frame);
  }
  inkFrame = requestAnimationFrame(frame);
}

function paint(b) {
  if (shown === b) return;
  const previous = shown;
  shown = b;
  byId("answer").classList.remove("cm-right", "cm-retry");
  inkProgress = 0;
  drawBoard = remeasureInk = null;
  if (byId("heading").textContent !== b.title)
    byId("heading").textContent = b.title;
  byId("skip-lab")?.remove();
  if (b.scene) {
    const skip = document.createElement("button");
    skip.id = "skip-lab";
    skip.textContent = "Skip simulation";
    skip.onclick = () => jump(index + 1);
    byId("working").after(skip);
  }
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
  // Keep existing ink in place. Only new reasoning gets a writing animation.
  const retained = new Map();
  for (const el of [...working.children]) {
    if (previous && b.lines.includes(el.boardLine)) {
      retained.set(el.boardLine, el);
      el.dataset.prior = "";
      el.style.clipPath = "";
      el.removeAttribute("data-writing");
    } else el.remove();
  }
  for (const line of b.lines) {
    if (retained.has(line)) continue;
    const el = document.createElement("button");
    el.boardLine = line;
    if (!b.additions.includes(line)) el.dataset.prior = "";
    el.type = "button";
    el.className = "ink-line";
    if (line.problem) el.dataset.problem = "";
    el.title = "Explain this line";
    el.onclick = () =>
      askTutor("Explain this line: " + line.text, "simplify", shown);
    const target = line.emphasis
      ? el.appendChild(document.createElement("strong"))
      : el;
    typeset(target, line.text);
    working.append(el);
  }
  let diagram;
  try {
    diagram = illustration(byId("illustration"), b, (state, user) => {
      b.baseline ??= state;
      b.saved = state;
      if (waiting?.kind === "explore" && waiting.b === b)
        promptLine.textContent = experimentHint(b);
      if (user) {
        renderInk(1);
        b.lastInteraction = Date.now();
        log.push(state);
        if (log.length > 8) log.shift();
      }
    });
  } catch {
    byId("illustration").replaceChildren();
    notify("This diagram could not load. The explanation will continue.");
  }
  fitBoard();
  if (b.scene && !b.scene.experiment) diagram = sceneInk(byId("illustration"));
  if (b.scene && !b.lines.length) {
    const clue = document.createElement("span");
    clue.className = "scene-instruction";
    clue.textContent =
      b.scene.axis === "toggle"
        ? "Select the coral point to change the state."
        : "Drag the coral point to explore, or use the arrow keys.";
    working.append(clue);
  }
  const fresh = Array.from(working.children).filter(
    (el) => !el.hasAttribute("data-prior"),
  );
  let lines;
  remeasureInk = () => {
    lines = fresh.map(revealLine);
  };
  remeasureInk();
  // Keep short notes in time with the first spoken thought, then leave them readable.
  const share =
    b.scene || b.figure || b.actions.length
      ? 1
      : Math.min(
          1,
          Math.max(
            0.28,
            (fresh.map((el) => el.innerText).join(" ").length * 1.8) /
              Math.max(1, b.text.length),
          ),
        );
  drawBoard = (p) => {
    diagram?.(p);
    lines.forEach((draw, i) =>
      draw(Math.max(0, Math.min(1, (p / share) * lines.length - i))),
    );
  };
  renderInk(0);
}
function refitInk() {
  if (!shown) return;
  fitBoard();
  if (drawBoard) {
    remeasureInk();
    drawBoard(inkProgress);
  }
}
window.addEventListener("resize", refitInk);
document.fonts.ready.then(refitInk);
let pauseRequested = false,
  resumeAction = null,
  reading = false;
function pauseState() {
  const button = byId("freeze");
  button.classList.toggle("pending", pauseRequested);
  button.classList.toggle("paused", paused);
  button.title = paused
    ? "Resume"
    : pauseRequested
      ? "Cancel pause"
      : "Pause after this sentence";
  button.setAttribute("aria-label", button.title);
  if (paused) mode("Paused");
  else if (pauseRequested) mode("Pausing");
}
function pauseAtBoundary(after) {
  if (!pauseRequested) {
    after();
    return;
  }
  pauseRequested = false;
  paused = true;
  resumeAction = after;
  pauseState();
}
function speakLine(text, after, beat = null) {
  const id = epoch,
    start = performance.now(),
    duration = Math.max(1700, text.split(/\s+/).length * (slow ? 490 : 335));
  reading = true;
  mode("Speaking");
  let finished = false;
  function end() {
    if (id !== epoch || finished) return;
    finished = true;
    mode(micOn ? "Listening" : "Ready");
    const silent =
      !Voice.available() || Voice.isBlocked() || !Voice.hasStarted();
    const delay = silent
      ? Math.max(0, duration - (performance.now() - start))
      : /[?]$/.test(text)
        ? 240
        : 55;
    timer = setTimeout(() => {
      if (id !== epoch) return;
      reading = false;
      if (beat) {
        const through = beat.chunks.slice(0, chunk + 1).join(" ").length;
        renderInk(through / Math.max(1, beat.chunks.join(" ").length * 0.83));
      }
      pauseAtBoundary(after);
    }, delay);
  }
  Voice.setRate(slow ? 0.9 : 1.03);
  rememberNarration(spokenMath(text));
  Voice.speak(spokenLine, end);
  if (beat) followVoice(beat, duration);
}
// Start one check while teaching its section. The prepared local prompt is
// always available, including on a cold provider or a jump to the last beat.
function prepareCheck(b) {
  const end = b.sheet.checkpoint;
  if (!end || asked.has(end) || end.predictionAsked) return;
  asked.add(end);

  post("respond", {
    intent: "boundary",
    step: end.text,
    predict: !!end.predict,
    concept: end.concept,
    working: end.lines.map((l) => l.text),
  })
    .then(async (response) => {
      if (!response.ok || end.predictionAsked) return;
      const data = await readJSON(response);
      if (data.say && data.question_id && !end.predictionAsked) {
        end.prepared = data;
        Voice.preload(spokenMath(data.say));
      }
    })
    .catch(() => {})
    .finally(() => {
      if (!end.prepared && !end.predictionAsked)
        Voice.preload(spokenMath(end.followUp));
    });
}
function playPart() {
  halt();
  if (!course.length || paused) return;
  if (waiting) {
    check.hidden = false;
    return;
  }
  const b = course[index];
  paint(b);
  const ahead = [];
  let left = 5;
  for (let i = index; i < course.length && left; i++) {
    const step = course[i];
    for (
      let j = i === index ? chunk + 1 : 0;
      j < step.chunks.length && left;
      j++
    ) {
      ahead.push(spokenMath(step.chunks[j]));
      left--;
    }
    if (
      (step.followUp && !step.predictionAsked) ||
      step.challenge ||
      step.scene
    )
      break;
  }
  Voice.plan([spokenMath(b.chunks[chunk] || b.title), ...ahead]);
  speakLine(
    b.chunks[chunk] || b.title,
    () => {
      if (chunk + 1 < b.chunks.length) {
        chunk++;
        playPart();
        return;
      }
      afterPart(b);
    },
    b,
  );
  for (const line of ahead.slice(0, 2)) Voice.preload(line);
  prepareCheck(b);
}
let waiting = null;
const check = byId("check"),
  answer = byId("answer"),
  promptLine = byId("prompt");
function dismissCheck() {
  setChecking(false);
  waiting = null;
  check.hidden = true;
  answer.value = "";
  questionId = null;
}
// Pause mic when typing in answer box, resume on blur
answer.addEventListener("focus", () => {
  if (micOn && orb.dataset.mode === "Answering") {
    endMic();
  }
});
answer.addEventListener("blur", () => {
  if (!micOn && orb.dataset.mode === "Answering" && waiting && waiting.kind !== "explore") {
    startConversation();
  }
});
function setChecking(busy) {
  answer.readOnly = busy;
  byId("submit-answer").disabled = busy;
  byId("submit-answer").textContent = busy ? "Checking…" : "Check";
}
function hold(b, question, kind, original = question) {
  setChecking(false);
  waiting = { b, kind, original };
  promptLine.textContent = question;
  answer.hidden = byId("submit-answer").hidden = kind === "explore";
  byId("skip").textContent =
    kind === "challenge"
      ? "Show working"
      : kind === "explore"
        ? "Continue"
        : "Skip";
  check.hidden = false;
  // Answer mode: when a question is pending, orb shows "Answering"
  if (kind !== "explore") {
    mode("Answering");
  } else {
    mode(micOn ? "Listening" : "Ready");
  }
  fitBoard();
}
function finishLesson() {
  if (completed) return;
  completed = true;
  halt();
  dismissCheck();
  endMic();
  drawer.close();
  byId("illustration").dispose?.();
  byId("finish-title").textContent = reviewing
    ? "Review complete"
    : "Lesson complete";
  byId("finish-status").textContent = "";
  byId("studio").classList.add("finished");
  byId("finish").hidden = false;
  byId("finish-title").focus();
  recordActivity(true);
}
byId("replay-course").onclick = () => {
  byId("finish").hidden = true;
  byId("studio").classList.remove("finished");
  completed = false;
  for (const b of course) {
    delete b.predictionAsked;
    delete b.prepared;
    delete b.saved;
    delete b.baseline;
  }
  asked.clear();
  recent.length = log.length = 0;
  jump(0);
  startConversation();
};
function continueLesson() {
  const last = waiting?.b;
  halt();
  dismissCheck();
  if (last === course.at(-1)) {
    finishLesson();
  } else {
    if (last !== course[index]) return;
    paused = pauseRequested = false;
    resumeAction = null;
    pauseState();
    index++;
    chunk = 0;
    playPart();
  }
}
byId("skip").onclick = continueLesson;
check.onsubmit = (e) => {
  e.preventDefault();
  const value = answer.value.trim();
  if (value && waiting && !check.hidden) askTutor(value, "speech", waiting.b);
};
function afterPart(b) {
  if (b.followUp && !b.predictionAsked) {
    b.predictionAsked = true;
    askTutor("", "boundary", b);
    return;
  }
  if (b.challenge) {
    hold(b, "Try the question before viewing the working.", "challenge");
    return;
  }
  if (b.scene) {
    byId("skip-lab")?.remove();
    hold(b, experimentHint(b), "explore");
    return;
  }
  if (index === course.length - 1) return finishLesson();
  index++;
  chunk = 0;
  playPart();
}

function jump(i, c = 0) {
  if (!course[i]) return;
  dismissCheck();
  clearTimeout(noticeTimer);
  byId("notice").textContent = "";
  drawer.close();
  index = i;
  chunk = c;
  paused = false;
  shown = null;
  pauseRequested = false;
  resumeAction = null;
  pauseState();
  playPart();
}
async function askTutor(text, intent, b = course[index]) {
  if (!b || tutorRequest !== null) return;
  if (/^(repeat|say that again|replay)[.!?]?$/i.test(text))
    return jump(index, chunk);
  if (/^(?:continue|go on|resume)[.!?]?$/i.test(text)) {
    if (waiting) continueLesson();
    else if (paused) byId("freeze").click();
    else playPart();
    return;
  }
  if (/^(wait|pause|stop)[.!?]?$/i.test(text)) {
    halt();
    paused = true;
    resumeAction = null;
    pauseState();
    return;
  }
  if (/^go back[.!?]?$/i.test(text)) return jump(Math.max(0, index - 1));
  if (intent === "boundary" && b.followUp) {
    halt();
    const prompt = cleanInk(b.prepared?.say || b.followUp);
    questionId = b.prepared?.question_id || null;
    hold(b, prompt, questionId ? "question" : "reflection");
    speakLine(prompt, () => {});
    return;
  }
  const pending = waiting;
  const originalPrompt = pending?.original || promptLine.textContent;
  const answering =
    pending && pending.kind !== "explore" && intent === "speech";
  halt();
  const id = epoch;
  tutorRequest = id;
  mode(answering ? "Checking" : "Thinking");
  if (answering) {
    answer.value = text;
    setChecking(true);
  } else check.hidden = true;
  if (text) {
    recent.push(text);
    if (recent.length > 3) recent.shift();
  }
  try {
    const response = await post("respond", {
      intent,
      question_id: questionId,
      reflection:
        answering && pending.kind !== "challenge" ? originalPrompt : null,
      step: b.text || b.chunks.join(" "),
      predict: Boolean(b.predict && intent === "boundary"),
      concept: b.concept,
      scene: b.saved,
      log,
      recent,
      speech: text,
      challenge:
        answering && pending.kind === "challenge"
          ? b.lines.map((l) => l.text).join(" ")
          : null,
      working: b.lines.map((l) => l.text),
    });
    const data = await readJSON(response);
    if (id !== epoch) return;
    tutorRequest = null;
    if (answering && typeof data.graded === "boolean") {
      const board = byId("answer");
      board.classList.remove("cm-right", "cm-retry");
      board.classList.add(data.graded ? "cm-right" : "cm-retry");
    }
    const reply = cleanInk(data.say || "");
    // Handle system errors (timeout, provider error, etc.) - don't blame student
    if (data.error_type === "system") {
      notify(reply);
      return;
    }
    if (!response.ok || !reply)
      throw Error(data.error || "No explanation was returned.");
    questionId = data.question_id || null;
    const asking = data.move === "ask_open" || intent === "boundary";
    if (asking) hold(b, reply, "question");
    else if (answering) {
      hold(
        b,
        reply,
        data.graded === true ? "explore" : pending.kind,
        originalPrompt,
      );
      if (data.graded !== true) {
        byId("submit-answer").textContent = "Retry";
        if (pending.kind !== "challenge") byId("skip").textContent = "Continue";
      }
    } else notify(reply);
    const parts = reply.length < 380 ? [reply] : sentenceParts(reply);

    function respond() {
      if (parts.length) {
        speakLine(parts.shift(), respond);
        if (parts[0]) Voice.preload(spokenMath(parts[0]));
        return;
      }
      if (asking) return;
      if (answering) {
        if (data.graded === true && !Voice.isBlocked() && Voice.available())
          continueLesson();
      } else if (pending) hold(b, originalPrompt, pending.kind);
      else if (!paused && intent === "reexplain") afterPart(b);
      else if (!paused) playPart();
      else pauseState();
    }
    respond();
  } catch (e) {
    if (id !== epoch) return;
    tutorRequest = null;
    Voice.cancel();
    mode(micOn ? "Listening" : "Ready");
    if (intent === "boundary") {
      hold(
        b,
        b.predict
          ? "What step would you take next, and why?"
          : "How would you explain this step in your own words?",
        "reflection",
      );
    } else {
      const reason = ["TimeoutError", "AbortError"].includes(e.name)
        ? "Feedback took too long."
        : e instanceof TypeError
          ? "Could not reach the tutor."
          : e.message;
      if (answering) {
        hold(
          b,
          originalPrompt + " " + reason + " Retry or continue.",
          pending.kind,
          originalPrompt,
        );
        byId("submit-answer").textContent = "Retry";
        if (pending.kind !== "challenge") byId("skip").textContent = "Continue";
        return;
      }
      notify(reason);
      if (pending) check.hidden = false;
      else if (!paused) playPart();
    }
  }
}
function openDrawer() {
  byId("drawer-title").textContent = "Lesson outline";
  const entries = byId("entries");
  const find = byId("find-section");
  find.value = "";
  find.oninput = () => {
    for (const btn of entries.children)
      btn.hidden = !btn.textContent
        .toLowerCase()
        .includes(find.value.trim().toLowerCase());
  };
  entries.replaceChildren();
  const groups = [];
  for (const [i, b] of course.entries()) {
    const title =
      b.section === "welcome" ? "Welcome" : b.title.replace(/^Review · /, "");
    const previous = groups.at(-1);
    if (
      previous &&
      (previous.sheet === b.sheet ||
        (reviewing && previous.title === title && !b.scene))
    ) {
      previous.active ||= index === i;
      if (b.scene) previous.sceneIndex = i;
      continue;
    }
    groups.push({
      title,
      sheet: b.sheet,
      active: index === i,
      start: i,
      sceneIndex: b.scene ? i : null,
    });
  }
  groups.forEach((g, i) => {
    const btn = document.createElement("button");
    const number = document.createElement("span");
    number.className = "section-number";
    number.textContent = String(i + 1).padStart(2, "0");
    btn.append(
      number,
      (g.sceneIndex !== null ? "Simulation · " : "") + g.title,
    );
    btn.setAttribute("aria-current", String(g.active));
    btn.onclick = () => jump(g.sceneIndex ?? g.start);
    entries.append(btn);
  });
  drawer.showModal();
  entries
    .querySelector("[aria-current=true]")
    ?.scrollIntoView({ block: "center" });
}
byId("contents").onclick = openDrawer;
byId("ask-step").onclick = () => {
  openDrawer();
  byId("query").querySelector("input").focus();
};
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
byId("back-part").onclick = () => askTutor("", "reexplain");
byId("simplify").onclick = () => askTutor("", "simplify");
byId("slower").onclick = (e) => {
  slow = !slow;
  e.currentTarget.setAttribute("aria-pressed", String(slow));
  Voice.setRate(slow ? 0.9 : 1.03);
};
byId("freeze").onclick = () => {
  if (!course.length || tutorRequest !== null) return;
  if (waiting && !reading && !paused && !check.hidden) return;
  if (paused) {
    paused = false;
    const resume = resumeAction || playPart;
    resumeAction = null;
    pauseState();
    resume();
  } else if (reading) {
    pauseRequested = !pauseRequested;
    pauseState();
  } else {
    halt();
    paused = true;
    pauseRequested = false;
    pauseState();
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
  if (
    !course.length ||
    completed ||
    drawer.open ||
    e.target.closest("button,input,select,a,.grip")
  )
    return;
  if (e.key === " ") {
    e.preventDefault();
    byId("freeze").click();
  }
  if (e.key === "ArrowRight") jump(index + 1);
  if (e.key === "ArrowLeft") jump(index - 1);
});
document.addEventListener("pointerdown", audioReady);
window.onNarrationBuffer = (waiting) => {
  if (reading && !paused) mode(waiting ? "Buffering" : "Speaking");
};
window.onNarrationBlocked = (permission) => {
  const retry = byId("audio-retry");
  mode("Paused");
  retry.textContent = permission
    ? "Enable lesson audio"
    : "Voice unavailable. Retry this line";
  retry.hidden = false;
};
byId("audio-retry").onclick = () => {
  audioReady();
  byId("audio-retry").hidden = true;
  mode("Speaking");
  Voice.retry();
};
document.querySelectorAll("#studio .orb-key").forEach((key) =>
  key.addEventListener("click", () => {
    key.animate(
      [
        { transform: "scale(.88)" },
        { transform: "scale(1.06)" },
        { transform: "scale(1)" },
      ],
      { duration: 300 },
    );
  }),
);
function load(data) {
  // Adapt motion format to legacy if needed (adapter sets LESSON_PLAYER_FLAG globally)
  if (window.adaptLessonData) {
    data = window.adaptLessonData(data);
  }
  course = planLesson(prepareCourse(data, SUBJECT, TOPIC), REVIEW_TITLE);
  for (const beat of course) if (beat.followUp) beat.sheet.checkpoint = beat;
  if (!course.length) throw Error("This lesson has no playable steps.");
  if (!reviewing) cacheWrite(keyLesson, data);
  recordActivity(false);
  playPart();
  startConversation();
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
  byId("notice").textContent = cleanInk(message);
  byId("working").replaceChildren(retryButton("Redraw lesson"));
}
function retryButton(label) {
  const retry = document.createElement("button");
  retry.textContent = label;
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
  return retry;
}
// Use the supplied notes while the generation request finishes. Never save a
// review as a generated lesson or mark the full lesson complete.
function openReview(message, pending = false) {
  if (cacheRead(keyLesson)?.steps?.length) return failed(message);

  // Build review steps from practice questions with concepts (real questions only)
  const reviewSteps = [];
  for (const p of PRACTICE) {
    if (!p.question || !p.concept) continue;
    reviewSteps.push({
      narration: p.question,
      title: "Review · " + (CONCEPT_NAMES[p.concept] || p.concept),
      concept: p.concept,
      checkpoint: { concept: p.concept, predict: true },
      actions: [{ op: "write", text: p.question }],
      followUp: "Explain your reasoning for this answer.",
    });
  }

  // If no practice questions with concepts, fall back to a minimal review
  if (!reviewSteps.length) {
    const steps = [];
    let title = REVIEW_TITLE;
    for (const line of REVIEW_NOTES.split(/\n+/)) {
      const text = line.trim();
      if (!text) continue;
      if (text.startsWith("#")) {
        title = text.replace(/^#+\s*/, "");
        continue;
      }
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        steps.push({
          narration: sentence,
          title: "Review · " + title,
          actions: [{ op: "write", text: sentence }],
        });
      }
    }
    if (!steps.length) return failed(message);
    reviewing = true;
    load({ title: REVIEW_TITLE, steps });
  } else {
    reviewing = true;
    load({ title: REVIEW_TITLE, steps: reviewSteps });
  }

  const actions = document.querySelector(".drawer-actions");
  if (pending) {
    const link = document.createElement("a");
    link.href = location.href;
    link.textContent = "Check full lesson";
    actions.append(link);
  } else {
    actions.append(retryButton("Retry full lesson"));
  }
  notify(message + " Opening a topic review. Check the full lesson in the menu.");
}

const SEGMENT_NAMES = ["Introduction", "Key Rule", "Worked Example", "Traps & Pitfalls", "Recap"];

function renderLoader(segments, current) {
  const loader = byId("lesson-loader");
  if (!loader) return;
  const names = SEGMENT_NAMES.slice(0, segments.length);
  if (!names.length) return;
  let html = '<div class="segment-progress">';
  segments.forEach((seg, i) => {
    const name = names[i] || `Step ${i + 1}`;
    const isCurrent = i === current;
    const isDone = seg.status === "ready";
    const cls = isDone ? "done" : isCurrent ? "current" : "pending";
    html += `<div class="seg ${cls}" data-step="${i}"><span class="seg-name">${name}</span><span class="seg-status">${isDone ? "✓" : isCurrent ? "⟳" : "○"}</span></div>`;
  });
  html += '</div>';
  loader.innerHTML = html;
}

async function requestLesson(expired) {
  while (!expired()) {
    const status = await readJSON(
      await fetch(endpoint + "/status", { cache: "no-store" }),
    );
    if (status.segments) renderLoader(status.segments, status.current_segment || 0);
    if (status.status === "ready") {
      if (expired()) return;
      return (await readJSON(await fetch(endpoint + "/data"))).lesson;
    }
    if (status.error) throw Error(status.error);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

async function boot() {
  let deadline, expired = false;
  try {
    if (INITIAL_STATUS === "ready")
      return load(JSON.parse(byId("lesson-data").textContent));
    if (INITIAL_STATUS === "error") return openReview(INITIAL_ERROR);
    if (INITIAL_SEGMENTS) renderLoader(INITIAL_SEGMENTS, INITIAL_CURRENT_SEGMENT || 0);
    const timeout = new Promise((resolve) => {
      deadline = setTimeout(() => {
        expired = true;
        resolve(null);
      }, 120000);
    });
    const data = await Promise.race([requestLesson(() => expired), timeout]);
    if (data) return load(data);
    openReview("The full lesson is still preparing.", true);
  } catch (e) {
    if (reviewing || course.length) return failed(e.message);
    try {
      openReview(e.message);
    } catch (err) {
      failed(err.message);
    }
  } finally {
    clearTimeout(deadline);
  }
}
document.addEventListener("DOMContentLoaded", boot);
