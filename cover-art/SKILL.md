---
name: cover-art
description: Buat & perpanjang cover art / poster dengan gaya neon+halo, dari prompt atau gambar referensi. Gunakan skill ini saat user minta cover art, poster, thumbnail, atau desain dengan vibe gelap-neon/cd-art.
---

# Cover Art (neon + halo)

Output: poster/mockup vertikal 1080x1920 + versi desain teks (contoh: "Antigravity").

## Setup
1. `npm install` (bengkak: @napi-rs/canvas + sharp) — jalankan di folder skill.
2. Pastikan Node 18+.

## Alur
1. Input: prompt + gaya (default: dark neon, halo, glitch).
2. Script renderkan desain → `output/master.png` + `output/preview.png`.
3. Agent ringkas hasil → tawarkan render versi 4K/landscape jika perlu.

## Output standar
| File | Isi |
|---|---|
| `output/master.png` | Poster final 1080x1920 |
| `output/preview.png` | Preview 540x960 (gratis) |

## Theme (theme.json)
| Bagian | Fungsi |
|---|---|
| `colors.text/accent/bg/glow` | warna teks, aksen, background, glow |
| `layout` : `chars`/ `centerX`/`centerY` | posisi elemen |
| `effect` : `glitch`, `glow`, `halos`, `vignette` | efek visual |
| `oem` / `fontPath` | font (Fira Code / JetBrains Mono) |

## Contoh prompt ke agent
```
Buat cover art untuk judul "ØNE HEART".
Gaya: gelap, neon cyan, halo, glitch positif.
Output preview + master.
```
