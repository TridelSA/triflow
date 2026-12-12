/* Archivage d'un rapport (décembre 2026, demande de Thomas) : quand un rapport passe à « C'est terminé »,
 * sa feuille s'enroule et tombe dans le carton des archives (figure Hairline « archive », skill hairline-create).
 * archiveFilm(numéro) : petite fenêtre au-dessus de la page, 2,9 s, un clic la ferme ; rien si mouvements réduits.
 * La figure n'est pas dans HL_FIGS : hlMount ne la monte pas, archiveFilm le fait. */
const HL_FX = {};
(() => {
  const hairline = fig => (HL_FX[fig.name] = fig);
  const {
    Cam,
    fit,
    proj,
    facing,
    rings,
    prism,
    rrect,
    ringAt,
    run,
    hull,
    poly,
    open,
    clamp,
    lerp,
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

  const BX0 = 30,
    BX1 = 82,
    BY0 = -26,
    BY1 = 6,
    BH = 26,
    BT = 2.4; // the carton, its wall thickness
  const RR = 4.4,
    RY0 = BY0 + BT + 0.6,
    RY1 = BY1 - BT - 0.6; // a roll: radius, and its length along y
  const SLOTS = 5,
    SW = (BX1 - BX0 - 2 * BT) / SLOTS;
  const REST = [-4.2, -2.4, -3.6, -1.8]; // the rolls already filed: their centre, under the rim (composed, uneven)
  const SX0 = -16,
    SX1 = 26,
    SY0 = 22,
    SY1 = SY0 + (RY1 - RY0); // the sheet, lying on the ground
  const slotX = i => BX0 + BT + SW * (i + 0.5);

  /** A roll lying along y, centred on x, its axis at height z: silhouette, its near end, and the spiral in it. */
  function roll(P, x, y0, y1, z, r) {
    const end = y =>
      Array.from({length: 24}, (_, k) => {
        const a = (k / 24) * Math.PI * 2;
        return P(x + r * Math.cos(a), y, z + r * Math.sin(a));
      });
    const near = end(y1),
      core = Array.from({length: 16}, (_, k) => {
        const a = (k / 16) * Math.PI * 2;
        return P(x + 0.42 * r * Math.cos(a), y1, z + 0.42 * r * Math.sin(a));
      });
    return {sil: poly(hull(end(y0).concat(near))), crease: poly(near), core: poly(core)};
  }

  function mount({stage, svg, read}, value) {
    const bag = disposer();
    let pull = value;
    const labels = (() => {
      try {
        return JSON.parse(stage.getAttribute('data-labels') || '[]');
      } catch (e) {
        return [];
      }
    })();
    const S = 2.75,
      C = Cam(45, 0.5, S);
    fit(
      C,
      [
        [SX0, SY1, 0],
        [SX0, SY0, 0],
        [BX1, BY0, BH + 22],
        [BX1, BY1, 0],
        [BX0, BY0, BH + 22],
        [SX1, SY1, 0]
      ],
      200,
      166
    );
    const P = proj(C),
      front = facing(C);

    // the sheet: one thin plate whose far edge rolls up, and four written lines on it
    const gSheet = mk('g', {}, svg),
      sheet = solid(gSheet),
      lines = [0, 1, 2, 3].map(() => mk('path', {class: 'nf lo'}, gSheet));
    // the carton: far half (body and the opening), then the rolls, then the near walls with a hand hole
    const [o, n] = rings(BX0, BY0, BX1, BY1, 2.2, BT);
    mk('path', {d: poly(hull(ringAt(P, o, 0).concat(ringAt(P, o, BH)))), class: 'sil'}, svg);
    mk('path', {d: poly(ringAt(P, n, BH)), class: 'nf'}, svg);
    mk(
      'path',
      {
        d: open(
          ringAt(
            P,
            run(n, q => !front(q)),
            3
          )
        ),
        class: 'nf lo'
      },
      svg
    );
    const gRolls = mk('g', {}, svg);
    const LR = pts => (pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse());
    const iF = LR(ringAt(P, run(n, front), BH)),
      oT = LR(ringAt(P, run(o, front), BH)),
      oB = LR(ringAt(P, run(o, front), 0));
    const gNear = mk('g', {}, svg);
    mk('path', {d: poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), class: 'fo'}, gNear);
    mk('path', {d: open(oT), class: 'nf lo'}, gNear);
    mk('path', {d: open(iF), class: 'nf'}, gNear);
    mk('path', {d: open([oT[0], ...oB, oT[oT.length - 1]]), class: 'nf sil'}, gNear);
    const hx = (BX0 + BX1) / 2,
      onFront = ring => ring.map(q => P(q.u, BY1, q.v));
    mk('path', {d: poly(onFront(rrect(hx - 9, BH - 11, hx + 9, BH - 6, 2.4, 5))), class: 'nf'}, gNear);

    // the rolls already in the carton, far to near (small x is far)
    const filed = REST.map((z, i) => {
      const s = solid(gRolls);
      const core = mk('path', {class: 'nf lo'}, s.g);
      return {i, s, core, z: BH + z, d: tween(0), last: -1};
    });
    // the report being filed
    const gFly = mk('g', {}, svg),
      fly = solid(gFly),
      flyCore = mk('path', {class: 'nf lo'}, fly.g);
    const up = tween(0, 900),
      go = tween(0, 1100),
      now0 = performance.now();
    tset(up, 1, now0, 250);
    tset(go, 1, now0, 1150);
    let inside = false,
      act = -1,
      lastU = -1,
      lastG = -1;

    function drawFiled(r, d) {
      if (Math.abs(d - r.last) < 0.01) return;
      r.last = d;
      const g = roll(P, slotX(r.i), RY0, RY1, r.z + d, RR);
      put(r.s, g);
      r.core.setAttribute('d', g.core);
    }
    function drawFly(u, g) {
      if (Math.abs(u - lastU) < 0.002 && Math.abs(g - lastG) < 0.002) return;
      lastU = u;
      lastG = g;
      // rolling up: the roll grows as it travels from the far edge of the sheet to its near edge
      const r = lerp(1.1, RR, Math.sqrt(u)),
        xr = lerp(SX1 - 1.1, SX0 + RR, u);
      const flat = xr - r > SX0 + 0.5;
      put(sheet, flat ? prism(P, front, ...rings(SX0, SY0, xr - r * 0.6, SY1, 0.8, 0.5), 0, 0.7) : {sil: '', crease: ''});
      lines.forEach((l, k) => {
        const lx0 = SX0 + 5,
          lx1 = Math.min(SX1 - 6 - (k % 2) * 9, xr - r - 1),
          y = SY0 + 5 + k * 4.4;
        l.setAttribute('d', lx1 > lx0 ? open([P(lx0, y, 0.7), P(lx1, y, 0.7)]) : '');
      });
      // then the flight: over the rim, into the empty place at the end of the carton
      const x = lerp(xr, slotX(SLOTS - 1), g),
        dy = lerp(0, RY0 - SY0, g),
        peak = BH + 14 + pull;
      const z = lerp(r, BH - 2.6, g) + 4 * g * (1 - g) * (peak - lerp(r, BH - 2.6, 0.5));
      const geo = roll(P, x, SY0 + dy, SY1 + dy, z, r);
      put(fly, geo);
      flyCore.setAttribute('d', geo.core);
      const inNow = g > 0.72;
      if (inNow !== inside) {
        inside = inNow;
        if (inside) gNear.before(gFly);
        else gNear.after(gFly);
      }
      fly.sil.classList.toggle('hi', g >= 0.999);
    }
    gNear.after(gFly);

    const B = register(stage, (_dt, now) => {
      drawFly(tval(up, now), tval(go, now));
      for (const r of filed) drawFiled(r, tval(r.d, now));
      return !tdone(up, now) || !tdone(go, now) || filed.some(r => !tdone(r.d, now));
    });
    bag.add(B.unregister);

    // the roll under the pointer, picked by its rest place along the carton (never by where it is drawn now)
    const restX = filed.map(r => P(slotX(r.i), (RY0 + RY1) / 2, BH)[0]).concat(P(slotX(SLOTS - 1), (RY0 + RY1) / 2, BH)[0]);
    const box = [P(BX0, BY1, 0), P(BX1, BY0, BH + 12)];
    const hit = ([x, y]) => {
      const xs = [P(BX0, BY1, 0)[0], P(BX1, BY0, 0)[0], P(BX0, BY0, BH)[0], P(BX1, BY1, BH)[0]];
      if (x < Math.min(...xs) || x > Math.max(...xs) || y < box[1][1] - 6 || y > box[0][1] + 6) return -1;
      let best = -1,
        bd = 1e9;
      restX.forEach((rx, i) => {
        if (Math.abs(rx - x) < bd) [best, bd] = [i, Math.abs(rx - x)];
      });
      return best;
    };
    const name = i => labels[i] || (i < filed.length ? 'rapport ' + (i + 1) : 'nouveau');
    function setActive(a) {
      if (a === act) return;
      act = a;
      const now = performance.now();
      filed.forEach(r => {
        tset(r.d, r.i === a ? pull : 0, now, Math.abs(r.i - Math.max(a, 0)) * 40);
        r.s.sil.classList.toggle('hi', r.i === a);
      });
      if (a >= 0 && a < filed.length) fly.sil.classList.remove('hi');
      read.textContent = a < 0 ? 'rest' : name(a);
      B.wake();
    }
    bag.add(pointer(stage, {move: p => setActive(hit(p)), leave: () => setActive(-1)}));
    bag.add(() => svg.replaceChildren());
    read.textContent = 'rest';
    return {
      set: v => {
        pull = v;
        lastU = -1;
        const a = act;
        act = -2;
        setActive(a);
      },
      destroy: bag.dispose
    };
  }

  hairline({
    name: 'archive',
    means: 'A report sheet rolls up and drops into the archive carton; the roll under the pointer is pulled up.',
    rules: [1, 5, 6, 9],
    range: [4, 8, 12],
    tour: [[250, 150], [290, 170], [170, 230], null],
    mount
  });
})();
function archiveFilm(num) {
  const fig = HL_FX.archive;
  if (!fig || typeof HL === 'undefined' || scnCalm()) return;
  document.querySelector('.arch-fx')?._close?.();
  const prev = db.interventions
    .filter(i => live(i) && i.statut === 'terminee' && i.num !== num)
    .sort((a, b) => (b.num || '').localeCompare(a.num || ''))
    .slice(0, 4)
    .reverse()
    .map(i => i.num);
  const box = document.createElement('div');
  box.className = 'arch-fx';
  box.setAttribute('role', 'status');
  box.innerHTML = `<div class="arch-card"><div class="hl-etagere arch-stage" data-hairline="archive"></div><p><b>${esc(num || 'Rapport')}</b> rangé dans les archives</p></div>`;
  document.body.append(box);
  const stage = box.querySelector('.arch-stage');
  stage.dataset.labels = JSON.stringify([...prev, num]);
  HL.inject(document);
  const svg = HL.mk('svg', {viewBox: '0 0 400 320', 'aria-hidden': 'true'}, stage);
  const h = fig.mount({stage, svg, read: {textContent: ''}}, 8);
  let t;
  box._close = () => {
    clearTimeout(t);
    if (!box.isConnected) return;
    h.destroy();
    box.remove();
  };
  box.addEventListener('click', box._close);
  t = setTimeout(() => {
    box.classList.add('out');
    t = setTimeout(box._close, 300);
  }, 2900);
}
