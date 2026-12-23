/* Étagères du magasin dessinées en traits fins (moteur Hairline de Lucas Marques, MIT, js/hairline.js).
 * Codes Tridel : « C45A » = rangée C, étagère 40, étage 5, caisse A (chemin de l'emplacement mis bout à bout).
 * Une rangée = ses étagères côte à côte. Une étagère = 2 caisses de large, chaque étage 2 caisses de haut.
 * Ce qui est dessiné sur un étage dépend du nombre d'emplacements de cet étage (etgLayout) :
 *   0 → rien ; 1 → une palette à l'étage du bas, sinon des pièces en vrac (pas de caisse) ;
 *   2 → deux caisses côte à côte ; 3 → trois caisses côte à côte (la place vide n'est pas dessinée) ;
 *   4 → 2 × 2 (A B en bas, C D dessus).
 * Page Emplacements : liste de gauche (etgListHTML) et dessin à droite quand rien n'est choisi (etagereHTML).
 * Survol = code + pièces, clic = ouvre l'emplacement, ‹ › = rangée précédente / suivante.
 * La figure vient de la skill hairline-create (format d'origine) et est enfermée ici. */
const HL_FIGS = {};
const HL_ON = new Map(); // élément -> {h: figure montée, sig: données utilisées}
(() => {
  const hairline = fig => (HL_FIGS[fig.name] = fig);
  /**
   * Étagère: one aisle of the store, its shelving units side by side. Each unit
   * is two crates wide and two crates high per shelf. What stands on a shelf
   * comes from the stage: grey crates (side by side, one on another, or one set
   * a little higher on a block), a pallet, or loose parts. The thing under the
   * pointer slides out towards the reader and the others go back, staggered
   * outwards from it; its place goes to the read-out. The slider is how far it
   * slides out, in world units.
   *
   * data-items: [unit, shelf, kind, place, stack, raise] each, kind "c" crate,
   * "p" pallet, "v" loose; data-units, data-rows; names from data-labels.
   * Hit test: the front of each thing in its rest place, a fixed quad.
   *
   * The handle also has focus(list): those things slide out and stay out, each
   * with a dashed drop to the floor and a dot, the way a search lands on its
   * place; and show(i): one thing slides out a moment and goes back, when what
   * it holds has changed.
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
    ringAt,
    clamp,
    tween,
    tset,
    tval,
    tdone,
    mk,
    solid,
    put,
    flatDot,
    place,
    register,
    pointer,
    disposer
  } = HL;

  const CW = 40,
    GAP = 2.5,
    SIDE = 3,
    CD = 30,
    CH = 11,
    LV = 28,
    PT = 2,
    POST = 2.2,
    D = 34,
    FOOT = 4,
    SG = 1.5;
  const W1 = 2 * SIDE + 2 * CW + GAP;
  const PCH = 9, // hauteur d'un cadre de palette CFF (une planche)
    PB = 6.5; // palette : dés + plateau (deux cadres posés dessus)
  const DEMO = [
    [0, 0, 'p', 0, 0, 0],
    [0, 1, 'c', 0, 0, 0],
    [0, 1, 'c', 1, 0, 0],
    [0, 2, 'c', 0, 0, 0, '', 3],
    [0, 2, 'c', 1, 0, 0, '', 3],
    [0, 2, 'c', 2, 0, 0, '', 3],
    [1, 0, 'p', 0, 0, 0],
    [1, 1, 'c', 0, 0, 0],
    [1, 1, 'c', 1, 0, 0],
    [1, 1, 'c', 0, 1, 0],
    [1, 1, 'c', 1, 1, 0],
    [1, 2, 'v', 0, 0, 0]
  ];

  /* Objets dessinés à la place des caisses (vrac ou sur palette) : chaque objet = des volumes {x0,x1,ya,yb,r,z0,z1}
     (ya, yb comptés depuis l'avant, négatifs) et des traits {t:'ring'|'face'|'line'}. Du fond vers l'avant, du bas vers le haut. */
  const box = (x0, x1, ya, yb, r, z0, z1, deco = []) => ({
    x0,
    x1,
    ya,
    yb,
    r: Math.max(0.3, Math.min(r, (x1 - x0) / 2 - 0.05, (yb - ya) / 2 - 0.05)),
    z0,
    z1,
    deco
  });
  const ringT = (cx, cy, rr, z) => ({t: 'ring', x0: cx - rr, x1: cx + rr, ya: cy - rr, yb: cy + rr, r: rr - 0.05, z});
  // taille d'après la puissance : 0 (0,5 kW et moins) à 1 (250 kW et plus) ; puissance inconnue = taille moyenne
  const kwT = (kw, d) => (kw > 0 ? clamp(Math.log(kw / 0.5) / Math.log(500), 0, 1) : d);
  const OBJ = {
    variateur(x0, x1, z, pal, kw) {
      // variateurs de vitesse debout : boîtier, afficheur et clavier en façade, grille d'aération en bas, capot dessus.
      // Plus la puissance est grande, plus le boîtier est grand ; les petits sont rangés à plusieurs côte à côte.
      const t = kwT(kw, 0.4),
        w = 6 + t * 18, // debout : plus haut que large
        h = 13 + t * 9,
        dd = 8 + t * 12,
        W = x1 - x0,
        c = t > 0.6 ? 1 : clamp(Math.floor((W + 3) / (w + 3)), 1, 3),
        cy = -CD / 2,
        pad = (W - c * w - (c - 1) * 3) / 2,
        out = [];
      for (let i = 0; i < c; i++) {
        const a = x0 + pad + i * (w + 3),
          f = cy + dd / 2,
          face = (u0, u1, v0, v1, cls) => ({t: 'face', x0: a + w * u0, x1: a + w * u1, z0: z + h * v0, z1: z + h * v1, dy: f, cls});
        out.push(
          box(a, a + w, cy - dd / 2, f, 1.2, z, z + h, [
            face(0.2, 0.8, 0.7, 0.88, 'lo vfd-scr'), // afficheur
            face(0.3, 0.7, 0.5, 0.64, 'nf lo'), // clavier
            ...[0.1, 0.18, 0.26].map(v => face(0.15, 0.85, v, v + 0.03)) // grille d'aération
          ])
        );
        out.push(box(a + 1, a + w - 1, cy - dd / 2 + 1, f - 1, 0.8, z + h, z + h + 1.4)); // capot
      }
      return out;
    },
    cable(x0, x1, z) {
      // couronnes de câble posées à plat, une deuxième sur la première
      const w = x1 - x0,
        c = clamp(Math.floor(w / 24), 1, 3),
        dd = Math.min(24, (w - (c - 1) * 3) / c),
        cy = -CD / 2,
        pad = (w - c * dd - (c - 1) * 3) / 2,
        coil = (cx, d, zz) =>
          box(cx - d / 2, cx + d / 2, cy - d / 2, cy + d / 2, d / 2, zz, zz + 4.5, [
            ringT(cx, cy, d / 5, zz + 4.5),
            ringT(cx, cy, d / 2 - 2.6, zz + 4.5)
          ]);
      const out = [];
      for (let i = 0; i < c; i++) out.push(coil(x0 + pad + dd / 2 + i * (dd + 3), dd, z));
      out.push(coil(x0 + pad + dd / 2, dd * 0.82, z + 4.5));
      return out;
    },
    moteur(x0, x1, z, pal, kw) {
      // moteur couché : pattes, capot de ventilateur, carcasse à ailettes, boîte à bornes, bout d'arbre.
      // Puissance connue : taille selon la puissance (k = échelle), les petits à plusieurs côte à côte.
      const k = kw > 0 ? 0.5 + 0.5 * kwT(kw, 1) : 1,
        w = x1 - x0,
        c = kw > 0 ? clamp(Math.floor((w + 4) / (39 * k + 4)), 1, 3) : w >= 62 ? 2 : 1,
        L = Math.min(30 * k, (w - c * 9 * k - (c - 1) * 4) / c),
        cy = -CD / 2,
        out = [],
        Z = h => z + h * k;
      let bx = x0 + (w - c * (L + 9 * k) - (c - 1) * 4) / 2 + 4 * k;
      for (let i = 0; i < c; i++) {
        if (k !== 1) {
          out.push(box(bx + 2 * k, bx + 7 * k, cy - 9 * k, cy + 9 * k, 0.6, z, Z(2)));
          out.push(box(bx + L - 7 * k, bx + L - 2 * k, cy - 9 * k, cy + 9 * k, 0.6, z, Z(2)));
          out.push(box(bx - 4 * k, bx, cy - 6 * k, cy + 6 * k, 3 * k, Z(3), Z(13)));
          out.push(
            box(
              bx,
              bx + L,
              cy - 7.5 * k,
              cy + 7.5 * k,
              3 * k,
              Z(2),
              Z(14),
              [4.5, 7, 9.5, 12].map(h => ({t: 'face', x0: bx + 2, x1: bx + L - 2, z0: Z(h) - 0.3, z1: Z(h) + 0.3, dy: cy + 7.5 * k}))
            )
          );
          out.push(box(bx + L / 2 - 4 * k, bx + L / 2 + 4 * k, cy - 4 * k, cy + 4 * k, 1, Z(14), Z(17.5)));
          out.push(box(bx + L, bx + L + 5 * k, cy - 1.6 * k, cy + 1.6 * k, 1.5 * k, Z(7), Z(10)));
          bx += L + 9 * k + 4;
          continue;
        }
        out.push(box(bx + 2, bx + 7, cy - 9, cy + 9, 0.6, z, z + 2));
        out.push(box(bx + L - 7, bx + L - 2, cy - 9, cy + 9, 0.6, z, z + 2));
        out.push(box(bx - 4, bx, cy - 6, cy + 6, 3, z + 3, z + 13));
        out.push(
          box(
            bx,
            bx + L,
            cy - 7.5,
            cy + 7.5,
            3,
            z + 2,
            z + 14,
            [4.5, 7, 9.5, 12].map(h => ({t: 'face', x0: bx + 2, x1: bx + L - 2, z0: h + z - 0.3, z1: h + z + 0.3, dy: cy + 7.5}))
          )
        );
        out.push(box(bx + L / 2 - 4, bx + L / 2 + 4, cy - 4, cy + 4, 1, z + 14, z + 17.5));
        out.push(box(bx + L, bx + L + 5, cy - 1.6, cy + 1.6, 1.5, z + 7, z + 10));
        bx += L + 9 + 4;
      }
      return out;
    },
    tuyau(x0, x1, z) {
      // tubes et barres couchés : 4 en bas, 3 dessus
      const out = [];
      for (let i = 0; i < 4; i++) out.push(box(x0 + 1, x1 - 1, -CD + 3 + i * 6.3, -CD + 8 + i * 6.3, 2.4, z, z + 5));
      for (let i = 0; i < 3; i++) out.push(box(x0 + 2, x1 - 2, -CD + 6.2 + i * 6.3, -CD + 11.2 + i * 6.3, 2.4, z + 4.4, z + 9.4));
      return out;
    },
    carton(x0, x1, z, pal) {
      const w = x1 - x0,
        c = w >= 50 ? 2 : 1,
        bw = (w - 3 * (c - 1)) / c,
        tape = (a, b, ya, yb, zz) => ({
          t: 'line',
          pts: [
            [(a + b) / 2, ya, zz],
            [(a + b) / 2, yb, zz],
            [(a + b) / 2, yb, zz - 3]
          ]
        }),
        out = [];
      for (let i = 0; i < c; i++) {
        const a = x0 + i * (bw + 3);
        out.push(box(a, a + bw, -CD + 3, -3, 0.6, z, z + 12, [tape(a, a + bw, -CD + 3, -3, z + 12)]));
      }
      if (!pal) out.push(box(x0 + 3, x0 + bw - 5, -CD + 6, -6, 0.6, z + 12, z + 21, [tape(x0 + 3, x0 + bw - 5, -CD + 6, -6, z + 21)]));
      return out;
    },
    fut(x0, x1, z, pal) {
      // fûts debout : couvercle, bonde
      const w = x1 - x0,
        dd = Math.min(16, w - 2),
        c = clamp(Math.floor((w + 3) / (dd + 3)), 1, 4),
        h = 15,
        cy = -CD / 2,
        pad = (w - c * dd - (c - 1) * 3) / 2,
        out = [];
      for (let i = 0; i < c; i++) {
        const cx = x0 + pad + dd / 2 + i * (dd + 3);
        out.push(
          box(cx - dd / 2, cx + dd / 2, cy - dd / 2, cy + dd / 2, dd / 2, z, z + h, [
            ringT(cx, cy, dd / 2 - 1.3, z + h),
            ringT(cx + dd / 4, cy - dd / 6, 1.3, z + h)
          ])
        );
      }
      return out;
    }
  };

  function mount({stage, svg, read}, value) {
    const bag = disposer();
    // largeur d'une étagère : 2 places (caisses ou palettes) d'habitude, 3 pour les rayons plus larges (Options › Dessin des rayons)
    const NCW = stage.dataset.cw === '3' ? 3 : 2,
      W1 = 2 * SIDE + NCW * CW + (NCW - 1) * GAP;
    let list = null;
    try {
      list = JSON.parse(stage.getAttribute('data-items') || 'null');
    } catch (e) {
      list = null;
    }
    const nameOf = a => {
      try {
        return (JSON.parse(stage.getAttribute('data-labels') || 'null') || [])[a];
      } catch (e) {
        return null;
      }
    };
    if (!Array.isArray(list) || !list.length) list = DEMO;
    const num = (k, d) => {
      const v = Number(stage.getAttribute(k));
      return Number.isFinite(v) && v > 0 ? v : d;
    };
    const UNITS = clamp(Math.round(num('data-units', 1 + Math.max(...list.map(q => q[0])))), 1, 24);
    const ROWS = clamp(Math.round(num('data-rows', 1 + Math.max(...list.map(q => q[1])))), 1, 10);
    const ARM = stage.dataset.kind === 'armoire'; // armoire à étages : côtés pleins, fond, socle
    // râtelier à sondes : barres fixées au mur, à la perpendiculaire ; les sondes debout entre deux barres
    const RAT = stage.dataset.kind === 'ratelier',
      RN = RAT ? Math.max(4, 1 + Math.max(...list.map(q => q[3]))) : 0, // places (5 barres = 4 places)
      RS = 20, // largeur d'une place
      RB = 3, // épaisseur d'une barre
      RZ = 62, // hauteur des barres
      RL = 26; // longueur des barres (depuis le mur)
    let pull = value;

    const W = RAT ? RN * RS + (RN + 1) * RB : UNITS * W1 + (UNITS - 1) * SG,
      H = RAT ? RZ + 34 : FOOT + ROWS * LV + PT,
      zl = r => FOOT + r * LV;
    const SC = Math.min(2.1, 290 / (0.354 * (W + D + 30) + 0.866 * H), 330 / (0.707 * (W + D + 30)));
    const C = Cam(45, 0.5, SC);
    fit(
      C,
      [
        [0, -D, 0],
        [W, -D, H],
        [0, 30, 0],
        [W, 30, 0],
        [0, 0, H],
        [W, 0, 0],
        [0, -D, H]
      ],
      200,
      166
    );
    const P = proj(C),
      front = facing(C);
    const onFace = (ring, y) => ring.map(q => P(q.u, y, q.v));

    const g = mk('g', {}, svg);
    const block = (parent, x0, y0, x1, y1, z0, z1, r, b) => {
      const [o, n] = rings(x0, y0, x1, y1, r, b);
      const s = solid(parent);
      put(s, prism(P, front, o, n, z0, z1));
      return s;
    };

    const items = [];
    if (RAT) {
      // le mur, puis de gauche à droite : une barre, les sondes de sa place, la barre suivante…
      block(g, -2, -D - 2, W + 2, -D, 0, H + 4, 0.4, 0.3);
      const bar = k => {
        const x = k * (RS + RB);
        block(g, x, -D, x + RB, -D + RL, RZ - RB, RZ, 0.8, 0.5);
        block(g, x, -D + RL - RB, x + RB, -D + RL, RZ, RZ + 4, 0.8, 0.5); // bout relevé : la sonde ne glisse pas
        block(g, x - 1, -D, x + RB + 1, -D + 1.2, RZ - RB - 4, RZ + 1, 0.4, 0.3); // patte fixée au mur
      };
      for (let k = 0; k <= RN; k++) {
        bar(k);
        list.forEach((q, i) => {
          if (q[3] !== k) return;
          const it = {i, u: 0, r: 0, k: 's', x: k, st: RN, o: '', d: tween(0), last: -1, parts: []};
          it.x0 = RB + k * (RS + RB);
          it.x1 = it.x0 + RS;
          it.z = 0;
          it.h = H - 4;
          // deux sondes de longueurs un peu différentes, posées contre le mur
          it.pr = [0, 1].map(j => ({x: it.x0 + 6 + j * 8, L: RZ + 12 + [0, 9, 4][(j + i) % 3], rod: solid(g), head: solid(g)}));
          it.pr.forEach(pr => pr.head.sil.classList.add('sonde'));
          it.s = it.pr[0].head;
          items[i] = it;
        });
      }
    }
    for (let u = 0; u < (RAT ? 0 : UNITS); u++) {
      const X = u * (W1 + SG),
        // rayonnage : chaque étagère s'arrête à son dernier étage occupé (pas d'étage vide ni de toit au-dessus)
        tu = ROWS - 1, // même hauteur pour toutes les étagères du rayonnage (le dernier étage peut être vide)
        Hu = ARM ? H : zl(tu), // montants coupés au dernier étage : le matériel est posé dessus, rien au-dessus
        // seulement des palettes posées par terre : pas de rayonnage, donc pas de montants
        onFloor = !ARM && tu === 0 && list.every(q => q[0] !== u || q[2] === 'p' || (q[2] === 'v' && OBJ[q[6]]));
      if (ARM) {
        // armoire : fond, côté gauche et socle pleins (le côté droit est dessiné après le contenu)
        block(g, X, -D, X + W1, -D + 1.2, 0, H, 0.6, 0.4);
        block(g, X, -D, X + POST, 0, 0, H, 0.6, 0.4);
        block(g, X, -D, X + W1, 0, 0, FOOT, 1, 0.8);
      } else if (!onFloor) {
        // the back posts and the front left one stand behind everything that can slide out
        block(g, X, -D, X + POST, -D + POST, 0, Hu, 0.8, 0.5);
        block(g, X + W1 - POST, -D, X + W1, -D + POST, 0, Hu, 0.8, 0.5);
        block(g, X, -POST, X + POST, 0, 0, Hu, 0.8, 0.5);
      }
      for (let r = 0; r <= tu; r++) {
        const here = list
          .map((q, i) => ({i, k: q[2], x: q[3], st: q[4], up: q[5] || 0, o: OBJ[q[6]] ? q[6] : '', kw: +q[7] || 0}))
          .filter((q, i) => list[i][0] === u && list[i][1] === r);
        // palettes CFF tout en bas d'un rayon : posées par terre, sans tablette
        const floor = !ARM && r === 0 && here.length && here.every(q => q.k === 'p' || (q.k === 'v' && q.o));
        const z = floor ? 0 : zl(r);
        if (!floor) block(g, X, -D, X + W1, 0, z - PT, z, 1, 0.8);
        here.sort((a, b) => a.x - b.x || a.st - b.st);
        for (const q of here) {
          const it = {i: q.i, u, r, k: q.k, x: q.x, st: q.st, o: q.o, d: tween(0), last: -1, parts: []};
          const objOn = (zb, pal) => {
            // les volumes de l'objet, préparés une fois ; leur place suit le tiroir (draw)
            it.shapes = OBJ[q.o](it.x0, it.x1, zb, pal, q.kw);
            it.objs = it.shapes.map(() => {
              const sd = solid(g);
              sd.sil.classList.add('objet', 'o-' + q.o);
              return sd;
            });
            it.decos = it.shapes.map((b, k) => b.deco.map(t => mk('path', {class: t.cls || 'nf lo'}, it.objs[k].g)));
            it.h = Math.max(...it.shapes.map(b => b.z1)) - it.z;
            it.s = it.objs[it.objs.length - 1];
          };
          if (q.k === 'c') {
            // caisses : 2 de large d'habitude ; 3 côte à côte quand l'étage n'en a que trois (8e valeur = nombre de caisses en largeur)
            const nc = q.kw >= 2 ? q.kw : NCW,
              cw = (NCW * CW + (NCW - 1) * GAP - (nc - 1) * GAP) / nc;
            it.x0 = X + SIDE + q.x * (cw + GAP);
            it.x1 = it.x0 + cw;
            it.z = z + (q.st + q.up) * CH;
            it.h = CH;
            if (q.up) block(g, it.x0 + 4, -CD, it.x1 - 4, -4, z, z + q.up * CH, 1, 0.8); // the block it sits on
            const s = solid(g);
            s.sil.classList.add('caisse');
            it.s = s;
            it.inside = mk('path', {class: 'lo caisse-in'}, s.g);
            it.grip = mk('path', {class: 'nf'}, s.g);
            it.tag = mk('path', {class: 'nf lo'}, s.g);
          } else if (q.k === 'p') {
            // q.st = nombre de places de l'étage (palettes numérotées côte à côte), q.x = la place
            // deux palettes ou plus sur un étage : de vraies palettes séparées par un vide, jamais une longue palette
            const n = q.st || 1,
              pg = n > 1 ? 8 : GAP,
              sw0 = (W1 - 2 * SIDE - (n - 1) * pg) / n,
              // étagère de 3 caisses de large : une palette seule garde la taille d'une vraie palette (centrée)
              sw = n === 1 ? Math.min(sw0, 2 * CW + GAP) : sw0;
            it.x0 = X + SIDE + q.x * (sw + pg) + (sw0 - sw) / 2;
            it.x1 = it.x0 + sw;
            it.z = z;
            it.h = PB + 2 * PCH;
            for (let b = 0; b < 4; b++) it.parts.push(solid(g)); // three blocks and the deck
            if (q.o) {
              objOn(z + PB, 1);
              if (q.o === 'variateur' || (q.o === 'moteur' && q.kw && !floor)) {
                // petite palette : juste un peu plus grande que ce qui est posé dessus
                const xs = it.shapes.flatMap(b => [b.x0, b.x1]),
                  ys = it.shapes.flatMap(b => [b.ya, b.yb]);
                [it.x0, it.x1] = [Math.max(it.x0, Math.min(...xs) - 4), Math.min(it.x1, Math.max(...xs) + 4)];
                it.pd = Math.min(CD, Math.max(...ys) - Math.min(...ys) + 8);
              }
              items[q.i] = it;
              continue;
            }
            // deux cadres de palette CFF empilés sur le plateau, charnières aux coins
            const f0 = solid(g);
            f0.sil.classList.add('cadre');
            it.parts.push(f0);
            const f = solid(g);
            f.sil.classList.add('cadre');
            it.parts.push(f);
            it.frameIn = mk('path', {class: 'lo cadre-in'}, f.g);
            it.hinge = mk('path', {class: 'nf'}, f.g);
            it.s = f;
          } else {
            const n = q.st || 1,
              sw = (W1 - 2 * SIDE - (n - 1) * GAP) / n,
              m = n > 1 ? 2 : 6;
            it.x0 = X + SIDE + q.x * (sw + GAP) + m;
            it.x1 = it.x0 + sw - 2 * m;
            it.z = z;
            it.h = 9;
            if (q.o) {
              if (n === 1) [it.x0, it.x1] = [X + SIDE + 2, X + W1 - SIDE - 2];
              objOn(z, 0);
              items[q.i] = it;
              continue;
            }
            for (let b = 0; b < 3; b++) it.parts.push(solid(g)); // parts laid on the shelf, no crate
            it.s = it.parts[1];
          }
          items[q.i] = it;
        }
      }
      // pas de toit sur un rayonnage (le dernier étage occupé est le haut) ; l'armoire garde son dessus
      if (ARM) block(g, X, -D, X + W1, 0, H - PT, H, 1, 0.8);
      if (ARM) block(g, X + W1 - POST, -D, X + W1, 0, 0, H, 0.6, 0.4);
      else if (!onFloor) block(g, X + W1 - POST, -POST, X + W1, 0, 0, Hu, 0.8, 0.5);
    }
    const all = items.filter(Boolean);
    for (const it of all)
      it.below =
        it.k === 'c' && it.st
          ? all.find(b => b.k === 'c' && b.u === it.u && b.r === it.r && b.x === it.x && b.st === it.st - 1) || null
          : null;
    const AJAR = it => [0, 2, 0, 0, 4, 0, 0, 1, 0, 3, 0][(it.i * 7 + 3) % 11] * (it.k === 'c' ? 1 : 0.5);
    const MARK = all.length ? (all.find(it => it.k === 'c' && it.st === 0 && it.r === Math.min(1, ROWS - 1)) || all[0]).i : -1;

    function draw(it, d) {
      if (Math.abs(d - it.last) < 0.01) return;
      it.last = d;
      const y1 = -2 + d,
        y0 = y1 - CD,
        xc = (it.x0 + it.x1) / 2;
      if (it.k === 's') {
        // sonde sortie : elle avance et se soulève un peu, comme quand on la prend
        const y = -D + 8 + d * 0.9,
          up = d * 0.45;
        for (const pr of it.pr) {
          const [o, n] = rings(pr.x - 0.8, y - 0.8, pr.x + 0.8, y + 0.8, 0.8, 0.4);
          put(pr.rod, prism(P, front, o, n, up, up + pr.L));
          const [ho, hn] = rings(pr.x - 2.2, y - 2.2, pr.x + 2.2, y + 2.2, 1.2, 0.6);
          put(pr.head, prism(P, front, ho, hn, up + pr.L, up + pr.L + 6));
        }
      } else if (it.k === 'c') {
        const [o, n] = rings(it.x0, y0, it.x1, y1, 2, 1.3);
        put(it.s, prism(P, front, o, n, it.z, it.z + CH));
        it.inside.setAttribute('d', poly(ringAt(P, n, it.z + CH)));
        it.grip.setAttribute('d', poly(onFace(rrect(xc - 6, it.z + CH - 3.6, xc + 6, it.z + CH - 1.6, 1, 4), y1)));
        it.tag.setAttribute('d', poly(onFace(rrect(xc - 9, it.z + 1.6, xc + 9, it.z + 4.6, 0.8, 3), y1)));
      } else if (it.o) {
        if (it.k === 'p') {
          const bw = Math.min(9, (it.x1 - it.x0) / 4),
            pm = y1 - CD / 2, // petite palette centrée sous l'objet
            py0 = it.pd ? pm - it.pd / 2 : y0,
            py1 = it.pd ? pm + it.pd / 2 : y1;
          [it.x0, xc - bw / 2, it.x1 - bw].forEach((bx, b) => {
            const [o, n] = rings(bx, py0, bx + bw, py1, 1, 0.6);
            put(it.parts[b], prism(P, front, o, n, it.z, it.z + PB - 2));
          });
          const [o, n] = rings(it.x0, py0, it.x1, py1, 1, 0.8);
          put(it.parts[3], prism(P, front, o, n, it.z + PB - 2, it.z + PB));
        }
        const dy = y1 + 2; // les volumes sont comptés depuis l'avant de l'objet
        it.shapes.forEach((b, k) => {
          const [o, n] = rings(b.x0, b.ya + dy, b.x1, b.yb + dy, b.r, 0.8);
          put(it.objs[k], prism(P, front, o, n, b.z0, b.z1));
          b.deco.forEach((t, j) => {
            let pts;
            if (t.t === 'ring') pts = ringAt(P, rings(t.x0, t.ya + dy, t.x1, t.yb + dy, t.r, 0)[0], t.z);
            else if (t.t === 'face') pts = onFace(rrect(t.x0, t.z0, t.x1, t.z1, 0.3, 2), t.dy + dy);
            else pts = t.pts.map(([x, y, zz]) => P(x, y + dy, zz));
            it.decos[k][j].setAttribute('d', t.t === 'line' ? 'M' + pts.map(q => q[0] + ' ' + q[1]).join('L') : poly(pts));
          });
        });
      } else if (it.k === 'p') {
        const bw = Math.min(9, (it.x1 - it.x0) / 4),
          xs = [it.x0, xc - bw / 2, it.x1 - bw];
        xs.forEach((bx, b) => {
          const [o, n] = rings(bx, y0, bx + bw, y1, 1, 0.6);
          put(it.parts[b], prism(P, front, o, n, it.z, it.z + PB - 2));
        });
        const [o, n] = rings(it.x0, y0, it.x1, y1, 1, 0.8);
        put(it.parts[3], prism(P, front, o, n, it.z + PB - 2, it.z + PB));
        const [fo, fn] = rings(it.x0 + 0.6, y0 + 0.6, it.x1 - 0.6, y1 - 0.6, 1, 0.8),
          zm = it.z + PB + PCH,
          z1 = zm + PCH;
        put(it.parts[4], prism(P, front, fo, fn, it.z + PB, zm));
        put(it.parts[5], prism(P, front, fo, fn, zm, z1));
        it.frameIn.setAttribute('d', poly(ringAt(P, fn, z1)));
        const w = Math.min(3, (it.x1 - it.x0) / 10);
        it.hinge.setAttribute(
          'd',
          [it.z + PB + PCH / 2, zm + PCH / 2]
            .flatMap(hz => [it.x0 + 1.4, it.x1 - 1.4 - w].map(hx => poly(onFace(rrect(hx, hz - 1.8, hx + w, hz + 1.8, 0.5, 2), y1 - 0.6))))
            .join('')
        );
      } else {
        const w = it.x1 - it.x0,
          f = t => it.x0 + t * w;
        const bits = [
          [f(0), y0 + 8, f(0.23), y0 + 22, 7],
          [f(0.37), y0 + 12, f(0.6), y1 - 6, 5],
          [f(0.74), y0 + 4, f(0.94), y0 + 16, 9]
        ];
        bits.forEach(([a, b, c2, e, h], k) => {
          const [o, n] = rings(a, b, c2, e, 2.5, 1);
          put(it.parts[k], prism(P, front, o, n, it.z, it.z + h));
        });
      }
      if (it.pin) {
        const top = P(xc, y1, it.k === 's' ? RZ : it.z),
          foot = P(xc, y1 + 6, 0);
        it.pin.line.setAttribute('d', 'M' + top[0] + ' ' + top[1] + 'L' + foot[0] + ' ' + foot[1]);
        place(it.pin.dot, foot);
      }
    }
    function pinOn(it, on) {
      if (on && !it.pin) {
        it.pin = {line: mk('path', {class: 'dash nf'}, pins), dot: flatDot(pins, C, 2.2, 'dot')};
        it.last = -1;
      }
      if (!on && it.pin) {
        it.pin.line.remove();
        it.pin.dot.remove();
        it.pin = null;
      }
    }
    const pins = mk('g', {}, svg); // drawn last: the drops stand in front of everything
    const mark = (it, on) => {
      it.s.sil.classList.toggle('hi', on);
      if (it.grip) it.grip.classList.toggle('hi', on);
    };
    if (MARK >= 0) mark(items[MARK], true);

    const quads = items.map(it =>
      it ? [P(it.x0, -2, it.z), P(it.x1, -2, it.z), P(it.x1, -2, it.z + it.h), P(it.x0, -2, it.z + it.h)] : null
    );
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

    let focus = null,
      poke = null;
    const B = register(stage, (_dt, now) => {
      let moving = false;
      if (poke && now >= poke.until) {
        poke = null;
        setActive(act, true);
      }
      if (poke) moving = true;
      for (const it of all) {
        draw(it, tval(it.d, now) + (it.below ? tval(it.below.d, now) : 0));
        if (!tdone(it.d, now)) moving = true;
      }
      return moving;
    });
    bag.add(B.unregister);

    let act = -1;
    const caption = a => (a < 0 ? 'rest' : nameOf(a) ? String(nameOf(a)) : items[a].u + 1 + '·' + (items[a].r + 1) + '·' + items[a].k);
    function setActive(a, force) {
      if (a === act && !force) return;
      const now = performance.now(),
        lead = a >= 0 ? a : poke ? poke.i : act >= 0 ? act : focus && focus.size ? [...focus][0] : MARK;
      const from = items[lead] || all[0];
      act = a;
      stage._hlAct = a; // la caisse vraiment sous le doigt ou la souris (-1 = aucune), pour ouvrir la bonne
      const out = it => (a >= 0 ? it.i === a : poke ? it.i === poke.i : focus ? focus.has(it.i) : false);
      for (const it of all) {
        const far = Math.max(Math.abs(it.u * 2 + it.x - from.u * 2 - from.x), Math.abs(it.r - from.r));
        tset(it.d, out(it) ? pull : a < 0 && !focus && !poke ? AJAR(it) * clamp(pull / 16, 0.4, 1.4) : 0, now, far * 40);
        mark(it, a < 0 && !focus && !poke ? it.i === MARK : out(it));
        pinOn(it, !!focus && focus.has(it.i));
      }
      read.textContent = a >= 0 ? caption(a) : poke ? caption(poke.i) : focus && focus.size === 1 ? caption([...focus][0]) : 'rest';
      B.wake();
    }
    if (all.length) setActive(-1, true);

    bag.add(pointer(stage, {move: p => setActive(hit(p)), leave: () => setActive(-1)}));
    bag.add(() => svg.replaceChildren());
    read.textContent = 'rest';
    return {
      set: v => {
        pull = v;
        setActive(act, true);
      },
      focus: ids => {
        focus = ids && ids.length ? new Set(ids.filter(i => items[i])) : null;
        setActive(act, true);
      },
      show: i => {
        if (!items[i]) return;
        poke = {i, until: performance.now() + 1600};
        setActive(act, true);
      },
      destroy: bag.dispose
    };
  }

  hairline({
    name: 'etagere',
    means: 'An aisle of shelving units with crates, a pallet and loose parts: what is under the pointer slides out.',
    rules: [1, 2, 5, 6],
    range: [10, 16, 22],
    tour: [[130, 190], [230, 130], [270, 200], null],
    mount
  });
})();

