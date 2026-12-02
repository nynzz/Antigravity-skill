const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const { spawn } = require('child_process');
const fs = require('fs');
const { buildRows } = require('./rows');

const EW = 1200, EH = 1600; // viewport editor (sebelum dilengkungkan)
const OW = 1080, OH = 1920; // video vertikal
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const hexA = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

function audioEnergy(audio, start, dur, fps) {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-ss', String(start), '-t', String(dur), '-i', audio, '-ac', '1', '-ar', '11025', '-f', 's16le', '-']);
    const chunks = [];
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('close', () => {
      const b = Buffer.concat(chunks);
      const n = Math.floor(b.length / 2);
      const spf = 11025 / fps;
      const frames = Math.ceil(dur * fps);
      const raw = [];
      for (let f = 0; f < frames; f++) {
        let sum = 0, cnt = 0;
        for (let i = Math.floor(f * spf); i < Math.min(n, Math.floor((f + 1) * spf)); i++) {
          const v = b.readInt16LE(i * 2) / 32768;
          sum += v * v; cnt++;
        }
        raw.push(cnt ? Math.sqrt(sum / cnt) : 0);
      }
      const sorted = [...raw].sort((x, y) => x - y);
      const ref = sorted[Math.floor(sorted.length * 0.95)] || 1;
      const pulse = [];
      raw.forEach((v, i) => pulse.push(Math.max(clamp(v / ref), (pulse[i - 1] || 0) * 0.9)));
      resolve(pulse);
    });
  });
}

function setupFont(theme) {
  let family = '"Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace';
  if (theme.fontPath && fs.existsSync(theme.fontPath)) {
    GlobalFonts.registerFromPath(theme.fontPath, 'LyricMono');
    family = 'LyricMono, ' + family;
  }
  const probe = createCanvas(10, 10).getContext('2d');
  const size = 44;
  probe.font = `${size}px ${family}`;
  const cw = probe.measureText('MMMMMMMMMM').width / 10;
  return { family, fs: size, cw, LH: Math.round(size * 1.8) };
}

function activeInfo(rows, t) {
  let active = 0;
  for (let r = 0; r < rows.length; r++) if (rows[r].a <= t) active = r;
  const row = rows[active];
  let n = 0;
  if (!row.blank) while (n < row.T.length && row.T[n] <= t) n++;
  return { active, n };
}

