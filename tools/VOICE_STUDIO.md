# VoiceStudio narration connection

Conceptly calls VoiceStudio's OpenAI-compatible `POST /v1/audio/speech` endpoint
from its backend. The upstream service is https://github.com/debpalash/VoiceStudio.
No upstream implementation or model weights are bundled into Conceptly.

VoiceStudio must run on a persistent host with sufficient memory for its selected
engine. Its documented Docker image is `ghcr.io/debpalash/voicestudio:stable`;
use the upstream Docker installation guide, persistent model/data storage,
`OMNIVOICE_API_KEY`, and HTTPS through the host's reverse proxy. Download a model
and confirm the selected voice works on that host before connecting Conceptly.
Vercel serves the web app; it does not host these speech models.

Set these in Vercel's project environment settings, then redeploy:

- `VOICESTUDIO_URL`: HTTPS origin of the VoiceStudio server, without `/v1`.
- `VOICESTUDIO_API_KEY`: the host's private `OMNIVOICE_API_KEY`.
- `VOICESTUDIO_MODEL`: installed engine ID, default `omnivoice`.
- `VOICESTUDIO_VOICE`: configured voice profile ID/name, default `default`.

Credentials stay on the server. Responses must be WAV audio. A connection failure
falls back to the existing narrator. The lesson player uses audio progress to keep
writing and voice aligned and applies its selected playback rate.

No host or credential was provided for this update, so the connector is dormant.

## Setup checklist

VoiceStudio is the host application; you choose a speech engine inside it. The
current upstream API accepts `model: "omnivoice"`, `voice: "default"`, and WAV
output, matching Conceptly's connector.

1. Choose an always-on server capable of running the engine. GPU hosting is
   preferable for quick lesson narration; use the upstream hardware guide for
   the engine you select. Vercel remains the web host.
2. Follow the [Docker installation guide](https://github.com/debpalash/VoiceStudio/blob/main/docs/install/docker.md).
   Use the stable image, a persistent data volume, and a privately stored
   `OMNIVOICE_API_KEY`. Bind the container to localhost behind an HTTPS proxy.
3. Open VoiceStudio's interface, install the engine and test a short narration.
   Select a stock voice or a voice you have permission to use. Copy its profile
   ID if you do not want the default voice.
4. Test `POST https://YOUR-HOST/v1/audio/speech` with a Bearer API key and JSON:
   `{"model":"omnivoice","voice":"default","input":"A cube has six faces.","response_format":"wav","speed":1.0}`.
   The response must be a playable WAV. Test a typical lesson paragraph as well:
   Conceptly allows 25 seconds for synthesis, so keep the model warm.
5. Add the four `VOICESTUDIO_*` variables listed above to the Conceptly Vercel
   project (internally named `brightboard`), then redeploy. Enter secrets in
   Vercel's environment settings, never in chat or the repository.
6. Play a lesson and confirm the chosen voice, pause/resume and writing timing.
   If the service is unavailable, Conceptly uses its existing narration fallback.

The connector has automated mocked-response coverage. A real hosted voice and
latency check is still required before calling the integration live.

## Conceptly private voice design

The private Hugging Face Space ryank12/conceptly-voice has an independent Gradio /design interface. For eligible noncommercial deployments set CONCEPTLY_VOICE_TOKEN in the server environment to a fine-grained read token scoped only to that Space. Redeploy after adding it. Keep it out of source control and browser code. The OmniVoice weights carry a noncommercial licence.

The server submits short narration lines with Male, Young adult, Moderate, American and pace 1.05. The Space generates a style, so identity may vary. Long lines, cold starts, exhausted GPU quota or missing credentials can use alternate narration. Edge defaults to Guy at natural pitch, and browser speech prioritises available American male voices. These fallbacks cannot guarantee the same speaker. The VoiceStudio REST server remains separately configurable.
