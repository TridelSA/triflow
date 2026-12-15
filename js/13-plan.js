/* Plan des locaux : chaque local vu en 3D, avec ses rangées et ses armoires à leur place.
 * Réglage dans Options › Plan des locaux (vue de dessus : glisser pour placer, boutons pour tourner).
 * Données : reglages.plans[salleId] = {w, h, p: {clé de rangée: {x, y, a}}} (mètres, centre de la rangée, angle en degrés).
 * Sans réglage, les rangées sont rangées toutes seules, parallèles, avec une allée entre elles. */

const PL_U = 1, // une étagère = 1 m de long
  PL_UA = 1.25, // une armoire = 1,25 m de large
  PL_D = 0.5, // profondeur d'un rayon
  PL_DA = 0.6, // profondeur d'une armoire
  PL_LV = 0.42, // hauteur d'un étage
  PL_PW = 0.95, // une palette (cadre CFF) : place en largeur sur un rayon
  PL_DP = 1.1, // profondeur d'un rayon à palettes
  PL_LVP = 1, // hauteur d'un étage de palettes
  PL_S = 30; // pixels par mètre dans le dessin

/** Rangées d'un local avec leur place (réglée ou automatique) et la taille du local. */
function planLayout(salleId) {
  const rows = etgAllRows().filter(R => R.salleId === salleId),
    conf = db.reglages.plans?.[salleId] || {},
    P = conf.p || {};
  const size = R => {
    // rayon à palettes : chaque étagère aussi large que ses palettes côte à côte (3 palettes ≈ 2,85 m), plus profond, étages plus hauts
    const isPal = x => x.pal != null || x.flr || (x.l && (x.l.rang ? x.l.rang === 'palette' : /palette/i.test(pathOf(x.l).join(' ')))),
      nPal = u => Math.max(0, ...Object.values(u.lvs).map(a => a.filter(isPal).length)),
      pal = !R.arm && !R.rat && R.units.some(u => nPal(u)),
      // seulement des palettes posées par terre (« C / Palette 2 ») : 1,2 × 0,8 m, petit côté devant, environ 0,9 m de haut
      flr = pal && R.units.every(u => Object.values(u.lvs).every(a => a.every(x => x.flr))),
      // rangée de 3 places de large (Options › Dessin des rayons) : étagères de 1,8 m
      // 3 caisses côte à côte avec un peu de jour entre elles : 1,8 m (demande de Thomas pour E1.21 A, décembre 2026)
      U = R.arm ? PL_UA : R.cw === 3 ? PL_U * 1.8 : PL_U,
      // dans un palettier, toutes les étagères ont la largeur de leurs places (2 ou 3 palettes), même avec une seule palette ou sans palette (E1.21 C)
      uw = (R.units.length ? R.units : [null]).map(u => (flr ? 0.85 : pal ? Math.max(U, Math.max(u ? nPal(u) : 0, R.cw || 2) * PL_PW) : U)),
      L = uw.reduce((t, v) => t + v, 0),
      cuts = uw.slice(0, -1).map((v, i) => uw.slice(0, i + 1).reduce((t, w) => t + w, 0)),
      LV = pal ? PL_LVP : PL_LV,
      D = R.arm ? PL_DA : flr ? 1.2 : pal ? PL_DP : PL_D,
      n =
        Math.max(
          R.arm ? 5 : 1,
          ...R.units.flatMap(u =>
            Object.keys(u.lvs)
              .filter(k => u.lvs[k].length)
              .map(Number)
          )
        ) -
        (R.b ?? 1) +
        1;
    // un container 20 pieds : 6,06 × 2,44 m, 2,59 m de haut
    if (R.cont) return {L: 6.06, D: 2.44, U: 6.06, cuts: [], LV: 9, H: 2.59};
    return {L, D, U, cuts, LV, H: flr ? 0.9 : n * LV + 0.15};
  };
  // places automatiques : rangées parallèles, une allée de 1,4 m entre elles, nouvelle colonne si le local est plein
  let ax = 0.6,
    ay = 0.8,
    colW = 0;
  const maxH = Math.max(6, Math.ceil(Math.sqrt(rows.length) * 2.2));
  const out = rows.map(R => {
    const s = size(R),
      p = P[R.key];
    if (p) return {R, ...s, x: p.x, y: p.y, a: p.a || 0, set: true};
    if (ay + s.D > maxH) {
      ax += colW + 1.6;
      ay = 0.8;
      colW = 0;
    }
    const r = {R, ...s, x: ax + s.L / 2, y: ay + s.D / 2, a: 0};
    ay += s.D + 1.4;
    colW = Math.max(colW, s.L);
    return r;
  });
  const ext = out.flatMap(o => planCorners(o)).reduce((m, [x, y]) => [Math.max(m[0], x), Math.max(m[1], y)], [4, 3]);
  const w = conf.w || Math.ceil(ext[0] + 0.8),
    h = conf.h || Math.ceil(ext[1] + 0.8);
  return {rows: out, w, h, cuts: planCuts(salleId, w, h)};
}
/** « Ranger tout seul » : toutes les rangées (même celles hors du local) rassemblées en un bloc propre dans un coin,
    portes libres ; allées de 1,2 m, resserrées si besoin ; sinon chacune à la première place libre. Taille et portes inchangées. */
function planAutoPlace(L, doors = []) {
  const M = 0.1,
    rows = [...L.rows].sort((a, b) => b.L - a.L || b.D - a.D),
    // devant chaque porte, 1,2 m laissés libres
    zones = doors.map(d => {
      const q = [-1, 1].flatMap(e =>
        [0, 1.2].map(k => [d.p[0] + (e * d.u[0] * d.L) / 2 + d.n[0] * k, d.p[1] + (e * d.u[1] * d.L) / 2 + d.n[1] * k])
      );
      return [Math.min(...q.map(z => z[0])), Math.min(...q.map(z => z[1])), Math.max(...q.map(z => z[0])), Math.max(...q.map(z => z[1]))];
    }),
    _cz = zones.push(...planCutBoxes(L.w, L.h, L.cuts || {})), // un coin en moins : pas de rangée dedans
    hit = (b, z, g = 0) => b[0] < z[2] + g - 0.01 && b[2] > z[0] - g + 0.01 && b[1] < z[3] + g - 0.01 && b[3] > z[1] - g + 0.01,
    boxOf = (o, a, x, y) => {
      const b0 = planBox({...o, a}, 0, 0);
      return [x + b0[0], y + b0[1], x + b0[2], y + b0[3]];
    };
  /* 1. un bloc propre : rangées parallèles alignées à gauche, allée régulière, nouvelle colonne quand c'est plein.
        On essaie les deux sens et des allées de plus en plus étroites ; on garde le premier bloc qui tient avec les portes libres. */
  const block = (turn, al) => {
    const W = turn ? L.h : L.w,
      H = turn ? L.w : L.h;
    let x = 0,
      y = 0,
      colW = 0;
    const out = rows.map(o => {
      if (y > 0 && y + o.D > H - 2 * M + 0.001) {
        x += colW + al;
        y = 0;
        colW = 0;
      }
      const c = {u: x + o.L / 2, v: y + o.D / 2};
      y += o.D + al;
      colW = Math.max(colW, o.L);
      return [o, c];
    });
    const bw = Math.max(...out.map(([o, c]) => c.u + o.L / 2)),
      bh = Math.max(...out.map(([o, c]) => c.v + o.D / 2));
    if (bw > W - 2 * M + 0.001 || bh > H - 2 * M + 0.001) return null;
    // le bloc est poussé dans le coin le plus proche qui laisse les portes libres
    let best = null;
    for (let ox = M; ox <= W - M - bw + 0.001; ox += 0.25)
      for (let oy = M; oy <= H - M - bh + 0.001; oy += 0.25) {
        const pl = out.map(([o, c]) => {
          const a = turn ? 90 : 0,
            px = turn ? oy + c.v : ox + c.u,
            py = turn ? ox + c.u : oy + c.v;
          return [o, {x: px, y: py, a}];
        });
        if (pl.some(([o, v]) => zones.some(z => hit(boxOf(o, v.a, v.x, v.y), z)))) continue;
        const sc = Math.min(ox - M, W - M - bw - ox) + Math.min(oy - M, H - M - bh - oy);
        if (!best || sc < best.sc - 0.001) best = {sc, pl};
      }
    return best && best.pl;
  };
  const tight = list => {
    for (const al of list) {
      const pl = block(false, al) || block(true, al);
      if (pl) return pl;
    }
    return null;
  };
  const asP = pl => Object.fromEntries(pl.map(([o, v]) => [o.R.key, {x: +v.x.toFixed(2), y: +v.y.toFixed(2), a: v.a}]));
  let pl = tight([1.2, 1, 0.8, 0.6]);
  if (pl) return asP(pl);
  let crowded = false;
  const p = {};
  /* 2. tout ne tient pas en un bloc : chaque rangée, de la plus longue à la plus courte, va à la première place libre
        (dans le local, hors des portes, une allée autour si possible), en commençant par un coin */
  const placed = [];
  for (const o of rows) {
    let got = null;
    for (const g of [0.6, 0.3, 0.05]) {
      for (const a of [0, 90]) {
        const b0 = planBox({...o, a}, 0, 0);
        for (let y = M - b0[1]; y <= L.h - M - b0[3] + 0.001 && !got; y += 0.25)
          for (let x = M - b0[0]; x <= L.w - M - b0[2] + 0.001; x += 0.25) {
            const b = boxOf(o, a, x, y);
            if (zones.some(z => hit(b, z)) || placed.some(z => hit(b, z, g))) continue;
            got = {x, y, a, b};
            break;
          }
        if (got) break;
      }
      if (got) break;
    }
    if (!got) {
      crowded = true;
      // vraiment plus de place : dans le local, là où elle chevauche le moins les autres
      const ov = (b, z) =>
        Math.max(0, Math.min(b[2], z[2]) - Math.max(b[0], z[0])) * Math.max(0, Math.min(b[3], z[3]) - Math.max(b[1], z[1]));
      let bs = Infinity;
      for (const a of [0, 90]) {
        const b0 = planBox({...o, a}, 0, 0);
        for (let y = Math.min(-b0[1], L.h / 2); y <= Math.max(L.h - b0[3], L.h / 2) + 0.001; y += 0.25)
          for (let x = Math.min(-b0[0], L.w / 2); x <= Math.max(L.w - b0[2], L.w / 2) + 0.001; x += 0.25) {
            const b = boxOf(o, a, x, y),
              sc = placed.reduce((t, z) => t + ov(b, z), 0) + zones.reduce((t, z) => t + ov(b, z), 0) * 0.5;
            if (sc < bs - 1e-6) [bs, got] = [sc, {x, y, a, b}];
          }
      }
    }
    placed.push(got.b);
    p[o.R.key] = {x: +got.x.toFixed(2), y: +got.y.toFixed(2), a: got.a};
  }
  // des rangées se chevauchent encore : un bloc serré (allées étroites, voire rangées dos à dos) vaut mieux
  if (crowded && (pl = tight([0.3, 0]))) return asP(pl);
  return p;
}
/** Les 4 coins au sol d'une rangée (dans l'ordre du tour). */
function planCorners(o, grow = 0) {
  const r = (o.a * Math.PI) / 180,
    c = Math.cos(r),
    s = Math.sin(r),
    L = o.L / 2 + grow,
    D = o.D / 2 + grow;
  return [
    [-L, -D],
    [L, -D],
    [L, D],
    [-L, D]
  ].map(([u, v]) => [o.x + u * c - v * s, o.y + u * s + v * c]);
}
/* PL_ROT : la caméra tourne autour du local (fiche pièce, rangée tournée vers le fond) : {c, s, cx, cy} */
let PL_ROT = null;
const planIso = (x, y, z) => {
  if (PL_ROT) {
    const u = x - PL_ROT.cx,
      v = y - PL_ROT.cy;
    x = PL_ROT.cx + u * PL_ROT.c - v * PL_ROT.s;
    y = PL_ROT.cy + u * PL_ROT.s + v * PL_ROT.c;
  }
  return [(x - y) * 0.866 * PL_S, ((x + y) * 0.5 - z) * PL_S];
};
/** Un sens (vecteur) tourné comme la caméra. */
const plRv = (x, y) => (PL_ROT ? [x * PL_ROT.c - y * PL_ROT.s, x * PL_ROT.s + y * PL_ROT.c] : [x, y]);
/** Angle de la caméra pour arriver devant une rangée (décembre 2026, Thomas : « dans tous les cas l'armoire se retrouve
   en face de nous ») : la rangée finit vue exactement comme dans le dessin du rayon qui suit (rangée vers la droite,
   avant = côté +y du réglage tourné vers nous). Avant : on choisissait parfois un quart de tour de plus (moins de
   rotation), la rangée arrivait alors en miroir du dessin du rayon. */
