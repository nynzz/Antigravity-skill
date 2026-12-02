---
name: vscode-lyric-video
description: Bikin video lirik typography "coding VS Code 3D" (gaya tren About You / Multo) otomatis dari lagu. Latar hitam, kamera zoom ekstrem mengikuti kursor, lirik diketik pas dengan suara penyanyi sebagai kode berwarna-warni, baris lain blur (depth of field), layar melengkung, popup autocomplete, efek error merah. Output vertikal 1080x1920 dan versi TikTok 60fps. Pakai skill ini setiap kali user menyebut video lirik, lyric video, typography VS Code, lirik coding, lirik 3D, tren lirik TikTok, atau mengirim lagu (MP3/MP4) dan minta dibuatkan video lirik, walau tidak menyebut nama skill.
---

# VS Code Lyric Video

Gaya default (sudah dicocokkan dengan video referensi): latar hitam polos tanpa jendela VS Code; kamera sangat dekat (~9-10 karakter selebar layar), kursor putih tebal di sekitar 74% lebar layar, pita sorot biru gelap di baris aktif; hanya baris aktif yang tajam, baris lain redup + blur; layar sedikit melengkung, miring dan berputar pelan; lirik jadi identifier berwarna dirangkai seperti `semua.sangat.berarti`, `ingin(kau).diSini();`, `if (!takkan.pernah.ada) {`; ada baris pembuka file (`import`, `export async function judul(you: Soul) {`) yang sudah ada sebelum lagu mulai.

Lagu masuk -> transkripsi kata + timestamp -> cocokkan dengan lirik -> render frame demi frame (canvas) -> ffmpeg -> `TIKTOK_HD_60FPS.mp4`.

## Setup (sekali saja, jawab "instal aja" ke user kalau perlu)
1. Pastikan ada: Node.js 18+, Python 3.9+, FFmpeg (`ffmpeg -version`). Kalau belum, instal (Windows: `winget install OpenJS.NodeJS Gyan.FFmpeg Python.Python.3.12`; Mac: `brew install node ffmpeg python`).
2. Di folder skill ini: `npm install` dan `pip install faster-whisper`.
3. Windows: kalau `python` tidak ketemu coba `py`. Skrip sudah mencoba `python3`, `python`, `py` otomatis.

## Alur setiap video baru
1. Minta user: file lagu (MP3, atau MP4 yang ada suaranya). Lirik (txt, 1 baris lirik per baris) itu opsional tapi bikin timing & ejaan lebih akurat. Tanya juga bagian lagu yang dipakai (misal detik 0-45) kalau lagunya panjang.
2. Jalankan PREVIEW dulu (12 detik, 540p, cepat):
   `node scripts/make.js --audio lagu.mp3 --lyrics lirik.txt --title "Judul" --preview`
   Cek hasil `output/preview.mp4` (ambil beberapa frame dengan ffmpeg dan lihat, atau minta user lihat).
3. Kalau sudah oke, render penuh:
   `node scripts/make.js --audio lagu.mp3 --lyrics lirik.txt --title "Judul" --start 0 --end 45`
   - Default master 120fps. Kalau laptop lambat / lagu panjang: tambah `--fps 60`.
   - Estimasi: ~0.1-0.3 detik per frame. Kasih tahu user perkiraan waktunya sebelum mulai, dan jangan stop di tengah.
4. Hasil di folder `output/`: `master.mp4` (1080x1920, fps sesuai pilihan) dan `TIKTOK_HD_60FPS.mp4` (siap upload, tanpa watermark, bitrate tinggi).

Opsi lain: `--lang id|en|auto` (bahasa vokal), `--theme file.json`, `--out folder`, `--retranscribe` (ulang transkripsi).

## Meniru video referensi
Kalau user kasih video contoh (TikTok):
1. `ffmpeg -i ref.mp4 -vf "fps=2,scale=540:-1" ref_frames/f_%03d.jpg` lalu lihat beberapa frame.
2. Catat: warna editor & syntax, kelengkungan layar, seberapa miring/zoom kamera, tingkat blur, seberapa sering efek error muncul, font.
3. Terjemahkan ke `theme.json` (jangan ubah kode kecuali perlu):
   - `colors.*`: `pink/teal/blue/yellow/white/orange` = warna kata lirik, `keyword` = const/if/return, `punct` = titik & kurung, `band` = pita sorot baris aktif, `bg` = latar.
   - `view.chars`: berapa karakter muat selebar layar (makin kecil = makin zoom). `view.cursorX`/`lineY`: posisi kursor di layar (0-1).
   - `camera.yaw/roll/tilt`: besar goyangan & kemiringan. `zoomBase/zoomGain`: jarak & dorongan zoom. `pulse`: denyut zoom mengikuti volume. `kick`: sentakan tiap baris baru.
   - `curve.radius`: makin kecil makin melengkung (1000 ekstrem, 2400 hampir datar).
   - `blur.strength` (0-1), `blur.downscale` (makin besar makin buram), `blur.bloom` (cahaya lembut).
   - `terminal`: true untuk menampilkan panel terminal/error di bawah layar. `errorWords` + `errorCooldown`: kata lirik pemicu squiggle merah + flash + shake.
   - `fontPath`: path .ttf monospace (Fira Code / JetBrains Mono / Cascadia) kalau font di referensi beda.
4. Render preview lagi, bandingkan dengan referensi, ulangi 1-3 kali.
Pola baris kode (chain, call, const, if, return, await) ada di `lib/rows.js` (`KINDS` dan `partsFor`).

## Cara kerja singkat (kalau perlu debug)
- `scripts/transcribe.py`: faster-whisper -> `output/words.json`. Vokal tertutup musik? jalankan `demucs --two-stems=vocals lagu.mp3` dan transkripsi file vokalnya.
- `lib/align.js`: cocokkan lirik user dengan kata Whisper (edit-distance), sisanya diinterpolasi -> `output/timeline.json`. Boleh dikoreksi manual lalu render ulang (jangan pakai `--retranscribe`).
- `lib/rows.js`: tiap lirik jadi baris kode berwarna; waktu ketik per karakter mengikuti timestamp kata; deteksi kata error & baris hook (lirik berulang -> muncul di terminal kalau `terminal: true`).
- `lib/render.js`: kamera virtual mengikuti kursor, gambar editor di canvas, lengkungkan jadi silinder, depth of field + bloom + vignette, kirim JPEG ke ffmpeg.

## Troubleshooting
- `Cannot find module '@napi-rs/canvas'` -> jalankan `npm install` di folder skill.
- Teks kepotong / terlalu kecil -> ada baris lirik sangat panjang; pecah jadi 2 baris di file lirik.
- Lirik telat/cepat dibanding suara -> cek `output/timeline.json`, perbaiki lirik/ejaan di file lirik, jalankan ulang tanpa `--retranscribe`.
- Render terlalu lama -> `--fps 60`, atau potong dengan `--start/--end`.
- Font beda di Mac/Windows -> set `fontPath` ke satu file .ttf supaya konsisten.
