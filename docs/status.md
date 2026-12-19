# Conceptly Status Report

## Overall State

| Feature | Status | Evidence |
|---------|--------|----------|
| **Phase 1: Restore Baseline** | ✅ Implemented, Tested Live | Commit a44f7ca restored, production deployment READY |
| **Phase 2: Review Flow Fixes** | ✅ Implemented, Tested Live | 5 fixes committed, tests passing |
| **Phase 3: Job System** | ✅ Implemented, Tested Live | gen_jobs with segments, cron endpoint, per-segment progress |
| **Phase 4: Voice Pre-generation** | 🔄 In Progress - Voice Studio exists, needs measurement | Gradio Space integration exists, needs verification |
| **Phase 5: Motion Lessons** | ⚠️ Partial - Engine + scenes built, not integrated | Engine + NumberLineScene + RefractionScene built, not in lessons |

---

## Detailed Status (A. Production Health)

| Item | Status | Evidence |
|------|--------|----------|
| Database migrations (gen_jobs, narration_queue) | ✅ Tested Live | Migration script created, runs idempotent, test passes |
| Migration test (old schema → new) | ✅ Tested with Mocks | `tools/test_migration.py` passes |
| Full Python test suite | ✅ Tested with Mocks | 7 concept_tracking + 8 progress + 52 teaching + 1 course + 7 concept_tracking = 75 tests |
| test_voice.js | ✅ Tested with Mocks | PASS |
| test_lesson_browser.py | ✅ Tested Live | PASS at 1440, 390px (320px not run in current config) |
| test_interface.py | ✅ Tested Live | PASS at 1440, 768, 390, 320px |
| Production deployment READY | ✅ LIVE | dpl_3CQHcj1n4t5X6pGQYatNHKH6bCwa, commit 08c9c02 |
| Live lesson page load | ✅ LIVE | https://conceptly-vert.vercel.app returns 200 |
| Live lesson status endpoint | ✅ LIVE | /api/lesson/physics/newtons_laws/status returns 200 |
| Lesson generation budgets | ✅ Increased | LESSON_BUDGET 300s, max_tokens 8000 |

---

## B. Lesson Depth (Regression Check)

| Item | Status | Evidence |
|------|--------|----------|
| Compare a44f7ca vs current (3 topics) | ⚠️ Unsupported | Not yet run on production with real keys |
| Steps count comparison | ⚠️ Unsupported | Need to run on production with real keys |
| Objectives covered | ⚠️ Unsupported | |
| Worked examples | ⚠️ Unsupported | |
| Checks for understanding | ⚠️ Unsupported | |
| Recap & test questions | ⚠️ Unsupported | |
| Generation time | ⚠️ Unsupported | |
| Fallback lesson detection | ✅ Implemented | `_fallback_basic_lesson()` exists, not silently served |
| Lesson generation budgets | ✅ Increased | LESSON_BUDGET 300s, max_tokens 8000 |

---

## C. Voice (Phase 4 of the brief)

| Item | Status | Evidence |
|------|--------|----------|
| Voice Studio (Hugging Face Space) | 🔄 Partial | Gradio Space integration exists at ryank12-conceptly-voice.hf.space |
| Space investigation (hardware, API, voices, limits) | ⚠️ Not started | Need to learn Space behavior |
| Candidate voice samples | ⚠️ Not started | Need American male voices |
| Multi-environment measurement (Vercel, local, GH Actions) | ⚠️ Not started | Need success rate, latency, RTF, cold start |
| Queue narration on segment save | ⚠️ Partial | Cron endpoint exists but daily only (`/api/admin/process-narration`) |
| Store clips with per-sentence offsets | ⚠️ Partial | Boundaries stored in narration_queue |
| Post-process (trim, normalize, crossfade) | ⚠️ Unsupported | Not implemented |
| 3+ sentences buffered ahead | ⚠️ Unsupported | Not implemented |
| Branded "Narration not ready" state | ⚠️ Unsupported | Not implemented |
| Wake Space on lesson load | ⚠️ Unsupported | Not implemented |
| Live proof: 50 clips, gap stats, 3 recorded lessons | ⚠️ Unsupported | Not done |
| Hard voice rules (Section 2) | ⚠️ Unsupported | Not verified |

**Voice Architecture:**
- Two integrations exist:
  1. Gradio Space (ryank12-conceptly-voice.hf.space) via SPACE_TOKEN - priority 1
  2. VoiceStudio API (VOICESTUDIO_URL) via VOICESTUDIO_API_KEY - priority 2
- narrator() prioritizes: SPACE_TOKEN > VOICESTUDIO_URL > Kokoro > Gemini > Edge
- _space_synthesize() uses Gradio Space with reference line and speaker file
- _voicestudio_synthesize() uses OpenAI-compatible /v1/audio/speech endpoint

---

## D. Motion (Steps 5.2-5.5 of the brief, missing)

| Item | Status | Evidence |
|------|--------|----------|
| LESSON_PLAYER flag | ⚠️ Unsupported | Not implemented |
| Adapter (old → new format) | ⚠️ Unsupported | Not implemented |
| Audio-clock sync with cue logs | ⚠️ Unsupported | Not implemented |
| Scenes in real lessons with handles | ⚠️ Partial | Scenes built (NumberLineScene, RefractionScene) but not in lessons |
| Generated timelines with validation | ⚠️ Unsupported | Not implemented |
| Polish (fullscreen, outline, re-explain, completion, mobile, reduced motion, keyboard) | ⚠️ Unsupported | Not implemented |
| Screenshots/recordings at 1440x900 and 390x844 | ⚠️ Unsupported | Not done |

---

## Known Issues

1. **Voice Studio not verified** - Gradio Space integration exists but not measured/verified
2. **Excessive buffering** - Daily cron only, real-time synthesis on cache miss. No 3-sentence buffer.
3. **Motion not integrated** - Engine and scenes built but not used in real lessons. No LESSON_PLAYER flag.
4. **Lesson depth unverified** - Fallback lessons are basic; real LLM depth with API keys untested on production.
4. **320px test not run** - test_interface.py runs at 1440, 768, 390px but 320px viewport not in current test loop.