/**
 * Instagram Scraper - instaloader (Python) + GraphQL fallback
 * Actions: user_posts, user_profile, hashtag, post, reel, stories, highlights, search
 */
import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '../lib/http.js';
import { createOutput } from '../lib/parser.js';
import { createAuth } from '../lib/auth.js';
import { createDownloader } from '../lib/downloader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INSTAGRAM_GRAPHQL = 'https://www.instagram.com/graphql/query/';

export const actions = {
  async user_posts(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('User posts requires --username parameter');
    return scrapeWithInstaloader(ctx, 'profile', username, options.limit || 50);
  },

  async user_profile(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('User profile requires --username parameter');
    return scrapeWithInstaloader(ctx, 'profile', username, 1);
  },

  async hashtag(ctx) {
    const { options } = ctx;
    const tag = options.hashtag || options.tag;
    if (!tag) throw new Error('Hashtag requires --hashtag parameter');
    return scrapeWithInstaloader(ctx, 'hashtag', tag, options.limit || 50);
  },

  async post(ctx) {
    const { options } = ctx;
    const shortcode = options.shortcode || options.id;
    if (!shortcode) throw new Error('Post requires --shortcode parameter');
    return scrapeWithInstaloader(ctx, 'post', shortcode, 1);
  },

  async reel(ctx) {
    const { options } = ctx;
    const shortcode = options.shortcode || options.id;
    if (!shortcode) throw new Error('Reel requires --shortcode parameter');
    return scrapeWithInstaloader(ctx, 'reel', shortcode, 1);
  },

  async stories(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('Stories requires --username parameter');
    return scrapeWithInstaloader(ctx, 'stories', username, options.limit || 100);
  },

  async highlights(ctx) {
    const { options } = ctx;
    const username = options.username || options.user;
    if (!username) throw new Error('Highlights requires --username parameter');
    return scrapeWithInstaloader(ctx, 'highlights', username, options.limit || 100);
  },

  async search(ctx) {
    const { options } = ctx;
    const query = options.query || options.q;
    if (!query) throw new Error('Search requires --query parameter');
    return searchGraphQL(ctx, query, options.limit || 30);
  },
};

