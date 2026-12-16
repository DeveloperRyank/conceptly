// Fixed scene vocabulary. Only validated scalar parameters reach SVG geometry.
const scenes = new Map();
const cleanInk = (value) =>
  String(value ?? "")
    .replace(
      /[\p{Extended_Pictographic}\uFE0F\u200D\p{Regional_Indicator}]/gu,
      "",
    )
    .replace(/--?>/g, "→")
    .replace(/—/g, ", ")
    .trim();
const escapeInk = (value) =>
  cleanInk(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const line = (d, cls = "") => `<path class="${cls}" d="${d}"/>`;
const label = (x, y, t) => `<text x="${x}" y="${y}">${escapeInk(t)}</text>`;
const circle = (x, y, r, cls = "") =>
  `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}"/>`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function register(id, subject, key, schema, render, axis = "x") {
  const [min, max, initial, step] = schema;
  scenes.set(id, {
    id,
    subject,
    key,
    schema: { [key]: schema },
    axis,
    render,
    validate(params) {
      let x = params?.[key];
      return Number.isFinite(x) && x >= min && x <= max ? x : initial;
    },
    report(x) {
      return { scene: id, [key]: x, ...render(x).state };
    },
  });
}
function optics(u, lens) {
  const pole = lens ? 360 : 615,
    f = 115,
    v = (f * u) / (u - f),
    x = pole - u,
    end = pole + (lens ? v : -v),
    h = (42 * v) / u;
  const anchors = {
    object: [x, 143],
    image: [end, 185 + h],
    focus: [pole - f, 185],
    pole: [pole, 185],
  };
  const glass = lens
    ? "M360 34Q300 185 360 336Q420 185 360 34Z"
    : "M550 26Q680 185 550 344";
  return {
    anchors,
    state: {
      imageDistance: +v.toFixed(1),
      magnification: +(-v / u).toFixed(2),
    },
    svg:
      line("M30 185H690", "axis") +
      line(glass, "glass") +
      line(
        `M${x} 185V143H${pole}L${end} ${185 + h}M${x} 143L${pole} 185L${end} ${185 + h}`,
        "rays",
      ) +
      line(`M${x} 185V143M${end} 185v${h}m-6 -9l6 9 6 -9`) +
      label(x, 244, "Object") +
      label(end, 232 + h, "Image") +
      [1, 2]
        .map(
          (i) =>
            circle(pole - i * f, 185, 4) +
            label(pole - i * f, 209, i === 1 ? "F" : lens ? "2F" : "C"),
        )
        .join(""),
    read: `u ${u}     v ${v.toFixed(1)}     Magnification ${(-v / u).toFixed(2)}`,
  };
}
register(
  "mirror",
  "physics",
  "distance",
  [160, 540, 380, 5],
  (u) => optics(u, false),
  "reverse",
);
register(
  "lens",
  "physics",
  "distance",
  [182, 300, 245, 5],
  (u) => optics(u, true),
  "reverse",
);
register(
  "titration",
  "chemistry",
  "delivered",
  [0, 50, 18, 1],
  (v) => ({
    anchors: {
      valve: [
        360 + 35 * Math.cos((v * Math.PI) / 50),
        182 + 35 * Math.sin((v * Math.PI) / 50),
      ],
      tip: [360, 220],
    },
    read: `Burette reading   ${v} mL`,
    svg:
      line(
        "M342 16V165L360 182L378 165V16M360 182V220M325 182H360M342 231V263L293 342Q288 353 305 353H415Q432 353 427 342L378 263V231M335 231H385",
      ) +
      line(`M345 ${20 + v * 2.8}H375V163L360 177L345 163Z`, "liquid") +
      line(
        `M${310 + v * 0.6} ${324 - v * 0.96}h${100 - v * 1.2}L422 348H298Z`,
        "liquid",
      ) +
      Array.from({ length: 11 }, (_, i) => line(`M342 ${20 + i * 14}h12`)).join(
        "",
      ) +
      line(
        "M360 182L" +
          (360 + 35 * Math.cos((v * Math.PI) / 50)) +
          " " +
          (182 + 35 * Math.sin((v * Math.PI) / 50)),
      ) +
      (v > 0 && v < 50 ? circle(360, 223, 4, "drop") : "") +
      label(263, 80, "Burette") +
      label(482, 190, "Valve") +
      label(515, 320, "Flask"),
  }),
  "dial",
);
register(
  "cuboid",
  "mathematics",
  "height",
  [1, 6, 4, 1],
  (h) => ({
    anchors: { corner: [434, 290 - h * 40] },
    state: { volume: 6 * h },
    read: `3 × 2 × ${h}     Volume   ${6 * h} units³`,
    svg:
      line(
        `M226 290H434V${290 - h * 40}H226ZM226 ${290 - h * 40}l76 -50h208l-76 50M510 ${240 - h * 40}V240L434 290`,
        "solid",
      ) +
      label(330, 325, "3") +
      label(500, 290, "2") +
      label(200, 295 - h * 20, h),
  }),
  "y",
);
register("graph", "mathematics", "x", [-4, 4, 2, 0.25], (x) => ({
  anchors: { point: [360 + x * 55, 300 - 15 * x * x] },
  state: { y: x * x },
  read: `y = x²       (${x}, ${x * x})`,
  svg:
    line("M65 300H655M360 345V18", "axis") +
    line("M140 60Q360 540 580 60") +
    label(670, 307, "x") +
    label(382, 32, "y"),
}));
register("geometry", "mathematics", "base", [2, 10, 7, 1], (b) => ({
  anchors: { corner: [150 + b * 40, 293] },
  svg:
    line(`M150 293V53L${150 + b * 40} 293ZM150 273h20v20`) +
    label(125, 180, "6") +
    label(150 + b * 20, 328, b),
  state: { area: 3 * b },
  read: `Area   ${3 * b} units²`,
}));
register(
  "circuit",
  "physics",
  "closed",
  [0, 1, 1, 1],
  (c) => ({
    anchors: { contact: [420, 80] },
    read: c ? "Closed circuit" : "Open circuit",
    svg:
      line(
        `M320 80H145V146M145 224V290H345M375 290H575V80H420M320 80L420 ${c ? 80 : 35}M345 250V330M375 270V310`,
      ) +
      circle(145, 185, 39, c ? "lit" : "bulb") +
      line("M118 158L172 212M118 212L172 158") +
      label(230, 192, "Lamp") +
      label(370, 120, "Switch") +
      label(448, 322, "Cell"),
  }),
  "toggle",
);
register(
  "biology",
  "biology",
  "detail",
  [0, 1, 0, 1],
  (v) => ({
    anchors: { nucleus: [320, 178] },
    read: v ? "Nucleus · contains genetic material" : "Animal cell",
    svg:
      '<ellipse cx="360" cy="185" rx="215" ry="136" class="liquid"/>' +
      circle(320, 178, 57) +
      line("M340 158L470 40H550M523 273L565 324H610M420 208L545 164H578") +
      label(600, 47, "Nucleus") +
      label(625, 171, "Cytoplasm") +
      label(610, 350, "Membrane") +
      (v ? line("M290 160q55 68 50 0t-50 0", "rays") : ""),
  }),
  "toggle",
);
register(
  "filtration",
  "chemistry",
  "filtered",
  [0, 100, 40, 5],
  (v) => ({
    anchors: { level: [410, 329 - v * 0.7] },
    read: `Filtrate   ${v} mL`,
    svg:
      line(
        "M230 35H490L370 165V215H350V165ZM265 54H455L360 155ZM297 231V345H423V231",
      ) +
      line(`M302 ${329 - v * 0.7}H418V340H302Z`, "liquid") +
      circle(360, 220, 4, "drop") +
      label(530, 94, "Filter paper") +
      label(515, 300, "Filtrate"),
  }),
  "y",
);
register("equation", "mathematics", "x", [1, 9, 3, 1], (x) => ({
  anchors: { point: [160 + x * 40, 210] },
  read: `x = ${x}`,
  svg:
    label(360, 115, `2 × ${x} + 1 = ${2 * x + 1}`) +
    line("M200 210H520") +
    label(200, 250, 1) +
    label(520, 250, 9),
}));

function mountScene(host, scene, params, report) {
  let x = scene.validate(params),
    [lo, hi, , step] = scene.schema[scene.key],
    drag;
  host.innerHTML =
    '<svg viewBox="0 0 720 370"><g></g><g class="grip" tabindex="0" role="slider"><circle r="32" fill="transparent" stroke="none"/><circle r="10"/><circle r="3"/></g></svg><small></small>';
  const svg = host.firstChild,
    grip = svg.lastChild;
  const mesh = scene.id === "cuboid" ? solid(host) : null;
  let media;
  if (scene.id === "refraction") {
    media = document.createElement("div");
    media.className = "media-pair";
    for (const [key, name, initial] of [
      ["n1", "From", 1],
      ["n2", "To", 1.5],
    ]) {
      const field = document.createElement("label"),
        select = document.createElement("select");
      field.textContent = name;
      for (const [material, n] of [
        ["Air", 1],
        ["Water", 1.33],
        ["Glass", 1.5],
        ["Diamond", 2.42],
      ])
        select.add(new Option(material + " · " + n, n));
      select.value = params?.[key] || initial;
      select.onchange = () => change(x);
      field.append(select);
      media.append(field);
    }
    host.prepend(media);
  }
  function paint() {
    const data = media
        ? rayBoard(
            x,
            ...Array.from(media.querySelectorAll("select"), (el) =>
              Number(el.value),
            ),
          )
        : scene.render(x),
      [cx, cy] = Object.values(data.anchors)[0];
    svg.firstChild.innerHTML = data.svg;
    if (scene.id === "plot_physics_uniform_circular_motion") {
      const group = svg.querySelector(".orbit");
      if (x && group) {
        group.style.transformOrigin = "360px 149px";
        group.animate([{transform:"rotate(0deg)"},{transform:"rotate(360deg)"}],
          {duration:4000*Math.PI/x,iterations:Infinity});
      }
    }
    mesh?.(x);
    grip.setAttribute("transform", `translate(${cx} ${cy})`);
    for (const [k, v] of Object.entries({
      label: scene.key,
      valuemin: lo,
      valuemax: hi,
      valuenow: x,
      valuetext: data.read,
    }))
      grip.setAttribute("aria-" + k, v);
    host.lastChild.textContent = data.read;
    report(
      { scene: scene.id, [scene.key]: x, ...data.state },
      grip.classList.contains("used"),
    );
  }
  function change(value) {
    grip.classList.add("used");
    x = clamp(Math.round(value / step) * step, lo, hi);
    paint();
  }
  grip.onkeydown = (e) => {
    if (
      [
        "ArrowUp",
        "ArrowRight",
        "ArrowDown",
        "ArrowLeft",
        "Enter",
        " ",
      ].includes(e.key)
    ) {
      e.preventDefault();
      e.stopPropagation();
      change(
        scene.axis === "toggle"
          ? 1 - x
          : x + (/Up|Right/.test(e.key) ? step : -step),
      );
    }
  };
  grip.onpointerdown = (e) => {
    grip.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, x];
    if (scene.axis === "toggle") change(1 - x);
  };
  grip.onpointermove = (e) => {
    if (!drag || scene.axis === "toggle") return;
    const scale = 1 / svg.getScreenCTM().a;
    let dx = (e.clientX - drag[0]) * scale,
      dy = (drag[1] - e.clientY) * scale;
    if (media) {
      const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        svg.getScreenCTM().inverse(),
      );
      change(Math.atan2(360 - pos.x, Math.max(0, 185 - pos.y)) / degree);
      return;
    }
    const unit =
      scene.perUnit ||
      {
        lever: 55,
        spring: 14,
        geometry: 40,
        graph: 55,
        equation: 40,
        cuboid: 40,
        filtration: 0.7,
      }[scene.id] ||
      1;
    change(
      drag[2] +
        (scene.axis === "down"
          ? -dy
          : scene.axis === "y"
            ? dy
            : scene.axis === "reverse"
              ? -dx
              : scene.axis === "dial"
                ? -dx / 2
                : dx) /
          unit,
    );
  };
  grip.onlostpointercapture = () => (drag = null);
  paint();
}
function solid(host) {
  if (!window.THREE) return;
  const canvas = document.createElement("canvas");
  if (!canvas.getContext("webgl2", { alpha: true, antialias: true })) return;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setSize(1440, 740, false);
  host.prepend(canvas);
  host.classList.add("has-solid");
  const world = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-360, 360, 185, -185, 1, 2000);
  camera.position.z = 800;
  // Oblique projection keeps the draggable corner aligned with the front face.
  camera.projectionMatrix.elements[8] = -76 / 360 / 120;
  camera.projectionMatrix.elements[9] = -50 / 185 / 120;
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(208, 1, 120),
    new THREE.MeshStandardMaterial({ color: 0xbdd3ed, roughness: 0.92 }),
  );
  const light = new THREE.DirectionalLight(0xfff8ed, 2);
  light.position.set(-1, 3, 2);
  world.add(box, light, new THREE.AmbientLight(0xffffff, 1));
  host.dispose = () => {
    box.geometry.dispose();
    box.material.dispose();
    renderer.dispose();
  };
  return (h) => {
    box.scale.y = h * 40;
    box.position.set(-30, -105 + h * 20, -60);
    camera.projectionMatrix.elements[12] = (-800 * 76) / 360 / 120;
    camera.projectionMatrix.elements[13] = (-800 * 50) / 185 / 120;
    renderer.render(world, camera);
  };
}

