// Resolve every visual before playback. A template can stay a static illustration.
const simulations = {
  "physics:waves_i": ["wave", "wave", /wave|amplitude/i],
  "physics:waves_ii": ["wave", "wave", /wave|amplitude/i],
  "physics:hookes_law": ["spring", "spring", /load|spring|extension/i],
  "physics:turning_effect_of_a_force": ["lever", "lever", /lever|moment/i],
  "physics:reflection_at_curved_surfaces": [
    "curved_mirror",
    "mirror",
    /mirror|reflect|principal axis/i,
  ],
  "physics:thin_lenses": ["thin_lens", "lens", /lens|refraction/i],
  "physics:cells_and_simple_circuits": [
    "circuit",
    "circuit",
    /circuit|switch/i,
  ],
  "physics:current_electricity": ["circuit", "circuit", /circuit|switch/i],
  "mathematics:volume_area": ["cuboid3d", "cuboid", /cuboid/i],
  "mathematics:solid_geometry": ["cuboid3d", "cuboid", /cuboid/i],
  "mathematics:functions_graphs": [
    "graph_axes",
    "graph",
    /y\s*=\s*x[²^]|y equals x squared/i,
  ],
  "mathematics:trigonometry": [
    "triangle",
    "geometry",
    /area of (a |the )?right/i,
  ],
  "chemistry:separation_techniques": [
    "filtration",
    "filtration",
    /filtrat|filter paper/i,
  ],
};
function simulationFor(beat, subject, topic) {
  if (
    /^(intro|introduction)/.test(topic) ||
    ["example", "continuation", "recap", "recall", "test"].includes(
      beat.section,
    )
  )
    return;
  const fig = beat.figure || {},
    words = beat.text + " " + beat.title;
  if (
    /convex mirror|concave lens|diverging|virtual image/i.test(
      words + " " + fig.variant,
    )
  )
    return;
  let rule = simulations[subject + ":" + topic];
  if (
    subject === "chemistry" &&
    /titrat|neutralisation|end.point/i.test(beat.text) &&
    /titrat|burette/i.test(beat.text)
  )
    rule = ["titration", "titration", /titrat|burette/i];
  if (subject === "biology" && /animal cell/i.test(words))
    rule = ["cell", "biology", /animal cell/i];
  if (fig.scene && scenes.get(fig.scene)?.subject === subject)
    return scenes.get(fig.scene);
  if (!rule || !rule[2].test(words) || (fig.name && fig.name !== rule[0]))
    return;
  if (
    !fig.name &&
    !["graph", "filtration", "titration", "biology", "geometry"].includes(
      rule[1],
    )
  )
    return;
  return scenes.get(rule[1]);
}
function prepareCourse(data, subject, topic) {
  const sheets = [];
  let page, beat;
  function start(op) {
    page = {
      title: cleanInk(op.text || data.title),
      section: op.section,
      beats: [],
    };
    sheets.push(page);
    beat = null;
  }
  function say(text, concept) {
    beat = {
      title: page.title,
      section: page.section,
      text: cleanInk(text),
      concept,
      actions: [],
      lines: [],
    };
    page.beats.push(beat);
  }
  function action(a) {
    const k = a.op || a.type;
    if (["figure", "template", "scene"].includes(k))
      beat.figure = { ...a, name: a.name || a.template };
    else if (k === "write" || k === "label")
      beat.lines.push({ id: a.id, text: cleanInk(a.text) });
    else if (["ring", "tick", "underline", "arrow"].includes(k)) {
      const target = page.beats
        .flatMap((b) => b.lines)
        .find((l) => l.id === a.target);
      if (target) target.emphasis = true;
    } else if (k === "draw" || k === "highlight") beat.actions.push(a);
  }
  for (const op of data.steps || []) {
    if (op.op === "caption") {
      start(op);
      continue;
    }
    if (!op.op && op.narration != null) {
      start({ text: CONCEPT_NAMES[op.concept] || op.title || data.title });
      say(op.narration, op.concept);
      (op.actions || []).forEach(action);
      continue;
    }
    if (!page) start({ text: data.title });
    if (op.op === "say") say(op.text, op.concept);
    else if (op.op !== "pause") {
      if (!beat) say(op.text || page.title);
      if (op.op === "actions") (op.actions || []).forEach(action);
      else action(op);
    }
  }
  // Generated visual guides used to precede even the introduction.
  const guide =
    sheets.find((s) => /· visual/i.test(s.title)) ||
    sheets.find(
      (s) =>
        s.title.length >= 45 &&
        s.beats.some((b) => b.figure?.name === "concept_map"),
    );
  if (guide && sheets.length > 1) {
    sheets.splice(sheets.indexOf(guide), 1);
    guide.title = guide.title.split(" · ")[0];
    const first = sheets.findIndex((s) => !s.section);
    const topicTitle = guide.title;
    const core = sheets.filter((s) => !s.section && s.title).slice(0, 3);
    if (
      core.length &&
      !guide.beats.some((b) => b.figure?.name === "concept_map")
    ) {
      const goals = core.map((s) => ({ text: s.title }));
      const title = "Lesson objectives";
      sheets.unshift({
        title,
        beats: [
          {
            title,
            text: topicTitle + ". " + goals.map((g) => g.text).join(". ") + ".",
            lines: goals,
            actions: [],
          },
        ],
      });
    }
    // A text outline can open the lesson. Apparatus belongs inside the explanation.
    if (!guide.beats.some((b) => b.figure?.name === "concept_map")) {
      const point = Math.max(1, first + 2);
      sheets.splice(point, 0, guide);
    } else {
      guide.title = "Lesson objectives";
      const map = guide.beats.find((b) => b.figure)?.figure.labels;
      if (map?.a)
        guide.beats[0].text =
          topicTitle +
          ". " +
          [map.a, map.b, map.c].filter(Boolean).join(". ") +
          ".";
      sheets.unshift(guide);
    }
  }
  const examples = sheets.filter((s) => s.section === "example");
  if (examples.length > 1 && sheets.some((s) => s.section === "recap")) {
    const tests = examples.slice(-Math.min(2, examples.length - 1));
    tests.forEach((s, i) => {
      const pos = sheets.indexOf(s);
      const group = sheets.splice(
        pos,
        sheets[pos + 1]?.section === "continuation" ? 2 : 1,
      );
      group.forEach(
        (p) => (p.title = "Test question " + (i + 1) + " · " + p.title),
      );
      sheets.push(...group);
    });
  }
  if (examples.length < 3) {
    const count = examples.length > 1 ? 1 : 0;
    PRACTICE.filter(
      (q) => !sheets.some((s) => s.beats.some((b) => b.text === q.question)),
    )
      .slice(0, 2 - count)
      .forEach((q, i) => {
        start({ text: "Test question " + (i + count + 1), section: "test" });
        for (const part of [q.question, ...q.answer.split(/(?<=[.!?])\s+/)]) {
          say(part);
          action({ op: "write", text: part });
        }
      });
  }
  // The generator splits long speech before emitting its board line.
  for (const s of sheets) {
    for (let i = s.beats.length - 2; i >= 0; i--) {
      const prev = s.beats[i],
        next = s.beats[i + 1];
      if (
        !prev.figure &&
        !prev.actions.length &&
        !prev.lines.length &&
        prev.concept === next.concept
      ) {
        next.text = prev.text + " " + next.text;
        s.beats.splice(i, 1);
      }
    }
  }
  const course = [],
    seen = new Set();
  for (const sheet of sheets) {
    let prior = [];
    for (let b of sheet.beats) {
      b.title = sheet.title;
      const scene = course.length ? simulationFor(b, subject, topic) : null;
      if (scene && !seen.has(scene.id)) {
        b.scene = scene;
        seen.add(scene.id);
      }
      if (b.figure?.name === "concept_map") {
        b.lines = ["a", "b", "c"]
          .map((k) => ({ text: cleanInk(b.figure.labels?.[k]) }))
          .filter((l) => l.text);
        b.figure = null;
      }
      if (b.figure || b.scene || b.actions.length) prior = [];
      if (
        !b.lines.length &&
        !b.figure &&
        !b.scene &&
        !b.actions.length &&
        !prior.length &&
        b.text
      ) {
        b.lines.push({ text: b.text.split(/(?<=[.!?])\s+/)[0] });
      }
      const lines = b.lines.splice(0);
      do {
        const next = lines.splice(0, b.scene || b.figure ? 1 : 3);
        prior = prior
          .concat(next)
          .slice(b.scene || b.figure || b.actions.length ? -1 : -3);
        const words = b.text || next.map((l) => l.text).join(". ") || b.title;
        const chunks = words
          .split(/(?<=[.!?])\s+/)
          .flatMap((s) => s.match(/.{1,94}(?:\s+|$)|\S+/gu) || [s]);
        course.push({
          ...b,
          sheet,
          lines: [...prior],
          chunks: chunks.map(cleanInk).filter(Boolean),
        });
        if (lines.length) b = { ...b, text: "" };
      } while (lines.length);
    }
  }
  return course;
}
function typeset(el, value) {
  const text = cleanInk(value);
  el.textContent = text;
  if (!window.katex) return;
  // Inline math and chemical formulas within prose share the same safe renderer.
  const parts = text.split(
    /(\$[^$]+\$|\b(?:[A-Z][a-z]?[₀-₉0-9]*){2,}(?:[⁰-⁹⁺⁻]+)?(?=\s|[.,;:]|$))/gu,
  );
  if (
    !text.includes("→") &&
    parts.length > 1 &&
    parts.some((v, i) => i % 2 === 0 && v.trim())
  ) {
    el.replaceChildren();
    parts.forEach((part, i) => {
      if (i % 2 === 0 || (!part.startsWith("$") && SUBJECT !== "chemistry")) {
        el.append(part);
        return;
      }
      const span = document.createElement("span");
      el.append(span);
      const formula = part.startsWith("$")
        ? part.slice(1, -1)
        : "\\ce{" + part.replace(/[₀-₉]/g, (n) => n.charCodeAt(0) - 8320) + "}";
      try {
        katex.render(formula, span, {
          trust: false,
          maxExpand: 200,
          maxSize: 4,
        });
      } catch {
        span.textContent = part;
      }
    });
    return;
  }
  const chemical =
    SUBJECT === "chemistry" &&
    /^[A-Z0-9][A-Za-z0-9 +()→=^-]*$/.test(text) &&
    /→|^[A-Z][a-z]?\d/.test(text);
  const math =
    /^[-+\d\sA-Za-z=×÷()²³√π.^/−]+$/.test(text) &&
    /[=×÷]/.test(text) &&
    !/[a-z]{4}/i.test(text);
  if (chemical || math || /^\$.*\$$/.test(text)) {
    try {
      katex.render(
        chemical
          ? "\\ce{" + text.replaceAll("→", "->") + "}"
          : text
              .replace(/^\$|\$$/g, "")
              .replaceAll("²", "^2")
              .replaceAll("³", "^3"),
        el,
        { trust: false, maxExpand: 200, maxSize: 4 },
      );
    } catch {
      el.textContent = text;
    }
  }
}
function illustration(host, b, report) {
  host.dispose?.();
  host.dispose = null;
  host.className = "";
  host.replaceChildren();
  if (b.scene) {
    mountScene(host, b.scene, b.saved || b.figure?.params, report);
    return;
  }
  const f = b.figure;
  if (!f?.name && !b.actions.length) return;
  const svg = document.createElementNS(WB_NS, "svg");
  host.append(svg);
  const wb = initBoard(svg);
  const actions = f?.name
    ? [
        {
          type: "template",
          template: f.name,
          labels: f.labels,
          variant: f.variant,
        },
        ...b.actions,
      ]
    : b.actions;
  wb.plan = wbLegacyPlan(wb, { actions });
  wb.render(wb.plan.total);
  svg
    .querySelectorAll("text")
    .forEach((t) => (t.textContent = cleanInk(t.textContent)));
}
