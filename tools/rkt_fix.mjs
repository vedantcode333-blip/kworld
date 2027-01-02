// Re-decode original assets whose container is the site's "rkt" format.
// The site's own decoder (reference/yatra-live.js) is used here, so every file
// is byte-identical to what the original game receives.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(ROOT, 'public', 'orig');
const bundle = fs.readFileSync(path.join(ROOT, 'reference', 'yatra-live.js'), 'utf8');

// path -> code table of the live bundle (FNV1a hash of the path -> asset code)
const fmap = new Map();
for (const m of bundle.matchAll(/"?(\d{5,10})"?:"([0-9a-zA-Z]{6,30})"/g)) fmap.set(+m[1], m[2]);

function fnv1a(s) {
  let h = 2138848733;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

// Extract the site's rkt(a) reader from the bundle.
const a = bundle.indexOf('async function rkt(');
const b = bundle.indexOf('async function nt(', a);
const rktSrc = bundle.slice(a, b);
const rkt = new Function('performance', 'document', rktSrc + '; return rkt;')(performance, undefined);

async function decodeRkt(buf) {
  let off = 0;
  const stream = {
    read: async () => {
      if (off >= buf.length) return { done: true };
      const chunk = buf.subarray(off, Math.min(buf.length, off + 65536));
      off += chunk.length;
      return { done: false, value: new Uint8Array(chunk) };
    },
  };
  return Buffer.from(await rkt(stream));
}

const HDRS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://yatrakathmandu.com/', Origin: 'https://yatrakathmandu.com',
  Accept: '*/*', 'Accept-Encoding': 'identity',
};

async function fetchRetry(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: HDRS });
      if (!r.ok) throw new Error('http ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i === 2) throw e; }
  }
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(path.relative(PUBLIC, p).split(path.sep).join('/'));
  }
  return out;
}

const files = walk(PUBLIC).filter(f => !f.endsWith('.js') && !f.startsWith('data/'));
const todo = [];
for (const rel of files) {
  const code = fmap.get(fnv1a(rel));
  if (code && code.length > 22) todo.push({ rel, code });
}
// also assets referenced by the bundle but missing on disk
for (const rel of (bundle.match(/[A-Za-z0-9_@+./-]+\.(?:glb|json|bin|webp|bc7|png|jpg|jpeg|ogg|mp3|wav|m4a|opus|webm|mp4|woff2?|h2o?|ab)\b/g) || [])) {
  const c = rel.replace(/^\.\//, '');
  if (c.startsWith('models/') || c.startsWith('tex/') || c.startsWith('world/') || c.startsWith('snd/')) {
    const code = fmap.get(fnv1a(c));
    if (code && code.length > 22 && !fs.existsSync(path.join(PUBLIC, c)) && !todo.some(t => t.rel === c)) todo.push({ rel: c, code });
  }
}
console.error('rkt assets:', todo.length);

let changed = 0, same = 0, failed = 0;
const force = process.argv.includes('--force');
const only = process.argv.find(x => x.startsWith('--only='));
const list = only ? todo.filter(t => t.rel.includes(only.slice(7))) : todo;
async function one({ rel, code }) {
  const dst = path.join(PUBLIC, rel);
  try {
    const raw = await fetchRetry('https://yatrakathmandu.com/a/' + code.slice(0, 14) + '.y');
    let data = await decodeRkt(zlib.inflateRawSync(raw));
    if (code.length > 22 && code[22] === 'z') data = zlib.inflateRawSync(data);
    const cur = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
    if (cur && cur.equals(data) && !force) { same++; return; }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, data);
    changed++;
    console.log('fixed', rel, cur ? cur.length : '-', '->', data.length);
  } catch (e) {
    failed++;
    console.log('FAIL', rel, e.message);
  }
}
let idx = 0;
async function worker() { while (idx < list.length) await one(list[idx++]); }
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(JSON.stringify({ changed, same, failed }));
