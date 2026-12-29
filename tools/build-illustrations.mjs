// Draws the neutral device pictures in web/aset/perangkat/ (no brands, no product photos).
// Usage: node tools/build-illustrations.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.join(import.meta.dirname, '../web/aset/perangkat');

// A calm mountain scene, reused on every screen.
const scene = (x, y, w, h, id) => `
  <clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath>
  <g clip-path="url(#${id})">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${x + w * 0.7}" cy="${y + h * 0.3}" r="${Math.min(w, h) * 0.07}" fill="#FBE3B4"/>
    <path d="M${x} ${y + h * 0.62}L${x + w * 0.22} ${y + h * 0.44}L${x + w * 0.4} ${y + h * 0.58}L${x + w * 0.62} ${y + h * 0.36}L${x + w * 0.84} ${y + h * 0.56}L${x + w} ${y + h * 0.48}V${y + h}H${x}Z" fill="#6F93A3"/>
    <path d="M${x} ${y + h * 0.74}Q${x + w * 0.3} ${y + h * 0.58} ${x + w * 0.55} ${y + h * 0.7}T${x + w} ${y + h * 0.64}V${y + h}H${x}Z" fill="#3F6675"/>
    <path d="M${x} ${y + h * 0.88}Q${x + w * 0.35} ${y + h * 0.72} ${x + w * 0.7} ${y + h * 0.84}T${x + w} ${y + h * 0.8}V${y + h}H${x}Z" fill="#1F4350"/>
  </g>`;

const defs = `<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FB2CF"/><stop offset=".6" stop-color="#E9D3B0"/></linearGradient>
  <linearGradient id="side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1B1F22"/><stop offset="1" stop-color="#2C3236"/></linearGradient>
  <linearGradient id="front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#454D52"/><stop offset="1" stop-color="#2A3034"/></linearGradient>
  <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D5DBDF"/><stop offset="1" stop-color="#98A2A8"/></linearGradient>
  <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8E989E"/><stop offset="1" stop-color="#4B5459"/></linearGradient>
  <pattern id="mesh" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#14181A"/><circle cx="6" cy="6" r="1.4" fill="#14181A"/></pattern>
</defs>`;

const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

const PICTURES = {
  server: [346, 690, `
    <path d="M8 24L188 6V680L8 636Z" fill="url(#side)"/>
    <path d="M188 6H338V672L188 680Z" fill="url(#front)"/><path d="M188 6V680" stroke="#5E686D" stroke-width="2"/>
    <rect x="206" y="34" width="86" height="28" rx="4" fill="#1B2023"/><rect x="206" y="74" width="86" height="28" rx="4" fill="#1B2023"/>
    <circle cx="316" cy="48" r="9" fill="none" stroke="#8FA0A8" stroke-width="3"/>
    ${lines(4, (i) => `<rect x="308" y="${84 + i * 34}" width="16" height="22" rx="3" fill="#14181A"/>`)}
    <circle cx="214" cy="140" r="5" fill="#5EE399"/>
    <rect x="204" y="270" width="118" height="384" rx="8" fill="url(#mesh)"/>`],
  laptop: [640, 409, `
    <rect x="68" y="4" width="504" height="316" rx="14" fill="#1C2124"/>${scene(80, 18, 480, 280, 's')}
    <path d="M56 320H584L634 388H6Z" fill="url(#metal)"/><path d="M6 388H634L610 404H30Z" fill="#7A858B"/>
    ${lines(4, (r) => lines(13, (i) => `<rect x="${104 - r * 6 + i * (33.4 + r * 0.9)}" y="${327 + r * 8}" width="${29 + r * 0.8}" height="5.4" rx="1.5" fill="#5D676C"/>`))}
    <path d="M232 362H408L416 384H224Z" fill="#BCC5CA"/>`],
  ipad: [476, 620, `<rect x="1" y="1" width="474" height="618" rx="30" fill="url(#edge)"/><rect x="5" y="5" width="466" height="610" rx="27" fill="#0E1214"/>${scene(22, 22, 432, 576, 's')}`],
  iphone: [353, 620, `
    <rect x="4" y="4" width="206" height="608" rx="42" fill="url(#edge)"/><rect x="8" y="8" width="198" height="600" rx="39" fill="#3C454A"/>
    <rect x="24" y="24" width="84" height="164" rx="40" fill="#2A3135"/>
    ${[66, 146].map((y) => `<circle cx="66" cy="${y}" r="32" fill="#14181A" stroke="#6A757B" stroke-width="3"/><circle cx="66" cy="${y}" r="13" fill="#2E4754"/>`).join('')}
    <circle cx="136" cy="106" r="10" fill="#E8E4D8"/>
    <rect x="146" y="8" width="204" height="608" rx="42" fill="url(#edge)"/><rect x="151" y="13" width="194" height="598" rx="38" fill="#0E1214"/>
    ${scene(160, 22, 176, 580, 's').replace('rx="6"', 'rx="31"')}<rect x="220" y="36" width="58" height="18" rx="9" fill="#0E1214"/>`],
  mybook: [295, 620, `
    <path d="M206 6L289 52V584L206 606Z" fill="#14181A"/><rect x="6" y="6" width="200" height="600" rx="4" fill="url(#front)"/>
    <path d="M6 6H206V290H6Z" fill="#23292C"/><path d="M118 6H206V290H168Z" fill="#30383C"/>
    ${lines(10, (i) => `<path d="M6 ${304 + i * 30}H206" stroke="#14181A" stroke-width="10"/>`)}<circle cx="28" cy="270" r="5" fill="#5EE399"/>`],
};

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, [w, h, body]] of Object.entries(PICTURES)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${body}</svg>`;
  const url = await page.evaluate(async ([src, cw, ch]) => {
    const i = new Image(); i.src = `data:image/svg+xml,${encodeURIComponent(src)}`; await i.decode();
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; c.getContext('2d').drawImage(i, 0, 0);
    return c.toDataURL('image/webp', 0.9);
  }, [svg, w, h]);
  fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
