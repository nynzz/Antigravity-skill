#!/usr/bin/env node
// Orkestrator: lagu (+lirik) -> master.mp4 -> TIKTOK_HD_60FPS.mp4
// Pakai: node scripts/make.js --audio lagu.mp3 [--lyrics lirik.txt] [--lang id|en|auto]
//        [--start 0] [--end 45] [--fps 120] [--preview] [--title "Judul"] [--theme theme.json] [--out output]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { alignLyrics, groupWithoutLyrics } = require('../lib/align');

const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  const k = argv[i].slice(2);
  args[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
}
if (!args.audio) { console.error('Wajib: --audio <file mp3/mp4>'); process.exit(1); }

const root = path.resolve(__dirname, '..');
const outDir = path.resolve(args.out || 'output');
fs.mkdirSync(outDir, { recursive: true });
const theme = JSON.parse(fs.readFileSync(path.resolve(args.theme || path.join(root, 'theme.json')), 'utf8'));
if (args.title) theme.title = args.title;

const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', args.audio], { encoding: 'utf8' });
const total = parseFloat(probe.stdout);
if (!(total > 0)) { console.error('ffmpeg/ffprobe belum terinstal atau file audio tidak terbaca.'); process.exit(1); }
const start = parseFloat(args.start || 0);
const end = Math.min(total, parseFloat(args.end || total));
const preview = !!args.preview;
const fps = preview ? 30 : parseInt(args.fps || 120, 10);
const dur = preview ? Math.min(12, end - start) : end - start;

// 1) transkripsi
const wordsFile = path.join(outDir, 'words.json');
if (!fs.existsSync(wordsFile) || args.retranscribe) {
  let ok = false;
  for (const py of ['python3', 'python', 'py']) {
    if (spawnSync(py, ['--version']).status !== 0) continue;
    const r = spawnSync(py, [path.join(__dirname, 'transcribe.py'), args.audio, wordsFile, args.lang || 'auto'], { stdio: 'inherit' });
    if (r.status === 0) { ok = true; break; }
  }
  if (!ok) { console.error('Transkripsi gagal. Install: pip install faster-whisper'); process.exit(1); }
}
const whisper = JSON.parse(fs.readFileSync(wordsFile, 'utf8'));

// 2) align lirik
let lines;
if (args.lyrics && fs.existsSync(args.lyrics)) {
  lines = alignLyrics(fs.readFileSync(args.lyrics, 'utf8').split(/\r?\n/), whisper);
} else {
  lines = groupWithoutLyrics(whisper);
}
fs.writeFileSync(path.join(outDir, 'timeline.json'), JSON.stringify(lines, null, 2));
console.log(`[make] ${lines.length} baris lirik siap`);

// 3) render
const { render } = require('../lib/render');
const master = path.join(outDir, preview ? 'preview.mp4' : 'master.mp4');
render({ lines, theme, audio: path.resolve(args.audio), outFile: master, fps, start, dur, scale: preview ? 0.5 : 1 })
  .then(() => {
    if (preview) { console.log('Preview siap:', master); return; }
    // 4) export TikTok
    const tk = path.join(outDir, 'TIKTOK_HD_60FPS.mp4');
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', master,
      '-vf', 'scale=1080:1920:flags=lanczos', '-r', '60',
      '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-crf', '14', '-maxrate', '25M', '-bufsize', '50M',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', tk], { stdio: 'inherit' });
    console.log(r.status === 0 ? `Selesai! Upload file ini: ${tk}` : 'Export TikTok gagal');
  })
  .catch((e) => { console.error(e); process.exit(1); });
