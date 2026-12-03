/**
 * Spotify Scraper - Spotify Web API (pure HTTP, no Python dependency)
 * Actions: playlist, album, artist, track, search, user_playlists, saved_tracks, recommendations
 *
 * Auth: set clientId/clientSecret in theme.json (Client Credentials flow)
 *       or provide a bearer token via SPOTIFY_BEARER_TOKEN / theme.spotify.bearerToken
 */
import { createClient } from '../lib/http.js';

const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

let tokenCache = { token: null, exp: 0 };

async function getToken(ctx) {
  const { theme, auth } = ctx;
  const cfg = theme.spotify || {};

  // explicit bearer wins
  const explicit = cfg.bearerToken || process.env.SPOTIFY_BEARER_TOKEN || auth?.getBearerToken?.();
  if (explicit) return explicit;

  if (tokenCache.token && tokenCache.exp > Date.now()) return tokenCache.token;

  const clientId = cfg.clientId || process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = cfg.clientSecret || process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('Spotify auth required: set spotify.clientId/clientSecret in theme.json (or SPOTIFY_BEARER_TOKEN)');
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const client = await createClient('spotify');
  const data = await client.post(TOKEN_URL, 'grant_type=client_credentials', {
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });

  if (!data.access_token) throw new Error('Spotify token request failed');
  tokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in - 60) * 1000 };
  return tokenCache.token;
}

async function api(ctx, endpoint, params = {}) {
  const token = await getToken(ctx);
  const client = await createClient('spotify');
  const qs = new URLSearchParams(params).toString();
  const url = `${API}${endpoint}${qs ? `?${qs}` : ''}`;
  return client.get(url, { headers: { Authorization: `Bearer ${token}` } });
}

function extractId(input, type) {
  if (!input) return null;
  // bare id
  if (/^[A-Za-z0-9]{22}$/.test(input)) return input;
  const re = new RegExp(`${type}\\/([A-Za-z0-9]+)`);
  const m = String(input).match(re);
  return m ? m[1] : input;
}

function fmtTrack(t, albumOverride) {
  if (!t) return null;
  const artists = t.artists || [];
  const album = albumOverride || t.album || {};
  return {
    id: t.id,
    type: 'track',
    title: t.name,
    description: [artists.map(a => a.name).join(', '), album.name].filter(Boolean).join(' — '),
    url: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
    author: {
      id: artists[0]?.id,
      name: artists[0]?.name,
      url: artists[0]?.external_urls?.spotify,
      verified: true,
    },
    stats: { view: t.popularity || 0, like: 0, comment: 0, share: 0 },
    duration: Math.round((t.duration_ms || 0) / 1000),
    publishedAt: album.release_date ? new Date(album.release_date).toISOString() : new Date().toISOString(),
    tags: [album.album_type, ...artists.map(a => a.name)].filter(Boolean),
    thumbnails: (album.images || []).map(i => ({ url: i.url, width: i.width, height: i.height })),
    media: { preview: t.preview_url || undefined },
    raw: t,
  };
}

function fmtAlbum(a) {
  const artists = a.artists || [];
  return {
    id: a.id, type: 'album', title: a.name, description: artists.map(x => x.name).join(', '),
    url: a.external_urls?.spotify || `https://open.spotify.com/album/${a.id}`,
    author: { id: artists[0]?.id, name: artists[0]?.name, url: artists[0]?.external_urls?.spotify, verified: true },
    stats: { view: a.popularity || 0, like: 0, comment: 0, share: 0 },
    duration: Math.round((a.tracks?.items || []).reduce((s, t) => s + (t.duration_ms || 0), 0) / 1000),
    publishedAt: a.release_date ? new Date(a.release_date).toISOString() : new Date().toISOString(),
    tags: [a.album_type, ...artists.map(x => x.name)].filter(Boolean),
    thumbnails: (a.images || []).map(i => ({ url: i.url, width: i.width, height: i.height })),
    raw: a,
  };
}

function fmtArtist(a) {
  return {
    id: a.id, type: 'artist', title: a.name, description: (a.genres || []).join(', '),
    url: a.external_urls?.spotify || `https://open.spotify.com/artist/${a.id}`,
    author: { id: a.id, name: a.name, url: a.external_urls?.spotify, verified: true },
    stats: { view: a.followers?.total || 0, like: a.popularity || 0, comment: 0, share: 0 },
    duration: 0, publishedAt: new Date().toISOString(),
    tags: a.genres || [],
    thumbnails: (a.images || []).map(i => ({ url: i.url, width: i.width, height: i.height })),
    raw: a,
  };
}

function fmtPlaylist(p) {
  const owner = p.owner || {};
  return {
    id: p.id, type: 'playlist', title: p.name, description: p.description || '',
    url: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
    author: { id: owner.id, name: owner.display_name || owner.id, url: owner.external_urls?.spotify, verified: false },
    stats: { view: p.followers?.total || 0, like: 0, comment: 0, share: 0 },
    duration: 0, publishedAt: new Date().toISOString(),
    tags: ['playlist', owner.display_name].filter(Boolean),
    thumbnails: (p.images || []).map(i => ({ url: i.url, width: i.width, height: i.height })),
    raw: p,
  };
}

