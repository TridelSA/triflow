/* Contrôle de lisibilité : pour chaque texte visible de la page, contraste entre sa couleur et le fond réel derrière lui.
   Rend la liste des textes trop pâles (rapport < seuil), avec un sélecteur pour les retrouver. */
(seuil => {
  const rgb = c => {
    const m = c.match(/[\d.]+/g);
    return m ? m.map(Number) : [0, 0, 0, 0];
  };
  const L = ([r, g, b]) => {
    const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const mix = (top, bot) => {
    const a = top[3] ?? 1;
    return [0, 1, 2].map(i => top[i] * a + bot[i] * (1 - a));
  };
  const bgOf = el => {
    const layers = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== 'none' && !/url\(/.test(cs.backgroundImage)) {
        const cols = cs.backgroundImage.match(/rgba?\([^)]+\)/g);
        if (cols) layers.push(rgb(cols[0]).length === 3 ? [...rgb(cols[0]), 1] : rgb(cols[0]));
      }
      const c = rgb(cs.backgroundColor);
      if (c.length === 3) c.push(1);
      if (c[3] > 0) {
        layers.push(c);
        if (c[3] >= 0.99) break;
      }
      if (cs.backgroundImage !== 'none' && /url\(/.test(cs.backgroundImage)) return null;
    }
    let col = [255, 255, 255];
    if (!layers.length || layers[layers.length - 1][3] < 0.99) col = rgb(getComputedStyle(document.body).backgroundColor).slice(0, 3);
    for (let i = layers.length - 1; i >= 0; i--) col = mix(layers[i], col);
    return col;
  };
  const sel = el => {
    const p = [];
    for (let e = el; e && e.nodeType === 1 && p.length < 4; e = e.parentElement)
      p.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : ''));
    return p.join(' > ');
  };
  const bad = [],
    seen = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    const t = n.textContent.trim();
    if (!t || /^[·—–\-]$/.test(t)) continue;
    const el = n.parentElement;
    if (!el || seen.has(el) || el.closest('.hero, svg, [aria-hidden=true], .sr-only, option, script, style, #toast')) continue;
    seen.add(el);
    const r = el.getBoundingClientRect(),
      cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || +cs.opacity < 0.5 || r.bottom < 0 || r.top > innerHeight) continue;
    let o = 1;
    for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
    if (o < 0.5) continue;
    const bg = bgOf(el);
    if (!bg) continue;
    const fg = mix(rgb(cs.color).length === 3 ? [...rgb(cs.color), 1] : rgb(cs.color), bg);
    const a = L(fg),
      b = L(bg),
      k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (k < seuil) bad.push(`${k.toFixed(1)} « ${t.slice(0, 30)} » ${sel(el)}`);
  }
  return bad;
})
