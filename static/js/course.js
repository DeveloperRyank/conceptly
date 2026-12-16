// Resolve every visual before playback. A template can stay a static illustration.
const simulations = {
  "physics:waves_i": ["wave", "wave", /wave|amplitude/i],
  "physics:waves_ii": ["wave", "wave", /wave|amplitude/i],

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
  if (fig.scene && scenes.get(fig.scene)?.subject === subject)
    return scenes.get(fig.scene);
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
    const objectiveTitle = /^(?:lesson |learning )?(?:objectives?|goals?)\b/i;
    const existing = sheets.find((s) => objectiveTitle.test(s.title));
    const used = new Set([topicTitle.toLowerCase()]);
    const core = sheets
      .filter((s) => {
        const key = s.title.toLowerCase().trim();
        if (s.section || !key || used.has(key) || objectiveTitle.test(key))
          return false;
        used.add(key);
        return true;
      })
      .slice(0, 3);
    if (
      !existing &&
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
            text: goals.map((g) => g.text).join(". ") + ".",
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
    } else if (!existing) {
      guide.title = "Lesson objectives";
      const map = guide.beats.find((b) => b.figure)?.figure.labels;
      if (map?.a)
        guide.beats[0].text =
          [...new Set([map.a, map.b, map.c].filter(Boolean))].join(". ") + ".";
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
  // Introduce the subject in context before listing goals.
  if (
    /objectives|goals/i.test(sheets[0]?.title) &&
    sheets[1]?.beats.length &&
    !sheets[1].section
  ) {
    const first = sheets[1];
    if (first.beats.length > 1 && !first.beats[0].figure) {
      sheets.unshift({
        title: cleanInk(data.title) || first.title,
        section: "intro",
        beats: [first.beats.shift()],
      });
    } else if (!first.beats[0].figure) sheets.unshift(...sheets.splice(1, 1));
  }
  if (topic === "refraction_of_light") {
    const goals = sheets.find((s) =>
      /^(lesson|learning) objectives/i.test(s.title),
    );
    if (goals)
      goals.beats = [
        {
          text: "First we’ll predict which way light bends. Then we’ll calculate an angle and see when light reflects back into glass.",
          lines: [
            "Measure angles from the normal",
            "Use Snell’s law to find the refracted angle",
            "Predict total internal reflection",
          ].map((text) => ({ text })),
          actions: [],
        },
      ];
  }
  laboratorySteps(sheets, subject, topic);
  // The compiler paginates on paper size. Keep each worked problem together.
  for (let i = sheets.length - 1; i > 0; i--) {
    if (
      sheets[i].section === "continuation" &&
      ["example", "continuation"].includes(sheets[i - 1].section)
    ) {
      sheets[i - 1].beats.push(...sheets[i].beats);
      sheets.splice(i, 1);
    }
  }
  const course = [],
    seen = new Set();
  for (const sheet of sheets) {
    // Keep the last relationship visible while extending the same concept.
    const last = course.at(-1);
    const extendsConcept =
      last?.concept &&
      last.concept === sheet.beats[0]?.concept &&
      !last.sheet.section &&
      !sheet.section &&
      !last.scene &&
      !last.figure &&
      !last.actions.length &&
      sheet.beats[0].lines.length;
    let prior = extendsConcept ? last.lines.slice(-1) : [];
    const example = sheet.section === "example" || sheet.section === "test";
    const question = example ? sheet.beats[0]?.lines.slice() || [] : [];
    for (const line of question) line.problem = true;
    for (let b of sheet.beats) {
      b.title = sheet.title;
      const scene = course.length ? simulationFor(b, subject, topic) : null;
      if (scene && seen.has(scene.id) && b.figure?.scene && !b.figure.name)
        continue;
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
        const visual = b.scene || b.figure || b.actions.length;
        const next = lines.splice(
          0,
          visual ? 1 : lines[0]?.problem ? lines.length : 3,
        );
        const history = prior.concat(next);
        prior = visual
          ? history.slice(-1)
          : example
            ? [
                ...history.filter((l) => l.problem),
                ...history.filter((l) => !l.problem).slice(-6),
              ]
            : history.slice(-5);
        const words = b.text || next.map((l) => l.text).join(". ") || b.title;
        const chunks = sentenceParts(words);
        course.push({
          ...b,
          sheet,
          lines: [...prior],
          additions: next,
          chunks: chunks.map(cleanInk).filter(Boolean),
        });
        if (lines.length) b = { ...b, text: "" };
      } while (lines.length);
    }
  }
  // Ask for the next operation once the learner has seen a method in use.
  const guided = course.find(
    (b, i) =>
      b.section === "example" &&
      course[i + 1]?.sheet === b.sheet &&
      !b.title.startsWith("Test question") &&
      b.lines.some((l) => l.problem) &&
      b.lines.some((l) => !l.problem),
  );
  if (guided) guided.predict = true;
  for (const [i, b] of course.entries()) {
    if (
      b.title.startsWith("Test question") &&
      b.section !== "continuation" &&
      course[i - 1]?.sheet !== b.sheet
    )
      b.challenge = true;
  }
  return course;
}
function sentenceParts(text) {
  // Never split decimal numbers, abbreviations or a long sentence at a character limit.
  return text
    .split(/(?<!\b(?:e\.g|i\.e|Dr|Mr|Mrs|Fig|No|vs)\.)(?<=[.!?])\s+/i)
    .map(cleanInk)
    .filter(Boolean);
}

