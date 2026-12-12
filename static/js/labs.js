// Teaching steps are resolved before playback. Only local geometry reaches SVG.
const labs = new Map();
const degree = Math.PI / 180;
function refract(angle, n1, n2) {
  const sine = (n1 * Math.sin(angle * degree)) / n2;
  return {
    angle,
    n1,
    n2,
    refracted:
      sine > 1 + 1e-10
        ? null
        : sine >= 1 - 1e-12
          ? 90
          : Math.asin(sine) / degree,
    critical: n1 > n2 ? Math.asin(n2 / n1) / degree : null,
  };
}
function rayBoard(angle, n1 = 1, n2 = 1.5) {
  const state = refract(angle, n1, n2),
    r = state.refracted;
  const point = (a, sign, len = 160) => [
    360 + len * Math.sin(a * degree),
    185 + sign * len * Math.cos(a * degree),
  ];
  const a = point(-angle, -1),
    b = point(r ?? angle, r === null ? -1 : 1);
  const arrow = (from, to) => {
    const [x, y] = from.map((v, i) => (v + to[i]) / 2);
    const d = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const wing = (k) => [x - 13 * Math.cos(d + k), y - 13 * Math.sin(d + k)];
    return line(
      "M" +
        from +
        " L" +
        to +
        " M" +
        wing(0.45) +
        " L" +
        [x, y] +
        " L" +
        wing(-0.45),
      "beam",
    );
  };
  const medium = (n) =>
    ({ 1: "Air", 1.33: "Water", 1.5: "Glass", 2.42: "Diamond" })[n];
  return {
    state,
    anchors: { ray: a },
    svg:
      '<rect x="20" y="185" width="680" height="177" fill="#89bfff12" stroke="none"/>' +
      line("M20 185H700") +
      line("M360 10V360", "axis") +
      label(445, 31, "Normal") +
      label(104, 107, medium(n1)) +
      label(104, 273, medium(n2)) +
      arrow(a, [360, 185]) +
      arrow([360, 185], b) +
      (angle ? line("M360 130 A55 55 0 0 0 " + point(-angle, -1, 55)) : "") +
      (r ? line("M360 240 A55 55 0 0 0 " + point(r, 1, 55)) : ""),
    read:
      "i = " +
      angle +
      "°   ·   " +
      (r === null ? "Total internal reflection" : "r = " + r.toFixed(1) + "°") +
      (state.critical
        ? "   ·   Critical angle " + state.critical.toFixed(1) + "°"
        : ""),
  };
}
register("refraction", "physics", "angle", [0, 89, 40, 1], rayBoard);
function lab(subject, topic, id, title, match, instruction, formula) {
  labs.set(subject + ":" + topic, { id, title, match, instruction, formula });
}
lab(
  "physics",
  "refraction_of_light",
  "refraction",
  "Light at a boundary",
  /refraction|normal|snell/i,
  "Measure both angles from the dashed normal. Drag the coral point to change the incoming angle. Try glass above air and cross the critical angle. Watch where the ray goes.",
  String.raw`\(n_1\sin i=n_2\sin r\)`,
);
// A movable point traces each relationship. The axes and the displayed units
// belong to the stated example, rather than to any arbitrary student data.
function plot(
  subject,
  topic,
  title,
  match,
  instruction,
  formula,
  xlabel,
  ylabel,
  range,
  fn,
  low,
  high,
) {
  const id = "plot_" + subject + "_" + topic;
  lab(subject, topic, id, title, match, instruction, formula);
  const [lo, hi] = range;
  const px = (x) => 106 + (510 * (x - lo)) / (hi - lo),
    py = (y) => 301 - (226 * (y - low)) / (high - low);
  const fmt = (n) => Number(n.toFixed(3));
  const curve = Array.from({ length: 101 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / 100;
    return [px(x), py(fn(x))];
  }).join(" L");
  register(id, subject, xlabel, range, (x) => {
    const y = fn(x),
      a = px(x),
      b = py(y);
    return {
      anchors: { point: [a, b] },
      state: { x, y },
      svg:
        line("M106 52V301H645") +
        line("M" + curve, "beam") +
        line("M106 " + b + "H" + a + "V301", "axis") +
        label(152, 30, ylabel) +
        label(360, 349, xlabel) +
        label(106, 330, lo) +
        label(616, 330, hi) +
        label(59, 84, fmt(high)) +
        label(59, 307, fmt(low)),
      read: xlabel + " = " + fmt(x) + "   ·   " + ylabel + " = " + fmt(y),
    };
  });
  scenes.get(id).perUnit = 510 / (hi - lo);
}
const physics = (...args) => plot("physics", ...args);
physics(
  "pressure",
  "A constant force",
  /pressure|area/i,
  "Spread a force of 60 newtons over a larger area. Drag the point to double the area and compare the pressure.",
  "P = 60 / A",
  "Area (m²)",
  "Pressure (Pa)",
  [1, 10, 2, 0.1],
  (x) => 60 / x,
  0,
  60,
);
physics(
  "linear_motion",
  "Distance at constant speed",
  /speed|distance/i,
  "At three metres per second, how far do we travel in five seconds? Move the point to check.",
  "s = 3t",
  "Time (s)",
  "Distance (m)",
  [0, 10, 2, 0.1],
  (x) => 3 * x,
  0,
  30,
);
physics(
  "newtons_laws",
  "Accelerating a 4 kg cart",
  /acceleration|force/i,
  "Increase the net force while keeping mass fixed at four kilograms. Compare the two accelerations.",
  "a = F / 4",
  "Force (N)",
  "Acceleration (m/s²)",
  [0, 40, 8, 1],
  (x) => x / 4,
  0,
  10,
);
physics(
  "gas_laws",
  "Boyle’s law",
  /volume|pressure/i,
  "Keep temperature and gas amount fixed. Halve the volume and read the pressure.",
  "PV = 120 kPa L",
  "Volume (L)",
  "Pressure (kPa)",
  [1, 10, 4, 0.1],
  (x) => 120 / x,
  0,
  120,
);
physics(
  "quantity_of_heat",
  "Heating water",
  /heat|temperature/i,
  "Warm one kilogram of water without a change of state. Assume no energy loss. Double the temperature rise.",
  "Q = 4.2 ΔT kJ",
  "Rise (°C)",
  "Heat (kJ)",
  [0, 50, 10, 1],
  (x) => 4.2 * x,
  0,
  210,
);
physics(
  "heating_effect_of_current",
  "Heating a resistor",
  /current|resistor/i,
  "Double the current through a fixed five ohm resistor. Notice how the power increases fourfold.",
  "P = 5I²",
  "Current (A)",
  "Power (W)",
  [0, 5, 1, 0.1],
  (x) => 5 * x * x,
  0,
  125,
);
physics(
  "uniform_circular_motion",
  "Circular motion",
  /speed|acceleration/i,
  "Keep the radius at two metres. Double the speed to see how the inward acceleration changes.",
  "a = v² / 2",
  "Speed (m/s)",
  "Acceleration (m/s²)",
  [0, 10, 3, 0.1],
  (x) => (x * x) / 2,
  0,
  50,
);
physics(
  "sound",
  "Echo distance",
  /echo|sound/i,
  "The sound travels to a wall and back at 340 metres per second. Change the delay to locate the wall.",
  "d = 340t / 2",
  "Delay (s)",
  "Distance (m)",
  [0, 2, 0.5, 0.01],
  (x) => 170 * x,
  0,
  340,
);
physics(
  "capacitors",
  "Stored charge",
  /charge|capacitor/i,
  "Increase the voltage across a ten microfarad capacitor. Compare the charge at two and four volts.",
  "Q = CV",
  "Voltage (V)",
  "Charge (µC)",
  [0, 12, 2, 0.1],
  (x) => 10 * x,
  0,
  120,
);
physics(
  "current_electricity",
  "Ohm’s law",
  /resistance|ohm/i,
  "Vary the voltage across a constant four ohm resistor. Read the current and check the ratio.",
  "I = V / 4",
  "Voltage (V)",
  "Current (A)",
  [0, 12, 4, 0.1],
  (x) => x / 4,
  0,
  3,
);
physics(
  "energy_work_power_machines",
  "Lifting a load",
  /work|energy/i,
  "Raise a twenty newton load steadily. Change the vertical height and read the work against gravity.",
  "W = 20h",
  "Height (m)",
  "Work (J)",
  [0, 10, 2, 0.1],
  (x) => 20 * x,
  0,
  200,
);
for (const s of ["physics", "chemistry"])
  plot(
    s,
    "radioactivity",
    "Successive half-lives",
    /half.life|decay/i,
    "Start with 800 atoms. Advance by one half-life at a time. This is the expected number remaining, not an exact count.",
    "N = 800 × (1/2)^t",
    "Half-lives",
    "Expected atoms",
    [0, 6, 1, 0.25],
    (x) => 800 * 2 ** -x,
    0,
    800,
  );