function planYaw(o) {
  const n = a => (((a % 360) + 540) % 360) - 180,
    c = n(-(o.a || 0));
  return Math.abs(c) < 1 ? 0 : Math.round(c);
}
const ptsS = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
/** Petit nom d'une rangée sur le plan. */
const planLbl = R => (R.arm ? R.row.replace(/^armoire\s*/i, 'Arm. ') : R.gen ? R.row : R.row).slice(0, 16);

/** Le local en 3D. hi = clé de la rangée à montrer (en vert, avec une épingle qui tombe). */
/* Portes d'un local : reglages.plans[salleId].doors = [{m: mur 'b' (devant) | 't' (fond) | 'l' (gauche) | 'r' (droite),
   t: milieu de la porte le long du mur (m), L: largeur (m)}]. Sans réglage : une porte au milieu du mur de devant. */
const PL_DW = 1; // largeur d'une porte
function planDoors(salleId, w, h) {
  const d = db.reglages.plans?.[salleId]?.doors,
    K = planCuts(salleId, w, h);
  return (d?.length ? d : [{m: 'b', t: w / 2, L: PL_DW}]).map(x => {
    const [a, b] = planWallRange(x.m, w, h, K),
      L = Math.min(x.L || PL_DW, b - a),
      t = Math.min(Math.max(+x.t || (a + b) / 2, a + L / 2), b - L / 2);
    return {...x, L, t, ...planDoorGeo(x.m, t, w, h)};
  });
}
/* Local qui n'est pas rectangulaire : reglages.plans[salleId].cuts = [{c, w, h}] = un coin en moins,
   c = 'tl' | 'tr' | 'bl' | 'br' (t = fond, b = devant, l = gauche, r = droite), w × h en mètres. */
const PL_CN = {tl: 'Coin du fond à gauche', tr: 'Coin du fond à droite', bl: 'Coin de devant à gauche', br: 'Coin de devant à droite'};
function planCuts(salleId, w, h) {
  const c = db.reglages.plans?.[salleId]?.cuts || [];
  return Object.fromEntries(
    c
      .filter(x => PL_CN[x.c])
      .map(x => [x.c, {w: Math.min(Math.max(+x.w || 1, 0.25), w - 1), h: Math.min(Math.max(+x.h || 1, 0.25), h - 1)}])
  );
}
/** Contour du sol, dans le sens des aiguilles d'une montre (vu de dessus). */
function planPoly(w, h, K = {}) {
  const p = [];
  K.tl ? p.push([0, K.tl.h], [K.tl.w, K.tl.h], [K.tl.w, 0]) : p.push([0, 0]);
  K.tr ? p.push([w - K.tr.w, 0], [w - K.tr.w, K.tr.h], [w, K.tr.h]) : p.push([w, 0]);
  K.br ? p.push([w, h - K.br.h], [w - K.br.w, h - K.br.h], [w - K.br.w, h]) : p.push([w, h]);
  K.bl ? p.push([K.bl.w, h], [K.bl.w, h - K.bl.h], [0, h - K.bl.h]) : p.push([0, h]);
  return p;
}
/** Les coins enlevés, en boîtes [x0, y0, x1, y1]. */
const planCutBoxes = (w, h, K = {}) =>
  Object.entries(K).map(([c, k]) => [
    c[1] === 'l' ? 0 : w - k.w,
    c[0] === 't' ? 0 : h - k.h,
    c[1] === 'l' ? k.w : w,
    c[0] === 't' ? k.h : h
  ]);
/** Le quadrillage d'un mètre, coupé là où il manque un coin : [x1, y1, x2, y2]. */
function planGridSegs(w, h, K = {}) {
  const B = planCutBoxes(w, h, K),
    out = [];
  for (let x = 1; x < w; x++) {
    let a = 0,
      b = h;
    for (const z of B) if (x > z[0] && x < z[2]) z[1] === 0 ? (a = Math.max(a, z[3])) : (b = Math.min(b, z[1]));
    if (b > a) out.push([x, a, x, b]);
  }
  for (let y = 1; y < h; y++) {
    let a = 0,
      b = w;
    for (const z of B) if (y > z[1] && y < z[3]) z[0] === 0 ? (a = Math.max(a, z[2])) : (b = Math.min(b, z[0]));
    if (b > a) out.push([a, y, b, y]);
  }
  return out;
}
/** Partie d'un mur qui existe encore (sans les coins enlevés) : [début, fin]. */
function planWallRange(m, w, h, K = {}) {
  if (m === 't') return [K.tl?.w || 0, w - (K.tr?.w || 0)];
  if (m === 'l') return [K.tl?.h || 0, h - (K.bl?.h || 0)];
  if (m === 'r') return [K.tr?.h || 0, h - (K.br?.h || 0)];
  return [K.bl?.w || 0, w - (K.br?.w || 0)];
}
/** Une rangée posée sur un coin enlevé en est poussée dehors, du côté du local. */
function planOut(o, x, y, L) {
  const b0 = planBox(o, 0, 0);
  for (const z of planCutBoxes(L.w, L.h, L.cuts || {})) {
    const b = [x + b0[0], y + b0[1], x + b0[2], y + b0[3]];
    if (!(b[0] < z[2] - 0.001 && b[2] > z[0] + 0.001 && b[1] < z[3] - 0.001 && b[3] > z[1] + 0.001)) continue;
    const dx = z[0] === 0 ? z[2] - b[0] : z[0] - b[2],
      dy = z[1] === 0 ? z[3] - b[1] : z[1] - b[3];
    if (Math.abs(dx) <= Math.abs(dy)) x += dx;
    else y += dy;
  }
  return [+x.toFixed(2), +y.toFixed(2)];
}
/** Point au milieu de la porte, sens du mur (u) et sens vers l'intérieur du local (n). */
function planDoorGeo(m, t, w, h) {
  if (m === 't') return {p: [t, 0], u: [1, 0], n: [0, 1]};
  if (m === 'l') return {p: [0, t], u: [0, 1], n: [1, 0]};
  if (m === 'r') return {p: [w, t], u: [0, 1], n: [-1, 0]};
  return {p: [t, h], u: [1, 0], n: [0, -1]};
}
/** Battants d'une porte : charnière H, sens du battant fermé v, sens d'ouverture n, longueur L.
    h = charnière au bout « loin » du mur (Options : « Charnière de l'autre côté »), o: 'x' = ouvre vers l'extérieur, d = double porte. */
