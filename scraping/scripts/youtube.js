/**
 * YouTube Scraper - YouTube Data API v3 + innerTube (no API key) + yt-dlp
 * Actions: trending, search, video, channel, playlist, comments, shorts
 */
import { createClient } from '../lib/http.js';
import { createOutput } from '../lib/parser.js';
import { createDownloader } from '../lib/downloader.js';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const INNER_TUBE_BASE = 'https://www.youtube.com/youtubei/v1';

// Download scraped video items when --download is set (respects --quality / --audio-only)
async function maybeDownload(ctx, items) {
  const { options, downloader } = ctx;
  if (!options.download || !downloader || !items?.length) return items;
  const max = Math.min(items.length, options.downloadLimit || items.length);
  for (let i = 0; i < max; i++) {
    const item = items[i];
    if (!item?.url) continue;
    try {
      const res = await downloader.downloadVideo(item.url, {
        quality: options.quality || '720p',
        audioOnly: options.audioOnly,
        outputDir: options.downloadDir || 'output/media',
        cookies: options.cookies,
        cookiesFromBrowser: options.cookiesFromBrowser,
        subtitles: options.subtitles,
      });
      item.media = item.media || {};
      item.media.downloaded = true;
      item.media.stdout = res.stdout?.slice(-500);
    } catch (e) {
      item.media = item.media || {};
      item.media.downloadError = e.message.split('\n')[0];
    }
  }
  return items;
}

export const actions = {
  /**
   * Home feed. YouTube shows an EMPTY feed for logged-out / fresh datacenter sessions.
   * Strategy:
   *   1. If cookies provided → scrape real personalized home via ytInitialData.
   *   2. Else → fall back to a configurable curated feed (search seeds / trending).
   */
  async home(ctx) {
    const { options, theme } = ctx;
    const limit = Math.min(options.limit || 30, 50);

    if (options.cookies || options.cookiesFromBrowser) {
      const items = await homeViaCookies(ctx, limit);
      if (items.length) return maybeDownload(ctx, items);
    }

    // Fallback: curated feed from seed queries (configurable in theme.youtube.homeSeeds)
    const seeds = options.seeds
      ? String(options.seeds).split(',').map(s => s.trim()).filter(Boolean)
      : (theme.youtube?.homeSeeds || ['trending music', 'viral video', 'berita hari ini']);

    const perSeed = Math.max(1, Math.ceil(limit / seeds.length));
    const collected = [];
    const seen = new Set();
    for (const seed of seeds) {
      try {
        const batch = await searchViaInnerTube(ctx, seed, perSeed * 2);
        for (const it of batch) {
          if (it?.id && !seen.has(it.id)) { seen.add(it.id); collected.push(it); }
          if (collected.length >= limit) break;
        }
      } catch { /* skip seed */ }
      if (collected.length >= limit) break;
    }
    return maybeDownload(ctx, collected.slice(0, limit));
  },

  async trending(ctx) {
    const { options, theme } = ctx;
    const ytConfig = theme.youtube || {};
    const region = options.region || 'ID';
    const limit = Math.min(options.limit || 50, 50);

    let items;
    if (ytConfig.apiKey && !ytConfig.useInnerTube) {
      items = await trendingViaAPI(ctx, region, limit);
    } else {
      items = await trendingViaInnerTube(ctx, region, limit);
    }
    // If innerTube trending is empty (datacenter IP), fall back to search seeds
    if (!items.length) {
      items = await actions.home(ctx);
      return items;
    }
    return maybeDownload(ctx, items);
  },

  async search(ctx) {
    const { options, theme } = ctx;
    const ytConfig = theme.youtube || {};
    const query = options.query || options.q;
    if (!query) throw new Error('Search requires --query or --q parameter');
    const limit = Math.min(options.limit || 50, 50);

    let items;
    if (ytConfig.apiKey && !ytConfig.useInnerTube) {
      items = await searchViaAPI(ctx, query, limit);
    } else {
      items = await searchViaInnerTube(ctx, query, limit);
    }
    return maybeDownload(ctx, items);
  },

  async video(ctx) {
    const { options } = ctx;
    const id = options.id || options.videoId;
    if (!id) throw new Error('Video requires --id or --videoId parameter');
    const items = await getVideoDetails(ctx, id);
    return maybeDownload(ctx, items);
  },

  async channel(ctx) {
    const { options } = ctx;
    const id = options.id || options.channelId;
    if (!id) throw new Error('Channel requires --id or --channelId parameter');
    return getChannelDetails(ctx, id);
  },

  async playlist(ctx) {
    const { options } = ctx;
    const id = options.id || options.playlistId;
    if (!id) throw new Error('Playlist requires --id or --playlistId parameter');
    const items = await getPlaylistItems(ctx, id, options.limit || 50);
    return maybeDownload(ctx, items);
  },

  async comments(ctx) {
    const { options } = ctx;
    const videoId = options.videoId || options.id;
    if (!videoId) throw new Error('Comments requires --videoId parameter');
    return getComments(ctx, videoId, options.limit || 100);
  },

  async shorts(ctx) {
    const { options } = ctx;
    const query = options.query || 'shorts';
    const items = await searchViaInnerTube(ctx, query, options.limit || 30, 'SHORTS');
    return maybeDownload(ctx, items);
  },
};

