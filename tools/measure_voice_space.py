#!/usr/bin/env python3
"""
Measure Voice Studio (Gradio Space) reliability from different environments.

Space: https://ryank12-conceptly-voice.hf.space
Endpoint: /gradio_api/call/reference
Auth: Bearer SPACE_TOKEN

Measures:
- Success rate
- Latency (cold/warm)
- Cold start behavior
- Concurrency limits
- Error types
- Audio quality (WAV format, sample rate)
"""

import os
import sys
import time
import json
import requests
import threading
from pathlib import Path
from typing import Dict, List, Any

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent))

# Load environment
from dotenv import load_dotenv
load_dotenv()

SPACE_HOST = "https://ryank12-conceptly-voice.hf.space"
SPACE_TOKEN = os.environ.get("CONCEPTLY_VOICE_TOKEN", "").strip()
REFERENCE_LINE = "When a light ray enters glass, does it bend towards the normal or away from it?"


def _speaker_file(http: requests.Session) -> Dict:
    """Upload reference speaker file to Gradio Space."""
    reference_path = Path(__file__).parent.parent / "data" / "narration" / "tutor.wav"
    with open(reference_path, "rb") as wav:
        response = http.post(
            f"{SPACE_HOST}/gradio_api/upload",
            files={"files": ("tutor.wav", wav, "audio/wav")},
            timeout=(5, 25), allow_redirects=False
        )
        response.raise_for_status()
        return response.json()[0]


def synthesize_space(text: str, http: requests.Session, speaker_file: Dict) -> Dict:
    """Synthesize text using Gradio Space."""
    start = time.monotonic()
    endpoint = f"{SPACE_HOST}/gradio_api/call/reference"
    headers = {"Authorization": f"Bearer {SPACE_TOKEN}"}
    
    try:
        job = http.post(
            endpoint,
            json={"data": [text, 1.0, speaker_file, "When a light ray enters glass, does it bend towards the normal or away from it?", True]},
            headers=headers,
            timeout=(5, 28)
        )
        job.raise_for_status()
        event_id = job.json()["event_id"]
        
        # Poll for completion
        with http.get(f"{endpoint}/{event_id}", stream=True, headers=headers, timeout=(5, 28)) as result:
            result.raise_for_status()
            complete = False
            audio_url = None
            for line in result.iter_lines(chunk_size=64):
                if line.startswith(b"event:"):
                    complete = line.strip() == b"event: complete"
                elif complete and line.startswith(b"data:"):
                    import json as json_lib
                    audio_url = json_lib.loads(line[5:])[0]["url"]
                    break
        
        if not audio_url:
            raise RuntimeError("No audio URL received")
        
        # Download audio
        clip_start = time.monotonic()
        clip = http.get(audio_url, headers=headers, timeout=(5, 28))
        clip.raise_for_status()
        data = clip.content
        clip_time = time.monotonic() - clip_start
        
        total_time = time.monotonic() - start
        
        # Validate WAV
        is_wav = data.startswith(b"RIFF") and data[8:12] == b"WAVE"
        size_ok = len(data) <= 12_000_000
        
        return {
            "success": True,
            "total_latency": total_time,
            "poll_latency": total_time - clip_time,
            "download_latency": clip_time,
            "audio_size": len(data),
            "is_wav": is_wav,
            "size_ok": size_ok,
            "error_type": None
        }
        
    except Exception as e:
        return {
            "success": False,
            "total_latency": time.monotonic() - start,
            "error_type": type(e).__name__,
            "error_msg": str(e)[:200]
        }