function planLeaves(d) {
  const A = [d.p[0] - (d.u[0] * d.L) / 2, d.p[1] - (d.u[1] * d.L) / 2],
    B = [d.p[0] + (d.u[0] * d.L) / 2, d.p[1] + (d.u[1] * d.L) / 2],
    n = d.o === 'x' ? [-d.n[0], -d.n[1]] : d.n,
    mu = [-d.u[0], -d.u[1]];
  if (d.d)
    return [
      {H: A, v: d.u, n, L: d.L / 2},
      {H: B, v: mu, n, L: d.L / 2}
    ];
  return [d.h ? {H: B, v: mu, n, L: d.L} : {H: A, v: d.u, n, L: d.L}];
}
/** Bout d'un battant ouvert de l'angle a (0 = fermé). */
const plLeafAt = (q, a) => [
  q.H[0] + (q.v[0] * Math.cos(a) + q.n[0] * Math.sin(a)) * q.L,
  q.H[1] + (q.v[1] * Math.cos(a) + q.n[1] * Math.sin(a)) * q.L
];
/** Une porte en 3D, au style du plan : cadre dans le mur, battant(s) entrouvert(s), arc d'ouverture au sol. */
function planDoorSVG(d) {
  const DH = 1.05,
    A = [d.p[0] - (d.u[0] * d.L) / 2, d.p[1] - (d.u[1] * d.L) / 2],
    B = [d.p[0] + (d.u[0] * d.L) / 2, d.p[1] + (d.u[1] * d.L) / 2],
    k = 1.05; // battant ouvert à 60°
  let sw = '',
    lf = '';
  for (const q of planLeaves(d)) {
    const arc = [],
      T = plLeafAt(q, k);
    for (let i = 0; i <= 8; i++) arc.push(planIso(...plLeafAt(q, (k * i) / 8), 0));
    sw += `<polyline class="pl-swing" points="${ptsS(arc)}"/>`;
    lf += `<polygon class="pl-leaf" points="${ptsS([planIso(q.H[0], q.H[1], 0), planIso(q.H[0], q.H[1], DH - 0.04), planIso(T[0], T[1], DH - 0.04), planIso(T[0], T[1], 0)])}"/>`;
  }
  return `<g class="pl-door${(d.f ?? (d.m === 'b' || d.m === 'r')) ? ' f' : ''}">${sw}<polyline class="pl-dframe" points="${ptsS([
    planIso(A[0], A[1], 0),
    planIso(A[0], A[1], DH),
    planIso(B[0], B[1], DH),
    planIso(B[0], B[1], 0)
  ])}"/>${lf}</g>`;
}
let PL_SCAN = null; // {k: rangée, t} : ouverte par un scan il y a moins de 3 min (le plan montre le chemin depuis l'entrée)
function planScanSet(ids) {
  const R = etgAllRows().find(R =>
    R.units.some(u =>
      Object.values(u.lvs)
        .flat()
        .some(x => ids.includes(x.l.id))
    )
  );
  PL_SCAN = R ? {k: R.key, t: Date.now()} : null;
}
function planIsoSVG(salleId, hi, cls = '', zoom = false, marks = null, opt = null) {
  const {w, h} = planLayout(salleId),
    yaw = opt?.yaw || 0;
  PL_ROT = yaw ? {c: Math.cos((yaw * Math.PI) / 180), s: Math.sin((yaw * Math.PI) / 180), cx: w / 2, cy: h / 2} : null;
  try {
    return planIsoSVG0(salleId, hi, cls, zoom, marks, opt);
  } finally {
    PL_ROT = null;
  }
}
function planIsoSVG0(salleId, hi, cls, zoom, marks, opt) {
  const {rows, w, h, cuts} = planLayout(salleId);
  if (!rows.length) return '';
  const pts = [],
    poly = planPoly(w, h, cuts),
    floor = poly.map(([x, y]) => planIso(x, y, 0));
  pts.push(...floor, ...poly.map(([x, y]) => planIso(x, y, 1.3)));
  // sol (avec ses coins en moins) : quadrillage d'un mètre ; murs du fond (bas, transparents)
  let g = `<polygon class="pl-floor" points="${ptsS(floor)}"/>`;
  for (const [x1, y1, x2, y2] of planGridSegs(w, h, cuts)) {
    const A = planIso(x1, y1, 0),
      B = planIso(x2, y2, 0);
    g += `<line class="pl-grid" x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}"/>`;
  }
  // murs du fond : ceux qui tournent le dos à la caméra (sans rotation : ceux du haut, et ceux d'un coin du fond enlevé)
  for (const [a, b, n] of poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [a, b, [(b[1] - a[1]) / l, (a[0] - b[0]) / l]];
  })) {
    const [nx, ny] = plRv(...n);
    if (nx + ny < -0.001)
      g += `<polygon class="pl-wall${nx < ny ? ' l' : ''}" points="${ptsS([planIso(...a, 0), planIso(...b, 0), planIso(...b, 1.3), planIso(...a, 1.3)])}"/>`;
  }
  // portes : celles du fond (murs dessinés) sous les rangées, celles de devant par-dessus
  const doors = planDoors(salleId, w, h).map(d => {
    const [nx, ny] = plRv(...d.n);
    return {...d, f: nx + ny <= 0};
  });
  g += doors
    .filter(d => !d.f)
    .map(planDoorSVG)
    .join('');
  /* ouvert par un scan (PL_SCAN) : le chemin à pied depuis la porte la plus proche, le long de l'allée,
     jusque devant la rangée ; tracé au sol, sous les rangées */
  const ho = PL_SCAN && PL_SCAN.k === hi && Date.now() - PL_SCAN.t < 180000 ? rows.find(o => o.R.key === hi) : null;
  if (ho) {
    const r = (ho.a * Math.PI) / 180,
      n = [-Math.sin(r), Math.cos(r)], // on va devant la rangée (le côté « avant » réglé dans Options)
      off = ho.D / 2 + 0.45,
      F = [ho.x + n[0] * off, ho.y + n[1] * off],
      cl = (v, m) => Math.min(m - 0.4, Math.max(v, 0.4)),
      ways = doors.map(d => {
        const E = d.p,
          I = [E[0] + d.n[0] * 0.5, E[1] + d.n[1] * 0.5];
        // porte dans un mur de devant ou du fond : on avance, puis on longe l'allée ; mur de côté : l'inverse
        const pts = d.u[0] ? [E, [I[0], cl(F[1], h)], [F[0], cl(F[1], h)], F] : [E, [cl(F[0], w), I[1]], [cl(F[0], w), F[1]], F];
        return {pts, len: pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0)};
      }),
      W = ways.sort((a, b) => a.len - b.len)[0].pts.map(([x, y]) => planIso(x, y, 0));
    g += `<polyline class="pl-route pl-walk" points="${ptsS(W)}"/><circle class="pl-start" cx="${W[0][0].toFixed(1)}" cy="${W[0][1].toFixed(1)}" r="3"/>`;
  }
  // rangées, de la plus éloignée à la plus proche
  const sorted = [...rows].sort((a, b) => planIso(a.x, a.y, 0)[1] - planIso(b.x, b.y, 0)[1]);
  let pin = '',
    hp = null,
    hb = null;
  const mk = []; // pièce rangée à plusieurs endroits : [numéro, haut de la rangée, choisie]
  const lite = !!opt?.lite; // pendant la rotation de la caméra : détails seulement sur la rangée visée (fluide au téléphone)
  for (const o of sorted) {
    const c = planCorners(o),
      on = o.R.key === hi,
      det = on || !lite;
    let f = '';
    for (let i = 0; i < 4; i++) {
      const a = c[i],
        b = c[(i + 1) % 4],
        [nx, ny] = plRv(b[1] - a[1], -(b[0] - a[0])); // normale extérieure (coins dans le sens du tour), vue de la caméra
      if (nx + ny <= 0.001) continue;
      const face = [planIso(a[0], a[1], 0), planIso(b[0], b[1], 0), planIso(b[0], b[1], o.H), planIso(a[0], a[1], o.H)];
      f += `<polygon class="pl-side ${nx > ny ? 'dk' : ''}" points="${ptsS(face)}"/>`;
      // les montants : un trait à chaque étagère (comme le dessin du rayon), sur les grands côtés visibles
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // container : tôle ondulée, un trait tous les 30 cm
      if (o.R.cont && det)
        for (let t = 0.3 / len; t < 1 - 0.01; t += 0.3 / len) {
          const x = a[0] + (b[0] - a[0]) * t,
            y = a[1] + (b[1] - a[1]) * t,
            p = planIso(x, y, 0.08),
            q = planIso(x, y, o.H - 0.08);
          f += `<line class="pl-lv" x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}"/>`;
        }
      if (det && !o.R.arm && !o.R.cont && len > o.D + 0.01 && (i === 0 || i === 2))
        for (const cut of o.cuts) {
          const t = i === 0 ? cut / o.L : 1 - cut / o.L,
            x = a[0] + (b[0] - a[0]) * t,
            y = a[1] + (b[1] - a[1]) * t,
            p = planIso(x, y, 0),
            q = planIso(x, y, o.H);
          f += `<line class="pl-post" x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}"/>`;
        }
      // les étages : un trait par tablette sur les côtés visibles
      if (det && !o.R.arm && !o.R.cont)
        for (let z = o.LV; z < o.H - 0.1; z += o.LV) {
          const p = planIso(a[0], a[1], z),
            q = planIso(b[0], b[1], z);
          f += `<line class="pl-lv" x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}"/>`;
        }
    }
    f += `<polygon class="pl-top" points="${ptsS(c.map(([x, y]) => planIso(x, y, o.H)))}"/>`;
    // une étagère = une case sur le dessus
    const r = (o.a * Math.PI) / 180;
    if (det)
      for (const cut of o.cuts) {
        const u = -o.L / 2 + cut,
          p1 = [o.x + u * Math.cos(r) + (o.D / 2) * Math.sin(r), o.y + u * Math.sin(r) - (o.D / 2) * Math.cos(r)],
          p2 = [o.x + u * Math.cos(r) - (o.D / 2) * Math.sin(r), o.y + u * Math.sin(r) + (o.D / 2) * Math.cos(r)],
          a1 = planIso(p1[0], p1[1], o.H),
          a2 = planIso(p2[0], p2[1], o.H);
        f += `<line class="pl-div" x1="${a1[0].toFixed(1)}" y1="${a1[1].toFixed(1)}" x2="${a2[0].toFixed(1)}" y2="${a2[1].toFixed(1)}"/>`;
      }
    const top = planIso(o.x, o.y, o.H);
    if (marks?.[o.R.key]) mk.push([marks[o.R.key], top, on]);
    if (on) {
      hp = planIso(o.x, o.y, o.H * 0.6);
      const q = c.flatMap(([x, y]) => [planIso(x, y, 0), planIso(x, y, o.H)]);
      hb = [Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))];
    }
    pts.push(...c.map(([x, y]) => planIso(x, y, o.H)), [top[0], top[1] - (on ? 56 : 18)]);
    // rangée devant celle qu'on regarde (dessinée après elle) qui la cache : transparente quand la caméra s'approche
    let gh = false;
    if (zoom && hb && !on) {
      const q = c.flatMap(([x, y]) => [planIso(x, y, 0), planIso(x, y, o.H)]),
        X0 = Math.min(...q.map(p => p[0])),
        X1 = Math.max(...q.map(p => p[0])),
        Y0 = Math.min(...q.map(p => p[1])),
        Y1 = Math.max(...q.map(p => p[1]));
      gh = X0 < hb[2] - 2 && X1 > hb[0] + 2 && Y0 < hb[3] - 2 && Y1 > hb[1] + 2;
    }
    g += `<g class="pl-row${on ? ' pl-hi' : ''}${gh ? ' pl-ghost' : ''}" data-act="plan-row" data-k="${esc(o.R.key)}" tabindex="0" role="button" aria-label="${esc(etgName(o.R))}"><title>${esc(etgName(o.R))}</title>${f}<text class="pl-t" x="${top[0].toFixed(1)}" y="${(top[1] - (on ? 48 : 5)).toFixed(1)}">${esc(planLbl(o.R))}</text></g>`;
    if (on)
      pin = `<g class="pl-pin" style="--px:${top[0].toFixed(1)}px;--py:${top[1].toFixed(1)}px"><ellipse class="pl-shadow" cx="${top[0].toFixed(1)}" cy="${top[1].toFixed(1)}" rx="7" ry="3.5"/><g class="pl-drop"><line x1="${top[0].toFixed(1)}" y1="${(top[1] - 30).toFixed(1)}" x2="${top[0].toFixed(1)}" y2="${top[1].toFixed(1)}"/><circle cx="${top[0].toFixed(1)}" cy="${(top[1] - 36).toFixed(1)}" r="7"/><circle class="pl-dot" cx="${top[0].toFixed(1)}" cy="${(top[1] - 36).toFixed(1)}" r="2.6"/></g></g>`;
  }
  pin =
    doors
      .filter(d => d.f)
      .map(planDoorSVG)
      .join('') + pin;
  for (const d of doors) pts.push(planIso(d.p[0] + d.n[0] * d.L, d.p[1] + d.n[1] * d.L, 0), planIso(d.p[0], d.p[1], 1.1));
  // plusieurs endroits dans ce local : un numéro sur chaque rangée, reliés par un chemin pointillé qui avance
  if (mk.length) {
    mk.sort((a, b) => a[0] - b[0]);
    const P = mk.map(([, t, on]) => [t[0], t[1] - (on ? 0 : 14)]);
    if (P.length > 1) pin = `<polyline class="pl-route" points="${ptsS(P)}"/>` + pin;
    pin += mk
      .filter(m => !m[2])
      .map(
        ([n, t]) =>
          `<g class="pl-mark"><circle cx="${t[0].toFixed(1)}" cy="${(t[1] - 14).toFixed(1)}" r="7"/><text x="${t[0].toFixed(1)}" y="${(t[1] - 14).toFixed(1)}">${n}</text></g>`
      )
      .join('');
  }
  const xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]),
    x0 = Math.min(...xs) - 8,
    y0 = Math.min(...ys) - 8,
    vw = Math.max(...xs) + 8 - x0,
    vh = Math.max(...ys) + 8 - y0;
  // zoom (fiche pièce) : la caméra s'approche de la rangée, sans sortir du local ; dessin rogné au cadre (pas de bord vide)
  let cam = '';
  if (zoom && hp) {
    // départ : tout le local dans le cadre ; arrivée : le rayon en grand, au centre
    const bw = hb[2] - hb[0],
      bh = hb[3] - hb[1],
      z = Math.min(6, Math.max(1, Math.min(vw / (bw * 1.4), vh / (bh * 1.4)))),
      tx = x0 + vw / 2 - z * (hb[0] + bw / 2),
      ty = y0 + vh / 2 - z * (hb[1] + bh / 2);
    cam = `transform-origin:0 0;transform:translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${z.toFixed(2)})`;
  }
  if (opt) opt.res = {g: g + pin, hb};
  // rangée tournée vers le fond : la caméra tournera autour du local en s'approchant (planOrbit)
  const ho2 = cam && rows.find(o => o.R.key === hi),
    yw = ho2 ? planYaw(ho2) : 0,
    orb = yw ? ` data-yaw="${yw}" data-salle="${esc(salleId)}" data-mk="${esc(marks ? JSON.stringify(marks) : '')}"` : '';
  return `<div class="plan-iso ${cls}${cam ? ' pl-zm' : ''}" data-anim="${esc(hi || '')}"${orb}><svg viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${vw.toFixed(0)} ${vh.toFixed(0)}"${yw ? ` data-own="${esc(hi + '|' + yw)}"` : ''} role="img" aria-label="Plan du local ${esc(salleCode(getSalle(salleId)))}">${cam ? `<g class="pl-cam" style="${cam}">${g}${pin}</g>` : g + pin}</svg></div>`;
}
/* ---------- Fiche pièce / emplacement : une case, trois vues (local entier → zoom sur le rayon → rayon dessiné) ----------
   L'état vit en propriété JS (sc._v) : morph() efface les attributs à chaque mise à jour, planAnim() les remet. */