register(
  "wave",
  "physics",
  "amplitude",
  [10, 100, 55, 5],
  (a) => {
    const path = Array.from({ length: 241 }, (_, i) => [
      60 + i * 2.5,
      185 - a * Math.sin((i * Math.PI) / 60),
    ]);
    return {
      anchors: { crest: path[30] },
      svg:
        line("M50 185H670", "axis") +
        line("M" + path.join(" ")) +
        line(`M135 ${185 - a}V185M135 50H435M135 44V56M435 44V56`) +
        label(285, 34, "One wavelength") +
        label(360, 335, "Displacement"),
      read: `Amplitude   ${a} mm     Wavelength   300 mm`,
    };
  },
  "y",
);
register(
  "spring",
  "physics",
  "force",
  [1, 10, 4, 1],
  (force) => {
    const end = 160 + force * 14;
    const coils = Array.from({ length: 121 }, (_, i) => [
      360 + 32 * Math.sin((Math.PI * i) / 6),
      55 + ((end - 100) * i) / 120,
    ]);
    return {
      anchors: { load: [360, end] },
      state: { extension: force / 50 },
      read: `Load   ${force} N     Extension   ${force * 2} cm`,
      svg:
        line(
          "M240 30H480M360 30V55L" +
            coils.join(" ") +
            `L360 ${end - 25}h-35v50h70v-50h-35`,
        ) +
        line("M160 160H580", "axis") +
        label(515, 145, "Unloaded position") +
        label(215, 78, "k = 50 N/m"),
    };
  },
  "down",
);
register("lever", "physics", "distance", [1, 5, 3, 1], (d) => {
  const x = 360 + d * 55;
  return {
    anchors: { load: [x, 163] },
    state: { clockwiseMoment: d * 2 },
    read: `2 N × ${d} m = ${d * 2} N m     ${d === 3 ? "Balanced" : d > 3 ? "Clockwise" : "Anticlockwise"}`,
    svg:
      line("M55 185H665M360 185L324 246H396ZM195 78V182l-9 -12m9 12l9 -12") +
      line(`M${x} 78V182l-9 -12m9 12l9 -12`) +
      label(x, 59, "2 N") +
      label(195, 59, "2 N") +
      label(270, 218, "3 m") +
      label(x, 218, d + " m") +
      label(360, 283, "Pivot"),
  };
});
