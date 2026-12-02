# vscode-lyric-video

Skill AI untuk bikin video lirik **"coding VS Code 3D"** (tren typography ala *About You* / *Multo*) secara otomatis. Kirim lagu ke AI, videonya jadi sendiri. Nggak perlu bisa coding, nggak perlu After Effects.

Dibuat untuk **Antigravity** (Google), tapi juga jalan di **Claude Code / Claude Desktop** atau agent lain yang bisa baca `SKILL.md`.

## Hasilnya seperti apa

- Latar hitam, kamera zoom ekstrem yang mengikuti kursor
- Lirik diketik per karakter, pas dengan suara penyanyi
- Tiap kata lirik jadi kode berwarna, misalnya `ingin(kau).diSini();`, `semua.sangat.berarti`
- Hanya baris aktif yang tajam, baris lain redup dan blur (depth of field)
- Layar melengkung, miring, dan bergerak sinematik, plus bloom dan vignette
- Popup autocomplete, efek error merah (squiggle, flash, shake) saat ketemu kata sedih
- Zoom berdenyut mengikuti volume lagu
- Output vertikal **1080x1920** (master 120fps) dan versi **TikTok HD 60fps**, tanpa watermark

## Syarat

| Kebutuhan | Keterangan |
|---|---|
| Laptop / PC | Windows, Mac, atau Linux. Tidak bisa di HP |
| Agent AI | Antigravity, Claude Code, atau Claude Desktop |
| [Node.js](https://nodejs.org) 18+ | Untuk renderer |
| [Python](https://python.org) 3.9+ | Untuk transkripsi (faster-whisper) |
| [FFmpeg](https://ffmpeg.org) | Untuk audio dan encode video |
| Internet | Hanya untuk instalasi pertama dan download model Whisper |

## Instalasi

1. Clone atau download repo ini ke folder skill agent kamu. Untuk Antigravity biasanya:

   ```
   <folder-proyek>/.agent/skills/vscode-lyric-video/
   ```

2. Install dependensi:

   ```bash
   cd vscode-lyric-video
   npm install
   pip install faster-whisper
   ```

   Atau cukup bilang ke AI: *"Pasang dependensi skill vscode-lyric-video."*

3. Cek `ffmpeg -version` dan `node -v` jalan di terminal.

## Cara pakai lewat AI (paling gampang)

Taruh lagu (MP3 atau MP4 yang ada suaranya) dan, kalau ada, `lirik.txt` (satu baris lirik per baris) di folder kerja, lalu ketik ke AI:

```
Pakai skill vscode-lyric-video.
Lagu: lagu.mp3, lirik: lirik.txt, judul "Judul Lagu".
Bikin preview dulu, kalau oke render bagian detik 0 sampai 45.
```

### Meniru gaya video referensi

Taruh video contoh di folder kerja, lalu:

```
Ini video referensi. Pelajari dan tiru gayanya.
```

AI akan mengekstrak frame dengan ffmpeg dan menyesuaikan `theme.json` (warna, zoom, kelengkungan, blur, kamera).

## Cara pakai lewat terminal

```bash
# preview cepat (12 detik, 540p, 30fps)
node scripts/make.js --audio lagu.mp3 --lyrics lirik.txt --title "Judul" --preview

# render penuh bagian detik 0-45
node scripts/make.js --audio lagu.mp3 --lyrics lirik.txt --title "Judul" --start 0 --end 45
```

Hasil ada di folder `output/`:

| File | Isi |
|---|---|
| `master.mp4` | 1080x1920, 120fps (atau sesuai `--fps`) |
| `TIKTOK_HD_60FPS.mp4` | Siap upload ke TikTok |
| `words.json` | Kata + timestamp dari Whisper |
| `timeline.json` | Lirik yang sudah dicocokkan dengan timestamp (boleh diedit manual) |

### Opsi

| Opsi | Fungsi |
|---|---|
| `--audio` | File lagu (wajib) |
| `--lyrics` | File lirik `.txt`, 1 baris per baris (opsional, tapi bikin timing dan ejaan lebih akurat) |
| `--lang` | Bahasa vokal: `id`, `en`, `tl`, dst, atau `auto` (default) |
| `--title` | Judul lagu (jadi nama fungsi di kode) |
| `--start` / `--end` | Potong bagian lagu, dalam detik |
| `--fps` | Default `120`. Pakai `60` kalau laptop lambat |
| `--preview` | Render 12 detik resolusi rendah untuk cek gaya |
| `--theme` | Path `theme.json` lain |
| `--out` | Folder output (default `output`) |
| `--retranscribe` | Ulangi transkripsi Whisper |

Estimasi waktu render sekitar 0.1 sampai 0.3 detik per frame. Klip 45 detik di 120fps itu 5.400 frame, jadi bisa belasan menit sampai puluhan menit tergantung laptop.

## Kustomisasi (`theme.json`)

| Bagian | Fungsi |
|---|---|
| `colors.*` | Warna kata lirik (`pink`, `teal`, `blue`, `yellow`, `white`, `orange`), `keyword`, `punct`, pita sorot `band`, latar `bg` |
| `view.chars` | Jumlah karakter yang muat selebar layar (makin kecil, makin zoom) |
| `view.cursorX` / `view.lineY` | Posisi kursor di layar (0 sampai 1) |
| `camera.*` | Goyangan yaw/roll/tilt, zoom, denyut volume, sentakan tiap baris |
| `curve.radius` | Kelengkungan layar (1000 ekstrem, 2400 hampir datar) |
| `blur.*` | Kekuatan blur, besar blur, bloom |
| `terminal` | `true` untuk menampilkan panel terminal/error di bawah layar |
| `errorWords`, `errorCooldown` | Kata pemicu efek error dan jeda minimalnya |
| `fontPath` | Path font `.ttf` monospace sendiri (Fira Code, JetBrains Mono, dll) |

Pola baris kode (`chain`, `call`, `const`, `if`, `return`, `await`) bisa diubah di `lib/rows.js`.

## Struktur

```
vscode-lyric-video/
├── SKILL.md              # instruksi untuk agent AI
├── theme.json            # semua pengaturan gaya
├── package.json
├── scripts/
│   ├── make.js           # orkestrator: transkripsi -> align -> render -> export TikTok
│   └── transcribe.py     # faster-whisper -> words.json
└── lib/
    ├── align.js          # cocokkan lirik dengan timestamp kata
    ├── rows.js           # lirik -> baris kode + waktu ketik per karakter
    └── render.js         # kamera, layar melengkung, blur, encode via ffmpeg
```

## Troubleshooting

- **`Cannot find module '@napi-rs/canvas'`**: jalankan `npm install` di folder skill.
- **Transkripsi gagal**: pastikan `pip install faster-whisper` sukses. Di Windows coba `py` kalau `python` tidak ketemu.
- **Lirik meleset dari suara**: cek ejaan di file lirik, lihat `output/timeline.json`, perbaiki, lalu jalankan ulang tanpa `--retranscribe`. Kalau vokal tertutup musik, pisahkan dulu dengan `demucs --two-stems=vocals lagu.mp3`.
- **Render terlalu lama**: pakai `--fps 60` dan potong klip dengan `--start` / `--end`.
- **Font beda antar OS**: set `fontPath` ke satu file `.ttf` supaya konsisten.

## Catatan

- Proyek ini independen, bukan salinan atau turunan dari skill berbayar mana pun.
- Pakai lagu dan lirik yang kamu punya hak untuk memakainya. Lirik lagu umumnya dilindungi hak cipta, dan platform bisa menurunkan video yang melanggar.
- Kalau nemu bug atau gaya yang kurang mirip referensi, buka Issue atau Pull Request.

## Lisensi

Pilih sendiri sebelum dipublikasikan (misalnya MIT) dan tambahkan file `LICENSE`.
