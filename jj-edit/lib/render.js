// Beat-synced canvas renderer -> ffmpeg (raw RGBA pipe)
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { segmentAt, beatPhase } = require('./timeline');
const fx = require('./effects');

// ---------- small deterministic PRNG ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- image loading ----------
async function loadImages(sources) {
  const out = [];
  for (const src of sources) {
    try {
      let buf;
      if (/^https?:\/\//i.test(src)) {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buf = Buffer.from(await res.arrayBuffer());
      } else {
        buf = fs.readFileSync(src);
      }
      const img = await loadImage(buf);
      out.push({ img, src });
    } catch (e) {
      console.error(`[render] skip image ${src}: ${e.message}`);
    }
  }
  if (!out.length) throw new Error('No loadable images provided');
  return out;
}

// ---------- background cache (blurred + darkened per image) ----------
function buildBgCache(images, W, H, opts = {}) {
  const scale = opts.bgScale ?? 0.5;
  const bw = Math.max(64, Math.round(W * scale));
  const bh = Math.max(64, Math.round(H * scale));
  const cache = images.map(({ img }) => {
    const c = createCanvas(bw, bh);
    const g = c.getContext('2d');
    fx.coverDraw(g, img, 0, 0, bw, bh, opts.bgZoom ?? 1.18);
    // darken base
    g.fillStyle = `rgba(0,0,0,${opts.bgDark ?? 0.42})`;
    g.fillRect(0, 0, bw, bh);
    return c;
  });
  return { cache, bw, bh };
}

// ---------- layout ----------
function computeLayout(W, H, img, theme = {}) {
  const L = theme.layout || {};
  // inset width relative to frame
  const insetW = Math.round(W * (L.insetWidth ?? 0.76));
  // photo aspect (w/h) clamped between 0.6 and 1.2 for nice look
  let aspect = img.width / img.height;
  aspect = Math.min(1.15, Math.max(0.62, aspect));
  const insetH = Math.round(insetW / aspect);
  const maxH = Math.round(H * (L.insetMaxHeight ?? 0.66));
  const w = insetH > maxH ? Math.round(maxH * aspect) : insetW;
  const h = insetH > maxH ? maxH : insetH;
  const x = Math.round((W - w) / 2);
  const y = Math.round(H * (L.insetY ?? 0.42) - h / 2);
  return { x, y, w, h };
}

