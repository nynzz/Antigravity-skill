/**
 * Authentication manager - handles API keys, OAuth, cookies, bearer tokens
 */
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadTheme } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const tokenCache = new Map();

export class AuthManager {
  constructor(domain) {
    this.domain = domain;
    this.config = null;
  }

  async init() {
    const theme = await loadTheme();
    this.config = theme[this.domain] || {};
    return this;
  }

  // API Key auth
  getApiKey() {
    return this.config.apiKey || process.env[`${this.domain.toUpperCase()}_API_KEY`] || '';
  }

  // Bearer token
  getBearerToken() {
    return this.config.bearerToken || process.env[`${this.domain.toUpperCase()}_BEARER_TOKEN`] || '';
  }

  // OAuth2 - Spotify style
  async getSpotifyToken() {
    if (tokenCache.has('spotify') && tokenCache.get('spotify').expiry > Date.now()) {
      return tokenCache.get('spotify').accessToken;
    }
    const { clientId, clientSecret } = this.config;
    if (!clientId || !clientSecret) return null;

    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: 'grant_type=client_credentials',
    });
    const data = await response.json();
    if (data.access_token) {
      tokenCache.set('spotify', {
        accessToken: data.access_token,
        expiry: Date.now() + (data.expires_in - 60) * 1000,
      });
      return data.access_token;
    }
    return null;
  }

  // Cookie-based auth (Twitter, Instagram, etc.)
  async loadCookies(cookieFile) {
    try {
      const content = await fs.readFile(cookieFile, 'utf-8');
      return JSON.parse(content);
    } catch {
      return null;
    }
  }

  async saveCookies(cookieFile, cookies) {
    await fs.writeFile(cookieFile, JSON.stringify(cookies, null, 2), 'utf-8');
  }

  // YouTube innerTube context
  getInnerTubeContext() {
    return {
      client: {
        clientName: this.config.innerTubeClient || 'WEB',
        clientVersion: '2.20240101.00.00',
        hl: 'en',
        gl: 'US',
      },
      user: {},
      request: {
        useSsl: true,
        internalExperimentFlags: [],
        consistencyTokenJars: [],
      },
    };
  }

  // Generic headers for authenticated requests
  getAuthHeaders() {
    const headers = {};
    const apiKey = this.getApiKey();
    const bearer = this.getBearerToken();
    if (apiKey) headers['X-API-Key'] = apiKey;
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    return headers;
  }

  // Spotify specific
  async getSpotifyHeaders() {
    const token = await this.getSpotifyToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  // Twitter/X specific
  getTwitterHeaders() {
    const bearer = this.getBearerToken();
    return bearer ? { Authorization: `Bearer ${bearer}` } : {};
  }

  // Instagram specific
  getInstagramHeaders() {
    const sessionId = this.config.sessionId || process.env.INSTAGRAM_SESSION_ID;
    return sessionId ? { Cookie: `sessionid=${sessionId}` } : {};
  }
}

export async function createAuth(domain) {
  const auth = new AuthManager(domain);
  await auth.init();
  return auth;
}

export function clearTokenCache(domain = null) {
  if (domain) tokenCache.delete(domain);
  else tokenCache.clear();
}