async function scrapeWithInstaloader(ctx, type, target, limit) {
  const { options, theme } = ctx;
  const instagramConfig = theme.instagram || {};

  return new Promise((resolve, reject) => {
    const script = `
import instaloader
import json
import sys

L = instaloader.Instaloader(
    download_pictures=${options.download || instagramConfig.download?.enabled},
    download_videos=${options.download || instagramConfig.download?.enabled},
    download_video_thumbnails=True,
    download_geotags=False,
    download_comments=False,
    save_metadata=True,
    compress_json=False,
    max_connection_attempts=3,
    request_timeout=30,
)

# Login if credentials provided
if ${JSON.stringify(instagramConfig.sessionId)}:
    L.load_session_from_file(${JSON.stringify(instagramConfig.sessionId.split('@')[0])})
elif ${JSON.stringify(instagramConfig.login?.username)} and ${JSON.stringify(instagramConfig.login?.password)}:
    L.login(${JSON.stringify(instagramConfig.login?.username)}, ${JSON.stringify(instagramConfig.login?.password)})

items = []
try:
    if "${type}" == "profile":
        profile = instaloader.Profile.from_username(L.context, "${target}")
        if ${limit} == 1:
            items.append(profile_to_dict(profile))
        else:
            for i, post in enumerate(profile.get_posts()):
                if i >= ${limit}: break
                items.append(post_to_dict(post))

    elif "${type}" == "hashtag":
        hashtag = instaloader.Hashtag.from_name(L.context, "${target}")
        for i, post in enumerate(hashtag.get_posts()):
            if i >= ${limit}: break
            items.append(post_to_dict(post))

    elif "${type}" == "post":
        post = instaloader.Post.from_shortcode(L.context, "${target}")
        items.append(post_to_dict(post))

    elif "${type}" == "reel":
        post = instaloader.Post.from_shortcode(L.context, "${target}")
        if post.typename == 'GraphVideo':
            items.append(post_to_dict(post))

    elif "${type}" == "stories":
        profile = instaloader.Profile.from_username(L.context, "${target}")
        for story in L.get_stories([profile.userid]):
            for item in story.get_items():
                items.append(story_item_to_dict(item))
                if len(items) >= ${limit}: break

    elif "${type}" == "highlights":
        profile = instaloader.Profile.from_username(L.context, "${target}")
        for highlight in profile.get_highlights():
            for item in highlight.get_items():
                items.append(story_item_to_dict(item))
                if len(items) >= ${limit}: break

    print(json.dumps(items, ensure_ascii=False, default=str))

except Exception as e:
    print(json.dumps({"error": str(e)}), file=sys.stderr)
    sys.exit(1)

def profile_to_dict(p):
    return {
        "id": str(p.userid),
        "type": "profile",
        "title": p.full_name or p.username,
        "description": p.biography,
        "url": f"https://www.instagram.com/{p.username}/",
        "author": {"id": str(p.userid), "name": p.username, "url": f"https://www.instagram.com/{p.username}/", "verified": p.is_verified},
        "stats": {"view": 0, "like": 0, "comment": 0, "share": 0},
        "duration": 0,
        "publishedAt": "",
        "tags": [],
        "thumbnails": [{"url": p.profile_pic_url, "width": 0, "height": 0}],
        "raw": {"username": p.username, "followers": p.followers, "followees": p.followees, "posts": p.mediacount}
    }

def post_to_dict(p):
    media = {}
    if p.is_video:
        media["video"] = p.video_url
    if p.url:
        media["image"] = p.url
    if p.thumbnail_src:
        media["thumbnail"] = p.thumbnail_src

    return {
        "id": p.shortcode,
        "type": "video" if p.is_video else "image",
        "title": p.caption or "",
        "description": p.caption or "",
        "url": f"https://www.instagram.com/p/{p.shortcode}/",
        "author": {"id": str(p.owner_id), "name": p.owner_username, "url": f"https://www.instagram.com/{p.owner_username}/", "verified": p.owner_profile.is_verified if p.owner_profile else False},
        "stats": {"view": p.video_view_count or 0, "like": p.likes, "comment": p.comments, "share": 0},
        "duration": p.video_duration or 0,
        "publishedAt": p.date_utc.isoformat() if p.date_utc else "",
        "tags": p.caption_hashtags,
        "thumbnails": [{"url": p.thumbnail_src or p.url, "width": 0, "height": 0}],
        "media": media,
        "raw": {"typename": p.typename, "location": str(p.location), "tagged_users": p.tagged_users}
    }

def story_item_to_dict(s):
    media = {}
    if s.is_video:
        media["video"] = s.video_url
    if s.url:
        media["image"] = s.url

    return {
        "id": s.mediaid,
        "type": "story",
        "title": "",
        "description": "",
        "url": f"https://www.instagram.com/stories/{s.owner_username}/{s.mediaid}/",
        "author": {"id": str(s.owner_id), "name": s.owner_username, "url": f"https://www.instagram.com/{s.owner_username}/", "verified": False},
        "stats": {"view": 0, "like": 0, "comment": 0, "share": 0},
        "duration": s.video_duration or 0,
        "publishedAt": s.date_utc.isoformat() if s.date_utc else "",
        "tags": [],
        "thumbnails": [{"url": s.url, "width": 0, "height": 0}],
        "media": media,
        "raw": {"typename": "GraphStory"}
    }
`;

    const proc = spawn('python3', ['-c', script], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '', stderr = '';
    proc.stdout.on('data', d => { stdout += d.toString(); });
    proc.stderr.on('data', d => { stderr += d.toString(); });

    proc.on('close', code => {
      if (code === 0) {
        try {
          const items = JSON.parse(stdout.trim());
          if (items.error) throw new Error(items.error);
          resolve(items);
        } catch (e) {
          reject(new Error(`Failed to parse instaloader output: ${e.message}`));
        }
      } else {
        reject(new Error(`instaloader failed: ${stderr}`));
      }
    });
  });
}

async function searchGraphQL(ctx, query, limit) {
  const { auth } = ctx;
  const client = await createClient('instagram', { headers: auth.getInstagramHeaders() });

  const variables = {
    data: {
      q: query,
      count: limit,
      search_surface: 'top_search_page',
    },
  };

  const response = await client.post(`${INSTAGRAM_GRAPHQL}`, {
    query_hash: 'a5a5b4e7d1c8e8f8a8b8c8d8e8f8a8b8', // search query hash
    variables: JSON.stringify(variables),
  }, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  const users = response?.data?.users || [];
  return users.slice(0, limit).map(u => ({
    id: u.user?.pk,
    type: 'profile',
    title: u.user?.full_name,
    description: u.user?.biography,
    url: `https://www.instagram.com/${u.user?.username}/`,
    author: { id: u.user?.pk, name: u.user?.username, url: `https://www.instagram.com/${u.user?.username}/`, verified: u.user?.is_verified },
    stats: { view: 0, like: 0, comment: 0, share: 0 },
    duration: 0,
    publishedAt: '',
    tags: [],
    thumbnails: u.user?.profile_pic_url ? [{ url: u.user.profile_pic_url, width: 0, height: 0 }] : [],
    raw: u,
  }));
}

export default { actions };