/** Code d'emplacement → {row, sh, lv, cr} (« C45A », « A / 11 / 1 », « C45 »…), ou null. cr = null sans caisse. */
/** Code Tridel d'un emplacement, lu sur son chemin : « C45A », « C45 / A », « A / 22 / Palette 2 »…
 *  Rangée (lettre) + étagère (dizaine) + étage (unité), puis ce qui est posé dessus :
 *  une lettre = caisse (cr), « Palette 2 » = palette numérotée (pal), autre texte = élément nommé (nm). */
/** Genre d'un emplacement, deviné d'après son code quand il n'a pas été choisi :
 *  meuble = 'rayon' (rayonnage C45A) ou 'armoire' (« Armoire F (informatique) / F5 ») ;
 *  rang = 'bac', 'palette' (sur palette à cadre CFF) ou 'vrac'. */
function lieuAuto(l) {
  const parts = lieuParts(l),
    txt = parts.join(' / ');
  const meuble = /r[âa]telier/i.test(txt) ? 'ratelier' : /armoire/i.test(txt) ? 'armoire' : etgParse0(parts) ? 'rayon' : '',
    p = etgParse0(parts) || armParse0(parts);
  const rang = /palette/i.test(txt) ? 'palette' : p && p.cr != null ? 'bac' : '';
  return {meuble, rang};
}
const lieuKind = l => {
  const a = lieuAuto(l);
  return {meuble: l.meuble || a.meuble, rang: l.rang || a.rang};
};
/** Dessins d'objets : nom, ce qu'on voit, mots qui le choisissent tout seul (dans la désignation des pièces rangées).
 *  Les mots se changent dans Options › Dessins (reglages.dessins = {cable: [...], ...}). */
