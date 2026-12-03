/**
 * Generic Scraper - Playwright (dynamic) + Cheerio (static)
 * Actions: scrape, scrape_multiple, paginate, infinite_scroll, form_submit
 */
import { createClient } from '../lib/http.js';
import { createOutput } from '../lib/parser.js';
import * as cheerio from 'cheerio';
import fs from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';

let playwright = null;
async function getPlaywright() {
  if (!playwright) {
    playwright = await import('playwright');
  }
  return playwright;
}

/**
 * Follow redirects + resolve common file hosts (MediaFire, etc.) to a direct download URL.
 * Returns { finalUrl, directUrl, filename, status }.
 */
async function resolveDirectLink(rawUrl) {
  const client = await createClient('generic');
  // Follow redirect chain manually to capture final URL
  let url = rawUrl;
  let res;
  for (let i = 0; i < 10; i++) {
    res = await client.get(url, { maxRedirects: 0, validateStatus: s => s >= 200 && s < 400 });
    // client returns body only; we need headers -> do raw axios via request config
    // Fallback: use HEAD-like redirect detection
    break;
  }

  // Use axios directly for redirect header inspection
  const axiosMod = await import('axios');
  const ax = axiosMod.default;
  let current = rawUrl;
  let lastResponse;
  for (let i = 0; i < 10; i++) {
    lastResponse = await ax.get(current, {
      maxRedirects: 0,
      validateStatus: s => s >= 200 && s < 400,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      responseType: 'text',
      timeout: 30000,
    });
    if (lastResponse.status >= 300 && lastResponse.status < 400 && lastResponse.headers.location) {
      current = new URL(lastResponse.headers.location, current).href;
      continue;
    }
    break;
  }

  const finalUrl = current;
  const host = (() => { try { return new URL(finalUrl).hostname; } catch { return ''; } })();

  // MediaFire: extract direct download link from file page
  if (host.includes('mediafire.com')) {
    let html = lastResponse?.data;
    if (typeof html !== 'string') {
      const r = await ax.get(finalUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, responseType: 'text' });
      html = r.data;
    }
    const m = html.match(/https:\/\/download[0-9]*\.mediafire\.com\/[^"'\s<>]+/);
    if (m) {
      const directUrl = m[0];
      const filename = decodeURIComponent(directUrl.split('/').pop().split('?')[0]);
      return { finalUrl, directUrl, filename, host: 'mediafire' };
    }
    // try the newer scrape endpoint pattern
    const idMatch = finalUrl.match(/file\/([a-z0-9]+)\//i);
    if (idMatch) {
      const api = `https://www.mediafire.com/api/1.5/file/get_links.php?link_type=direct_download&quick_key=${idMatch[1]}&response_format=json`;
      const r = await ax.get(api, { responseType: 'json' });
      const link = r.data?.response?.links?.[0]?.direct_download;
      if (link) {
        return { finalUrl, directUrl: link, filename: decodeURIComponent(link.split('/').pop()), host: 'mediafire' };
      }
    }
    return { finalUrl, directUrl: null, filename: null, host: 'mediafire', error: 'direct link not found (may be behind captcha)' };
  }

  // Generic: if final response is a file (content-disposition/octet-stream), treat finalUrl as direct
  const cd = lastResponse?.headers?.['content-disposition'] || '';
  const ct = lastResponse?.headers?.['content-type'] || '';
  let filename = null;
  const cdMatch = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)/i);
  if (cdMatch) filename = decodeURIComponent(cdMatch[1]);
  const isFile = /octet-stream|application\/(vnd\.android\.package-archive|zip|x-zip)/i.test(ct) || !!cdMatch;
  return {
    finalUrl,
    directUrl: isFile ? finalUrl : null,
    filename: filename || decodeURIComponent(finalUrl.split('/').pop().split('?')[0]),
    host,
    contentType: ct,
    isFile,
  };
}

function downloadToFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const proc = spawn('curl', ['-L', '--fail', '-o', destPath, url], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    proc.stderr.on('data', d => { err += d.toString(); });
    proc.on('close', code => code === 0 ? resolve(destPath) : reject(new Error(`curl failed (${code}): ${err}`)));
    proc.on('error', reject);
  });
}

