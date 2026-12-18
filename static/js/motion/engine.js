// Motion Engine: Core animation engine for Conceptly motion lessons
//
// Architecture:
// - One persistent scene per concept (number_line, coordinate, geometry, physics_diagram)
// - Timeline-driven animations synced to audio clock
// - Declarative action vocabulary: draw, write, move, swap, brace, arrow, pulse, focus, fade, clear, handle
// - Deterministic and seekable: seek(t) and play(from) always produce the same board state

const NS = "http://www.w3.org/2000/svg";
const BOARD_W = 1000;
const BOARD_H = 620;
const CREAM = "#F6F3EE";
const CORAL = "#FF796C";
const CREAM_MUTED = "rgba(246,243,238,0.4)";
const CREAM_DIM = "rgba(246,243,238,0.65)";
const CREAM_BRIGHT = "#F6F3EE";

function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

class MotionEngine {
  constructor(svg, opts = {}) {
    this.svg = svg;
    this.opts = opts;
    this.scene = null;
    this.timeline = [];
    this.animations = new Map(); // id -> animation object
    this.sceneElements = new Map(); // id -> {el, type, params}
    this.currentTime = 0;
    this.paused = false;
    this.duration = 0;
    this.onEnded = null;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    svg.setAttribute("viewBox", `0 0 ${BOARD_W} ${BOARD_H}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.innerHTML = `
      <defs>
        <filter id="me-rough" x="-4%" y="-4%" width="108%" height="108%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/>
        </filter>
        <filter id="me-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="me-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="${CORAL}" flood-opacity="0.3"/>
        </filter>
      </defs>
      <g class="me-layer" filter="url(#me-rough)"></g>
    `;
    this.layer = svg.querySelector(".me-layer");
    this.defs = svg.querySelector("defs");
  }

  // ---- Scene Builders ----

  buildScene(sceneType, timeline) {
    this.timeline = this.compileTimeline(timeline);
    this.duration = Math.max(...this.timeline.map(a => a.endTime), 0);
    this.scene = { type: sceneType, elements: new Map() };
    this.sceneElements.clear();
    this.animations.clear();
    this.layer.innerHTML = "";
    this.currentTime = 0;

    if (sceneType === "number_line") {
      this.renderNumberLine();
    } else if (sceneType === "coordinate") {
      this.renderCoordinate();
    } else if (sceneType === "geometry") {
      this.renderGeometry();
    } else if (sceneType === "physics_diagram") {
      this.renderPhysicsDiagram();
    }
  }

  compileTimeline(timeline) {
    // Convert declarative cues into animation objects with absolute times
    // timeline: array of {at: sentenceIndex, id, action, params, duration?, sentenceEnd?}
    const compiled = [];
    for (const cue of timeline) {
      const sentenceIdx = cue.at;
      const sentenceStart = cue.sentenceStart || sentenceIdx * 3; // approximate
      const sentenceEnd = cue.sentenceEnd || (sentenceIdx + 1) * 3;
      const maxDur = Math.min((sentenceEnd - sentenceStart) * 0.8, cue.duration || 2);

      compiled.push({
        ...cue,
        sentenceIdx,
        startTime: sentenceStart,
        endTime: sentenceStart + maxDur,
        maxDur: clamp(maxDur, 0.3, 4),
      });
    }
    return compiled;
  }

  // ---- Drawing Primitives ----

  createElement(tag, attrs, parent = this.layer) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, v);
    }
    parent.appendChild(el);
    return el;
  }

  drawLine(x1, y1, x2, y2, color = CREAM, width = 2, id) {
    const line = this.createElement("line", { x1, y1, x2, y2, stroke: color, "stroke-width": width, "stroke-linecap": "round", id });
    this.sceneElements.set(id, { el: line, type: "line", x1, y1, x2, y2 });
    return line;
  }

  drawPath(d, color = CREAM, width = 2, fill = "none", id, extraAttrs = {}) {
    const path = this.createElement("path", { d, stroke: color, "stroke-width": width, fill, id, ...extraAttrs });
    this.sceneElements.set(id, { el: path, type: "path", d });
    return path;
  }

  drawText(x, y, text, color = CREAM, size = 18, id, anchor = "middle", weight = "400", extraAttrs = {}) {
    const t = this.createElement("text", { x, y, "text-anchor": anchor, "font-size": size, "font-family": "'DM Sans',system-ui,sans-serif", "font-weight": weight, fill: color, id, ...extraAttrs });
    t.textContent = text;
    this.sceneElements.set(id, { el: t, type: "text", x, y, text });
    return t;
  }

  drawCircle(cx, cy, r, color = CREAM, id, extraAttrs = {}) {
    const circle = this.createElement("circle", { cx, cy, r, fill: color, id, ...extraAttrs });
    this.sceneElements.set(id, { el: circle, type: "circle", cx, cy, r });
    return circle;
  }

  drawRect(x, y, width, height, color = CREAM, id, extraAttrs = {}) {
    const rect = this.createElement("rect", { x, y, width, height, fill: color, id, ...extraAttrs });
    this.sceneElements.set(id, { el: rect, type: "rect", x, y, width, height });
    return rect;
  }

  drawGroup(id, parent = this.layer) {
    const g = this.createElement("g", { id }, parent);
    this.sceneElements.set(id, { el: g, type: "group" });
    return g;
  }

  // ---- Scene Renderers ----

  renderNumberLine() {
    // Find number_line draw cue
    const nlCue = this.timeline.find(c => c.action === "draw" && c.params?.type === "number_line");
    const range = nlCue?.params?.range || [-6, 6];
    const origin = nlCue?.params?.origin || 0;
    const tickStep = nlCue?.params?.ticks || 1;

    const cx = BOARD_W / 2;
    const y = BOARD_H * 0.55;
    const unit = 75;

    // Axis line
    const xMin = cx + range[0] * unit;
    const xMax = cx + range[1] * unit;
    this.drawLine(xMin, y, xMax, y, CREAM, 3, "axis-line");

    // Ticks and labels
    for (let v = Math.ceil(range[0]); v <= Math.floor(range[1]); v++) {
      const x = cx + v * unit;
      this.drawLine(x, y - 8, x, y + 8, CREAM, 2, `tick-${v}`);
      if (v !== 0) {
        this.drawText(x, y + 28, String(v), CREAM_DIM, 16, `label-${v}`);
      }
    }
    this.drawText(cx, y + 28, "0", CREAM, 18, "label-0");

    this.sceneElements.set("number-line", { type: "number_line", cx, y, unit, range, origin });
  }

  renderCoordinate() {
    const cx = BOARD_W / 2;
    const cy = BOARD_H / 2;
    const scale = 50;

    this.drawLine(60, cy, BOARD_W - 60, cy, CREAM, 2, "x-axis");
    this.drawLine(cx, 60, cx, BOARD_H - 60, CREAM, 2, "y-axis");

    this.sceneElements.set("coordinate", { type: "coordinate", cx, cy, scale });
  }

  renderGeometry() {
    this.sceneElements.set("geometry", { type: "geometry" });
  }

  renderPhysicsDiagram() {
    this.sceneElements.set("physics_diagram", { type: "physics_diagram" });
  }

  // ---- Animation Creators ----

  createAnimations() {
    this.animations.clear();
    for (const cue of this.timeline) {
      const anim = this.createAnimation(cue);
      if (anim) this.animations.set(cue.id, anim);
    }
  }

  createAnimation(cue) {
    const { id, action, params, startTime, endTime, maxDur } = cue;
    const existing = this.sceneElements.get(id);

    switch (action) {
      case "draw":
        return this.animDraw(id, existing, params, startTime, maxDur);
      case "write":
        return this.animWrite(id, existing, params, startTime, maxDur);
      case "move":
        return this.animMove(id, existing, params, startTime, maxDur);
      case "swap":
        return this.animSwap(id, existing, params, startTime, maxDur);
      case "brace":
        return this.animBrace(id, existing, params, startTime, maxDur);
      case "arrow":
        return this.animArrow(id, existing, params, startTime, maxDur);
      case "pulse":
        return this.animPulse(id, existing, params, startTime, maxDur);
      case "focus":
        return this.animFocus(id, existing, params, startTime, maxDur);
      case "fade":
        return this.animFade(id, existing, params, startTime, maxDur);
      case "clear":
        return this.animClear(id, existing, params, startTime, maxDur);
      case "handle":
        return this.animHandle(id, existing, params, startTime, maxDur);
    }
    return null;
  }

  // ---- Animation Implementations ----

  animDraw(id, existing, params, startTime, maxDur) {
    const { type, ...p } = params;
    let el = existing?.el;

    if (!el) {
      el = this.createDrawElement(type, p, id);
      if (!el) return null;
    }
    el.style.opacity = "0";
    el.style.transition = `opacity ${maxDur}s ease-out`;

    return { id, el, action: "draw", startTime, endTime: startTime + maxDur,
      run: (t) => { if (t >= startTime) el.style.opacity = clamp((t - startTime) / maxDur, 0, 1); } };
  }

  createDrawElement(type, p, id) {
    switch (type) {
      case "dot":
        return this.drawCircle(p.atX, p.atY, p.radius || 9, p.color || CORAL, id);
      case "arrow":
        return this.drawArrow(p.fromX, p.fromY, p.toX, p.toY, p.color || CORAL, 3, id);
      case "brace":
        return this.drawBrace(p.fromX, p.fromY, p.toX, p.toY, p.color || CREAM_DIM, 2, id);
      case "label":
        return this.drawText(p.atX, p.atY, p.text, p.color || CREAM, p.size || 18, id);
      case "house":
        return this.drawHouse(p.atX, p.atY, id);
      case "instruction":
        return this.drawText(p.at[0], p.at[1], p.text, CORAL, p.size || 22, id, "middle", "600");
      case "formula":
        return this.drawText(p.at[0], p.at[1], p.latex, CREAM, p.size || 20, id, "middle", "400");
      case "axis":
        return this.drawAxis(p);
      case "grid":
        return this.drawGrid(p);
      default:
        return null;
    }
  }

  drawHouse(atX, atY, id) {
    const g = this.drawGroup(id);
    const base = this.createElement("rect", { x: atX - 12, y: atY - 30, width: 24, height: 30, fill: "none", stroke: CREAM, "stroke-width": 2.5, "stroke-linejoin": "round" }, g);
    const roof = this.createElement("path", { d: `M${atX - 20},${atY - 30} L${atX},${atY - 48} L${atX + 20},${atY - 30} Z`, fill: "none", stroke: CREAM, "stroke-width": 2.5, "stroke-linejoin": "round" }, g);
    this.sceneElements.set(id, { el: g, type: "house", x: atX, y: atY });
    return g;
  }

  drawArrow(fromX, fromY, toX, toY, color, width, id) {
    const g = this.drawGroup(id);
    const line = this.createElement("line", { x1: fromX, y1: fromY, x2: toX, y2: toY, stroke: color, "stroke-width": width, "stroke-linecap": "round" }, g);
    const angle = Math.atan2(toY - fromY, toX - fromX);
    const headLen = 14;
    const hx1 = toX - headLen * Math.cos(angle - 0.4);
    const hy1 = toY - headLen * Math.sin(angle - 0.4);
    const hx2 = toX - headLen * Math.cos(angle + 0.4);
    const hy2 = toY - headLen * Math.sin(angle + 0.4);
    const head = this.createElement("path", { d: `M${toX},${toY} L${hx1},${hy1} M${toX},${toY} L${hx2},${hy2}`, stroke: color, "stroke-width": width, fill: "none" }, g);
    this.sceneElements.set(id, { el: g, type: "arrow", fromX, fromY, toX, toY, line, head });
    return g;
  }

  drawBrace(fromX, fromY, toX, toY, color, width, id) {
    const mx = (fromX + toX) / 2;
    const my = (fromY + toY) / 2 - 20;
    const d = `M${fromX},${fromY} Q${mx},${my} ${toX},${toY}`;
    const path = this.drawPath(d, color, width, "none", id, { "stroke-linecap": "round" });
    const length = path.getTotalLength();
    path.style.strokeDasharray = length;
    path.style.strokeDashoffset = length;
    this.sceneElements.set(id, { el: path, type: "brace", fromX, fromY, toX, toY, length });
    return path;
  }

  animWrite(id, existing, params, startTime, maxDur) {
    let el = existing?.el;
    if (!el) {
      el = this.drawText(params.atX, params.atY, "", params.color || CREAM, params.size || 22, id);
    }
    const text = params.text || "";
    el.textContent = "";

    return { id, el, action: "write", startTime, endTime: startTime + maxDur, text,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        const chars = Math.round(text.length * p);
        el.textContent = text.slice(0, chars);
      }};
  }

  animMove(id, existing, params, startTime, maxDur) {
    if (!existing) return null;
    const el = existing.el;
    const { type, from, to, ease: easeType = "ease", arcHeight = 0 } = params;

    return { id, el, action: "move", startTime, endTime: startTime + maxDur, type, from, to, arcHeight,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        const eased = easeType === "arc" ? Math.sin(p * Math.PI) : ease(p);
        const val = from + (to - from) * eased;

        if (existing.type === "circle" || existing.type === "dot") {
          const nl = this.sceneElements.get("number-line");
          if (nl) {
            const cx = nl.cx + val * nl.unit;
            const cy = nl.y + (params.arcHeight || 0) * Math.sin(p * Math.PI);
            el.setAttribute("cx", cx);
            el.setAttribute("cy", cy);
          }
        } else if (existing.type === "text" && params.attr === "x") {
          el.setAttribute("x", val);
        } else if (existing.type === "text" && params.attr === "y") {
          el.setAttribute("y", val);
        }
      }};
  }

  animSwap(id, existing, params, startTime, maxDur) {
    if (!existing) return null;
    const el = existing.el;
    const { fromText, toText } = params;

    return { id, el, action: "swap", startTime, endTime: startTime + maxDur, fromText, toText,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        if (p < 0.5) {
          el.style.opacity = 1 - p * 2;
        } else {
          el.style.opacity = (p - 0.5) * 2;
          if (p > 0.5 && el.textContent === fromText) {
            el.textContent = toText;
          }
        }
      }};
  }

  animBrace(id, existing, params, startTime, maxDur) {
    if (!existing) return null;
    const el = existing.el;

    return { id, el, action: "brace", startTime, endTime: startTime + maxDur,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        el.style.strokeDashoffset = el.length * (1 - p);
      }};
  }

  animArrow(id, existing, params, startTime, maxDur) {
    if (!existing) return null;
    const g = existing.el;
    const line = g.querySelector("line");
    const head = g.querySelector("path");

    return { id, el: g, action: "arrow", startTime, endTime: startTime + maxDur,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        if (line) {
          const len = Math.hypot(line.x2.baseVal.value - line.x1.baseVal.value, line.y2.baseVal.value - line.y1.baseVal.value);
          line.style.strokeDasharray = len;
          line.style.strokeDashoffset = len * (1 - p);
        }
        if (head) head.style.opacity = p > 0.7 ? (p - 0.7) / 0.3 : 0;
      }};
  }

  animPulse(id, existing, params, startTime, maxDur) {
    if (!existing) return null;
    const el = existing.el;

    return { id, el, action: "pulse", startTime, endTime: startTime + maxDur,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        const intensity = Math.sin(p * Math.PI) * 0.5 + 0.5;
        el.style.filter = `drop-shadow(0 0 ${12 * intensity}px ${CORAL})`;
      }};
  }

  animFocus(id, existing, params, startTime, maxDur) {
    return { id, action: "focus", startTime, endTime: startTime + maxDur,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        for (const [eid, anim] of this.animations) {
          if (eid === id) {
            anim.el.style.filter = `drop-shadow(0 0 ${8 * p}px ${CORAL})`;
            anim.el.style.opacity = 1;
          } else {
            anim.el.style.opacity = 0.3 + 0.7 * (1 - p);
          }
        }
      }};
  }

  animFade(id, existing, params, startTime, maxDur) {
    if (!existing) return null;
    const el = existing.el;

    return { id, el, action: "fade", startTime, endTime: startTime + maxDur,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        el.style.opacity = 1 - p;
        if (p >= 1) el.style.display = "none";
      }};
  }

  animClear(id, existing, params, startTime, maxDur) {
    const { keep = [] } = params;
    return { action: "clear", startTime, endTime: startTime + maxDur, keep,
      run: (t) => {
        if (t < startTime) return;
        const p = clamp((t - startTime) / maxDur, 0, 1);
        for (const [eid, anim] of this.animations) {
          if (!keep.includes(eid) && eid !== id) {
            anim.el.style.opacity = 1 - p;
            if (p >= 1) anim.el.style.display = "none";
          }
        }
      }};
  }

  animHandle(id, existing, params, startTime, maxDur) {
    // Create a draggable handle bound to a scene variable
    const { bind, min, max, step, atX, atY, radius = 12 } = params;
    let el = existing?.el;
    if (!el) {
      el = this.drawCircle(atX, atY, radius, CORAL, id, { "cursor": "grab", "filter": "url(#me-shadow)" });
      el.style.transition = "cx 0.05s linear";
    }
    let dragging = false;
    let dragStartX = 0;
    let dragStartVal = 0;

    const nl = this.sceneElements.get("number-line");
    const updateHandle = (val) => {
      if (nl) {
        const cx = nl.cx + val * nl.unit;
        el.setAttribute("cx", cx);
      }
      // Notify scene of variable change
      this.onVariableChange?.(bind, val);
    };

    el.addEventListener("pointerdown", (e) => {
      dragging = true;
      dragStartX = e.clientX;
      const nl = this.sceneElements.get("number-line");
      if (nl) dragStartVal = (el.cx.baseVal.value - nl.cx) / nl.unit;
      el.style.cursor = "grabbing";
      e.preventDefault();
    });

    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - dragStartX;
      const nl = this.sceneElements.get("number-line");
      if (nl) {
        const val = clamp(dragStartVal + dx / nl.unit, min, max);
        const stepped = Math.round(val / step) * step;
        updateHandle(stepped);
      }
    });

    window.addEventListener("pointerup", () => {
      if (dragging) {
        dragging = false;
        el.style.cursor = "grab";
      }
    });

    return { id, el, action: "handle", startTime, endTime: startTime + maxDur,
      run: (t) => { if (t >= startTime && !dragging) updateHandle(params.initial || 0); } };
  }

  // ---- Playback Control ----

  play(audioElement) {
    this.audio = audioElement;
    this.createAnimations();
    this.bindAudioEvents();
    this.paused = false;
    audioElement.play().catch(() => {}); // Autoplay may need user gesture
  }

  bindAudioEvents() {
    if (!this.audio) return;
    const tick = () => {
      if (this.paused || !this.audio) return;
      this.currentTime = this.audio.currentTime;
      this.updateAnimations(this.currentTime);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    this.audio.addEventListener("pause", () => { this.paused = true; });
    this.audio.addEventListener("play", () => { this.paused = false; });
    this.audio.addEventListener("ended", () => { this.onEnded?.(); });
  }

  updateAnimations(currentTime) {
    for (const [id, anim] of this.animations) {
      if (currentTime >= anim.startTime && currentTime <= anim.endTime) {
        anim.run(currentTime);
      } else if (currentTime > anim.endTime && anim.action !== "fade" && anim.action !== "clear") {
        anim.run(anim.endTime); // Ensure final state
      }
    }
  }

  pause() {
    this.paused = true;
    this.audio?.pause();
  }

  resume() {
    this.paused = false;
    this.audio?.play();
  }

  seek(time) {
    if (this.audio) {
      this.audio.currentTime = time;
      this.currentTime = time;
      this.updateAnimations(time);
    }
  }

  setRate(rate) {
    if (this.audio) this.audio.playbackRate = rate;
  }

  getDuration() {
    return this.duration;
  }

  getCurrentTime() {
    return this.currentTime;
  }
}

// Export
window.MotionEngine = MotionEngine;