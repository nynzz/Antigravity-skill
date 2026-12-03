# Scraping Engine (Modular, Extensible, Production-Ready)

Skill AI untuk scraping YouTube, Spotify, TikTok, Twitter/X, Instagram, dan situs apapun — level dewa, buatan sendiri, modular, extensible.

## Fitur Utama

| Fitur | Deskripsi |
|-------|-----------|
| **Multi-platform** | YouTube, Spotify, TikTok, Twitter/X, Instagram + Generic (Playwright/Cheerio) |
| **Modular** | Tambah target baru cuma bikin 1 file di `scripts/` |
| **Rate limiting** | Per-domain, burst, retry exponential backoff |
| **Proxy rotation** | Support proxy list dengan rotasi otomatis |
| **Auth management** | API key, OAuth2, Bearer token, Cookie, Session |
| **Multi-format output** | JSON, CSV, SQLite (dengan upsert & dedup) |
| **Media download** | yt-dlp + ffmpeg wrapper (video, audio, thumbnail, subtitle) |
| **Incremental** | Cache, dedup, merge incremental by timestamp |
| **CLI + API** | Pakai via terminal atau `import { scrape } from './index.js'` |

## Quick Start

```bash
# 1. Install deps
npm install
npx playwright install chromium

# Media download (wajib kalau pakai --download / generic file)
pip install --break-system-packages yt-dlp   # atau pipx install yt-dlp
sudo apt-get install -y ffmpeg               # atau brew install ffmpeg

# Python deps opsional (twitter twscrape, instagram instaloader)
pip install -r requirements.txt

# 2. Config (copy theme.json, isi API key/cookie)
cp theme.json.example theme.json  # edit theme.json

# 3. Test scrape (feed beranda + play/download 5 video 720p)
node scripts/scrape.js -t youtube -a home --limit 5 --download --quality 720p
```

## Struktur Folder

```
scraping/
├── SKILL.md              # Instruksi untuk AI agent
├── theme.json            # Konfigurasi utama (rate limit, auth, output, dll)
├── package.json          # Node dependencies
├── requirements.txt      # Python dependencies
├── index.js              # Main entry point (programmatic API)
├── scripts/
│   ├── scrape.js         # CLI orchestrator
│   ├── youtube.js        # YouTube Data API + innerTube + yt-dlp
│   ├── spotify.js        # Spotify Web API (spotipy)
│   ├── tiktok.js         # Unofficial API + yt-dlp
│   ├── twitter.js        # twscrape + API v2
│   ├── instagram.js      # instaloader + GraphQL
│   └── generic.js        # Playwright + Cheerio untuk situs lain
├── lib/
│   ├── http.js           # HTTP client: rate limit, retry, proxy, cookie jar
│   ├── config.js         # Load theme.json + env var override
│   ├── parser.js         # Normalisasi output ke schema standar
│   ├── storage.js        # Save JSON/CSV/SQLite + dedup + incremental
│   ├── auth.js           # Auth manager: API key, OAuth, cookie, token
│   └── downloader.js     # yt-dlp + ffmpeg wrapper
└── output/               # Hasil scrape (auto-generated)
```

## CLI Usage

```bash
# YouTube BERANDA (feed "video apa saja") + download 5 video pertama 720p
node scripts/scrape.js -t youtube -a home --limit 5 --download --quality 720p

# YouTube home pakai cookies login (feed personal, kalau ada)
node scripts/scrape.js -t youtube -a home --limit 10 --cookies cookies.json

# YouTube trending Indonesia, download 5 video pertama 720p
node scripts/scrape.js -t youtube -a trending --region ID --limit 5 --download --quality 720p

# YouTube search
node scripts/scrape.js -t youtube -a search --query "lofi hip hop" --limit 20

# YouTube video tunggal + download
node scripts/scrape.js -t youtube -a video --id jNQXAC9IVRw --download --quality 360p

# FILE: ambil file dari link yang redirect ke MediaFire/dll (mis. APK)
node scripts/scrape.js -t generic -a file --url "https://srv.auvalys.id/v1/update/download?pkg=com.auvalys.music"

# RESOLVE: cek direct link tanpa download
node scripts/scrape.js -t generic -a resolve --url "https://www.mediafire.com/file/xxxx/App.apk/file"

# Spotify playlist + audio features
node scripts/scrape.js -t spotify -a playlist --url "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M" --limit 50

# TikTok user posts no watermark
node scripts/scrape.js -t tiktok -a user_posts --username "nynzz" --limit 30 --download

# Twitter search via twscrape (butuh cookie di theme.json)
node scripts/scrape.js -t twitter -a search --query "AI video editing" --limit 100

# Instagram user posts
node scripts/scrape.js -t instagram -a user_posts --username "nynzz" --limit 20 --download

# Generic scrape (static)
node scripts/scrape.js -t generic -a scrape --url "https://example.com" --selector ".article" --format all

# Generic scrape (dynamic/JS-heavy)
node scripts/scrape.js -t generic -a scrape --url "https://spa-site.com" --selector ".content" --dynamic --scroll 3

# Pagination
node scripts/scrape.js -t generic -a paginate --url "https://site.com/list" --selector ".item" --nextSelector ".next" --maxPages 10
```

## Programmatic Usage

```javascript
import { scrape, scrapeAndSave } from './index.js';

// Simple scrape
const items = await scrape('youtube', 'trending', { region: 'ID', limit: 10 });

// Scrape + auto save
const { output, saved } = await scrapeAndSave('spotify', 'playlist', {
  url: 'https://open.spotify.com/playlist/...',
  limit: 50,
}, { format: 'all', download: true });

console.log(saved); // { json: 'output/...', csv: 'output/...', sqlite: { path, table } }
```

