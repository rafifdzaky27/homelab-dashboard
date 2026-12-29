const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ESC[c]);

export const icon = (name, size, cls = '') =>
  `<svg class="icon ${cls}" width="${size}" height="${size}" aria-hidden="true"><use href="assets/icons/lucide.svg#${name}"/></svg>`;

// Updates `old` in place so that a refresh keeps focus, scroll position and running animations.
export function patch(old, html) {
  const fresh = document.createElement('template');
  fresh.innerHTML = html;
  patchChildren(old, fresh.content);
}

function patchChildren(old, fresh) {
  const a = [...old.childNodes], b = [...fresh.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) old.append(n);
    else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o.dataset?.key !== n.dataset?.key)) o.replaceWith(n);
    else if (n.nodeType !== Node.ELEMENT_NODE) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; }
    else {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      patchChildren(o, n);
    }
  });
  a.slice(b.length).forEach((n) => n.remove());
}
