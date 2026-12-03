// Canvas drawing helpers & beat effects for jj-edit
const { createCanvas } = require('@napi-rs/canvas');

function clamp(x, a = 0, b = 1) { return Math.min(b, Math.max(a, x)); }
function lerp(a, b, k) { return a + (b - a) * k; }
function easeOut(x) { x = clamp(x); return 1 - Math.pow(1 - x, 3); }

// Draw an image cover-fit into a rect, with extra zoom + pan (Ken Burns)
function coverDraw(g, img, x, y, w, h, zoom = 1, panX = 0, panY = 0) {
  const iw = img.width, ih = img.height;
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale, dh = ih * scale;
  const dx = x + (w - dw) / 2 + panX * (dw - w) / 2;
  const dy = y + (h - dh) / 2 + panY * (dh - h) / 2;
  g.drawImage(img, dx, dy, dw, dh);
}

function roundRectPath(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Blurred + darkened full-bleed background
function drawBackground(g, img, W, H, blurCanvas, blurCtx, opts = {}) {
  const dark = opts.dark ?? 0.45;
  // draw into small canvas then upscale for cheap blur
  const bw = blurCanvas.width, bh = blurCanvas.height;
  blurCtx.clearRect(0, 0, bw, bh);
  coverDraw(blurCtx, img, 0, 0, bw, bh, opts.bgZoom || 1.15);
  g.save();
  g.filter = opts.bgBlur ? `blur(${opts.bgBlur}px)` : 'none';
  g.drawImage(blurCanvas, 0, 0, W, H);
  g.restore();
  // darken
  g.fillStyle = `rgba(0,0,0,${dark})`;
  g.fillRect(0, 0, W, H);
}

// Framed inset photo (rounded corners + border + shadow + Ken Burns)
function drawInset(g, img, rect, opts = {}) {
  const { x, y, w, h } = rect;
  const radius = opts.radius ?? 36;
  const border = opts.border ?? 8;
  const kbZoom = opts.kbZoom ?? 1.08;
  const panX = opts.panX ?? 0, panY = opts.panY ?? 0;

  // shadow
  g.save();
  g.shadowColor = opts.shadowColor || 'rgba(0,0,0,0.55)';
  g.shadowBlur = opts.shadowBlur ?? 40;
  g.shadowOffsetY = opts.shadowOffsetY ?? 12;
  g.fillStyle = opts.borderColor || '#f2f2f2';
  roundRectPath(g, x - border, y - border, w + border * 2, h + border * 2, radius + border);
  g.fill();
  g.restore();

  // clip + image
  g.save();
  roundRectPath(g, x, y, w, h, radius);
  g.clip();
  if (opts.gray) g.filter = 'grayscale(1) contrast(1.05)';
  else if (opts.invert) g.filter = 'invert(1)';
  coverDraw(g, img, x, y, w, h, kbZoom, panX, panY);
  g.filter = 'none';
  // subtle inner vignette
  const vg = g.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.3, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.fillStyle = vg;
  g.fillRect(x, y, w, h);
  g.restore();

  // border stroke
  g.save();
  g.lineWidth = border;
  g.strokeStyle = opts.borderColor || '#f2f2f2';
  roundRectPath(g, x - border / 2, y - border / 2, w + border, h + border, radius + border / 2);
  g.stroke();
  g.restore();
}

// Text label (username / caption)
function drawLabel(g, text, W, H, opts = {}) {
  if (!text) return;
  const size = opts.size || 42;
  const family = opts.family || '"Inter", "Segoe UI", Arial, sans-serif';
  g.save();
  g.font = `600 ${size}px ${family}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const y = opts.y ?? (H - 150);
  const metrics = g.measureText(text);
  const padX = 26, padY = 16;
  const bw = metrics.width + padX * 2, bh = size + padY * 2;
  const bx = (opts.x ?? W / 2) - bw / 2, by = y - bh / 2;
  g.fillStyle = opts.bg || 'rgba(0,0,0,0.42)';
  roundRectPath(g, bx, by, bw, bh, bh / 2);
  g.fill();
  g.fillStyle = opts.color || '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 8;
  g.fillText(text, opts.x ?? W / 2, y);
  g.restore();
}

// Precompute a noise tile for grain
function makeNoiseTile(size = 256, strength = 38) {
  const c = createCanvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() * 2 - 1) * strength;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Draw animated grain
function drawNoise(g, tile, t, W, H, alpha = 0.06) {
  const ox = (t * 137) % tile.width;
  const oy = (t * 91) % tile.height;
  g.save();
  g.globalAlpha = alpha;
  g.globalCompositeOperation = 'overlay';
  for (let x = -ox; x < W; x += tile.width)
    for (let y = -oy; y < H; y += tile.height)
      g.drawImage(tile, x, y);
  g.restore();
}

// Chromatic aberration / RGB split: draw shifted tinted copies
function drawRGBSplit(g, scene, W, H, offset, alpha = 0.5) {
  if (offset <= 0.01) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  // red channel-ish (shift left)
  g.globalAlpha = alpha;
  g.drawImage(scene, -offset, 0, W, H);
  // cyan (shift right) - approximate
  g.globalAlpha = alpha * 0.7;
  g.drawImage(scene, offset, 0, W, H);
  g.restore();
}

// Color flash overlay
function drawFlash(g, W, H, color, alpha) {
  if (alpha <= 0.001) return;
  g.save();
  g.globalAlpha = clamp(alpha);
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  g.restore();
}

// Vignette
function drawVignette(g, W, H, strength = 0.55) {
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, `rgba(0,0,0,${strength})`);
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

module.exports = {
  clamp, lerp, easeOut,
  coverDraw, roundRectPath, drawBackground, drawInset, drawLabel,
  makeNoiseTile, drawNoise, drawRGBSplit, drawFlash, drawVignette,
};