const DESSINS = [
  ['cable', 'Câbles', 'Couronnes de câble', ['câble', 'cable', 'touret', 'fil électrique']],
  [
    'variateur',
    'Variateurs',
    'Variateurs de vitesse, taille selon la puissance (kW) ; les gros en bas sur une petite palette',
    [
      'variateur',
      'convertisseur de fréquence',
      'convertisseur de frequence',
      'altivar',
      'sinamics',
      'micromaster',
      'acs580',
      'acs880',
      'acs550',
      'vlt'
    ]
  ],
  [
    'moteur',
    'Moteurs',
    'Moteurs posés sur une palette (sans cadre), taille selon la puissance (kW)',
    ['moteur', 'motoréducteur', 'réducteur', 'pompe']
  ],
  ['tuyau', 'Tubes et barres', 'Tubes, barres, profilés couchés', ['tube', 'tuyau', 'barre', 'profilé']],
  ['carton', 'Cartons', 'Cartons fermés', ['carton']],
  ['fut', 'Fûts et bidons', 'Fûts debout (huile, graisse…)', ['fût', 'huile', 'graisse', 'bidon', 'lubrifiant']]
];
const dessinMots = k => db.reglages.dessins?.[k] || DESSINS.find(d => d[0] === k)[3];
/** Objet dessiné pour un emplacement : choisi dans « Modifier l'emplacement » (l.objet, 'aucun' = rien de spécial),
 *  sinon d'après les pièces qui y sont rangées (le dessin qui a le plus de pièces). */
const NORM_D = new WeakMap(), // désignation sans accents, par pièce (refaite si la désignation change)
  normD = p => {
    let c = NORM_D.get(p);
    if (!c || c[0] !== p.designation) NORM_D.set(p, (c = [p.designation, norm(p.designation || '')]));
    return c[1];
  };
let MOTS_C = {k: null, v: null};
const motsNorm = () => {
  const k = JSON.stringify(db.reglages.dessins || 0);
  if (MOTS_C.k !== k) MOTS_C = {k, v: DESSINS.map(([d]) => [d, dessinMots(d).map(norm).filter(Boolean)])};
  return MOTS_C.v;
};
function lieuObj(l) {
  if (l.objet) return l.objet === 'aucun' ? '' : l.objet;
  const cs = contentsOf(l.id);
  if (!cs.length) return '';
  const ps = cs.map(x => normD(x.p));
  let best = '',
    bn = 0;
  for (const [k, mots] of motsNorm()) {
    // la pièce EST l'objet : sa désignation commence par le mot (« Câble 3x2,5 », pas « Chariot porte-câbles » ni « Clamp de câble »)
    const n = ps.filter(t => mots.some(m => t.trimStart().startsWith(m))).length;
    if (n > bn) [best, bn] = [k, n];
  }
  // au moins la moitié des pièces de l'emplacement
  return bn * 2 >= ps.length ? best : '';
}
/** Puissance (kW) la plus forte lue dans le nom des pièces rangées : « Variateur 55 kW », « Moteur 7,5KW ». 0 = inconnue. */
function lieuKw(l) {
  let kw = 0;
  for (const x of contentsOf(l.id)) {
    const m = String(x.p.designation || '').match(/(\d+(?:[.,]\d+)?)\s*kw\b/i);
    if (m) kw = Math.max(kw, parseFloat(m[1].replace(',', '.')) || 0);
  }
  return Math.min(kw, 2000);
}
const MEUBLES = [
    ['rayon', 'Rayonnage'],
    ['armoire', 'Armoire'],
    ['ratelier', 'Râtelier à sondes'],
    ['autre', 'Autre']
  ],
  RANGS = [
    ['bac', 'En bacs'],
    ['palette', 'Sur palette (cadre CFF)'],
    ['vrac', 'En vrac']
  ];
