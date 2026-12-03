/**
 * Twitter/X Scraper - twscrape (cookie-based) + API v2
 * Actions: search, user_tweets, user_profile, hashtag, tweet, replies, list_tweets
 */
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '../lib/http.js';
import { createOutput } from '../lib/parser.js';
import { createAuth } from '../lib/auth.js';
import { createDownloader } from '../lib/downloader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TWITTER_API_V2 = 'https://api.twitter.com/2';
const TWITTER_GRAPHQL = 'https://twitter.com/i/api/graphql';

export const actions = {
  async search(ctx) {
    const { options, theme } = ctx;
    const query = options.query || options.q;
    if (!query) throw new Error('Search requires --query or --q parameter');
    const limit = Math.min(options.limit || 50, 500);
    return searchTweets(ctx, query, limit);
  },

  async user_tweets(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('User tweets requires --username parameter');
    const limit = Math.min(options.limit || 50, 500);
    return getUserTweets(ctx, username, limit);
  },

  async user_profile(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('User profile requires --username parameter');
    return getUserProfile(ctx, username);
  },

  async hashtag(ctx) {
    const { options } = ctx;
    const tag = options.hashtag || options.tag;
    if (!tag) throw new Error('Hashtag requires --hashtag parameter');
    const limit = Math.min(options.limit || 50, 500);
    return searchTweets(ctx, `#${tag}`, limit);
  },

  async tweet(ctx) {
    const { options } = ctx;
    const id = options.id || options.tweetId;
    if (!id) throw new Error('Tweet requires --id or --tweetId parameter');
    return getTweet(ctx, id);
  },

  async replies(ctx) {
    const { options } = ctx;
    const tweetId = options.tweetId || options.id;
    if (!tweetId) throw new Error('Replies requires --tweetId parameter');
    const limit = Math.min(options.limit || 100, 500);
    return getReplies(ctx, tweetId, limit);
  },

  async list_tweets(ctx) {
    const { options } = ctx;
    const listId = options.listId || options.id;
    if (!listId) throw new Error('List tweets requires --listId parameter');
    const limit = Math.min(options.limit || 50, 500);
    return getListTweets(ctx, listId, limit);
  },
};

async function searchTweets(ctx, query, limit) {
  const { theme, auth } = ctx;
  const twitterConfig = theme.twitter || {};

  if (twitterConfig.useTwscrape) {
    return searchViaTwscrape(ctx, query, limit);
  }
  return searchViaAPIv2(ctx, query, limit);
}

async function searchViaAPIv2(ctx, query, limit) {
  const { auth } = ctx;
  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });

  const items = [];
  let nextToken;
  const batchSize = 100;

  while (items.length < limit) {
    const params = {
      query,
      'tweet.fields': 'id,text,author_id,created_at,public_metrics,entities,attachments,referenced_tweets,lang',
      'user.fields': 'id,name,username,verified,profile_image_url',
      'media.fields': 'url,preview_image_url,width,height,duration_ms,type',
      'expansions': 'author_id,attachments.media_keys,referenced_tweets.id',
      max_results: Math.min(batchSize, limit - items.length),
    };
    if (nextToken) params.next_token = nextToken;

    const response = await client.get(`${TWITTER_API_V2}/tweets/search/recent`, { params });
    if (!response.data?.length) break;

    const users = Object.fromEntries((response.includes?.users || []).map(u => [u.id, u]));
    const media = Object.fromEntries((response.includes?.media || []).map(m => [m.media_key, m]));

    for (const tweet of response.data) {
      items.push(formatTweet(tweet, users[tweet.author_id], media));
    }

    nextToken = response.meta?.next_token;
    if (!nextToken) break;
  }

  return items.slice(0, limit);
}

function runTwscrapeCLI(action, arg, limit, accounts) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'twscrape_cli.py');
    const proc = spawn('python3', [scriptPath, action, arg, String(limit), JSON.stringify(accounts || [])], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    let out = '', err = '';
    proc.stdout.on('data', d => { out += d.toString(); });
    proc.stderr.on('data', d => { err += d.toString(); });
    proc.on('close', code => {
      if (code === 0) {
        try { resolve(JSON.parse(out.trim())); }
        catch (e) { reject(new Error(`twscrape output parse failed: ${e.message}`)); }
      } else {
        reject(new Error(`twscrape CLI failed (code ${code}): ${err}`));
      }
    });
    proc.on('error', reject);
  });
}

