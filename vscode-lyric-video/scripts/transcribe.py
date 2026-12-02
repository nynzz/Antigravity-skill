#!/usr/bin/env python3
"""Transkripsi lagu -> words.json (kata + timestamp) pakai faster-whisper.
Pakai: python transcribe.py audio.mp3 words.json [kode_bahasa]
Tips: kalau vokal ketimpa musik, pisahkan dulu: demucs --two-stems=vocals audio.mp3
"""
import sys, json
from faster_whisper import WhisperModel

audio, out = sys.argv[1], sys.argv[2]
lang = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "auto" else None
model = WhisperModel("small", device="cpu", compute_type="int8")
segments, _ = model.transcribe(audio, word_timestamps=True, language=lang, vad_filter=False)
words = []
for seg in segments:
    for w in (seg.words or []):
        t = w.word.strip()
        if t:
            words.append({"w": t, "s": round(w.start, 3), "e": round(w.end, 3)})
with open(out, "w", encoding="utf-8") as f:
    json.dump(words, f, ensure_ascii=False)
print(f"[transcribe] {len(words)} kata -> {out}")
