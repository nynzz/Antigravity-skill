---
name: scraping
description: Scraper modular level dewa untuk YouTube, Spotify, TikTok, Twitter/X, Instagram, dan situs apapun. Gunakan saat butuh metadata, komentar, trending, playlist, caption, download media, dll. Bisa dipakai standalone atau dipanggil skill lain (jj-edit, clip-cutter, auto-caption).
---

# Scraping Engine (Modular, Extensible, Production-Ready)

Output: data terstruktur (JSON/CSV/SQLite) + file media (opsional) di `output/`.

## Setup

```bash
# Node deps
npm install

# Playwright browsers (untuk SPA/JS-heavy)
npx playwright install chromium

# Media download (WAJIB kalau pakai --download / action generic file)
pip install --break-system-packages yt-dlp     # atau: pipx install yt-dlp
sudo apt-get install -y ffmpeg                 # atau brew install ffmpeg

# Python deps opsional (twitter twscrape, instagram instaloader)
pip install -r requirements.txt
```

Butuh: **Node 18+**, **ffmpeg**, **yt-dlp**. Node juga dipakai sebagai JS runtime solver YouTube (`--js-runtimes node`).

> **Catatan yt-dlp 2025+**: YouTube butuh JS runtime + EJS solver. Skill ini otomatis kirim
> `--js-runtimes node --remote-components ejs:github`, jadi download YouTube jalan tanpa setup tambahan
> selama `node` + `ffmpeg` ada di PATH.

## Alur Pakai (via Agent)

```
# Beranda YouTube (feed "video apa aja") + play/download 5 video pertama 720p
Pakai skill scraping.
Target: youtube
Action: home
Params: { limit: 5, download: true, quality: "720p" }

# Scrape YouTube trending + ambil 10 video pertama + download MP4 720p
Pakai skill scraping.
Target: youtube
Action: trending
Params: { region: "ID", limit: 10, download: true, quality: "720p" }

# Ambil file dari link apa pun yang redirect ke file host (MediaFire, dll) — mis. APK
Pakai skill scraping.
Target: generic
Action: file
Params: { url: "https://srv.contoh.id/v1/update/download?pkg=com.contoh.app" }

# Resolve direct download link tanpa download (cek dulu)
Pakai skill scraping.
Target: generic
Action: resolve
Params: { url: "https://www.mediafire.com/file/xxxx/App.apk/file" }

# Scrape Spotify playlist + metadata track + audio features
Pakai skill scraping.
Target: spotify
Action: playlist
Params: { url: "https://open.spotify.com/playlist/...", audio_features: true }

# Scrape TikTok user posts + download no-watermark
Pakai skill scraping.
Target: tiktok
Action: user_posts
Params: { username: "nynzz", limit: 20, download: true, watermark: false }

# Generic scrape: ambil lirik dari Genius
Pakai skill scraping.
Target: generic
Action: scrape
Params: { url: "https://genius.com/...", selector: ".lyrics-container", wait_for: ".lyrics-container" }
```

Agent akan:
1. Jalankan scraper sesuai target
2. Simpan hasil ke `output/<target>_<action>_<timestamp>.json`
3. Kalau `download: true` → simpan media ke `output/media/`
4. Ringkas hasil: jumlah item, ukuran file, path output

## Arsitektur

```
scraping/
├── SKILL.md              # ini
├── theme.json            # config global: rate limit, proxy, output format, auth
├── package.json
├── requirements.txt
├── scripts/
│   ├── scrape.js         # CLI entry point & orchestrator
│   ├── youtube.js        # YouTube: home, trending, search, video, playlist, + download (yt-dlp)
│   ├── spotify.js        # Spotify Web API (spotipy)
│   ├── tiktok.js         # TikTok unofficial API + yt-dlp
│   ├── twitter.js        # Twitter/X (twscrape / API v2)
│   ├── instagram.js      # Instagram (instaloader / graphql)
│   ├── generic.js        # Playwright/Cheerio + resolve/file (redirect + MediaFire)
│   └── twscrape_cli.py   # Helper Python untuk Twitter/x (dipanggil dari twitter.js)
├── lib/
│   ├── http.js           # HTTP client: retry, rate limit, proxy, cookie jar
│   ├── parser.js         # Normalisasi output ke schema standar
│   ├── storage.js        # Simpan JSON/CSV/SQLite, dedup, incremental
│   ├── auth.js           # Handle API key, OAuth, cookie, bearer token
│   └── downloader.js     # Wrapper yt-dlp / ffmpeg untuk download media
└── output/               # hasil (auto-generated)
```