function formulaSource(raw, chemistry) {
  let value = raw
    .trim()
    .replace(/[₀-₉]+/gu, (sub) => {
      const digits = Array.from(sub, (n) => n.charCodeAt(0) - 8320).join("");
      return chemistry ? digits : "_{" + digits + "}";
    })
    .replace(
      /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/gu,
      (exponent) =>
        "^{" + exponent.normalize("NFKC").replaceAll("−", "-") + "}",
    );
  if (chemistry)
    return "\\ce{" + value.replaceAll("→", "->").replaceAll("⇌", "<=>") + "}";
  return value
    .replaceAll("−", "-")
    .replaceAll("×", "\\times ")
    .replaceAll("÷", "\\div ")
    .replaceAll("π", "\\pi ")
    .replaceAll("≤", "\\le ")
    .replaceAll("≥", "\\ge ")
    .replaceAll("≠", "\\ne ")
    .replaceAll("±", "\\pm ")
    .replace(/√\(([^()]+)\)/g, "\\sqrt{$1}")
    .replace(/√(\d+(?:\.\d+)?|[a-z])/gi, "\\sqrt{$1}")
    .replace(/\^\(([^()]+)\)/g, "^{$1}")
    .replace(/\^([+-]?\d{2,}|-\d+)/g, "^{$1}")
    .replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, "\\frac{$1}{$2}")
    .replace(
      /(^|[=+\s])(\d+|[A-Za-z])\/(\d+|[a-zA-Z])(?=$|[\s,;=])/g,
      "$1\\frac{$2}{$3}",
    );
}

