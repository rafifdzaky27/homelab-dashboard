// Builds web/aset from desain/aset: crops and compresses the photos, renders the
// fog shader to static textures, and packs the Lucide icons into one sprite. The sources
// and the device photos are not in the repository; the photos go to pribadi/.
//
// Usage: PLAYWRIGHT=/path/to/node_modules/playwright LUCIDE=/path/to/svgs INTER=/path/to/InterVariable.woff2 \
//        node tools/build-assets.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'desain');
const OUT = path.join(ROOT, 'web/aset');
const dataUrl = (f) => `data:image/${f.endsWith('jpg') ? 'jpeg' : 'png'};base64,${fs.readFileSync(path.join(SRC, f)).toString('base64')}`;
const save = (f, url) => {
  const p = path.join(OUT, f);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.from(url.split(',')[1], 'base64'));
  console.log(f, fs.statSync(p).size);
};

// Visible part of the photo per layout, from the image transforms in the design file.
const CROPS = { lebar: [0.42, 0.56], tegak: [0.52, 0.46], hp: [0.58, 0.36] };
const DEVICES = {
  'server-m920s-miring': 'server', 'laptop-vivobook-silver': 'laptop', 'ipad-pro-m2': 'ipad',
  'iphone17-black': 'iphone', 'mybook-depan': 'mybook',
};
const LOGOS = {
  jellyfin: 'jellyfin', 'logo-radarr': 'radarr', sonarr: 'sonarr', 'logo-dispatcharr': 'dispatcharr', 'claude-ai': 'claude',
  'adguard-home': 'adguard', 'pi-hole': 'pihole', 'logo-proxmox': 'proxmox', grafana: 'grafana', 'logo-tailscale': 'tailscale', cloudflare: 'cloudflare',
};
const FOG = {
  'kabut-tipis': [0.25, [0x9f, 0xb6, 0xbd]],
  'kabut-tebal': [0.8, [0x6e, 0x85, 0x8d]],
  'kabut-memuat': [0.95, [0x6e, 0x85, 0x8d]],
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.evaluate(() => {
    window.load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; });
    window.resize = async (src, maxW, maxH, q) => {
      const i = await load(src);
      const k = Math.min(1, maxW / i.width, maxH / i.height);
      const c = document.createElement('canvas');
      c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', q);
    };
    window.crop = async (src, [left, width], duotone) => {
      const i = await load(src);
      const c = document.createElement('canvas');
      c.width = Math.round(i.width * width); c.height = Math.round(i.height * 0.83);
      const x = c.getContext('2d');
      x.drawImage(i, i.width * left, i.height * 0.17, c.width, c.height, 0, 0, c.width, c.height);
      if (duotone) {
        const d = x.getImageData(0, 0, c.width, c.height), p = d.data, a = [0x0b, 0x1d, 0x24], b = [0xc4, 0xcd, 0xce];
        for (let n = 0; n < p.length; n += 4) {
          const l = (0.299 * p[n] + 0.587 * p[n + 1] + 0.114 * p[n + 2]) / 255;
          for (let k = 0; k < 3; k++) p[n + k] = a[k] + (b[k] - a[k]) * l;
        }
        x.putImageData(d, 0, 0);
      }
      return c.toDataURL('image/webp', 0.72);
    };
    // The shader works in CSS pixels; `scale` renders it smaller because fog has no fine detail.
    window.fog = (glsl, density, color, w, h, scale) => {
      const c = document.createElement('canvas'); c.width = w / scale; c.height = h / scale;
      const g = c.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true });
      const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; };
      const pr = g.createProgram();
      g.attachShader(pr, sh(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
      g.attachShader(pr, sh(g.FRAGMENT_SHADER, `precision highp float;\n${glsl}`));
      g.bindAttribLocation(pr, 0, 'a'); g.linkProgram(pr); g.useProgram(pr);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      const u = (n) => g.getUniformLocation(pr, n);
      g.uniform2f(u('u_resolution'), c.width, c.height); g.uniform1f(u('u_kepekatan'), density);
      g.uniform3f(u('u_warna'), ...color.map((v) => v / 255)); g.uniform1f(u('u_skala'), 700 / scale);
      g.viewport(0, 0, c.width, c.height); g.drawArrays(g.TRIANGLES, 0, 3);
      const out = document.createElement('canvas'); out.width = c.width; out.height = c.height;
      out.getContext('2d').drawImage(c, 0, 0);
      return out.toDataURL('image/webp', 0.86);
    };
  });

  const photo = dataUrl('aset/bromo-kabut.jpg');
  for (const [name, c] of Object.entries(CROPS)) {
    save(`latar/${name}.webp`, await page.evaluate(([s, r]) => crop(s, r, false), [photo, c]));
    save(`latar/${name}-mundur.webp`, await page.evaluate(([s, r]) => crop(s, r, true), [photo, c]));
  }
  const glsl = fs.readFileSync(path.join(SRC, 'shaders/kabut.glsl'), 'utf8');
  for (const [name, [d, color]] of Object.entries(FOG)) {
    save(`latar/${name}.webp`, await page.evaluate(([g, k, col]) => fog(g, k, col, 1440, 3200, 3), [glsl, d, color]));
  }
  for (const [from, to] of Object.entries(DEVICES)) save(`../../pribadi/perangkat/${to}.webp`, await page.evaluate((s) => resize(s, 640, 620, 0.86), dataUrl(`aset/${from}.png`)));
  for (const [from, to] of Object.entries(LOGOS)) save(`ikon/${to}.webp`, await page.evaluate((s) => resize(s, 132, 132, 0.9), dataUrl(`aset/${from}.png`)));
  save('perangkat/infrastruktur.webp', await page.evaluate((s) => resize(s, 640, 620, 0.86), dataUrl('aset/infrastruktur.png')));
  await browser.close();

  const dir = process.env.LUCIDE;
  if (dir) {
    const symbols = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().map((f) => {
      const shapes = fs.readFileSync(path.join(dir, f), 'utf8').match(/<(path|rect|circle|line|polyline|ellipse)\b[^>]*\/>/g).join('');
      return `<symbol id="${f.slice(0, -4)}" viewBox="0 0 24 24">${shapes}</symbol>`;
    });
    fs.writeFileSync(path.join(OUT, 'ikon/lucide.svg'), `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join('\n')}\n</svg>\n`);
  }
  if (process.env.INTER) { fs.mkdirSync(path.join(OUT, 'font'), { recursive: true }); fs.copyFileSync(process.env.INTER, path.join(OUT, 'font/InterVariable.woff2')); }
})();