function drawEditor(g, t, S, view) {
  const { rows, theme, fs: fsz, cw, LH, family } = S;
  const C = theme.colors;
  const { sc, camX, camY, vx, vy } = view;

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = C.bg; g.fillRect(0, 0, EW, EH);
  g.setTransform(sc, 0, 0, sc, vx - camX * sc, vy - camY * sc);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = `${fsz}px ${family}`;

  const x0 = camX - vx / sc - 60, x1 = camX + (EW - vx) / sc + 60;
  const yMin = camY - vy / sc - LH, yMax = camY + (EH - vy) / sc + LH;
  const { active, n: an } = activeInfo(rows, t);

  // pita sorot baris aktif
  g.fillStyle = C.band;
  g.fillRect(x0, active * LH - LH * 0.62, x1 - x0, LH * 1.24);

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (row.blank || row.a > t) continue;
    const y = r * LH;
    if (y < yMin || y > yMax) continue;
    const dist = Math.abs(r - active);
    g.globalAlpha = r === active ? 1 : Math.max(0.14, 0.6 - 0.11 * (dist - 1));

    let n = 0;
    while (n < row.T.length && row.T[n] <= t) n++;
    for (let k = 0; k < n;) {
      let j = k; const col = row.colors[k];
      while (j < n && row.colors[j] === col) j++;
      g.fillStyle = C[col] || C.text;
      g.fillText(row.text.slice(k, j), k * cw, y);
      k = j;
    }

    if (row.err && n > row.errA) {
      const xa = row.errA * cw, xb = Math.min(n, row.errB) * cw;
      g.strokeStyle = C.err; g.lineWidth = 3; g.beginPath();
      const yy = y + fsz * 0.62;
      for (let x = xa, up = 0; x < xb; x += 7, up ^= 1) (x === xa ? g.moveTo(x, yy) : g.lineTo(x, yy + (up ? -4 : 4)));
      g.stroke();
    }
  }
  g.globalAlpha = 1;

  // kursor tebal + glow, dan popup autocomplete di baris aktif
  const arow = rows[active];
  if (arow && !arow.blank && arow.a <= t + 0.001) {
    const y = active * LH;
    const typing = an > 0 && t - arow.T[an - 1] < 0.35;
    if (typing || t % 1 < 0.55) {
      g.shadowColor = '#ffffff'; g.shadowBlur = 28;
      g.fillStyle = '#f2f6ff';
      g.fillRect(an * cw + 2, y - LH * 0.46, Math.max(5, cw * 0.14), LH * 0.92);
      g.shadowBlur = 0;
    }
    if (arow.popItems && t >= arow.T[arow.popAt - 1] && t <= Math.max(arow.T[arow.popAt] + 0.08, arow.T[arow.popAt - 1] + 0.22)) {
      const px = arow.popAt * cw, py = y + LH * 0.7, pw = cw * 11, ih = LH * 0.8;
      g.fillStyle = C.popup; g.fillRect(px, py, pw, ih * arow.popItems.length);
      g.strokeStyle = '#454545'; g.lineWidth = 2; g.strokeRect(px, py, pw, ih * arow.popItems.length);
      g.font = `${Math.round(fsz * 0.75)}px ${family}`;
      arow.popItems.forEach((it, q) => {
        if (q === 0) { g.fillStyle = C.popupSel; g.fillRect(px + 1, py + 1, pw - 2, ih - 2); }
        g.fillStyle = C.keyword; g.fillRect(px + cw * 0.5, py + q * ih + ih * 0.3, ih * 0.4, ih * 0.4);
        g.fillStyle = C.white; g.fillText(it, px + cw * 1.8, py + q * ih + ih / 2);
      });
      g.font = `${fsz}px ${family}`;
    }
  }

  // efek error (flash + shake), opsional panel terminal
  let flash = 0, shakeX = 0, shakeY = 0, errNow = null;
  rows.forEach((row) => {
    if (!row.err) return;
    if (t >= row.errT && t <= row.done + 1.4) errNow = row;
    const dt = t - row.errT;
    if (dt >= 0 && dt < 0.6) {
      const k = 1 - dt / 0.6;
      flash = Math.max(flash, k * 0.3);
      shakeX = Math.sin(t * 90) * 14 * k; shakeY = Math.cos(t * 77) * 8 * k;
    }
  });

  if (theme.terminal) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const TH = 300, tTop = EH - TH;
    g.fillStyle = C.panel; g.fillRect(0, tTop, EW, TH);
    g.fillStyle = '#333'; g.fillRect(0, tTop, EW, 2);
    g.font = `24px ${family}`; g.textBaseline = 'middle';
    const maxCh = Math.floor((EW - 60) / (cw * 24 / fsz));
    if (errNow) {
      g.fillStyle = C.err; g.fillText(`x ReferenceError: "${errNow.err}" is not defined`.slice(0, maxCh), 30, tTop + 50);
      g.fillStyle = C.dim; g.fillText(`   at lyrics.js:${rows.indexOf(errNow) + 1}`, 30, tTop + 90);
    } else {
      g.fillStyle = C.text; g.fillText(theme.terminalPrompt, 30, tTop + 50);
      rows.filter((r) => r.hook && r.done <= t).slice(-4).forEach((r, q) => {
        g.fillStyle = C.orange;
        const s = '> ' + r.lyric;
        g.fillText(s.length > maxCh ? s.slice(0, maxCh - 1) + '…' : s, 30, tTop + 90 + q * 38);
      });
    }
  }
  return { flash, shakeX, shakeY };
}