// Real personalized home via ytInitialData (requires cookies / logged-in session)
async function homeViaCookies(ctx, limit) {
  const { options } = ctx;
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      locale: 'id-ID',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    });
    if (options.cookies) {
      const fs = await import('fs/promises');
      const raw = JSON.parse(await fs.readFile(options.cookies, 'utf-8'));
      const cookies = (Array.isArray(raw) ? raw : raw.cookies || []).map(c => ({
        name: c.name, value: c.value, domain: c.domain || '.youtube.com', path: c.path || '/',
      }));
      if (cookies.length) await context.addCookies(cookies);
    }
    const page = await context.newPage();
    await page.goto('https://www.youtube.com/?gl=ID&hl=id', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(4000);
    for (let i = 0; i < 3; i++) { await page.evaluate(() => window.scrollBy(0, 1200)); await page.waitForTimeout(1200); }
    const videos = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('ytd-rich-item-renderer, ytd-rich-grid-media, yt-lockup-view-model').forEach(el => {
        const a = el.querySelector('a#video-title-link, a#video-title, a[href*="/watch"]');
        const title = el.querySelector('#video-title, #video-title-link, h3')?.innerText?.trim();
        const href = a?.getAttribute('href');
        if (title && href && href.includes('/watch')) {
          const id = (href.match(/v=([^&]+)/) || [])[1];
          out.push({
            id, type: 'video', title, description: '',
            url: `https://www.youtube.com/watch?v=${id}`,
            author: { id: '', name: el.querySelector('#channel-name, ytd-channel-name')?.innerText?.trim() || '', url: '', verified: false },
            stats: { view: 0, like: 0, comment: 0, share: 0 },
            duration: 0, publishedAt: new Date().toISOString(), tags: [], thumbnails: [], raw: {},
          });
        }
      });
      return out;
    });
    return videos.slice(0, limit);
  } finally {
    await browser.close();
  }
}

async function trendingViaAPI(ctx, region, limit) {
  const { theme, auth } = ctx;
  const apiKey = theme.youtube.apiKey;
  const client = await createClient('youtube', { headers: auth.getAuthHeaders() });

  const response = await client.get(`${YT_API_BASE}/videos`, {
    params: {
      part: 'snippet,statistics,contentDetails,status',
      chart: 'mostPopular',
      regionCode: region,
      maxResults: limit,
      key: apiKey,
    },
  });

  return response.items.map(formatVideoItem);
}

async function trendingViaInnerTube(ctx, region, limit) {
  const { auth } = ctx;
  const client = await createClient('youtube');
  const context = auth.getInnerTubeContext();
  context.client.gl = region;

  const response = await client.post(`${INNER_TUBE_BASE}/browse`, {
    context,
    browseId: 'FEtrending',
    params: 'EgV0cmVuZGluZw%3D%3D',
  });

  return parseInnerTubeBrowse(response, limit);
}

