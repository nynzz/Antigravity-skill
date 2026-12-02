# 🛠️ Koleksi Skill AI

Repo pribadi berisi **skill AI** untuk bikin konten, klip, dan video otomatis lewat
agent AI: **Antigravity**, **Claude Code**, **Claude Desktop**, atau agent lain
yang bisa membaca file `SKILL.md`.

Skill pertama: `vscode-lyric-video` (video lirik gaya "coding VS Code 3D").

---

## Cara pakai (paling gampang)

1. Clone repo ini ke folder kerja agent kamu:
   ```bash
   git clone https://github.com/SeLeCe-dev/Antigravity-skiil.git
   cd Antigravity-skiil
   ```
2. Taruh skill di folder yang ditentukan agent (contoh untuk Antigravity):
   ```bash
   cp -r vscode-lyric-video <folder-proyek>/.agent/skills/
   ```
3. Mintai agent:
   ```
   Pakai skill vscode-lyric-video.
   Lagu: lagu.mp3 (dan lirik.txt opsional)
   Bikin preview dulu, kalau oke render detik 0 sampai 45.
   ```
4. Agent akan ikuti alur di `SKILL.md` → transkripsi (faster-whisper) → render
   (Node + ffmpeg) → output `master.mp4` + `TIKTOK_HD_60FPS.mp4`.

## Luar dari repo ini

> *"skill background"* — project skill AI dengan fokus **vibe/estetika** (dark neon,
> glow, halo, lens-art) yang sering dipakai untuk cover, thumbnail, background, dan
> konten YouTube/Shorts, selain konten lirik.

Fokus utama bukan "baca dokumen", tapi **render konten bergaya tertentu** dari
input (gambar, audio, teks, skill video).

---

## Daftar skill

| Skill | Tujuan | Status |
|---|---|---|
| `vscode-lyric-video` | Video lirik "coding VS Code 3D" | ✅ ada |
| *(skill baru)* | *(isi nanti)* | 📋 draft |

---

## Template: bikin skill baru

Setiap skill minimal pakai 2 file:

```
<skill-name>/
├── SKILL.md      # instruksi agent (wajib, baca dulu)
└── theme.json    # konfigurasi estetika / parameter
```

### SKILL.md (struktur wajib)

```markdown
---
name: <skill-name>
description: <1 kalimat>. Pakai skill ini kalau user menyebut <kata kunci>.
---

# <Judul Skill>

<1-2 paragraf: apa yang dihasilkan, gaya, outputnya.>

## Setup
1. Prasyarat (Node/Python/FFmpeg/API kunci).
2. `npm install` / `pip install ...`.

## Alur
1. Input diterima.
2. Proses...
3. Output ditulis ke `output/`.

## Output
| File | Isi |
|---|---|
| `master.mp4` | Video utama |
| `preview.mp4` | 30 detik low-res |
```

### theme.json (template kosong)

```json
{
  "title": "Nama Skill",
  "colors": { "bg": "#000000", "text": "#d4d4d4", "accent": "#ff3d77" },
  "params": { "zoom": 1.0, "speed": 1.0, "blur": 0.5 },
  "output": { "format": "mp4", "vertical": true, "fps": 120 }
}
```

### Cara pakai agent baru

Taruh folder skill di workspace, lalu minta agent:
```
Pakai skill <nama>.
Input: <file> / <prompt>.
Bikin preview dulu, kalau oke render penuh.
```

---

## Tips & Conventions

- **Kirim dulu preview** — selalu render 12-30 detik low-res sebelum full.
- **Pakai task/plan** — untuk render panjang, pakai plan + subagent.
- **Sesuaikan `theme.json`** — semua gaya (warna, zoom, blur, kamera) ada di sana.
- **Lirik/video yang dilindungi** — pakai file yang punya hak / lisensi jelas.
- **Commit kecil** — per skill, `SKILL.md` berubah bersama konten utama.

## Lisensi

Pilih sendiri sebelum dipublikasikan (contoh: MIT/MIT + credit). Tambahkan file LICENSE.

## Catatan singkat

- Repo ini berisi *skill tools*, bukan aplikasi publish-ready. Untuk distribusi,
  baca dokumentasi tiap skill.
- Kontak: buka Issue/PR jika nemu bug atau mau sinkronisasi gaya antar skill.
