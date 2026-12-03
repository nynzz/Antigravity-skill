/**
 * Output parser & normalizer - converts platform-specific data to standard schema
 */
function uuidv4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

export const PlatformType = {
  YOUTUBE: 'youtube',
  SPOTIFY: 'spotify',
  TIKTOK: 'tiktok',
  TWITTER: 'twitter',
  INSTAGRAM: 'instagram',
  GENERIC: 'generic',
};

export const ItemType = {
  VIDEO: 'video',
  TRACK: 'track',
  POST: 'post',
  TWEET: 'tweet',
  REEL: 'reel',
  STORY: 'story',
  GENERIC: 'generic',
};

export function createStandardItem(platform, type, data) {
  const now = new Date().toISOString();
  return {
    id: data.id || uuidv4(),
    type,
    title: data.title || data.text || data.caption || '',
    description: data.description || data.caption || data.text || '',
    url: data.url || data.permalink || data.webUrl || '',
    author: normalizeAuthor(data.author, platform),
    stats: normalizeStats(data.stats, platform),
    duration: data.duration || data.length || 0,
    publishedAt: normalizeDate(data.publishedAt || data.createdAt || data.timestamp || now),
    tags: normalizeTags(data.tags, data.hashtags, data.keywords),
    thumbnails: normalizeThumbnails(data.thumbnails, data.images, data.thumbnail),
    media: data.media || {},
    raw: data.raw || data,
  };
}

function normalizeAuthor(author, platform) {
  if (!author) return { id: '', name: '', url: '', verified: false };
  return {
    id: author.id || author.userId || author.channelId || author.username || '',
    name: author.name || author.username || author.displayName || author.title || '',
    url: author.url || author.profileUrl || author.channelUrl || '',
    verified: author.verified || author.isVerified || false,
  };
}

function normalizeStats(stats, platform) {
  const base = { view: 0, like: 0, comment: 0, share: 0 };
  if (!stats) return base;
  return {
    view: stats.viewCount || stats.views || stats.playCount || stats.view || 0,
    like: stats.likeCount || stats.likes || stats.diggCount || stats.like || 0,
    comment: stats.commentCount || stats.comments || stats.replyCount || stats.comment || 0,
    share: stats.shareCount || stats.shares || stats.retweetCount || stats.share || 0,
  };
}

function normalizeDate(date) {
  if (!date) return new Date().toISOString();
  const d = new Date(date);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function normalizeTags(...sources) {
  const tags = new Set();
  for (const source of sources) {
    if (Array.isArray(source)) {
      source.forEach(t => tags.add(String(t).toLowerCase().trim()));
    } else if (typeof source === 'string') {
      source.split(/[\s,]+/).forEach(t => tags.add(t.toLowerCase().trim()));
    }
  }
  return Array.from(tags).filter(Boolean);
}

function normalizeThumbnails(thumbs, images, single) {
  const result = [];
  const add = (url, width, height) => {
    if (url) result.push({ url, width: width || 0, height: height || 0 });
  };
  if (Array.isArray(thumbs)) {
    thumbs.forEach(t => add(t.url || t, t.width, t.height));
  }
  if (Array.isArray(images)) {
    images.forEach(i => add(i.url || i, i.width, i.height));
  }
  if (single) add(single.url || single, single.width, single.height);
  return result.length ? result : [{ url: '', width: 0, height: 0 }];
}

export function createOutput(platform, action, items) {
  return {
    platform,
    action,
    timestamp: new Date().toISOString(),
    count: items.length,
    data: items.map(item =>
      typeof item === 'object' && item.id ? item : createStandardItem(platform, ItemType.GENERIC, item)
    ),
  };
}

export function mergeOutputs(outputs) {
  if (!outputs.length) return createOutput('multi', 'merge', []);
  const allData = outputs.flatMap(o => o.data);
  return {
    platform: 'multi',
    action: 'merge',
    timestamp: new Date().toISOString(),
    count: allData.length,
    data: allData,
  };
}

export function filterOutput(output, filters = {}) {
  let data = output.data;
  if (filters.type) data = data.filter(d => d.type === filters.type);
  if (filters.minViews) data = data.filter(d => d.stats.view >= filters.minViews);
  if (filters.minLikes) data = data.filter(d => d.stats.like >= filters.minLikes);
  if (filters.since) data = data.filter(d => new Date(d.publishedAt) >= new Date(filters.since));
  if (filters.until) data = data.filter(d => new Date(d.publishedAt) <= new Date(filters.until));
  if (filters.hasMedia) data = data.filter(d => d.media && Object.keys(d.media).length);
  if (filters.query) {
    const q = filters.query.toLowerCase();
    data = data.filter(d =>
      d.title.toLowerCase().includes(q) ||
      d.description.toLowerCase().includes(q) ||
      d.tags.some(t => t.includes(q))
    );
  }
  return { ...output, count: data.length, data };
}

export function sortOutput(output, field = 'publishedAt', desc = true) {
  const data = [...output.data].sort((a, b) => {
    let va = a[field], vb = b[field];
    if (typeof va === 'string') va = new Date(va).getTime();
    if (typeof vb === 'string') vb = new Date(vb).getTime();
    return desc ? vb - va : va - vb;
  });
  return { ...output, data };
}