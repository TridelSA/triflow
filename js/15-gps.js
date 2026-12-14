/* GPS de l'usine (décembre 2026, demande de Thomas : « un repérage un peu à la GTA »).
   Les plans (murs, sols, vides, locaux, escaliers) viennent de la base : collection « carte », une fiche par étage
   (E1…E5) + une fiche « meta » (escaliers). Jamais dans le dépôt (plans du bâtiment). Chargés seulement à l'ouverture
   de la page (gpsLoad). Chaque étage : grille de 25 cm (walk, 1 = on peut marcher), murs en polygones (décimètres),
   sol (slab), vides (voids : fosse, halls ouverts), locaux {n, x, y, w, h} en mètres.
   Itinéraire : plus court chemin sur la grille (Dijkstra), d'un étage à l'autre par l'escalier le plus court.
   Locaux placés à la main par un responsable : reglages.carte.rooms[nom] = {f, x, y} (null = enlevé). */
const GPS = {f: null, meta: null, busy: false, err: '', t: 0};
const GPS_DZ = 7; /* hauteur d'un étage dans le dessin (m) : plus haute que la vraie pour bien séparer les étages */
const GPS_ISO = [Math.cos(Math.PI / 6), 0.5];

async function gpsLoad(force) {
  if (GPS.busy || (GPS.f && !force)) return;
  GPS.busy = true;
  GPS.err = '';
  try {
    let rows = [];
    if (CLOUD.on && CLOUD.sb) {
      const {data, error} = await CLOUD.sb.from('docs').select('id,data').eq('collection', 'carte');
      if (error) throw error;
      rows = data || [];
    }
    const f = {};
    let meta = {stairs: []};
    for (const r of rows) {
      if (r.id === 'meta') meta = r.data || meta;
      else if (r.data && r.data.walk) f[r.id] = gpsDecode(r.data);
    }
    GPS.f = f;
    GPS.meta = meta;
    GPS.cc = {};
  } catch (e) {
    GPS.err = String((e && e.message) || e);
  }
  GPS.busy = false;
  if (S.view === 'gps') render();
}
/* Grille : « 1:5,a,3… » = valeur de départ puis longueurs alternées (base 36) */
function gpsDecode(d) {
  const n = d.gw * d.gh,
    W = new Uint8Array(n),
    [v0, rs] = String(d.walk).split(':');
  let v = +v0,
    i = 0;
  for (const s of (rs || '').split(',')) {
    const k = parseInt(s, 36) || 0;
    if (v) W.fill(1, i, i + k);
    i += k;
    v ^= 1;
  }
  /* près d'un mur : un peu plus cher, le chemin reste au milieu des couloirs */
  const C = new Uint8Array(n),
    gw = d.gw;
  for (let j = 0; j < n; j++) {
    if (!W[j]) continue;
    const x = j % gw;
    C[j] = (x > 0 && !W[j - 1]) || (x < gw - 1 && !W[j + 1]) || !W[j - gw] || !W[j + gw] ? 3 : 2;
  }
  /* mur mince (75 cm au plus) entre deux endroits où l'on marche : on peut le traverser, mais cher (≈ 25 m par case) ;
     là où aucune porte n'est dessinée (portails coulissants des halles), le chemin suppose un passage */
  const P = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    if (W[j]) {
      P[j] = 1;
      continue;
    }
    const x = j % gw,
      w = k => j + k >= 0 && j + k < n && W[j + k];
    const hz = x > 2 && x < gw - 3 && (w(-1) || w(-2) || w(-3)) && (w(1) || w(2) || w(3)),
      vt = (w(-gw) || w(-2 * gw) || w(-3 * gw)) && (w(gw) || w(2 * gw) || w(3 * gw));
    if (hz || vt) {
      P[j] = 1;
      C[j] = 200;
    }
  }
  /* morceaux reliés : un point posé dans un vide ou un recoin va au morceau assez grand le plus proche (B = 1) */
  const B = new Uint8Array(n),
    seen = new Uint8Array(n),
    q = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    if (!W[j] || seen[j]) continue;
    let h = 0,
      t = 0;
    q[t++] = j;
    seen[j] = 1;
    while (h < t) {
      const u = q[h++],
        x = u % gw;
      for (const v of [x > 0 ? u - 1 : -1, x < gw - 1 ? u + 1 : -1, u - gw, u + gw])
        if (v >= 0 && v < n && W[v] && !seen[v]) {
          seen[v] = 1;
          q[t++] = v;
        }
    }
    if (t * d.g * d.g >= 40) for (let i = 0; i < t; i++) B[q[i]] = 1;
  }
  return {...d, W, C, B, P};
}
/* Étages de Tridel, du plus bas au plus haut (Thomas, décembre 2026) */
const GPS_ORDRE = ['S3', 'S2', 'S1', 'R0', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6'];
const gpsRang = f => (GPS_ORDRE.includes(f) ? GPS_ORDRE.indexOf(f) : 99);
const gpsFloors = () => Object.keys(GPS.f || {}).sort((a, b) => gpsRang(a) - gpsRang(b) || a.localeCompare(b));
const gpsZ = f => (GPS.zs && f in GPS.zs ? GPS.zs[f] : gpsFloors().indexOf(f) * GPS_DZ);
const gpsFl = n => (/^([A-Z]\d)\./i.exec(n || '') || [])[1]?.toUpperCase() || '';

/* Locaux connus : ceux lus sur les plans, puis ceux placés à la main */
function gpsRooms() {
  const out = new Map();
  for (const id of gpsFloors()) for (const r of GPS.f[id].rooms || []) out.set(r.n, {n: r.n, f: id, x: r.x, y: r.y, w: r.w, h: r.h});
  const R = db.reglages.carte?.rooms || {};
  for (const [n, r] of Object.entries(R)) {
    if (r && GPS.f?.[r.f]) out.set(n, {...(out.get(n) || {}), n, f: r.f, x: r.x, y: r.y, hand: 1});
    else out.delete(n);
  }
  return [...out.values()].sort((a, b) => a.n.localeCompare(b.n, 'fr', {numeric: true}));
}
/* Locaux de TriFlow (magasin) : marqués d'une caisse dans la liste */
function gpsStock() {
  const m = new Map();
  for (const s of db.salles.filter(live)) {
    const n = s.batiment && s.etage ? `${s.batiment}${s.etage}.${s.numero || ''}` : '';
    if (n) m.set(n.toUpperCase(), s);
  }
  return m;
}
const gpsPt = key => {
  if (!key) return null;
  if (key.startsWith('@')) {
    const [f, x, y] = key.slice(1).split(',');
    return GPS.f?.[f] ? {n: 'Point choisi', f, x: +x, y: +y, pt: 1} : null;
  }
  return gpsRooms().find(r => r.n === key) || null;
};

/* Case libre la plus proche d'un point (m) */
function gpsNear(F, x, y) {
  const g = F.g,
    cx = Math.round(x / g - 0.5),
    cy = Math.round(y / g - 0.5);
  // d'abord une case d'un grand morceau (jusqu'à 25 m), sinon n'importe quelle case libre
  for (const M of [F.B || F.W, F.W])
    for (let d = 0; d < 100; d++)
      for (let dy = -d; dy <= d; dy++)
        for (let dx = -d; dx <= d; dx += dy === -d || dy === d ? 1 : 2 * d) {
          const X = cx + dx,
            Y = cy + dy;
          if (X >= 0 && Y >= 0 && X < F.gw && Y < F.gh && M[Y * F.gw + X]) return Y * F.gw + X;
          if (!d) break;
        }
  return -1;
}
/* Plus courts chemins depuis une case (tas binaire sur tableaux typés) ; s'arrête à la case visée si donnée */
function gpsDij(F, src, stop = -1) {
  const n = F.gw * F.gh,
    gw = F.gw,
    dist = new Float32Array(n).fill(Infinity),
    prev = new Int32Array(n).fill(-1),
    hk = new Float32Array(n * 2),
    hv = new Int32Array(n * 2);
  let hn = 0;
  const push = (k, v) => {
    let i = hn++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= k) break;
      hk[i] = hk[p];
      hv[i] = hv[p];
      i = p;
    }
    hk[i] = k;
    hv[i] = v;
  };
  const pop = () => {
    const v = hv[0],
      k = hk[--hn],
      w = hv[hn];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= hn) break;
      if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
      if (hk[c] >= k) break;
      hk[i] = hk[c];
      hv[i] = hv[c];
      i = c;
    }
    hk[i] = k;
    hv[i] = w;
    return v;
  };
  if (src < 0) return {dist, prev};
  dist[src] = 0;
  push(0, src);
  const N = [-1, 1, -gw, gw, -gw - 1, -gw + 1, gw - 1, gw + 1],
    L = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
  while (hn) {
    const u = pop(),
      du = dist[u];
    if (u === stop) break;
    if (hn > n * 2 - 9) break;
    const ux = u % gw;
    for (let k = 0; k < 8; k++) {
      const v = u + N[k];
      if (v < 0 || v >= n || !F.P[v]) continue;
      const vx = v % gw;
      if (Math.abs(vx - ux) > 1) continue;
      /* pas de coin coupé entre deux murs */
      if (k > 3 && (!F.W[u + (vx - ux)] || !F.W[u + (v - u - (vx - ux))])) continue; // en biais : seulement en terrain libre
      const nd = du + (L[k] * (F.C[u] + F.C[v])) / 4;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        push(nd, v);
      }
    }
  }
  return {dist, prev};
}
/* Chemin case par case, puis redressé (on garde le point le plus loin qu'on voit en ligne droite) */
function gpsPath(F, D, to) {
  const cells = [];
  for (let c = to; c >= 0; c = D.prev[c]) cells.push(c);
  cells.reverse();
  const xy = c => [((c % F.gw) + 0.5) * F.g, (Math.floor(c / F.gw) + 0.5) * F.g];
  const see = (a, b) => {
    const [x0, y0] = xy(a),
      [x1, y1] = xy(b),
      st = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (F.g / 2));
    for (let i = 1; i < st; i++) {
      const x = x0 + ((x1 - x0) * i) / st,
        y = y0 + ((y1 - y0) * i) / st,
        c = Math.floor(y / F.g) * F.gw + Math.floor(x / F.g);
      if (!F.W[c]) return false;
    }
    return true;
  };
  const out = [cells[0]];
  let i = 0;
  while (i < cells.length - 1) {
    let j = Math.min(cells.length - 1, i + 60);
    while (j > i + 1 && !see(cells[i], cells[j])) j--;
    out.push(cells[j]);
    i = j;
  }
  return out.map(xy);
}
/* Itinéraire complet. Escaliers et ascenseurs (meta.stairs, k = 'esc' | 'asc') : on cherche le trajet le plus rapide,
   même avec un changement en route (monter par l'escalier F, traverser, reprendre le monte-charge A…).
   Coûts en secondes : marche 1,2 m/s, escalier 18 s par étage, ascenseur 45 s d'attente + 6 s par étage. */
