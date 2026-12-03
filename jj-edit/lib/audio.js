// Audio helpers: probe, extract wav, beat analysis via python
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-500)}`)));
    p.on('error', reject);
  });
}

// Like run(), but resolves with both stdout and stderr (ffmpeg logs to stderr).
function runCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => resolve({ code, out, err }));
    p.on('error', reject);
  });
}

function hasFfmpeg() {
  const r = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return r.status === 0;
}

async function probeDuration(file) {
  const out = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]);
  const d = parseFloat(out.trim());
  if (!isFinite(d) || d <= 0) throw new Error(`Could not read duration of ${file}`);
  return d;
}

async function extractWav(input, wavPath, { sampleRate = 22050 } = {}) {
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', input, '-vn', '-ac', '1', '-ar', String(sampleRate), wavPath,
  ]);
  return wavPath;
}

async function analyzeBeats(wavPath, jsonPath, opts = {}) {
  const script = path.join(__dirname, '..', 'scripts', 'beat.py');
  const args = [script, wavPath, jsonPath];
  if (opts.bpmMin) args.push('--bpm-min', String(opts.bpmMin));
  if (opts.bpmMax) args.push('--bpm-max', String(opts.bpmMax));
  await run('python3', args);
  return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
}

module.exports = { run, runCapture, hasFfmpeg, probeDuration, extractWav, analyzeBeats };