/** Ce qui suit l'étage : une lettre = caisse (bac), « Palette 2 » = palette numérotée, autre texte = élément nommé. */
function etgTail(tail, base) {
  let mm;
  if (!tail) return base;
  if (/^[A-Ha-h]$/.test(tail)) return {...base, cr: tail.toLowerCase().charCodeAt(0) - 97};
  if (/^[1-8]$/.test(tail)) return {...base, cr: +tail - 1};
  if ((mm = tail.match(/^pal(?:ette)?\.?\s*(\d*)$/i))) return {...base, pal: mm[1] ? +mm[1] : 1};
  return {...base, nm: tail};
}
/** Rayonnage : « C45A », « C45 / A », « A / 22 / Palette 2 ». */
function etgParse0(parts) {
  parts = parts.filter(Boolean);
  // « A / Palette 3 » (sans étage ni étagère) : palettes posées par terre, côte à côte, dans l'ordre de leur numéro,
  // chacune de la largeur d'une étagère (réponse de Thomas, décembre 2026)
  const fp = parts.length === 2 && /^[A-Za-z]$/.test(parts[0]) && parts[1].match(/^pal(?:ette)?\.?\s*(\d*)$/i);
  if (fp) {
    const n = Math.max(1, +fp[1] || 1);
    return {row: parts[0].toUpperCase(), sh: (n - 1) * 10, lv: 0, cr: null, pal: n, nm: '', flr: 1};
  }
  let head = '',
    i = 0;
  while (i < parts.length && head.replace(/[\s./-]/g, '').length < 3) head += parts[i++];
  const h = head.replace(/[\s./-]/g, ''),
    m = h.match(/^([A-Za-z])(\d)(\d)(.*)$/);
  if (!m) return null;
  return etgTail([m[4], ...parts.slice(i)].join(' ').trim(), {
    row: m[1].toUpperCase(),
    sh: +m[2] * 10,
    lv: +m[3],
    cr: null,
    pal: null,
    nm: ''
  });
}
/** Armoire : « Armoire F (informatique) / F5 » = armoire F, étage 5 (1 en bas) ; « F5A » ou « F5 / A » = bac A. */
function armParse0(parts) {
  parts = parts.filter(Boolean);
  const i = parts.findIndex(x => /armoire/i.test(x));
  if (i < 0 || !parts[i + 1]) return null;
  const m = parts[i + 1].replace(/\s+/g, '').match(/^[A-Za-z]{0,3}[-.]?(\d{1,2})([A-Ha-h])?$/);
  if (!m || +m[1] < 1 || +m[1] > 7) return null;
  const base = {row: parts[i], sh: 0, lv: +m[1], cr: null, pal: null, nm: '', arm: 1, code: parts[i + 1]};
  const tail = [m[2] || '', ...parts.slice(i + 2)].join(' ').trim();
  const r = etgTail(tail, base);
  return {...r, code: [parts[i + 1], ...parts.slice(i + 2)].join(' / ')};
}
/** Râtelier à sondes : « Râtelier à sondes / 3 » = 3e place (entre la 3e et la 4e barre, depuis la gauche).
 *  Choisi dans « Modifier l'emplacement › Meuble » sans le mot « râtelier » : le râtelier = 1re partie du chemin. */
function ratParse0(parts) {
  parts = parts.filter(Boolean);
  let i = parts.findIndex(x => /r[âa]telier/i.test(x));
  if (i < 0) i = parts.length > 1 ? 0 : -1;
  const row = i >= 0 ? parts[i] : 'Râtelier',
    code = parts.slice(i + 1).join(' / ') || row,
    m = code.match(/(\d{1,2})\s*$/);
  return {row, sh: 0, lv: 1, cr: null, pal: null, nm: '', arm: 1, rat: 1, slot: m && +m[1] > 0 ? +m[1] : null, code};
}
/** Réglage d'une rangée (Options › Dessin des rayons), clé « local|lettre » :
 *  ord 'etage' (par défaut, règle Tridel) = le premier chiffre est l'étage, le second l'étagère, comptée depuis 0 à gauche
 *  (C31A = étage 3, étagère 1, caisse A) ; ord 'etagere' = l'inverse (ancienne lecture, gardée pour le local E1.21) ;
 *  sens 'd' = la rangée commence à droite. */
const rayOpt = (salleId, row) => db.reglages.rayons?.[salleId + '|' + row] || {};
/* Lecture d'un emplacement gardée en mémoire jusqu'à la prochaine modification (copie rendue : on peut la compléter) */
const ETG_PMEMO = new WeakMap();
function etgParse(l) {
  const k = etgKey().join(),
    c = ETG_PMEMO.get(l);
  if (c && c.k === k) return c.v && {...c.v};
  const v = etgParse1(l);
  ETG_PMEMO.set(l, {k, v});
  return v && {...v};
}
/* Numérotation d'un local (Options › Dessin des rayons) : reglages.locaux[salleId].lect
 *  'lettre' = un palettier dont la lettre est le niveau (A en haut, la dernière lettre au sol) et le nombre la place
 *  depuis la gauche (« B4 » = niveau B, 4e palette) ; les places se suivent par étagère de 2 ou 3 (largeur de la rangée). */
const salleLect = sid => db.reglages.locaux?.[sid]?.lect || '';
const LT_ROW = 'Palettier',
  LT_RE = /^([A-Za-z])\s*[-./ ]?\s*(?:palettes?\s*(?:n[o°]?\.?\s*)?)?(\d{1,3})(?:\s*[-./ ]\s*(.*))?$/i;
/** Niveaux par palettier (Options › Dessin des rayons › Numérotation des locaux) : 0 = un seul palettier pour toutes les lettres */
const ltN = sid => Math.max(0, +db.reglages.locaux?.[sid]?.n || 0);
/** Lettre d'un niveau dessiné : A en haut ; palettiers de N niveaux = A-B-C, D-E-F… */
function ltLetter(R, lv) {
  const N = ltN(R.salleId),
    g = N ? Math.max(0, +(String(R.row).match(/(\d+)$/) || [0, 1])[1] - 1) : 0;
  return String.fromCharCode(65 + (N ? g * N + N - 1 - lv : ltLetters(R.salleId) - lv));
}
const ltParts = l =>
  pathOf(l)
    .map(x => String(x).trim())
    .filter(Boolean)
    .join(' / ')
    .match(LT_RE);
const LT_MEMO = {k: '', m: new Map()};
function ltLetters(sid) {
  const k = etgKey().join();
  if (LT_MEMO.k !== k) ((LT_MEMO.k = k), (LT_MEMO.m = new Map()));
  if (LT_MEMO.m.has(sid)) return LT_MEMO.m.get(sid);
  let mx = 0;
  for (const l of db.lieux)
    if (l.salleId === sid && liveLieu(l)) {
      const m = ltParts(l);
      if (m) mx = Math.max(mx, m[1].toUpperCase().charCodeAt(0) - 65);
    }
  LT_MEMO.m.set(sid, mx);
  return mx;
}
function ltParse(l) {
  const m = ltParts(l);
  if (!m) return null;
  const i = m[1].toUpperCase().charCodeAt(0) - 65,
    n = Math.max(1, +m[2]),
    mx = ltLetters(l.salleId),
    N = ltN(l.salleId),
    row = N && N <= mx ? LT_ROW + ' ' + (Math.floor(i / N) + 1) : LT_ROW,
    w = +rayOpt(l.salleId, row).w === 3 ? 3 : 2;
  return {
    row,
    lt: 1,
    sh: Math.floor((n - 1) / w) * 10,
    lv: N && N <= mx ? N - 1 - (i % N) : mx - i,
    cr: null,
    pal: ((n - 1) % w) + 1,
    nm: m[3] || '',
    code: m[1].toUpperCase() + n + (m[3] ? ' / ' + m[3] : '')
  };
}
function etgParse1(l) {
  const parts = lieuParts(l);
  const mb = lieuKind(l).meuble;
  if (salleLect(l.salleId) === 'lettre' && !['armoire', 'ratelier'].includes(mb)) {
    const t = ltParse(l);
    if (t) return {...t, rang: 'palette', o: lieuObj(l), kw: lieuKw(l)};
  }
  if (mb === 'ratelier') return {...ratParse0(parts), rang: '', o: ''};
  let r = (mb === 'armoire' ? armParse0(parts) : null) || etgParse0(parts) || armParse0(parts);
  if (r && !r.arm && !r.flr && (rayOpt(l.salleId, r.row).ord || 'etage') === 'etage') r = {...r, sh: r.lv * 10, lv: r.sh / 10, sw: 1};
  return r ? {...r, rang: lieuKind(l).rang, o: lieuObj(l), kw: lieuKw(l)} : null;
}
/** « 4 étagères » pour une rangée, « 5 étages » pour une armoire. */
const etgCount = R => {
  if (R.rat) {
    const n = Math.max(4, ...ratPlaces(R).map(x => x.x + 1));
    return `${n + 1} barres`;
  }
  if (R.cont) return 'container';
  if (!R.arm) {
    const n = R.units.filter(u => !u.g).length;
    if (n && R.units.every(u => u.lvs[0]?.[0]?.flr)) return `${n} ${plural(n, 'palette', 'palettes')}`; // palettes au sol
    return `${n} ${plural(n, 'étagère', 'étagères')}`;
  }
  const n = Math.max(5, ...R.units.flatMap(u => Object.keys(u.lvs).map(Number)));
  return `${n} étages`;
};
/** Nom d'une rangée ou d'une armoire, pour les titres. */
const CONT_RE = /contai?ner|conteneur/i;
const etgName = R => (R.arm || R.lt || (R.gen && !/^[A-Za-z]$/.test(R.row)) ? R.row : 'Rangée ' + R.row);
/** Code court affiché : C45A, A22 · Palette 2, B31 · Moteurs ; armoire : F5, F5 / A. */
const etgCode = x =>
  x.arm || x.gen || x.lt
    ? x.code
    : x.flr
      ? x.row + ' · Palette ' + x.pal
      : x.row +
        (x.sw ? '' + x.lv + x.sh / 10 : '' + x.sh / 10 + x.lv) +
        (x.cr != null ? 'ABCDEFGH'[x.cr] || '' : x.pal != null ? ' · Palette ' + x.pal : x.nm ? ' · ' + x.nm : '');
/** Ce qui se pose sur un étage, d'après le nombre d'emplacements (voir en tête du fichier).
 *  Palettes numérotées ou éléments nommés : côte à côte, la largeur partagée (st = nombre de places). */
const VFD_PAL = 30; // un variateur de 30 kW ou plus est posé sur une petite palette (en bas du rayon)
function etgLayout(arr, lv, cw = 2) {
  // un câble n'est jamais sur palette : ses couronnes sont posées sur la tablette
  const isP = x => x.o !== 'cable' && (x.pal != null || x.rang === 'palette');
  // palettes numérotées, éléments nommés, ou plus de 4 emplacements : tous côte à côte, aucun n'est oublié
  if (
    arr.length > 2 * cw ||
    arr.some(x => x.pal != null || x.nm) ||
    (arr.length > 1 && arr.every(x => isP(x) || x.rang === 'vrac' || (x.o === 'cable' && x.rang === 'palette')))
  ) {
    const a = [...arr].sort((p, q) => (p.pal ?? 99) - (q.pal ?? 99) || (p.cr ?? 99) - (q.cr ?? 99) || coll.compare(p.nm || '', q.nm || ''));
    return a.map((x, i) => ({...x, k: isP(x) ? 'p' : 'v', x: i, st: a.length, up: 0}));
  }
  // caisses dans l'ordre des lettres, puis ce qui n'a pas de lettre (tout l'étage)
  const a = [...arr].sort((p, q) => (p.cr ?? 99) - (q.cr ?? 99));
  if (a.length === 1) {
    const r = a[0].rang;
    // un seul emplacement : son genre s'il est connu (bac, palette, vrac), sinon palette en bas et vrac plus haut
    if (r === 'bac') return [{...a[0], k: 'c', x: 0, st: 0, up: 0, nc: cw}];
    // câble seul sur son étage : couché sur tout l'étage, sans palette
    if (a[0].o === 'cable') return [{...a[0], k: 'v', x: 0, st: 0, up: 0}];
    // gros variateur : sur une petite palette, s'il est tout en bas
    if (a[0].o === 'variateur' && r !== 'vrac' && (r === 'palette' || (a[0].kw >= VFD_PAL && lv === 1)))
      return [{...a[0], k: 'p', x: 0, st: 0, up: 0}];
    if (a[0].o === 'variateur') return [{...a[0], k: 'v', x: 0, st: 0, up: 0}];
    return [{...a[0], k: r === 'palette' ? 'p' : r === 'vrac' ? 'v' : lv === 1 && !a[0].arm ? 'p' : 'v', x: 0, st: 0, up: 0}];
  }
  // côte à côte tant que ça tient dans la largeur, sans place vide (la caisse qui manque n'est pas dessinée) ;
  // trois caisses sur une étagère de 2 : serrées côte à côte ; au-delà, deux rangs l'un sur l'autre (2 × 2, ou 3 × 2)
  if (a.length <= cw) return a.map((x, i) => ({...x, k: 'c', x: i, st: 0, up: 0, nc: cw}));
  if (a.length === 3) return a.map((x, i) => ({...x, k: 'c', x: i, st: 0, up: 0, nc: 3}));
  return a.map((x, i) => ({...x, k: 'c', x: i % cw, st: Math.floor(i / cw), up: 0, nc: cw}));
}
const etgN = l => contentsOf(l.id).filter(x => x.qte > 0).length;
/** Rangées d'une liste d'emplacements : [{key, row, salle, units: [{sh, lvs: {lv: [..]}}]}], plus le reste. */
/* Même mémoire pour les rangées d'une liste d'emplacements (liste de gauche, recherche) */
const ETG_RMEMO = {k: '', m: new Map()};
function etgRows(ls) {
  const k = etgKey().join() + '|' + (db === ETG_RMEMO.db && db.lieux === ETG_RMEMO.l && db.pieces === ETG_RMEMO.p);
  if (ETG_RMEMO.k !== k) Object.assign(ETG_RMEMO, {k: etgKey().join() + '|true', db, l: db.lieux, p: db.pieces, m: new Map()});
  const id = ls.map(l => l.id).join(',');
  let r = ETG_RMEMO.m.get(id);
  if (!r) ETG_RMEMO.m.set(id, (r = etgRows0(ls)));
  return r;
}
function etgRows0(ls) {
  const by = new Map(),
    rest = [];
  for (const l of ls) {
    // emplacements « statut » (en prêt, en révision…) : un état, pas une place : jamais dessinés sur une étagère ni une palette
    const c = isStatut(l) ? null : etgParse(l);
    if (!c || c.lv < (c.arm ? 1 : 0) || c.lv > 9) {
      rest.push(l);
      continue;
    }
    const key = l.salleId + '|' + c.row;
    if (!by.has(key))
      by.set(key, {
        key,
        row: c.row,
        arm: c.arm || 0,
        rat: c.rat || 0,
        sw: c.sw || 0,
        lt: c.lt || 0,
        cw: c.arm || c.rat ? 2 : +rayOpt(l.salleId, c.row).w === 3 ? 3 : 2,
        sens: c.arm ? '' : rayOpt(l.salleId, c.row).sens || '',
        salleId: l.salleId,
        units: new Map()
      });
    const R = by.get(key);
    if (!R.units.has(c.sh)) R.units.set(c.sh, {sh: c.sh, lvs: {}});
    (R.units.get(c.sh).lvs[c.lv] ||= []).push({l, ...c});
  }
  // un code sans caisse (D21, « D / 21 ») reste à sa place, sur son étage et son étagère, à côté des caisses (D21A, D21B) :
  // jamais renvoyé dans une étagère « autres » au bout de la rangée (c'était un doublon du même numéro)
  const rows = [...by.values()]
    .map(R => {
      // pas d'étagère vide : seules les étagères qui ont des emplacements sont dessinées (demande de Thomas, décembre 2026)
      const units = [...R.units.values()].sort((a, b) => a.sh - b.sh);
      // étage 0 (au sol) : le dessin commence à 0 au lieu de 1
      return {...R, units, b: units.some(u => u.lvs[0]?.length) ? 0 : 1};
    })
    .sort((a, b) => coll.compare(a.row, b.row));
  // tout le reste est dessiné aussi : rangées « automatiques ». Même lettre qu'une rangée = ajouté au bout de cette rangée
  // (une seule rangée par lettre et par local), en étagères supplémentaires.
  // un emplacement qui n'est que le local lui-même (chemin vide : « dans le local », sans place précise) n'est pas une étagère :
  // ni dessiné, ni sur le plan, seulement listé (Thomas, décembre 2026 : « une étagère qui n'existe pas qui porte le nom du local »)
  // de même, un emplacement au nom seul (« Sol », « Établi », « Coin ») sans code d'étagère ni meuble choisi : il aurait fini sur
  // une fausse étagère au nom du local (Thomas, décembre 2026, après une capture d'E1.21) : listé seulement
  const seul = l => {
      if (l.meuble) return false;
      const parts = lieuParts(l);
      if (!parts.length) return true;
      if (parts.length > 1 || CONT_RE.test(parts[0])) return false;
      const c = etgParse(l);
      return !(c && !c.arm && /^[A-Za-z]$/.test(c.row));
    },
    horsEtg = l => isStatut(l) || seul(l);
  const gen = etgGen(rest.filter(l => !horsEtg(l))).filter(G => {
    const R =
      !G.name || !/^[A-Za-z]$/.test(G.name) ? null : rows.find(R => !R.arm && R.salleId === G.salleId && R.row === G.name.toUpperCase());
    if (!R) return true;
    let sh = Math.max(-10, ...R.units.map(u => u.sh)) + 10;
    // rangée posée au sol (étage 0) : ses « autres » commencent aussi au sol, jamais au-dessus du vide
    const sol = R.units.some(u => u.lvs[0]?.length);
    for (const u of G.units) {
      u.sh = sh;
      u.g = 1;
      if (sol && !u.lvs[0]?.length) {
        const lv = {};
        for (const [k, arr] of Object.entries(u.lvs)) {
          lv[+k - 1] = arr;
          for (const x of arr) if (x.lv != null) x.lv = +k - 1;
        }
        u.lvs = lv;
      }
      for (const arr of Object.values(u.lvs)) for (const x of arr) x.sh = sh;
      R.units.push(u);
      sh += 10;
    }
    return false;
  });
  return {rows: [...rows, ...gen], rest: rest.filter(horsEtg)};
}
/** Dessin automatique des emplacements sans code d'étagère reconnu (ex. « Étagère 3 / Bac 12 », « Sol ») :
 *  regroupés par local et par première partie du chemin, puis rangés dans l'ordre sur des étagères de 4 étages,
 *  2 caisses par étage, de gauche à droite et de bas en haut (80 par dessin au plus). */
