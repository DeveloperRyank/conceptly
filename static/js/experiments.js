// Local experiments. Values in SI units except the areas shown in square cm.
lab(
  "physics",
  "fluid_flow",
  "flow",
  "Measure water speed",
  /continuity|cross.section|volume flow/i,
  "Keep the flow at two litres each second. Halve the outlet area from forty to twenty square centimetres. Watch the water markers and compare both speeds. What stayed constant?",
  "Q = Av = 0.002 m³/s",
);
lab(
  "physics",
  "hookes_law",
  "loadLab",
  "Measure spring extension",
  /extension|elastic|force/i,
  "Start with a hundred grams. Double the mass, then wait for the spring to settle. Compare the extension against the ruler. What happens when you double the load again?",
  "F = kx   ·   k = 25 N/m   ·   g ≈ 10 m/s²",
);
for (const id of ["flow", "loadLab"])
  scenes.set(id, { id, subject: "physics", experiment: true });

function experiment(host, scene, saved, report) {
  const flow = scene.id === "flow";
  host.className = "experiment";
  host.innerHTML =
    '<svg viewBox="0 0 720 370" aria-hidden="true"></svg><div class="lab-controls"><button aria-label="Decrease">−</button><label><span></span><input type="range"></label><button aria-label="Increase">+</button></div><output aria-live="polite"></output>';
  const svg = host.firstChild,
    input = host.querySelector("input"),
    output = host.lastChild;
  const key = flow ? "area" : "grams";
  Object.assign(
    input,
    flow ? { min: 10, max: 40, step: 5 } : { min: 0, max: 500, step: 50 },
  );
  input.value = saved?.[key] ?? (flow ? 40 : 100);
  if (!flow) svg.setAttribute("viewBox", "60 0 560 370");
  let frame,
    last,
    phase = 0,
    height = 0,
    velocity = 0,
    target = 0,
    markers,
    visible = false;
  const path = (d) => '<path d="' + d + '"/>';
  const tube = (x) => Math.max(0, Math.min(1, (x - 235) / 210));
  function update(user) {
    const x = Number(input.value);
    host.querySelector("span").textContent = flow
      ? "Outlet " + x + " cm²"
      : "Load " + x + " g";
    if (flow) {
      const speed = 20 / x,
        h = 80 * Math.sqrt(x / 40);
      svg.innerHTML =
        '<path fill="#163e5d" stroke="#80d2ec" d="M20 100H235L445 ' +
        (180 - h) +
        "H700V" +
        (180 + h) +
        'H445L235 260H20Z"/>' +
        label(130, 60, "40 cm²") +
        label(570, 60, x + " cm²") +
        label(135, 310, "0.50 m/s") +
        label(570, 310, speed.toFixed(2) + " m/s") +
        Array.from(
          { length: 36 },
          () => '<circle r="5" fill="#83e1ed" stroke="none"/>',
        ).join("");
      markers = svg.querySelectorAll("circle");
      output.textContent =
        "Outlet speed × " + (40 / x).toFixed(2) + "   ·   Flow stays at 2 L/s";
      report({ scene: scene.id, area: x, speed, flowLitres: 2 }, user);
    } else {
      target = x / 25;
      svg.innerHTML =
        path("M140 30H420M280 30V48M440 103V303") +
        '<path stroke-dasharray="5 8" d="M120 103H440"/>' +
        label(146, 85, "Rest") +
        Array.from(
          { length: 11 },
          (_, i) =>
            path("M440 " + (103 + 20 * i) + "h16") +
            (i % 2 === 0 ? label(513, 110 + 20 * i, i * 2 + " cm") : ""),
        ).join("") +
        '<polyline stroke="#91dcea" stroke-width="4"/><g class="weight"><path stroke="#ff796c" d="M280 0H437"/><rect x="226" width="108" height="48" rx="9" fill="#713b42"/>' +
        label(280, 31, x + " g") +
        "</g>";
      output.textContent =
        "Force " +
        (x / 100).toFixed(1) +
        " N   ·   Settled extension " +
        target +
        " cm";
      report(
        { scene: scene.id, grams: x, force: x / 100, extension: target / 100 },
        user,
      );
    }
    draw(0);
    start();
  }
  function draw(dt) {
    if (flow) {
      // Progress is proportional to volume traversed, so speed varies as 1/area.
      const ratio = Number(input.value) / 40;
      const volume = (x) =>
        x - (1 - ratio) * (105 * tube(x) ** 2 + Math.max(0, x - 445));
      const span = volume(700) - 20;
      phase = (phase + (dt * 80) / span) % 1;
      markers.forEach((node, i) => {
        const v = 20 + span * ((phase + i / 36) % 1);
        let a = 20,
          b = 700;
        for (let n = 0; n < 13; n++) {
          const m = (a + b) / 2;
          if (volume(m) < v) a = m;
          else b = m;
        }
        node.setAttribute("cx", a);
        node.setAttribute(
          "cy",
          180 + ((i % 3) - 1) * 44 * Math.sqrt(1 - (1 - ratio) * tube(a)),
        );
      });
    } else {
      // Damped motion around mg/k. The support has a small effective mass.
      const w = Math.sqrt(25 / (Number(input.value) / 1000 + 0.03));
      for (let i = 0; i < 5; i++) {
        velocity +=
          (((target - height) * w * w - 1.25 * w * velocity) * dt) / 5;
        height += (velocity * dt) / 5;
      }
      if (Math.abs(height - target) + Math.abs(velocity) < 0.005) {
        height = target;
        velocity = 0;
      }
      const y = 103 + height * 10;
      svg
        .querySelector("polyline")
        .setAttribute(
          "points",
          Array.from({ length: 121 }, (_, i) => [
            280 + 34 * Math.sin((i * Math.PI) / 6),
            48 + ((y - 48) * i) / 120,
          ]).join(" "),
        );
      svg
        .querySelector(".weight")
        .setAttribute("transform", "translate(0 " + y + ")");
    }
  }
  function tick(t) {
    frame = null;
    draw(Math.min(0.04, (t - (last || t)) / 1000));
    last = t;
    if (flow || height !== target || velocity) start();
  }
  function start() {
    if (visible && !document.hidden && !frame)
      frame = requestAnimationFrame(tick);
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = last = null;
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    visible ? start() : pause();
  });
  const visibility = () => (document.hidden ? pause() : start());
  observer.observe(host);
  document.addEventListener("visibilitychange", visibility);
  host.dispose = () => {
    pause();
    visible = false;
    observer.disconnect();
    document.removeEventListener("visibilitychange", visibility);
  };
  input.oninput = () => update(true);
  host.querySelectorAll("button").forEach(
    (button, i) =>
      (button.onclick = () => {
        input.stepUp(i ? 1 : -1);
        update(true);
      }),
  );
  update(false);
}

