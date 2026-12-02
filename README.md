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
   git clone https://github.com/SeLeCe-dev/Antigravity-skill.git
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

## Daftar skill

| Skill | Tujuan | Status |
|---|---|---|
| `vscode-lyric-video` | Video lirik "coding VS Code 3D" | ✅ aktif |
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
