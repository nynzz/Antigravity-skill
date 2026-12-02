---
name: skill-template
description: Template dasar buat bikin skill AI baru. Salin folder ini, ganti name + description + theme.json, baru isi lib/. Dipakai agent kalau user menyebut "skill baru" atau "skill apa ada di repo".
---

# Skill Template

Template ini adalah kerangka baku skill AI di repo ini. Setiap skill baru harus
berasal dari salinan folder ini, bukan file kosong.

## Setup (10 menit)
1. Salin folder `skill-template` → `<nama-skill>/`.
2. Ganti `name` dan `description` di bagian atas SKILL.md.
3. Edit `theme.json`: `title`, `colors`, `params`, `output`.
4. Tulis render/generate-nya di `scripts/` (Node/Python).
5. Tambah baris skill ke README root.

## Alur yang dipakai semua skill
1. Agent terima input (prompt, file, URL, atau lagu).
2. Script dibaca → transform → tulis hasil ke `output/`.
3. Agent kasih tahu user hasil & lokasi file, dan tawaran preview dulu.

## Output standar
| File | Isi | Kapan dipakai |
|---|---|---|
| `output/master.[ext]` | Hasil utama | setelah oke |
| `output/preview.[ext]` | Ringan/cukup 30 detik | sebelum render penuh |

## Troubleshooting
- **Agent tidak paham kapan skill dipakai** → update `description` (harus mencakup
  kata kunci yang digunakan user).
- **Ganti `name` tapi lupa `description`** → agent bingung skill mana yang cocok.
- **Render gagal** → baca `node scripts/make.js --help` (atau script setara) dahulu.
