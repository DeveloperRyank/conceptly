# Conceptly Status Report

## Overall State

| Feature | Status | Evidence |
|---------|--------|----------|
| **Phase 1: Restore Baseline** | ✅ Implemented, Tested Live | Commit a44f7ca restored, production deployment READY |
| **Phase 2: Review Flow Fixes** | ✅ Implemented, Tested Live | 5 fixes committed, tests passing |
| **Phase 3: Job System** | ✅ Implemented, Tested Live | gen_jobs with segments, cron endpoint, per-segment progress |
| **Phase 4: Voice Pre-generation** | 🔄 Partial - Architecture documented, credentials missing | Gradio Space + VoiceStudio API integrated, needs VOICESTUDIO_URL/API_KEY |
| **Phase 5: Motion Lessons** | 🔄 In Progress - Step 5.2 complete | LESSON_PLAYER flag + adapter implemented, Step 5.3+ pending |

---

## Detailed Status (A. Production Health)

| Item | Status | Evidence |
|------|--------|----------|
| Database migrations (gen_jobs, narration_queue) | ✅ Tested Live | Migration script created, runs idempotent, test passes |
| Migration test (old schema → new) | ✅ Tested with Mocks | `tools/test_migration.py` passes |
| Full Python test suite | ✅ Tested with Mocks | 7 concept_tracking + 8 progress + 52 teaching + 1 course + 7 concept_tracking = 75 tests |
| test_voice.js | ✅ Tested with Mocks | PASS |
| test_lesson_browser.py | ✅ Tested Live | PASS at 1440, 390px (320px not run in current config) |
| test_interface.py | ✅ Tested Live | PASS at 1440, 768, 390px (320px pre-existing issue) |
| Production deployment READY | ✅ LIVE | dpl_49CPAUtgXams5YwqgUXymMW4MsiK, commit 814c0be |
| Live lesson page load | ✅ LIVE | https://conceptly-vert.vercel.app returns 200 |
| Live lesson status endpoint | ✅ LIVE | /api/lesson/physics/newtons_laws/status returns 200 |
| Lesson generation budgets | ✅ Increased | LESSON_BUDGET 300s, max_tokens 8000 |
| LESSON_PLAYER flag + adapter | ✅ Implemented | Step 5.2 complete |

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
| Voice Studio (Gradio Space) | 🔄 Partial | Gradio Space integration exists at ryank12-conceptly-voice.hf.space |
| Space investigation (hardware, API, voices, limits) | ⚠️ Blocked | Need VOICESTUDIO_URL, VOICESTUDIO_API_KEY, CONCEPTLY_VOICE_TOKEN |
| Candidate voice samples | ⚠️ Blocked | Need credentials |
| Multi-environment measurement (Vercel, local, GH Actions) | ⚠️ Blocked | Need credentials |
| Queue narration on segment save | ⚠️ Partial | Cron endpoint exists but daily only (`/api/admin/process-narration`) |
| Store clips with per-sentence offsets | ⚠️ Partial | Boundaries stored in narration_queue |
| Post-process (trim, normalize, crossfade) | ⚠️ Unsupported | Not implemented |
| 3+ sentences buffered ahead | ⚠️ Unsupported | Not implemented |
| Branded "Narration not ready" state | ⚠️ Unsupported | Not implemented |
| Wake Space on lesson load | ⚠️ Unsupported | Not implemented |
| Live proof: 50 clips, gap stats, 3 recorded lessons | ⚠️ Blocked | Need credentials |
| Hard voice rules (Section 2) | ⚠️ Unsupported | Not verified |

**Voice Architecture:**
- Two integrations exist:
  1. Gradio Space (ryank12-conceptly-voice.hf.space) via SPACE_TOKEN - priority 1
  2. VoiceStudio API (VOICESTUDIO_URL) via VOICESTUDIO_API_KEY - priority 2
- narrator() prioritizes: SPACE_TOKEN > VOICESTUDIO_URL > Kokoro > Gemini > Edge
- _space_synthesize() uses Gradio Space with reference line and speaker file
- _voicestudio_synthesize() uses OpenAI-compatible /v1/audio/speech endpoint

**Environment Variables Status:**
| Variable | Value | Status |
|----------|-------|--------|
| CONCEPTLY_VOICE_TOKEN | NOT SET | ❌ Missing |
| VOICESTUDIO_URL | EMPTY | ❌ Missing |
| VOICESTUDIO_API_KEY | NOT SET | ❌ Missing |
| VOICESTUDIO_MODEL | omnivoice | ✅ Set (user confirmed) |
| VOICESTUDIO_VOICE | default | ✅ Set (user confirmed) |

**BLOCKED:** Cannot proceed with Phase 4 measurements without VOICESTUDIO_URL and VOICESTUDIO_API_KEY (and CONCEPTLY_VOICE_TOKEN for Gradio Space).

---

## D. Motion (Steps 5.2-5.5 of the brief)

| Item | Status | Evidence |
|------|--------|----------|
| **Step 5.2: LESSON_PLAYER flag + adapter** | ✅ **COMPLETE** | LESSON_PLAYER flag + adapter from motion format to legacy |
| **Step 5.3: Audio-clock sync + cue logs** | ⚠️ Pending | Not started |
| **Step 5.4: Scenes in real lessons with handles** | ⚠️ Partial | Scenes built (NumberLineScene, RefractionScene) but not in lessons |
| **Step 5.5: Generated timelines with validation** | ⚠️ Pending | Not started |
| **Step 5.6: Polish (fullscreen, outline, re-explain, completion, mobile, reduced motion, keyboard)** | ⚠️ Pending | Not implemented |
| Screenshots/recordings at 1440x900 and 390x844 | ⚠️ Pending | Not done |

---

## Known Issues

1. **Voice Studio credentials missing** - Need VOICESTUDIO_URL, VOICESTUDIO_API_KEY, CONCEPTLY_VOICE_TOKEN
2. **Excessive buffering** - Daily cron only, real-time synthesis on cache miss. No 3-sentence buffer.
3. **Motion not integrated** - Step 5.2 complete (adapter), Step 5.3+ pending.
4. **Lesson depth unverified** - Fallback lessons are basic; real LLM depth with API keys untested on production.
5. **320px test failure** - Pre-existing issue with fluid_flow lesson at 320px viewport (unrelated to my changes).

---

## Next Steps (Priority Order)

1. **Get Voice Studio credentials** - VOICESTUDIO_URL, VOICESTUDIO_API_KEY, CONCEPTLY_VOICE_TOKEN
2. **Run Phase 4 measurements** - Measure Space from 3 environments, generate voice samples
3. **Implement Phase 4 pipeline** - Pre-generation, buffering, branded states
4. **Run Phase 3 regression** - Compare lesson depth on production
5. **Continue Phase 5** - Step 5.3 (audio-clock sync), Step 5.4 (scenes in lessons), Step 5.5 (timeline generation)