# 🛠️ Koleksi Skill AI

Repo pribadi berisi **skill AI** untuk bikin konten, klip, dan video otomatis lewat
agent AI: **Antigravity**, **Claude Code**, **Claude Desktop**, atau agent lain
yang bisa membaca file `SKILL.md`.

---

## Cara pakai (paling gampang)

1. Clone repo ini ke folder kerja agent kamu:
   ```bash
   git clone https://github.com/SeLeCe-dev/Antigravity-skiil.git
   cd Antigravity-skiil
   ```
2. Taruh skill di folder yang ditentukan agent (contoh untuk Antigravity):
   ```bash
   cp -r <skill> <folder-proyek>/.agent/skills/
   ```
3. Mintai agent:
   ```
   Pakai skill vscode-lyric-video.
   Lagu: lagu.mp3 (dan lirik.txt opsional)
   Bikin preview dulu, kalau oke render detik 0 sampai 45.
   ```
4. Agent akan ikuti `SKILL.md` → transkripsi (faster-whisper) → render (Node+FFmpeg)
   → output `master.mp4` + `TIKTOK_HD_60FPS.mp4`.

---

## Daftar skill

| Skill | Tujuan | Status |
|---|---|---|
| `vscode-lyric-video` | Video lirik "coding VS Code 3D" | ✅ aktif |
| `skill-template` | Template bikin skill baru | ✅ aktif |
| `cover-art` | Cover/poster/foto neon+halo (preview+master) | ✅ aktif |
| `audio-split` | Pisah lagu jadi stem (vokal/bass/drums) | ✅ aktif |

---

## Template: bikin skill baru

1. Salin folder `skill-template` → `<nama-skill>/`.
2. Ganti `name` + `description` di SKILL.md.
3. Edit `theme.json`: `title`, `colors`, `params`, `output`.
4. Tulis render/generate di `scripts/`.
5. Tambah baris ke daftar di README ini.

### Formulir SKILL.md (ingat)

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

Semua skill ini bersifat **modular**: agent bisa mengambil satu skill tanpa
menumpuk dependensi dari skill lain.

---

## Tips & Conventions

- **Kirim preview dulu** — selalu render 12-30 detik low-res sebelum full.
- **Sesuaikan `theme.json`** — semua gaya (warna, zoom, blur, kamera) ada di sana.
- **Lirik/video yang dilindungi** — pakai file yang punya hak / lisensi jelas.
- **Commit kecil** — per skill, `SKILL.md` berubah bersama konten utama.

## Lisensi

Pilih sendiri sebelum dipublikasikan (contoh: MIT). Tambahkan file `LICENSE`.

## Catatan

- Repo ini berisi *skill tools*, bukan aplikasi publish-ready.
- Kontak: buka Issue/PR jika nemu bug atau mau sinkronisasi gaya antar skill.
