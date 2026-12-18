#!/usr/bin/env python3
"""Measure Edge TTS reliability from different environments."""

import asyncio
import edge_tts
import time
import json
import sys
from datetime import datetime
from typing import List, Dict, Any

EDGE_VOICE = "en-US-AndrewNeural"
NARRATION_RATE = "+3%"

TEST_SENTENCES = [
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
]

async def test_single_clip(text: str, voice: str = EDGE_VOICE) -> Dict[str, Any]:
    """Test a single sentence clip."""
    start = time.monotonic()
    chunks = []
    marks = []
    error_type = None
    try:
        stream = edge_tts.Communicate(
            text, voice, rate=NARRATION_RATE, pitch="+0Hz",
            connect_timeout=4, receive_timeout=10, max_retries=0,
        )
        async for chunk in stream.stream():
            if chunk["type"] == "audio":
                chunks.append(chunk["data"])
            elif chunk["type"] == "SentenceBoundary":
                marks.append(chunk)
        mp3 = b"".join(chunks)
        if not mp3:
            raise RuntimeError("Empty voice response")
        elapsed = time.monotonic() - start
        return {
            "text": text[:50] + "...",
            "success": True,
            "latency": elapsed,
            "audio_bytes": len(mp3),
            "sentence_boundaries": len(marks),
            "error_type": None
        }
    except Exception as e:
        elapsed = time.monotonic() - start
        error_type = type(e).__name__
        return {
            "text": text[:50] + "...",
            "success": False,
            "latency": elapsed,
            "audio_bytes": 0,
            "sentence_boundaries": 0,
            "error_type": error_type,
            "error_msg": str(e)[:200]
        }

async def test_grouped_clips(lines: List[str], voice: str = EDGE_VOICE) -> Dict[str, Any]:
    """Test grouped clip synthesis (like narrate_group)."""
    start = time.monotonic()
    chunks = []
    marks = []
    error_type = None
    text = " ".join(line if line.endswith((".", "?", "!")) else line + "." for line in lines)
    try:
        stream = edge_tts.Communicate(
            text, voice, rate=NARRATION_RATE, pitch="+0Hz",
            connect_timeout=4, receive_timeout=10, max_retries=0,
        )
        async for chunk in stream.stream():
            if chunk["type"] == "audio":
                chunks.append(chunk["data"])
            elif chunk["type"] == "SentenceBoundary":
                marks.append(chunk)
        mp3 = b"".join(chunks)
        if not mp3:
            raise RuntimeError("Empty voice response")
        elapsed = time.monotonic() - start
        return {
            "lines": len(lines),
            "success": True,
            "latency": elapsed,
            "audio_bytes": len(mp3),
            "sentence_boundaries": len(marks),
            "error_type": None
        }
    except Exception as e:
        elapsed = time.monotonic() - start
        error_type = type(e).__name__
        return {
            "lines": len(lines),
            "success": False,
            "latency": elapsed,
            "audio_bytes": 0,
            "sentence_boundaries": 0,
            "error_type": error_type,
            "error_msg": str(e)[:200]
        }

async def run_measurements():
    """Run all measurements."""
    results = {
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "edge_tts_version": edge_tts.__version__,
        "voice": EDGE_VOICE,
        "single_clips": [],
        "grouped_clips": [],
    }
    
    print("Testing single clips...")
    for i, sentence in enumerate(TEST_SENTENCES):
        print(f"  {i+1}/{len(TEST_SENTENCES)}: {sentence[:40]}...")
        result = await test_single_clip(sentence)
        results["single_clips"].append(result)
        status = "✓" if result["success"] else "✗"
        print(f"    {status} {result['latency']:.2f}s {result.get('error_type', '')}")
        await asyncio.sleep(0.5)  # Small delay between requests
    
    print("\nTesting grouped clips (2-3 sentences)...")
    # Test groups of 2 and 3 sentences
    for group_size in [2, 3]:
        for i in range(0, len(TEST_SENTENCES), group_size):
            group = TEST_SENTENCES[i:i+group_size]
            if len(group) < group_size:
                continue
            print(f"  Group of {len(group)}: {[s[:20] for s in group]}...")
            result = await test_grouped_clips(group)
            results["grouped_clips"].append(result)
            status = "✓" if result["success"] else "✗"
            print(f"    {status} {result['latency']:.2f}s {result.get('error_type', '')}")
            await asyncio.sleep(0.5)
    
    return results

def print_summary(results: Dict[str, Any]):
    """Print a summary table."""
    single = results["single_clips"]
    grouped = results["grouped_clips"]
    
    print("\n" + "="*60)
    print("EDGE TTS RELIABILITY MEASUREMENT")
    print("="*60)
    print(f"Timestamp: {results['timestamp']}")
    print(f"edge-tts version: {results['edge_tts_version']}")
    print(f"Voice: {results['voice']}")
    print()
    
    # Single clips summary
    total_single = len(single)
    success_single = sum(1 for r in single if r["success"])
    print(f"SINGLE CLIPS: {success_single}/{total_single} success ({success_single/total_single*100:.1f}%)")
    if success_single > 0:
        avg_latency = sum(r["latency"] for r in single if r["success"]) / success_single
        print(f"  Avg latency: {avg_latency:.2f}s")
    # Error breakdown
    errors = {}
    for r in single:
        if not r["success"]:
            errors[r["error_type"]] = errors.get(r["error_type"], 0) + 1
    if errors:
        print("  Errors:")
        for etype, count in errors.items():
            print(f"    {etype}: {count}")
    
    print()
    
    # Grouped clips summary
    total_grouped = len(grouped)
    success_grouped = sum(1 for r in grouped if r["success"])
    print(f"GROUPED CLIPS: {success_grouped}/{total_grouped} success ({success_grouped/total_grouped*100:.1f}%)")
    if success_grouped > 0:
        avg_latency = sum(r["latency"] for r in grouped if r["success"]) / success_grouped
        print(f"  Avg latency: {avg_latency:.2f}s")
    errors = {}
    for r in grouped:
        if not r["success"]:
            errors[r["error_type"]] = errors.get(r["error_type"], 0) + 1
    if errors:
        print("  Errors:")
        for etype, count in errors.items():
            print(f"    {etype}: {count}")

if __name__ == "__main__":
    results = asyncio.run(run_measurements())
    print_summary(results)
    
    # Save results
    with open("voice_measurement_results.json", "w") as f:
        json.dump(results, f, indent=2)
    print("\nResults saved to voice_measurement_results.json")
    
    # Exit with error code if any failures
    failed = sum(1 for r in results["single_clips"] if not r["success"])
    failed += sum(1 for r in results["grouped_clips"] if not r["success"])
    sys.exit(1 if failed > 0 else 0)