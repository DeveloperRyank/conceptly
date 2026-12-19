// Adapter: Convert new motion format to legacy format for backward compatibility
//
// New format (motion):
// {
//   "title": "Lesson title",
//   "steps": [
//     {
//       "concept": "concept_slug",
//       "say": ["Sentence 1.", "Sentence 2."],
//       "math": [{"latex": "x = 2", "speak": "x equals two"}],
//       "timeline": [
//         {"at": 0, "id": "stable_id", "action": "draw", "params": {"type": "number_line", "range": [-6, 6]}},
//         {"at": 1, "id": "same_id", "action": "move", "params": {"type": "slide", "from": 0, "to": 3}}
//       ]
//     }
//   ]
// }
//
// Legacy format (old):
// {
//   "title": "Lesson title",
//   "steps": [
//     {"op": "caption", "text": "Introduction"},
//     {"op": "say", "text": "Sentence 1.", "concept": "concept_slug"},
//     {"op": "write", "text": "Board text", "id": "id1"},
//     {"op": "figure", "name": "number_line", "variant": "intro", "labels": {...}}
//   ]
// }

function adaptMotionToLegacy(motionLesson) {
  if (!motionLesson || !motionLesson.steps || !Array.isArray(motionLesson.steps)) {
    return motionLesson; // Already legacy or invalid
  }

  const legacySteps = [];
  let currentCaption = null;
  let currentConcept = null;

  for (const step of motionLesson.steps) {
    const concept = step.concept;
    const say = step.say || [];
    const math = step.math || [];
    const timeline = step.timeline || [];

    if (!say.length && !timeline.length) continue;

    // Start a new caption/sheet if concept changes
    if (concept !== currentConcept) {
      currentConcept = concept;
      const conceptName = CONCEPT_NAMES?.[concept] || concept.replace(/_/g, ' ');
      legacySteps.push({ op: "caption", text: conceptName });
    }

    // Convert each say sentence to a say operation
    for (let i = 0; i < say.length; i++) {
      const sentence = say[i];
      if (!sentence || !sentence.trim()) continue;

      const sayOp = { op: "say", text: sentence };
      if (concept) sayOp.concept = concept;
      legacySteps.push(sayOp);

      // Convert timeline cues that belong to this sentence (at == i)
      const sentenceCues = timeline.filter(cue => cue.at === i);
      for (const cue of sentenceCues) {
        const legacyAction = convertCueToLegacyAction(cue, concept);
        if (legacyAction) legacySteps.push(legacyAction);
      }
    }

    // Convert math formulas as say operations
    for (const m of math) {
      if (m.speak && m.speak.trim()) {
        legacySteps.push({ op: "say", text: m.speak, concept: concept || null });
      }
    }
  }

  return { title: motionLesson.title, steps: legacySteps };
}

function convertCueToLegacyAction(cue, concept) {
  const { id, action, params } = cue;
  if (!action || !params) return null;

  switch (action) {
    case "draw":
      // Convert draw params to figure/template action
      const { type, ...drawParams } = params;
      const figureName = mapDrawTypeToFigure(type);
      if (!figureName) return null;
      return {
        op: "figure",
        name: figureName,
        variant: params.variant || "default",
        labels: extractLabels(params),
        id: id
      };

    case "write":
      return {
        op: "write",
        text: params.text || "",
        id: id,
        concept: concept
      };

    case "move":
      // Move becomes a figure update or draw action
      return {
        op: "figure",
        name: "motion_move",
        variant: "move",
        labels: { id, from: params.from, to: params.to, type: params.type || "slide" },
        id: id
      };

    case "swap":
      // Text morph - treat as write
      return {
        op: "write",
        text: params.toText || params.text || "",
        id: id
      };

    case "brace":
      return {
        op: "figure",
        name: "brace",
        variant: "default",
        labels: { from: params.from, to: params.to, label: params.label },
        id: id
      };

    case "arrow":
      return {
        op: "figure",
        name: "arrow",
        variant: "default",
        labels: { from: params.from, to: params.to, label: params.label },
        id: id
      };

    case "pulse":
      return {
        op: "highlight",
        target: id,
        id: id
      };

    case "focus":
      return {
        op: "highlight",
        target: id,
        id: id
      };

    case "fade":
      return {
        op: "pause",
        duration: 500
      };

    case "clear":
      return {
        op: "pause",
        duration: 300
      };

    default:
      return null;
  }
}

function mapDrawTypeToFigure(type) {
  const typeMap = {
    "number_line": "number_line",
    "coordinate": "graph_axes",
    "geometry": "geometry",
    "physics_diagram": "physics",
    "house": "house",
    "dot": "dot",
    "arrow": "arrow",
    "brace": "brace",
    "label": "label",
    "axis": "axis",
    "grid": "grid",
    "formula": "formula",
    "instruction": "instruction"
  };
  return typeMap[type] || "draw";
}

function extractLabels(params) {
  const labels = {};
  for (const [key, value] of Object.entries(params)) {
    if (key !== "type" && value !== undefined && value !== null) {
      labels[key] = value;
    }
  }
  return labels;
}

// Feature flag: LESSON_PLAYER = "legacy" | "motion"
const LESSON_PLAYER = (typeof LESSON_PLAYER_FLAG !== "undefined" ? LESSON_PLAYER_FLAG : "legacy");

// Main adapter function used by lesson.js
function adaptLessonData(lessonData) {
  if (!lessonData) return lessonData;

  // Check if already legacy format (has steps with op property)
  if (lessonData.steps && lessonData.steps.length > 0 && lessonData.steps[0].op) {
    return lessonData; // Already legacy format
  }

  // Check if new motion format (has say, math, timeline)
  if (lessonData.steps && lessonData.steps.length > 0 && 
      (lessonData.steps[0].say || lessonData.steps[0].math || lessonData.steps[0].timeline)) {
    
    if (LESSON_PLAYER === "motion") {
      // For motion player, we'd need a different adapter
      // For now, always convert to legacy for compatibility
      console.warn("Motion format detected but LESSON_PLAYER=legacy, converting to legacy format");
    }
    return adaptMotionToLegacy(lessonData);
  }

  return lessonData; // Unknown format, return as-is
}

// Export for module usage
if (typeof module !== "undefined" && module.exports) {
  module.exports = { adaptLessonData, adaptMotionToLegacy, LESSON_PLAYER };
}

// Also make available globally for browser
if (typeof window !== "undefined") {
  window.adaptLessonData = adaptLessonData;
  window.adaptMotionToLegacy = adaptMotionToLegacy;
  window.LESSON_PLAYER = LESSON_PLAYER;
}