// Mencocokkan lirik (teks) dengan kata+timestamp hasil Whisper.
// Output: [{ text, words:[{w,s,e}] }]  (s/e dalam detik)
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function subCost(a, b) {
  if (a === b) return 0;
  if (a && b && (a.startsWith(b) || b.startsWith(a) || a.slice(0, 2) === b.slice(0, 2))) return 0.5;
  return 1;
}

function groupWithoutLyrics(words) {
  const lines = [];
  let cur = [];
  const flush = () => {
    if (cur.length) lines.push({ text: cur.map((x) => x.w).join(' '), words: cur });
    cur = [];
  };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (prev && (w.s - prev.e > 0.7 || cur.length >= 7)) flush();
    cur.push({ w: w.w, s: w.s, e: w.e });
  });
  flush();
  return lines;
}

function alignLyrics(lyricLines, whisper) {
  const lines = lyricLines.map((l) => l.trim()).filter(Boolean);
  const toks = [];
  lines.forEach((ln, li) => ln.split(/\s+/).forEach((w) => toks.push({ w, n: norm(w), li })));
  const A = toks.map((t) => t.n);
  const B = whisper.map((w) => norm(w.w));
  const n = A.length, m = B.length;
  if (!n || !m) return groupWithoutLyrics(whisper);

  const D = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  for (let i = 0; i <= n; i++) D[i][0] = i;
  for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      D[i][j] = Math.min(D[i - 1][j - 1] + subCost(A[i - 1], B[j - 1]), D[i - 1][j] + 1, D[i][j - 1] + 1);

  let i = n, j = m;
  while (i > 0 && j > 0) {
    const c = subCost(A[i - 1], B[j - 1]);
    if (D[i][j] === D[i - 1][j - 1] + c) {
      toks[i - 1].s = whisper[j - 1].s;
      toks[i - 1].e = whisper[j - 1].e;
      i--; j--;
    } else if (D[i][j] === D[i - 1][j] + 1) i--;
    else j--;
  }

  // isi token yang belum punya waktu dengan interpolasi
  const known = toks.map((t, k) => (t.s !== undefined ? k : -1)).filter((k) => k >= 0);
  if (!known.length) return groupWithoutLyrics(whisper);
  const fill = (from, to, t0, t1) => {
    const cnt = to - from + 1;
    for (let k = 0; k < cnt; k++) {
      toks[from + k].s = t0 + ((t1 - t0) * k) / cnt;
      toks[from + k].e = t0 + ((t1 - t0) * (k + 1)) / cnt;
    }
  };
  const f0 = known[0];
  if (f0 > 0) fill(0, f0 - 1, Math.max(0, toks[f0].s - 0.3 * f0), toks[f0].s);
  for (let q = 0; q < known.length - 1; q++) {
    const a = known[q], b = known[q + 1];
    if (b - a > 1) fill(a + 1, b - 1, toks[a].e, toks[b].s);
  }
  const fl = known[known.length - 1];
  if (fl < n - 1) fill(fl + 1, n - 1, toks[fl].e, toks[fl].e + 0.3 * (n - 1 - fl));

  // pastikan urut & durasi minimal
  let prevS = 0;
  toks.forEach((t) => {
    t.s = Math.max(t.s, prevS);
    t.e = Math.max(t.e, t.s + 0.08);
    prevS = t.s;
  });

  const out = lines.map((text) => ({ text, words: [] }));
  toks.forEach((t) => out[t.li].words.push({ w: t.w, s: +t.s.toFixed(3), e: +t.e.toFixed(3) }));
  return out.filter((l) => l.words.length);
}

module.exports = { alignLyrics, groupWithoutLyrics, norm };