const SCN = ['room', 'zoom', 'rayon'];
const scnCalm = () => !!window._noFilm || matchMedia('(prefers-reduced-motion: reduce)').matches; // _noFilm : pour le test
const scnKeep = sc => {
  sc.dataset.v = sc._v;
  sc.classList.toggle('pv-orb', !!sc.querySelector('.pl-zm svg')?._own);
  sc.classList.toggle('pv-user', !!sc._user);
  sc.classList.toggle('pv-hold', !!sc._hold);
};
const plKeep = p => p.classList.add('go');
/* Rangée tournée vers le fond (armoire tournée de 180°…) : en s'approchant, la caméra tourne autour du local pour
   arriver devant la rangée (demande de Thomas, décembre 2026). Le plan est redessiné à chaque image (planIsoSVG, opt.yaw) ;
   pendant ce temps svg._own = clé : morph() garde ce dessin. to = vers le rayon (true) ou vers le local entier. */
/* Pendant la rotation : au lieu de tout remplacer à chaque image (le navigateur recalculait le style de chaque trait,
   saccades au téléphone), on change seulement les coordonnées des traits existants quand le dessin a la même forme. */
function planPatch(g, html) {
  const t = planPatch.t || (planPatch.t = document.createElementNS('http://www.w3.org/2000/svg', 'g'));
  t.innerHTML = html;
  const a = g.getElementsByTagName('*'),
    b = t.getElementsByTagName('*');
  let same = a.length === b.length;
  for (let i = 0; same && i < a.length; i++)
    same = a[i].tagName === b[i].tagName && a[i].getAttribute('class') === b[i].getAttribute('class');
  if (!same) {
    g.replaceChildren(...t.childNodes);
    return;
  }
  for (let i = 0; i < a.length; i++) {
    for (const at of b[i].attributes) if (a[i].getAttribute(at.name) !== at.value) a[i].setAttribute(at.name, at.value);
    if (!b[i].children.length && a[i].textContent !== b[i].textContent) a[i].textContent = b[i].textContent;
  }
  t.replaceChildren();
}
function planOrbit(sc, to, anim) {
  const p = sc.querySelector('.plan-iso.pl-zm[data-yaw]'),
    svg = p?.querySelector('svg'),
    g = svg?.querySelector('.pl-cam');
  if (!g) return;
  const Y = +p.dataset.yaw,
    from = svg._own ? svg._yv : 0,
    goal = to ? Y : 0;
  cancelAnimationFrame(svg._raf);
  if (from === goal && !anim) return;
  if (!svg._own) {
    svg._g0 = g.innerHTML;
    svg._s0 = g.getAttribute('style');
  }
  svg._own = svg.getAttribute('data-own');
  sc.classList.add('pv-orb');
  const sid = p.dataset.salle,
    hi = p.dataset.anim,
    mk = p.dataset.mk ? JSON.parse(p.dataset.mk) : null,
    vb = svg.viewBox.baseVal,
    cx = vb.x + vb.width / 2,
    cy = vb.y + vb.height / 2,
    ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    frame = (yaw, e, lite) => {
      // le dessin n'est refait que si l'angle a changé (ensuite seul le cadrage bouge) ; allégé pendant le mouvement
      if (svg._fy !== yaw || svg._fl !== lite || !svg._hb) {
        const o = {yaw, lite};
        planIsoSVG(sid, hi, '', true, mk, o);
        if (!o.res?.hb) return;
        planPatch(g, o.res.g);
        svg._hb = o.res.hb;
        svg._fy = yaw;
        svg._fl = lite;
      }
      const hb = svg._hb,
        bw = hb[2] - hb[0],
        bh = hb[3] - hb[1],
        z = Math.min(6, Math.max(1, Math.min(vb.width / (bw * 1.4), vb.height / (bh * 1.4)))),
        s = 1 + (z - 1) * e,
        fx = cx + (hb[0] + bw / 2 - cx) * e,
        fy = cy + (hb[1] + bh / 2 - cy) * e;
      g.setAttribute(
        'style',
        `transform-origin:0 0;transform:translate(${(cx - s * fx).toFixed(1)}px,${(cy - s * fy).toFixed(1)}px) scale(${s.toFixed(3)})`
      );
      // rangées devant : de plus en plus transparentes (opacité posée sur elles seules : rien d'autre à recalculer)
      const gh = (1 - 0.85 * e).toFixed(2);
      for (const r of g.getElementsByClassName('pl-ghost')) if (r.style.opacity !== gh) r.style.opacity = gh;
      svg._yv = yaw;
    },
    done = () => {
      if (goal) return;
      // revenu au local entier : le dessin d'origine, la main rendue au CSS
      g.innerHTML = svg._g0;
      g.setAttribute('style', svg._s0);
      svg._own = null;
      sc.classList.remove('pv-orb');
    };
  svg._hb = null;
  if (!anim) {
    if (goal) frame(goal, 1, false);
    return done();
  }
  const e0 = to ? 0 : 1,
    ms = sc._user ? 1100 : 2000,
    t0 = performance.now();
  frame(from, e0, true); // tout de suite : pas d'image avec l'ancien cadrage
  const step = now => {
    if (!svg.isConnected || svg._own !== svg.getAttribute('data-own')) return;
    const t = Math.min(1, (now - t0) / ms),
      ty = ease(Math.min(1, t / 0.8)), // la caméra tourne d'abord…
      tz = ease(Math.max(0, (t - 0.15) / 0.85)); // …et s'approche en même temps, un peu après
    // angle arrondi au dixième de degré : quand il ne bouge plus, plus rien n'est redessiné ; à la fin, le dessin complet
    frame(Math.round((from + (goal - from) * ty) * 10) / 10, e0 + ((to ? 1 : 0) - e0) * tz, t < 1);
    if (t < 1) svg._raf = requestAnimationFrame(step);
    else done();
  };
  svg._raf = requestAnimationFrame(step);
}
function sceneSet(sc, v, now) {
  const prev = sc._v;
  if (v === 'rayon' && sc._hold) {
    // le rayon caché pendant le plan (voir hlMount) : on le rend au moment où il apparaît
    sc._hold = false;
    sc.classList.remove('pv-hold');
    void sc.offsetWidth;
    const st = sc.querySelector('[data-hairline]');
    if (st?._fgo && !sc._user) {
      clearTimeout(st._ft);
      st._ft = setTimeout(() => st._fgo?.(), st._fd || 900);
    }
  }
  sc._v = v;
  sc._keep = scnKeep;
  if (now) sc.classList.add('pv-now');
  sc.dataset.v = v;
  sc.classList.toggle('pv-user', !!sc._user);
  if (v === 'rayon' && sc._user) sc.querySelector('[data-hairline]')?._fgo?.();
  if (now) {
    void sc.offsetWidth;
    sc.classList.remove('pv-now');
  }
  if (prev !== v && sc.querySelector('.pl-zm[data-yaw]'))
    planOrbit(sc, v !== 'room', !now && !scnCalm() && (prev === 'room' || v === 'room') && prev !== 'rayon' && v !== 'rayon');
}
function sceneStop(sc) {
  for (const t of sc._tm || []) clearTimeout(t);
  sc._tm = [];
}
/** Le film de départ, lent pour qu'on voie où c'est : le local (l'épingle tombe), zoom, puis le rayon. */
const SCN_IO =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        es => {
          for (const e of es)
            if (e.isIntersecting && e.target._pend) {
              SCN_IO.unobserve(e.target);
              scnWhenStill(e.target);
            }
        },
        {threshold: 0.45}
      )
    : null;
let scnTouch = false;
/** Le film ne démarre que doigt levé (sinon on le joue pendant un défilement). */
function scnWhenStill(sc) {
  if (!sc.isConnected) return;
  if (scnTouch) return setTimeout(() => scnWhenStill(sc), 200);
  sc._pend = false;
  scenePlay(sc, true);
}
/** Fin du film tout de suite (le rayon, le tiroir sorti), sans transition. */
function sceneEnd(sc) {
  sceneStop(sc);
  sc._pend = false;
  SCN_IO?.unobserve(sc);
  sc._user = true;
  sceneSet(sc, 'rayon', true);
  sc.querySelector('[data-hairline]')?._fgo?.();
}
document.addEventListener('touchstart', () => (scnTouch = true), {passive: true, capture: true});
document.addEventListener('touchend', e => e.touches.length || (scnTouch = false), {passive: true, capture: true});
document.addEventListener('touchcancel', () => (scnTouch = false), {passive: true, capture: true});
function scenePlay(sc, now) {
  // pas visible (plus bas dans la page) : on attend qu'elle arrive à l'écran
  if (!now && SCN_IO && !scnCalm()) {
    const r = sc.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight * 0.8 || scnTouch) {
      sceneStop(sc);
      sc._pend = true;
      sc._user = false;
      sceneSet(sc, 'room', true);
      SCN_IO.observe(sc);
      return;
    }
  }
  sceneStop(sc);
  sc._user = false;
  const p = sc.querySelector('.plan-iso');
  if (scnCalm()) {
    p.classList.add('go');
    p._keep = plKeep;
    return sceneSet(sc, 'rayon', true);
  }
  if (sc._travel) {
    // autre endroit de la même pièce : on recule jusqu'au local (en douceur), puis on va sur le nouveau rayon
    sc._travel = false;
    sceneSet(sc, 'room');
    p.classList.remove('go');
    void p.offsetWidth;
    p.classList.add('go');
    p._keep = plKeep;
    sc._tm = [setTimeout(() => sceneSet(sc, 'zoom'), 1000), setTimeout(() => sceneSet(sc, 'rayon'), 3000)];
    return;
  }
  sceneSet(sc, 'room', true);
  p.classList.remove('go');
  p._keep = null;
  /* on laisse la page finir de s'afficher (fiche, dessin, journal) avant de lancer le film : sinon le début saccade */
  sc._tm = [
    setTimeout(() => {
      requestAnimationFrame(() => {
        if (!sc.isConnected || sc._user || sc._v !== 'room') return;
        p.classList.add('go');
        p._keep = plKeep;
        sc._tm.push(
          // le zoom part quand l'épingle est posée et la rangée allumée (avant, tout démarrait en même temps : saccade sur iPhone)
          setTimeout(() => sceneSet(sc, 'zoom'), 1450),
          setTimeout(() => sceneSet(sc, 'rayon'), 3900)
        );
      });
    }, 280)
  ];
}
/** Un cran vers le rayon (+1) ou vers le local entier (−1) : molette, deux doigts, bouton. */
function sceneStep(sc, d) {
  const i = SCN.indexOf(sc._v || 'rayon'),
    j = Math.max(0, Math.min(2, i + d));
  if (i === j) return false;
  sceneStop(sc);
  sc._user = true;
  sceneSet(sc, SCN[j], scnCalm());
  return true;
}
/** Rejoue l'animation (épingle qui tombe, rangée qui s'allume) quand le plan montre une autre rangée. */
function planAnim() {
  for (const el of $$('.plan-iso')) {
    if (el.classList.contains('ph-iso')) continue; // petits plans de l'accueil des pièces : immobiles
    const sc = el.closest('.pv-scene');
    if (sc && !el.querySelector('svg')?._own) sc.classList.remove('pv-orb'); // dessin tourné remplacé par morph()
    if (el._played === el.dataset.anim) {
      // propriété JS : morph() ne l'efface pas (un attribut serait retiré à chaque mise à jour)
      if (sc?._v && sc.dataset.v !== sc._v) sceneSet(sc, sc._v, true);
      continue;
    }
    el._played = el.dataset.anim;
    if (sc) {
      scenePlay(sc);
      continue;
    }
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go');
    el._keep = plKeep;
  }
}

