# Conceptly Status Report

## Overall State

| Feature | Status | Evidence |
|---------|--------|----------|
| **Phase 1: Restore Baseline** | Implemented | Commit a44f7ca restored, tests passing |
| **Phase 2: Review Flow Fixes** | Implemented | 5 fixes committed, tests passing |
| **Phase 3: Job System** | Implemented | gen_jobs with segments, cron endpoint |
| **Phase 4: Voice Pre-generation** | Partial | Edge TTS only, Voice Studio not wired |
| **Phase 5: Motion Lessons** | Partial | Engine + scenes built, not integrated |

---

## Detailed Status

### A. Production Health

| Item | Status | Evidence |
|------|--------|----------|
| Database migrations (gen_jobs, narration_queue) | **Partial** - runs on every cold start, not idempotent deploy-time | Migration added to `init_db()`, runs on every request |
| Migration test (old schema → new) | **Unsupported** - no test exists | |
| Full Python test suite (77 tests) | **Tested with mocks only** | `test_concept_tracking.py` (7), `test_progress.py` (8), `test_teaching.py` (52), `test_course.py` (1), `test_concept_tracking.py` (7) = 75 |
| test_voice.js | **Tested with mocks only** | PASS |
| test_lesson_browser.py | **Tested with mocks only** | 1 FAIL (inkProgress timing) |
| test_interface.py | **Tested with mocks only** | PASS at 1440, 768, 390, 320px |
| Production deployment READY | **LIVE** | dpl_3xNyq3P8EpzsP6CcXwBrPJ35Gq2g, commit c29ada2 |
| Live lesson page load | **LIVE** | https://conceptly-vert.vercel.app returns 200 |

### B. Lesson Depth (Regression Check)

| Item | Status | Evidence |
|------|--------|----------|
| Compare a44f7ca vs current (3 topics) | **Unsupported** - not done | Need to run on production with real keys |
| Steps count comparison | **Unsupported** | |
| Objectives covered | **Unsupported** | |
| Worked examples | **Unsupported** | |
| Checks for understanding | **Unsupported** | |
| Recap & test questions | **Unsupported** | |
| Generation time | **Unsupported** | |
| Fallback lesson detection | **Partial** - fallback added but not tested | `_fallback_basic_lesson()` exists |

### C. Voice (Phase 4)

| Item | Status | Evidence |
|------|--------|----------|
| Voice Studio (Hugging Face Space) | **Unsupported** - not wired as primary | Edge TTS is primary narrator |
| Space investigation (hardware, API, voices, limits) | **Unsupported** - not done | |
| Candidate voice samples | **Unsupported** - not done | |
| Multi-environment measurement (Vercel, local, GH Actions) | **Unsupported** - not done | |
| Queue narration on segment save | **Partial** - cron endpoint exists but daily only | `/api/admin/process-narration` |
| Store clips with per-sentence offsets | **Partial** - boundaries stored | |
| Post-process (trim, normalize, crossfade) | **Unsupported** - not implemented | |
| 3+ sentences buffered ahead | **Unsupported** - not implemented | |
| Branded "Narration not ready" state | **Unsupported** - not implemented | |
| Wake Space on lesson load | **Unsupported** - not implemented | |
| Live proof: 50 clips, gap stats, 3 recorded lessons | **Unsupported** - not done | |
| Hard voice rules (Section 2) | **Unsupported** - not verified | |

### D. Motion (Steps 5.2-5.5)

| Item | Status | Evidence |
|------|--------|----------|
| LESSON_PLAYER flag | **Unsupported** - not implemented | |
| Adapter (old → new format) | **Unsupported** - not implemented | |
| Audio-clock sync with cue logs | **Unsupported** - not implemented | |
| Scenes in real lessons with handles | **Partial** - scenes built but not in lessons | NumberLineScene, RefractionScene exist |
| Generated timelines with validation | **Unsupported** - not implemented | |
| Polish (fullscreen, outline, re-explain, completion, mobile, reduced motion, keyboard) | **Unsupported** - not implemented | |
| Screenshots/recordings at 1440x900 and 390x844 | **Unsupported** - not done | |

---

## Known Issues (from previous report)

1. **Migration runs on every cold start** - not idempotent deploy-time
2. **Lessons too shallow** - fallback lessons are basic; real LLM depth unverified
3. **Excessive buffering** - daily cron only, real-time synthesis on cache miss
4. **Robotic voice / Wrong provider** - Edge TTS used, Voice Studio not wired
5. **Motion not integrated** - engine built but not used in real lessons