/** Parties du chemin d'un emplacement, sans un premier morceau qui répète le local (« E1.21 / Sol » = « Sol ») */
function lieuParts(l) {
  const parts = pathOf(l)
      .map(x => String(x).trim())
      .filter(Boolean),
    n = x => norm(x).replace(/[\s.\-_]/g, '');
  let s = null;
  try {
    s = parts.length ? getSalle(l.salleId) : null;
  } catch (e) {}
  if (s && parts.length && [salleCode(s), s.nom].some(v => v && n(v) === n(parts[0]))) parts.shift();
  return parts;
}
function etgGen(ls) {
  const by = new Map();
  for (const l of ls) {
    const parts = lieuParts(l),
      c = etgParse(l),
      // un container (« container analyses fumées ») : du matériel rangé dedans, c'est un meuble à lui seul
      cont = CONT_RE.test(parts[0] || ''),
      name = cont ? parts[0] : c && !c.arm && /^[A-Za-z]$/.test(c.row) ? c.row : parts[0] || 'Emplacements',
      k = l.salleId + '|~' + name;
    if (!by.has(k)) by.set(k, {name, cont, salleId: l.salleId, ls: []});
    by.get(k).ls.push({l, code: parts.join(' / ') || lieuCode(l), short: (parts.length > 1 ? parts.slice(1) : parts).join(' / ')});
  }
  const out = [];
  for (const [k, g] of by) {
    g.ls.sort((a, b) => coll.compare(a.code, b.code));
    for (let c = 0; c * 80 < g.ls.length; c++) {
      const part = g.ls.slice(c * 80, c * 80 + 80),
        units = [];
      part.forEach((x, i) => {
        const ui = Math.floor(i / 8),
          j = i % 8,
          lv = Math.floor(j / 2) + 1;
        if (!units[ui]) units[ui] = {sh: ui * 10, lvs: {}};
        (units[ui].lvs[lv] ||= []).push({
          l: x.l,
          row: g.name,
          sh: ui * 10,
          lv,
          cr: j % 2,
          pal: null,
          nm: '',
          gen: 1,
          code: x.code,
          short: x.short,
          o: lieuObj(x.l),
          kw: lieuKw(x.l),
          rang:
            lieuKind(x.l).rang ||
            (['moteur', 'fut'].includes(lieuObj(x.l)) || (lieuObj(x.l) === 'variateur' && lieuKw(x.l) >= VFD_PAL)
              ? 'palette'
              : lieuObj(x.l)
                ? 'vrac'
                : 'bac')
        });
      });
      out.push({
        key: k + (c ? '~' + c : ''),
        name: g.name,
        row: g.name + (c ? ` (${c + 1})` : ''),
        gen: 1,
        cont: g.cont ? 1 : 0,
        arm: 0,
        sw: 0,
        sens: '',
        salleId: g.salleId,
        units
      });
    }
  }
  return out.sort((a, b) => coll.compare(a.row, b.row));
}
/** Toutes les rangées du magasin. */
/* Toutes les rangées : calcul coûteux (des milliers d'emplacements), gardé en mémoire.
 * Refait après chaque modification (REV change dans tx) ou donnée reçue du réseau (CLOUD.ver, listes remplacées). */
let ETG_MEMO = null;
const etgKey = () => [REV, CLOUD.ver || 0, db.lieux.length, db.pieces.length, db.salles.length];
function etgAllRows() {
  const k = etgKey();
  if (
    ETG_MEMO &&
    ETG_MEMO.db === db &&
    ETG_MEMO.l === db.lieux &&
    ETG_MEMO.p === db.pieces &&
    ETG_MEMO.s === db.salles &&
    ETG_MEMO.k.every((v, i) => v === k[i])
  )
    return ETG_MEMO.rows;
  const rows = etgAllRows0();
  ETG_MEMO = {k, db, l: db.lieux, p: db.pieces, s: db.salles, rows};
  return rows;
}
function etgAllRows0() {
  return db.salles
    .filter(live)
    .flatMap(s =>
      etgRows(db.lieux.filter(l => l.salleId === s.id && liveLieu(l) && !isStatut(l))).rows.map(R => ({...R, salle: salleCode(s)}))
    );
}
const etgPieces = R =>
  R.units.reduce(
    (a, u) =>
      a +
      Object.values(u.lvs)
        .flat()
        .reduce((b, x) => b + etgN(x.l), 0),
    0
  );
/** Quantité totale rangée dans un emplacement (pour voir ce qui change). */
const etgQty = id => contentsOf(id).reduce((a, x) => a + (+x.qte || 0), 0);
/** Râtelier : chaque emplacement à sa place (numéro du code), les autres dans les places libres, dans l'ordre. */
function ratPlaces(R) {
  const all = R.units.flatMap(u => Object.values(u.lvs).flat()),
    used = new Set(),
    out = [];
  const a = [...all].sort((p, q) => (p.slot ?? 99) - (q.slot ?? 99) || coll.compare(p.code, q.code));
  for (const x of a)
    if (x.slot && !used.has(x.slot - 1)) {
      used.add(x.slot - 1);
      out.push({...x, x: x.slot - 1});
    }
  let f = 0;
  for (const x of a)
    if (!out.some(o => o.l === x.l)) {
      while (used.has(f)) f++;
      used.add(f);
      out.push({...x, x: f});
    }
  return out.sort((p, q) => p.x - q.x);
}
/** Le dessin d'une rangée. focus = emplacements à sortir (recherche, pièce), rest = texte sous le dessin. */
/* GARDE-FOU (demande de Thomas, décembre 2026) : une caisse vide (aucune pièce en stock) n'est jamais dessinée
   ni listée ; seule celle qu'on regarde (fiche de l'emplacement, recherche, pièce cherchée) reste. Une étagère ou
   un étage qui n'a plus que des caisses vides disparaît aussi. Tous les dessins (etgStage) et la liste (etgListHTML)
   passent par ici : ne jamais dessiner une rangée sans ce filtre. */