def run_measurement(num_clips: int = 50, concurrency: int = 1) -> Dict:
    """Run measurement suite."""
    if not SPACE_TOKEN:
        return {"error": "CONCEPTLY_VOICE_TOKEN not set"}
    
    print(f"Starting measurement: {num_clips} clips, concurrency={concurrency}")
    
    # Create session
    http = requests.Session()
    headers = {"Authorization": f"Bearer {SPACE_TOKEN}"}
    http.headers.update(headers)
    
    # Upload speaker file once
    print("Uploading speaker file...")
    speaker_start = time.monotonic()
    speaker_file = _speaker_file(http)
    print(f"Speaker file uploaded in {time.monotonic() - speaker_start:.2f}s")
    
    # Test sentences
    sentences = [
        "Light bends when it passes from air into glass.",
        "The angle changes according to Snell's law.",
        "n equals sine i over sine r.",
        "Let us work an example: light enters glass at 30 degrees, refractive index 1.5.",
        "Multiply by two, and every distance from home doubles.",
        "Multiply by negative one, and you keep the distance, but flip to the other side of home.",
        "Watch it work on any point. Five becomes negative five, and negative two becomes two.",
        "That is all a negative sign does. It turns you around, through home.",
        "Imagine zero is your home.",
        "Move forward, and you are having.",
        "Move backward, and you are owing.",
        "Three steps forward, and you have three.",
        "Three steps backward, and you owe three.",
        "Now, here is the key idea. Multiplication is an instruction.",
        "Multiply by two, and every distance from home doubles.",
    ]
    
    results = []
    
    def worker(sentence_idx: int):
        sentence = sentences[sentence_idx % len(sentences)]
        result = synthesize_space(sentence, requests.Session(), _speaker_file(requests.Session()))
        result["sentence_idx"] = sentence_idx
        result["sentence"] = sentence[:50] + "..."
        return result
    
    if concurrency == 1:
        for i in range(num_clips):
            print(f"  Clip {i+1}/{num_clips}...")
            result = worker(i)
            results.append(result)
            status = "✓" if result["success"] else "✗"
            print(f"    {status} {result.get('total_latency', 0):.2f}s {result.get('error_type', '')}")
            time.sleep(0.5)  # Small delay between requests
    else:
        # Concurrent execution
        with threading.ThreadPoolExecutor(max_workers=concurrency) as executor:
            futures = [executor.submit(worker, i) for i in range(num_clips)]
            for future in futures:
                result = future.result()
                results.append(result)
                status = "✓" if result["success"] else "✗"
                print(f"    {status} {result.get('total_latency', 0):.2f}s {result.get('error_type', '')}")
    
    return analyze_results(results)


def analyze_results(results: List[Dict]) -> Dict:
    """Analyze measurement results."""
    total = len(results)
    successful = [r for r in results if r["success"]]
    failed = [r for r in results if not r["success"]]
    
    success_rate = len(successful) / total * 100 if total > 0 else 0
    
    latencies = [r["total_latency"] for r in successful]
    avg_latency = sum(latencies) / len(latencies) if latencies else 0
    min_latency = min(latencies) if latencies else 0
    max_latency = max(latencies) if latencies else 0
    
    error_types = {}
    for r in failed:
        et = r.get("error_type", "Unknown")
        error_types[et] = error_types.get(et, 0) + 1
    
    audio_sizes = [r["audio_size"] for r in successful if "audio_size" in r]
    avg_size = sum(audio_sizes) / len(audio_sizes) if audio_sizes else 0
    
    return {
        "total_clips": total,
        "successful": len(successful),
        "failed": len(failed),
        "success_rate": success_rate,
        "avg_latency": avg_latency,
        "min_latency": min_latency,
        "max_latency": max_latency,
        "avg_audio_size": avg_size,
        "error_breakdown": error_types,
        "raw_results": results
    }


def print_summary(results: Dict):
    """Print measurement summary."""
    print("\n" + "="*60)
    print("VOICE STUDIO (GRADIO SPACE) MEASUREMENT")
    print("="*60)
    print(f"Total clips: {results['total_clips']}")
    print(f"Successful: {results['successful']}")
    print(f"Failed: {results['failed']}")
    print(f"Success rate: {results['success_rate']:.1f}%")
    print(f"Avg latency: {results['avg_latency']:.2f}s")
    print(f"Min latency: {results['min_latency']:.2f}s")
    print(f"Max latency: {results['max_latency']:.2f}s")
    print(f"Avg audio size: {results['avg_audio_size']:.0f} bytes")
    if results['error_breakdown']:
        print("Errors:")
        for et, count in results['error_breakdown'].items():
            print(f"  {et}: {count}")
    print("="*60)


if __name__ == "__main__":
    # Run with 20 clips for quick test
    results = run_measurement(num_clips=20, concurrency=1)
    print_summary(results)
    
    # Save results
    with open("voice_space_measurement.json", "w") as f:
        json.dump(results, f, indent=2)
    print("\nResults saved to voice_space_measurement.json")