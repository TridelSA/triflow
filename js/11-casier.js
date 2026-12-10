/* Casier : petit meuble à tiroirs en traits fins (moteur Hairline de Lucas Marques, MIT, js/hairline.js).
 * Affiché dans la page Emplacements quand rien n'est choisi : chaque tiroir = un vrai emplacement,
 * le texte en haut à droite dit lequel ; un clic l'ouvre. La figure elle-même vient de la skill
 * hairline-create (format d'origine, non modifié) et est enfermée ici pour ne pas toucher aux globales. */
const HL_FIGS = {};
const HL_ON = new Map(); // élément -> figure montée
(() => {
  const hairline = fig => (HL_FIGS[fig.name] = fig);
  /**
   * Casier: the workshop's small-parts cabinet, four columns of drawers on three
   * rows. At rest a few drawers stand ajar, one of them marked. The drawer under
   * the pointer slides out and the others close, staggered outwards from it on
   * the 700ms lift curve. Its place goes to the read-out. The slider is how far
   * a drawer slides out, in world units.
   *
   * Hit test: the closed front of each drawer, a fixed quad on the cabinet's
   * face, so a drawer sliding away from the pointer cannot drop the choice.
   */
  const {Cam, fit, proj, facing, rings, prism, rrect, poly, clamp, tween, tset, tval, tdone, mk, solid, put, register, pointer, disposer} =
    HL;

  const COLS = 4,
    ROWS = 3,
    DW = 24,
    DH = 14,
    G = 4,
    M = 5,
    T = 3;
  const W = COLS * DW + (COLS - 1) * G + 2 * M,
    H = ROWS * DH + (ROWS - 1) * G + 2 * M,
    D = 46;
  const AJAR = [0, 3, 0, 0, 0, 0, 7, 0, 2, 0, 0, 4]; // rest: an uneven cabinet, not a flat one
  const MARK = 6; // the drawer the eye starts on

  /** Drawer i: column, row (0 at the bottom), and its box on the face, in x and z. */
  function box(i) {
    const c = i % COLS,
      r = Math.floor(i / COLS);
    const x0 = M + c * (DW + G),
      z0 = M + r * (DH + G);
    return {c, r, x0, x1: x0 + DW, z0, z1: z0 + DH};
  }

  function mount({stage, svg, read}, value) {
    const bag = disposer();
    let pull = value;
    let names = null;
    try {
      names = JSON.parse(stage.getAttribute('data-labels') || 'null');
    } catch (e) {
      names = null;
    }

    const C = Cam(45, 0.5, 1.86);
    fit(
      C,
      [
        [0, -D, 0],
        [W, -D, H],
        [0, T + 30, 0],
        [W, T + 30, 0],
        [0, 0, H],
        [W, 0, 0]
      ],
      200,
      166
    );
    const P = proj(C),
      front = facing(C);
    const onFace = (ring, y) => ring.map(q => P(q.u, y, q.v));

    const g = mk('g', {}, svg);
    // the cabinet body, then the openings on its face, behind every drawer
    const [bo, bi] = rings(-2, -D, W + 2, 0, 5, 1.8);
    put(solid(g), prism(P, front, bo, bi, 0, H));
    const ds = [];
    for (let i = 0; i < COLS * ROWS; i++) {
      const b = box(i);
      mk('path', {d: poly(onFace(rrect(b.x0 - 1, b.z0 - 1, b.x1 + 1, b.z1 + 1, 2, 4), 0)), class: 'nf lo'}, g);
      ds.push({...b, i, d: tween(AJAR[i])});
    }
    // bottom row first, then left to right: a drawer is painted after everything behind it
    for (const dr of ds) {
      dr.s = solid(g);
      dr.slot = mk('path', {class: 'nf lo'}, dr.s.g); // the label holder
      dr.grip = mk('path', {class: 'nf'}, dr.s.g); // the pull
      dr.last = -1;
    }
    const mark = (dr, on) => {
      dr.s.sil.classList.toggle('hi', on);
      dr.grip.classList.toggle('hi', on);
    };
    mark(ds[MARK], true);

    function draw(dr, d) {
      if (Math.abs(d - dr.last) < 0.01) return; // nothing moved: leave the path alone
      dr.last = d;
      const [o, n] = rings(dr.x0, 0, dr.x1, T + d, 1.5, 1.2);
      put(dr.s, prism(P, front, o, n, dr.z0, dr.z1));
      const xc = (dr.x0 + dr.x1) / 2,
        y = T + d;
      dr.grip.setAttribute('d', poly(onFace(rrect(xc - 5, dr.z0 + 3, xc + 5, dr.z0 + 6, 1.5, 4), y)));
      dr.slot.setAttribute('d', poly(onFace(rrect(xc - 7, dr.z0 + 8.5, xc + 7, dr.z1 - 2, 1, 4), y)));
    }

    // hit quads: each drawer's closed front, projected once; they never move
    const quads = ds.map(dr => [P(dr.x0, T, dr.z0), P(dr.x1, T, dr.z0), P(dr.x1, T, dr.z1), P(dr.x0, T, dr.z1)]);
    const inside = (q, [x, y]) => {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const a = q[k],
          b = q[(k + 1) % 4],
          cr = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
        s += cr > 0 ? 1 : -1;
      }
      return Math.abs(s) === 4;
    };
    const hit = p => quads.findIndex(q => inside(q, p));

    const B = register(stage, (_dt, now) => {
      let moving = false;
      for (const dr of ds) {
        draw(dr, tval(dr.d, now));
        if (!tdone(dr.d, now)) moving = true;
      }
      return moving;
    });
    bag.add(B.unregister);

    let act = -1;
    const caption = a => {
      if (a < 0) return 'rest';
      const nm = names && names[a];
      return nm ? String(nm) : ds[a].r + 1 + '·' + (ds[a].c + 1);
    };
    /** Opens drawer a and closes the others; -1 sets the cabinet back as it was. */
    function setActive(a, force) {
      if (a === act && !force) return;
      const now = performance.now(),
        from = a >= 0 ? a : act >= 0 ? act : MARK;
      act = a;
      for (const dr of ds) {
        const far = Math.max(Math.abs(dr.c - ds[from].c), Math.abs(dr.r - ds[from].r));
        const to = a < 0 ? AJAR[dr.i] * clamp(pull / 22, 0.4, 1.4) : dr.i === a ? pull : 0;
        tset(dr.d, to, now, far * 45);
        mark(dr, a < 0 ? dr.i === MARK : dr.i === a);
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
    name: 'casier',
    means: 'A small-parts cabinet: the drawer under the pointer slides out and the others close behind it.',
    rules: [1, 2, 5, 6],
    range: [12, 22, 30],
    tour: [[150, 200], [235, 150], [270, 215], null],
    mount
  });
})();