const GPS_V = {esc: [0, 18], asc: [45, 6]};
const gpsLift = s => s.k === 'asc';
const gpsVert = (s, n) => (GPS_V[s.k] || GPS_V.esc)[0] + (GPS_V[s.k] || GPS_V.esc)[1] * n;
/** Distances (m) d'un escalier aux autres sur un étage, gardées en mémoire tant que les plans ne changent pas. */
function gpsLinks(f, s) {
  const k = `${GPS.t}|${f}|${s.id}`;
  GPS.cc = GPS.cc || {};
  if (GPS.cc[k]) return GPS.cc[k];
  const F = GPS.f[f],
    c = gpsNear(F, ...s.f[f]),
    D = gpsDij(F, c),
    out = {};
  for (const o of GPS.meta?.stairs || []) {
    if (o === s || !o.f?.[f]) continue;
    const d = D.dist[gpsNear(F, ...o.f[f])];
    if (isFinite(d)) out[o.id] = d * F.g;
  }
  return (GPS.cc[k] = out);
}
// longueur réelle d'un trajet dessiné (mètres)
const gpsLen = legs =>
  legs.reduce((t, l) => t + l.pts.reduce((u, p, i) => (i ? u + Math.hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1]) : 0), 0), 0);
function gpsRoute(a, b) {
  const FA = GPS.f[a.f],
    FB = GPS.f[b.f];
  if (!FA || !FB) return null;
  const sa = gpsNear(FA, a.x, a.y),
    sb = gpsNear(FB, b.x, b.y);
  if (sa < 0 || sb < 0) return null;
  const ST = (GPS.meta?.stairs || []).filter(s => s.f),
    rank = f => gpsFloors().indexOf(f),
    DA = gpsDij(FA, sa),
    DB = gpsDij(FB, sb), // depuis l'arrivée (même étage : un autre calcul, les distances partent de l'autre bout)
    cell = (F, s, f) => gpsNear(F, ...s.f[f]);
  /* petit graphe : départ « S », arrivée « T », et chaque escalier à chaque étage « id|étage » */
  const best = new Map([['S', 0]]),
    from = new Map(),
    open = new Set(['S']);
  const relax = (n, d, p) => {
    if (d < (best.get(n) ?? Infinity)) {
      best.set(n, d);
      from.set(n, p);
      open.add(n);
    }
  };
  while (open.size) {
    let u = null;
    for (const n of open) if (u === null || best.get(n) < best.get(u)) u = n;
    open.delete(u);
    if (u === 'T') break;
    const du = best.get(u);
    if (u === 'S') {
      if (a.f === b.f && isFinite(DA.dist[sb])) relax('T', du + (DA.dist[sb] * FA.g) / 1.2, 'S');
      for (const s of ST)
        if (s.f[a.f]) {
          const d = DA.dist[cell(FA, s, a.f)];
          if (isFinite(d)) relax(`${s.id}|${a.f}`, du + (d * FA.g) / 1.2, 'S');
        }
      continue;
    }
    const [id, f] = u.split('|'),
      s = ST.find(x => x.id === id);
    // arrivée : de cet escalier jusqu'au local
    if (f === b.f) {
      const d = DB.dist[cell(FB, s, f)];
      if (isFinite(d)) relax('T', du + (d * FB.g) / 1.2, u);
    }
    // monter ou descendre
    for (const g of Object.keys(s.f)) if (g !== f && GPS.f[g]) relax(`${id}|${g}`, du + gpsVert(s, Math.abs(rank(g) - rank(f))), u);
    // changer d'escalier en traversant un étage (seulement si celui-ci ne va pas jusqu'à l'arrivée : calcul plus court)
    if (f !== a.f && f !== b.f && !s.f[b.f]) for (const [o, m] of Object.entries(gpsLinks(f, s))) relax(`${o}|${f}`, du + m / 1.2, u);
  }
  if (!best.has('T')) return null;
  /* le trajet, étage par étage */
  const seq = [];
  for (let n = 'T'; n; n = from.get(n)) seq.unshift(n);
  if (seq.length === 2) {
    const legs = [{f: a.f, pts: gpsPath(FA, DA, sb)}],
      m = gpsLen(legs);
    return {legs, m, st: null, hops: [], up: 0, sec: m / 1.2};
  }
  const nodes = seq.slice(1, -1).map(n => {
    const [id, f] = n.split('|');
    return {s: ST.find(x => x.id === id), f};
  });
  const legs = [],
    hops = [];
  legs.push({f: a.f, pts: gpsPath(FA, DA, cell(FA, nodes[0].s, a.f))});
  for (let i = 0; i < nodes.length - 1; i++) {
    const p = nodes[i],
      q = nodes[i + 1];
    if (p.f !== q.f) hops.push({s: p.s, a: p.f, b: q.f});
    else {
      // traversée d'un étage, d'un escalier à l'autre
      const F = GPS.f[p.f],
        c0 = cell(F, p.s, p.f),
        c1 = cell(F, q.s, p.f),
        D = gpsDij(F, c0, c1);
      legs.push({f: p.f, pts: gpsPath(F, D, c1)});
    }
  }
  const last = nodes[nodes.length - 1];
  legs.push({f: b.f, pts: gpsPath(FB, DB, cell(FB, last.s, b.f)).reverse()});
  // distance vraie le long du dessin (un mur mince traversé ne compte pas sa pénalité)
  const mm = gpsLen(legs),
    sec = mm / 1.2 + hops.reduce((t, h) => t + gpsVert(h.s, Math.abs(rank(h.b) - rank(h.a))), 0);
  return {legs, m: mm, st: hops[0]?.s || null, hops, up: rank(b.f) - rank(a.f), sec};
}
/* Mémoire du dernier calcul (le dessin se refait souvent : on ne recalcule pas) */
function gpsCur() {
  const a = gpsPt(S.gpsFrom),
    b = gpsPt(S.gpsTo),
    k = `${S.gpsFrom}|${S.gpsTo}|${GPS.t}|${JSON.stringify(db.reglages.carte || {}).length}`;
  if (gpsCur.k !== k) {
    gpsCur.k = k;
    gpsCur.r = a && b && (a.f !== b.f || a.x !== b.x || a.y !== b.y) ? gpsRoute(a, b) : null;
  }
  return {a, b, r: gpsCur.r};
}