// ---------- frame renderer ----------
function makeRenderer(opts) {
  const {
    W, H, fps, timeline, images, theme = {},
    bgCache, noiseTile, label = '', captions = [],
  } = opts;

  const canvas = createCanvas(W, H);
  const g = canvas.getContext('2d');
  const scene = createCanvas(W, H);
  const sg = scene.getContext('2d');
  const { cache: bgImgs } = bgCache;

  const cfg = theme.beat || {};
  const styles = theme.style || {};
  const borderColor = styles.borderColor || '#f4f4f4';
  const radius = Math.round(W * (styles.radius ?? 0.045));
  const border = Math.round(W * (styles.border ?? 0.012));

  const layouts = images.map(({ img }) => computeLayout(W, H, img, theme));

  function renderFrame(t) {
    const { seg, local } = segmentAt(timeline, t);
    const imgEntry = images[seg.imgIndex % images.length];
    const img = imgEntry.img;
    const lay = layouts[seg.imgIndex % layouts.length];
    const { sinceBeat } = beatPhase(timeline, t);
    const rnd = mulberry32((seg.beat + 1) * 2654435761 + seg.imgIndex * 97);

    const e = seg.effects || {};
    const beatDecay = Math.exp(-sinceBeat * 14);
    const beatActive = sinceBeat < 0.14;

    // ----- background (cached blurred, slow drift zoom) -----
    g.clearRect(0, 0, W, H);
    const bgZoom = 1 + 0.04 * local;
    const bg = bgImgs[seg.imgIndex % bgImgs.length];
    g.drawImage(bg, 0, 0, W, H);
    // subtle drift: redraw slightly zoomed on top
    if (bgZoom > 1.001) {
      const bw = bg.width, bh = bg.height;
      const z = 1 + (bgZoom - 1) * 0.6;
      const dw = W * z, dh = H * z;
      g.globalAlpha = 0.85;
      g.drawImage(bg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      g.globalAlpha = 1;
    }

    // ----- shake (drop only, on beat) -----
    let shx = 0, shy = 0;
    if (beatActive && (e.shake || 0) > 0) {
      const amp = (e.shake || 0) * W * 0.012 * beatDecay;
      shx = (rnd() * 2 - 1) * amp;
      shy = (rnd() * 2 - 1) * amp;
    }

    g.save();
    g.translate(shx, shy);

    // ----- zoom punch + Ken Burns -----
    const punch = (e.zoomPunch || 0) * beatDecay;
    const kb = 1.02 + 0.06 * fx.easeOut(local);
    const zoom = kb + punch;
    // alternate pan direction per segment
    const dir = seg.imgIndex % 2 === 0 ? 1 : -1;
    const panX = dir * 0.35 * (local - 0.5) * 2;
    const panY = (rnd() * 0.2 - 0.1) * (local - 0.5) * 2;

    // ----- spin transition (first 0.18s of a drop segment) -----
    let spin = 0;
    if (beatActive && seg.section !== 'intro' && (cfg.spin ?? 0.35) > 0) {
      spin = (rnd() * 2 - 1) * 0.14 * beatDecay * (cfg.spin ?? 0.35);
    }

    // ----- occasional grayscale flash in drop -----
    let gray = false;
    if (beatActive && seg.section !== 'intro' && (cfg.grayscaleChance ?? 0.18) > 0) {
      if (rnd() < (cfg.grayscaleChance ?? 0.18)) gray = true;
    }

    // ----- glitch horizontal slice offset -----
    const glitch = beatActive ? (e.glitch || 0) * beatDecay : 0;

    // draw inset (optionally into scene for glitch/rgb split)
    const target = glitch > 0.15 ? sg : g;
    if (target === sg) sg.clearRect(0, 0, W, H);
    target.save();
    if (spin) {
      target.translate(lay.x + lay.w / 2, lay.y + lay.h / 2);
      target.rotate(spin);
      target.translate(-(lay.x + lay.w / 2), -(lay.y + lay.h / 2));
    }
    fx.drawInset(target, img, lay, {
      radius, border, borderColor,
      kbZoom: zoom,
      panX, panY,
      shadowBlur: Math.round(W * 0.05),
      shadowOffsetY: Math.round(W * 0.012),
      gray,
    });
    target.restore();

    if (target === sg) {
      // blit scene, then apply slice glitch on the composited result
      g.drawImage(scene, 0, 0);
      applySliceGlitch(g, scene, W, H, glitch, rnd);
      applyRGBSplit(g, scene, W, H, glitch * W * 0.012);
    }

    // ----- text label / captions -----
    const caption = captions.length ? captions[seg.imgIndex % captions.length] : label;
    if (caption) {
      fx.drawLabel(g, caption, W, H, {
        size: Math.round(W * (styles.labelSize ?? 0.055)),
        y: Math.round(H * (styles.labelY ?? 0.88)),
        bg: styles.labelBg || 'rgba(0,0,0,0.38)',
      });
    }

    // ----- vignette + grain -----
    fx.drawVignette(g, W, H, styles.vignette ?? 0.35);
    if (noiseTile) fx.drawNoise(g, noiseTile, t, W, H, styles.grain ?? 0.05);

    g.restore();

    // ----- flash overlay (on top of everything) -----
    const flash = beatActive ? (e.flash || 0) * beatDecay : 0;
    if (flash > 0.01) fx.drawFlash(g, W, H, styles.flashColor || '#ffffff', flash);

    return canvas;
  }

  return { renderFrame, canvas };
}

// Horizontal slice displacement (datamosh / glitch feel)
function applySliceGlitch(g, srcCanvas, W, H, amount, rnd) {
  if (amount < 0.12) return;
  const slices = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < slices; i++) {
    const sy = Math.floor(rnd() * H);
    const sh = Math.max(4, Math.floor((0.02 + rnd() * 0.06) * H));
    const dx = (rnd() * 2 - 1) * amount * W * 0.06;
    g.drawImage(srcCanvas, 0, sy, W, sh, dx, sy, W, sh);
  }
}

// RGB split: additively blend shifted copies
function applyRGBSplit(g, srcCanvas, W, H, offset) {
  if (offset < 0.6) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.22;
  g.drawImage(srcCanvas, -offset, 0, W, H);
  g.globalAlpha = 0.16;
  g.drawImage(srcCanvas, offset, 0, W, H);
  g.restore();
}

// ---------- video encode ----------
function renderVideo(opts) {
  const {
    W, H, fps, duration, audioPath, outputPath, timeline, images, theme, label, captions,
  } = opts;
  const totalFrames = Math.max(1, Math.round(duration * fps));

  const bgCache = buildBgCache(images, W, H, theme.background || {});
  const noiseTile = fx.makeNoiseTile(256, 40);
  const { renderFrame } = makeRenderer({ W, H, fps, timeline, images, theme, bgCache, noiseTile, label, captions });

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const tmpOut = outputPath.replace(/\.mp4$/i, '') + '.tmp.mp4';

  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0',
    '-i', audioPath,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(theme.encode?.crf ?? 20),
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', theme.encode?.audioBitrate || '192k',
    '-shortest', tmpOut,
  ];
  const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  proc.stderr.on('data', d => { err += d.toString(); });

  const done = new Promise((resolve, reject) => {
    proc.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${err.slice(-800)}`));
    });
    proc.on('error', reject);
  });

  return (async () => {
    const start = Date.now();
    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      const canvas = renderFrame(t);
      const buf = canvas.data();
      if (!proc.stdin.write(buf)) {
        await new Promise(r => proc.stdin.once('drain', r));
      }
      if (f % Math.max(1, Math.round(fps)) === 0) {
        const pct = ((f / totalFrames) * 100).toFixed(0);
        process.stderr.write(`\r[render] ${pct}% (${f}/${totalFrames}) ${((Date.now() - start) / 1000).toFixed(1)}s`);
      }
    }
    proc.stdin.end();
    await done;
    process.stderr.write(`\r[render] 100% (${totalFrames} frames) ${((Date.now() - start) / 1000).toFixed(1)}s\n`);
    fs.renameSync(tmpOut, outputPath);
    return outputPath;
  })();
}

module.exports = { loadImages, renderVideo, buildBgCache, makeRenderer };