## Theme (theme.json) — Konfigurasi Utama

| Section | Fungsi |
|---------|--------|
| `global.rateLimit` | Request per detik per domain |
| `global.proxy` | Proxy rotasi (opsional) |
| `global.outputFormat` | `json`, `csv`, `sqlite`, `all` |
| `global.downloadDir` | Folder media download |
| `youtube.apiKey` | YouTube Data API v3 key |
| `youtube.innerTube` | Pakai innerTube (no API key, tapi rate limit ketat) |
| `spotify.clientId/secret` | Spotify OAuth |
| `twitter.accounts` | Array cookie/account untuk twscrape |
| `instagram.sessionId` | Session ID instaloader |
| `generic.defaultWait` | Default wait selector (ms) |

## Output Schema Standar (parser.js)

Semua scraper return array of objects dengan schema:

```json
{
  "platform": "youtube|spotify|tiktok|twitter|instagram|generic",
  "action": "trending|search|playlist|user_posts|video|scrape",
  "timestamp": "2026-01-15T10:30:00.000Z",
  "data": [
    {
      "id": "string",
      "type": "video|track|post|tweet|reel|generic",
      "title": "string",
      "description": "string",
      "url": "string",
      "author": { "id": "string", "name": "string", "url": "string", "verified": "boolean" },
      "stats": { "view": "number", "like": "number", "comment": "number", "share": "number" },
      "duration": "number (detik)",
      "publishedAt": "ISO8601",
      "tags": ["string"],
      "thumbnails": [{ "url": "string", "width": "number", "height": "number" }],
      "media": { "video": "path", "audio": "path", "image": "path" },
      "raw": "object (data mentah platform)"
    }
  ]
}
```

## Contoh CLI Manual

```bash
# YouTube trending Indonesia, download 5 video pertama
node scripts/scrape.js --target youtube --action trending --region ID --limit 5 --download --quality 720p

# Spotify playlist
node scripts/scrape.js --target spotify --action playlist --url "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M" --audio-features

# Generic scrape dengan Playwright
node scripts/scrape.js --target generic --action scrape --url "https://example.com" --selector ".content" --wait-for ".content" --scroll 3
```

## Extend: Tambah Target Baru

1. Buat `scripts/<target>.js` export `{ actions: { <actionName>: async (params, ctx) => [...] } }`
2. Tambah config di `theme.json` kalau butuh auth/rate limit khusus
3. Register di `scripts/scrape.js` → `targets[target] = require('./<target>')`
4. Done.

## Rate Limit & Ethics

- Default conservative: 1 req/detik per domain
- Pakai proxy rotasi buat volume besar
- Respect `robots.txt` & ToS platform
- Jangan scrape data pribadi / login required tanpa izin
- Cache hasil (storage.js) buat hindari request ulang

## Troubleshooting

| Error | Solusi |
|-------|--------|
| `403 Forbidden` / `429 Too Many Requests` | Tambah proxy, kurangi rate limit, pakai cookie valid |
| `yt-dlp: ERROR: Sign in to confirm you're not a bot` | Export cookie browser: `yt-dlp --cookies-from-browser chrome` |
| `Playwright: Timeout waiting for selector` | Tambah `--wait-for` / `--scroll`, cek selector di DevTools |
| `Spotify: Invalid token` | Refresh token via `auth.js` atau set `clientId/secret` di theme.json |

## Lisensi

MIT — bebas dipakai, dimodifikasi, dikomersilkan. Attribution appreciated.