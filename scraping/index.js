/**
 * Scraping Engine - Main entry point
 * Exports all scrapers and utilities for programmatic use
 */
import youtubeScraper from './scripts/youtube.js';
import spotifyScraper from './scripts/spotify.js';
import tiktokScraper from './scripts/tiktok.js';
import twitterScraper from './scripts/twitter.js';
import instagramScraper from './scripts/instagram.js';
import genericScraper from './scripts/generic.js';
import { createClient } from './lib/http.js';
import { createAuth } from './lib/auth.js';
import { createDownloader } from './lib/downloader.js';
import { loadThemeWithEnv } from './lib/config.js';
import { createOutput, filterOutput, sortOutput } from './lib/parser.js';
import { saveOutput } from './lib/storage.js';

const scrapers = {
  youtube: youtubeScraper,
  spotify: spotifyScraper,
  tiktok: tiktokScraper,
  twitter: twitterScraper,
  instagram: instagramScraper,
  generic: genericScraper,
};

export {
  scrapers,
  createClient,
  createAuth,
  createDownloader,
  loadThemeWithEnv,
  createOutput,
  saveOutput,
  filterOutput,
  sortOutput,
};

export async function scrape(target, action, params = {}, options = {}) {
  if (!scrapers[target]) {
    throw new Error(`Unknown target: ${target}`);
  }
  const scraper = scrapers[target];
  if (!scraper.actions[action]) {
    throw new Error(`Unknown action "${action}" for ${target}`);
  }

  const theme = await loadThemeWithEnv(options.configPath);
  const auth = await createAuth(target);
  const downloader = options.download ? await createDownloader() : null;

  const ctx = {
    theme,
    auth,
    options: { ...options, ...params },
    downloader,
  };

  return scraper.actions[action](ctx);
}

export async function scrapeAndSave(target, action, params = {}, options = {}) {
  const items = await scrape(target, action, params, options);
  const output = createOutput(target, action, items);
  const saved = await saveOutput(output, {
    format: options.format || 'json',
    outputDir: options.outputDir || 'output',
    prefix: `${target}_${action}`,
  });
  return { output, saved };
}

export default {
  scrapers,
  scrape,
  scrapeAndSave,
  createClient,
  createAuth,
  createDownloader,
  loadThemeWithEnv,
  createOutput,
  saveOutput,
  filterOutput,
  sortOutput,
};