/* ---------- Options › Plan des locaux : vue de dessus, glisser pour placer, tourner par 15° ou 90° ---------- */
/** Une porte vue de dessus (Options › Plan des locaux) : le mur ouvert, le battant et l'arc d'ouverture. */
function peDoor(d) {
  const A = [d.p[0] - (d.u[0] * d.L) / 2, d.p[1] - (d.u[1] * d.L) / 2],
    B = [d.p[0] + (d.u[0] * d.L) / 2, d.p[1] + (d.u[1] * d.L) / 2],
    f = q => q.map(v => v.toFixed(2)).join(','),
    hn = 0.3; // point à saisir : un peu dans le local
  let g = '';
  for (const q of planLeaves(d)) {
    const arc = [],
      T = plLeafAt(q, Math.PI / 2);
    for (let i = 0; i <= 10; i++) arc.push(plLeafAt(q, (Math.PI / 2) * (i / 10)));
    g += `<polyline class="pe-arc" points="${arc.map(f).join(' ')}"/><line class="pe-leaf" x1="${q.H[0].toFixed(2)}" y1="${q.H[1].toFixed(2)}" x2="${T[0].toFixed(2)}" y2="${T[1].toFixed(2)}"/>`;
  }
  return `<circle class="pe-dhit" cx="${d.p[0] + d.n[0] * hn}" cy="${d.p[1] + d.n[1] * hn}" r="0.55"/><line class="pe-gap" x1="${A[0].toFixed(2)}" y1="${A[1].toFixed(2)}" x2="${B[0].toFixed(2)}" y2="${B[1].toFixed(2)}"/>${g}`;
}
const PE_MUR = {b: 'mur de devant', t: 'mur du fond', l: 'mur de gauche', r: 'mur de droite'};
/** Ce qu'on garde d'une porte : mur, place, largeur, charnière (h), ouverture (o), double (d). */
const planDoorKeep = ({m, t, L, h, o, d}) => ({
  m,
  t: +(+t).toFixed(2),
  L: +(+L || PL_DW).toFixed(2),
  ...(h && !d ? {h: 1} : {}),
  ...(o === 'x' ? {o: 'x'} : {}),
  ...(d ? {d: 1} : {})
});
/** Enregistre les portes d'un local. */
function planDoorsPut(salleId, doors) {
  const L = planLayout(salleId);
  tx(() => {
    const cur = db.reglages.plans?.[salleId] || {};
    db.reglages.plans = {
      ...(db.reglages.plans || {}),
      [salleId]: {w: L.w, h: L.h, ...cur, doors: doors.map(planDoorKeep)}
    };
  });
}
/* ---------- Taille, forme et portes d'un local d'après les plans d'architecte (collection « carte », chargée par gpsLoad ;
   les plans ne vont jamais dans le dépôt). Le plan est tourné par quarts de tour pour garder le sens du réglage existant. ---------- */