function etgFull(R, keep = []) {
  if (R.rat || R.cont) return R;
  const k = new Set(keep);
  const units = R.units
    .map(u => {
      const lvs = {};
      for (const [lv, a] of Object.entries(u.lvs)) {
        const f = a.filter(x => etgN(x.l) > 0 || k.has(x.l.id));
        if (f.length) lvs[lv] = f;
      }
      return {...u, lvs};
    })
    .filter(u => Object.keys(u.lvs).length);
  return {
    ...R,
    units,
    vides:
      R.units.reduce((t, u) => t + Object.values(u.lvs).flat().length, 0) -
      units.reduce((t, u) => t + Object.values(u.lvs).flat().length, 0)
  };
}
function etgStage(R, focus, rest, cls = '', delay = 0, before = '') {
  if (!R.rat && !R.cont) {
    R = etgFull(R, focus || []);
    if (!R.units.length)
      return `${before ? `<div class="pv-scene">${before}</div>` : ''}<p class="hl-read">${esc(etgName(R))} : toutes les caisses sont vides</p>`;
  }
  if (R.cont) {
    // un container : son dessin (portes ouvertes) et ce qu'il y a dedans, pas d'étagère
    const ls = R.units.flatMap(u => Object.values(u.lvs).flat()),
      n = ls.reduce((t, x) => t + etgN(x.l), 0);
    return `${before ? `<div class="pv-scene">${before}` : ''}<div class="cont-fig ${cls}" role="img" aria-label="${esc(etgName(R))}">${containerFig()}</div>${before ? '</div>' : ''}<p class="hl-read">${esc(rest || `${etgName(R)} · ${n} ${plural(n, 'pièce', 'pièces')}`)}</p>`;
  }
  if (R.rat) {
    const ps = ratPlaces(R),
      ids = ps.map(x => x.l.id),
      items = ps.map(x => [0, 0, 's', x.x, 0, 0, '']),
      labels = ps.map(x => {
        const n = etgN(x.l);
        return `${/^\d+$/.test(x.code) ? 'Place ' + (x.x + 1) : x.code + ' · place ' + (x.x + 1)} · ${n ? n + ' ' + plural(n, 'pièce', 'pièces') : 'vide'}`;
      });
    return `${before ? `<div class="pv-scene">${before}` : ''}<div class="hl-etagere ${cls}" data-hairline="etagere" role="img" aria-label="${esc(etgName(R))} : chaque place entre deux barres est un emplacement" data-kind="ratelier" data-units="1" data-rows="1" data-items="${esc(JSON.stringify(items))}" data-labels="${esc(JSON.stringify(labels))}" data-ids="${esc(JSON.stringify(ids))}" data-focus="${esc(JSON.stringify((focus || []).filter(id => ids.includes(id))))}" data-rest="${esc(rest)}"${delay ? ` data-fdelay="${delay}"` : ''}></div>${before ? '</div>' : ''}<p class="hl-read" aria-live="polite">${esc(rest)}</p>`;
  }
  // pas d'étage vide en bas (Thomas, décembre 2026, R0.40 A : A1x sans stock, les palettes flottaient) : le dessin commence
  // au plus bas étage occupé, comme il s'arrête au plus haut ; les codes et « étage 2 » restent les vrais. L'armoire garde ses étages.
  const lo = Math.min(
      ...R.units.flatMap(u =>
        Object.keys(u.lvs)
          .filter(k => u.lvs[k].length)
          .map(Number)
      )
    ),
    b = R.arm || !isFinite(lo) ? (R.b ?? 1) : Math.max(R.b ?? 1, lo),
    rows =
      Math.max(
        R.arm ? 5 : b,
        ...R.units.flatMap(u =>
          Object.keys(u.lvs)
            .filter(k => u.lvs[k].length)
            .map(Number)
        )
      ) -
      b +
      1;
  const items = [],
    labels = [],
    ids = [];
  (R.sens === 'd' ? [...R.units].reverse() : R.units).forEach((u, ui) => {
    for (const [lv, arr] of Object.entries(u.lvs))
      for (const x of etgLayout(arr, +lv - b + 1, R.cw || 2)) {
        const n = etgN(x.l),
          kw = x.k !== 'c' && ['variateur', 'moteur'].includes(x.o) && x.kw ? x.kw : 0,
          what =
            x.k !== 'c' && x.o
              ? DESSINS.find(d => d[0] === x.o)[1].toLowerCase() + (kw ? ` ${String(kw).replace('.', ',')} kW` : '') + ' · '
              : x.pal != null || x.nm || x.cr != null
                ? ''
                : x.k === 'p'
                  ? 'palette · '
                  : x.k === 'v'
                    ? 'en vrac · '
                    : '';
        items.push([ui, +lv - b, x.k, x.x, x.st, x.up, x.k !== 'c' && x.o ? x.o : '', x.k === 'c' ? x.nc || 0 : kw]);
        labels.push(`${etgCode(x)} · ${what}${n ? n + ' ' + plural(n, 'pièce', 'pièces') : 'vide'}`);
        ids.push(x.l.id);
      }
  });
  return `${before ? `<div class="pv-scene">${before}` : ''}<div class="hl-etagere ${cls}" data-hairline="etagere" role="img" aria-label="${esc(etgName(R))} : chaque caisse est un emplacement" data-kind="${R.arm ? 'armoire' : 'rayon'}"${R.cw === 3 ? ' data-cw="3"' : ''} data-units="${R.units.length}" data-rows="${rows}" data-items="${esc(JSON.stringify(items))}" data-labels="${esc(JSON.stringify(labels))}" data-ids="${esc(JSON.stringify(ids))}" data-focus="${esc(JSON.stringify((focus || []).filter(id => ids.includes(id))))}" data-rest="${esc(rest)}"${delay ? ` data-fdelay="${delay}"` : ''}></div>${before ? '</div>' : ''}<p class="hl-read" aria-live="polite">${esc(rest)}</p>`;
}
/** Emplacements d'une rangée qui répondent à la recherche (code, note, pièce rangée). */
function etgMatch(R, q) {
  if (!q) return [];
  const w = qWords(q);
  return R.units
    .flatMap(u => Object.values(u.lvs).flat())
    .filter(x => {
      const t = norm(
        `${etgCode(x)} ${lieuCode(x.l)} ${x.l.note || ''} ${contentsOf(x.l.id)
          .map(c => c.p.designation + ' ' + c.p.ref)
          .join(' ')}`
      );
      return w.every(m => t.includes(m));
    })
    .map(x => x.l.id);
}
function etagereHTML(text) {
  // garde-fou : une rangée dont toutes les caisses sont vides n'est pas montrée (sauf si la recherche y trouve quelque chose)
  const all = etgAllRows().filter(
    R => R.rat || R.cont || etgPieces(R) > 0 || R.key === S.etg || (S.q.lieux && etgMatch(R, S.q.lieux).length)
  );
  if (!all.length) return placeholder('shelf', text);
  const q = S.q.lieux || '';
  let R = all.find(x => x.key === S.etg),
    hits = R ? etgMatch(R, q) : [];
  if (q && !hits.length) {
    const best = all.map(x => [x, etgMatch(x, q)]).sort((a, b) => b[1].length - a[1].length)[0];
    if (best && best[1].length) [R, hits] = best;
  }
  if (!R) R = all.reduce((a, b) => (etgPieces(b) > etgPieces(a) ? b : a));
  const k = all.indexOf(R),
    nav = (d, lab) =>
      all.length > 1
        ? `<button class="btn icon-only etg-go${d < 0 ? ' prev' : ''}" data-act="etg" data-k="${esc(all[(k + d + all.length) % all.length].key)}" aria-label="${lab}">${icon('chev')}</button>`
        : '';
  const np = etgPieces(R),
    rest = q
      ? hits.length
        ? `${hits.length} ${plural(hits.length, 'emplacement trouvé', 'emplacements trouvés')} dans ${R.arm || R.gen ? esc(R.row) : 'la rangée ' + R.row}`
        : 'Rien trouvé ici'
      : text;
  return `<div class="placeholder hl-wrap"><div class="etg-h">${nav(-1, 'Rangée précédente')}<div><b>${esc(etgName(R))}</b><span>${esc(R.salle)} · ${etgCount(R)} · ${np} ${plural(np, 'pièce', 'pièces')}</span></div>${nav(1, 'Rangée suivante')}</div>${etgStage(R, hits, rest, '', 4900, etgSceneHTML(R))}</div>`;
}
/** Position en mots, pour la fiche pièce : « étagère 40 · étage 3 · caisse C ». */
const etgWords = x =>
  x.gen
    ? x.code
    : x.lt
      ? `niveau ${x.code[0]}${x.lv === 0 ? ' (au sol)' : ''} · palette ${x.code.slice(1).split(' / ')[0]}`
      : x.rat
        ? `râtelier · ${x.slot ? 'place ' + x.slot : x.code}`
        : x.flr
          ? `au sol · palette ${x.pal}`
          : `${x.arm ? '' : `étagère ${x.sw ? x.sh / 10 : x.sh} · `}étage ${x.lv}${x.cr != null ? ' · caisse ' + ('ABCDEFGH'[x.cr] || '') : x.pal != null ? ' · palette ' + x.pal : x.nm ? ' · ' + x.nm : ''}`;
/** Fiche pièce : « Sur l'étagère » = la rangée où elle est rangée, sa caisse sortie, et la position en mots.
 *  Plusieurs emplacements sur étagère : un bouton par rangée (S.petg). Rien si aucun emplacement n'a de code d'étagère. */
/** Les rangées où se trouve la pièce, celle qui est montrée (S.petg) et son dessin : {rows, R, at, here, marks, stage}. */
function etgPieceParts(p) {
  const full = p.stock.filter(s => s.qte > 0).map(s => s.lieuId),
    mine = full.length ? full : usualPlaces(p);
  if (!mine.length) return null;
  const at = r => r.units.flatMap(u => Object.values(u.lvs).flat()).filter(x => mine.includes(x.l.id)),
    rows = etgAllRows().filter(r => at(r).length);
  if (!rows.length) return null;
  const R = rows.find(r => r.key === S.petg) || rows[0],
    here = at(R),
    // rangée à plusieurs endroits : un parcours numéroté (1, 2, 3…) ; les mêmes numéros sur le plan, reliés par un chemin
    marks = rows.length > 1 ? Object.fromEntries(rows.map((r, i) => [r.key, i + 1])) : null,
    stage = (rest, extra = '') =>
      etgStage(
        R,
        here.map(x => x.l.id),
        rest,
        'small',
        4900,
        etgSceneHTML(R, marks) + extra
      );
  return {rows, R, at, here, marks, stage};
}
function etgPieceHTML(p) {
  const e = etgPieceParts(p);
  if (!e) return '';
  const {rows, R, at, here} = e;
  const tabs =
    rows.length > 1
      ? `<ol class="pv-stops" aria-label="Rangée à ${rows.length} endroits">${rows
          .map((r, i) => {
            const xs = at(r),
              q = p.stock.filter(s => xs.some(x => x.l.id === s.lieuId)).reduce((a, s) => a + (+s.qte || 0), 0);
            return `<li><button class="pv-stop${r === R ? ' on' : ''}" data-act="petg" data-k="${esc(r.key)}" aria-pressed="${r === R}"><span class="pv-n">${i + 1}</span><span class="pv-sw"><b>${esc(etgName(r))}</b><small>${esc(etgUniq([r.salle, xs.map(etgCode).join(', ')], etgName(r)))}</small></span>${q ? `<span class="pv-q">${num(q)}<small>${esc(p.unite || 'pce')}</small></span>` : ''}</button></li>`;
          })
          .join('')}</ol>`
      : '';
  // téléphone : le rayon en petit à droite, collé au cadre « Où la trouver » ; un toucher l'agrandit (pref pvBig, Thomas, décembre 2026)
  const big = !!pref('pvBig', false),
    size = `<button type="button" class="pv-size" data-act="pv-big" aria-label="${big ? 'Réduire le rayon' : 'Agrandir le rayon'}" title="${big ? 'Réduire' : 'Agrandir'}">${icon(big ? 'shrink' : 'expand')}</button>`;
  return `<section class="pv-etg${rows.length > 1 ? ' multi' : ''}${big ? '' : ' pv-small'}"><div class="pv-etg-t"><div><span class="pv-kl">${rows.length > 1 ? `Rangée à ${rows.length} endroits` : R.rat ? 'Au râtelier' : R.arm ? 'Dans l’armoire' : 'Sur l’étagère'}</span>${rows.length > 1 ? '' : `<b>${esc(etgName(R))}</b><span class="muted">${esc(R.salle)}</span>`}</div>${tabs}</div>
    <ul class="pv-etg-w">${here.map(x => `<li>${icon('box')}<span>${esc(etgWords(x))}</span></li>`).join('')}</ul>
    ${e.stage(`${etgName(R)} · ${here.map(etgCode).join(', ')}`, size)}</section>`;
}
/** Rapport « Pas fini » : où prendre les pièces réservées. Un arrêt par rangée (1, 2, 3…, les mêmes numéros sur le plan),
 *  la rangée choisie dessinée avec ses caisses sorties (S.ipick ; même film que la fiche pièce). */
/** Petite ligne « rangée · codes · local » sans répéter ce qui est déjà dit (un emplacement = tout le local : « E9.99 »). */
const etgUniq = (parts, skip) => {
  const seen = new Set(skip ? [skip] : []);
  return parts.filter(x => x && !seen.has(x) && seen.add(x)).join(' · ');
};
function etgPickHTML(lines) {
  const ids = [...new Set(lines.map(x => x.lieuId))],
    xsOf = r => r.units.flatMap(u => Object.values(u.lvs).flat()).filter(x => ids.includes(x.l.id)),
    rows = etgAllRows().filter(r => xsOf(r).length);
  if (!rows.length) return '';
  const R = rows.find(r => r.key === S.ipick) || rows[0],
    here = xsOf(R),
    what = r => {
      const ls = xsOf(r).map(x => x.l.id);
      return lines
        .filter(x => ls.includes(x.lieuId))
        .map(x => `${getPiece(x.pieceId)?.designation || '?'} × ${num(x.qte)}`)
        .join(', ');
    };
  const marks = rows.length > 1 ? Object.fromEntries(rows.map((r, i) => [r.key, i + 1])) : null;
  const stops = `<ol class="pv-stops" aria-label="Où prendre les pièces">${rows
    .map(
      (r, i) =>
        `<li><button class="pv-stop${r === R ? ' on' : ''}" data-act="ipick" data-k="${esc(r.key)}" aria-pressed="${r === R}"><span class="pv-n">${i + 1}</span><span class="pv-sw"><b>${esc(what(r))}</b><small>${esc(etgUniq([etgName(r), xsOf(r).map(etgCode).join(', '), r.salle]))}</small></span></button></li>`
    )
    .join('')}</ol>`;
  return `<section class="pv-etg pick multi"><div class="pv-etg-t"><div><span class="pv-kl">Où les prendre</span></div>${stops}</div>
    ${etgStage(
      R,
      here.map(x => x.l.id),
      `${etgName(R)} · ${here.map(etgCode).join(', ')}`,
      'small',
      4900,
      etgSceneHTML(R, marks)
    )}</section>`;
}
/** Fiche pièce ou emplacement : d'abord tout le local, la caméra zoome sur le rayon, puis le rayon prend la place du plan
 *  (même case, `.pv-scene`) et le tiroir s'ouvre. « Le local » rejoue l'animation. */
const etgSceneHTML = (R, marks = null) =>
  `${planIsoSVG(R.salleId, R.key, 'pl-pv', true, marks)}<button type="button" class="pv-loc" data-act="plan-replay" title="Molette ou deux doigts : du rayon au local entier">${icon('home')}<span class="l-room">Le local</span><span class="l-ray">Le rayon</span></button>`;
/** Fiche d'un emplacement : le dessin de sa rangée, lui sorti. */
function etgLieuHTML(l) {
  const R = etgAllRows().find(R => R.units.some(u => Object.values(u.lvs).some(a => a.some(x => x.l.id === l.id))));
  if (!R) return '';
  const x = R.units.flatMap(u => Object.values(u.lvs).flat()).find(x => x.l.id === l.id);
  return `<section class="block pv-etg lieu-etg"><div class="pv-etg-t"><div><span class="pv-kl">${R.rat ? 'Au râtelier' : R.arm ? 'Dans l’armoire' : 'Sur l’étagère'}</span><b>${esc(etgName(R))}</b><span class="muted">${esc(R.salle)}</span></div></div>
    <ul class="pv-etg-w"><li>${icon('box')}<span>${esc(etgWords(x))}</span></li></ul>${etgStage(R, [l.id], `${etgName(R)} · ${etgCode(x)}`, 'small', 4900, etgSceneHTML(R))}</section>`;
}
/** Liste de gauche, en texte : une ligne par rangée (cliquer = l'ouvrir et la voir dessinée à droite) ;
 *  ouverte, une ligne par étagère et par étage (du haut vers le bas), avec ses emplacements en pastilles. Rend {html, rest}. */
