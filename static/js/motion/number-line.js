// Number Line Scene for Motion Engine
//
// Scene coordinates: number line values (e.g., -6 to 6)
// Origin at 0 (house position)
// Unit: 75 pixels per number line unit

export class NumberLineScene {
  constructor(engine) {
    this.engine = engine;
    this.cx = 500; // BOARD_W / 2
    this.y = 341;  // BOARD_H * 0.55
    this.unit = 75;
    this.range = [-6, 6];
    this.origin = 0;
    this.elements = new Map();
  }

  // Convert number line value to pixel X
  toX(value) {
    return this.cx + value * this.unit;
  }

  // Convert pixel X to number line value
  toValue(x) {
    return (x - this.cx) / this.unit;
  }

  // Build the persistent scene elements
  build(range = [-6, 6], origin = 0, tickStep = 1) {
    this.range = range;
    this.origin = origin;
    const { engine } = this;

    // Axis line
    const xMin = this.toX(range[0]);
    const xMax = this.toX(range[1]);
    engine.drawLine(xMin, this.y, xMax, this.y, "#F6F3EE", 3, "axis-line");

    // Ticks and labels
    for (let v = Math.ceil(range[0]); v <= Math.floor(range[1]); v++) {
      const x = this.toX(v);
      engine.drawLine(x, this.y - 8, x, this.y + 8, "#F6F3EE", 2, `tick-${v}`);
      if (v !== 0) {
        engine.drawText(x, this.y + 28, String(v), "rgba(246,243,238,0.6)", 16, `label-${v}`);
      }
    }
    engine.drawText(this.cx, this.y + 28, "0", "#F6F3EE", 18, "label-0");

    // House at origin
    const houseX = this.toX(origin);
    const houseY = this.y;
    const g = engine.drawGroup("house");
    engine.createElement("rect", { x: houseX - 12, y: houseY - 30, width: 24, height: 30, fill: "none", stroke: "#F6F3EE", "stroke-width": 2.5, "stroke-linejoin": "round" }, g);
    engine.createElement("path", { d: `M${houseX - 20},${houseY - 30} L${houseX},${houseY - 48} L${houseX + 20},${houseY - 30} Z`, fill: "none", stroke: "#F6F3EE", "stroke-width": 2.5, "stroke-linejoin": "round" }, g);

    this.elements.set("number-line", { type: "number_line", cx: this.cx, y: this.y, unit: this.unit, range, origin });
    this.elements.set("house", { type: "house", x: houseX, y: houseY });
  }

  // Create a dot at a number line value
  createDot(id, value, color = "#FF796C", radius = 9) {
    const { engine } = this;
    const x = this.toX(value);
    const circle = engine.drawCircle(x, this.y, radius, color, id);
    this.elements.set(id, { type: "dot", value, x, y: this.y, color, radius });
    return circle;
  }

  // Move a dot to a new value
  moveDot(id, toValue, duration = 1, easeType = "ease", arcHeight = 0) {
    const { engine } = this;
    const existing = this.elements.get(id);
    if (!existing || existing.type !== "dot") return null;

    const fromValue = existing.value;
    const fromX = this.toX(fromValue);
    const toX = this.toX(toValue);

    return { id, action: "move", params: { fromX, toX, fromValue, toValue, easeType, arcHeight }, duration };
  }

  // Create an arrow between two values
  createArrow(id, fromValue, toValue, color = "#F6F3EE", width = 3, label = null) {
    const { engine } = this;
    const fromX = this.toX(fromValue);
    const toX = this.toX(toValue);
    const y = this.y - 120; // Above the line
    const g = engine.drawGroup(id);
    const line = engine.createElement("line", { x1: fromX, y1: y, x2: toX, y2: y, stroke: color, "stroke-width": width, "stroke-linecap": "round" }, g);
    const angle = Math.atan2(0, toX - fromX);
    const headLen = 14;
    const hx1 = toX - headLen * Math.cos(angle - 0.4);
    const hy1 = y - headLen * Math.sin(angle - 0.4);
    const hx2 = toX - headLen * Math.cos(angle + 0.4);
    const hy2 = y - headLen * Math.sin(angle + 0.4);
    const head = engine.createElement("path", { d: `M${toX},${y} L${hx1},${hy1} M${toX},${y} L${hx2},${hy2}`, stroke: color, "stroke-width": width, fill: "none" }, g);
    if (label) {
      engine.drawText((fromX + toX) / 2, y - 20, label, color, 20, `${id}-label`);
    }
    return g;
  }

  // Create a brace between two values
  createBrace(id, fromValue, toValue, color = "rgba(246,243,238,0.65)", width = 2, yOffset = 20) {
    const { engine } = this;
    const fromX = this.toX(fromValue);
    const toX = this.toX(toValue);
    const y = this.y + yOffset;
    const mx = (fromX + toX) / 2;
    const my = y - 20;
    const d = `M${fromX},${y} Q${mx},${my} ${toX},${y}`;
    const path = engine.drawPath(d, color, width, "none", id, { "stroke-linecap": "round" });
    const length = path.getTotalLength();
    path.style.strokeDasharray = length;
    path.style.strokeDashoffset = length;
    return path;
  }

  // Create instruction text
  createInstruction(id, text, x = 500, y = 176, size = 42, color = "#FF796C") {
    const { engine } = this;
    return engine.drawText(x, y, text, color, size, id, "middle", "600");
  }

  // Create label
  createLabel(id, text, value, yOffset = -34, color = "#F6F3EE", size = 17) {
    const { engine } = this;
    const x = this.toX(value);
    const y = this.y + yOffset;
    return engine.drawText(x, y, text, color, size, id, "middle");
  }

  // Clear annotations (keep persistent elements)
  clearAnnotations(keep = ["number-line", "house", "axis-line", "house"]) {
    const { engine } = this;
    for (const [id, elem] of this.elements) {
      if (!keep.includes(id) && elem.el) {
        elem.el.style.opacity = "0";
        elem.el.style.transition = "opacity 0.5s ease-out";
      }
    }
  }
}

// Export
window.NumberLineScene = NumberLineScene;