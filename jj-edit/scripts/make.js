#!/usr/bin/env node
/**
 * jj-edit — beat-synced "9:16 your photo" edit generator.
 *
 * Usage:
 *   node scripts/make.js --audio song.mp3 --images ./photos --out out.mp4
 *   node scripts/make.js --audio song.mp3 --images a.jpg,b.jpg --label "@user" --duration 20
 *   node scripts/make.js --analyze reference.mp4
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { loadImages, renderVideo } = require('../lib/render');
const { buildTimeline } = require('../lib/timeline');
const audio = require('../lib/audio');

const IMG_EXT = /\.(jpe?g|png|webp|bmp|tiff?|avif)$/i;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next == null || next.startsWith('--')) { out[key] = true; continue; }
    out[key] = next; i++;
  }
  return out;
}

function loadTheme(p) {
  const file = p || path.join(__dirname, '..', 'theme.json');
  if (fs.existsSync(file)) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { throw new Error(`Invalid theme JSON (${file}): ${e.message}`); }
  }
  return {};
}

function collectImages(spec) {
  if (!spec) return [];
  const items = Array.isArray(spec) ? spec : String(spec).split(',');
  const files = [];
  for (const raw of items) {
    const p = raw.trim();
    if (!p) continue;
    if (!fs.existsSync(p)) { console.error(`[jj] skip missing: ${p}`); continue; }
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      for (const f of fs.readdirSync(p).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
        if (IMG_EXT.test(f)) files.push(path.join(p, f));
      }
    } else if (IMG_EXT.test(p)) {
      files.push(p);
    }
  }
  return files;
}

function parseSize(s) {
  const m = String(s || '').match(/^(\d+)\s*[x×]\s*(\d+)$/i);
  if (!m) return null;
  return { W: parseInt(m[1], 10), H: parseInt(m[2], 10) };
}

async function analyzeReference(file, tmpDir, theme) {
  const wav = path.join(tmpDir, 'ref.wav');
  await audio.extractWav(file, wav);
  const beatData = await audio.analyzeBeats(wav, path.join(tmpDir, 'ref_beat.json'), theme.analysis || {});
  // scene cuts
  let cuts = [];
  try {
    const { err } = await audio.runCapture('ffmpeg', [
      '-hide_banner', '-i', file,
      '-filter:v', "select='gt(scene,0.3)',showinfo", '-f', 'null', '-',
    ]);
    cuts = [...err.matchAll(/pts_time:([0-9.]+)/g)].map(m => +(+m[1]).toFixed(3));
  } catch { /* scene detect optional */ }

  const drop = (beatData.sections || []).find(s => s.level === 'high');
  return {
    file,
    bpm: beatData.bpm,
    duration: beatData.duration,
    engine: beatData.engine,
    introEnd: drop ? drop.start : null,
    sections: beatData.sections,
    beats: beatData.beats,
    downbeats: beatData.downbeats,
    onsets: beatData.onsets,
    cuts,
    cutDensity: cuts.length ? +(cuts.length / beatData.duration).toFixed(2) : 0,
  };
}