const plPairs = P => P.reduce((o, v, i) => (i % 2 ? o[o.length - 1].push(v / 10) : o.push([v / 10]), o), []);
function plInPoly(q, x, y) {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
  return c;
}
const plArea = q => Math.abs(q.reduce((t, p, i) => t + p[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * p[1], 0)) / 2;
function plSegDist(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy);
}
/** Le local tel que dessiné par l'architecte : contour (m) et portes [charnière, bout, sens d'ouverture]. */
function planDwgRaw(code) {
  const F = typeof GPS !== 'undefined' && GPS.f ? GPS.f[String(code).split('.')[0]] : null,
    r = F?.rooms?.find(x => x.n === code);
  if (!r || !(r.w >= 1.5 && r.h >= 1.5)) return null;
  const all = (F.rm || []).map(plPairs).filter(q => q.length > 2 && plInPoly(q, r.x, r.y));
  all.sort((a, b) => plArea(a) - plArea(b));
  const poly = all[0] || [
    [r.x - r.w / 2, r.y - r.h / 2],
    [r.x + r.w / 2, r.y - r.h / 2],
    [r.x + r.w / 2, r.y + r.h / 2],
    [r.x - r.w / 2, r.y + r.h / 2]
  ];
  const dr = (F.dr || [])
    .map(([x1, y1, x2, y2, sd]) => {
      const a = [x1 / 10, y1 / 10],
        b = [x2 / 10, y2 / 10],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      return {a, b, n: [u[1] * sd, -u[0] * sd]};
    })
    .filter(q => {
      // sur le contour du local (le contour fait souvent un creux à l'endroit où le battant s'ouvre : 1 m de marge)
      const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2],
        xs = poly.map(p => p[0]),
        ys = poly.map(p => p[1]);
      return (
        m[0] > Math.min(...xs) - 0.5 &&
        m[0] < Math.max(...xs) + 0.5 &&
        m[1] > Math.min(...ys) - 0.5 &&
        m[1] < Math.max(...ys) + 0.5 &&
        poly.some((p, i) => plSegDist(m, p, poly[(i + 1) % poly.length]) < 1)
      );
    });
  return {poly, dr};
}
/** Le local tourné de k quarts de tour (sens des aiguilles d'une montre, vu de dessus) : taille, coins en moins, portes. */
function planDwgTurn(raw, k) {
  let x0 = Math.min(...raw.poly.map(p => p[0])),
    y0 = Math.min(...raw.poly.map(p => p[1])),
    W = Math.max(...raw.poly.map(p => p[0])) - x0,
    H = Math.max(...raw.poly.map(p => p[1])) - y0,
    P = q => [q[0] - x0, q[1] - y0],
    poly = raw.poly.map(P),
    dr = raw.dr.map(q => ({a: P(q.a), b: P(q.b), n: q.n}));
  for (let i = 0; i < k; i++) {
    const R = q => [H - q[1], q[0]],
      V = v => [-v[1], v[0]];
    poly = poly.map(R);
    dr = dr.map(q => ({a: R(q.a), b: R(q.b), n: V(q.n)}));
    [W, H] = [H, W];
  }
  // portes : mur le plus proche, place le long du mur, charnière, sens d'ouverture
  const IN = {t: [0, 1], b: [0, -1], l: [1, 0], r: [-1, 0]};
  let doors = dr.map(q => {
    const hz = Math.abs(q.b[0] - q.a[0]) >= Math.abs(q.b[1] - q.a[1]),
      M = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2],
      m = hz ? (M[1] < H / 2 ? 't' : 'b') : M[0] < W / 2 ? 'l' : 'r',
      at = p => (hz ? p[0] : p[1]),
      o = q.n[0] * IN[m][0] + q.n[1] * IN[m][1] < 0 ? 'x' : '';
    return {
      m,
      t: at(M),
      L: Math.abs(at(q.b) - at(q.a)),
      h: at(q.a) > at(q.b) ? 1 : 0,
      o,
      ha: at(q.a),
      fb: at(q.b),
      off: hz ? Math.min(M[1], H - M[1]) : Math.min(M[0], W - M[0])
    };
  });
  doors = doors.filter(d => d.off < 0.9 && d.L >= 0.5);
  // deux battants qui se rejoignent = une double porte
  const out = [];
  for (const d of doors) {
    const e = out.find(x => !x.d && x.m === d.m && Math.abs(x.fb - d.fb) < 0.3 && x.h !== d.h && x.o === d.o);
    if (e) Object.assign(e, {d: 1, h: 0, t: (e.ha + d.ha) / 2, L: Math.abs(e.ha - d.ha)});
    else if (!out.some(x => x.m === d.m && Math.abs(x.t - d.t) < 0.4)) out.push({...d});
  }
  // coins en moins : le plus grand rectangle vide (pas de sol) dans chaque coin, 1 m au moins de chaque côté
  const g = 0.1,
    nx = Math.floor(W / g),
    ny = Math.floor(H / g),
    cuts = [];
  for (const c of ['tl', 'tr', 'bl', 'br']) {
    const fx = i => (c[1] === 'l' ? (i + 0.5) * g : W - (i + 0.5) * g),
      fy = j => (c[0] === 't' ? (j + 0.5) * g : H - (j + 0.5) * g),
      col = [];
    for (let i = 0; i < nx; i++) {
      let j = 0;
      while (j < ny && !plInPoly(poly, fx(i), fy(j))) j++;
      col.push(j);
      if (!j) break;
    }
    let best = null,
      mh = 1e9;
    for (let i = 0; i < col.length; i++) {
      mh = Math.min(mh, col[i]);
      const cw = (i + 1) * g,
        ch = mh * g;
      if (cw >= 1 && ch >= 1 && cw <= W - 0.5 && ch <= H - 0.5 && cw * ch >= 1.5 && (!best || cw * ch > best.w * best.h))
        best = {c, w: cw, h: ch};
    }
    if (best) cuts.push(best);
  }
  const r2 = v => +v.toFixed(2);
  return {
    w: r2(W),
    h: r2(H),
    cuts: cuts.map(x => ({c: x.c, w: r2(Math.min(x.w, W - 1)), h: r2(Math.min(x.h, H - 1))})),
    doors: out.map(({m, t, L, h, o, d}) => planDoorKeep({m, t, L, h, o, d}))
  };
}
/** Le meilleur sens : celui du réglage existant (largeur / profondeur, puis portes au même endroit), sinon la porte devant. */
function planDwg(salleId) {
  const s = get('salles', salleId),
    raw = s && planDwgRaw(salleCode(s));
  if (!raw) return null;
  const cur = db.reglages.plans?.[salleId],
    L0 = cur ? planLayout(salleId) : null,
    D0 = cur?.doors?.length ? planDoors(salleId, L0.w, L0.h) : [];
  let best = null;
  for (let k = 0; k < 4; k++) {
    const T = planDwgTurn(raw, k);
    let sc = 0;
    if (L0) {
      const a = L0.w / L0.h,
        b = T.w / T.h;
      if ((a > 1.15 && b < 1 / 1.15) || (a < 1 / 1.15 && b > 1.15)) sc += 100;
      const pos = (d, w, h) => {
        const g = planDoorGeo(d.m, d.t, w, h).p;
        return [g[0] / w, g[1] / h];
      };
      for (const d of D0) {
        const p = pos(d, L0.w, L0.h);
        sc += Math.min(2, ...T.doors.map(e => Math.hypot(...pos(e, T.w, T.h).map((v, i) => v - p[i]))));
      }
    }
    if (!D0.length) {
      const big = [...T.doors].sort((a, b) => b.L - a.L)[0];
      sc += big && big.m !== 'b' ? 1 : 0;
    }
    if (!best || sc < best.sc - 1e-6) best = {...T, sc};
  }
  return best;
}
/** Applique le plan d'architecte à un local : taille, coins, portes ; les rangées déjà placées suivent (mise à l'échelle). */
function planDwgPut(salleId, T) {
  const L0 = planLayout(salleId),
    // petite correction : les rangées suivent à l'échelle ; local bien plus grand ou plus petit : elles gardent leur place en mètres
    near = v => v > 0.7 && v < 1.4,
    sx = near(T.w / L0.w) && near(T.h / L0.h) ? T.w / L0.w : 1,
    sy = sx === 1 ? 1 : T.h / L0.h,
    K = Object.fromEntries(T.cuts.map(x => [x.c, {w: x.w, h: x.h}]));
  const cur = db.reglages.plans?.[salleId] || {},
    p = {};
  for (const o of L0.rows) {
    const q = cur.p?.[o.R.key];
    if (!q) continue;
    const b0 = planBox({...o, a: q.a || 0}, 0, 0),
      x = Math.min(Math.max(q.x * sx, -b0[0]), T.w - b0[2]),
      y = Math.min(Math.max(q.y * sy, -b0[1]), T.h - b0[3]),
      [px, py] = planOut({...o, a: q.a || 0}, x, y, {w: T.w, h: T.h, cuts: K});
    p[o.R.key] = {...q, x: px, y: py};
  }
  // portes pas dessinées sur le plan (sous-sols) : on garde celles déjà placées, à l'échelle
  const D0 = (cur.doors || []).map(d => planDoorKeep({...d, t: d.t * (d.m === 'l' || d.m === 'r' ? T.h / L0.h : T.w / L0.w)})),
    v = {...cur, w: T.w, h: T.h, doors: T.doors.length ? T.doors : D0, cuts: T.cuts, dwg: todayISO()};
  if (!v.doors.length) delete v.doors;
  if (cur.p) v.p = {...cur.p, ...p};
  if (!T.cuts.length) delete v.cuts;
  db.reglages.plans = {...(db.reglages.plans || {}), [salleId]: v};
}
/** Options › Plan des locaux › « Plans d'architecte » : chaque local du magasin, sa taille actuelle et celle du plan ; on coche, on reprend. */
async function planDwgDialog() {
  if (niveau() < 1) return;
  if (typeof gpsLoad === 'function' && !GPS.f) await gpsLoad();
  const ss = planSalles(),
    rows = ss.map(s => {
      const T = planDwg(s.id),
        c = db.reglages.plans?.[s.id],
        L = c ? planLayout(s.id) : null;
      return {s, T, L, c};
    }),
    f = v =>
      (+v)
        .toFixed(2)
        .replace(/\.?0+$/, '')
        .replace('.', ','),
    m = s =>
      s.T
        ? `${f(s.T.w)} × ${f(s.T.h)} m · ${s.T.doors.length ? `${s.T.doors.length} ${plural(s.T.doors.length, 'porte', 'portes')}${s.T.doors.some(d => d.d) ? ' (dont double)' : ''}` : 'portes pas dessinées'}${s.T.cuts.length ? ' · pas rectangulaire' : ''}`
        : 'pas sur les plans';
  if (!rows.some(r => r.T)) {
    toast(GPS.err ? 'Plans d’architecte pas disponibles : ' + GPS.err : 'Aucun local du magasin sur les plans d’architecte', 'bad');
    return;
  }
  dialog({
    title: 'Plans d’architecte',
    wide: true,
    saveLabel: 'Reprendre',
    body: `<p class="hint">Taille, forme et portes de chaque local, lues sur les plans d’architecte. Les rangées déjà placées gardent leur place, à l’échelle. On peut tout retoucher ensuite</p>
      <div class="dwg-l">${rows
        .map(
          r =>
            `<label class="dwg-r${r.T ? '' : ' off'}"><input type="checkbox" name="dwg" value="${r.s.id}" ${r.T ? '' : 'disabled'} ${r.T && !/^E1\.14$/.test(salleCode(r.s)) && !r.c?.dwg ? 'checked' : ''}><b>${esc(salleCode(r.s))}</b><span class="muted">${r.L ? `${f(r.L.w)} × ${f(r.L.h)} m` : 'pas encore réglé'}</span><span>${m(r)}</span></label>`
        )
        .join('')}</div>`,
    onSave: fm => {
      const ids = [...fm.querySelectorAll('input[name=dwg]:checked')].map(x => x.value),
        todo = rows.filter(r => r.T && ids.includes(r.s.id));
      if (!todo.length) throw new Error('Cochez au moins un local');
      tx(() => todo.forEach(r => planDwgPut(r.s.id, r.T)));
      render();
      toast(`${todo.length} ${plural(todo.length, 'local repris', 'locaux repris')} des plans d’architecte`, '', true);
    }
  });
}
function planSalles() {
  const ids = new Set(etgAllRows().map(R => R.salleId));
  return db.salles.filter(s => live(s) && ids.has(s.id)).sort((a, b) => coll.compare(salleCode(a), salleCode(b)));
}
OPT.plans = () => {
  const ss = planSalles();
  if (!ss.length)
    return `<section class="opt-sec"><div class="head"><h2>Plan des locaux</h2></div><div class="pad">${empty('Aucune rangée', '<p>Les emplacements forment des rangées, qui se placent ici</p>')}</div></section>`;
  const s = ss.find(x => x.id === S.planSalle) || ss[0],
    {rows, w, h, cuts} = planLayout(s.id),
    edit = niveau() >= 1,
    csel = /^cut:(tl|tr|bl|br)$/.test(S.planSel || '') ? S.planSel.slice(4) : '',
    sel = rows.find(o => o.R.key === S.planSel),
    doors = planDoors(s.id, w, h),
    dsel = /^door:\d+$/.test(S.planSel || '') ? +S.planSel.slice(5) : -1,
    door = doors[dsel],
    // une porte qui ouvre vers l'extérieur : de la place autour du local pour son battant
    pm = Math.max(0.3, ...doors.filter(d => d.o === 'x').map(d => (d.d ? d.L / 2 : d.L) + 0.15));
  const items = ss.map(x => ({
    act: 'plan-salle',
    data: {id: x.id},
    l: `${esc(salleCode(x))} <span class="muted">${esc(x.nom || '')}</span>`,
    on: x === s
  }));
  const grid = planGridSegs(w, h, cuts).map(([a, b, c, d]) => `<line class="pe-grid" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`);
  /* coins : un petit carré pointillé dans chaque coin entier (clic = l'enlever) ; un coin enlevé a son point à glisser */
  const corners = edit
    ? Object.keys(PL_CN)
        .map(c => {
          const k = cuts[c],
            X = c[1] === 'l' ? 0 : w,
            Y = c[0] === 't' ? 0 : h,
            sx = c[1] === 'l' ? 1 : -1,
            sy = c[0] === 't' ? 1 : -1;
          if (k)
            return `<g class="pe-cut${c === csel ? ' on' : ''}" data-cut="${c}"><circle class="pe-dhit" cx="${X + sx * k.w}" cy="${Y + sy * k.h}" r="0.45"/><circle class="pe-knob" cx="${X + sx * k.w}" cy="${Y + sy * k.h}" r="0.16"/></g>`;
          return `<g class="pe-corner" data-act="plan-cut" data-id="${s.id}" data-c="${c}" role="button" aria-label="${PL_CN[c]} : l’enlever"><title>${PL_CN[c]} : l’enlever</title><rect x="${Math.min(X, X + sx * 0.6)}" y="${Math.min(Y, Y + sy * 0.6)}" width="0.6" height="0.6"/></g>`;
        })
        .join('')
    : '';
  const rects = rows
    .map(
      o => `<g class="pe-row${o === sel ? ' on' : ''}${o.R.arm ? ' arm' : ''}" data-pk="${esc(o.R.key)}" transform="translate(${o.x.toFixed(2)} ${o.y.toFixed(2)}) rotate(${o.a})">
      <rect x="${-o.L / 2}" y="${-o.D / 2}" width="${o.L}" height="${o.D}" rx="0.06"/>${o.R.units
        .slice(1)
        .map((u, k) => `<line x1="${-o.L / 2 + o.cuts[k]}" y1="${-o.D / 2}" x2="${-o.L / 2 + o.cuts[k]}" y2="${o.D / 2}"/>`)
        .join(
          ''
        )}<line class="pe-front" x1="${-o.L / 2 + 0.08}" y1="${o.D / 2}" x2="${o.L / 2 - 0.08}" y2="${o.D / 2}"/><text class="pe-av" x="0" y="${o.D / 2 + 0.24}"${((o.a % 360) + 360) % 360 > 90 && ((o.a % 360) + 360) % 360 < 270 ? ` transform="rotate(180 0 ${o.D / 2 + 0.24})"` : ''} style="font-size:.2px">avant</text></g><text class="pe-lbl" data-lk="${esc(o.R.key)}" x="${o.x.toFixed(2)}" y="${o.y.toFixed(2)}" style="font-size:.3px">${esc(planLbl(o.R))}</text>`
    )
    .join('');
  const dsvg = doors.map((d, i) => `<g class="pe-door${i === dsel ? ' on' : ''}" data-door="${i}">${peDoor(d)}</g>`).join('');
  const ck = cuts[csel];
  const tools = ck
    ? `<div class="pe-sel"><b>${PL_CN[csel]} en moins</b>
        <label class="pe-size">Largeur<input type="number" min="0.25" step="0.05" value="${+ck.w.toFixed(2)}" data-change="plan-cut" data-f="w" data-c="${csel}" data-id="${s.id}"> m</label>
        <label class="pe-size">Profondeur<input type="number" min="0.25" step="0.05" value="${+ck.h.toFixed(2)}" data-change="plan-cut" data-f="h" data-c="${csel}" data-id="${s.id}"> m</label>
        <span class="pe-btns"><button class="btn small" data-act="plan-cut-del" data-id="${s.id}" data-c="${csel}">${icon('repeat')}Remettre le coin</button></span></div>`
    : door
      ? `<div class="pe-sel"><b>${door.d ? 'Double porte' : 'Porte'} ${dsel + 1}</b><span class="muted">${PE_MUR[door.m]} · ${door.o === 'x' ? 'ouvre vers l’extérieur' : 'ouvre vers l’intérieur'}</span>
        ${
          edit
            ? `<label class="pe-size">Largeur<input type="number" min="0.6" max="6" step="0.05" value="${+door.L.toFixed(2)}" data-change="plan-door-w" data-id="${s.id}" data-i="${dsel}"> m</label>
        <span class="pe-btns">${door.d ? '' : `<button class="btn small" data-act="plan-door-set" data-id="${s.id}" data-i="${dsel}" data-k="h">${icon('repeat')}Charnière de l’autre côté</button>`}<button class="btn small" data-act="plan-door-set" data-id="${s.id}" data-i="${dsel}" data-k="o">${door.o === 'x' ? 'Ouvre vers l’intérieur' : 'Ouvre vers l’extérieur'}</button><button class="btn small" data-act="plan-door-set" data-id="${s.id}" data-i="${dsel}" data-k="d">${door.d ? 'Porte simple' : 'Double porte'}</button>${doors.length > 1 ? `<button class="btn small" data-act="plan-door-del" data-id="${s.id}" data-i="${dsel}">${icon('trash')}Enlever la porte</button>` : ''}</span>`
            : ''
        }</div>`
      : sel
        ? `<div class="pe-sel"><b>${esc(etgName(sel.R))}</b><span class="muted">${sel.R.units.length} ${plural(sel.R.units.length, 'étagère', 'étagères')} · ${Math.round(((sel.a % 360) + 360) % 360)}°</span>
        <span class="pe-btns"><button class="btn small" data-act="plan-rot" data-d="-90" ${edit ? '' : 'disabled'}>↺ 90°</button><button class="btn small" data-act="plan-rot" data-d="-15" ${edit ? '' : 'disabled'}>↺ 15°</button><button class="btn small" data-act="plan-rot" data-d="15" ${edit ? '' : 'disabled'}>↻ 15°</button><button class="btn small" data-act="plan-rot" data-d="90" ${edit ? '' : 'disabled'}>↻ 90°</button></span></div>`
        : `<p class="hint pe-sel">${edit ? 'Cliquez une rangée pour la tourner ; glissez une rangée ou une porte pour la déplacer' : 'Seuls les responsables peuvent modifier'}</p>`;
  return `<section class="opt-sec"><div class="head"><h2>Plan des locaux</h2></div>
    <div class="pad"><p class="hint">Placez les rangées et les armoires à peu près comme dans le local : il n'y a pas besoin d'être exact. Le plan sert ensuite à montrer où se trouve une pièce. Le trait vert marque l’avant (le côté où l’on prend les pièces) : tournez de 180° pour l’inverser. Il manque un coin au local ? Cliquez le petit carré pointillé dans ce coin, puis glissez le point vert pour régler sa taille</p></div>
    <div class="pe-bar"><div class="fbar">${fmenu('Local', esc(salleCode(s)), items)}</div>
      <label class="pe-size">Largeur<input type="number" min="3" max="80" step="0.01" value="${w}" data-change="plan-size" data-f="w" data-id="${s.id}" ${edit ? '' : 'disabled'}> m</label>
      <label class="pe-size">Profondeur<input type="number" min="3" max="80" step="0.01" value="${h}" data-change="plan-size" data-f="h" data-id="${s.id}" ${edit ? '' : 'disabled'}> m</label>
      ${edit ? `<button class="btn small" data-act="plan-auto" data-id="${s.id}">${icon('repeat')}Ranger tout seul</button><button class="btn small" data-act="plan-door-add" data-id="${s.id}">${icon('plus')}Une porte</button><button class="btn small" data-act="plan-dwg" data-id="${s.id}">${icon('gps')}Plans d’architecte</button>` : ''}</div>
    <div class="pe-g"><div class="pe-ed"><svg class="pe-svg${edit ? ' can' : ''}" ${edit ? 'tabindex="0"' : ''} data-salle="${s.id}" viewBox="${-pm} ${-pm} ${w + 2 * pm} ${h + 2 * pm}" role="img" aria-label="Plan vu de dessus"><polygon class="pe-room" points="${planPoly(
      w,
      h,
      cuts
    )
      .map(q => q.join(','))
      .join(' ')}"/>${grid.join('')}${rects}${dsvg}${corners}</svg>${tools}</div>
    <div class="pe-v"><p class="pe-vt">Ce que tout le monde voit</p>${planIsoSVG(s.id, sel ? sel.R.key : '')}</div></div></section>`;
};
/** Enregistre la place d'une rangée (toutes les places du local sont figées au premier réglage). */
function planPut(salleId, key, v) {
  const L = planLayout(salleId);
  tx(() => {
    const cur = db.reglages.plans?.[salleId] || {},
      p = {...(cur.p || {})};
    for (const o of L.rows) if (!p[o.R.key]) p[o.R.key] = {x: +o.x.toFixed(2), y: +o.y.toFixed(2), a: o.a};
    p[key] = {...p[key], ...v};
    db.reglages.plans = {...(db.reglages.plans || {}), [salleId]: {w: cur.w || L.w, h: cur.h || L.h, ...cur, p}};
  });
}
/* Glisser une rangée sur la vue de dessus : pas de 25 cm, toujours dans le local, et « d'équerre » :
   ses bords se collent aux murs et aux bords des autres rangées quand ils sont à moins de 20 cm (traits d'aide). */
