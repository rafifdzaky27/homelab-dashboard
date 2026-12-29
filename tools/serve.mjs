// Tiny static server for local work: node tools/serve.mjs [port] [--public]
// Pictures in private/devices/ (not in the repository) replace the ones in web/assets/devices/, unless --public is given.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '../web');
const OWN = path.join(import.meta.dirname, '../private');
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
// `installed` makes it answer like an installed copy: { version, seen: [], delay } with versioned addresses.
export function serve(port, publicOnly = false, installed = null) {
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
      if (installed) { installed.seen.push(p); p = p.replace(/^\/v-[0-9a-f]+/, ''); }
      const own = path.join(OWN, p.replace(/^\/assets\//, ''));
      const f = !publicOnly && p.startsWith('/assets/devices/') && own.startsWith(OWN + path.sep) && fs.existsSync(own) ? own : path.join(ROOT, p.endsWith('/') ? `${p}index.html` : p);
      if (!(f.startsWith(ROOT + path.sep) || f === own) || !(fs.existsSync(f) || (installed && p === '/data.json')) || fs.statSync(f, { throwIfNoEntry: false })?.isDirectory()) return r.writeHead(404).end();
      r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] ?? 'application/octet-stream' });
      if (installed && p === '/') return setTimeout(() => r.end(fs.readFileSync(f, 'utf8').replace(/(href|src)="(js\/|css\/|assets\/font\/)/g, `$1="v-${installed.version}/$2`)), installed.delay);
      if (installed && p === '/data.json') return setTimeout(() => r.end(installed.data()), installed.delay);
      fs.createReadStream(f).pipe(r);
    }).listen(port, '127.0.0.1', () => ok(s));
  });
}
if (process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2), port = Number(args.find((a) => /^\d+$/.test(a)) ?? 4173);
  await serve(port, args.includes('--public'));
  console.log(`http://localhost:${port}/?state=normal`);
}
