// Placeholder renderer untuk cover-art.
// Ganti isi fungsi generate() sesuai kebutuhan (canvas / image / prompt AI).
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opts = {};
for (let a of args) {
  if (a.startsWith('--')) opts[a.slice(2)] = true;
}
const outDir = opts.out || 'output';
fs.mkdirSync(outDir, { recursive: true });

// TODO: ganti dengan logika render asli
function generate() {
  return Buffer.from('placeholder cover-art - ganti dengan render asli', 'utf8');
}

const buf = generate();
fs.writeFileSync(path.join(outDir, 'master.png'), buf);
fs.writeFileSync(path.join(outDir, 'preview.png'), buf.slice(0, 500));
console.log('cover-art written to output/ (replace with real render)');