function typeset(el, value, subject = SUBJECT) {
  const text = cleanInk(value)
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(
      /\\\\(?=(?:frac|sqrt|sin|cos|tan|theta|pi|ce|text|times|cdot)\b)/g,
      "\\",
    );
  el.replaceChildren();
  function math(raw, chemical = false) {
    const span = document.createElement("span");
    try {
      katex.render(formulaSource(raw, chemical), span, {
        trust: false,
        maxExpand: 200,
        maxSize: 4,
        strict: "ignore",
      });
      el.append(span);
    } catch {
      // Keep readable content even for a malformed command from the generator.
      el.append(spokenMath(raw));
      el.dataset.formulaFallback = "true";
    }
  }
  function plain(source) {
    if (subject === "chemistry") {
      // Match complete reactions before individual ions, including state symbols.
      const species = String.raw`(?:\d+\s*)?(?:[A-Z][a-z]?[₀-₉0-9]*|\([A-Z][A-Za-z₀-₉0-9]*\)[₀-₉0-9]*)+(?:[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+|\^\d*[+-]|[+-](?![A-Za-z]))?(?:\((?:aq|s|g|l)\))?`;
      const pattern = new RegExp(
        "\\b" + species + "(?:\\s*(?:→|⇌|\\+)\\s*" + species + ")*(?![a-z])",
        "gu",
      );
      let at = 0;
      for (const m of source.matchAll(pattern)) {
        if (!/[₀-₉0-9⁺⁻→⇌+()-]|[A-Z].*[A-Z]/.test(m[0])) continue;
        el.append(source.slice(at, m.index));
        math(m[0], true);
        at = m.index + m[0].length;
      }
      el.append(source.slice(at));
      return;
    }
    if (!["physics", "mathematics"].includes(subject)) {
      el.append(source);
      return;
    }
    // Keep trigonometric functions and grouped numerators intact.
    if (
      /^[a-zA-Z0-9₀-₉⁰-⁹ .+×÷=≤≥≈π°−/^()√-]+$/u.test(source) &&
      /[=≈]/.test(source) &&
      !/([A-Za-z]{3,})/.test(source.replace(/sin|cos|tan|log|sqrt/gi, ""))
    ) {
      math(
        source
          .replace(/\b(sin|cos|tan|log)\b/g, "\\$1 ")
          .replaceAll("≈", "\\approx "),
      );
      return;
    }
    // Preserve prose and typeset the mathematical runs embedded in it.
    for (const part of source.split(/([A-Za-z]{3,}|[,;:!?]|\.(?!\d))/)) {
      if (!part) continue;
      if (!/[=×÷√²³⁰¹⁴-⁹π≤≥≠±^₀-₉]|[\w)]\/[\w(]/.test(part)) {
        el.append(part);
        continue;
      }
      el.append(part.match(/^\s*/)[0]);
      math(part);
      el.append(part.match(/\s*$/)[0]);
    }
  }
  const tokens = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]/g;
  let offset = 0;
  for (const m of text.matchAll(tokens)) {
    plain(text.slice(offset, m.index));
    math(m.slice(1).find(Boolean));
    offset = m.index + m[0].length;
  }
  const tail = text.slice(offset);
  if (
    /\\(?:frac|dfrac|sqrt|ce|begin|times|text|left|pi|theta|cdot)\b/.test(tail)
  )
    math(tail);
  else plain(tail);
}
function illustration(host, b, report) {
  host.dispose?.();
  host.dispose = null;
  host.className = "";
  host.replaceChildren();
  if (b.scene) {
    if (b.scene.experiment) return experiment(host, b.scene, b.saved, report);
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
  for (const item of wb.plan.scenes[0].items) {
    if (item.chars)
      item.chars = item.chars.filter((c) => c.ch === " " || cleanInk(c.ch));
  }
  return (progress) => wb.render(progress * wb.plan.total);
}

// Spoken forms are kept separate from the expression rendered on the board.
function spokenMath(source) {
  return cleanInk(source)
    .replace(/\\(?:left|right|displaystyle)\b/g, "")
    .replace(
      /\\(?:d?frac|tfrac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g,
      " $1 divided by $2 ",
    )
    .replace(/\\sqrt\{([^{}]+)\}/g, " the square root of $1 ")
    .replace(/(?:\\sin|sin)\^\{?-1\}?/g, "inverse sine ")
    .replace(/\\(?:ce|text|mathrm|operatorname)\{/g, " ")
    .replace(/\\(?:times|cdot)|×/g, " times ")
    .replace(/\\div|÷/g, " divided by ")
    .replace(/\\approx|≈/g, " approximately ")
    .replace(/\\pi\b|π/g, " pi ")
    .replace(/\\theta|θ/g, " theta ")
    .replace(/\\sin\b/g, " sine ")
    .replace(/\\cos\b/g, " cosine ")
    .replace(/\\tan\b/g, " tangent ")
    .replace(/\\(?:to|rightarrow)|→/g, " yields ")
    .replace(/\^\{?2\}?(?!\d)|²/g, " squared ")
    .replace(/\^\{?3\}?(?!\d)|³/g, " cubed ")
    .replace(/\^/g, " to the power ")
    .replace(/[₀-₉]+/g, (s) => " " + s.normalize("NFKC") + " ")
    .replace(/°/g, " degrees ")
    .replace(/=/g, " equals ")
    .replace(/(?<=\d)\s*\/\s*(?=\d)/g, " divided by ")
    .replace(/\\[()[\]]|[{}$\\_]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.?!])/g, "$1")
    .trim();
}

// Plan the teacher's opening, checkpoints and closing once, before narration.
function planLesson(beats, title) {
  if (!beats.length) return beats;
  const topic = cleanInk(title);
  const core = beats.filter(
    (b) =>
      !b.section &&
      !b.scene &&
      !/^(?:lesson |learning )?(?:intro|welcome|objectives|goals|overview|review · example)/i.test(
        b.title,
      ),
  );
  const headings = [
    ...new Set(
      core
        .map((b) => b.title.replace(/^Review · /, ""))
        .filter((t) => t && t !== topic && t.length < 65),
    ),
  ].slice(0, 3);
  const map = beats.find((b) => b.figure?.name === "concept_map")?.figure
    .labels;
  if (headings.length < 2 && map)
    headings.splice(
      0,
      headings.length,
      ...[map.a, map.b, map.c].filter(Boolean),
    );
  const route =
    {
      fluid_flow:
        "First we'll follow water through a pipe. Then we'll use conservation of volume to explain why a narrow section speeds it up. Finally, we'll connect that speed to pressure.",
      hookes_law:
        "We'll start by measuring the change in a spring's length. Then we'll add weights to see how force and extension are related, and find where that rule stops working.",
      refraction_of_light:
        "We'll start by finding the normal. That line lets us measure how light bends, and those angles let us calculate the path of the ray using Snell's law.",
    }[TOPIC] ||
    (headings.length >= 2
      ? "We'll start with " +
        headings[0] +
        ". We'll use that idea to make sense of " +
        headings[1] +
        ". " +
        (headings[2]
          ? "Then we'll bring both together as we explore " + headings[2] + "."
          : "Then we'll try applying it together.")
      : "We'll start with the main idea, see how it works in an example, and then give you a chance to explain it in your own words.");
  const bookend = (section, name, text, note) => {
    const sheet = { section, title: name, beats: [] };
    const lines = [{ text: note }];
    const b = {
      sheet,
      section,
      title: name,
      text,
      lines,
      additions: lines,
      actions: [],
      chunks: sentenceParts(text),
    };
    sheet.beats.push(b);
    return b;
  };
  const lesson = beats.filter(
    (b) =>
      !/^(lesson |learning )?(objectives|goals)$/i.test(b.title) || b.scene,
  );
  if (!lesson.length) return beats;
  const opening = bookend(
    "welcome",
    reviewing ? "Review · " + topic : topic,
    "Hello, welcome to today's lesson on " +
      topic +
      ". " +
      route +
      " Let's begin.",
    headings.join("   ·   ") || topic,
  );
  const closingIdea = {
    fluid_flow:
      "For the same volume flow, halving the cross-sectional area doubles the speed. That's why the water markers moved faster in the narrow pipe.",
    hookes_law:
      "Within the elastic range, doubling the force doubles the extension. Remember to measure from the spring's unloaded length.",
    refraction_of_light:
      "Measure both angles from the normal. When light enters a medium with a higher refractive index at an angle, it bends towards that normal.",
  }[TOPIC];
  const ending = bookend(
    "closing",
    "Before you go",
    "That brings us to the end of " +
      topic +
      ". " +
      (closingIdea ||
        (headings.length > 1
          ? "Can you explain how " +
            headings[0] +
            " connects to " +
            headings[1] +
            " without looking at your notes?"
          : "Try explaining the main idea to someone else, using an example of your own.")) +
      " If you're unsure, revisit that part in the outline. Thanks for learning with me.",
    closingIdea || "One idea, one example, in your own words.",
  );
  const visualRules = {
    chemistry: [
      [/fractional distillation|distillation apparatus/i, "distillation"],
      [/filter paper|filtration/i, "filtration"],
      [/titration|burette/i, "titration"],
      [/methane molecule/i, "methane"],
      [/water molecule/i, "water"],
      [/activation energy/i, "energy_profile"],
    ],
    physics: [
      [
        /streamline|equation of continuity|narrower pipe|volume flow rate/i,
        "flow_section",
      ],
      [/spring constant|elastic limit/i, "spring"],
      [/capacitor plates|parallel.plate capacitor/i, "capacitor"],
      [/electroscope/i, "electroscope"],
      [/bar magnet/i, "magnetism"],
      [/wave crest|wavelength/i, "wave"],
      [/pivot|fulcrum/i, "lever"],
    ],
    computer: [
      [/central processing unit|input devices/i, "computer_system"],
      [/star topology|star network/i, "network"],
    ],
    mathematics: [
      [/3x\s*\+\s*2\s*=\s*11/i, "balance_terms"],
      [/right.angled triangle/i, "triangle"],
      [/cuboid/i, "cuboid3d"],
    ],
  };
  const used = new Set(lesson.map((b) => b.figure?.name));
  let section = 0;
  for (const [i, b] of lesson.entries()) {
    if (
      !b.scene &&
      !b.figure &&
      !b.actions.length &&
      !b.section &&
      b.lines.length <= 2
    ) {
      const rule = visualRules[SUBJECT]?.find(
        ([pattern, name]) => !used.has(name) && pattern.test(b.text),
      );
      if (rule) {
        b.figure = { name: rule[1] };
        used.add(rule[1]);
      }
    }
    if (b.scene) continue;
    if (b.predict)
      b.followUp =
        "Before I show you, which operation would you try next, and why?";
    else if (
      !b.section &&
      !b.scene &&
      lesson[i + 1]?.sheet !== b.sheet &&
      !/introduction|objectives/i.test(b.title)
    ) {
      section++;
      if (section === 2)
        b.followUp =
          "Let's pause here. How would you explain " +
          b.title.replace(/^Review · /, "") +
          " to a friend?";
      if (section === 5)
        b.followUp =
          "Can you give me a real example of " +
          b.title.replace(/^Review · /, "") +
          " and explain what happens?";
    }
  }
  if (!lesson.some((b) => b.followUp) && core.length)
    core.at(-1).followUp =
      "What would you tell a classmate who asked how " + topic + " works?";
  return [opening, ...lesson, ending];
}