plot(
  "chemistry",
  "mole_concept",
  "From moles to mass",
  /mole|mass/i,
  "One mole of water has a mass of about eighteen grams. Move the point to half a mole.",
  "m = 18n",
  "Amount (mol)",
  "Mass (g)",
  [0, 5, 1, 0.1],
  (x) => 18 * x,
  0,
  90,
);
plot(
  "chemistry",
  "reaction_kinetics",
  "A first-order reaction",
  /rate|concentration/i,
  "In this example the concentration halves every ten seconds. Compare how much disappears in the first and second intervals.",
  "c = 1 × (1/2)^(t/10)",
  "Time (s)",
  "Concentration (mol/L)",
  [0, 50, 10, 1],
  (x) => 2 ** (-x / 10),
  0,
  1,
);
plot(
  "mathematics",
  "commercial_arithmetic",
  "Compound growth",
  /interest|growth/i,
  "Invest one thousand shillings at ten percent annually. Check the balance after each complete year.",
  "A = 1000 × 1.1^t",
  "Years",
  "Balance (KSh)",
  [0, 10, 2, 1],
  (x) => 1000 * 1.1 ** x,
  1000,
  2600,
);
plot(
  "mathematics",
  "probability",
  "At least one head",
  /probability|coin/i,
  "Toss a fair coin independently. Increase the number of tosses. Compare the chance of at least one head with certainty.",
  "P = 1 − (1/2)^n",
  "Tosses",
  "Probability",
  [1, 8, 2, 1],
  (x) => 1 - 2 ** -x,
  0,
  1,
);
plot(
  "mathematics",
  "calculus",
  "Slope of a parabola",
  /derivative|gradient/i,
  "For y equals x squared the slope is twice x. Move through zero and watch the sign change.",
  "dy/dx = 2x",
  "x",
  "Gradient",
  [-5, 5, 2, 0.1],
  (x) => 2 * x,
  -10,
  10,
);
plot(
  "mathematics",
  "trigonometry",
  "Sine of an angle",
  /sine|angle/i,
  "Move from zero to ninety degrees. Compare the sine at thirty and sixty degrees.",
  "y = sin θ",
  "Angle (°)",
  "Sine",
  [0, 90, 30, 1],
  (x) => Math.sin(x * degree),
  0,
  1,
);

