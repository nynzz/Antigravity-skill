// Mengubah baris lirik bertimestamp menjadi "baris kode" gaya referensi:
// tiap kata lirik jadi identifier berwarna, dirangkai seperti  semua.sangat.berarti  /  ingin(kau).diSini();
// Waktu ketik per karakter mengikuti timestamp kata.
const { norm } = require('./align');

const PAL = ['pink', 'teal', 'blue', 'yellow', 'white', 'orange'];
const KINDS = ['chain', 'call', 'const', 'if', 'return', 'await'];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const idOf = (w) => w.replace(/[^\p{L}\p{N}_$]/gu, '');

function partsFor(ids, kind, seed) {
  const P = [];
  const pc = (k) => PAL[(seed + k) % PAL.length];
  const S = (s, c = 'punct') => P.push({ s, c });
  const W = (wi, c, t) => P.push({ wi, c, t });
  const chain = (from, to, off) => {
    for (let k = from; k <= to; k++) {
      if (k > from) S('.');
      W(k, pc(k + off));
    }
  };
  const m = ids.length;
  if ((kind === 'call' || kind === 'const') && m < 2) kind = 'chain';
  S('  ');
  switch (kind) {
    case 'call':
      W(0, 'yellow'); S('('); W(1, 'yellow'); S(')');
      if (m > 2) {
        S('.');
        for (let k = 2; k < m; k++) W(k, 'blue', k > 2 ? cap(ids[k]) : ids[k]);
        S('();');
      } else S(';');
      break;
    case 'const':
      S('const ', 'keyword'); W(0, 'yellow'); S(' = '); chain(1, m - 1, 1); S(';');
      break;
    case 'if':
      S('if ', 'keyword'); S('(!'); chain(0, m - 1, 2); S(') {');
      break;
    case 'return':
      S('return ', 'keyword'); chain(0, m - 1, 0); S(';');
      break;
    case 'await':
      S('await ', 'keyword'); chain(0, m - 1, 3); S('();');
      break;
    default:
      chain(0, m - 1, 0); S(';');
  }
  return P;
}

function mk(parts) {
  let text = '';
  const colors = [];
  parts.forEach(([s, c]) => { text += s; for (let k = 0; k < s.length; k++) colors.push(c); });
  return { text, colors, T: Array(text.length).fill(-1e9), a: -1e9, done: -1e9, lyric: '', err: null, pre: 0, hook: false };
}

function fnNameFrom(title) {
  const ws = String(title || '').split(/\s+/).map(idOf).filter(Boolean);
  if (!ws.length) return 'nyanyikanLagu';
  return ws.map((w, i) => (i ? cap(w) : w[0].toLowerCase() + w.slice(1))).join('');
}

function buildRows(lines, theme) {
  const errSet = new Set((theme.errorWords || []).map(norm));
  const cooldown = theme.errorCooldown ?? 6;
  const counts = {};
  lines.forEach((l) => { const k = norm(l.text); counts[k] = (counts[k] || 0) + 1; });

  // baris pembuka yang "sudah ada" di file sebelum lagu mulai
  const rows = [
    mk([['import ', 'keyword'], ['{ ', 'punct'], ['Soul', 'teal'], [' } ', 'punct'], ['from ', 'keyword'], ['"heart"', 'orange'], [';', 'punct']]),
    { blank: true, a: -1e9, done: -1e9 },
    mk([['export ', 'keyword'], ['async ', 'keyword'], ['function ', 'keyword'], [fnNameFrom(theme.title), 'yellow'], ['(', 'punct'], ['you', 'pink'], [': ', 'punct'], ['Soul', 'teal'], [') {', 'punct']]),
  ];
  let prevEnd = -1, lastErr = -99;

  lines.forEach((ln, i) => {
    const ws = ln.words.filter((w) => idOf(w.w));
    if (!ws.length) return;
    const ids = ws.map((w) => idOf(w.w));
    const first = ws[0].s, last = ws[ws.length - 1].e;
    if (rows.length > 3 && first - prevEnd >= 1.4) rows.push({ blank: true, a: prevEnd + 0.2, done: prevEnd + 0.2 });

    const kind = KINDS[(i * 5 + 2) % KINDS.length];
    const parts = partsFor(ids, kind, i);
    const firstW = parts.findIndex((p) => p.wi !== undefined);
    const lastW = parts.length - 1 - [...parts].reverse().findIndex((p) => p.wi !== undefined);
    const leadChars = parts.slice(0, firstW).reduce((a, p) => a + p.s.length, 0);

    const preStart = Math.max(prevEnd + 0.03, first - 0.5);
    const preEnd = Math.max(preStart + 0.1, first - 0.06);

    let text = '', colors = [], T = [], seenW = -1, leadDone = 0, postDone = 0;
    let err = null, errA = 0, errB = 0, errT = 0, popAt = -1, popWord = '';
    parts.forEach((p, pi) => {
      if (p.wi !== undefined) {
        const w = ws[p.wi], t = p.t || ids[p.wi];
        const span = Math.max(0.06, (w.e - w.s) * 0.85);
        const a0 = text.length;
        for (let k = 0; k < t.length; k++) { T.push(w.s + (span * k) / t.length); colors.push(p.c); }
        text += t;
        seenW = p.wi;
        if (!err && errSet.has(norm(ids[p.wi])) && first - lastErr >= cooldown) {
          err = ids[p.wi]; errA = a0; errB = text.length; errT = w.s; lastErr = first;
        }
      } else {
        for (let k = 0; k < p.s.length; k++) {
          let tt;
          if (pi < firstW) tt = preStart + ((preEnd - preStart) * leadDone++) / Math.max(1, leadChars);
          else if (pi > lastW) tt = last + 0.04 * ++postDone;
          else tt = ws[Math.max(0, seenW)].e;
          T.push(tt); colors.push(p.c);
        }
        text += p.s;
        if (p.s === '.' && popAt < 0 && parts[pi + 1] && parts[pi + 1].wi !== undefined) {
          popAt = text.length;
          popWord = parts[pi + 1].t || ids[parts[pi + 1].wi];
        }
      }
    });
    for (let k = 1; k < T.length; k++) if (!(T[k] >= T[k - 1])) T[k] = T[k - 1];

    rows.push({
      text, T, colors, lyric: ln.text, err, errA, errB, errT, popAt,
      popItems: popAt > 0 ? [popWord, 'length', 'value', 'then', 'map'] : null,
      hook: counts[norm(ln.text)] >= 2 && ln.text.length >= 8,
      a: T[0], done: T[T.length - 1],
    });
    prevEnd = last;
  });
  return rows;
}

module.exports = { buildRows };
