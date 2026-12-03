/**
 * Media downloader - wraps yt-dlp and ffmpeg for video/audio/image download
 */
import { spawn, execSync } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadTheme } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveFfmpegDir(explicit) {
  // explicit absolute path -> use its dirname; bare command -> resolve via which
  try {
    if (explicit && path.isAbsolute(explicit)) return path.dirname(explicit);
    const bin = explicit && explicit !== 'ffmpeg'
      ? explicit
      : execSync('which ffmpeg', { encoding: 'utf8' }).trim();
    if (bin && path.isAbsolute(bin)) return path.dirname(bin);
  } catch { /* ignore */ }
  return null;
}

export class MediaDownloader {
  constructor(options = {}) {
    this.options = options;
    this.ytDlpPath = options.ytDlpPath || 'yt-dlp';
    this.ffmpegPath = options.ffmpegPath || 'ffmpeg';
    this.ffmpegDir = resolveFfmpegDir(options.ffmpegPath);
  }

  // Add ffmpeg location + merge flags. Only pass --ffmpeg-location when we resolved a real dir.
  addMediaArgs(args, opts = {}) {
    if (this.ffmpegDir) args.push('--ffmpeg-location', this.ffmpegDir);
    if (!opts.audioOnly) {
      args.push('--merge-output-format', opts.mergeFormat || 'mp4');
    }
  }

  async downloadVideo(url, options = {}) {
    const opts = { ...this.options, ...options };
    const outputDir = opts.outputDir || 'output/media';
    await fs.mkdir(outputDir, { recursive: true });

    const format = this.buildFormatString(opts);
    const outputTemplate = path.join(outputDir, opts.filename || '%(title)s [%(id)s].%(ext)s');

    const args = [
      '--no-warnings',
      '--no-playlist',
      '--js-runtimes', opts.jsRuntime || 'node',
      '--remote-components', 'ejs:github',
      '--format', format,
      '--output', outputTemplate,
    ];
    this.addMediaArgs(args, opts);

    if (opts.cookies) args.push('--cookies', opts.cookies);
    if (opts.cookiesFromBrowser) args.push('--cookies-from-browser', opts.cookiesFromBrowser);
    if (opts.proxy) args.push('--proxy', opts.proxy);
    if (opts.rateLimit) args.push('--limit-rate', opts.rateLimit);
    if (opts.subtitles) {
      args.push('--write-subs', '--write-auto-subs', '--sub-langs', opts.subtitleLangs?.join(',') || 'all');
      args.push('--convert-subs', 'srt');
    }
    if (opts.embedSubs) args.push('--embed-subs');
    if (opts.embedThumbnail) args.push('--embed-thumbnail');
    if (opts.addMetadata) args.push('--add-metadata');
    if (opts.sponsorBlock) args.push('--sponsorblock-remove', opts.sponsorBlock);

    args.push(url);

    return this.runYtDlp(args, opts);
  }

  async downloadAudio(url, options = {}) {
    const opts = { ...this.options, ...options, audioOnly: true };
    return this.downloadVideo(url, opts);
  }

  async downloadPlaylist(url, options = {}) {
    const opts = { ...this.options, ...options };
    const outputDir = opts.outputDir || 'output/media';
    await fs.mkdir(outputDir, { recursive: true });

    const format = this.buildFormatString(opts);
    const outputTemplate = path.join(outputDir, '%(playlist_title)s/%(playlist_index)s - %(title)s [%(id)s].%(ext)s');

    const args = [
      '--no-warnings',
      '--yes-playlist',
      '--js-runtimes', opts.jsRuntime || 'node',
      '--remote-components', 'ejs:github',
      '--format', format,
      '--output', outputTemplate,
    ];
    this.addMediaArgs(args, opts);

    if (opts.cookies) args.push('--cookies', opts.cookies);
    if (opts.cookiesFromBrowser) args.push('--cookies-from-browser', opts.cookiesFromBrowser);
    if (opts.proxy) args.push('--proxy', opts.proxy);
    if (opts.maxDownloads) args.push('--max-downloads', String(opts.maxDownloads));
    if (opts.subtitles) {
      args.push('--write-subs', '--write-auto-subs', '--sub-langs', opts.subtitleLangs?.join(',') || 'all');
    }

    args.push(url);

    return this.runYtDlp(args, opts);
  }