async function render(o) {
  const { lines, theme, audio, outFile, fps, start, dur, scale } = o;
  const C = theme.colors, cam = theme.camera;
  const rows = buildRows(lines, theme);
  const S = { rows, theme, ...setupFont(theme) };
  const frames = Math.ceil(dur * fps);
  console.log(`[render] ${rows.length} baris, ${frames} frame @ ${fps}fps`);
  const pulse = await audioEnergy(audio, start, dur, fps);
  const kickTimes = rows.filter((r) => !r.blank && r.a > -1e8).map((r) => r.a);

  const ed = createCanvas(EW, EH), eg = ed.getContext('2d');
  const out = createCanvas(Math.round(OW * scale), Math.round(OH * scale)), g = out.getContext('2d');
  const small = createCanvas(Math.max(8, Math.round(out.width / theme.blur.downscale)), Math.max(8, Math.round(out.height / theme.blur.downscale)));
  const sg = small.getContext('2d'); sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
  const tmp = createCanvas(out.width, out.height), tg = tmp.getContext('2d');
  tg.imageSmoothingEnabled = true; tg.imageSmoothingQuality = 'high';

  const N = theme.curve.strips, RAD = theme.curve.radius, ARC = EW / RAD, FOC = 1500, DIST = 1500;
  const vx = EW * theme.view.cursorX, vy = EH * theme.view.lineY;

  const ff = spawn('ffmpeg', [
    '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-ss', String(start), '-t', String(dur), '-i', audio,
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p',
    '-r', String(fps), '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', outFile,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => { ff.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exit ' + c)))); });
  ff.stdin.on('error', () => {});

  const cs = { x: null, y: 0, roll: 0 };
  const t0 = Date.now();

  for (let f = 0; f < frames; f++) {
    const t = start + f / fps, tc = f / fps, p = pulse[f] || 0, prog = tc / dur, dt = 1 / fps;

    // kamera mengikuti kursor (state dihaluskan antar frame)
    const { active, n } = activeInfo(rows, t);
    const tx = n * S.cw + S.cw * 0.4, ty = active * S.LH;
    if (cs.x === null) { cs.x = tx; cs.y = ty; }
    cs.x += (tx - cs.x) * (1 - Math.exp(-dt * 16));
    cs.y += (ty - cs.y) * (1 - Math.exp(-dt * 7));
    cs.roll += (((active * 3) % 5 - 2) * 0.04 - cs.roll) * (1 - Math.exp(-dt * 2.5));
    const intro = start === 0 ? lerp(0.3, 1, ss(tc / 1.6)) : 1;
    const view = { sc: (EW / (theme.view.chars * S.cw)) * intro, camX: cs.x, camY: cs.y, vx, vy };
    const fx = drawEditor(eg, t, S, view);

    let kick = 0;
    for (let q = kickTimes.length - 1; q >= 0; q--) if (kickTimes[q] <= t) { kick = Math.exp(-(t - kickTimes[q]) * 6); break; }
    const yaw = Math.sin(tc * 0.42) * cam.yaw + Math.sin(tc * 0.17) * cam.yaw * 0.4 - 0.05;
    const zoom = cam.zoomBase + cam.zoomGain * ss(prog) + cam.pulse * p + cam.kick * kick;
    const roll = Math.sin(tc * 0.27) * cam.roll + cs.roll;
    const tilt = Math.sin(tc * 0.31 + 1) * cam.tilt;
    const cx = OW / 2 + fx.shakeX, cy = OH / 2 + Math.sin(tc * 0.2) * cam.panY + fx.shakeY;

    g.setTransform(out.width / OW, 0, 0, out.height / OH, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = C.stageOut; g.fillRect(0, 0, OW, OH);

    // layar melengkung (silinder) + yaw/roll/tilt
    g.save();
    g.translate(OW / 2, OH / 2); g.rotate(roll); g.translate(-OW / 2, -OH / 2);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const th = (i / N - 0.5) * ARC;
      const x = RAD * Math.sin(th), z = -RAD * (1 - Math.cos(th));
      const xr = x * cosY + z * sinY, zr = -x * sinY + z * cosY;
      const s = (FOC / (DIST + zr)) * zoom;
      const hh = EH * s;
      const cur = { px: cx + xr * s, py: cy - hh / 2 + tilt * xr * s, hh };
      if (prev && cur.px > prev.px) {
        g.drawImage(ed, ((i - 1) / N) * EW, 0, EW / N + 0.5, EH, prev.px, prev.py, cur.px - prev.px + 0.8, prev.hh);
      }
      prev = cur;
    }
    g.restore();

    // depth of field: hanya baris aktif yang tajam, sisanya blur
    sg.clearRect(0, 0, small.width, small.height);
    sg.drawImage(out, 0, 0, small.width, small.height);
    tg.globalCompositeOperation = 'source-over';
    tg.clearRect(0, 0, tmp.width, tmp.height);
    tg.drawImage(small, 0, 0, tmp.width, tmp.height);
    tg.globalCompositeOperation = 'destination-in';
    const oy = (cy + (vy - EH / 2) * zoom) / OH;
    const a = clamp(theme.blur.strength * (0.85 + 0.15 * Math.sin(tc * 0.8)));
    const mask = tg.createLinearGradient(0, 0, 0, tmp.height);
    const stop = (o2, al) => mask.addColorStop(clamp(o2), `rgba(0,0,0,${al})`);
    stop(oy - 0.3, a); stop(oy - 0.075, 0); stop(oy + 0.075, 0); stop(oy + 0.3, a);
    tg.fillStyle = mask; tg.fillRect(0, 0, tmp.width, tmp.height);
    g.drawImage(tmp, 0, 0, OW, OH);

    // bloom (cahaya lembut di sekitar teks)
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = theme.blur.bloom;
    g.drawImage(small, 0, 0, OW, OH);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;

    // vignette + flash error
    const vg = g.createRadialGradient(OW / 2, OH / 2, 600, OW / 2, OH / 2, 1300);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = vg; g.fillRect(0, 0, OW, OH);
    if (fx.flash > 0) { g.fillStyle = hexA(C.err, fx.flash); g.fillRect(0, 0, OW, OH); }

    const jpg = await out.encode('jpeg', 95);
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));

    if (f % 120 === 0 && f > 0) {
      const el = (Date.now() - t0) / 1000, eta = (el / f) * (frames - f);
      console.log(`[render] ${f}/${frames} (${((f / frames) * 100).toFixed(0)}%) sisa ~${Math.ceil(eta / 60)} menit`);
    }
  }
  ff.stdin.end();
  await done;
  console.log('[render] selesai ->', outFile);
}

module.exports = { render };
