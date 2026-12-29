const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ESC[c]);

export const ikon = (nama, ukuran, kelas = '') =>
  `<svg class="ikon ${kelas}" width="${ukuran}" height="${ukuran}" aria-hidden="true"><use href="aset/ikon/lucide.svg#${nama}"/></svg>`;

// Updates `lama` in place so that a refresh keeps focus, scroll position and running animations.
export function tempel(lama, html) {
  const baru = document.createElement('template');
  baru.innerHTML = html;
  samakanAnak(lama, baru.content);
}

function samakanAnak(lama, baru) {
  const a = [...lama.childNodes], b = [...baru.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) lama.append(n);
    else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o.dataset?.kunci !== n.dataset?.kunci)) o.replaceWith(n);
    else if (n.nodeType !== Node.ELEMENT_NODE) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; }
    else {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      samakanAnak(o, n);
    }
  });
  a.slice(b.length).forEach((n) => n.remove());
}