export const actions = {
  async playlist(ctx) {
    const { options, theme } = ctx;
    const id = extractId(options.url || options.playlistId || options.id, 'playlist');
    if (!id) throw new Error('Playlist requires --url or --playlistId');
    const limit = options.limit || 100;
    const market = options.market || theme.spotify?.market || 'ID';
    const items = [];
    let offset = 0;
    while (items.length < limit) {
      const page = await api(ctx, `/playlists/${id}/tracks`, {
        limit: Math.min(100, limit - items.length), offset, market,
        fields: 'items(track(id,name,artists,album,popularity,duration_ms,external_urls,preview_url)),next,total',
      });
      if (!page.items?.length) break;
      items.push(...page.items.map(i => fmtTrack(i.track)).filter(Boolean));
      if (!page.next) break;
      offset += 100;
    }
    return items.slice(0, limit);
  },

  async album(ctx) {
    const { options, theme } = ctx;
    const id = extractId(options.id || options.albumId || options.url, 'album');
    if (!id) throw new Error('Album requires --id, --albumId, or --url');
    const market = options.market || theme.spotify?.market || 'ID';
    const album = await api(ctx, `/albums/${id}`, { market });
    const tracks = album.tracks?.items || [];
    return tracks.slice(0, options.limit || 50).map(t => fmtTrack(t, album)).filter(Boolean);
  },

  async artist(ctx) {
    const { options, theme } = ctx;
    const id = extractId(options.id || options.artistId || options.url, 'artist');
    if (!id) throw new Error('Artist requires --id, --artistId, or --url');
    const market = options.market || theme.spotify?.market || 'ID';
    const resp = await api(ctx, `/artists/${id}/top-tracks`, { market });
    return (resp.tracks || []).map(t => fmtTrack(t)).filter(Boolean);
  },

  async track(ctx) {
    const { options, theme } = ctx;
    const id = extractId(options.id || options.trackId || options.url, 'track');
    if (!id) throw new Error('Track requires --id, --trackId, or --url');
    const market = options.market || theme.spotify?.market || 'ID';
    const t = await api(ctx, `/tracks/${id}`, { market });
    return [fmtTrack(t)].filter(Boolean);
  },

  async search(ctx) {
    const { options, theme } = ctx;
    const q = options.query || options.q;
    if (!q) throw new Error('Search requires --query or --q');
    const type = options.type || 'track';
    const limit = Math.min(options.limit || 50, 50);
    const market = options.market || theme.spotify?.market || 'ID';
    const resp = await api(ctx, '/search', { q, type, limit, market });
    const key = `${type}s`;
    const items = resp[key]?.items || [];
    const map = { track: fmtTrack, album: fmtAlbum, artist: fmtArtist, playlist: fmtPlaylist };
    return items.map(map[type] || fmtTrack).filter(Boolean);
  },

  async user_playlists(ctx) {
    const { options } = ctx;
    const userId = options.userId || options.username || options.id;
    if (!userId) throw new Error('user_playlists requires --userId');
    const limit = options.limit || 50;
    const items = [];
    let offset = 0;
    while (items.length < limit) {
      const page = await api(ctx, `/users/${encodeURIComponent(userId)}/playlists`, { limit: 50, offset });
      if (!page.items?.length) break;
      items.push(...page.items.map(fmtPlaylist));
      if (!page.next) break;
      offset += 50;
    }
    return items.slice(0, limit);
  },

  async saved_tracks(ctx) {
    const { options, theme } = ctx;
    const limit = options.limit || 50;
    const market = options.market || theme.spotify?.market || 'ID';
    const items = [];
    let offset = 0;
    while (items.length < limit) {
      const page = await api(ctx, '/me/tracks', { limit: 50, offset, market });
      if (!page.items?.length) break;
      items.push(...page.items.map(i => fmtTrack(i.track)).filter(Boolean));
      if (!page.next) break;
      offset += 50;
    }
    return items.slice(0, limit);
  },

  async recommendations(ctx) {
    const { options, theme } = ctx;
    const limit = Math.min(options.limit || 50, 100);
    const market = options.market || theme.spotify?.market || 'ID';
    const resp = await api(ctx, '/recommendations', {
      seed_tracks: (options.seedTracks || '').split(',').filter(Boolean).slice(0, 5).join(','),
      seed_artists: (options.seedArtists || '').split(',').filter(Boolean).slice(0, 5).join(','),
      seed_genres: (options.seedGenres || '').split(',').filter(Boolean).slice(0, 5).join(','),
      limit, market,
    });
    return (resp.tracks || []).map(t => fmtTrack(t)).filter(Boolean);
  },
};

export default { actions };
