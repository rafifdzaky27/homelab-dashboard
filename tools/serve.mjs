// Tiny static server for local work: node tools/serve.mjs [port] [--public]
// Pictures in pribadi/perangkat/ (not in the repository) replace the ones in web/aset/perangkat/, unless --public is given.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '../web');
const OWN = path.join(import.meta.dirname, '../pribadi');
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
export function serve(port, publicOnly = false) {
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
      const own = path.join(OWN, p.replace(/^\/aset\//, ''));
      const f = !publicOnly && p.startsWith('/aset/perangkat/') && own.startsWith(OWN + path.sep) && fs.existsSync(own) ? own : path.join(ROOT, p.endsWith('/') ? `${p}index.html` : p);
      if (!(f.startsWith(ROOT + path.sep) || f === own) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
      r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] ?? 'application/octet-stream' });
      fs.createReadStream(f).pipe(r);
    }).listen(port, '127.0.0.1', () => ok(s));
  });
}
if (process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2), port = Number(args.find((a) => /^\d+$/.test(a)) ?? 4173);
  await serve(port, args.includes('--public'));
  console.log(`http://localhost:${port}/?keadaan=normal`);
}