  async downloadGeneric(url, outputPath, options = {}) {
    const opts = { ...this.options, ...options };
    await fs.mkdir(path.dirname(outputPath), { recursive: true });

    const args = ['--no-warnings', '--output', outputPath];
    if (this.ffmpegDir) args.push('--ffmpeg-location', this.ffmpegDir);

    if (opts.proxy) args.push('--proxy', opts.proxy);
    args.push(url);

    return this.runYtDlp(args, opts);
  }

  buildFormatString(opts) {
    if (opts.audioOnly) {
      const quality = opts.quality || 'bestaudio';
      return `${quality}[ext=m4a]/bestaudio/best`;
    }
    const quality = opts.quality || '720p';
    const height = quality.replace('p', '');
    return `bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${height}][ext=mp4]/best`;
  }

  runYtDlp(args, opts) {
    return new Promise((resolve, reject) => {
      const proc = spawn(this.ytDlpPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });

      let stdout = '', stderr = '';
      proc.stdout.on('data', d => { stdout += d.toString(); });
      proc.stderr.on('data', d => { stderr += d.toString(); });

      proc.on('close', code => {
        if (code === 0) {
          resolve({ success: true, stdout, stderr, args });
        } else {
          reject(new Error(`yt-dlp exited with code ${code}: ${stderr}`));
        }
      });

      proc.on('error', err => reject(err));
    });
  }

  async extractInfo(url, options = {}) {
    const args = [
      '--no-warnings',
      '--skip-download',
      '--print-json',
      '--flat-playlist',
    ];
    if (options.cookies) args.push('--cookies', options.cookies);
    if (options.proxy) args.push('--proxy', options.proxy);
    args.push(url);

    const { stdout } = await this.runYtDlp(args, options);
    try {
      return JSON.parse(stdout.trim().split('\n').pop());
    } catch {
      return null;
    }
  }

  async convertMedia(inputPath, outputPath, options = {}) {
    const args = ['-y', '-i', inputPath];
    if (options.videoCodec) args.push('-c:v', options.videoCodec);
    if (options.audioCodec) args.push('-c:a', options.audioCodec);
    if (options.crf) args.push('-crf', String(options.crf));
    if (options.preset) args.push('-preset', options.preset);
    if (options.scale) args.push('-vf', `scale=${options.scale}`);
    if (options.fps) args.push('-r', String(options.fps));
    if (options.start) args.push('-ss', String(options.start));
    if (options.duration) args.push('-t', String(options.duration));
    args.push(outputPath);

    return this.runFFmpeg(args);
  }

  async extractAudio(inputPath, outputPath, options = {}) {
    const args = ['-y', '-i', inputPath, '-vn', '-acodec', options.codec || 'libmp3lame', '-ab', options.bitrate || '320k', outputPath];
    return this.runFFmpeg(args);
  }

  async createThumbnail(inputPath, outputPath, time = '00:00:01', options = {}) {
    const args = ['-y', '-ss', time, '-i', inputPath, '-vframes', '1', '-vf', options.scale || 'scale=640:-1', outputPath];
    return this.runFFmpeg(args);
  }

  runFFmpeg(args) {
    return new Promise((resolve, reject) => {
      const proc = spawn(this.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';
      proc.stderr.on('data', d => { stderr += d.toString(); });
      proc.on('close', code => {
        if (code === 0) resolve({ success: true });
        else reject(new Error(`ffmpeg exited with code ${code}: ${stderr}`));
      });
      proc.on('error', reject);
    });
  }
}

export async function createDownloader(customOptions = {}) {
  const theme = await loadTheme();
  const global = theme.global || {};
  return new MediaDownloader({
    outputDir: global.downloadDir || 'output/media',
    ...customOptions,
  });
}