async function searchViaAPI(ctx, query, limit) {
  const { theme, auth } = ctx;
  const apiKey = theme.youtube.apiKey;
  const client = await createClient('youtube', { headers: auth.getAuthHeaders() });

  const response = await client.get(`${YT_API_BASE}/search`, {
    params: {
      part: 'snippet',
      q: query,
      type: 'video',
      maxResults: limit,
      order: options.order || 'relevance',
      safeSearch: theme.youtube.search?.safeSearch || 'moderate',
      key: apiKey,
    },
  });

  const videoIds = response.items.map(i => i.id.videoId).join(',');
  if (!videoIds) return [];

  const details = await client.get(`${YT_API_BASE}/videos`, {
    params: {
      part: 'snippet,statistics,contentDetails,status',
      id: videoIds,
      key: apiKey,
    },
  });

  return details.items.map(formatVideoItem);
}

async function searchViaInnerTube(ctx, query, limit, type = 'VIDEO') {
  const { auth } = ctx;
  const client = await createClient('youtube');
  const context = auth.getInnerTubeContext();

  const response = await client.post(`${INNER_TUBE_BASE}/search`, {
    context,
    query,
    params: type === 'SHORTS' ? 'EgQSBAgAEg' : undefined,
  });

  return parseInnerTubeSearch(response, limit);
}

async function getVideoDetails(ctx, id) {
  const { theme, auth } = ctx;
  const ytConfig = theme.youtube || {};

  if (ytConfig.apiKey && !ytConfig.useInnerTube) {
    const client = await createClient('youtube', { headers: auth.getAuthHeaders() });
    const response = await client.get(`${YT_API_BASE}/videos`, {
      params: { part: 'snippet,statistics,contentDetails,status,topicDetails', id, key: ytConfig.apiKey },
    });
    return response.items.map(formatVideoItem);
  }

  const client = await createClient('youtube');
  const context = auth.getInnerTubeContext();
  const response = await client.post(`${INNER_TUBE_BASE}/player`, {
    context,
    videoId: id,
  });

  return [parseInnerTubePlayer(response)];
}

async function getChannelDetails(ctx, id) {
  const { theme, auth } = ctx;
  const ytConfig = theme.youtube || {};

  if (ytConfig.apiKey && !ytConfig.useInnerTube) {
    const client = await createClient('youtube', { headers: auth.getAuthHeaders() });
    const response = await client.get(`${YT_API_BASE}/channels`, {
      params: { part: 'snippet,statistics,contentDetails,brandingSettings', id, key: ytConfig.apiKey },
    });
    return response.items.map(formatChannelItem);
  }

  const client = await createClient('youtube');
  const context = auth.getInnerTubeContext();
  const response = await client.post(`${INNER_TUBE_BASE}/browse`, {
    context,
    browseId: id,
  });

  return [parseInnerTubeChannel(response)];
}

async function getPlaylistItems(ctx, id, limit) {
  const { theme, auth } = ctx;
  const ytConfig = theme.youtube || {};
  const items = [];

  if (ytConfig.apiKey && !ytConfig.useInnerTube) {
    const client = await createClient('youtube', { headers: auth.getAuthHeaders() });
    let pageToken;
    do {
      const response = await client.get(`${YT_API_BASE}/playlistItems`, {
        params: { part: 'snippet,contentDetails', playlistId: id, maxResults: 50, pageToken, key: ytConfig.apiKey },
      });
      items.push(...response.items.map(formatPlaylistItem));
      pageToken = response.nextPageToken;
    } while (pageToken && items.length < limit);
    return items.slice(0, limit);
  }

  const client = await createClient('youtube');
  const context = auth.getInnerTubeContext();
  let continuation;
  do {
    const response = await client.post(`${INNER_TUBE_BASE}/browse`, {
      context,
      browseId: `VL${id}`,
      continuation,
    });
    const parsed = parseInnerTubePlaylist(response);
    items.push(...parsed);
    continuation = findContinuation(response);
  } while (continuation && items.length < limit);
  return items.slice(0, limit);
}

async function getComments(ctx, videoId, limit) {
  const { theme, auth } = ctx;
  const ytConfig = theme.youtube || {};

  if (ytConfig.apiKey && !ytConfig.useInnerTube) {
    const client = await createClient('youtube', { headers: auth.getAuthHeaders() });
    const items = [];
    let pageToken;
    do {
      const response = await client.get(`${YT_API_BASE}/commentThreads`, {
        params: { part: 'snippet,replies', videoId, maxResults: 100, pageToken, key: ytConfig.apiKey },
      });
      items.push(...response.items.map(formatCommentItem));
      pageToken = response.nextPageToken;
    } while (pageToken && items.length < limit);
    return items.slice(0, limit);
  }

  const client = await createClient('youtube');
  const context = auth.getInnerTubeContext();
  const response = await client.post(`${INNER_TUBE_BASE}/next`, {
    context,
    continuation: `EgRjb21tZW50c1ITChYKEwp2aWRlb19pZBIIEhZ2ZW5lcmF0ZV9jb21tZW50cw%3D%3D`,
  });

  return parseInnerTubeComments(response, limit);
}