/* ---- Dessin en 3D (isométrique, au style des rayons : surfaces blanches, filets fins) ---- */
/* surface d'un mur (décimètres carrés) */
const gpsArea = a => {
  let t = 0;
  for (let i = 0; i < a.length; i += 2) {
    const j = (i + 2) % a.length;
    t += a[i] * a[j + 1] - a[j] * a[i + 1];
  }
  return Math.abs(t) / 2;
};
/* image du sol praticable d'un étage (une case de 25 cm = un point), gardée tant que le plan et le thème ne changent pas */
function gpsFloorImg(id) {
  const F = GPS.f[id],
    cs = getComputedStyle(document.documentElement),
    col = cs.getPropertyValue('--surface').trim() || '#fff',
    key = GPS.t + '|' + col;
  if (!F || !F.W) return '';
  GPS.img = GPS.img || {};
  if (GPS.img[id]?.k === key) return GPS.img[id].u;
  let u = '';
  try {
    const c = document.createElement('canvas');
    c.width = F.gw;
    c.height = F.gh;
    const x = c.getContext('2d'),
      d = x.createImageData(F.gw, F.gh),
      t = document.createElement('canvas').getContext('2d');
    t.fillStyle = col;
    t.fillRect(0, 0, 1, 1);
    const [R, G, B] = t.getImageData(0, 0, 1, 1).data;
    for (let i = 0; i < F.W.length; i++)
      if (F.W[i]) {
        const o = i * 4;
        ((d.data[o] = R), (d.data[o + 1] = G), (d.data[o + 2] = B), (d.data[o + 3] = 255));
      }
    x.putImageData(d, 0, 0);
    u = c.toDataURL('image/png');
  } catch (e) {
    u = '';
  }
  GPS.img[id] = {k: key, u};
  return u;
}
/* projection : vue 3D (étages empilés) ou vue de dessus comme un plan d'architecte (un seul étage, GPS.flat) */
const gpsP = (x, y, z) => (GPS.flat ? [x, y] : [(x - y) * GPS_ISO[0], (x + y) * GPS_ISO[1] - z]);
const gpsPoly = (a, z, k = 0.1) => {
  let s = '';
  for (let i = 0; i < a.length; i += 2) {
    const [X, Y] = gpsP(a[i] * k, a[i + 1] * k, z);
    s += (i ? 'L' : 'M') + X.toFixed(1) + ' ' + Y.toFixed(1);
  }
  return s + 'Z';
};
function gpsBox(fl = gpsFloors()) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const id of fl) {
    const z = gpsZ(id);
    for (const p of GPS.f[id].slab || [])
      for (let i = 0; i < p.length; i += 2) {
        const [X, Y] = gpsP(p[i] / 10, p[i + 1] / 10, z);
        x0 = Math.min(x0, X);
        x1 = Math.max(x1, X);
        y0 = Math.min(y0, Y);
        y1 = Math.max(y1, Y);
      }
  }
  if (!isFinite(x0)) return [0, 0, 100, 60];
  return [x0 - 14, y0 - 12, x1 - x0 + 20, y1 - y0 + 20];
}
function gpsSVG() {
  const all = gpsFloors(),
    {a, b, r} = gpsCur();
  /* étages montrés : celui choisi, sinon ceux du trajet, sinon tous (empilés) */
  const fl = S.gpsF ? [S.gpsF] : r ? [...new Set(r.legs.map(l => l.f))].sort((x, y) => gpsRang(x) - gpsRang(y)) : all,
    act = new Set(fl);
  /* un seul étage = vue de dessus, plus facile à lire (Thomas, décembre 2026) */
  GPS.flat = fl.length === 1;
  /* trajet sur deux étages : chaque étage découpé autour de son morceau de chemin (un îlot), îlots posés l'un
     au-dessus de l'autre sans se cacher, reliés par l'escalier */
  const isl = {};
  if (r && fl.length > 1)
    for (const l of r.legs) {
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (const [x, y] of l.pts) ((x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)));
      const m = 9;
      isl[l.f] = [x0 - m, y0 - m, x1 + m, y1 + m];
    }
  const isoY = ([x0, y0, x1, y1]) => [(x0 + y0) * GPS_ISO[1], (x1 + y1) * GPS_ISO[1]];
  GPS.zs = {};
  let zc = 0;
  fl.forEach((f, i) => {
    if (i && isl[f] && isl[fl[i - 1]]) {
      const lo = isoY(isl[fl[i - 1]]),
        up = isoY(isl[f]);
      zc = GPS.zs[fl[i - 1]] + Math.max(24, up[1] - lo[0] + 10);
    } else zc = i * GPS_DZ;
    GPS.zs[f] = zc;
  });
  /* cadrage : le trajet, sinon les étages montrés */
  let vb = gpsBox(fl);
  if (r) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const add = (x, y, z) => {
      const [X, Y] = gpsP(x, y, z);
      ((x0 = Math.min(x0, X)), (x1 = Math.max(x1, X)), (y0 = Math.min(y0, Y)), (y1 = Math.max(y1, Y)));
    };
    for (const l of r.legs) if (act.has(l.f)) for (const [x, y] of l.pts) add(x, y, GPS.zs[l.f]);
    if (isFinite(x0)) {
      const w = Math.max(70, (x1 - x0) * 1.25 + 20),
        hh = Math.max(46, (y1 - y0) * 1.25 + 24);
      vb = [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - hh / 2 - 2, w, hh];
    }
  }
  const k = Math.max(vb[2] / (GPS.px || 700), vb[3] / (GPS.ph || 560)),
    F1 = v => v.toFixed(1);
  let h = '';
  for (const id of fl) {
    const F = GPS.f[id],
      z = gpsZ(id),
      cl = isl[id];
    if (cl) {
      const c = [
        [cl[0], cl[1]],
        [cl[2], cl[1]],
        [cl[2], cl[3]],
        [cl[0], cl[3]]
      ].flatMap(([x, y]) => [x * 10, y * 10]);
      h += `<clipPath id="gpc-${id}"><path d="${gpsPoly(c, z - 1)}${gpsPoly(c, z + 2)}"/></clipPath>`;
      h += `<path class="gp-isl" d="${gpsPoly(c, z)}"/>`;
    }
    h += `<g class="gp-fl on${F.clean ? ' cln' : ''}" data-f="${id}"${cl ? ` clip-path="url(#gpc-${id})"` : ''}>`;
    for (const p of F.slab || []) h += `<path class="gp-slab" d="${gpsPoly(p, z)}"/>`;
    if (F.clean) {
      /* plan redessiné d'équerre : couloirs en blanc, pièces teintées, vides grisés, murs pleins */
      for (const p of F.co || []) h += `<path class="gp-co" d="${gpsPoly(p, z)}"/>`;
      for (const p of F.rm || []) h += `<path class="gp-rm" d="${gpsPoly(p, z)}"/>`;
    } else {
      /* ancien dessin : sol où l'on marche, en clair (image de la grille) */
      const im = gpsFloorImg(id);
      if (im)
        h += `<image class="gp-walk" href="${im}" width="${F.gw}" height="${F.gh}" preserveAspectRatio="none" transform="matrix(${(GPS.flat ? [F.g, 0, 0, F.g, 0, 0] : [GPS_ISO[0] * F.g, GPS_ISO[1] * F.g, -GPS_ISO[0] * F.g, GPS_ISO[1] * F.g, 0, -z]).map(v => +v.toFixed(4)).join(' ')})"/>`;
    }
    for (const p of F.voids || []) h += `<path class="gp-void" d="${gpsPoly(p, z)}"/>`;
    /* murs pleins et foncés, comme sur un plan d'architecte (ancien dessin : sans les miettes de moins de 0,15 m²) */
    let side = '',
      top = '';
    for (const p of F.walls || []) {
      if (!F.clean && gpsArea(p) < 15) continue;
      side += gpsPoly(p, z);
      top += gpsPoly(p, z + (GPS.flat ? 0 : 1.6));
    }
    /* portes : ouverture dans le mur, battant et arc comme sur le plan d'architecte ([x1, y1, x2, y2, côté], dm) */
    let dr = '';
    for (const [x1, y1, x2, y2, sd] of F.dr || []) {
      const w = Math.hypot(x2 - x1, y2 - y1) / 10,
        ux = (x2 - x1) / 10 / w,
        uy = (y2 - y1) / 10 / w,
        nx = uy * sd,
        ny = -ux * sd,
        ax = x1 / 10,
        ay = y1 / 10,
        zt = z + (GPS.flat ? 0 : 0.05);
      const pt = (x, y) =>
        gpsP(x, y, zt)
          .map(v => v.toFixed(1))
          .join(' ');
      dr += `M${pt(ax, ay)}L${pt(ax + nx * w, ay + ny * w)}`;
      for (let i = 0; i <= 8; i++) {
        const t = (Math.PI / 2) * (1 - i / 8);
        dr += `L${pt(ax + (ux * Math.cos(t) + nx * Math.sin(t)) * w, ay + (uy * Math.cos(t) + ny * Math.sin(t)) * w)}`;
      }
    }
    h += `${GPS.flat ? '' : `<path class="gp-wside" d="${side}"/>`}<path class="gp-wtop" d="${top}"/>${dr ? `<path class="gp-door" d="${dr}"/>` : ''}</g>`;
    const [lx, ly] = cl ? gpsP(cl[0], cl[3], z) : gpsLbl(F, z);
    h += `<text class="gp-flt" x="${F1(lx - 2 * k)}" y="${F1(ly)}">${esc(id)}</text>`;
  }
  /* locaux des étages montrés (dans l'îlot s'il y en a un) */
  const stock = gpsStock(),
    inIsl = (f, x, y) => !isl[f] || (x > isl[f][0] && x < isl[f][2] && y > isl[f][1] && y < isl[f][3]);
  /* tous les étages empilés : seulement les points des locaux, sans les numéros (trop de texte ; nom en bulle) */
  const pile = !S.gpsF && !r && fl.length > 1;
  for (const ro of gpsRooms()) {
    if (!act.has(ro.f) || !inIsl(ro.f, ro.x, ro.y)) continue;
    if ((a && a.n === ro.n) || (b && b.n === ro.n)) continue;
    const [X, Y] = gpsP(ro.x, ro.y, gpsZ(ro.f) + 1.2);
    h += `<g class="gp-room${stock.has(ro.n.toUpperCase()) ? ' st' : ''}" data-room="${esc(ro.n)}"><circle cx="${F1(X)}" cy="${F1(Y)}" r="${F1(3 * k)}"/>${pile ? `<title>${esc(ro.n)}</title>` : `<text x="${F1(X)}" y="${F1(Y - 6 * k)}">${esc(ro.n)}</text>`}</g>`;
  }
  /* escaliers : trait vertical qui relie les étages montrés */
  for (const s of GPS.meta?.stairs || []) {
    const ks = fl.filter(f => s.f?.[f] && inIsl(f, ...s.f[f]));
    if (ks.length < 2) continue;
    const p0 = gpsP(...s.f[ks[0]], gpsZ(ks[0])),
      p1 = gpsP(...s.f[ks[ks.length - 1]], gpsZ(ks[ks.length - 1]) + 1.2),
      used = !!r?.hops?.some(x => x.s.id === s.id),
      nm = s.n || `Escalier ${s.id}`;
    if (!used && r && gpsLift(s)) continue; // ascenseurs : seulement celui du trajet (sinon trop de traits)
    h += `<g class="gp-st${used ? ' on' : ''}${gpsLift(s) ? ' asc' : ''}"><path d="M${F1(p0[0])} ${F1(p0[1])}L${F1(p1[0])} ${F1(p1[1])}"/><text x="${F1(p1[0] + 5 * k)}" y="${F1(p1[1] - 3 * k)}">${esc(used ? nm : gpsLift(s) ? nm.replace(/ des bureaux$/, '') : s.id)}</text></g>`;
  }
  /* itinéraire : toujours par-dessus (comme un GPS) */
  if (r) {
    let d = '';
    for (const l of r.legs) {
      if (!act.has(l.f)) continue;
      const z = gpsZ(l.f) + 0.3;
      for (const [x, y] of l.pts) {
        const [X, Y] = gpsP(x, y, z);
        d += (d ? 'L' : 'M') + F1(X) + ' ' + F1(Y);
      }
    }
    h += `<path class="gp-halo" d="${d}"/><path class="gp-route" d="${d}" pathLength="100"/>`;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      h += `<circle class="gp-dot" r="${F1(3.2 * k)}"><animateMotion dur="${Math.max(3, Math.min(9, r.m / 25)).toFixed(1)}s" repeatCount="indefinite" path="${d}"/></circle>`;
  }
  if (a && act.has(a.f)) h += gpsMark(a, 'from', k);
  if (b && act.has(b.f)) h += gpsMark(b, 'to', k);
  return `<svg class="gp-svg" viewBox="${vb.map(F1).join(' ')}" data-vb="${vb.join(',')}" style="--k:${k.toFixed(4)}" role="img" aria-label="Plan de l’usine">${h}</svg>`;
}
function gpsLbl(F, z) {
  let x0 = Infinity,
    y0 = 0;
  for (const p of F.slab || [])
    for (let i = 0; i < p.length; i += 2) {
      const [X, Y] = gpsP(p[i] / 10, p[i + 1] / 10, z);
      if (X < x0) ((x0 = X), (y0 = Y));
    }
  return isFinite(x0) ? [x0 - 3, y0] : [0, 0];
}
/* Repères à taille fixe à l'écran (k = unités du dessin par pixel) */
function gpsMark(p, kind, k = 0.3) {
  const [X, Y] = gpsP(p.x, p.y, gpsZ(p.f) + 0.3),
    t = esc(p.n),
    tr = `translate(${X.toFixed(2)} ${Y.toFixed(2)}) scale(${k.toFixed(4)})`;
  return kind === 'to'
    ? `<g class="gp-pin" transform="${tr}"><path d="M0 0c-5-8-9-11.5-9-17a9 9 0 0118 0c0 5.5-4 9-9 17z"/><circle cy="-17" r="3.2"/><text x="13" y="-14">${t}</text></g>`
    : `<g class="gp-me" transform="${tr}"><circle class="gp-ring" r="11"/><circle r="5"/><text x="11" y="4">${t}</text></g>`;
}