function etgListHTML(ls, selId) {
  const r0 = etgRows(ls),
    rest = r0.rest,
    keep = S.q.lieux ? ls.map(l => l.id) : selId ? [selId] : [];
  // garde-fou : sans les caisses vides (etgFull) ; une rangée toute vide n'apparaît pas
  const all0 = r0.rows.map(R => etgFull(R, keep)),
    rows = all0.filter(R => R.rat || R.cont || R.units.length),
    vides = all0.reduce((t, R) => t + (R.vides || 0), 0);
  if (!rows.length)
    return {
      html: vides ? `<p class="eg-vides muted">${vides} ${plural(vides, 'emplacement vide caché', 'emplacements vides cachés')}</p>` : '',
      rest
    };
  const chip = x => {
    const n = etgN(x.l),
      txt = x.gen
        ? x.short
        : x.lt
          ? x.code
          : x.rat
            ? 'Place ' + (x.x + 1)
            : x.k === 'c' || x.cr != null
              ? x.cr == null
                ? 'Tout l’étage'
                : 'Caisse ' + ('ABCDEFGH'[x.cr] || '')
              : x.k === 'p'
                ? x.pal != null
                  ? 'Palette ' + x.pal
                  : 'Palette'
                : x.nm || 'Vrac';
    return `<button class="eg-c k-${x.k} ${n ? 'full' : ''} ${selId === x.l.id ? 'sel' : ''}" data-act="select" data-id="${x.l.id}" title="${esc(etgCode(x))} · ${n ? n + ' ' + plural(n, 'pièce', 'pièces') : 'vide'}">${esc(txt)}${n ? `<small>${n}</small>` : ''}</button>`;
  };
  // ouverte : celle choisie, sinon celle qui a le plus de pièces (comme le dessin de droite)
  // une seule rangée ouverte dans toute la liste (moins de lignes, liste plus rapide) : la plus remplie, comme le dessin de droite
  const openKey = S.etg ?? etgAllRows().reduce((a, b) => (etgPieces(b) > etgPieces(a) ? b : a), rows[0]).key;
  const html = rows
    .map(R => {
      const all = R.units.flatMap(u => Object.values(u.lvs).flat()),
        open = rows.length === 1 || openKey === R.key || all.some(x => x.l.id === selId),
        np = etgPieces(R);
      const body = !open
        ? ''
        : R.rat
          ? `<div class="eg-sh"><span class="eg-t">${icon('shelf')}<small>râtelier</small></span><div class="eg-lvs"><div class="eg-lv"><div class="eg-g">${ratPlaces(R).map(chip).join('')}</div></div></div></div>`
          : R.units
              // la liste ne montre que les étagères qui ont des emplacements (le dessin garde les vides à leur place)
              .filter(u => Object.values(u.lvs).some(a => a.length))
              .map(u => {
                const lvs = Object.keys(u.lvs)
                  .map(Number)
                  .filter(lv => u.lvs[lv].length)
                  .sort((a, b) => b - a);
                return `<div class="eg-sh"><span class="eg-t">${R.rat ? `${icon('shelf')}<small>râtelier</small>` : R.arm ? `${icon('shelf')}<small>armoire</small>` : R.gen || R.lt ? `${u.sh / 10 + 1}<small>étagère</small>` : u.g ? `${esc(R.row)}<small>autres</small>` : u.lvs[0]?.[0]?.flr ? `${u.lvs[0][0].pal}<small>palette</small>` : `${esc(R.sw ? R.row + 'x' + u.sh / 10 : R.row + u.sh / 10 + 'x')}<small>étagère</small>`}</span><div class="eg-lvs">${lvs
                  .map(
                    lv =>
                      `<div class="eg-lv"><span class="eg-n" title="${R.lt ? 'Niveau' : 'Étage'} ${R.lt ? ltLetter(R, lv) : lv}">${R.lt ? ltLetter(R, lv) : lv}</span><div class="eg-g">${etgLayout(
                        u.lvs[lv],
                        lv,
                        R.cw || 2
                      )
                        .map(chip)
                        .join('')}</div></div>`
                  )
                  .join('')}</div></div>`;
              })
              .join('');
      return `<div class="eg-row ${open ? 'open' : ''}"><button class="eg-rh" data-act="etg-show" data-k="${esc(R.key)}" aria-expanded="${open}">${icon('chev')}<b>${esc(etgName(R))}</b><span>${etgCount(R)} · ${np} ${plural(np, 'pièce', 'pièces')}</span></button>${body ? `<div class="eg-shs">${body}</div>` : ''}</div>`;
    })
    .join('');
  return {
    html: `<div class="eg">${html}${vides ? `<p class="eg-vides muted">${vides} ${plural(vides, 'emplacement vide caché', 'emplacements vides cachés')} · cherchez son code pour l’ouvrir</p>` : ''}</div>`,
    rest
  };
}
/** Monte les figures présentes dans la page ; redessine si les données ont changé ; démonte celles qui ont disparu. */
function hlMount() {
  for (const [el, m] of HL_ON) if (!el.isConnected) (m.h.destroy(), HL_ON.delete(el));
  if (typeof HL === 'undefined') return;
  for (const stage of document.querySelectorAll('[data-hairline]')) {
    const fig = HL_FIGS[stage.dataset.hairline];
    if (!fig) continue;
    const sig = stage.dataset.ids + stage.dataset.items + stage.dataset.rows + stage.dataset.units + (stage.dataset.cw || ''),
      was = HL_ON.get(stage);
    if (was && was.sig === sig) {
      hlUpdate(stage, was);
      continue;
    }
    /* case à film (fiche, Emplacements) : le rayon n'est dessiné qu'au moment où il apparaît.
       Sinon son dessin s'anime, invisible, pendant que le plan s'anime : saccade sur iPhone (display:none = moteur à l'arrêt) */
    const sc = stage.closest('.pv-scene'),
      pl = sc?.querySelector('.plan-iso');
    if (pl && !scnCalm() && (pl._played !== pl.dataset.anim || sc._v !== 'rayon')) {
      // préparé tout de suite (le calcul se fait avant le film), mais caché : il ne s'anime qu'à son arrivée
      sc._hold = true;
      sc.classList.add('pv-hold');
      stage._fd = 900; // le tiroir sort peu après l'arrivée du rayon
    }
    if (was) was.h.destroy();
    stage.querySelectorAll(':scope > svg').forEach(x => x.remove());
    HL.inject(document);
    const svg = HL.mk('svg', {viewBox: '0 0 400 320', 'aria-hidden': 'true'}, stage);
    const out = (stage.closest('.pv-scene') || stage).parentNode.querySelector('.hl-read'),
      first = out ? out.textContent : '';
    const read = {
      set textContent(v) {
        if (v === 'rest') stage._hlNote = null;
        stage._hlIdx = JSON.parse(stage.dataset.labels || '[]').indexOf(v);
        if (out)
          out.textContent =
            v === 'rest' || stage._hlIdx < 0 ? stage.dataset.rest || first : stage._hlNote && stage._hlNote[0] === v ? stage._hlNote[1] : v;
        stage.style.cursor = stage._hlIdx >= 0 ? 'pointer' : '';
      },
      get textContent() {
        return out ? out.textContent : '';
      }
    };
    if (!was) {
      const open = () => {
        // la caisse sous la souris ; sinon (accueil) celle qui est sortie, mais jamais la caisse « de base » d'une fiche pièce
        const i = (stage._hlAct ?? -1) >= 0 ? stage._hlAct : (stage.dataset.focus || '[]') === '[]' ? stage._hlIdx : -1,
          id = JSON.parse(stage.dataset.ids || '[]')[i];
        if (id) ACT.goto({view: 'lieux', id});
      };
      stage.addEventListener('click', () => {
        if (!stage._hlTouch) open();
      });
      hlTouch(stage, open);
    }
    const m = {h: fig.mount({stage, svg, read}, fig.range[1]), sig, focus: '', q: null};
    HL_ON.set(stage, m);
    hlUpdate(stage, m);
  }
  if (typeof planAnim === 'function') planAnim();
}
/** Au doigt : un appui court montre la caisse (comme le survol de la souris) sans changer de page.
    Appui long : une bulle au-dessus du doigt dit le code et les pièces ; on promène le doigt (la page ne défile plus),
    lâcher sur une caisse l'ouvre, lâcher hors du dessin ne fait rien.
    Deux doigts : zoom (pincer) et déplacement ; zoomé, un doigt déplace le dessin ; toucher deux fois = taille normale. */
function hlTouch(stage, open) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let tm = 0,
    x0 = 0,
    y0 = 0,
    long = false,
    last = null,
    pinch = null,
    pan = null,
    tap0 = 0,
    tip = null;
  const Z = () => (stage.style.transform ? stage._z || {z: 1, x: 0, y: 0} : {z: 1, x: 0, y: 0});
  const setZ = (z, x, y) => {
    const w = stage.offsetWidth,
      h = stage.offsetHeight;
    z = clamp(z, 1, 4);
    x = clamp(x, w * (1 - z), 0);
    y = clamp(y, h * (1 - z), 0);
    stage._z = {z, x, y};
    stage.style.transformOrigin = '0 0';
    stage.style.transform = z > 1.01 ? `translate(${x}px, ${y}px) scale(${z})` : '';
    stage.classList.toggle('hl-zoom', z > 1.01);
  };
  const feel = (t, type) =>
    stage.dispatchEvent(new PointerEvent(type, {clientX: t.clientX, clientY: t.clientY, pointerType: 'touch', bubbles: true}));
  const inside = t => {
    const r = (stage.closest('.etg-mob, .pv-etg, .ray-v, .placeholder') || stage).getBoundingClientRect();
    return t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
  };
  const tipShow = t => {
    const lab = JSON.parse(stage.dataset.labels || '[]')[stage._hlAct ?? -1];
    if (!lab || !inside(t)) return tipHide();
    if (!tip) tip = document.body.appendChild(Object.assign(document.createElement('div'), {className: 'hl-tip'}));
    tip.textContent = lab;
    tip.style.left = clamp(t.clientX, 90, innerWidth - 90) + 'px';
    tip.style.top = Math.max(8, t.clientY - 84) + 'px';
  };
  const tipHide = () => {
    tip?.remove();
    tip = null;
  };
  const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const mid = (a, b) => [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
  stage.addEventListener('pointerdown', e => (stage._hlTouch = e.pointerType !== 'mouse'));
  stage.addEventListener(
    'touchstart',
    e => {
      clearTimeout(tm);
      if (e.touches.length === 2) {
        // pincer : zoom autour du milieu des deux doigts
        e.preventDefault();
        long = false;
        pan = null;
        tipHide();
        stage.classList.remove('hl-hold');
        const [a, b] = e.touches,
          z = Z(),
          r = stage.getBoundingClientRect(),
          m = mid(a, b);
        pinch = {d: dist(a, b), z: z.z, bx: r.left - z.x, by: r.top - z.y, px: (m[0] - r.left) / z.z, py: (m[1] - r.top) / z.z};
        return;
      }
      if (e.touches.length > 2) return;
      const t = e.touches[0];
      x0 = t.clientX;
      y0 = t.clientY;
      long = false;
      last = t;
      const z = Z();
      pan = z.z > 1.01 ? {x: t.clientX - z.x, y: t.clientY - z.y, moved: false} : null;
      const now = Date.now();
      if (now - tap0 < 300 && z.z > 1.01) {
        setZ(1, 0, 0);
        tap0 = 0;
        e.preventDefault();
        return;
      }
      tap0 = now;
      tm = setTimeout(() => {
        long = true;
        pan = null;
        stage.classList.add('hl-hold');
        navigator.vibrate?.(8);
        feel(last, 'pointermove');
        tipShow(last);
      }, 300);
    },
    {passive: false}
  );
  stage.addEventListener(
    'touchmove',
    e => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        const [a, b] = e.touches,
          z = (pinch.z * dist(a, b)) / pinch.d,
          m = mid(a, b),
          zz = clamp(z, 1, 4);
        setZ(zz, m[0] - pinch.bx - zz * pinch.px, m[1] - pinch.by - zz * pinch.py);
        return;
      }
      const t = e.touches[0];
      last = t;
      if (long) {
        e.preventDefault();
        feel(t, inside(t) ? 'pointermove' : 'pointerleave');
        tipShow(t);
      } else {
        if (Math.hypot(t.clientX - x0, t.clientY - y0) > 8) clearTimeout(tm);
        if (pan) {
          // zoomé : un doigt déplace le dessin
          e.preventDefault();
          pan.moved = true;
          setZ(Z().z, t.clientX - pan.x, t.clientY - pan.y);
        }
      }
    },
    {passive: false}
  );
  const end = e => {
    clearTimeout(tm);
    if (pinch && e.touches.length < 2) pinch = null;
    if (e.touches.length) return;
    pan = null;
    stage.classList.remove('hl-hold');
    tipHide();
    if (!long) return;
    long = false;
    if (e.cancelable) e.preventDefault();
    if (e.type === 'touchend' && last && inside(last) && (stage._hlAct ?? -1) >= 0) open();
  };
  stage.addEventListener('touchend', end);
  stage.addEventListener('touchcancel', end);
  stage.addEventListener('contextmenu', e => e.preventDefault());
}
/** Après un nouvel affichage : caisses à sortir (recherche), et caisse qui bouge si son contenu a changé. */
function hlUpdate(stage, m) {
  const ids = JSON.parse(stage.dataset.ids || '[]'),
    labels = JSON.parse(stage.dataset.labels || '[]');
  if (m.h.focus && stage.dataset.focus !== m.focus) {
    m.focus = stage.dataset.focus;
    const f = JSON.parse(m.focus || '[]'),
      go = () => m.h.focus(f.map(id => ids.indexOf(id)).filter(i => i >= 0));
    // fiche pièce : le tiroir s'ouvre une fois que le plan a zoomé sur la rangée (première fois seulement)
    const d = !m.opened && f.length && !scnCalm() ? (stage._fd ?? +stage.dataset.fdelay) || 0 : 0;
    m.opened = true;
    clearTimeout(m.ft);
    // film sauté (appui, molette) : le tiroir sort tout de suite (stage._fgo)
    stage._fgo = d
      ? () => {
          clearTimeout(m.ft);
          stage._fgo = null;
          go();
        }
      : null;
    // rayon encore caché (pv-hold) : le minuteur part à son arrivée (sceneSet)
    if (!d) go();
    else if (!stage.closest('.pv-hold')) m.ft = setTimeout(() => stage._fgo?.(), d);
  }
  const q = ids.map(id => (id ? etgQty(id) : 0));
  if (m.q && m.h.show) {
    const i = q.findIndex((v, k) => v !== m.q[k]);
    if (i >= 0) {
      const dv = q[i] - m.q[i];
      stage._hlNote = [
        labels[i],
        `${labels[i].split(' · ')[0]} · ${dv > 0 ? '+' : '−'}${Math.abs(dv)} ${dv > 0 ? 'rangé' : 'sorti'}${Math.abs(dv) > 1 ? 's' : ''}`
      ];
      m.h.show(i);
    }
  }
  m.q = q;
}

