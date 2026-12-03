# 🛠️ Antigravity Skill

Repo pribadi berisi kumpulan **skill AI** untuk bikin konten, klip, dan video otomatis
lewat agent AI: **Antigravity**, **Claude Code**, **Claude Desktop**, atau agent lain
yang bisa membaca file `SKILL.md`.

Project ini lahir dari gaya visual *background* (gelap-neon, halo, lens-art) dan
kini dikembangkan sebagai **Antigravity Skill** — koleksi skill AI untuk bikin
konten otomatis (video lirik, cover art, pemisah stem, dan seterusnya).

---

## Cara pakai (paling gampang)

1. Clone repo ini ke folder kerja agent kamu:
   ```bash
   git clone https://github.com/nynzz/Antigravity-skill.git
   cd Antigravity-skill
   ```
2. Taruh skill di folder kerja agent (contoh Antigravity):
   ```bash
   cp -r <skill> <folder-proyek>/.agent/skills/
   ```
3. Mintai agent:
   ```
   Pakai skill vscode-lyric-video.
   Lagu: lagu.mp3 (opsional lirik.txt)
   Bikin preview dulu, kalau oke render detik 0 sampai 45.
   ```
4. Agent ikuti `SKILL.md` → transkripsi → render → output `master.mp4` + `TIKTOK_HD_60FPS.mp4`.

## Gaya visual yang dipakai skill ini
- Latar gelap (neon), cincin halo, kamera zoom ekstrem mengikuti kursor.
- Lirik diketik per karakter, pas suara; tiap kata jadi kode berwarna.
- Depth of field (baris aktif tajam, baris lain blur), layar melengkung, bloom.
- Popup autocomplete, efek error merah, zoom denyut.

---

Cara pakai (paling gampang) 2
1. Download Zip/Saling Link repo ku dan suruh Ai buat masukin skill nya ke dia
2. Prompt untuk bikin vidio nya :
   ```bash
   Pakai skill vscode-lyric-video.
   Lagu: Multo (Cup of Joe), file: multo.mp3
   Lirik: lirik.txt (bahasa Tagalog, 1 baris lirik per baris)
   Referensi gaya: (Vidio Reff yg kalian dapat di tiktok yt dll)

   Langkah:
   1. Kalau belum, jalankan npm install dan pip install faster-whisper di folder skill. Kalau butuh Node/FFmpeg/Python, instal aja.
   2. Ekstrak frame dari video referensi, pelajari, lalu sesuaikan theme.json supaya mirip (latar hitam, zoom ekstrem ke baris aktif, blur baris lain, warna kata, kelengkungan, goyangan kamera). Set title "Multo".
   3. Jalankan preview dulu:
   node scripts/make.js --audio multo.mp3 --lyrics lirik.txt --lang tl --title "Multo" --preview
   Tunjukin hasilnya ke aku dan bandingin dengan referensi, perbaiki kalau beda.
   4. Kalau aku setuju, render penuh bagian detik 0 sampai 45:
   node scripts/make.js --audio multo.mp3 --lyrics lirik.txt --lang tl --title "Multo" --start 0 --end 45
   Kasih tahu estimasi waktu render sebelum mulai, dan jangan berhenti di tengah.
   5. Kalau timing lirik meleset, cek output/timeline.json, benerin, lalu render ulang tanpa --retranscribe.
   6. Kasih tahu path file TIKTOK_HD_60FPS.mp4 di akhir.
   ```

## jj-edit (photo beat-sync)

Template "9:16 your photo" ala CapCut: foto di frame putih rounded, background blur,
caption per foto, dan **ganti foto ngikutin beat lagu** (intro slow, drop = 1 beat/foto
+ flash/zoom-punch/glitch).

```bash
cd jj-edit
npm install
sudo apt-get install -y ffmpeg
pip install --break-system-packages librosa soundfile numpy   # opsional, disarankan

node scripts/make.js --audio lagu.mp3 --images ./photos --label "@nynzz" --out output/hasil.mp4
```

Prompt ke agent:

```
Pakai skill jj-edit.
Lagu: lagu.mp3
Foto: ./foto/
Label: @nynzz
Bikin 20 detik, 720x1280, ganti foto tiap beat pas drop.
```

## Daftar skill

| Skill | Tujuan | Status |
|---|---|---|
| `vscode-lyric-video` | Video lirik "coding VS Code 3D" | ✅ aktif |
| `scraping` | Scraper modular: YouTube, Spotify, TikTok, Twitter/X, Instagram, generic + resolve/file (MediaFire) + download yt-dlp | ✅ aktif |
| `jj-edit` | Video "jj edit" beat-sync: foto frame putih + background blur, ganti foto tiap beat pas drop | ✅ aktif |
| `skill-template` | Template bikin skill baru | ✅ aktif |
| `cover-art` | Cover/poster/foto neon+halo | ✅ aktif |
| `audio-split` | Pisah lagu jadi stem | ✅ aktif |

---

## Template: bikin skill baru

1. Salin `skill-template/` → `<nama-skill>/`.
2. Ganti `name` + `description` di `SKILL.md`.
3. Edit `theme.json`: `title`, `colors`, `params`, `output`.
4. Tulis render di `scripts/` (Node/Python/FFmpeg API).
5. Tambah baris ke daftar di README ini.

### SKILL.md (struktur wajib)

```markdown
---
name: <nama-skill>
description: <1-2 kalimat>. Pakai skill ini kalau user menyebut <kata kunci>.
---

# <Judul Skill>

## Setup
## Alur
## Output
```

### theme.json

```json
{
  "title": "Skill nama",
  "colors": { "bg": "#000000", "text": "#d4d4d4", "accent": "#ff3d77" },
  "params": { "speed": 1.0, "zoom": 1.0 },
  "output": { "format": "mp4", "vertical": true, "fps": 120 }
}
```

### Cara pakai agent baru

Minta agent:
```
Pakai skill <nama>.
Input: <file> / <prompt>.
Bikin preview dulu, kalau oke render penuh.
```

---

## Tips & Conventions

- **Preview dulu** — render 12–30 detik low-res sebelum full.
- **Sesuaikan `theme.json`** — semua gaya (warna, zoom, blur, kamera) ada di sana.
- **Lirik/video yang dilindungi** — pakai file yang punya hak / lisensi jelas.
- **Commit kecil** — per skill; `SKILL.md` berubah bersama konten utama.

## Lisensi

Pilih sendiri sebelum dipublikasikan (contoh: MIT). Tambahkan file `LICENSE`.

## Catatan

- Repo ini sekarang bernama **Antigravity Skill**.
- Kontak: buka Issue/PR kalau nemu bug atau mau sinkronisasi gaya antar skill.