// Keep the existing numerical ranges, but show what each value physically changes.
function instrument(topic, scale, render) {
  const scene = scenes.get("plot_physics_" + topic);
  if (!scene) return;
  const original = scene.render;
  scene.perUnit = scale;
  scene.render = (x) => {
    const plot = original(x),
      frame = render(x);
    return { ...plot, ...frame, state: { ...plot.state, ...frame.state } };
  };
}
instrument("gas_laws", 48, (v) => {
  const piston = 100 + 48 * v;
  const dots = Array.from({ length: 24 }, (_, i) =>
    circle(
      100 + ((i % 6) + 0.5) * 8 * v,
      130 + 32 * Math.floor(i / 6),
      4,
      "beam",
    ),
  ).join("");
  return {
    anchors: { piston: [piston, 180] },
    state: { volume: v, pressure: 120 / v },
    svg:
      line("M610 90H100V270H610") +
      line("M" + piston + " 90V270M" + piston + " 180H665", "beam") +
      dots +
      label(350, 53, "Sealed gas at constant temperature") +
      label(350, 322, "Move the piston to compress the gas"),
    read: v.toFixed(1) + " L   ·   " + (120 / v).toFixed(1) + " kPa",
  };
});
instrument("pressure", 48, (a) => {
  const right = 120 + 48 * a;
  return {
    anchors: { edge: [right, 245] },
    state: { area: a, pressure: 60 / a },
    svg:
      line("M80 245H640M120 245V130H" + right + "V245") +
      line("M" + (120 + 24 * a) + " 45v70l-10 -14m10 14l10 -14", "beam") +
      label(350, 25, "60 N downward") +
      label(350, 310, "Change the contact area"),
    read: a.toFixed(1) + " m²   ·   " + (60 / a).toFixed(1) + " Pa",
  };
});
instrument("uniform_circular_motion", 48, (v) => {
  const accel = (v * v) / 2;
  return {
    anchors: { speed: [120 + 48 * v, 330] },
    state: { speed: v, acceleration: accel },
    svg:
      circle(360, 149, 108, "axis") +
      line("M120 330H600") +
      label(360, 296, "Slide to change speed") +
      label(360, 157, "r = 2 m") +
      '<g class="orbit">' +
      circle(468, 149, 10, "beam") +
      (v
        ? line("M456 149h-" + (8 + accel * 1.4) + "l7 -6m-7 6l7 6", "beam")
        : "") +
      "</g>" +
      label(116, 95, "Acceleration") +
      label(116, 130, "points inward"),
    read: v.toFixed(1) + " m/s   ·   " + accel.toFixed(2) + " m/s²",
  };
});

function experimentHint(b) {
  const state = b.saved || {};
  if (b.scene.id === "flow")
    return state.area === 20
      ? "You halved the area. The water now moves twice as fast to carry the same volume each second."
      : "Can you make the outlet speed 1 m/s? Change the outlet area and watch the water markers.";
  if (b.scene.id === "loadLab")
    return state.grams === 200
      ? "You doubled the load. Extension changed from 4 to 8 cm. Can you predict the extension at 400 g?"
      : state.grams === 400
        ? "16 cm. Each extra 100 g adds 4 cm in this spring's elastic range."
        : "Set the load to 200 g. Where will the pointer settle compared with the 100 g mark at 4 cm?";
  if (
    Number.isFinite(state.x) &&
    Number.isFinite(state.y) &&
    b.baseline?.x !== state.x
  ) {
    const fmt = (n) => Number(n.toFixed(3));
    const change = state.y - b.baseline.y;
    return (
      "Starting point (" +
      fmt(b.baseline.x) +
      ", " +
      fmt(b.baseline.y) +
      "). The output " +
      (change === 0
        ? "is unchanged."
        : (change > 0 ? "rose" : "fell") +
          " by " +
          fmt(Math.abs(change)) +
          ".") +
      " Try another value to test the rule."
    );
  }
  return b.text;
}
