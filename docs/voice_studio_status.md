# Voice Studio (Gradio Space) Measurement Plan

## Space Information
- **URL**: https://ryank12-conceptly-voice.hf.space
- **Type**: Gradio Space (private)
- **Endpoint**: `/gradio_api/call/reference`
- **Auth**: Bearer SPACE_TOKEN (CONCEPTLY_VOICE_TOKEN env var)
- **Reference Line**: "When a light ray enters glass, does it bend towards the normal or away from it?"
- **Speaker File**: `data/narration/tutor.wav` uploaded via `/gradio_api/upload`

## Current Integration (llm.py)
- `_space_synthesize()` - Uses Gradio Space with reference line and speaker file
- `_voicestudio_synthesize()` - Uses OpenAI-compatible /v1/audio/speech endpoint
- `narrator()` prioritizes: SPACE_TOKEN > VOICESTUDIO_URL > Kokoro > Gemini > Edge
- `_space_synthesize` uses reference line + uploaded speaker file for voice cloning

## Current Environment Variables
| Variable | Value | Status |
|----------|-------|--------|
| CONCEPTLY_VOICE_TOKEN | NOT SET | ❌ Missing |
| VOICESTUDIO_URL | EMPTY | ❌ Missing |
| VOICESTUDIO_API_KEY | NOT SET | ❌ Missing |
| VOICESTUDIO_MODEL | omnivoice | ✅ Set |
| VOICESTUDIO_VOICE | default | ✅ Set |

## User Requirements
- Use **omnivoice** model (already set)
- Use **default** voice (already set)
- Space does **not sleep** (per user)
- Need to measure without SPACE_TOKEN (not available)

## What Can Be Done Without Credentials

### 1. Document Architecture (Current State)
- Gradio Space integration exists in `llm.py:_space_synthesize()`
- VoiceStudio API integration exists in `llm.py:_voicestudio_synthesize()`
- `narrator()` prioritizes: SPACE_TOKEN > VOICESTUDIO_URL > Kokoro > Gemini > Edge

### 2. Prepare Measurement Framework
- `tools/measure_voice_space.py` ready for when credentials available
- Measures: success rate, latency, error types, audio quality

### 3. Document Voice Studio Requirements
- Need VOICESTUDIO_URL (OpenAI-compatible /v1/audio/speech endpoint)
- Need VOICESTUDIO_API_KEY
- Model: omnivoice, Voice: default

### 4. Current Fallback Behavior
Without SPACE_TOKEN or VOICESTUDIO_URL:
- Falls back to Kokoro (if installed)
- Then Gemini (if API key)
- Then Edge TTS (Microsoft)

## Next Steps (Require Credentials)

### Phase 4 Step 1: Measure Space (BLOCKED)
Need VOICESTUDIO_URL and API_KEY to test:
- Success rate, latency, cold start
- Audio quality (WAV format, sample rate)
- Multi-environment: Vercel, local, GitHub Actions

### Phase 4 Step 2: Candidate Voice Samples (BLOCKED)
Need credentials to generate audio samples for user selection

### Phase 4 Step 3: Multi-environment Measurement (BLOCKED)
Need credentials for Vercel, local, GH Actions testing

### Phase 4 Step 4: Pre-generation Pipeline (PARTIAL)
- Cron endpoint exists: `/api/admin/process-narration` (daily only)
- narration_queue table exists with boundaries storage
- Missing: per-sentence offsets, post-processing, 3-sentence buffer, "narration not ready" state

## Questions for User
1. **VOICESTUDIO_URL**: What is the OpenAI-compatible endpoint URL for Voice Studio?
2. **VOICESTUDIO_API_KEY**: What is the API key for authentication?
3. Can you provide these so we can proceed with measurements?

## STOP - Awaiting Credentials
Cannot proceed with Phase 4 measurements without VOICESTUDIO_URL and VOICESTUDIO_API_KEY.
The Gradio Space also needs CONCEPTLY_VOICE_TOKEN.

## Alternative: Use Edge TTS with omnivoice?
Edge TTS doesn't have "omnivoice" - it has specific voices like "en-US-AndrewNeural".
If Voice Studio credentials aren't available, we must use Edge TTS with available voices.