function laboratorySteps(sheets, subject, topic) {
  const lab = labs.get(subject + ":" + topic);
  if (!lab) return;
  const eligible = (s) => !s.section && !/objectives|goals/i.test(s.title);
  const core = sheets.filter(eligible);
  if (!core.length) return;
  const visual = core.find((s) =>
    s.beats.some((b) => b.figure?.name === "refraction"),
  );
  const match = core.find((s) =>
    lab.match.test(s.title + " " + s.beats.map((b) => b.text).join(" ")),
  );
  const target = visual || match || core[Math.min(1, core.length - 1)];
  const step = (text, write) => ({
    text,
    lines: [{ text: write }],
    actions: [],
    concept: target.beats.find((b) => b.concept)?.concept,
  });
  const activity = step(lab.instruction, lab.formula);
  activity.figure = { scene: lab.id };
  const added = [{ title: lab.title, beats: [activity] }];
  if (lab.id === "refraction") {
    activity.concept = "snells_law";
    const work = [
      [
        "Try the glass block question from the notes. A ray from air makes sixty degrees with the glass surface. The glass index is one point five. Find the angle inside the glass.",
        "Air to glass · 60° to the surface. Find r.",
      ],
      [
        "The normal is perpendicular to the surface. Subtract sixty from ninety to get the angle of incidence.",
        "i = 90° − 60° = 30°",
      ],
      [
        "Use Snell’s law. The air index is approximately one. Divide both sides by the glass index to isolate the sine of the refracted angle.",
        String.raw`\(\sin r = \frac{1.00\sin 30°}{1.50}\)`,
      ],
      [
        "The sine of thirty degrees is one half. Dividing by one point five gives one third. That is a ratio, not an angle.",
        String.raw`\(\sin r = \frac{1}{3}\)`,
      ],
      [
        "With the calculator in degree mode, take the inverse sine of one third. The result is about nineteen point five degrees.",
        String.raw`\(r = \sin^{-1}(1/3) \approx 19.5°\)`,
      ],
      [
        "Check the direction. Light enters glass from air, so it bends towards the normal. Our angle is smaller than thirty degrees, as expected.",
        "19.5° < 30°",
      ],
    ];
    added.push({
      title: "Worked example · From the surface to the normal",
      section: "example",
      beats: work.map((pair) => ({
        ...step(...pair),
        section: "example",
        concept: "snells_law",
      })),
    });
  }
  const law =
    lab.id === "refraction" && core.find((s) => /snell/i.test(s.title));
  if (law && visual && law !== visual) {
    sheets.splice(sheets.indexOf(visual), 1);
    sheets.splice(sheets.indexOf(law) + 1, 0, ...added);
  } else
    sheets.splice(
      sheets.indexOf(target) + (visual ? 0 : 1),
      visual ? 1 : 0,
      ...added,
    );
}

