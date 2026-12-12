# Conceptly motion coverage

Shared definitions live in static/css/motion-tokens.css, static/css/motion.css and static/js/motion.js. The signed-in /styleguide demonstrates the four orb modes, live microphone and audio file input, press, disabled, release, ring, toggles, selection, soft keys, focus and range. The standalone guide is for inspecting the primitives.

## Application map

The base template loads motion-app.css and motion-app.js on every page. Inserted controls are included through a MutationObserver. Native controls retain their form and keyboard behavior.

| Surface | Applied feedback |
| --- | --- |
| Shared layout, landing, sign-in, account, error, terms and privacy | Bloom for buttons, summaries and navigation actions. Focus glow for links, buttons, select, text and range inputs. Checkbox switches when wrapped in labels. Crossfade where cross-document View Transitions are available and a short top sweep. |
| Signed-in header | SlidingPill for Subjects, Upload and Progress. Active label and accessible icon names. Hover and keyboard tooltips. Profile and sign-out bloom. |
| Curriculum, signup and quiz | Radio pill press, checked edge and keyboard focus. |
| Subjects and syllabus | Halo on subject links, open topic rows, recommendations and topic picks. Focus or press lights the edge. Lesson and exam links bloom. |
| Upload and walkthrough | Radio mode halos, job rows, loading bars, placeholder skeletons and question cards. Walkthrough frame scheduling stops offscreen and when hidden. |
| Progress | Concept nodes and bars use the existing 70 percent upper display band. Bars fill when first visible. Static charts. |
| Exam Centre | Question rail, selected choices, drawing tools, equation and calculator keys. Soft keys on cream. Travelling marking light. |
| Results | Two clipped, rotating arcs show score. Correct chips warm, incorrect chips dim. Mastery rows and next-lesson recommendations use the shared treatments. |
| Lesson | Canvas orb, analyser input and narration, state labels, controls, drawer, inline simulation grips until used, answer feedback, notices and icon tooltips. Flask and atom stay on the loading screen. |
| Status | Chips and inline errors enter softly. Timed lesson notices and custom tooltips fade out. The app has no separate toast queue. |

Reduced motion uses static states outside lessons. The lesson loader, board ink, simulation handles and tutor orb animate with either device preference. The reference conic ring uses a registered angle on small controls only and stays static without registration. The orb draws only while intersecting and visible. Speech synthesis fallback has no audio stream and uses a synthetic speaking envelope. Muting is applied when microphone echo cancellation is unavailable.

## Verification

Run python tools/test_motion.py /tmp/motion, python tools/test_interface.py, python tools/test_lesson_browser.py and python tools/test_teaching.py. The frame test uses a disposable account, generated tone, simulated microphone and fixture answers. Frame timing samples 90 animation frames on the guide. The narrow viewport uses fourfold CPU throttling. These are browser measurements, not physical Android results.
