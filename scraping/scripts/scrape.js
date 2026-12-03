#!/usr/bin/env node
/**
 * Scraping Engine CLI - Main orchestrator
 * Usage: node scripts/scrape.js --target youtube --action trending --region ID --limit 10 --download
 *
 * Targets are loaded lazily so a broken/optional platform never blocks the others.
 */
import { program } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import path from 'path';

import { loadThemeWithEnv } from '../lib/config.js';
import { createOutput, filterOutput, sortOutput } from '../lib/parser.js';
import { saveOutput } from '../lib/storage.js';
import { createDownloader } from '../lib/downloader.js';
import { createAuth } from '../lib/auth.js';

const KNOWN_TARGETS = ['youtube', 'spotify', 'tiktok', 'twitter', 'instagram', 'generic'];

const DYNAMIC_OPTIONS = [
  'query', 'q', 'url', 'urls', 'id', 'videoId', 'playlistId', 'channelId', 'albumId',
  'artistId', 'trackId', 'userId', 'username', 'user', 'hashtag', 'tag', 'shortcode',
  'musicId', 'listId', 'tweetId', 'region', 'market', 'type', 'selector', 'nextSelector',
  'waitFor', 'scroll', 'maxPages', 'maxScrolls', 'scrollDelay', 'formData', 'dynamic',
  'seedTracks', 'seedArtists', 'seedGenres',
];

program
  .name('scrape')
  .description('Modular scraping engine: YouTube, Spotify, TikTok, Twitter/X, Instagram, generic')
  .version('1.0.0')
  .allowUnknownOption(true)
  .requiredOption('-t, --target <platform>', 'Target: youtube, spotify, tiktok, twitter, instagram, generic')
  .requiredOption('-a, --action <action>', 'Action (depends on target)')
  .option('-l, --limit <number>', 'Max items', '50')
  .option('--download', 'Download media files', false)
  .option('--quality <quality>', 'Video quality (720p, 1080p, 4k, best)', '720p')
  .option('--audio-only', 'Download audio only', false)
  .option('--format <format>', 'Output: json, csv, sqlite, all', 'json')
  .option('--output-dir <dir>', 'Output directory', 'output')
  .option('--filter <json>', 'Filter results (JSON string)')
  .option('--sort <field>', 'Sort by field', 'publishedAt')
  .option('--config <path>', 'Path to theme.json')
  .option('--cookies <file>', 'Cookie file for yt-dlp')
  .option('--cookies-from-browser <browser>', 'Load cookies from browser (chrome, firefox, edge)')
  .option('--verbose', 'Verbose logging', false);

program.parse();

const cliOpts = program.opts();
const target = String(cliOpts.target).toLowerCase();
const action = String(cliOpts.action).toLowerCase();

if (!KNOWN_TARGETS.includes(target)) {
  console.error(chalk.red(`Unknown target: ${target}. Available: ${KNOWN_TARGETS.join(', ')}`));
  process.exit(1);
}

// Collect dynamic/extra params from argv (--key value)
function collectExtraParams() {
  const argv = process.argv.slice(2);
  const params = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      params[key] = next;
      i++;
    } else {
      params[key] = true;
    }
  }
  return params;
}

const extra = collectExtraParams();

async function loadScraper(name) {
  const mod = await import(`./${name}.js`);
  return mod.default || mod;
}

async function main() {
  const spinner = ora(`Loading ${target} scraper...`).start();

  try {
    const theme = await loadThemeWithEnv(cliOpts.config);
    const scraper = await loadScraper(target);

    if (!scraper.actions || !scraper.actions[action]) {
      spinner.fail(chalk.red(`Unknown action "${action}" for ${target}. Available: ${Object.keys(scraper.actions || {}).join(', ')}`));
      process.exit(1);
    }

    const auth = await createAuth(target);

    const options = {
      limit: parseInt(cliOpts.limit, 10),
      download: cliOpts.download,
      quality: cliOpts.quality,
      audioOnly: cliOpts.audioOnly,
      format: cliOpts.format,
      outputDir: cliOpts.outputDir,
      cookies: cliOpts.cookies,
      cookiesFromBrowser: cliOpts.cookiesFromBrowser,
      verbose: cliOpts.verbose,
      ...extra,
    };

    const ctx = {
      theme,
      auth,
      options,
      downloader: cliOpts.download ? await createDownloader() : null,
    };

    spinner.text = `Scraping ${target} / ${action}...`;
    const items = await scraper.actions[action](ctx);

    if (!Array.isArray(items) || !items.length) {
      spinner.warn('No items found (empty result)');
      return;
    }

    let output = createOutput(target, action, items);

    if (cliOpts.filter) {
      try {
        output = filterOutput(output, JSON.parse(cliOpts.filter));
      } catch {
        spinner.warn('Invalid --filter JSON, skipped');
      }
    }

    output = sortOutput(output, cliOpts.sort, true);

    spinner.text = 'Saving results...';
    const saved = await saveOutput(output, {
      format: cliOpts.format,
      outputDir: cliOpts.outputDir,
      prefix: `${target}_${action}`,
    });

    spinner.succeed(chalk.green(`Done! ${output.count} items from ${target}/${action}`));
    console.log(chalk.cyan('Output:'));
    for (const [fmt, p] of Object.entries(saved)) {
      console.log(`  ${fmt}: ${typeof p === 'string' ? p : JSON.stringify(p)}`);
    }

    if (cliOpts.verbose) {
      console.log(chalk.gray('\nFirst 3 items:'));
      console.log(JSON.stringify(output.data.slice(0, 3), null, 2));
    }
  } catch (error) {
    spinner.fail(chalk.red(`Error: ${error.message}`));
    if (cliOpts.verbose) console.error(error);
    process.exit(1);
  }
}

main();