const planBox = (o, x = o.x, y = o.y) => {
  const c = planCorners({...o, x, y});
  return [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))];
};
/** Place proposée pour (x, y) : bloquée dans le local, collée aux murs et aux autres rangées. Renvoie aussi les traits d'aide. */
function planSnap(o, x, y, L) {
  x = Math.round(x * 4) / 4;
  y = Math.round(y * 4) / 4;
  const b0 = planBox(o, 0, 0),
    others = L.rows.filter(r => r.R.key !== o.R.key).map(r => planBox(r)),
    xs = [0, L.w, ...others.flatMap(b => [b[0], b[2]])],
    ys = [0, L.h, ...others.flatMap(b => [b[1], b[3]])],
    guides = [];
  const near = (vals, edges) => {
    let best = null;
    for (const e of edges)
      for (const v of vals) if (Math.abs(v - e.at) < 0.2 && (!best || Math.abs(v - e.at) < Math.abs(best.d))) best = {d: v - e.at, v};
    return best;
  };
  const sx = near(xs, [{at: x + b0[0]}, {at: x + b0[2]}]),
    sy = near(ys, [{at: y + b0[1]}, {at: y + b0[3]}]);
  if (sx) {
    x += sx.d;
    guides.push(['v', sx.v]);
  }
  if (sy) {
    y += sy.d;
    guides.push(['h', sy.v]);
  }
  // toujours entièrement dans le local
  x = Math.min(Math.max(x, -b0[0]), L.w - b0[2]);
  y = Math.min(Math.max(y, -b0[1]), L.h - b0[3]);
  [x, y] = planOut(o, x, y, L);
  return {x, y, guides};
}
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.pe-svg.can [data-pk]');
  if (!g || e.button > 0) return;
  const svg = g.ownerSVGElement,
    sid = svg.dataset.salle,
    key = g.dataset.pk,
    lbl = svg.querySelector(`[data-lk="${CSS.escape(key)}"]`),
    m = svg.getScreenCTM().inverse(),
    at = ev => {
      const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
      return [p.x, p.y];
    };
  const L = planLayout(sid),
    o = L.rows.find(r => r.R.key === key);
  if (!o) return;
  e.preventDefault();
  const [sx, sy] = at(e),
    x0 = e.clientX,
    y0 = e.clientY;
  let pos = {x: o.x, y: o.y},
    moved = false;
  g.setPointerCapture?.(e.pointerId);
  const gl = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g'));
  gl.setAttribute('class', 'pe-guides');
  const place = p => {
    g.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${o.a})`);
    lbl?.setAttribute('x', p.x);
    lbl?.setAttribute('y', p.y);
  };
  const move = ev => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return; // un simple clic ne déplace rien
    if (!moved) {
      moved = true;
      svg.classList.add('dragging');
      g.classList.add('drag');
    }
    const [x, y] = at(ev);
    pos = planSnap(o, o.x + x - sx, o.y + y - sy, L);
    place(pos);
    gl.innerHTML = pos.guides
      .map(([k, v]) =>
        k === 'v' ? `<line x1="${v}" y1="-0.3" x2="${v}" y2="${L.h + 0.3}"/>` : `<line x1="-0.3" y1="${v}" x2="${L.w + 0.3}" y2="${v}"/>`
      )
      .join('');
  };
  const end = ev => {
    g.removeEventListener('pointermove', move);
    g.removeEventListener('pointerup', end);
    g.removeEventListener('pointercancel', end);
    gl.remove();
    svg.classList.remove('dragging');
    g.classList.remove('drag');
    S.planSel = key;
    if (ev.type === 'pointercancel')
      place(o); // geste interrompu : la rangée revient à sa place
    else if (moved && (pos.x !== o.x || pos.y !== o.y)) planPut(sid, key, {x: pos.x, y: pos.y});
    render();
  };
  g.addEventListener('pointermove', move);
  g.addEventListener('pointerup', end);
  g.addEventListener('pointercancel', end);
});
/* Glisser une porte : elle suit le mur le plus proche du pointeur, par pas de 25 cm */
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.pe-svg.can [data-door]');
  if (!g || e.button > 0) return;
  const svg = g.ownerSVGElement,
    sid = svg.dataset.salle,
    i = +g.dataset.door,
    m = svg.getScreenCTM().inverse(),
    {w, h, cuts} = planLayout(sid),
    all = planDoors(sid, w, h),
    x0 = e.clientX,
    y0 = e.clientY;
  e.preventDefault();
  let cur = all[i],
    moved = false;
  g.setPointerCapture?.(e.pointerId);
  const move = ev => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
    moved = true;
    g.classList.add('drag');
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m),
      dist = {t: p.y, b: h - p.y, l: p.x, r: w - p.x},
      mw = Object.keys(dist).sort((a, b) => dist[a] - dist[b])[0],
      [ra, rb] = planWallRange(mw, w, h, cuts),
      t = Math.min(Math.max(Math.round((mw === 'l' || mw === 'r' ? p.y : p.x) * 4) / 4, ra + cur.L / 2), rb - cur.L / 2);
    cur = {...cur, m: mw, t, ...planDoorGeo(mw, t, w, h)};
    g.innerHTML = peDoor(cur);
  };
  const end = ev => {
    g.removeEventListener('pointermove', move);
    g.removeEventListener('pointerup', end);
    g.removeEventListener('pointercancel', end);
    S.planSel = 'door:' + i;
    if (moved && ev.type !== 'pointercancel')
      planDoorsPut(
        sid,
        all.map((d, k) => (k === i ? cur : d))
      );
    render();
  };
  g.addEventListener('pointermove', move);
  g.addEventListener('pointerup', end);
  g.addEventListener('pointercancel', end);
});
/* Au clavier : flèches = 25 cm (Maj : 1 m), R = tourner de 90° */
document.addEventListener('keydown', e => {
  const svg = e.target.closest?.('.pe-svg.can');
  if (!svg || !S.planSel) return;
  const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
  if (!d && e.key.toLowerCase() !== 'r') return;
  const L = planLayout(svg.dataset.salle),
    o = L.rows.find(r => r.R.key === S.planSel);
  if (!o) return;
  e.preventDefault();
  if (!d) planPut(svg.dataset.salle, o.R.key, {a: (o.a + 90) % 360});
  else {
    const st = e.shiftKey ? 1 : 0.25,
      x = Math.min(Math.max(o.x + d[0] * st, -planBox(o, 0, 0)[0]), L.w - planBox(o, 0, 0)[2]),
      y = Math.min(Math.max(o.y + d[1] * st, -planBox(o, 0, 0)[1]), L.h - planBox(o, 0, 0)[3]),
      [px, py] = planOut(o, x, y, L);
    planPut(svg.dataset.salle, o.R.key, {x: px, y: py});
  }
  render();
  $('.pe-svg.can')?.focus();
});
/* Sélection au clic, même pour qui ne peut pas modifier */
document.addEventListener('click', e => {
  const g = e.target.closest?.('.pe-svg:not(.can) [data-pk]');
  if (!g) return;
  S.planSel = g.dataset.pk;
  render();
});
Object.assign(ACT, {
  // fiche pièce au téléphone : rayon en petit à droite ⇄ en grand (réglage du compte)
  'pv-big': (d, el) => {
    const sec = el.closest('.pv-etg'),
      big = !pref('pvBig', false);
    setPref('pvBig', big);
    if (sec) sec.classList.toggle('pv-small', !big);
    fillDetail();
    if (big && sec) setTimeout(() => sec.scrollIntoView({block: 'nearest', behavior: 'smooth'}), 60);
  },
  // « Le local » (depuis le rayon) / « Le rayon » (depuis le local)
  'plan-replay': (d, el) => {
    const sc = el.closest('.pv-scene');
    if (!sc) return;
    if ((sc._v || 'rayon') === 'rayon') return sceneStep(sc, -2);
    sceneStop(sc);
    sc._user = true;
    if (sc._v === 'room') {
      sceneSet(sc, 'zoom', scnCalm());
      sc._tm = [setTimeout(() => sceneSet(sc, 'rayon'), 1100)];
    } else sceneSet(sc, 'rayon', scnCalm());
  },
  'plan-row': (d, el) => {
    // au doigt, dans la case d'une fiche : un toucher (souvent le début d'un défilement) n'ouvre rien ; l'appui long le fait
    // (dans la page Emplacements, le plan en tête de liste s'ouvre au toucher)
    if (el?.closest?.('.pv-scene') && !el.closest('#list') && Date.now() - (window._plTouch || 0) < 900) return;
    S.etg = d.k;
    S.sel.lieux = null;
    if (S.view === 'lieux') render();
    else go('lieux');
    // la liste va directement sur la rangée choisie (ouverte)
    setTimeout(() => {
      const b = document.querySelector(`#list .eg-rh[data-k="${CSS.escape(d.k)}"]`);
      if (b)
        b.closest('.eg-row').scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
        });
    }, 80);
  },
  'plan-salle': d => {
    S.planSalle = d.id;
    S.planSel = null;
    render();
  },
  'plan-rot': d => {
    if (niveau() < 1) return;
    const s = $('.pe-svg')?.dataset.salle,
      o = s && planLayout(s).rows.find(r => r.R.key === S.planSel);
    if (!o) return;
    // tournée, la rangée reste entièrement dans le local
    const L = planLayout(s),
      a = (((o.a + +d.d) % 360) + 360) % 360,
      b0 = planBox({...o, a}, 0, 0),
      x = Math.min(Math.max(o.x, -b0[0]), L.w - b0[2]),
      y = Math.min(Math.max(o.y, -b0[1]), L.h - b0[3]),
      [px, py] = planOut({...o, a}, x, y, L);
    planPut(s, o.R.key, {a, x: px, y: py});
    render();
  },
  'plan-door-add': d => {
    if (niveau() < 1) return;
    const {w, h} = planLayout(d.id),
      all = planDoors(d.id, w, h),
      // nouvelle porte : sur le premier mur qui n'en a pas encore, au milieu
      m = ['b', 't', 'l', 'r'].find(x => !all.some(q => q.m === x)) || 'b';
    planDoorsPut(d.id, [...all, {m, t: (m === 'l' || m === 'r' ? h : w) / 2, L: PL_DW}]);
    S.planSel = 'door:' + all.length;
    render();
    toast('Porte ajoutée : glissez-la à sa place');
  },
  'plan-dwg': () => planDwgDialog(),
  // une porte : charnière de l'autre côté (h), ouvre vers l'intérieur / l'extérieur (o), simple / double (d)
  'plan-door-set': d => {
    if (niveau() < 1) return;
    const {w, h} = planLayout(d.id),
      all = planDoors(d.id, w, h),
      q = all[+d.i];
    if (!q) return;
    const v = {...q};
    if (d.k === 'h') v.h = q.h ? 0 : 1;
    if (d.k === 'o') v.o = q.o === 'x' ? '' : 'x';
    if (d.k === 'd') {
      v.d = q.d ? 0 : 1;
      // double porte : 1,6 m au moins ; redevenue simple : 1 m
      v.L = v.d ? Math.max(q.L, 1.6) : q.L > 1.2 ? PL_DW : q.L;
    }
    planDoorsPut(
      d.id,
      all.map((x, k) => (k === +d.i ? v : x))
    );
    S.planSel = 'door:' + d.i;
    render();
  },
  'plan-door-del': d => {
    if (niveau() < 1) return;
    const {w, h} = planLayout(d.id),
      all = planDoors(d.id, w, h);
    if (all.length < 2) return;
    planDoorsPut(
      d.id,
      all.filter((x, k) => k !== +d.i)
    );
    S.planSel = null;
    render();
    toast('Porte enlevée', '', true);
  },
  // un coin en moins (local pas rectangulaire) : 2 × 2 m au départ, à régler en glissant son point
  'plan-cut': d => {
    if (niveau() < 1) return;
    const L = planLayout(d.id);
    planCutsPut(d.id, {...L.cuts, [d.c]: {w: Math.min(2, L.w / 3), h: Math.min(2, L.h / 3)}});
    S.planSel = 'cut:' + d.c;
    render();
    toast('Coin enlevé : glissez le point vert pour régler sa taille', '', true);
  },
  'plan-cut-del': d => {
    if (niveau() < 1) return;
    const K = {...planLayout(d.id).cuts};
    delete K[d.c];
    planCutsPut(d.id, K);
    S.planSel = null;
    render();
    toast('Coin remis', '', true);
  },
  'plan-auto': d => {
    if (niveau() < 1) return;
    // la taille du local et ses portes restent : seules les rangées sont rangées
    const L = planLayout(d.id),
      p = planAutoPlace(L, planDoors(d.id, L.w, L.h));
    tx(() => {
      const cur = db.reglages.plans?.[d.id] || {};
      db.reglages.plans = {...(db.reglages.plans || {}), [d.id]: {...cur, w: L.w, h: L.h, p}};
    });
    render();
    toast('Rangées remises en place toutes seules', '', true);
  }
});
/** Enregistre les coins en moins d'un local ; les rangées qui tombent dedans en sont poussées dehors. */
function planCutsPut(salleId, K) {
  const L0 = planLayout(salleId);
  tx(() => {
    const cur = db.reglages.plans?.[salleId] || {},
      p = {...(cur.p || {})};
    for (const o of L0.rows) if (!p[o.R.key]) p[o.R.key] = {x: +o.x.toFixed(2), y: +o.y.toFixed(2), a: o.a};
    const cuts = Object.entries(K).map(([c, k]) => ({c, w: +(+k.w).toFixed(2), h: +(+k.h).toFixed(2)})),
      L = {...L0, cuts: Object.fromEntries(cuts.map(k => [k.c, k]))};
    for (const o of L0.rows) {
      const [x, y] = planOut({...o, ...p[o.R.key]}, p[o.R.key].x, p[o.R.key].y, L);
      p[o.R.key] = {...p[o.R.key], x, y};
    }
    db.reglages.plans = {...(db.reglages.plans || {}), [salleId]: {...cur, w: L0.w, h: L0.h, p, cuts}};
  });
}
/* Glisser le point d'un coin enlevé : sa taille suit, par pas de 25 cm */
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.pe-svg.can [data-cut]');
  if (!g || e.button > 0) return;
  const svg = g.ownerSVGElement,
    sid = svg.dataset.salle,
    c = g.dataset.cut,
    m = svg.getScreenCTM().inverse(),
    L = planLayout(sid),
    room = svg.querySelector('.pe-room');
  e.preventDefault();
  let K = {...L.cuts},
    moved = false;
  g.setPointerCapture?.(e.pointerId);
  const move = ev => {
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m),
      q = v => Math.round(v * 4) / 4,
      kw = Math.min(Math.max(q(c[1] === 'l' ? p.x : L.w - p.x), 0.25), L.w - 1),
      kh = Math.min(Math.max(q(c[0] === 't' ? p.y : L.h - p.y), 0.25), L.h - 1);
    moved = true;
    K = {...K, [c]: {w: kw, h: kh}};
    const X = c[1] === 'l' ? kw : L.w - kw,
      Y = c[0] === 't' ? kh : L.h - kh;
    g.querySelectorAll('circle').forEach(ci => (ci.setAttribute('cx', X), ci.setAttribute('cy', Y)));
    room?.setAttribute(
      'points',
      planPoly(L.w, L.h, K)
        .map(z => z.join(','))
        .join(' ')
    );
  };
  const end = ev => {
    g.removeEventListener('pointermove', move);
    g.removeEventListener('pointerup', end);
    g.removeEventListener('pointercancel', end);
    S.planSel = 'cut:' + c;
    if (moved && ev.type !== 'pointercancel') planCutsPut(sid, K);
    render();
  };
  g.addEventListener('pointermove', move);
  g.addEventListener('pointerup', end);
  g.addEventListener('pointercancel', end);
});
document.addEventListener('change', e => {
  if (e.target.dataset?.change !== 'plan-cut' || niveau() < 1) return;
  const {id, f, c} = e.target.dataset,
    K = {...planLayout(id).cuts};
  if (!K[c]) return;
  K[c] = {...K[c], [f]: Math.max(0.25, Math.round((+e.target.value || 0) * 100) / 100)};
  planCutsPut(id, K);
  render();
});
document.addEventListener('change', e => {
  if (e.target.dataset?.change === 'plan-door-w' && niveau() >= 1) {
    const {id, i} = e.target.dataset,
      {w, h} = planLayout(id),
      all = planDoors(id, w, h);
    if (!all[+i]) return;
    planDoorsPut(
      id,
      all.map((x, k) => (k === +i ? {...x, L: Math.max(0.6, Math.min(6, Math.round((+e.target.value || PL_DW) * 100) / 100))} : x))
    );
    S.planSel = 'door:' + i;
    render();
    return;
  }
  if (e.target.dataset?.change !== 'plan-size' || niveau() < 1) return;
  const {id, f} = e.target.dataset,
    v = Math.max(3, Math.min(80, Math.round((+e.target.value || 0) * 100) / 100));
  const L = planLayout(id);
  tx(() => {
    const cur = db.reglages.plans?.[id] || {};
    db.reglages.plans = {...(db.reglages.plans || {}), [id]: {w: L.w, h: L.h, ...cur, [f]: v}};
  });
  render();
});