export const actions = {
  // Resolve redirects + file host direct link WITHOUT downloading
  async resolve(ctx) {
    const { options } = ctx;
    if (!options.url) throw new Error('resolve requires --url parameter');
    const r = await resolveDirectLink(options.url);
    return [{
      id: r.directUrl || r.finalUrl,
      type: 'file',
      title: r.filename || 'unknown',
      description: `resolved via ${r.host || 'direct'}`,
      url: r.directUrl || r.finalUrl,
      author: { id: '', name: r.host || '', url: r.finalUrl, verified: false },
      stats: { view: 0, like: 0, comment: 0, share: 0 },
      duration: 0,
      publishedAt: new Date().toISOString(),
      tags: r.host ? [r.host] : [],
      thumbnails: [],
      media: { finalUrl: r.finalUrl, directUrl: r.directUrl },
      raw: r,
    }];
  },

  // Resolve + download a file (apk/zip/mp4/pdf...) following redirects and file hosts
  async file(ctx) {
    const { options, theme } = ctx;
    if (!options.url) throw new Error('file requires --url parameter');
    const r = await resolveDirectLink(options.url);
    if (!r.directUrl) throw new Error(`Could not resolve direct link (${r.host}): ${r.error || 'unknown'}`);

    const outDir = options.outputDir ? path.join(options.outputDir, 'media') : (theme.global?.downloadDir || 'output/media');
    await fs.mkdir(outDir, { recursive: true });
    const filename = options.filename || r.filename || `download_${Date.now()}`;
    const dest = path.join(outDir, filename);

    await downloadToFile(r.directUrl, dest);
    const stat = await fs.stat(dest);

    return [{
      id: r.directUrl,
      type: 'file',
      title: filename,
      description: `downloaded from ${r.host || 'direct'}`,
      url: r.directUrl,
      author: { id: '', name: r.host || '', url: r.finalUrl, verified: false },
      stats: { view: 0, like: 0, comment: 0, share: 0 },
      duration: 0,
      publishedAt: new Date().toISOString(),
      tags: r.host ? [r.host] : [],
      thumbnails: [],
      media: { path: dest, bytes: stat.size, finalUrl: r.finalUrl, directUrl: r.directUrl },
      raw: r,
    }];
  },

  async scrape(ctx) {
    const { options, theme } = ctx;
    const url = options.url;
    const selector = options.selector;
    const waitFor = options.waitFor || options.selector;
    const scroll = parseInt(options.scroll || '0');
    const genericConfig = theme.generic || {};

    if (!url) throw new Error('Generic scrape requires --url parameter');
    if (!selector) throw new Error('Generic scrape requires --selector parameter');

    if (genericConfig.stealth || options.dynamic) {
      return scrapeDynamic(ctx, url, selector, waitFor, scroll, genericConfig);
    }
    return scrapeStatic(ctx, url, selector);
  },

  async scrape_multiple(ctx) {
    const { options, theme } = ctx;
    const urls = options.urls?.split(',') || [];
    const selector = options.selector;
    const waitFor = options.waitFor || options.selector;
    const genericConfig = theme.generic || {};

    if (!urls.length) throw new Error('scrape_multiple requires --urls (comma-separated)');
    if (!selector) throw new Error('scrape_multiple requires --selector parameter');

    const results = [];
    for (const url of urls) {
      try {
        const items = genericConfig.stealth || options.dynamic
          ? await scrapeDynamic(ctx, url.trim(), selector, waitFor, 0, genericConfig)
          : await scrapeStatic(ctx, url.trim(), selector);
        results.push({ url: url.trim(), items });
      } catch (e) {
        results.push({ url: url.trim(), error: e.message });
      }
    }
    return results.flatMap(r => r.items || []);
  },

  async paginate(ctx) {
    const { options, theme } = ctx;
    const baseUrl = options.url;
    const selector = options.selector;
    const nextSelector = options.nextSelector;
    const maxPages = parseInt(options.maxPages || '5');
    const genericConfig = theme.generic || {};

    if (!baseUrl) throw new Error('Paginate requires --url parameter');
    if (!selector) throw new Error('Paginate requires --selector parameter');
    if (!nextSelector) throw new Error('Paginate requires --nextSelector parameter');

    return scrapePaginated(ctx, baseUrl, selector, nextSelector, maxPages, genericConfig);
  },

  async infinite_scroll(ctx) {
    const { options, theme } = ctx;
    const url = options.url;
    const selector = options.selector;
    const maxScrolls = parseInt(options.maxScrolls || '10');
    const scrollDelay = parseInt(options.scrollDelay || '1000');
    const genericConfig = theme.generic || {};

    if (!url) throw new Error('Infinite scroll requires --url parameter');
    if (!selector) throw new Error('Infinite scroll requires --selector parameter');

    return scrapeInfiniteScroll(ctx, url, selector, maxScrolls, scrollDelay, genericConfig);
  },

  async form_submit(ctx) {
    const { options } = ctx;
    const url = options.url;
    const formData = options.formData ? JSON.parse(options.formData) : {};
    const selector = options.selector;
    const waitFor = options.waitFor;

    if (!url) throw new Error('Form submit requires --url parameter');
    if (Object.keys(formData).length === 0) throw new Error('Form submit requires --formData JSON');

    return submitForm(ctx, url, formData, selector, waitFor);
  },
};

