---
name: audio-split
description: Pisah audio jadi stem (vokal, bass, drums, other) pakai Demucs. Gunakan saat user minta pisah lagu, remove vokal, ekstrak bass/drums, atau cipta versi instrumental.
---

# Audio Split (Demucs)

Output: file audio terpisah (vocals.wav, bass.wav, drums.wav, other.wav).

## Setup
1. Python 3.9+, ffmpeg, demucs:
   ```bash
   pip install demucs
   ```
2. Pastikan `demucs --help` jalan.

## Alur
1. Input lagu (mp3/mp4).
2. `demucs --two-stems=vocals` atau split penuh.
3. Copy hasil → `output/<stem>.wav`.
4. Agent ringkas + tawarkan potong bagian tertentu.

## Output standar
| File | Isi |
|---|---|
| `vocals.wav` | Vokal |
| `bass.wav` | Bass |
| `drums.wav` | Drum |
| `other.wav` | Sisanya |

## Konfigurasi (theme.json)
| Bagian | Fungsi |
|---|---|
| `model` | ukuran model (ds, hu, mdx) |
| `device` | cuda/cpu |
| `opts` | opsi demucs tambahan |
| `speed` | indikator lama render |

## Contoh prompt ke agent
```
Pisah lagu: lagu.mp3. Ambil vokal + instrumental.
Render preview dulu.
```
