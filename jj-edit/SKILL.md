---
name: jj-edit
description: Bikin video "jj edit" ala CapCut template 9:16 your photo — foto ditempel di frame putih rounded, background blur dari foto yang sama, ganti foto ngikutin beat lagu, plus flash/zoom-punch/glitch/RGB-split di drop. Gunakan saat user minta jj edit, photo edit beat-sync, slideshow foto ke lagu, atau video vertikal estetik dari kumpulan foto + 1 lagu.
---

# jj-edit (beat-synced photo edit)

Output: 1 video MP4 vertikal (default 720x1280) yang **sinkron sama lagu** — intro slow,
drop = foto ganti tiap beat + efek flash/glitch/zoom.

Contoh gaya referensi: template CapCut "9:16 your photo" (foto frame putih, background blur,
caption per foto, cut on-beat).

## Setup

```bash
# Node deps (canvas renderer)
npm install

# Media tools
sudo apt-get install -y ffmpeg          # atau: brew install ffmpeg

# Beat analysis (opsional tapi disarankan — fallback numpy otomatis kalau tidak ada)
pip install --break-system-packages librosa soundfile numpy
# atau: pipx install librosa
```

Butuh: **Node 18+**, **ffmpeg**, **Python 3.9+**.

## Alur

1. User kasih **1 lagu** + **folder/gambar** (boleh 1–50 foto).
2. Agent jalankan `scripts/make.js`:
   - ffmpeg ekstrak audio → `scripts/beat.py` deteksi BPM + beat + section (intro/drop).
   - `lib/timeline.js` susun segmen: intro 2 beat/foto, drop 1 beat/foto.
   - `lib/render.js` render tiap frame ke canvas → pipe ke ffmpeg (H.264 + AAC).
3. Hasil → `output/jj-edit-<timestamp>.mp4`.
4. Agent kasih path + ringkasan (BPM, durasi, jumlah foto, drop time).

## Pakai (CLI)

```bash
# Paling simpel: folder foto + lagu
node scripts/make.js --audio song.mp3 --images ./photos --out output/hasil.mp4

# Dengan username/label + caption per foto
node scripts/make.js --audio song.mp3 --images ./photos \
  --label "@nynzz" --captions captions.txt --out output/hasil.mp4

# Pilih durasi, fps, ukuran, kualitas
node scripts/make.js --audio song.mp3 --images ./photos \
  --duration 20 --fps 30 --size 720x1280 --crf 20 --out output/hasil.mp4

# Foto spesifik (comma-separated)
node scripts/make.js --audio song.mp3 --images a.jpg,b.jpg,c.jpg --out output/hasil.mp4
```

| Flag | Fungsi |
|---|---|
| `--audio` | lagu (mp3/wav/m4a/mp4) — **wajib** |
| `--images` | folder **atau** daftar file dipisah koma |
| `--out` | path output (default `output/jj-edit-<ts>.mp4`) |
| `--label` | teks label bawah (mis. `@nynzz`) |
| `--captions` | file teks, 1 baris = 1 caption foto (di-cycle) |
| `--duration` | potong durasi render (detik) |
| `--fps` | default 30 |
| `--size` | `720x1280` / `1080x1920` / `1080x1080` |
| `--crf` | kualitas H.264 (kecil = bagus, default 20) |
| `--json` | simpan timeline segmen ke JSON |
| `--keep-temp` | simpan file kerja (wav/beat.json) |

## Analisis video referensi

Buat "bedah" video jj orang lain: BPM, intro vs drop, scene-cut, section energy.

```bash
node scripts/make.js --analyze reference.mp4
node scripts/make.js --analyze "https://.../video.mp4" --json report.json
```

Output: `bpm`, `introEnd` (mulai drop), `beats`, `sections`, `cuts` (scene cut per detik).

## Theme (theme.json)

| Bagian | Fungsi |
|---|---|
| `output.size/fps` | resolusi & fps default |
| `duration.max` | batas durasi render |
| `analysis.bpmMin/bpmMax` | rentang BPM deteksi |
| `beat.introBeatsPerShot` | jumlah beat per foto saat intro (default 2) |
| `beat.dropBeatsPerShot` | jumlah beat per foto saat drop (default 1) |
| `beat.flash/zoomPunch/glitch/shake/spin` | intensitas efek on-beat |
| `beat.grayscaleChance` | peluang flash grayscale di drop |
| `layout.insetWidth/insetMaxHeight/insetY` | ukuran & posisi frame foto |
| `style.borderColor/radius/border` | frame putih rounded |
| `style.labelSize/labelY/labelBg` | caption |
| `background.bgZoom/bgDark` | background blur dari foto |
| `encode.crf/audioBitrate` | kualitas output |

## Struktur

```
jj-edit/
├── SKILL.md
├── README.md
├── theme.json
├── theme.json.example
├── package.json
├── requirements.txt
├── lib/
│   ├── timeline.js   # beat → segmen foto (intro vs drop)
│   ├── render.js     # canvas frame renderer + ffmpeg pipe
│   ├── effects.js    # frame putih, blur bg, flash, glitch, RGB-split, grain
│   └── audio.js      # ffmpeg + beat.py wrapper
└── scripts/
    ├── make.js       # CLI utama (render + analyze)
    └── beat.py       # BPM/beat/onset/section (librosa, fallback numpy)
```

## Logika beat (penting)

- **Intro** (energy low) → 2 beat/foto, efek halus (Ken Burns zoom).
- **Drop** (energy high) → 1 beat/foto, flash putih + zoom punch + glitch + RGB split + shake.
- **Cut** terjadi tepat di beat, bukan fixed detik → selalu nyambung sama lagu.
- Beat grid dari `librosa.beat.beat_track`; kalau librosa tidak ada → numpy spectral-flux.

## Contoh prompt ke agent

```
Pakai skill jj-edit.
Lagu: ./lagu.mp3
Foto: ./foto/
Label: @nynzz
Bikin 20 detik, 720x1280, ganti foto tiap beat pas drop.
```