async function searchViaTwscrape(ctx, query, limit) {
  const { theme } = ctx;
  const twitterConfig = theme.twitter || {};
  if (!twitterConfig.accounts?.length) {
    throw new Error('Twscrape requires accounts in theme.json (twitter.accounts array with cookies)');
  }
  const items = await runTwscrapeCLI('search', query, limit, twitterConfig.accounts);
  return items.slice(0, limit);
}

async function getUserTweets(ctx, username, limit) {
  const { theme, auth } = ctx;
  const twitterConfig = theme.twitter || {};

  if (twitterConfig.useTwscrape && twitterConfig.accounts?.length) {
    const items = await runTwscrapeCLI('user_tweets', username, limit, twitterConfig.accounts);
    return items.slice(0, limit);
  }

  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });
  const userResp = await client.get(`${TWITTER_API_V2}/users/by/username/${username}`, {
    params: { 'user.fields': 'id,name,username,verified,profile_image_url' },
  });
  const userId = userResp.data?.id;
  if (!userId) return [];

  return fetchUserTweets(ctx, userId, limit);
}

async function fetchUserTweets(ctx, userId, limit) {
  const { auth } = ctx;
  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });

  const items = [];
  let nextToken;
  const batchSize = 100;

  while (items.length < limit) {
    const params = {
      'tweet.fields': 'id,text,author_id,created_at,public_metrics,entities,attachments,referenced_tweets,lang',
      'media.fields': 'url,preview_image_url,width,height,duration_ms,type',
      'expansions': 'attachments.media_keys,referenced_tweets.id',
      max_results: Math.min(batchSize, limit - items.length),
    };
    if (nextToken) params.pagination_token = nextToken;

    const response = await client.get(`${TWITTER_API_V2}/users/${userId}/tweets`, { params });
    if (!response.data?.length) break;

    const media = Object.fromEntries((response.includes?.media || []).map(m => [m.media_key, m]));

    for (const tweet of response.data) {
      items.push(formatTweet(tweet, null, media));
    }

    nextToken = response.meta?.next_token;
    if (!nextToken) break;
  }

  return items.slice(0, limit);
}

async function getUserProfile(ctx, username) {
  const { auth } = ctx;
  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });

  const response = await client.get(`${TWITTER_API_V2}/users/by/username/${username}`, {
    params: { 'user.fields': 'id,name,username,verified,description,public_metrics,profile_image_url,created_at' },
  });

  const user = response.data;
  if (!user) return [];

  return [{
    id: user.id,
    type: 'profile',
    title: user.name,
    description: user.description || '',
    url: `https://twitter.com/${user.username}`,
    author: {
      id: user.id,
      name: user.name,
      url: `https://twitter.com/${user.username}`,
      verified: user.verified || false,
    },
    stats: {
      view: 0,
      like: user.public_metrics?.like_count || 0,
      comment: 0,
      share: 0,
    },
    duration: 0,
    publishedAt: user.created_at,
    tags: [],
    thumbnails: user.profile_image_url ? [{ url: user.profile_image_url, width: 0, height: 0 }] : [],
    raw: user,
  }];
}

async function getTweet(ctx, tweetId) {
  const { auth } = ctx;
  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });

  const response = await client.get(`${TWITTER_API_V2}/tweets/${tweetId}`, {
    params: {
      'tweet.fields': 'id,text,author_id,created_at,public_metrics,entities,attachments,referenced_tweets,lang',
      'user.fields': 'id,name,username,verified,profile_image_url',
      'media.fields': 'url,preview_image_url,width,height,duration_ms,type',
      'expansions': 'author_id,attachments.media_keys,referenced_tweets.id',
    },
  });

  const tweet = response.data;
  if (!tweet) return [];

  const user = response.includes?.users?.[0];
  const media = Object.fromEntries((response.includes?.media || []).map(m => [m.media_key, m]));

  return [formatTweet(tweet, user, media)];
}

async function getReplies(ctx, tweetId, limit) {
  const { auth } = ctx;
  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });

  const items = [];
  let nextToken;
  const batchSize = 100;

  while (items.length < limit) {
    const params = {
      query: `conversation_id:${tweetId}`,
      'tweet.fields': 'id,text,author_id,created_at,public_metrics,entities,attachments,referenced_tweets,lang,in_reply_to_user_id',
      'user.fields': 'id,name,username,verified,profile_image_url',
      'media.fields': 'url,preview_image_url,width,height,duration_ms,type',
      'expansions': 'author_id,attachments.media_keys,referenced_tweets.id,in_reply_to_user_id',
      max_results: Math.min(batchSize, limit - items.length),
    };
    if (nextToken) params.next_token = nextToken;

    const response = await client.get(`${TWITTER_API_V2}/tweets/search/recent`, { params });
    if (!response.data?.length) break;

    const users = Object.fromEntries((response.includes?.users || []).map(u => [u.id, u]));
    const media = Object.fromEntries((response.includes?.media || []).map(m => [m.media_key, m]));

    for (const tweet of response.data) {
      if (tweet.in_reply_to_user_id) {
        items.push(formatTweet(tweet, users[tweet.author_id], media));
      }
    }

    nextToken = response.meta?.next_token;
    if (!nextToken) break;
  }

  return items.slice(0, limit);
}