/* ---- Page ---- */
function gpsSteps(a, b, r) {
  if (!r) return '';
  const min = Math.max(1, Math.round((r.sec || r.m / 1.2) / 60)),
    st = (r.hops || [])
      .map(
        h =>
          `<li>${icon('arrow')}${esc(h.s.n || `Escalier ${h.s.id}`)} : ${gpsRang(h.b) > gpsRang(h.a) ? 'monter' : 'descendre'} au ${esc(h.b)}</li>`
      )
      .join('');
  return `<div class="gp-sum"><b>${num(Math.round(r.m))} m</b><span>≈ ${min} min</span></div>
    <ol class="gp-steps"><li>${icon('person')}Départ : ${esc(a.n)}${a.f ? ` (${esc(a.f)})` : ''}</li>${st}<li>${icon('pin')}Arrivée : ${esc(b.n)}</li></ol>`;
}
VIEWS.gps = {
  shell() {
    gpsLoad();
    const resp = niveau() >= 1,
      tools = resp ? toolBtn(['gps-place', 'Placer un local sur le plan', 'pin']) : '';
    const head = `<header class="page-head"><h1>GPS</h1><div class="tools">${tools}</div></header>`;
    if (!GPS.f)
      return `${head}<div class="gp-wait">${GPS.err ? `<p>Plans pas disponibles : ${esc(GPS.err)}</p><button class="btn" data-act="gps-reload">Réessayer</button>` : '<p class="muted">Chargement des plans…</p>'}</div>`;
    if (!gpsFloors().length)
      return `${head}<div class="gp-wait"><p class="muted">Les plans de l’usine ne sont pas encore dans la base.</p></div>`;
    const {a, b, r} = gpsCur(),
      fl = gpsFloors(),
      cur = S.gpsF || '';
    const pick = (k, lbl, p) =>
      `<button type="button" class="gp-pick${p ? ' set' : ''}" data-act="gps-pick" data-k="${k}"><span>${lbl}</span><b>${p ? esc(p.n) : 'Choisir…'}</b></button>`;
    const msg = S.gpsPlace
      ? `<p class="gp-hint">${icon('pin')}Touchez le plan à l’endroit de ${esc(S.gpsPlace)} <button class="link" data-act="gps-place-stop">Annuler</button></p>`
      : a && b && !r
        ? `<p class="gp-hint bad">Pas de chemin trouvé entre ces deux endroits.</p>`
        : !b
          ? `<p class="gp-hint">Touchez un local sur le plan, ou choisissez où aller.</p>`
          : '';
    return `${head}<div class="gp">
      <div class="gp-top">
        <div class="gp-ab">${pick('from', 'Je suis à', a)}<button type="button" class="btn icon-only small tool gp-swap" data-act="gps-swap" title="Inverser" aria-label="Inverser">${icon('repeat')}</button>${pick('to', 'Je vais à', b)}</div>
        ${msg}
      </div>
      <div class="gp-info">${a && b && r ? gpsSteps(a, b, r) : ''}
        <div class="gp-fls" role="tablist" aria-label="Étage">${[['', r ? 'Trajet' : 'Tout'], ...fl.map(f => [f, f])]
          .map(([f, l]) => `<button type="button" role="tab" aria-selected="${cur === f}" data-act="gps-floor" data-f="${f}">${l}</button>`)
          .join('')}</div>
      </div>
      <div class="gp-map" data-gps>${gpsSVG()}</div>
    </div>`;
  },
  list: () => '',
  detail: () => ''
};

