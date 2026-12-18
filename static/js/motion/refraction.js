// Refraction of Light Scene for Motion Engine
//
// Physics: n1 * sin(theta1) = n2 * sin(theta2)
// Scene coordinates: Cartesian with boundary at x=0
// Left side: medium 1 (e.g., air, n=1.0)
// Right side: medium 2 (e.g., glass, n=1.5)

const CREAM = "#F6F3EE";
const CORAL = "#FF796C";
const CREAM_DIM = "rgba(246,243,238,0.65)";
const BLUE = "#39DCC0";
const ORANGE = "#FFBA92";

export class RefractionScene {
  constructor(engine) {
    this.engine = engine;
    this.boundaryX = 500; // Vertical boundary at center
    this.yTop = 100;
    this.yBottom = 520;
    this.normalY = 310; // Horizontal normal line
    this.elements = new Map();
    this.n1 = 1.0; // Air
    this.n2 = 1.5; // Glass
    this.theta1 = 0; // Incident angle (degrees)
    this.theta2 = 0; // Refracted angle (degrees)
  }

  // Build the persistent scene elements
  build(n1 = 1.0, n2 = 1.5) {
    this.n1 = n1;
    this.n2 = n2;
    const { engine } = this;

    // Media labels
    engine.drawText(this.boundaryX - 150, 60, `n₁ = ${n1} (air)`, CREAM, 18, "medium1-label", "middle");
    engine.drawText(this.boundaryX + 150, 60, `n₂ = ${n2} (glass)`, CREAM, 18, "medium2-label", "middle");

    // Boundary line
    engine.drawLine(this.boundaryX, this.yTop, this.boundaryX, this.yBottom, CREAM, 3, "boundary");

    // Normal line (horizontal through center)
    engine.drawLine(200, this.normalY, 800, this.normalY, "rgba(246,243,238,0.3)", 1, "normal-line", { "stroke-dasharray": "10,10" });

    // Angle labels (initially hidden)
    engine.drawText(this.boundaryX - 80, this.normalY - 40, "θ₁", CORAL, 20, "theta1-label", "middle", "600");
    engine.drawText(this.boundaryX + 80, this.normalY - 40, "θ₂", BLUE, 20, "theta2-label", "middle", "600");
    document.getElementById("theta1-label").style.opacity = "0";
    document.getElementById("theta2-label").style.opacity = "0";

    // Media shading
    const leftShade = engine.createElement("rect", { x: 100, y: this.yTop, width: this.boundaryX - 100, height: this.yBottom - this.yTop, fill: "rgba(57,220,192,0.05)" }, engine.layer);
    const rightShade = engine.createElement("rect", { x: this.boundaryX, y: this.yTop, width: 900 - this.boundaryX, height: this.yBottom - this.yTop, fill: "rgba(255,186,146,0.05)" }, engine.layer);

    this.elements.set("boundary", { type: "boundary", x: this.boundaryX });
    this.elements.set("normal", { type: "normal", y: this.normalY });
  }

  // Calculate refracted angle using Snell's law
  // n1 * sin(theta1) = n2 * sin(theta2)
  calculateTheta2(theta1Deg) {
    this.theta1 = theta1Deg;
    const theta1Rad = theta1Deg * Math.PI / 180;
    const sinTheta2 = (this.n1 / this.n2) * Math.sin(theta1Rad);
    
    if (sinTheta2 > 1) {
      // Total internal reflection
      this.theta2 = null;
      return { theta2: null, critical: true, criticalAngle: Math.asin(this.n2 / this.n1) * 180 / Math.PI };
    }
    
    this.theta2 = Math.asin(sinTheta2) * 180 / Math.PI;
    return { theta2: this.theta2, critical: false };
  }