async function scrapeStatic(ctx, url, selector) {
  const { options } = ctx;
  const client = await createClient('generic');
  const response = await client.get(url);
  const $ = cheerio.load(response);
  const elements = $(selector);

  return elements.map((i, el) => extractElement($, el, selector)).get();
}

async function scrapeDynamic(ctx, url, selector, waitFor, scroll, config) {
  const { chromium } = await getPlaywright();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: config.viewport || { width: 1280, height: 720 },
    userAgent: config.userAgent,
  });

  if (config.blockResources?.length) {
    await context.route('**/*', route => {
      const resourceType = route.request().resourceType();
      if (config.blockResources.includes(resourceType)) {
        return route.abort();
      }
      route.continue();
    });
  }

  const page = await context.newPage();
  await page.goto(url, { waitUntil: config.waitUntil || 'networkidle', timeout: 60000 });

  if (waitFor) {
    await page.waitForSelector(waitFor, { timeout: 30000 }).catch(() => {});
  }

  for (let i = 0; i < scroll; i++) {
    await page.evaluate(() => window.scrollBy(0, document.body.scrollHeight));
    await page.waitForTimeout(1000);
  }

  const html = await page.content();
  await browser.close();

  const $ = cheerio.load(html);
  const elements = $(selector);
  return elements.map((i, el) => extractElement($, el, selector)).get();
}

async function scrapePaginated(ctx, baseUrl, selector, nextSelector, maxPages, config) {
  const { chromium } = await getPlaywright();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const allItems = [];

  for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
    const url = pageNum === 1 ? baseUrl : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}page=${pageNum}`;
    await page.goto(url, { waitUntil: config.waitUntil || 'networkidle' });

    const items = await page.$$eval(selector, els => els.map(el => extractElementFromNode(el)));
    allItems.push(...items);

    const nextExists = await page.$(nextSelector).catch(() => null);
    if (!nextExists) break;

    await page.click(nextSelector);
    await page.waitForTimeout(2000);
  }

  await browser.close();
  return allItems;
}

async function scrapeInfiniteScroll(ctx, url, selector, maxScrolls, scrollDelay, config) {
  const { chromium } = await getPlaywright();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.goto(url, { waitUntil: config.waitUntil || 'networkidle' });

  let previousCount = 0;
  for (let i = 0; i < maxScrolls; i++) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(scrollDelay);

    const count = await page.$eval(selector, els => els.length).catch(() => 0);
    if (count === previousCount) break;
    previousCount = count;
  }

  const items = await page.$$eval(selector, els => els.map(el => extractElementFromNode(el)));
  await browser.close();
  return items;
}

async function submitForm(ctx, url, formData, selector, waitFor) {
  const { chromium } = await getPlaywright();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.goto(url, { waitUntil: 'networkidle' });

  for (const [name, value] of Object.entries(formData)) {
    await page.fill(`[name="${name}"]`, String(value)).catch(() => {});
  }

  if (selector) {
    await page.click(selector);
  }

  if (waitFor) {
    await page.waitForSelector(waitFor, { timeout: 30000 }).catch(() => {});
  }

  const html = await page.content();
  await browser.close();

  const $ = cheerio.load(html);
  const elements = $(selector || 'body');
  return elements.map((i, el) => extractElement($, el, selector || 'body')).get();
}

function extractElement($, el, selector) {
  const $el = $(el);
  const result = { selector };

  // Extract text
  result.text = $el.text().trim();

  // Extract HTML
  result.html = $el.html();

  // Extract attributes
  result.attributes = {};
  for (const attr of el.attribs) {
    result.attributes[attr.name] = attr.value;
  }

  // Extract links
  result.links = [];
  $el.find('a[href]').each((i, a) => {
    result.links.push({ text: $(a).text().trim(), href: $(a).attr('href') });
  });

  // Extract images
  result.images = [];
  $el.find('img[src]').each((i, img) => {
    result.images.push({ src: $(img).attr('src'), alt: $(img).attr('alt') });
  });

  // Extract data-* attributes
  result.data = {};
  for (const [key, value] of Object.entries(el.attribs)) {
    if (key.startsWith('data-')) {
      result.data[key.slice(5)] = value;
    }
  }

  return result;
}

function extractElementFromNode(el) {
  // For Playwright evaluate - simplified extraction
  return {
    text: el.innerText?.trim(),
    html: el.innerHTML,
    tagName: el.tagName,
    className: el.className,
    id: el.id,
    href: el.href,
    src: el.src,
    attributes: Object.fromEntries(
      Array.from(el.attributes).map(a => [a.name, a.value])
    ),
  };
}

export default { actions };