/** Les 12 emplacements les plus remplis (ordre de lecture : rangée du haut d'abord). */
function casierLieux() {
  const n = new Map();
  for (const p of db.pieces.filter(live)) for (const s of p.stock || []) if (s.qte > 0) n.set(s.lieuId, (n.get(s.lieuId) || 0) + 1);
  const top = [...n]
    .map(([id, c]) => [getLieu(id), c])
    .filter(([l]) => l && liveLieu(l) && !isStatut(l))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .sort((a, b) => lieuCode(a[0]).localeCompare(lieuCode(b[0]), 'fr', {numeric: true}));
  const labels = Array(12).fill(null),
    ids = Array(12).fill(null);
  top.forEach(([l, c], k) => {
    const i = (2 - Math.floor(k / 4)) * 4 + (k % 4);
    labels[i] = `${lieuCode(l)} · ${c} ${plural(c, 'pièce', 'pièces')}`;
    ids[i] = l.id;
  });
  return {labels, ids};
}
function casierHTML(text) {
  const {labels, ids} = casierLieux();
  return `<div class="placeholder hl-wrap"><div class="hl-casier" data-hairline="casier" role="img" aria-label="Meuble à tiroirs : chaque tiroir est un emplacement" data-labels="${esc(JSON.stringify(labels))}" data-ids="${esc(JSON.stringify(ids))}"></div><p class="hl-read" aria-live="polite">${esc(text)}</p></div>`;
}
/** Monte les figures présentes dans la page, démonte celles qui ont disparu. */
function hlMount() {
  for (const [el, h] of HL_ON) if (!el.isConnected) (h.destroy(), HL_ON.delete(el));
  if (typeof HL === 'undefined') return;
  for (const stage of document.querySelectorAll('[data-hairline]')) {
    const fig = HL_FIGS[stage.dataset.hairline];
    if (!fig || HL_ON.has(stage)) continue;
    HL.inject(document);
    const svg = HL.mk('svg', {viewBox: '0 0 400 320', 'aria-hidden': 'true'}, stage);
    const out = stage.parentNode.querySelector('.hl-read'),
      first = out ? out.textContent : '';
    let idx = -1;
    const read = {
      set textContent(v) {
        const labels = JSON.parse(stage.dataset.labels || '[]');
        idx = labels.indexOf(v);
        if (out) out.textContent = v === 'rest' ? first : v && /·/.test(v) && !/pièce/.test(v) ? 'Tiroir vide' : v;
        stage.style.cursor = idx >= 0 ? 'pointer' : '';
      },
      get textContent() {
        return out ? out.textContent : '';
      }
    };
    stage.addEventListener('click', () => {
      const id = JSON.parse(stage.dataset.ids || '[]')[idx];
      if (id) ACT.goto({view: 'lieux', id});
    });
    HL_ON.set(stage, fig.mount({stage, svg, read}, fig.range[1]));
  }
}
