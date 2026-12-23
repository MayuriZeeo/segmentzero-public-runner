#!/usr/bin/env node
// Deterministic shard renderer for a private browser-canvas film project.
// Frame i is a pure function of t=i/fps, so any shard can render any range.
// Usage:
//   node scripts/shard-render.mjs --project project --shard 0 \
//     --start-frame 0 --end-frame 46 --fps 30 --out-dir out/shard-00 \
//     [--scale 1] [--mb 6] [--mbmax 32] [--shutter .7] [--preflight]
// --end-frame is EXCLUSIVE. --preflight renders one dummy frame at s=.5 first.
import http from 'node:http';
import os from 'node:os';
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2); const opt = {};
for (let i = 0; i < argv.length; i++)
  if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;

const ROOT = path.resolve(opt.project || 'project');
const shard = +(opt.shard ?? 0), start = +(opt['start-frame'] ?? 0), end = +(opt['end-frame'] ?? 0);
let fps = +(opt.fps || 30); const scale = opt.scale || '1';
// Project render.json (in the private episode) is the source of truth for fps.
// A stale workflow passing --fps 15 for a 60fps/2896-frame film rendered t=i/15
// and merge played it at 60 -> visual 4x too fast (bps22ribu, 2026-12-24).
// Override any mismatched --fps instead of silently producing a wrong-speed film.
let cfg = null;
try { cfg = JSON.parse(readFileSync(path.join(ROOT, 'render.json'), 'utf8')); } catch {}
if (cfg?.fps) {
  if (cfg.fps !== fps) console.log(`[shard ${shard}] WARN --fps ${fps} != render.json fps ${cfg.fps}; pakai ${cfg.fps}`);
  fps = cfg.fps;
  if (cfg.total_frames && end > cfg.total_frames) { console.error(`ERROR end-frame ${end} > render.json total_frames ${cfg.total_frames}`); process.exit(2); }
}
const outDir = path.resolve(opt['out-dir'] || `out/shard-${String(shard).padStart(2, '0')}`);
if (!(end > start)) { console.error('ERROR: --end-frame (exclusive) must be > --start-frame'); process.exit(2); }

console.log(`[shard ${shard}] host=${os.hostname()} cpu=${os.cpus().length}x ${os.cpus()[0]?.model || '?'} ` +
  `ram=${(os.totalmem() / 2 ** 30).toFixed(1)}GiB free=${(os.freemem() / 2 ** 30).toFixed(1)}GiB ` +
  `frames=${start}..${end - 1} (${end - start}) fps=${fps} scale=${scale}`);

// ── preflight: required project entry files, before any long render ──
const required = String(opt['required-files'] || 'index.html,main.js')
  .split(',').map(x => x.trim()).filter(Boolean);
for (const f of required) {
  const target = path.resolve(ROOT, f);
  if (!target.startsWith(ROOT + path.sep) || !existsSync(target)) {
    console.error(`PREFLIGHT GAGAL: ${f} hilang/tidak valid`); process.exit(2);
  }
}
console.log(`[shard ${shard}] PREFLIGHT project files OK`);

await mkdir(outDir, { recursive: true });
const fname = i => path.join(outDir, `frame_${String(i).padStart(5, '0')}.jpg`);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
let done = 0; const tStart = Date.now();
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x');
  if (q.method === 'POST' && u.pathname.startsWith('/frame/')) {
    const i = +u.pathname.slice(7); const chunks = [];
    for await (const c of q) chunks.push(c);
    await writeFile(fname(i), Buffer.concat(chunks)); done++;
    const el = (Date.now() - tStart) / 1000;
    if (done % 10 === 0 || done === end - start)
      console.log(`[shard ${shard}] ${done}/${end - start} frame=${i} elapsed=${el.toFixed(0)}s avg=${(el / done).toFixed(2)}s/frame rate=${(done / el).toFixed(3)}frame/s`);
    r.writeHead(200); return r.end('ok');
  }
  try {
    const p = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
    const b = await readFile(p);
    r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    r.end(b);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;

let puppeteer;
for (const p of [['lib', 'esm', 'puppeteer', 'puppeteer-core.js'], ['lib', 'puppeteer', 'puppeteer-core.js']]) {
  const f = path.join(ROOT, 'node_modules', 'puppeteer-core', ...p);
  if (!puppeteer && existsSync(f)) try { puppeteer = (await import(pathToFileURL(f).href)).default; } catch {}
}
if (!puppeteer) puppeteer = (await import('puppeteer-core')).default;
if (!process.env.CHROME_PATH) { console.error('ERROR: CHROME_PATH belum diset'); process.exit(2); }
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH, headless: true, protocolTimeout: 900000,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
         '--use-gl=angle', '--use-angle=swiftshader', '--no-first-run'],
});
const tab = await browser.newPage();
tab.on('pageerror', e => console.error('PAGEERR', String(e)));
await tab.setViewport({ width: 1080, height: 1920 });

async function renderRange(s, e, q) {
  const t00 = Date.now();
  await tab.goto(`http://127.0.0.1:${port}/index.html?${q}`);
  await tab.waitForFunction('window.READY===true', { timeout: 300000 });
  const dur = await tab.evaluate('window.DUR');
  console.log(`[shard ${shard}] startup ${((Date.now() - t00) / 1000).toFixed(1)}s DUR=${dur} fps=${fps} frame ${s}..${e - 1} = t ${(s / fps).toFixed(3)}..${((e - 1) / fps).toFixed(3)}s`);
  if (cfg?.dur && Math.abs(dur - cfg.dur) > .05) { console.error(`ERROR DUR ${dur} != render.json dur ${cfg.dur}`); process.exit(2); }
  const todo = [];
  for (let i = s; i < e; i++) if (!existsSync(fname(i))) todo.push(i);
  for (let k = 0; k < todo.length; k += 5) {
    const chunk = todo.slice(k, k + 5);
    await tab.evaluate(async (frames, fps) => {
      for (const i of frames) {
        window.render(i / fps);
        const blob = await new Promise(res => window.grabCanvas().toBlob(res, 'image/jpeg', .92));
        await fetch('/frame/' + i, { method: 'POST', body: blob });
      }
    }, chunk, fps);
  }
  return todo.length;
}

if (opt.preflight) {
  // dummy frame at low scale proves the private project loads before the long render
  const keep = fname(start); const had = existsSync(keep);
  await renderRange(start, start + 1, 's=.5');
  const st = await stat(keep);
  console.log(`[shard ${shard}] PREFLIGHT dummy frame OK (${st.size} bytes)`);
  if (!had) { const { rm } = await import('node:fs/promises'); await rm(keep); done = 0; }
}
const mb = opt.mb || '6', mbmax = opt.mbmax || '32', sh = opt.shutter || '.7';
const n = await renderRange(start, end, `s=${scale}&mb=${mb}&mbmax=${mbmax}&sh=${sh}`);
const el = (Date.now() - tStart) / 1000;
console.log(`[shard ${shard}] DONE ${n} frames in ${el.toFixed(0)}s avg=${n ? (el / n).toFixed(2) : '-'}s/frame`);
await browser.close(); server.close();