/* ---------- Emplacements « statut » : un état, pas une place (demande de Thomas, décembre 2026) ----------
   En attente, en fonction sur l'installation, en prêt, en révision à l'atelier, en révision externe :
   jamais sur une étagère ni une palette ; chacun a son petit dessin au trait (même style que les rayons). */
const STATUT_KINDS = [
  ['attente', /attente/i, 'En attente'],
  ['fonction', /fonction|install/i, 'Monté sur l’installation'],
  ['pret', /pr[êe]t/i, 'Prêté'],
  ['atelier', /atelier/i, 'En révision à l’atelier'],
  ['externe', /externe|fournisseur|r[ée]vision|r[ée]paration/i, 'Chez une entreprise']
];
const statutKind = s => (STATUT_KINDS.find(k => k[1].test(salleCode(s || {}) + ' ' + (s?.nom || ''))) || ['out', null, 'Hors magasin'])[0];
/** Le dessin d'un état. sm = petit (liste). */
function statutFig(kind, sm) {
  const K = 9,
    P = (x, y, z) => [(x - y) * 0.866 * K, (x + y) * 0.5 * K - z * K],
    pt = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '),
    o = [],
    box = (x, y, z, w, d, h, c = '') => {
      // trois faces visibles : dessus, gauche (vers nous à gauche), droite
      o.push(
        `<polygon class="sf-l ${c}" points="${pt([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)])}"/>`
      );
      o.push(
        `<polygon class="sf-r ${c}" points="${pt([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)])}"/>`
      );
      o.push(
        `<polygon class="sf-t ${c}" points="${pt([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)])}"/>`
      );
    },
    line = (a, c = 'sf-ln') => o.push(`<polyline class="${c}" points="${pt(a)}"/>`),
    wheel = (x, y, z, r) => {
      const c = P(x, y, z);
      o.push(
        `<ellipse class="sf-w" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${(r * K * 0.62).toFixed(1)}" ry="${(r * K).toFixed(1)}" transform="rotate(-30 ${c[0].toFixed(1)} ${c[1].toFixed(1)})"/>`
      );
    },
    carton = (x, y, z, w = 3, d = 3, h = 2.4) => {
      box(x, y, z, w, d, h, 'sf-box');
      line([P(x + w / 2, y, z + h), P(x + w / 2, y + d, z + h)], 'sf-tape');
      line([P(x + w / 2, y + d, z + h), P(x + w / 2, y + d, z + h - 0.9)], 'sf-tape');
    };
  // le sol : un losange léger
  o.push(`<polygon class="sf-floor" points="${pt([P(-1, -1, 0), P(11, -1, 0), P(11, 11, 0), P(-1, 11, 0)])}"/>`);
  if (kind === 'attente') {
    // un carton posé, et un sablier à côté : on attend
    carton(1, 4, 0, 4, 4, 3);
    const c = P(7.6, 3.4, 0),
      [cx, cy] = c,
      w = 11,
      h = 34;
    o.push(
      `<g class="sf-hg"><path class="sf-l" d="M${cx - w} ${cy - h}h${2 * w}M${cx - w} ${cy}h${2 * w}"/><path class="sf-glass" d="M${cx - w + 2} ${cy - h}C${cx - w + 2} ${cy - h / 2 - 6} ${cx - 2} ${cy - h / 2 - 2} ${cx - 2} ${cy - h / 2}C${cx - 2} ${cy - h / 2 + 2} ${cx - w + 2} ${cy - h / 2 + 6} ${cx - w + 2} ${cy}H${cx + w - 2}C${cx + w - 2} ${cy - h / 2 + 6} ${cx + 2} ${cy - h / 2 + 2} ${cx + 2} ${cy - h / 2}C${cx + 2} ${cy - h / 2 - 2} ${cx + w - 2} ${cy - h / 2 - 6} ${cx + w - 2} ${cy - h}Z"/><path class="sf-sand" d="M${cx - 6} ${cy - 1}Q${cx} ${cy - 9} ${cx + 6} ${cy - 1}ZM${cx - 5} ${cy - h + 4}H${cx + 5}L${cx} ${cy - h / 2 - 3}Z"/><line class="sf-fall" x1="${cx}" y1="${cy - h / 2}" x2="${cx}" y2="${cy - 4}"/></g>`
    );
  } else if (kind === 'fonction') {
    // un moteur sur son socle, en marche (petits arcs), branché sur une conduite
    box(1, 3, 0, 8, 4, 1, 'sf-base');
    box(2, 3.5, 1, 4.6, 3, 2.8, 'sf-mot');
    for (let k = 0; k < 4; k++) line([P(2.6 + k, 6.5, 1.5), P(2.6 + k, 6.5, 3.4)]);
    box(6.6, 4.4, 1.8, 1.6, 1.2, 1.2, 'sf-mot');
    box(8.2, 4.5, 1.5, 0.6, 1, 1.8, 'sf-mot');
    line([P(8.8, 5, 3.3), P(10.6, 5, 3.3)], 'sf-pipe');
    const a = P(4.3, 5, 5.1);
    o.push(`<path class="sf-run" d="M${a[0] - 12} ${a[1] - 2}a13 13 0 0 1 24 0M${a[0] - 7} ${a[1] - 6}a8 8 0 0 1 14 0"/>`);
  } else if (kind === 'pret') {
    // un carton sur un diable, qui part (flèche)
    line([P(2.2, 6.4, 0.2), P(2.2, 6.4, 6.4), P(2.2, 5.6, 6.8)], 'sf-bar');
    line([P(2.2, 6.4, 0.2), P(5.6, 6.4, 0.2)], 'sf-bar');
    wheel(2.6, 7.2, 0.6, 0.6);
    carton(2.4, 3.6, 0.3, 3, 2.8, 2.6);
    carton(2.6, 3.8, 2.9, 2.6, 2.4, 2);
    const a = P(7, 7, 2.4),
      b = P(10, 4, 2.4);
    o.push(`<path class="sf-arrow" d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${b[0] - 7} ${b[1] - 5}L${b[0]} ${b[1]}L${b[0] - 7} ${b[1] + 5}"/>`);
  } else if (kind === 'atelier') {
    // un établi avec la pièce posée dessus, un étau et une clé
    box(0.5, 2.5, 3.4, 9, 4, 0.5, 'sf-bench');
    for (const [x, y] of [
      [0.8, 6.1],
      [9.1, 6.1],
      [9.1, 2.8]
    ])
      box(x, y, 0, 0.3, 0.3, 3.4, 'sf-leg');
    box(1.4, 3.4, 3.9, 3.6, 2.6, 1.8, 'sf-box');
    box(6.4, 3.2, 3.9, 1.6, 2, 1, 'sf-vise');
    box(6.9, 2.8, 4.9, 0.6, 2.8, 0.4, 'sf-vise');
    const w1 = P(6, 6.2, 4.0),
      w2 = P(8.6, 6.2, 4.0);
    o.push(
      `<path class="sf-tool" d="M${w1[0]} ${w1[1]}L${w2[0]} ${w2[1]}"/><circle class="sf-tool" cx="${w2[0] + 3}" cy="${w2[1] - 1.5}" r="3.2"/>`
    );
  } else if (kind === 'externe') {
    // une camionnette : la pièce est partie chez une entreprise
    box(0.5, 2.5, 1, 6.2, 4.2, 4.2, 'sf-van');
    box(6.7, 2.7, 1, 2.8, 3.8, 2.8, 'sf-van');
    line([P(9.5, 3.2, 3.8), P(8.4, 3.2, 3.8 + 0.01)]);
    line([P(7.2, 6.5, 2.2), P(7.2, 6.5, 3.6), P(9.5, 6.5, 3.6)], 'sf-ln');
    wheel(2.2, 6.7, 1, 0.85);
    wheel(8.2, 6.5, 1, 0.85);
    line([P(1.5, 6.7, 3.3), P(5.5, 6.7, 3.3)], 'sf-ln');
  } else {
    carton(2, 3, 0, 4, 4, 3);
    const a = P(7, 7, 2),
      b = P(10, 4, 2);
    o.push(`<path class="sf-arrow" d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${b[0] - 7} ${b[1] - 5}L${b[0]} ${b[1]}L${b[0] - 7} ${b[1] + 5}"/>`);
  }
  const vb = [-100, -95, 200, 120];
  return `<svg class="sfig${sm ? ' sm' : ''}" viewBox="${vb.join(' ')}" role="img" aria-label="${esc((STATUT_KINDS.find(k => k[0] === kind) || [0, 0, 'Hors magasin'])[2])}">${o.join('')}</svg>`;
}
/** Bloc « État » d'un emplacement statut : le dessin, et ce qu'il veut dire. */
function statutHTML(l) {
  const s = getSalle(l.salleId),
    k = statutKind(s),
    who = pathOf(l).filter(Boolean).join(' · ');
  return `<section class="block sfig-b"><div class="sfig-t"><span class="pv-kl">${esc((STATUT_KINDS.find(x => x[0] === k) || [0, 0, 'Hors magasin'])[2])}</span>${who ? `<b>${esc(who)}</b>` : ''}<span class="muted">Pas sur une étagère : la pièce n’est pas au magasin</span></div>${statutFig(k)}</section>`;
}
/** Un container maritime au trait, portes ouvertes, des étagères et des cartons dedans. */
function containerFig() {
  const K = 7,
    P = (x, y, z) => [(x - y) * 0.866 * K, (x + y) * 0.5 * K - z * K],
    pt = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '),
    o = [],
    face = (a, c) => o.push(`<polygon class="${c}" points="${pt(a)}"/>`),
    line = (a, c = 'sf-ln') => o.push(`<polyline class="${c}" points="${pt(a)}"/>`),
    L = 14, // longueur (vers la droite au fond)
    W = 5.6, // largeur
    H = 6; // hauteur
  o.push(`<polygon class="sf-floor" points="${pt([P(-2, -2, 0), P(L + 2, -2, 0), P(L + 2, W + 5, 0), P(-2, W + 5, 0)])}"/>`);
  // intérieur visible par les portes (face avant ouverte, en y = W) : fond, plancher, une étagère avec des cartons
  face([P(0, 0, 0), P(0, 0, H), P(L, 0, H), P(L, 0, 0)], 'sf-in');
  face([P(0, 0, 0), P(L, 0, 0), P(L, W, 0), P(0, W, 0)], 'sf-t');
  for (const z of [2, 4]) line([P(0.4, 0.4, z), P(L - 0.4, 0.4, z)], 'sf-ln');
  for (const [x, z, w] of [
    [1, 0, 2.6],
    [4.2, 0, 2],
    [1.2, 2, 2],
    [3.8, 2, 2.4],
    [8.6, 4, 2.2],
    [9.4, 0, 2.8]
  ]) {
    const d = 1.6,
      h = 1.5;
    face([P(x, 0.4 + d, z), P(x + w, 0.4 + d, z), P(x + w, 0.4 + d, z + h), P(x, 0.4 + d, z + h)], 'sf-box sf-l');
    face([P(x, 0.4, z + h), P(x + w, 0.4, z + h), P(x + w, 0.4 + d, z + h), P(x, 0.4 + d, z + h)], 'sf-box sf-t');
    face([P(x + w, 0.4, z), P(x + w, 0.4 + d, z), P(x + w, 0.4 + d, z + h), P(x + w, 0.4, z + h)], 'sf-box sf-r');
  }
  // côté droit (au bout, plein), toit, ondulations
  face([P(L, 0, 0), P(L, W, 0), P(L, W, H), P(L, 0, H)], 'sf-r sf-cont');
  face([P(0, 0, H), P(L, 0, H), P(L, W, H), P(0, W, H)], 'sf-t sf-cont');
  for (let y = 0.5; y < W; y += 0.5) line([P(L, y, 0.15), P(L, y, H - 0.15)], 'sf-rib');
  for (let x = 0.7; x < L; x += 0.7) line([P(x, 0.1, H), P(x, W - 0.1, H)], 'sf-rib');
  // l'avant : cadre ouvert, et les deux portes ouvertes vers nous
  line([P(0, W, 0), P(0, W, H), P(L, W, H), P(L, W, 0)], 'sf-frame');
  face([P(0, W, 0), P(-2.4, W + 4.2, 0), P(-2.4, W + 4.2, H), P(0, W, H)], 'sf-l sf-cont');
  face([P(L, W, 0), P(L + 0.4, W + 4.8, 0), P(L + 0.4, W + 4.8, H), P(L, W, H)], 'sf-r sf-cont');
  for (const t of [0.35, 0.7]) {
    line([P(-2.4 * t, W + 4.2 * t, 0.2), P(-2.4 * t, W + 4.2 * t, H - 0.2)], 'sf-rib');
    line([P(L + 0.4 * t, W + 4.8 * t, 0.2), P(L + 0.4 * t, W + 4.8 * t, H - 0.2)], 'sf-rib');
  }
  return `<svg class="sfig cfig" viewBox="-60 -60 160 110">${o.join('')}</svg>`;
}