/* Au doigt sur le plan : appui long = le rayon sous le doigt s'allume, avec son nom dans une bulle ; on promène le doigt
   (la page ne défile plus) ; lâcher sur un rayon l'ouvre, ailleurs rien. Appui court = ouvrir (clic habituel). */
(() => {
  let tm = 0,
    long = false,
    cur = null,
    tip = null,
    plan = null;
  const rowAt = t => {
    const el = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('.pl-row');
    return el && plan && plan.contains(el) ? el : null;
  };
  const show = t => {
    const g = rowAt(t);
    if (g !== cur) {
      cur?.classList.remove('pl-hov');
      cur = g;
      g?.classList.add('pl-hov');
      if (g) navigator.vibrate?.(6);
    }
    if (!g) return tip && (tip.style.display = 'none');
    const R = etgAllRows().find(R => R.key === g.dataset.k),
      n = R ? etgPieces(R) : 0;
    if (!tip) tip = document.body.appendChild(Object.assign(document.createElement('div'), {className: 'hl-tip'}));
    tip.style.display = '';
    tip.textContent = R ? `${etgName(R)} · ${etgCount(R)} · ${n} ${plural(n, 'pièce', 'pièces')}` : '';
    tip.style.left = Math.min(Math.max(t.clientX, 90), innerWidth - 90) + 'px';
    tip.style.top = Math.max(8, t.clientY - 84) + 'px';
  };
  const stop = () => {
    clearTimeout(tm);
    cur?.classList.remove('pl-hov');
    plan?.classList.remove('pl-holding');
    tip?.remove();
    tip = cur = plan = null;
    long = false;
  };
  document.addEventListener(
    'touchstart',
    e => {
      const p = e.target.closest?.('.plan-iso');
      if (p) window._plTouch = Date.now();
      if (!p || e.touches.length !== 1) return stop();
      stop();
      plan = p;
      const t0 = e.touches[0];
      let last = t0;
      p._last = () => last;
      tm = setTimeout(() => {
        long = true;
        p.classList.add('pl-holding');
        show(p._last());
      }, 300);
      p._move = t => (last = t);
    },
    {passive: true}
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!plan) return;
      const t = e.touches[0];
      plan._move(t);
      if (long) {
        e.preventDefault();
        show(t);
      } else if (Math.hypot(t.clientX - plan._last().clientX, t.clientY - plan._last().clientY) > 8) clearTimeout(tm);
    },
    {passive: false}
  );
  document.addEventListener(
    'touchend',
    e => {
      if (!plan) return;
      if (long) {
        e.preventDefault(); // pas de clic après un appui long
        const k = cur?.dataset.k;
        stop();
        if (k) ACT['plan-row']({k});
        return;
      }
      stop();
    },
    {passive: false}
  );
  document.addEventListener('touchcancel', stop);
})();

/* Molette sur la case : vers soi = on s'éloigne (rayon → zoom → local), vers l'écran = on s'approche ; aux deux bouts la page défile */
document.addEventListener(
  'wheel',
  e => {
    const sc = e.target.closest?.('.pv-scene');
    if (!sc || !sc.dataset.v) return;
    const d = e.deltaY > 0 ? -1 : 1,
      j = SCN.indexOf(sc._v || 'rayon') + d,
      now = performance.now();
    if (now < (sc._wl || 0)) return e.preventDefault(); // un cran par geste (le pavé tactile envoie une rafale)
    if (j < 0 || j > 2 || Math.abs(e.deltaY) < 2) return;
    e.preventDefault();
    sc._wl = now + 650;
    sceneStep(sc, d);
  },
  {passive: false}
);
/* Deux doigts sur la case : pincer = s'éloigner jusqu'au local entier, écarter = revenir au rayon
   (sur le rayon, écarter garde le zoom du dessin ; pincer ne recule que si le dessin n'est pas agrandi) */
(() => {
  let sc = null,
    d0 = 0;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  document.addEventListener(
    'touchstart',
    e => {
      sc = e.touches.length === 2 ? e.target.closest?.('.pv-scene') : null;
      if (sc) d0 = dist(e.touches);
    },
    {passive: true}
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!sc || e.touches.length !== 2) return;
      if (sc._v !== 'rayon') e.preventDefault();
      const r = dist(e.touches) / d0,
        st = sc.querySelector('[data-hairline]'),
        big = !!st?.style.transform;
      if (r < 0.72 && !big) {
        if (sceneStep(sc, -1)) d0 = dist(e.touches);
      } else if (r > 1.38 && sc._v !== 'rayon') {
        if (sceneStep(sc, 1)) d0 = dist(e.touches);
      }
    },
    {passive: false}
  );
  document.addEventListener('touchend', e => {
    if (e.touches.length < 2) sc = null;
  });
})();
/* Un appui sur la case pendant le film = on saute au rayon (sauf sur une autre rangée du plan, qui s'ouvre) */
document.addEventListener('click', e => {
  const sc = e.target.closest?.('.pv-scene');
  if (!sc || sc._user || !sc._tm?.length || e.target.closest('.pv-loc')) return;
  const row = e.target.closest('.pl-row');
  if (row && !row.classList.contains('pl-hi') && Date.now() - (window._plTouch || 0) > 900) return;
  sceneStop(sc);
  sc._user = true;
  sceneSet(sc, 'rayon');
});
