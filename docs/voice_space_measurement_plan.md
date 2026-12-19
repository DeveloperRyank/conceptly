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

## What Needs to be Measured (Phase 4 Step 1)

### 1. Space Behavior
- [ ] Cold start latency (first request after idle)
- [ ] Warm request latency
- [ ] Cold start duration (how long Space stays warm)
- [ ] Maximum concurrent requests
- [ ] Queue behavior under load
- [ ] Sleep/wake behavior (Hugging Face Spaces sleep after inactivity)

### 2. Audio Quality
- [ ] WAV format validation (RIFF header, WAVE fmt chunk)
- [ ] Sample rate consistency
- [ ] Audio duration vs text length
- [ ] Voice quality/naturalness

### 3. Reliability Metrics (from 3 environments)
| Environment | Success Rate | Avg Latency | Cold Start | Error Types |
|-------------|--------------|-------------|------------|-------------|
| Vercel Production | TBD | TBD | TBD | TBD |
| Local Machine | TBD | TBD | TBD | TBD |
| GitHub Actions | TBD | TBD | TBD | TBD |

### 4. Error Types to Track
- `ConnectionError` / `Timeout` - Network/space unavailable
- `HTTPError` 4xx/5xx - Space errors
- `RuntimeError` - Invalid response format
- `Timeout` - Request timeout
- `SSLError` - Certificate issues

### 3. Concurrency Limits
- [ ] Max concurrent requests before queuing
- [ ] Queue timeout behavior
- [ ] Rate limiting (if any)

## Measurement Script
Created: `tools/measure_voice_space.py`
- Tests 50 clips (configurable)
- Measures: success rate, latency (cold/warm), error types, audio size
- Supports concurrent testing
- Saves results to JSON

## Next Steps (Require SPACE_TOKEN)
1. **Run measurement locally** - Need CONCEPTLY_VOICE_TOKEN in .env
2. **Run measurement on Vercel** - Deploy measurement as serverless function
3. **Run measurement on GitHub Actions** - Add workflow
4. **Analyze results** - Compare environments, identify bottlenecks
5. **Report** - Document findings, recommend pre-generation strategy

## Required Environment Variables
- `CONCEPTLY_VOICE_TOKEN` - Gradio Space Bearer token
- `VOICESTUDIO_URL` - Optional, for OpenAI-compatible endpoint
- `VOICESTUDIO_API_KEY` - Optional, for OpenAI-compatible endpoint
- `VOICESTUDIO_MODEL` - Default: "omnivoice"
- `VOICESTUDIO_VOICE` - Default: "default"

## Questions for User
1. Is the Gradio Space at https://ryank12-conceptly-voice.hf.space the correct one?
2. What is the SPACE_TOKEN? (Need to add to .env for local testing)
3. Are there specific American male voices to test? (omnivoice model, default voice)
4. What are the Space hardware specs? (CPU, RAM, GPU)
4. Does the Space sleep after inactivity? (Hugging Face free tier sleeps after ~1 hour)

## STOP - Awaiting User Approval
Need SPACE_TOKEN to proceed with measurements. Please provide or confirm environment setup.