async function getListTweets(ctx, listId, limit) {
  const { auth } = ctx;
  const client = await createClient('twitter', { headers: auth.getTwitterHeaders() });

  const items = [];
  let nextToken;
  const batchSize = 100;

  while (items.length < limit) {
    const params = {
      'tweet.fields': 'id,text,author_id,created_at,public_metrics,entities,attachments,referenced_tweets,lang',
      'user.fields': 'id,name,username,verified,profile_image_url',
      'media.fields': 'url,preview_image_url,width,height,duration_ms,type',
      'expansions': 'author_id,attachments.media_keys,referenced_tweets.id',
      max_results: Math.min(batchSize, limit - items.length),
    };
    if (nextToken) params.pagination_token = nextToken;

    const response = await client.get(`${TWITTER_API_V2}/lists/${listId}/tweets`, { params });
    if (!response.data?.length) break;

    const users = Object.fromEntries((response.includes?.users || []).map(u => [u.id, u]));
    const media = Object.fromEntries((response.includes?.media || []).map(m => [m.media_key, m]));

    for (const tweet of response.data) {
      items.push(formatTweet(tweet, users[tweet.author_id], media));
    }

    nextToken = response.meta?.next_token;
    if (!nextToken) break;
  }

  return items.slice(0, limit);
}

function formatTweet(tweet, user, media) {
  const metrics = tweet.public_metrics || {};
  const tweetMedia = tweet.attachments?.media_keys?.map(k => media[k]).filter(Boolean) || [];
  const mediaItems = tweetMedia.map(m => ({
    type: m.type,
    url: m.url || m.preview_image_url,
    width: m.width,
    height: m.height,
    duration: m.duration_ms ? m.duration_ms / 1000 : 0,
  }));

  return {
    id: tweet.id,
    type: 'tweet',
    title: '',
    description: tweet.text,
    url: `https://twitter.com/${user?.username || 'i'}/status/${tweet.id}`,
    author: {
      id: tweet.author_id,
      name: user?.name || user?.username || '',
      url: user?.username ? `https://twitter.com/${user.username}` : '',
      verified: user?.verified || false,
    },
    stats: {
      view: metrics.impression_count || 0,
      like: metrics.like_count || 0,
      comment: metrics.reply_count || 0,
      share: metrics.retweet_count || 0,
    },
    duration: mediaItems.find(m => m.type === 'video')?.duration || 0,
    publishedAt: tweet.created_at,
    tags: extractHashtags(tweet.text).concat(
      tweet.entities?.hashtags?.map(h => h.tag) || [],
      tweet.entities?.mentions?.map(m => m.username) || []
    ),
    thumbnails: mediaItems.filter(m => m.type === 'photo').map(m => ({ url: m.url, width: m.width, height: m.height })),
    media: {
      video: mediaItems.find(m => m.type === 'video')?.url,
      images: mediaItems.filter(m => m.type === 'photo').map(m => m.url),
    },
    raw: tweet,
  };
}

function formatTwscrapeTweet(tweet) {
  return {
    id: tweet.id,
    type: 'tweet',
    title: '',
    description: tweet.rawContent || tweet.content,
    url: tweet.url,
    author: {
      id: tweet.user.id,
      name: tweet.user.displayname,
      url: `https://twitter.com/${tweet.user.username}`,
      verified: tweet.user.verified,
    },
    stats: {
      view: tweet.viewCount || 0,
      like: tweet.likeCount,
      comment: tweet.replyCount,
      share: tweet.retweetCount,
    },
    duration: 0,
    publishedAt: tweet.date,
    tags: extractHashtags(tweet.rawContent || ''),
    thumbnails: tweet.media?.photos?.map(p => ({ url: p.url, width: 0, height: 0 })) || [],
    media: {
      video: tweet.media?.videos?.[0]?.url,
      images: tweet.media?.photos?.map(p => p.url),
    },
    raw: tweet,
  };
}

function extractHashtags(text) {
  const matches = text.match(/#[\w]+/g);
  return matches ? matches.map(t => t.slice(1)) : [];
}

export default { actions };