  // Create incident ray
  createIncidentRay(id, theta1Deg) {
    const { engine } = this;
    const theta1Rad = theta1Deg * Math.PI / 180;
    const rayLength = 300;
    const startX = this.boundaryX - rayLength * Math.cos(theta1Rad);
    const startY = this.normalY + rayLength * Math.sin(theta1Rad);
    
    const g = engine.drawGroup(id);
    const line = engine.createElement("line", { 
      x1: startX, y1: startY, 
      x2: this.boundaryX, y2: this.normalY,
      stroke: CREAM, "stroke-width": 3, "stroke-linecap": "round" 
    }, g);
    
    // Arrowhead
    const angle = -theta1Deg * Math.PI / 180;
    const headLen = 14;
    const hx1 = this.boundaryX - headLen * Math.cos(angle - 0.4);
    const hy1 = this.normalY - headLen * Math.sin(angle - 0.4);
    const hx2 = this.boundaryX - headLen * Math.cos(angle + 0.4);
    const hy2 = this.normalY - headLen * Math.sin(angle + 0.4);
    const head = engine.createElement("path", { 
      d: `M${this.boundaryX},${this.normalY} L${hx1},${hy1} M${this.boundaryX},${this.normalY} L${hx2},${hy2}`, 
      stroke: CREAM, "stroke-width": 3, fill: "none" 
    }, g);
    
    // Angle arc
    const arc = engine.createElement("path", {
      d: `M${this.boundaryX - 40},${this.normalY} A 40,40 0 0,1 ${this.boundaryX - 40 * Math.cos(theta1Deg * Math.PI/180)},${this.normalY + 40 * Math.sin(theta1Deg * Math.PI/180)}`,
      stroke: CORAL, "stroke-width": 2, fill: "none", "stroke-dasharray": "5,5"
    }, g);
    
    return g;
  }

  // Create refracted ray
  createRefractedRay(id, theta2Deg) {
    if (theta2Deg === null) return this.createReflectedRay(id); // TIR case
    
    const { engine } = this;
    const theta2Rad = theta2Deg * Math.PI / 180;
    const rayLength = 300;
    const endX = this.boundaryX + rayLength * Math.cos(theta2Rad);
    const endY = this.normalY - rayLength * Math.sin(theta2Rad);
    
    const g = engine.drawGroup(id);
    const line = engine.createElement("line", { 
      x1: this.boundaryX, y1: this.normalY, 
      x2: endX, y2: endY,
      stroke: BLUE, "stroke-width": 3, "stroke-linecap": "round" 
    }, g);
    
    // Arrowhead
    const angle = -theta2Deg * Math.PI / 180;
    const headLen = 14;
    const hx1 = endX - headLen * Math.cos(angle - 0.4);
    const hy1 = endY - headLen * Math.sin(angle - 0.4);
    const hx2 = endX - headLen * Math.cos(angle + 0.4);
    const hy2 = endY - headLen * Math.sin(angle + 0.4);
    const head = engine.createElement("path", { 
      d: `M${endX},${endY} L${hx1},${hy1} M${endX},${endY} L${hx2},${hy2}`, 
      stroke: BLUE, "stroke-width": 3, fill: "none" 
    }, g);
    
    // Angle arc
    const arc = engine.createElement("path", {
      d: `M${this.boundaryX + 40},${this.normalY} A 40,40 0 0,0 ${this.boundaryX + 40 * Math.cos(theta2Rad)},${this.normalY - 40 * Math.sin(theta2Rad)}`,
      stroke: BLUE, "stroke-width": 2, fill: "none", "stroke-dasharray": "5,5"
    }, g);
    
    return g;
  }

