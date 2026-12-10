/* Étagère : une étagère du magasin dessinée en traits fins (moteur Hairline de Lucas Marques, MIT, js/hairline.js).
 * Affichée dans la page Emplacements quand rien n'est choisi. Codes Tridel : « C45A » = rangée C,
 * étagère 40, étage 5, caisse A (le chemin de l'emplacement mis bout à bout). Une caisse dessinée =
 * un vrai emplacement : le survol dit son code et ses pièces, un clic l'ouvre. ‹ › change d'étagère.
 * La figure vient de la skill hairline-create (format d'origine) et est enfermée ici. */
const HL_FIGS = {};
const HL_ON = new Map(); // élément -> {h: figure montée, sig: données utilisées}
(() => {
  const hairline = fig => (HL_FIGS[fig.name] = fig);
  /**
   * Étagère: one shelving unit of the store, four posts and a shelf per level,
   * grey crates side by side on each shelf. At rest a few crates stand a little
   * out, one of them marked. The crate under the pointer slides out towards the
   * reader and the others go back, staggered outwards from it. Its place goes to
   * the read-out. The slider is how far a crate slides out, in world units.
   *
   * Crates are flat, four places per shelf, and one can sit on another. Where
   * they are comes from data-crates on the stage, [level, place, stack] each,
   * with data-rows levels; the read-out names from data-labels.
   * Hit test: the front of each crate in its rest place, a fixed quad.
   */
  const {
    Cam,
    fit,
    proj,
    facing,
    rings,
    prism,
    rrect,
    poly,
    open,
    ringAt,
    clamp,
    tween,
    tset,
    tval,
    tdone,
    mk,
    solid,
    put,
    register,
    pointer,
    disposer
  } = HL;

  const COLS = 4,
    CW = 25,
    GAP = 2.5,
    SIDE = 3,
    CD = 30,
    CH = 7,
    LV = 21,
    PT = 2,
    POST = 2.2,
    D = 34,
    FOOT = 4;
  // default cabinet: [level, slot, stack] per crate, some crates set one on another
  const DEMO = [
    [0, 0, 0],
    [0, 1, 0],
    [0, 1, 1],
    [0, 2, 0],
    [0, 3, 0],
    [1, 0, 0],
    [1, 0, 1],
    [1, 1, 0],
    [1, 2, 0],
    [2, 0, 0],
    [2, 1, 0],
    [2, 2, 0],
    [2, 2, 1],
    [2, 3, 0],
    [3, 0, 0],
    [3, 1, 0],
    [3, 3, 0],
    [3, 3, 1]
  ];

  function mount({stage, svg, read}, value) {
    const bag = disposer();
    const attr = (k, d) => {
      const v = Number(stage.getAttribute(k));
      return Number.isFinite(v) && v > 0 ? v : d;
    };
    let names = null,
      list = null;
    try {
      names = JSON.parse(stage.getAttribute('data-labels') || 'null');
      list = JSON.parse(stage.getAttribute('data-crates') || 'null');
    } catch (e) {
      names = list = null;
    }
    if (!Array.isArray(list) || !list.length) list = DEMO;
    const ROWS = clamp(Math.round(attr('data-rows', 1 + Math.max(...list.map(q => q[0])))), 1, 7);
    let pull = value;

    const W = SIDE * 2 + COLS * CW + (COLS - 1) * GAP,
      H = FOOT + ROWS * LV + PT;
    const zl = r => FOOT + r * LV; // top of shelf r
    const S = Math.min(2.1, 290 / (0.354 * (W + D + 30) + 0.866 * H), 300 / (0.707 * (W + D + 30)));
    const C = Cam(45, 0.5, S);
    fit(
      C,
      [
        [0, -D, 0],
        [W, -D, H],
        [0, 34, 0],
        [W, 34, 0],
        [0, 0, H],
        [W, 0, 0],
        [0, -D, H]
      ],
      200,
      166
    );
    const P = proj(C),
      front = facing(C);

    const g = mk('g', {}, svg);
    const block = (parent, x0, y0, x1, y1, z0, z1, r, b) => {
      const [o, n] = rings(x0, y0, x1, y1, r, b);
      const s = solid(parent);
      put(s, prism(P, front, o, n, z0, z1));
      return s;
    };
    const post = (x, y, z0, z1) => block(g, x, y, x + POST, y + POST, z0, z1, 0.8, 0.5);

    // crates, bottom shelf first; each: rest place, tween, its paths
    const AJAR = i => [0, 2, 0, 0, 5, 0, 0, 1, 0, 3, 0, 0, 0][(i * 7 + 3) % 13];

    const cs = [];
    for (let r = 0; r < ROWS; r++) {
      const z = zl(r);
      // posts: the back two and the front left go behind this level's crates, the front right in front of them
      post(0, -D, z - (r ? LV - PT : FOOT), z + LV - PT);
      post(W - POST, -D, z - (r ? LV - PT : FOOT), z + LV - PT);
      block(g, 0, -D, W, 0, z - PT, z, 1, 0.8); // the shelf
      post(0, -POST, z - (r ? LV - PT : FOOT), z + LV - PT);
      const here = list.map((q, i) => ({i, c: q[1], st: q[2]})).filter((q, i) => list[i][0] === r && q.c < COLS && q.st < 2);
      here.sort((a, b) => a.c - b.c || a.st - b.st);
      for (const q of here) {
        const x0 = SIDE + q.c * (CW + GAP);
        const s = solid(g);
        s.sil.classList.add('caisse');
        const inside = mk('path', {class: 'lo caisse-in'}, s.g);
        const grip = mk('path', {class: 'nf'}, s.g),
          tag = mk('path', {class: 'nf lo'}, s.g);
        cs[q.i] = {i: q.i, r, c: q.c, st: q.st, x0, z: z + q.st * CH, s, inside, grip, tag, d: tween(AJAR(q.i)), last: -1};
      }
      post(W - POST, -POST, z - (r ? LV - PT : FOOT), z + LV - PT);
    }
    block(g, 0, -D, W, 0, H - PT, H, 1, 0.8); // the top shelf
    const all = cs.filter(Boolean);
    // a crate set on another rides with it when the one below slides out
    for (const k of all) k.below = k.st ? all.find(b => b.r === k.r && b.c === k.c && b.st === k.st - 1) || null : null;
    const MARK = all[Math.min(all.length - 1, 6)].i;

    const onFace = (ring, y) => ring.map(q => P(q.u, y, q.v));
    function draw(k, d) {
      if (Math.abs(d - k.last) < 0.01) return;
      k.last = d;
      const y1 = -2 + d,
        y0 = y1 - CD,
        x1 = k.x0 + CW;
      const [o, n] = rings(k.x0, y0, x1, y1, 2, 1.3);
      put(k.s, prism(P, front, o, n, k.z, k.z + CH));
      k.inside.setAttribute('d', poly(ringAt(P, n, k.z + CH)));
      const xc = k.x0 + CW / 2;
      k.grip.setAttribute('d', poly(onFace(rrect(xc - 4.5, k.z + CH - 2.8, xc + 4.5, k.z + CH - 1.2, 0.8, 4), y1)));
      k.tag.setAttribute('d', poly(onFace(rrect(xc - 6, k.z + 1.2, xc + 6, k.z + 3.4, 0.6, 3), y1)));
    }
    const mark = (k, on) => {
      k.s.sil.classList.toggle('hi', on);
      k.grip.classList.toggle('hi', on);
    };
    mark(cs[MARK], true);

    const quads = cs.map(k => (k ? [P(k.x0, -2, k.z), P(k.x0 + CW, -2, k.z), P(k.x0 + CW, -2, k.z + CH), P(k.x0, -2, k.z + CH)] : null));
    const within = (q, [x, y]) => {
      let s = 0;
      for (let j = 0; j < 4; j++) {
        const a = q[j],
          b = q[(j + 1) % 4];
        s += (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0 ? 1 : -1;
      }
      return Math.abs(s) === 4;
    };
    const hit = p => quads.findIndex(q => q && within(q, p));

    const B = register(stage, (_dt, now) => {
      let moving = false;
      for (const k of all) {
        draw(k, tval(k.d, now) + (k.below ? tval(k.below.d, now) : 0));
        if (!tdone(k.d, now)) moving = true;
      }
      return moving;
    });
    bag.add(B.unregister);

    let act = -1;
    const caption = a =>
      a < 0 ? 'rest' : names && names[a] ? String(names[a]) : cs[a].r + 1 + '·' + 'abcd'[cs[a].c] + (cs[a].st ? '+' : '');
    function setActive(a, force) {
      if (a === act && !force) return;
      const now = performance.now(),
        from = cs[a >= 0 ? a : act >= 0 ? act : MARK];
      act = a;
      for (const k of all) {
        const far = Math.max(Math.abs(k.c - from.c), Math.abs(k.r - from.r));
        tset(k.d, a < 0 ? AJAR(k.i) * clamp(pull / 16, 0.4, 1.4) : k.i === a ? pull : 0, now, far * 40);
        mark(k, a < 0 ? k.i === MARK : k.i === a);
      }
      read.textContent = caption(a);
      B.wake();
    }

    bag.add(pointer(stage, {move: p => setActive(hit(p)), leave: () => setActive(-1)}));
    bag.add(() => svg.replaceChildren());
    read.textContent = 'rest';
    return {
      set: v => {
        pull = v;
        setActive(act, true);
      },
      destroy: bag.dispose
    };
  }

  hairline({
    name: 'etagere',
    means: 'A shelving unit with crates on each shelf: the crate under the pointer slides out and the others go back.',
    rules: [1, 2, 5, 6],
    range: [10, 16, 22],
    tour: [[160, 200], [220, 120], [260, 190], null],
    mount
  });
})();

/** Code d'emplacement → {row, sh, lv, cr} (« C45A », « A / 11 / 1 »…), ou null. */
function etgParse(l) {
  const s = pathOf(l)
    .join('')
    .replace(/[\s./-]/g, '');
  const m = s.match(/^([A-Za-z])(\d)(\d)([A-Za-z]|\d)?/);
  if (!m) return null;
  const cr = m[4] ? (/\d/.test(m[4]) ? +m[4] - 1 : m[4].toLowerCase().charCodeAt(0) - 97) : 0;
  return {row: m[1].toUpperCase(), sh: +m[2] * 10, lv: +m[3], cr: Math.max(0, Math.min(7, cr))};
}
/** Toutes les étagères connues : clé « salle|A10 » → caisses. */
function etgAll() {
  const n = new Map();
  for (const p of db.pieces.filter(live)) for (const s of p.stock || []) if (s.qte > 0) n.set(s.lieuId, (n.get(s.lieuId) || 0) + 1);
  const all = new Map();
  for (const l of db.lieux) {
    if (!liveLieu(l) || isStatut(l)) continue;
    const c = etgParse(l);
    if (!c || c.lv < 1) continue;
    const s = getSalle(l.salleId),
      key = l.salleId + '|' + c.row + c.sh;
    if (!all.has(key)) all.set(key, {key, name: c.row + c.sh, salle: s ? salleCode(s) : '', items: [], pieces: 0});
    const e = all.get(key);
    e.items.push({l, ...c, n: n.get(l.id) || 0});
    e.pieces += n.get(l.id) || 0;
  }
  return [...all.values()].sort((a, b) => (a.salle + a.name).localeCompare(b.salle + b.name, 'fr', {numeric: true}));
}
function etagereHTML(text) {
  const all = etgAll();
  if (!all.length) return placeholder('shelf', text);
  let e = all.find(x => x.key === S.etg);
  if (!e) e = all.reduce((a, b) => (b.pieces > a.pieces ? b : a));
  const rows = Math.min(7, Math.max(3, ...e.items.map(x => x.lv)));
  const labels = [],
    ids = [],
    crates = [];
  // quatre places par étage ; la 5e caisse se pose sur la 1re, la 6e sur la 2e…
  for (const x of e.items.filter(x => x.lv <= rows && x.cr < 8).sort((a, b) => a.lv - b.lv || a.cr - b.cr)) {
    const i = crates.push([x.lv - 1, x.cr % 4, Math.floor(x.cr / 4)]) - 1;
    labels[i] =
      `${e.name.slice(0, 1)}${e.name.slice(1, 2)}${x.lv}${'ABCDEFGH'[x.cr]} · ${x.n ? x.n + ' ' + plural(x.n, 'pièce', 'pièces') : 'vide'}`;
    ids[i] = x.l.id;
  }
  const k = all.indexOf(e),
    nav = (d, ic, lab) =>
      all.length > 1
        ? `<button class="btn icon-only etg-go${d < 0 ? ' prev' : ''}" data-act="etg" data-k="${esc(all[(k + d + all.length) % all.length].key)}" aria-label="${lab}">${icon('chev')}</button>`
        : '';
  return `<div class="placeholder hl-wrap"><div class="etg-h">${nav(-1, 'chev', 'Étagère précédente')}<div><b>Étagère ${esc(e.name)}</b><span>${esc(e.salle)} · ${rows} étages · ${e.pieces} ${plural(e.pieces, 'pièce', 'pièces')}</span></div>${nav(1, 'chev', 'Étagère suivante')}</div><div class="hl-etagere" data-hairline="etagere" role="img" aria-label="Étagère ${esc(e.name)} : chaque caisse est un emplacement" data-rows="${rows}" data-crates="${esc(JSON.stringify(crates))}" data-labels="${esc(JSON.stringify(labels))}" data-ids="${esc(JSON.stringify(ids))}"></div><p class="hl-read" aria-live="polite">${esc(text)}</p></div>`;
}
/** Monte les figures présentes dans la page ; redessine si l'étagère a changé ; démonte celles qui ont disparu. */
function hlMount() {
  for (const [el, m] of HL_ON) if (!el.isConnected) (m.h.destroy(), HL_ON.delete(el));
  if (typeof HL === 'undefined') return;
  for (const stage of document.querySelectorAll('[data-hairline]')) {
    const fig = HL_FIGS[stage.dataset.hairline];
    if (!fig) continue;
    const sig = stage.dataset.labels + stage.dataset.rows + stage.dataset.crates,
      was = HL_ON.get(stage);
    if (was && was.sig === sig) continue;
    if (was) was.h.destroy();
    stage.querySelectorAll(':scope > svg').forEach(x => x.remove());
    HL.inject(document);
    const svg = HL.mk('svg', {viewBox: '0 0 400 320', 'aria-hidden': 'true'}, stage);
    const out = stage.parentNode.querySelector('.hl-read'),
      first = out ? out.textContent : '';
    const read = {
      set textContent(v) {
        stage._hlIdx = JSON.parse(stage.dataset.labels || '[]').indexOf(v);
        if (out) out.textContent = v === 'rest' ? first : stage._hlIdx < 0 ? '' : v;
        stage.style.cursor = stage._hlIdx >= 0 ? 'pointer' : '';
      },
      get textContent() {
        return out ? out.textContent : '';
      }
    };
    if (!was)
      stage.addEventListener('click', () => {
        const id = JSON.parse(stage.dataset.ids || '[]')[stage._hlIdx];
        if (id) ACT.goto({view: 'lieux', id});
      });
    HL_ON.set(stage, {h: fig.mount({stage, svg, read}, fig.range[1]), sig});
  }
}