## Konfigurasi (theme.json)

```json
{
  "global": {
    "rateLimit": 1.0,
    "rateLimitBurst": 3,
    "proxy": { "enabled": true, "list": ["http://proxy1:port", "http://proxy2:port"], "rotate": true },
    "outputFormat": "json",
    "outputDir": "output",
    "downloadDir": "output/media"
  },
  "youtube": {
    "apiKey": "YOUR_API_KEY",
    "useInnerTube": true,
    "download": { "quality": "720p", "subtitles": true }
  },
  "spotify": {
    "clientId": "YOUR_CLIENT_ID",
    "clientSecret": "YOUR_CLIENT_SECRET"
  },
  "twitter": {
    "useTwscrape": true,
    "accounts": [{ "username": "user", "password": "pass", "cookies": [...] }]
  },
  "instagram": {
    "sessionId": "your_session_id",
    "download": { "enabled": true, "stories": true, "reels": true }
  }
}
```

Override via env var: `${DOMAIN_UPPER}_API_KEY`, `${DOMAIN_UPPER}_BEARER_TOKEN`, dll.

## Output Schema Standar

Semua scraper return array of objects dengan schema:

```json
{
  "platform": "youtube",
  "action": "trending",
  "timestamp": "2026-01-15T10:30:00.000Z",
  "count": 10,
  "data": [{
    "id": "dQw4w9WgXcQ",
    "type": "video",
    "title": "Never Gonna Give You Up",
    "description": "...",
    "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "author": { "id": "UC...", "name": "Rick Astley", "url": "...", "verified": true },
    "stats": { "view": 1000000, "like": 50000, "comment": 5000, "share": 1000 },
    "duration": 212,
    "publishedAt": "2009-10-25T06:57:33.000Z",
    "tags": ["music", "80s", "rickroll"],
    "thumbnails": [{ "url": "https://i.ytimg.com/...", "width": 480, "height": 360 }],
    "media": { "video": "output/media/...", "audio": "output/media/..." },
    "raw": { ... }
  }]
}
```

## Tambah Target Baru (Extend)

1. Buat `scripts/<target>.js`:
```javascript
export const actions = {
  async myAction(ctx) {
    const { options, theme, auth, downloader } = ctx;
    // scraping logic...
    return itemsArray; // format bebas, akan dinormalisasi otomatis
  },
};
```

2. Register di `scripts/scrape.js`:
```javascript
import myScraper from './my-target.js';
const scrapers = { ..., 'my-target': myScraper };
```

3. Tambah config di `theme.json` kalau butuh auth/rate limit khusus.

4. Done: `node scripts/scrape.js -t my-target -a myAction`

## Actions per Platform

| Platform | Actions |
|----------|---------|
| **YouTube** | `home`, `trending`, `search`, `video`, `channel`, `playlist`, `comments`, `shorts` |
| **Spotify** | `playlist`, `album`, `artist`, `track`, `search`, `user_playlists`, `saved_tracks`, `recommendations` |
| **TikTok** | `trending`, `search`, `user_posts`, `hashtag`, `video`, `comments`, `music` |
| **Twitter/X** | `search`, `user_tweets`, `user_profile`, `hashtag`, `tweet`, `replies`, `list_tweets` |
| **Instagram** | `user_posts`, `user_profile`, `hashtag`, `post`, `reel`, `stories`, `highlights`, `search` |
| **Generic** | `scrape`, `scrape_multiple`, `paginate`, `infinite_scroll`, `form_submit`, **`resolve`**, **`file`** |

## Download Media

Set `--download` flag + `--quality` (360p, 720p, 1080p, 4k, best) + `--audio-only`.

Video disimpan ke `output/media/` via yt-dlp (video+audio otomatis di-merge jadi 1 MP4). Subtitle otomatis di-download kalau tersedia.

```bash
# Download video + merge
node scripts/scrape.js -t youtube -a video --id dQw4w9WgXcQ --download --quality 720p

# Audio only
node scripts/scrape.js -t youtube -a video --id dQw4w9WgXcQ --download --audio-only

# Download pakai cookies (video age-restricted / private)
node scripts/scrape.js -t youtube -a video --id XXXX --download --cookies cookies.txt
```

> **yt-dlp 2025+ / YouTube**: butuh JS runtime + EJS solver. Skill ini otomatis menambahkan
> `--js-runtimes node --remote-components ejs:github`. Selama `node` + `ffmpeg` ada di PATH,
> download YouTube langsung jalan.

### Download file di balik redirect / MediaFire (`generic file`)

```bash
# Ikuti redirect (mis. auvalys.id -> MediaFire) lalu download otomatis
node scripts/scrape.js -t generic -a file --url "https://srv.auvalys.id/v1/update/download?pkg=com.auvalys.music"
# -> output/media/Auvalys-5.0.0.apk
```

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
| `yt-dlp: Sign in to confirm you're not a bot` | Export cookie browser: `yt-dlp --cookies-from-browser chrome` |
| `Playwright: Timeout waiting for selector` | Tambah `--wait-for` / `--scroll`, cek selector di DevTools |
| `Spotify: Invalid token` | Refresh token via `auth.js` atau set `clientId/secret` di theme.json |
| `instaloader: Login required` | Set `sessionId` atau `login` di theme.json |

## Lisensi

MIT — bebas dipakai, dimodifikasi, dikomersilkan. Attribution appreciated.

---

**Dibuat untuk Antigravity Skill ecosystem** — kompatibel dengan skill lain: `jj-edit`, `clip-cutter`, `auto-caption`, `vscode-lyric-video`, `cover-art`, `audio-split`.