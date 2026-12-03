/**
 * TikTok Scraper - Unofficial API + yt-dlp
 * Actions: trending, search, user_posts, hashtag, video, comments, music
 */
import { createClient } from '../lib/http.js';
import { createOutput } from '../lib/parser.js';
import { createDownloader } from '../lib/downloader.js';

const TIKTOK_API_BASE = 'https://www.tiktok.com/api';
const TIKTOK_WEB_BASE = 'https://www.tiktok.com';

export const actions = {
  async trending(ctx) {
    const { options } = ctx;
    const region = options.region || 'ID';
    const limit = Math.min(options.limit || 30, 50);
    return fetchFeed(ctx, `/recommend/item_list/?region=${region}&count=${limit}`);
  },

  async search(ctx) {
    const { options } = ctx;
    const query = options.query || options.q;
    if (!query) throw new Error('Search requires --query or --q parameter');
    const limit = Math.min(options.limit || 30, 50);
    return fetchFeed(ctx, `/search/item_list/?keyword=${encodeURIComponent(query)}&count=${limit}`);
  },

  async user_posts(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('User posts requires --username parameter');
    const limit = Math.min(options.limit || 30, 50);
    return fetchFeed(ctx, `/post/item_list/?username=${username}&count=${limit}`);
  },

  async hashtag(ctx) {
    const { options } = ctx;
    const tag = options.hashtag || options.tag;
    if (!tag) throw new Error('Hashtag requires --hashtag or --tag parameter');
    const limit = Math.min(options.limit || 30, 50);
    return fetchFeed(ctx, `/challenge/item_list/?challengeName=${encodeURIComponent(tag)}&count=${limit}`);
  },

  async video(ctx) {
    const { options } = ctx;
    const id = options.id || options.videoId;
    if (!id) throw new Error('Video requires --id or --videoId parameter');
    return getVideoDetails(ctx, id);
  },

  async comments(ctx) {
    const { options } = ctx;
    const videoId = options.videoId || options.id;
    if (!videoId) throw new Error('Comments requires --videoId parameter');
    const limit = Math.min(options.limit || 100, 1000);
    return getComments(ctx, videoId, limit);
  },

  async music(ctx) {
    const { options } = ctx;
    const musicId = options.musicId || options.id;
    if (!musicId) throw new Error('Music requires --musicId parameter');
    const limit = Math.min(options.limit || 30, 50);
    return fetchFeed(ctx, `/music/item_list/?musicId=${musicId}&count=${limit}`);
  },
};

async function fetchFeed(ctx, endpoint) {
  const { options, theme } = ctx;
  const client = await createClient('tiktok');
  const tiktokConfig = theme.tiktok || {};

  const url = `${TIKTOK_API_BASE}${endpoint}`;
  const headers = {
    'User-Agent': tiktokConfig.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': 'https://www.tiktok.com/',
    'Cookie': tiktokConfig.cookie || '',
  };

  const response = await client.get(url, { headers });
  return parseItemList(response);
}

async function getVideoDetails(ctx, videoId) {
  const { options, theme } = ctx;
  const client = await createClient('tiktok');
  const tiktokConfig = theme.tiktok || {};

  const url = `${TIKTOK_API_BASE}/item/detail/?itemId=${videoId}`;
  const headers = {
    'User-Agent': tiktokConfig.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': 'https://www.tiktok.com/',
    'Cookie': tiktokConfig.cookie || '',
  };

  const response = await client.get(url, { headers });
  const item = response?.itemList?.[0] || response?.itemInfo?.itemStruct;
  return item ? [parseVideoItem(item)] : [];
}

async function getComments(ctx, videoId, limit) {
  const { options, theme } = ctx;
  const client = await createClient('tiktok');
  const tiktokConfig = theme.tiktok || {};

  const items = [];
  let cursor = 0;
  const batchSize = 50;

  while (items.length < limit) {
    const url = `${TIKTOK_API_BASE}/comment/list/?itemId=${videoId}&count=${batchSize}&cursor=${cursor}`;
    const headers = {
      'User-Agent': tiktokConfig.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Referer': 'https://www.tiktok.com/',
      'Cookie': tiktokConfig.cookie || '',
    };

    const response = await client.get(url, { headers });
    const comments = response?.comments || [];
    if (!comments.length) break;

    items.push(...comments.map(parseCommentItem));
    if (comments.length < batchSize) break;
    cursor = response?.cursor || cursor + batchSize;
  }

  return items.slice(0, limit);
}

function parseItemList(response) {
  const items = response?.itemList || response?.items || [];
  return items.map(parseVideoItem).filter(Boolean);
}

function parseVideoItem(item) {
  if (!item) return null;
  const author = item.author || item.authorInfo || {};
  const stats = item.stats || item.statistics || {};
  const music = item.music || item.musicInfo || {};
  const video = item.video || {};

  return {
    id: item.id || item.aweme_id,
    type: 'video',
    title: item.desc || item.text || '',
    description: item.desc || item.text || '',
    url: `https://www.tiktok.com/@${author.uniqueId || author.username}/video/${item.id || item.aweme_id}`,
    author: {
      id: author.id || author.uid,
      name: author.nickname || author.uniqueId || author.username,
      url: `https://www.tiktok.com/@${author.uniqueId || author.username}`,
      verified: author.verified || author.isVerified || false,
    },
    stats: {
      view: parseInt(stats.playCount || stats.diggCount || '0'),
      like: parseInt(stats.diggCount || stats.likeCount || '0'),
      comment: parseInt(stats.commentCount || '0'),
      share: parseInt(stats.shareCount || '0'),
    },
    duration: parseInt(video.duration || item.duration || '0'),
    publishedAt: item.createTime ? new Date(item.createTime * 1000).toISOString() : new Date().toISOString(),
    tags: extractHashtags(item.desc || item.text || '').concat(music.title ? [music.title] : []),
    thumbnails: video.cover ? [{ url: video.cover, width: 0, height: 0 }] : [],
    media: {
      video: video.playAddr || video.downloadAddr || '',
      audio: music.playUrl || music.downloadUrl || '',
      cover: video.cover || video.originCover || '',
    },
    raw: item,
  };
}

function parseCommentItem(comment) {
  const user = comment.user || {};
  return {
    id: comment.cid || comment.id,
    type: 'comment',
    title: '',
    description: comment.text || '',
    url: '',
    author: {
      id: user.uid || user.id,
      name: user.nickname || user.uniqueId,
      url: `https://www.tiktok.com/@${user.uniqueId}`,
      verified: user.verified || false,
    },
    stats: {
      view: 0,
      like: parseInt(comment.diggCount || '0'),
      comment: parseInt(comment.replyCommentTotal || '0'),
      share: 0,
    },
    duration: 0,
    publishedAt: comment.createTime ? new Date(comment.createTime * 1000).toISOString() : new Date().toISOString(),
    tags: [],
    thumbnails: [],
    raw: comment,
  };
}

function extractHashtags(text) {
  const matches = text.match(/#[\w\u4e00-\u9fff]+/g);
  return matches ? matches.map(t => t.slice(1)) : [];
}

export default { actions };