function formatVideoItem(item) {
  const stats = item.statistics || {};
  const snippet = item.snippet || {};
  const contentDetails = item.contentDetails || {};
  return {
    id: item.id,
    type: 'video',
    title: snippet.title,
    description: snippet.description,
    url: `https://www.youtube.com/watch?v=${item.id}`,
    author: {
      id: snippet.channelId,
      name: snippet.channelTitle,
      url: `https://www.youtube.com/channel/${snippet.channelId}`,
      verified: false,
    },
    stats: {
      view: parseInt(stats.viewCount || '0'),
      like: parseInt(stats.likeCount || '0'),
      comment: parseInt(stats.commentCount || '0'),
      share: 0,
    },
    duration: parseDuration(contentDetails.duration),
    publishedAt: snippet.publishedAt,
    tags: snippet.tags || [],
    thumbnails: Object.entries(snippet.thumbnails || {}).map(([k, v]) => ({ url: v.url, width: v.width, height: v.height })),
    raw: item,
  };
}

function formatChannelItem(item) {
  const stats = item.statistics || {};
  const snippet = item.snippet || {};
  return {
    id: item.id,
    type: 'channel',
    title: snippet.title,
    description: snippet.description,
    url: `https://www.youtube.com/channel/${item.id}`,
    author: { id: item.id, name: snippet.title, url: `https://www.youtube.com/channel/${item.id}`, verified: false },
    stats: { view: parseInt(stats.viewCount || '0'), like: 0, comment: 0, share: 0 },
    duration: 0,
    publishedAt: snippet.publishedAt,
    tags: [],
    thumbnails: Object.entries(snippet.thumbnails || {}).map(([k, v]) => ({ url: v.url, width: v.width, height: v.height })),
    raw: item,
  };
}

function formatPlaylistItem(item) {
  const snippet = item.snippet || {};
  const contentDetails = item.contentDetails || {};
  return {
    id: contentDetails.videoId,
    type: 'video',
    title: snippet.title,
    description: snippet.description,
    url: `https://www.youtube.com/watch?v=${contentDetails.videoId}`,
    author: { id: snippet.channelId, name: snippet.channelTitle, url: `https://www.youtube.com/channel/${snippet.channelId}`, verified: false },
    stats: { view: 0, like: 0, comment: 0, share: 0 },
    duration: 0,
    publishedAt: snippet.publishedAt,
    tags: [],
    thumbnails: Object.entries(snippet.thumbnails || {}).map(([k, v]) => ({ url: v.url, width: v.width, height: v.height })),
    raw: item,
  };
}

function formatCommentItem(item) {
  const snippet = item.snippet?.topLevelComment?.snippet || {};
  return {
    id: item.id,
    type: 'comment',
    title: '',
    description: snippet.textDisplay,
    url: `https://www.youtube.com/watch?v=${item.snippet.videoId}&lc=${item.id}`,
    author: { id: snippet.authorChannelId?.value, name: snippet.authorDisplayName, url: snippet.authorChannelUrl, verified: snippet.authorChannelId ? true : false },
    stats: { view: 0, like: parseInt(snippet.likeCount || '0'), comment: item.snippet.totalReplyCount || 0, share: 0 },
    duration: 0,
    publishedAt: snippet.publishedAt,
    tags: [],
    thumbnails: [],
    raw: item,
  };
}

function parseDuration(iso) {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = parseInt(match[1] || '0');
  const m = parseInt(match[2] || '0');
  const s = parseInt(match[3] || '0');
  return h * 3600 + m * 60 + s;
}

function parseInnerTubeBrowse(response, limit) {
  // Complex parsing - simplified for brevity
  const contents = response?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.richGridRenderer?.contents || [];
  return contents
    .filter(c => c.richItemRenderer?.content?.videoRenderer)
    .slice(0, limit)
    .map(c => parseVideoRenderer(c.richItemRenderer.content.videoRenderer));
}