function printReport(r) {
  console.log('\n=== jj-edit reference analysis ===');
  console.log(`file      : ${r.file}`);
  console.log(`engine    : ${r.engine}`);
  console.log(`bpm       : ${r.bpm}`);
  console.log(`duration  : ${r.duration}s`);
  console.log(`introEnd  : ${r.introEnd ?? 'n/a'}s  (drop)`);
  console.log(`beats     : ${r.beats.length}`);
  console.log(`scene cuts: ${r.cuts.length}  (${r.cutDensity}/s)`);
  if (r.sections?.length) {
    console.log('sections  : ' + r.sections.map(s => `${s.level}[${s.start}-${s.end}]`).join(' '));
  }
  if (r.cuts.length) {
    console.log('cut times : ' + r.cuts.slice(0, 40).map(t => t.toFixed(2)).join(' '));
  }
  console.log('');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const theme = loadTheme(args.theme);

  if (args.help || args.h) {
    console.log(`jj-edit — beat-synced photo edit

Render:
  node scripts/make.js --audio <song> --images <dir|file,...> [--out out.mp4]
        [--label "@user"] [--captions captions.txt] [--duration 20]
        [--fps 30] [--size 720x1280] [--theme theme.json]
        [--json timeline.json] [--keep-temp] [--crf 20]

Analyze a reference video/audio:
  node scripts/make.js --analyze <file-or-url> [--json report.json]

Notes:
  --images accepts a folder or comma-separated files.
  --captions is a text file, one line per photo (cycles through them).
  --duration trims the render (default = full song).
`);
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jj-edit-'));
  const cleanup = () => { if (!args['keep-temp']) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} } };

  try {
    // ---------- analyze-only mode ----------
    if (args.analyze) {
      let target = args.analyze;
      if (/^https?:\/\//i.test(target)) {
        const dl = path.join(tmpDir, 'ref' + (path.extname(new URL(target).pathname) || '.mp4'));
        console.error(`[jj] downloading ${target}`);
        const res = await fetch(target);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        fs.writeFileSync(dl, Buffer.from(await res.arrayBuffer()));
        target = dl;
      }
      const report = await analyzeReference(target, tmpDir, theme);
      printReport(report);
      if (args.json) {
        fs.writeFileSync(args.json, JSON.stringify(report, null, 2));
        console.log(`[jj] report -> ${args.json}`);
      }
      return;
    }

    // ---------- render mode ----------
    if (!args.audio) throw new Error('Missing --audio <song.mp3>');
    if (!args.images) throw new Error('Missing --images <dir|file,...>');
    if (!audio.hasFfmpeg()) throw new Error('ffmpeg not found in PATH (install ffmpeg first)');

    const imageFiles = collectImages(args.images);
    if (!imageFiles.length) throw new Error('No images found in --images');

    const audioDur = await audio.probeDuration(args.audio);
    let duration = audioDur;
    if (args.duration) duration = Math.min(duration, parseFloat(args.duration));
    const maxDur = theme.duration?.max;
    if (maxDur && duration > maxDur) duration = maxDur;
    if (!(duration > 0.5)) throw new Error(`Audio too short (${duration}s)`);

    console.error(`[jj] audio ${audioDur.toFixed(2)}s, render ${duration.toFixed(2)}s, ${imageFiles.length} image(s)`);

    // extract + analyze
    const wav = path.join(tmpDir, 'song.wav');
    await audio.extractWav(args.audio, wav);
    const beatData = await audio.analyzeBeats(wav, path.join(tmpDir, 'beat.json'), theme.analysis || {});
    console.error(`[jj] bpm=${beatData.bpm} engine=${beatData.engine} beats=${beatData.beats.length}`);

    // timeline
    const timeline = buildTimeline(beatData, {
      imageCount: imageFiles.length,
      theme,
      duration,
    });
    const drop = timeline.drops[0];
    console.error(`[jj] introEnd=${timeline.introEnd.toFixed(2)}s drop=${drop != null ? drop.toFixed(2) + 's' : 'n/a'} segments=${timeline.segmentCount}`);

    // images
    const images = await loadImages(imageFiles);
    if (!images.length) throw new Error('Could not load any image');

    const size = parseSize(args.size) || theme.output?.size || { W: 720, H: 1280 };
    const fps = parseInt(args.fps || theme.output?.fps || 30, 10);
    const outPath = args.out || path.join('output', `jj-edit-${Date.now()}.mp4`);
    if (args.crf) theme.encode = { ...(theme.encode || {}), crf: parseInt(args.crf, 10) };

    // optional per-segment captions (one line per photo, cycles)
    let captions = [];
    if (args.captions) {
      if (!fs.existsSync(args.captions)) throw new Error(`Captions file not found: ${args.captions}`);
      captions = fs.readFileSync(args.captions, 'utf8')
        .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (captions.length) console.error(`[jj] captions: ${captions.length} line(s)`);
    }

    console.error(`[jj] rendering ${size.W}x${size.H} @${fps}fps -> ${outPath}`);
    await renderVideo({
      W: size.W, H: size.H, fps, duration,
      audioPath: args.audio,
      outputPath: outPath,
      timeline,
      images,
      theme,
      label: args.label || theme.defaults?.label || '',
      captions,
    });

    if (args.json) {
      const slim = {
        bpm: timeline.bpm, duration, introEnd: timeline.introEnd, drops: timeline.drops,
        segments: timeline.segments,
      };
      fs.writeFileSync(args.json, JSON.stringify(slim, null, 2));
      console.log(`[jj] timeline -> ${args.json}`);
    }

    const st = fs.statSync(outPath);
    console.log(`\n✔ done: ${outPath} (${(st.size / 1024 / 1024).toFixed(1)} MB, ${duration.toFixed(1)}s)`);
  } finally {
    cleanup();
  }
}

main().catch(e => {
  console.error(`\n✖ ${e.message}`);
  process.exit(1);
});