// Discrete models use a rail so each step can be reached by touch or keyboard.
function rail(
  subject,
  topic,
  id,
  title,
  match,
  instruction,
  formula,
  key,
  range,
  model,
) {
  lab(subject, topic, id, title, match, instruction, formula);
  const [lo, hi] = range;
  register(id, subject, key, range, (x) => {
    const result = model(x);
    return {
      ...result,
      anchors: { handle: [105 + ((x - lo) * 510) / (hi - lo), 319] },
      svg:
        result.svg +
        line("M105 319H615") +
        label(105, 359, lo) +
        label(615, 359, hi),
    };
  });
  scenes.get(id).perUnit = 510 / (hi - lo);
}
rail(
  "computer",
  "programming",
  "loop",
  "Trace a loop",
  /loop|iteration/i,
  "Move the counter one step at a time. Each pass adds the current counter to the running total. Predict the total after the fourth pass.",
  "Start at zero. For each i from 1 to 6, add i to the total.",
  "Iterations",
  [0, 6, 2, 1],
  (n) => {
    const sum = (n * (n + 1)) / 2;
    return {
      state: { sum },
      read: "Completed passes: " + n + "   ·   Total = " + sum,
      svg:
        label(360, 47, "total = total + i") +
        Array.from(
          { length: 6 },
          (_, i) =>
            label(150 + i * 84, 117, i + 1) +
            (i < n
              ? circle(150 + i * 84, 109, 28, "beam") +
                label(150 + i * 84, 184, ((i + 1) * (i + 2)) / 2)
              : ""),
        ).join("") +
        label(360, 253, n ? sum - n + " + " + n + " = " + sum : "total = 0"),
    };
  },
);
rail(
  "computer",
  "networking",
  "switch",
  "A star network",
  /network|switch/i,
  "Select a disconnected cable. Count the computers that can still exchange data. Finally choose five to turn off the central switch.",
  "0 · Working network     1–4 · Cable fault     5 · Switch off",
  "Fault",
  [0, 5, 0, 1],
  (x) => {
    const online = x === 5 ? 0 : x === 0 ? 4 : 3;
    return {
      state: { online },
      read: online + " connected computers",
      svg:
        [
          [136, 65],
          [584, 65],
          [136, 230],
          [584, 230],
        ]
          .map(
            ([a, b], i) =>
              line(
                "M360 147L" + a + " " + b,
                x === 5 || x === i + 1 ? "axis" : "beam",
              ) + label(a, b - 12, "PC " + (i + 1)),
          )
          .join("") +
        circle(360, 147, 18, "bulb") +
        label(360, 95, x === 5 ? "Switch off" : "Switch on"),
    };
  },
);
rail(
  "chemistry",
  "atomic_structure",
  "atom",
  "Build a neutral atom",
  /electron|proton/i,
  "Increase the proton number. In a neutral atom each new proton needs one more electron. Watch when a new shell starts.",
  "Neutral atom · Number of protons = number of electrons",
  "Protons",
  [1, 18, 8, 1],
  (n) => {
    const element = "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar".split(" ")[
      n - 1
    ];
    const shells = [Math.min(2, n), Math.min(8, n - 2), n - 10].filter(
      (k) => k > 0,
    );
    return {
      state: { element, shells },
      read: element + "   ·   Electron arrangement " + shells.join(", "),
      svg:
        label(360, 151, element) +
        shells
          .map((k, i) => {
            const r = 46 + i * 38;
            return (
              circle(360, 145, r, "axis") +
              Array.from({ length: k }, (_, j) =>
                circle(
                  360 + r * Math.sin((j * 2 * Math.PI) / k),
                  145 - r * Math.cos((j * 2 * Math.PI) / k),
                  6,
                  "lit",
                ),
              ).join("")
            );
          })
          .join(""),
    };
  },
);
rail(
  "chemistry",
  "acids_bases_indicators",
  "indicator",
  "Universal indicator",
  /indicator|pH/i,
  "Move the pH from two to seven and then to twelve. Compare the approximate indicator colours. Each step up lowers hydrogen ion concentration tenfold.",
  "At 25 °C, pH 7 is neutral.",
  "pH",
  [0, 14, 7, 1],
  (x) => {
    const hue = [
      "#fa564f",
      "#fb6353",
      "#ff8554",
      "#ffab4e",
      "#ffd46d",
      "#ebe659",
      "#a4db65",
      "#4ad390",
      "#4bd0ae",
      "#48c8de",
      "#5ba9fc",
      "#778cfa",
      "#a888ff",
      "#be74ec",
      "#d485f5",
    ][x];
    return {
      read:
        "pH " +
        x +
        "   ·   " +
        (x === 7 ? "Neutral" : x < 7 ? "Acidic" : "Alkaline"),
      svg:
        '<path d="M279 105H441V243H279Z" fill="' +
        hue +
        '" stroke="none"/>' +
        line("M278 52V244H442V52") +
        label(360, 81, "pH " + x),
    };
  },
);
rail(
  "chemistry",
  "states_of_matter",
  "phase",
  "Water at one atmosphere",
  /solid|liquid|gas/i,
  "Drag through the three states of water. Compare the ordered solid, the close disordered liquid and the widely spaced gas. The picture shows spacing, not particle size.",
  "1 · Ice     2 · Liquid water     3 · Water vapour",
  "State",
  [1, 3, 2, 1],
  (x) => ({
    read: ["", "Ice at −10 °C", "Water at 25 °C", "Steam at 120 °C"][x],
    svg:
      line("M110 30H610V268H110Z") +
      Array.from({ length: 30 }, (_, i) => {
        const j = i % 6,
          k = Math.floor(i / 6);
        return circle(
          x === 3
            ? 145 + j * 79 + 15 * Math.sin(i)
            : 280 + j * 32 + (x === 2 ? 5 * Math.sin(i) : 0),
          x === 3
            ? 58 + k * 45 + 11 * Math.cos(i)
            : x === 2
              ? 136 + k * 29 + 4 * Math.cos(i)
              : 119 + k * 32,
          8,
          "lit",
        );
      }).join(""),
  }),
);
rail(
  "physics",
  "floating_and_sinking",
  "float",
  "A block in fresh water",
  /float|density/i,
  "Increase the density of the block while keeping its volume fixed. Compare it with water at one thousand kilograms per cubic metre.",
  "For a floating block, the submerged fraction equals the density ratio.",
  "Block density",
  [100, 1300, 500, 50],
  (x) => {
    const fraction = Math.min(1, x / 1000),
      y = x > 1000 ? 158 : x === 1000 ? 142 : 110 - 105 * (1 - fraction);
    return {
      state: { fraction },
      read:
        x +
        " kg/m³   ·   " +
        (x > 1000
          ? "Sinks"
          : x === 1000
            ? "Neutral buoyancy"
            : Math.round(fraction * 100) + "% submerged"),
      svg:
        '<rect x="100" y="110" width="520" height="153" fill="#85bdff33"/><rect x="288" y="' +
        y +
        '" width="144" height="105" fill="#ff897844"/>' +
        line("M100 110H620", "beam"),
    };
  },
);
rail(
  "physics",
  "forces",
  "net",
  "Opposing forces",
  /resultant|force/i,
  "The pull to the left is six newtons. Change the rightward pull until the forces balance. What happens to the acceleration?",
  "Positive values point to the right.",
  "Right force",
  [1, 12, 4, 1],
  (x) => ({
    state: { net: x - 6 },
    read: "Resultant = " + (x - 6) + " N",
    svg:
      line("M300 100H420V200H300Z") +
      line("M300 150H192l14 -9M192 150l14 9") +
      line("M420 150h" + 18 * x + "l-14 -9m14 9l-14 9", "beam") +
      label(237, 124, "6 N") +
      label(480, 124, x + " N"),
  }),
);
rail(
  "mathematics",
  "vectors",
  "vector_sum",
  "Add two vectors",
  /vector/i,
  "Move the vertical component. Compare the diagonal with the two perpendicular components. Try three units up and then three down.",
  "Horizontal component = 4. Use Pythagoras for the magnitude.",
  "Vertical component",
  [-4, 4, 3, 1],
  (x) => ({
    state: { magnitude: Math.hypot(4, x) },
    read:
      "(4, " + x + ")   ·   Magnitude = " + Number(Math.hypot(4, x).toFixed(2)),
    svg:
      line("M260 150H380V" + (150 - 30 * x)) +
      line("M260 150L380 " + (150 - 30 * x), "beam") +
      label(320, 177, 4) +
      label(415, 150 - 15 * x, x),
  }),
);
lab(
  "mathematics",
  "equations_inequalities",
  "equation",
  "Check a solution",
  /equation|solve/i,
  "Find the value of x that makes twice x plus one equal eleven. Drag to test your prediction.",
  "2x + 1 = 11",
);
lab(
  "mathematics",
  "functions_graphs",
  "graph",
  "Reading a quadratic",
  /quadratic|graph|parabola/i,
  "Move the point from positive two to negative two. Compare the two outputs. Squaring either input gives four.",
  "y = x²",
);
lab(
  "chemistry",
  "separation_techniques",
  "filtration",
  "Collecting the filtrate",
  /filter|filtration/i,
  "Drag the point upwards as liquid collects. The insoluble solid stays on the filter paper. Dissolved substances pass through with the liquid.",
  "Residue stays on the paper. Filtrate collects below.",
);
lab(
  "chemistry",
  "acids_bases_salts",
  "titration",
  "Reading a burette",
  /titrat|burette/i,
  "Move the control to increase the reading from eighteen to twenty five millilitres. The scale increases downwards. How much solution left the burette?",
  "Volume delivered = final reading − initial reading",
);