function parseInnerTubeSearch(response, limit) {
  const contents = response?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];
  return contents
    .filter(c => c.videoRenderer)
    .slice(0, limit)
    .map(c => parseVideoRenderer(c.videoRenderer));
}

function parseVideoRenderer(v) {
  return {
    id: v.videoId,
    type: 'video',
    title: v.title?.runs?.[0]?.text || '',
    description: v.descriptionSnippet?.runs?.map(r => r.text).join('') || '',
    url: `https://www.youtube.com/watch?v=${v.videoId}`,
    author: {
      id: v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
      name: v.ownerText?.runs?.[0]?.text || '',
      url: `https://www.youtube.com/channel/${v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || ''}`,
      verified: v.ownerBadges?.some(b => b.metadataBadgeRenderer?.tooltip?.includes('Verified')) || false,
    },
    stats: {
      view: parseViewCount(v.viewCountText),
      like: 0,
      comment: 0,
      share: 0,
    },
    duration: parseDurationText(v.lengthText),
    publishedAt: v.publishedTimeText?.simpleText || new Date().toISOString(),
    tags: [],
    thumbnails: v.thumbnail?.thumbnails?.map(t => ({ url: t.url, width: t.width, height: t.height })) || [],
    raw: v,
  };
}

function parseInnerTubePlayer(response) {
  const v = response?.videoDetails || {};
  return {
    id: v.videoId,
    type: 'video',
    title: v.title,
    description: v.shortDescription,
    url: `https://www.youtube.com/watch?v=${v.videoId}`,
    author: { id: v.channelId, name: v.author, url: `https://www.youtube.com/channel/${v.channelId}`, verified: v.isOwnerViewing },
    stats: { view: parseInt(v.viewCount || '0'), like: 0, comment: 0, share: 0 },
    duration: parseInt(v.lengthSeconds || '0'),
    publishedAt: v.publishDate ? new Date(v.publishDate).toISOString() : new Date().toISOString(),
    tags: v.keywords || [],
    thumbnails: v.thumbnail?.thumbnails?.map(t => ({ url: t.url, width: t.width, height: t.height })) || [],
    raw: response,
  };
}

function parseInnerTubeChannel(response) {
  const metadata = response?.metadata?.channelMetadataRenderer || {};
  return {
    id: metadata.externalId,
    type: 'channel',
    title: metadata.title,
    description: metadata.description,
    url: `https://www.youtube.com/channel/${metadata.externalId}`,
    author: { id: metadata.externalId, name: metadata.title, url: `https://www.youtube.com/channel/${metadata.externalId}`, verified: false },
    stats: { view: 0, like: 0, comment: 0, share: 0 },
    duration: 0,
    publishedAt: new Date().toISOString(),
    tags: [],
    thumbnails: [],
    raw: response,
  };
}

function parseInnerTubePlaylist(response) {
  const contents = response?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents || [];
  return contents
    .filter(c => c.playlistVideoRenderer)
    .map(c => {
      const v = c.playlistVideoRenderer;
      return {
        id: v.videoId,
        type: 'video',
        title: v.title?.runs?.[0]?.text || '',
        description: '',
        url: `https://www.youtube.com/watch?v=${v.videoId}`,
        author: { id: '', name: '', url: '', verified: false },
        stats: { view: 0, like: 0, comment: 0, share: 0 },
        duration: parseDurationText(v.lengthText),
        publishedAt: new Date().toISOString(),
        tags: [],
        thumbnails: v.thumbnail?.thumbnails?.map(t => ({ url: t.url, width: t.width, height: t.height })) || [],
        raw: v,
      };
    });
}

function findContinuation(response) {
  const contents = response?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents;
  if (!contents) return null;
  const last = contents[contents.length - 1];
  return last?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token || null;
}

function parseInnerTubeComments(response, limit) {
  // Simplified
  return [];
}

function parseViewCount(text) {
  if (!text) return 0;
  const str = text.simpleText || text.runs?.map(r => r.text).join('') || '';
  const num = str.replace(/[^\d]/g, '');
  return parseInt(num) || 0;
}

function parseDurationText(text) {
  if (!text) return 0;
  const str = text.simpleText || text.runs?.map(r => r.text).join('') || '';
  const parts = str.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export default { actions };