  // Create reflected ray (for TIR)
  createReflectedRay(id) {
    const { engine } = this;
    const theta1Rad = this.theta1 * Math.PI / 180;
    const rayLength = 300;
    const endX = this.boundaryX - rayLength * Math.cos(theta1Rad);
    const endY = this.normalY - rayLength * Math.sin(theta1Rad);
    
    const g = engine.drawGroup(id);
    const line = engine.createElement("line", { 
      x1: this.boundaryX, y1: this.normalY, 
      x2: endX, y2: endY,
      stroke: ORANGE, "stroke-width": 3, "stroke-linecap": "round", "stroke-dasharray": "10,5" 
    }, g);
    
    // Arrowhead
    const angle = Math.PI - theta1Rad;
    const headLen = 14;
    const hx1 = endX - headLen * Math.cos(angle - 0.4);
    const hy1 = endY - headLen * Math.sin(angle - 0.4);
    const hx2 = endX - headLen * Math.cos(angle + 0.4);
    const hy2 = endY - headLen * Math.sin(angle + 0.4);
    const head = engine.createElement("path", { 
      d: `M${endX},${endY} L${hx1},${hy1} M${endX},${endY} L${hx2},${hy2}`, 
      stroke: ORANGE, "stroke-width": 3, fill: "none" 
    }, g);
    
    return g;
  }

  // Update rays when angles change (for interactive handle)
  updateRays(theta1Deg) {
    const result = this.calculateTheta2(theta1Deg);
    this.theta1 = theta1Deg;
    
    // Remove old rays
    ["incident-ray", "refracted-ray", "reflected-ray"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.remove();
    });
    
    // Create new rays
    const incident = this.createIncidentRay("incident-ray", theta1Deg);
    this.elements.set("incident-ray", incident);
    
    if (result.critical) {
      const reflected = this.createReflectedRay("reflected-ray");
      this.elements.set("reflected-ray", reflected);
      // Show TIR label
      this.showTIRLabel();
    } else {
      const refracted = this.createRefractedRay("refracted-ray", result.theta2);
      this.elements.set("refracted-ray", refracted);
      // Update angle labels
      this.updateAngleLabels(theta1Deg, result.theta2);
    }
    
    return result;
  }

  updateAngleLabels(theta1, theta2) {
    const t1 = document.getElementById("theta1-label");
    const t2 = document.getElementById("theta2-label");
    if (t1) { t1.textContent = `θ₁ = ${theta1.toFixed(1)}°`; t1.style.opacity = "1"; }
    if (t2) { t2.textContent = `θ₂ = ${theta2.toFixed(1)}°`; t2.style.opacity = "1"; }
  }

  showTIRLabel() {
    const { engine } = this;
    const existing = document.getElementById("tir-label");
    if (existing) existing.remove();
    engine.drawText(500, 150, "Total Internal Reflection!", ORANGE, 28, "tir-label", "middle", "600");
  }

  // Create interactive handle for angle
  createAngleHandle(id, bind = "theta1", min = 0, max = 90, step = 1, initial = 30) {
    const { engine } = this;
    // Handle positioned on the incident ray arc
    const radius = 80;
    const angleRad = initial * Math.PI / 180;
    const x = this.boundaryX - radius * Math.cos(angleRad);
    const y = this.normalY + radius * Math.sin(angleRad);
    
    const circle = engine.drawCircle(x, y, 12, CORAL, id, { "cursor": "grab", "filter": "url(#me-shadow)" });
    circle.style.transition = "cx 0.05s linear, cy 0.05s linear";
    
    let dragging = false;
    
    const updateHandle = (theta) => {
      const rad = theta * Math.PI / 180;
      const newX = this.boundaryX - radius * Math.cos(rad);
      const newY = this.normalY + radius * Math.sin(rad);
      circle.setAttribute("cx", newX);
      circle.setAttribute("cy", newY);
      this.updateRays(theta);
    };
    
    circle.addEventListener("pointerdown", (e) => {
      dragging = true;
      circle.style.cursor = "grabbing";
      e.preventDefault();
    });
    
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      // Calculate angle from boundary center
      const dx = e.clientX - this.boundaryX;
      const dy = e.clientY - this.normalY;
      let theta = Math.atan2(dy, -dx) * 180 / Math.PI;
      theta = Math.max(min, Math.min(max, theta));
      const stepped = Math.round(theta / step) * step;
      updateHandle(stepped);
    });
    
    window.addEventListener("pointerup", () => {
      dragging = false;
      circle.style.cursor = "grab";
    });
    
    return circle;
  }
}

// Export
window.RefractionScene = RefractionScene;