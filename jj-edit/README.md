# jj-edit

Beat-synced **"9:16 your photo"** video generator — gaya template CapCut *jj edit*.

Foto ditempel di frame putih rounded, background blur dari foto yang sama, caption per foto,
dan pergantian foto **ngikutin beat lagu**: intro slow, drop = ganti foto tiap beat +
flash / zoom-punch / glitch / RGB-split / shake.

```
node scripts/make.js --audio song.mp3 --images ./photos --label "@nynzz" --out output/hasil.mp4
```

## Kenapa hasilnya "nyambung" sama lagu

1. **Analisis audio** (`scripts/beat.py`) → BPM, beat times, downbeat, onset, section energy.
2. **Timeline** (`lib/timeline.js`) → bagi durasi jadi segmen foto:
   - intro (energy rendah) = 2 beat per foto
   - drop (energy tinggi) = **1 beat per foto**
   - cut selalu jatuh tepat di beat
3. **Render** (`lib/render.js`) → tiap frame digambar ke canvas lalu di-pipe ke ffmpeg.
   Efek di-trigger dari `sinceBeat` (jarak ke beat terakhir), jadi flash/punch selalu on-beat.

## Install

```bash
npm install
sudo apt-get install -y ffmpeg

# opsional (disarankan) — beat detection akurat
pip install --break-system-packages librosa soundfile numpy
```

Tanpa librosa, skill tetap jalan pakai detektor numpy bawaan (`spectral flux + autocorrelation`).

## Quick start

```bash
# 1. taruh foto di ./photos (jpg/png/webp)
# 2. render
node scripts/make.js --audio lagu.mp3 --images ./photos --out output/hasil.mp4

# dengan caption per foto (1 baris = 1 foto, di-cycle)
printf 'Jerapah\nHangat\nMalam\nSunyi\n' > captions.txt
node scripts/make.js --audio lagu.mp3 --images ./photos --captions captions.txt --label "@nynzz"
```

## CLI

| Flag | Default | Fungsi |
|---|---|---|
| `--audio` | — | lagu (wajib) |
| `--images` | — | folder atau `a.jpg,b.jpg,...` (wajib) |
| `--out` | `output/jj-edit-<ts>.mp4` | output |
| `--label` | theme | label bawah |
| `--captions` | — | file caption (1 baris/foto) |
| `--duration` | durasi lagu | potong render |
| `--fps` | 30 | frame rate |
| `--size` | `720x1280` | `WxH` |
| `--crf` | 20 | kualitas H.264 |
| `--json` | — | simpan timeline |
| `--keep-temp` | off | simpan wav/beat.json |
| `--analyze` | — | bedah video/audio referensi |
| `--theme` | `theme.json` | config |

## Bedah referensi

```bash
node scripts/make.js --analyze reference.mp4
node scripts/make.js --analyze "https://api.example.com/video.mp4" --json report.json
```

Contoh hasil (video referensi 15.4s):

```
bpm       : 143.55
introEnd  : 7.5s  (drop)
scene cuts: 23  (0.91/s)
sections  : low[0-7.5] high[7.5-14] low[14-15]
```

## Struktur

```
jj-edit/
├── SKILL.md
├── README.md
├── theme.json            # config aktif
├── theme.json.example    # template config
├── package.json
├── requirements.txt
├── lib/
│   ├── timeline.js
│   ├── render.js
│   ├── effects.js
│   └── audio.js
└── scripts/
    ├── make.js
    └── beat.py
```

## Tips

- **Foto sedikit?** Timeline otomatis cycle (`imgIndex % imageCount`).
- **Mau lebih kalem?** Naikkan `beat.introBeatsPerShot` atau turunkan `beat.glitch`.
- **Mau cut tiap 2 beat di drop?** Set `beat.dropBeatsPerShot: 2`.
- **Render 1080x1920 lebih lama** (~2–3x). Test dulu di 540x960.
- **Video referensi vertikal 9:16** → pakai `--size 1080x1920`.
