/**
 * HTTP Client with rate limiting, retry, proxy rotation, cookie jar
 * Used by all scrapers for consistent network behavior
 */
import axios, { AxiosError, isAxiosError } from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import proxyAgent from 'proxy-agent';
const { HttpsProxyAgent } = proxyAgent;
import Bottleneck from 'bottleneck';
import pLimit from 'p-limit';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadTheme } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let themeCache = null;
async function getTheme() {
  if (!themeCache) {
    themeCache = await loadTheme();
  }
  return themeCache;
}

class RateLimiter {
  constructor(ratePerSec = 1, burst = 3) {
    this.limiter = new Bottleneck({
      minTime: 1000 / ratePerSec,
      maxConcurrent: burst,
      reservoir: burst,
      reservoirRefreshAmount: burst,
      reservoirRefreshInterval: 1000,
    });
  }

  async schedule(fn) {
    return this.limiter.schedule(fn);
  }

  async wrap(fn) {
    return (...args) => this.schedule(() => fn(...args));
  }
}

class ProxyRotator {
  constructor(proxies = [], rotate = true) {
    this.proxies = proxies;
    this.rotate = rotate;
    this.index = 0;
  }

  getAgent() {
    if (!this.proxies.length) return null;
    const proxy = this.proxies[this.index];
    this.index = (this.index + 1) % this.proxies.length;
    return new HttpsProxyAgent(proxy);
  }

  add(proxy) {
    this.proxies.push(proxy);
  }

  remove(proxy) {
    this.proxies = this.proxies.filter(p => p !== proxy);
  }
}

class HttpClient {
  constructor(options = {}) {
    this.options = options;
    this.jar = new CookieJar();
    this.client = wrapper(axios.create({
      jar: this.jar,
      timeout: options.timeout || 30000,
      headers: options.headers || {},
      validateStatus: (status) => status < 500,
    }));
    this.proxyRotator = new ProxyRotator(options.proxy?.list || [], options.proxy?.rotate);
    this.limiter = new RateLimiter(options.rateLimit || 1, options.rateLimitBurst || 3);
    this.maxRetries = options.maxRetries || 3;
    this.retryBackoff = options.retryBackoff || 2000;
    this.setupInterceptors();
  }

  setupInterceptors() {
    this.client.interceptors.request.use(async (config) => {
      const agent = this.proxyRotator.getAgent();
      if (agent) {
        config.httpAgent = agent;
        config.httpsAgent = agent;
      }
      return config;
    });

    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        const config = error.config;
        if (!config || config.__retryCount >= this.maxRetries) {
          throw error;
        }
        config.__retryCount = (config.__retryCount || 0) + 1;
        const delay = this.retryBackoff * Math.pow(2, config.__retryCount - 1);
        await new Promise(r => setTimeout(r, delay));
        return this.client(config);
      }
    );
  }

  async request(method, url, data, config = {}) {
    return this.limiter.schedule(async () => {
      const response = await this.client({
        method,
        url,
        data,
        ...config,
      });
      return response.data;
    });
  }

  get(url, config) { return this.request('GET', url, null, config); }
  post(url, data, config) { return this.request('POST', url, data, config); }
  put(url, data, config) { return this.request('PUT', url, data, config); }
  patch(url, data, config) { return this.request('PATCH', url, data, config); }
  delete(url, config) { return this.request('DELETE', url, null, config); }

  setCookies(url, cookies) {
    return this.jar.setCookieSync(cookies, url);
  }

  getCookies(url) {
    return this.jar.getCookiesSync(url);
  }

  clearCookies() {
    this.jar = new CookieJar();
    this.client = wrapper(axios.create({
      jar: this.jar,
      timeout: this.options.timeout || 30000,
      headers: this.options.headers || {},
    }));
    this.setupInterceptors();
  }
}

const clients = new Map();

export async function createClient(domain, customOptions = {}) {
  const theme = await getTheme();
  const global = theme.global || {};
  const domainConfig = theme[domain] || {};

  const options = {
    rateLimit: domainConfig.rateLimit || global.rateLimit || 1,
    rateLimitBurst: domainConfig.rateLimitBurst || global.rateLimitBurst || 3,
    timeout: global.timeout || 30000,
    maxRetries: global.maxRetries || 3,
    retryBackoff: global.retryBackoff || 2000,
    proxy: global.proxy || { enabled: false, list: [] },
    headers: {
      'User-Agent': global.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      ...global.headers,
      ...customOptions.headers,
    },
  };

  const key = domain + JSON.stringify(customOptions.headers || {});
  if (!clients.has(key)) {
    clients.set(key, new HttpClient(options));
  }
  return clients.get(key);
}

export async function fetchWithRetry(url, options = {}) {
  const domain = new URL(url).hostname;
  const client = await createClient(domain, options);
  const method = (options.method || 'GET').toLowerCase();
  return client[method](url, options.data, options.config);
}

export { HttpClient, RateLimiter, ProxyRotator };