/* Choisir un local dans une liste (avec recherche) */
function gpsPickDialog(k) {
  const rooms = gpsRooms(),
    stock = gpsStock();
  const row = ro =>
    `<button type="button" class="gp-li" data-n="${esc(ro.n)}" data-q="${esc(norm(ro.n + ' ' + (stock.get(ro.n.toUpperCase())?.nom || '')))}"><b>${esc(ro.n)}</b>${stock.has(ro.n.toUpperCase()) ? `<span class="muted">${icon('box')}magasin</span>` : ''}</button>`;
  const d = dialog({
    title: k === 'from' ? 'Je suis à' : 'Je vais à',
    saveLabel: 'Fermer',
    info: true,
    body: `<input type="search" class="gp-q" placeholder="Numéro du local, ex. E1.21" aria-label="Chercher un local"><div class="gp-list">${rooms.map(row).join('')}</div>`,
    onOpen(f, dd) {
      const q = $('.gp-q', dd);
      q.oninput = () => {
        const w = qWords(q.value);
        $$('.gp-li', dd).forEach(b => (b.hidden = !w.every(x => b.dataset.q.includes(x))));
      };
      $('.gp-list', dd).onclick = e => {
        const b = e.target.closest('.gp-li');
        if (!b) return;
        S[k === 'from' ? 'gpsFrom' : 'gpsTo'] = b.dataset.n;
        S.gpsF = '';
        dd.close();
        render();
      };
      setTimeout(() => q.focus(), 50);
    },
    onSave: () => true
  });
  return d;
}
function gpsPlaceDialog() {
  const R = db.reglages.carte?.rooms || {},
    placed = Object.keys(R).filter(n => R[n]);
  dialog({
    title: 'Placer un local',
    saveLabel: 'Placer sur le plan',
    body: `<label class="field"><span>Numéro du local</span><input name="n" required placeholder="ex. E2.20" autocomplete="off"></label>
      <p class="muted small">Puis touchez le plan à l’endroit du local. L’étage est celui du numéro (E2.20 → E2).</p>
      ${placed.length ? `<p class="muted small">Déjà placés à la main : ${placed.map(n => `<button type="button" class="link" data-rm="${esc(n)}">${esc(n)} ×</button>`).join(' ')}</p>` : ''}`,
    onOpen(f, d) {
      $$('[data-rm]', d).forEach(
        b =>
          (b.onclick = () => {
            tx(() => {
              const c = (db.reglages.carte = db.reglages.carte || {});
              c.rooms = {...(c.rooms || {})};
              delete c.rooms[b.dataset.rm];
            });
            b.remove();
            render();
          })
      );
    },
    onSave(f) {
      const n = f.n.value.trim().toUpperCase().replace(',', '.');
      const fl = gpsFl(n);
      if (!fl || !GPS.f?.[fl]) throw new Error(`Étage inconnu. Étages sur les plans : ${gpsFloors().join(', ')}.`);
      S.gpsPlace = n;
      S.gpsF = fl;
      render();
    }
  });
}
/* Point du plan sous le doigt, sur un étage donné (inverse de la projection) */
function gpsAt(svg, ev, f) {
  const pt = svg.createSVGPoint();
  pt.x = ev.clientX;
  pt.y = ev.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse()),
    z = gpsZ(f) + 0.3;
  if (GPS.flat) return [p.x, p.y];
  const u = p.x / GPS_ISO[0],
    v = (p.y + z) / GPS_ISO[1];
  return [(u + v) / 2, (v - u) / 2];
}
/* Molette, deux doigts et glisser : zoom et déplacement (viewBox) ; toucher = choisir un local ou un point */
function gpsMount() {
  const box = $('[data-gps]');
  let svg = box && $('svg', box);
  if (!svg) return;
  let base = svg.dataset.vb.split(',').map(Number);
  let vb = gpsMount.vb && gpsMount.k === svg.dataset.vb ? gpsMount.vb.slice() : base.slice();
  gpsMount.k = svg.dataset.vb;
  const set = () => {
    gpsMount.vb = vb;
    svg.setAttribute('viewBox', vb.map(v => v.toFixed(1)).join(' '));
    const w = svg.clientWidth,
      hh = svg.clientHeight;
    if (w && hh) svg.style.setProperty('--k', Math.max(vb[2] / w, vb[3] / hh).toFixed(4));
  };
  if (svg.clientWidth && Math.abs((GPS.px || 0) - svg.clientWidth) > 40) {
    /* largeur réelle connue : repères redessinés à la bonne taille */
    GPS.px = svg.clientWidth;
    GPS.ph = svg.clientHeight;
    requestAnimationFrame(render);
    return;
  }
  set();
  box._st = {
    get vb() {
      return vb;
    },
    reset() {
      vb = base.slice();
      set();
    }
  };
  if (box._on) return;
  box._on = 1;
  const zoom = (cx, cy, f) => {
    const r = svg.getBoundingClientRect(),
      px = vb[0] + ((cx - r.left) / r.width) * vb[2],
      py = vb[1] + ((cy - r.top) / r.height) * vb[3],
      w = Math.max(base[2] / 12, Math.min(base[2] * 1.5, vb[2] * f)),
      k = w / vb[2];
    vb = [px - (px - vb[0]) * k, py - (py - vb[1]) * k, w, vb[3] * k];
    set();
  };
  const cur = () => {
    svg = $('svg', box) || svg;
    base = svg.dataset.vb.split(',').map(Number);
    if (gpsMount.vb && gpsMount.k === svg.dataset.vb) vb = gpsMount.vb.slice();
  };
  box.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      cur();
      zoom(e.clientX, e.clientY, e.deltaY > 0 ? 1.15 : 1 / 1.15);
    },
    {passive: false}
  );
  const P = new Map();
  let moved = 0,
    pinch = 0;
  box.addEventListener('pointerdown', e => {
    cur();
    P.set(e.pointerId, [e.clientX, e.clientY]);
    moved = 0;
    if (P.size === 2) pinch = Math.hypot(...[...P.values()].reduce((a, b) => [a[0] - b[0], a[1] - b[1]]));
    box.setPointerCapture?.(e.pointerId);
  });
  box.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId);
    if (!o) return;
    const r = svg.getBoundingClientRect();
    if (P.size === 2) {
      P.set(e.pointerId, [e.clientX, e.clientY]);
      const v = [...P.values()],
        d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
      if (pinch) zoom((v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2, pinch / d);
      pinch = d;
      moved = 99;
      return;
    }
    const dx = e.clientX - o[0],
      dy = e.clientY - o[1];
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 6) return;
    vb[0] -= (dx / r.width) * vb[2];
    vb[1] -= (dy / r.height) * vb[3];
    P.set(e.pointerId, [e.clientX, e.clientY]);
    set();
  });
  const up = e => {
    const was = P.has(e.pointerId);
    P.delete(e.pointerId);
    if (P.size < 2) pinch = 0;
    if (!was || moved >= 6 || e.type === 'pointercancel') return;
    gpsTap(svg, e);
  };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  box.addEventListener('dblclick', () => {
    cur();
    vb = base.slice();
    set();
  });
}
function gpsTap(svg, e) {
  const room = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-room]');
  const {r, a} = gpsCur(),
    f = S.gpsF || (r ? r.legs[r.legs.length - 1].f : (a && a.f) || gpsFloors()[0]);
  if (S.gpsPlace) {
    const fl = gpsFl(S.gpsPlace),
      [x, y] = gpsAt(svg, e, fl);
    const n = S.gpsPlace;
    tx(() => {
      const c = (db.reglages.carte = db.reglages.carte || {});
      c.rooms = {...(c.rooms || {}), [n]: {f: fl, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10}};
    });
    S.gpsPlace = '';
    toast(`${n} placé sur le plan`);
    render();
    return;
  }
  if (room) S.gpsTo = room.dataset.room;
  else {
    const [x, y] = gpsAt(svg, e, f),
      F = GPS.f[f];
    if (!F || x < 0 || y < 0 || x > F.w || y > F.h) return;
    /* local le plus proche (moins de 6 m), sinon le point lui-même */
    let best = null;
    for (const ro of gpsRooms()) {
      if (ro.f !== f) continue;
      const d = Math.hypot(ro.x - x, ro.y - y);
      if (d < 6 && (!best || d < best[0])) best = [d, ro.n];
    }
    S.gpsTo = best ? best[1] : `@${f},${x.toFixed(1)},${y.toFixed(1)}`;
  }
  S.gpsF = '';
  render();
}
