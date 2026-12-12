/* Petits films (décembre 2026, demandes de Thomas), dessinés avec le moteur Hairline (skill hairline-create).
 * Figures rangées dans HL_FX (pas dans HL_FIGS : hlMount ne les monte pas) :
 *  - archive : un rapport validé s'enroule et tombe dans le carton (archiveFilm) ; au repos (data-still) : le carton
 *    des rapports du jour sur l'accueil (homeCarton, fxMount) ;
 *  - fait : un travail fait, sa carte cochée posée sur la pile, le calendrier tourne sa page (travail qui revient) ;
 *  - sortie : une caisse sort de l'étagère, la pièce saute sur le bon de sortie (sortieFilm) ;
 *  - imprimante : la feuille du planning sort de l'imprimante (printFilm, avant l'impression).
 * fxFilm : petite fenêtre au-dessus de la page, qui ne bloque rien (un toucher n'importe où la ferme), rien si
 * mouvements réduits ou window._noFilm. */
const HL_FX = {};
(() => {
  const hairline = fig => (HL_FX[fig.name] = fig);
  /**
   * Archive: an archive carton holding rolled reports, lying side by side, and a
   * report sheet on the ground in front of it. The sheet rolls up from its far
   * edge, the roll arcs over the rim and drops into the empty place at the end
   * of the carton, where its edge goes bright: the report is filed. The roll
   * under the pointer is pulled up out of the carton and its name goes to the
   * read-out. The slider is how far a roll is pulled, in world units.
   *
   * Paint order: the sheet, the carton's far half, the rolls (far to near), the
   * carton's near walls; the flying roll is painted last while it is outside the
   * carton and slips in front of the near walls' back once it is over the opening.
   */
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
  const RY0 = BY0 + BT + 0.6,
    RY1 = BY1 - BT - 0.6; // a roll's length along y
  const REST = [-4.2, -2.4, -3.6, -1.8, -3, -2.1, -3.9, -2.7]; // the rolls' centre under the rim (composed, uneven)
  const SX0 = -16,
    SX1 = 26,
    SY0 = 22,
    SY1 = SY0 + (RY1 - RY0); // the sheet, lying on the ground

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
    // data-still: the carton at rest with every label filed (no film); otherwise the last label is the report being filed
    const still = stage.getAttribute('data-still') === '1';
    const nF = labels.length ? Math.min(8, labels.length - (still ? 0 : 1)) : 4;
    const SLOTS = Math.max(5, nF + (still ? 0 : 1)),
      SW = (BX1 - BX0 - 2 * BT) / SLOTS,
      RR = Math.min(4.4, SW / 2 - 0.3);
    const slotX = i => BX0 + BT + SW * (i + 0.5);
    const S = still ? 4.1 : 2.75,
      C = Cam(45, 0.5, S);
    const top = [
      [BX1, BY0, BH + (still ? 12 : 22)],
      [BX1, BY1, 0],
      [BX0, BY0, BH + (still ? 12 : 22)],
      [BX0, BY1, 0]
    ];
    fit(
      C,
      still
        ? top
        : top.concat([
            [SX0, SY1, 0],
            [SX0, SY0, 0],
            [SX1, SY1, 0]
          ]),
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
    const filed = REST.slice(0, nF).map((z, i) => {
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
    if (still) {
      tset(up, 1, now0 - 9e3, 0);
      tset(go, 1, now0 - 9e3, 0);
    } else {
      tset(up, 1, now0, 250);
      tset(go, 1, now0, 1150);
    }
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
      if (still) {
        put(fly, {sil: '', crease: ''});
        flyCore.setAttribute('d', '');
        return;
      }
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
    const restX = filed.map(r => P(slotX(r.i), (RY0 + RY1) / 2, BH)[0]).concat(still ? [] : [P(slotX(SLOTS - 1), (RY0 + RY1) / 2, BH)[0]]);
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
    stage._hlPick = () => act;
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
    range: [6, 11, 16],
    tour: [[250, 150], [290, 170], [170, 230], null],
    mount
  });
})();

(() => {
  const hairline = fig => (HL_FX[fig.name] = fig);
  /**
   * Sortie: a shelf with three crates side by side and a slip of paper on the
   * ground in front. The middle crate slides out towards the reader, a part (a
   * bearing: a short ring) jumps out of it in an arc and lands on the slip, then
   * the crate goes back; the part's edge goes bright once it has landed. The
   * crate under the pointer slides out and its name goes to the read-out. The
   * slider is how far a crate slides out, in world units.
   *
   * Paint order: the shelf, the crates far to near (small x first), the slip,
   * the part last.
   */
  const {
    Cam,
    fit,
    proj,
    facing,
    rings,
    prism,
    ringAt,
    run,
    hull,
    poly,
    open,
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

  const CW = 16,
    CD = 18,
    CH = 10,
    GAP = 4,
    Z0 = 8; // a crate: width (x), depth (y), height; the shelf top
  const CX = [0, 1, 2].map(i => i * (CW + GAP)); // each crate's x0
  const SX0 = 14,
    SX1 = 42,
    SY0 = 26,
    SY1 = 46; // the slip on the ground

  /** A short ring lying along y (a bearing), centred on x, y, z: its silhouette, near face and bore. */
  function ring3(P, x, y, z, r, w) {
    const end = (yy, rr) =>
      Array.from({length: 20}, (_, k) => {
        const a = (k / 20) * Math.PI * 2;
        return P(x + rr * Math.cos(a), yy, z + rr * Math.sin(a));
      });
    const near = end(y + w / 2, r);
    return {sil: poly(hull(end(y - w / 2, r).concat(near))), crease: poly(near), bore: poly(end(y + w / 2, r * 0.45))};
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
    const pick = 1;
    const C = Cam(45, 0.5, 3.7);
    fit(
      C,
      [
        [0, -CD / 2, 0],
        [CX[2] + CW, -CD / 2, Z0 + CH + 26],
        [0, CD / 2 + 16, 0],
        [SX1, SY1, 0],
        [CX[2] + CW, CD / 2, 0]
      ],
      200,
      160
    );
    const P = proj(C),
      front = facing(C);

    // the shelf: one plank on a low plinth
    const sh = solid(svg);
    put(sh, prism(P, front, ...rings(-3, -CD / 2 - 2, CX[2] + CW + 3, CD / 2 + 2, 1.2, 0.8), 0, Z0));
    // the crates, far to near; each is redrawn from its own slide
    const crates = CX.map((x0, i) => {
      const g = mk('g', {}, svg),
        s = solid(g);
      const rim = mk('path', {class: 'nf'}, g),
        back = mk('path', {class: 'nf lo'}, g);
      const stock = [0, 1].map(() => {
        const r = solid(g);
        return {r, bore: mk('path', {class: 'nf lo'}, r.g)};
      });
      return {i, x0, g, s, rim, back, stock, d: tween(0), last: -1};
    });
    // the slip: a thin plate and its lines
    const slip = solid(svg);
    put(slip, prism(P, front, ...rings(SX0, SY0, SX1, SY1, 0.8, 0.5), 0, 0.6));
    const lines = [0, 1, 2].map(k =>
      mk('path', {d: open([P(SX0 + 4, SY0 + 5 + k * 4, 0.6), P(SX1 - 6 - k * 5, SY0 + 5 + k * 4, 0.6)]), class: 'nf lo'}, svg)
    );
    // the part
    const part = solid(svg),
      bore = mk('path', {class: 'nf lo'}, part.g);

    function drawCrate(c, d) {
      if (Math.abs(d - c.last) < 0.01) return;
      c.last = d;
      const y0 = -CD / 2 + d,
        y1 = CD / 2 + d,
        [o, n] = rings(c.x0, y0, c.x0 + CW, y1, 1.6, 1.1);
      put(c.s, prism(P, front, o, n, Z0, Z0 + CH));
      c.rim.setAttribute('d', poly(ringAt(P, n, Z0 + CH)));
      c.back.setAttribute(
        'd',
        open(
          ringAt(
            P,
            run(n, q => !front(q)),
            Z0 + CH - 3
          )
        )
      );
      c.stock.forEach((s, k) => {
        if (c.taken && k === 1) {
          put(s.r, {sil: '', crease: ''});
          s.bore.setAttribute('d', '');
          return;
        }
        const g = ring3(P, c.x0 + 5 + k * 6, d + (k ? 3 : -3), Z0 + CH - 1.2, 2.6, 2.2);
        put(s.r, g);
        s.bore.setAttribute('d', g.bore);
      });
    }
    const out = tween(0, 600),
      fly = tween(0, 1100),
      now0 = performance.now();
    tset(out, 1, now0, 200);
    tset(fly, 1, now0, 750);
    let backSet = false,
      lastF = -1;
    function drawPart(f, o) {
      if (Math.abs(f - lastF) < 0.002 && f > 0) return;
      lastF = f;
      const c = crates[pick],
        sx = c.x0 + CW / 2,
        sy = 12 * o,
        sz = Z0 + CH + 1;
      const ex = (SX0 + SX1) / 2,
        ey = (SY0 + SY1) / 2,
        ez = 2.5;
      const x = lerp(sx, ex, f),
        y = lerp(sy, ey, f),
        z = lerp(sz, ez, f) + 4 * f * (1 - f) * 26;
      const g = ring3(P, x, y, z, 3, 2.4);
      put(part, g);
      bore.setAttribute('d', g.bore);
      part.sil.classList.toggle('hi', f >= 0.999);
    }

    const B = register(stage, (_dt, now) => {
      const o = tval(out, now);
      if (!backSet && tdone(fly, now)) {
        backSet = true;
        tset(out, 0, now, 150);
      }
      const fv = tval(fly, now);
      if (fv > 0 && !crates[pick].taken) {
        crates[pick].taken = true;
        crates[pick].last = -1;
      }
      crates.forEach(c => drawCrate(c, Math.max(tval(c.d, now), c.i === pick ? o * 12 : 0)));
      drawPart(fv, o);
      return !tdone(out, now) || !tdone(fly, now) || !backSet || crates.some(c => !tdone(c.d, now));
    });
    bag.add(B.unregister);

    // the crate under the pointer, by its rest place on the shelf
    const bx = CX.map(x0 => [P(x0, CD / 2, Z0), P(x0 + CW, -CD / 2, Z0 + CH)]);
    const hit = ([x, y]) => {
      for (let i = 0; i < 3; i++) {
        const xs = [P(CX[i], CD / 2, Z0)[0], P(CX[i] + CW, -CD / 2, Z0)[0], P(CX[i] + CW, CD / 2, Z0)[0], P(CX[i], -CD / 2, Z0)[0]];
        if (x >= Math.min(...xs) && x <= Math.max(...xs) && y >= bx[i][1][1] - 8 && y <= bx[i][0][1] + 4) return i;
      }
      return -1;
    };
    let act = -1;
    function setActive(a) {
      if (a === act) return;
      act = a;
      const now = performance.now();
      crates.forEach(c => {
        tset(c.d, c.i === a ? pull : 0, now, 0);
        c.s.sil.classList.toggle('hi', c.i === a);
      });
      read.textContent = a < 0 ? 'rest' : labels[a] || 'caisse ' + 'ABC'[a];
      B.wake();
    }
    bag.add(pointer(stage, {move: p => setActive(hit(p)), leave: () => setActive(-1)}));
    bag.add(() => svg.replaceChildren());
    read.textContent = 'rest';
    return {
      set: v => {
        pull = v;
        const a = act;
        act = -2;
        setActive(a);
      },
      destroy: bag.dispose
    };
  }

  hairline({
    name: 'sortie',
    means: 'A crate slides out of the shelf and a part jumps from it onto the slip; the crate under the pointer slides out.',
    rules: [1, 5, 6, 9],
    range: [6, 10, 14],
    tour: [[150, 150], [220, 140], [290, 130], null],
    mount
  });
})();

(() => {
  const hairline = fig => (HL_FX[fig.name] = fig);
  /**
   * Fait: a job card on the bench, a pile of cards already done beside it and,
   * behind, a desk calendar standing like a tent. A tick is drawn on the card,
   * the card lifts in an arc and lands on top of the pile, and the calendar's
   * front page turns over the top to the back: the job is done and its next
   * date has come forward. The card under the pointer in the pile lifts and its
   * name goes to the read-out. The slider is how far a card lifts.
   *
   * Paint order: the calendar's back leaf, the page while it is behind the
   * hinge, the front leaf, the page while it is in front; the card on the bench;
   * the pile bottom to top; the moving card last.
   */
  const {
    Cam,
    fit,
    proj,
    facing,
    rings,
    prism,
    rrect,
    hull,
    poly,
    open,
    lerp,
    rad,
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

  const KW = 26,
    KD = 18,
    KT = 0.9; // a card: width (x), depth (y), thickness
  const BX = -34,
    BY = 8; // the job card on the bench (its x0, y0)
  const PX = 8,
    PY = 6; // the pile (its x0, y0)
  const CL0 = -20,
    CL1 = 6,
    CY = -16,
    CZ = 24,
    CLEN = 22; // the calendar: x range, hinge y, hinge height, leaf length
  const TIP = [
    [0.2, 0.46],
    [0.4, 0.58],
    [0.46, 0.06]
  ]; // the tick, in card units (drawn for the 2:1 view)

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
    const recur = stage.getAttribute('data-recur') !== '0';
    const C = Cam(45, 0.5, 4.6);
    fit(
      C,
      [
        [BX, BY + KD, 0],
        [PX + KW + 2, PY, 0],
        [CL0, CY, recur ? CZ + 2 : 0],
        [CL1, CY, recur ? CZ + 2 : 0],
        [PX + KW, PY + KD, 0],
        [BX, BY, 18]
      ],
      200,
      160
    );
    const P = proj(C),
      front = facing(C);
    const leaf = (th, len) => {
      const d = [0, Math.sin(rad(th)), -Math.cos(rad(th))];
      return [
        [CL0, CY, CZ],
        [CL1, CY, CZ],
        [CL1, CY + d[1] * len, CZ + d[2] * len],
        [CL0, CY + d[1] * len, CZ + d[2] * len]
      ].map(q => P(...q));
    };
    const grid = (th, len) => {
      const d = [0, Math.sin(rad(th)), -Math.cos(rad(th))],
        out = [];
      for (let k = 1; k <= 3; k++) {
        const s = len * (0.35 + k * 0.17),
          y = CY + d[1] * s,
          z = CZ + d[2] * s;
        out.push(open([P(CL0 + 3, y, z), P(CL1 - 3, y, z)]));
      }
      return out.join('');
    };

    // the calendar (only for a job that comes back)
    const gCal = mk('g', {}, svg);
    let page = null,
      pageGrid = null,
      gFront = null;
    if (recur) {
      mk('path', {d: poly(leaf(-28, CLEN)), class: 'sil'}, gCal);
      page = mk('path', {class: 'sil'}, gCal);
      pageGrid = mk('path', {class: 'nf lo'}, gCal);
      gFront = mk('g', {}, gCal);
      mk('path', {d: poly(leaf(28, CLEN)), class: 'sil'}, gFront);
      mk('path', {d: grid(28, CLEN), class: 'nf lo'}, gFront);
      for (const x of [CL0 + 6, CL1 - 6]) {
        const ring = Array.from({length: 14}, (_, k) => {
          const a = (k / 14) * Math.PI * 2;
          return P(x, CY + 1.6 * Math.cos(a), CZ + 1.6 * Math.sin(a));
        });
        mk('path', {d: poly(ring), class: 'nf'}, gCal);
      }
    }
    // the bench card's place, then the pile
    const gBench = mk('g', {}, svg);
    const card = (x0, y0, z) => prism(P, front, ...rings(x0, y0, x0 + KW, y0 + KD, 1.4, 0.7), z, z + KT);
    const pile = [0, 1, 2].map(k => {
      const s = solid(svg),
        x0 = PX + [0, 1.4, -0.8][k],
        y0 = PY + [0, -1.2, 0.9][k],
        lines = mk('path', {class: 'nf lo'}, s.g);
      return {k, s, x0, y0, z: k * (KT + 0.25), lines, d: tween(0), last: -1};
    });
    const gMove = mk('g', {}, svg),
      mv = solid(gMove),
      mvLines = mk('path', {class: 'nf lo'}, gMove),
      tick = mk('path', {class: 'nf hi'}, gMove);
    const lineD = (x0, y0, z) => [0, 1].map(k => open([P(x0 + 4, y0 + 4 + k * 4, z), P(x0 + KW - 8 - k * 6, y0 + 4 + k * 4, z)])).join('');
    const tickD = (x0, y0, z, t) => {
      const pts = TIP.map(([u, v]) => [x0 + u * KW, y0 + v * KD]),
        L = [0, 1].map(i => Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
      let left = t * (L[0] + L[1]);
      const out = [P(pts[0][0], pts[0][1], z)];
      for (let i = 0; i < 2 && left > 0; i++) {
        const f = Math.min(1, left / L[i]);
        out.push(P(lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f), z));
        left -= L[i];
      }
      return out.length > 1 ? open(out) : '';
    };

    const ti = tween(0, 450),
      go = tween(0, 850),
      fl = tween(0, 750),
      now0 = performance.now();
    tset(ti, 1, now0, 200);
    tset(go, 1, now0, 750);
    tset(fl, 1, now0, 1250);
    const top = 3 * (KT + 0.25);
    let lastT = -1,
      lastG = -1,
      lastF = -1,
      behind = false;
    function drawCard(t, g) {
      if (Math.abs(t - lastT) < 0.002 && Math.abs(g - lastG) < 0.002) return;
      lastT = t;
      lastG = g;
      const x0 = lerp(BX, PX + 0.6, g),
        y0 = lerp(BY, PY - 0.4, g),
        z = lerp(0, top, g) + 4 * g * (1 - g) * 16;
      put(mv, card(x0, y0, z));
      mvLines.setAttribute('d', lineD(x0, y0, z + KT));
      tick.setAttribute('d', tickD(x0, y0, z + KT, t));
      mv.sil.classList.toggle('hi', g >= 0.999);
    }
    function drawPage(f) {
      if (!page || Math.abs(f - lastF) < 0.002) return;
      lastF = f;
      const th = lerp(28, 332, f),
        back = th > 180;
      page.setAttribute('d', poly(leaf(th, CLEN - 0.6)));
      pageGrid.setAttribute('d', grid(th, CLEN - 0.6));
      if (back !== behind) {
        behind = back;
        if (back) gFront.before(page, pageGrid);
        else gFront.after(page, pageGrid);
      }
    }
    if (page) gFront.after(page, pageGrid);
    function drawPile(c, d) {
      if (Math.abs(d - c.last) < 0.01) return;
      c.last = d;
      put(c.s, card(c.x0, c.y0, c.z + d));
      c.lines.setAttribute('d', lineD(c.x0, c.y0, c.z + d + KT));
    }

    const B = register(stage, (_dt, now) => {
      drawCard(tval(ti, now), tval(go, now));
      drawPage(tval(fl, now));
      pile.forEach(c => drawPile(c, tval(c.d, now)));
      return !tdone(ti, now) || !tdone(go, now) || !tdone(fl, now) || pile.some(c => !tdone(c.d, now));
    });
    bag.add(B.unregister);

    // the pile card under the pointer, by its rest height on the screen
    const xs = [P(PX, PY + KD, 0)[0], P(PX + KW, PY, 0)[0]],
      yTop = P(PX, PY, top)[1] - 14,
      yBot = P(PX + KW, PY + KD, 0)[1] + 4;
    const hit = ([x, y]) => {
      if (x < Math.min(...xs) - 4 || x > Math.max(...xs) + 4 || y < yTop || y > yBot) return -1;
      return Math.min(2, Math.floor(((yBot - y) / (yBot - yTop)) * 3));
    };
    let act = -1;
    function setActive(a) {
      if (a === act) return;
      act = a;
      const now = performance.now();
      pile.forEach(c => {
        tset(c.d, a >= 0 && c.k >= a ? pull : 0, now, (c.k - Math.max(a, 0)) * 40);
        c.s.sil.classList.toggle('hi', c.k === a);
      });
      read.textContent = a < 0 ? 'rest' : labels[a] || 'travail ' + (a + 1);
      B.wake();
    }
    bag.add(pointer(stage, {move: p => setActive(hit(p)), leave: () => setActive(-1)}));
    bag.add(() => svg.replaceChildren());
    read.textContent = 'rest';
    return {
      set: v => {
        pull = v;
        const a = act;
        act = -2;
        setActive(a);
      },
      destroy: bag.dispose
    };
  }

  hairline({
    name: 'fait',
    means: 'A job card is ticked and laid on the done pile while the calendar turns its page; the card under the pointer lifts.',
    rules: [1, 5, 6, 9],
    range: [4, 7, 10],
    tour: [[250, 200], [250, 180], [250, 160], null],
    mount
  });
})();

(() => {
  const hairline = fig => (HL_FX[fig.name] = fig);
  /**
   * Imprimante: a printer with a stack of blank paper in its tray at the back.
   * The week's sheet slides out of the slot in the front, its grid (one line per
   * person, one column per day) already printed, and comes to rest on the
   * output tray; its edge goes bright. The sheet under the pointer lifts off the
   * tray and the week's name goes to the read-out. The slider is how high it lifts.
   *
   * Paint order: the paper tray at the back, the printer body, the output tray,
   * the sheet.
   */
  const {Cam, fit, proj, facing, rings, prism, poly, open, lerp, tween, tset, tval, tdone, mk, solid, put, register, pointer, disposer} =
    HL;

  const BX0 = 0,
    BX1 = 44,
    BY0 = -16,
    BY1 = 14,
    BH = 15; // the body
  const SX0 = 7,
    SX1 = 37,
    SL = 24,
    SZ = 5.2; // the sheet: x range, its length out of the slot, its height
  const ROWS = 6,
    COLS = 5;

  function mount({stage, svg, read}, value) {
    const bag = disposer();
    let lift = value;
    const labels = (() => {
      try {
        return JSON.parse(stage.getAttribute('data-labels') || '[]');
      } catch (e) {
        return [];
      }
    })();
    const C = Cam(45, 0.5, 3.6);
    fit(
      C,
      [
        [BX0, BY0 - 10, BH + 9],
        [BX1, BY0, 0],
        [BX0, BY1 + SL + 2, 0],
        [BX1, BY1 + SL + 2, 0],
        [BX1, BY0, BH]
      ],
      200,
      160
    );
    const P = proj(C),
      front = facing(C);

    // the paper tray at the back, leaning, with its stack of blank sheets
    const slant = (x0, x1, y0, y1, z0, z1) => [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z1), P(x0, y1, z1)];
    mk('path', {d: poly(slant(5, 39, BY0 - 9, BY0 + 1, BH + 9, BH - 1)), class: 'sil'}, svg);
    for (let k = 1; k <= 3; k++)
      mk('path', {d: open([P(7, BY0 - 9 + k * 0.4, BH + 9 - k * 0.6), P(37, BY0 - 9 + k * 0.4, BH + 9 - k * 0.6)]), class: 'nf lo'}, svg);
    // the body: a rounded box, with the slot on its front face and a small panel on top
    const body = solid(svg);
    put(body, prism(P, front, ...rings(BX0, BY0, BX1, BY1, 3, 1.6), 0, BH));
    mk('path', {d: open([P(SX0 - 1, BY1, SZ + 1.2), P(SX1 + 1, BY1, SZ + 1.2)]), class: 'nf'}, svg);
    mk('path', {d: poly([P(30, -12, BH), P(40, -12, BH), P(40, -4, BH), P(30, -4, BH)]), class: 'nf lo'}, svg);
    // the output tray, a thin plate out of the front
    const tray = solid(svg);
    put(tray, prism(P, front, ...rings(SX0 - 2, BY1 - 1, SX1 + 2, BY1 + SL + 1, 1, 0.5), SZ - 1.2, SZ - 0.6));
    // the sheet and its printed grid
    const sheet = solid(svg),
      gridP = mk('path', {class: 'nf lo'}, sheet.g);

    const out = tween(0, 1300),
      now0 = performance.now(),
      up = tween(0);
    tset(out, 1, now0, 300);
    let lastO = -1,
      lastU = -1;
    function draw(o, u) {
      if (Math.abs(o - lastO) < 0.002 && Math.abs(u - lastU) < 0.01) return;
      lastO = o;
      lastU = u;
      const L = SL * o,
        y0 = BY1,
        y1 = BY1 + L,
        z = SZ + u;
      if (L < 0.6) {
        put(sheet, {sil: '', crease: ''});
        gridP.setAttribute('d', '');
        return;
      }
      put(sheet, prism(P, front, ...rings(SX0, y0, SX1, y1, 0.6, 0.3), z - 0.3, z));
      // the grid moves with the sheet: local v is measured from its leading edge
      const at = v => y1 - v,
        d = [];
      for (let k = 0; k <= ROWS; k++) {
        const v = 3 + k * ((SL - 6) / ROWS);
        if (v < L - 0.5) d.push(open([P(SX0 + 2, at(v), z), P(SX1 - 2, at(v), z)]));
      }
      const vEnd = Math.min(L - 0.5, SL - 3);
      if (vEnd > 3)
        for (let c = 0; c <= COLS; c++) {
          const x = c === 0 ? SX0 + 2 : SX0 + 8 + (c - 1) * ((SX1 - SX0 - 10) / (COLS - 1));
          d.push(open([P(x, at(3), z), P(x, at(vEnd), z)]));
        }
      gridP.setAttribute('d', d.join(''));
      sheet.sil.classList.toggle('hi', o >= 0.999);
    }
    const B = register(stage, (_dt, now) => {
      draw(tval(out, now), tval(up, now));
      return !tdone(out, now) || !tdone(up, now);
    });
    bag.add(B.unregister);

    // the sheet's rest place on the tray, never where it is drawn now
    const corners = [P(SX0, BY1, SZ), P(SX1, BY1, SZ), P(SX1, BY1 + SL, SZ), P(SX0, BY1 + SL, SZ)];
    const xs = corners.map(q => q[0]),
      ys = corners.map(q => q[1]);
    const hit = ([x, y]) => x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) - 4 && y <= Math.max(...ys) + 4;
    let act = false;
    function setActive(a) {
      if (a === act) return;
      act = a;
      tset(up, a ? lift : 0, performance.now(), 0);
      read.textContent = a ? labels[0] || 'planning' : 'rest';
      B.wake();
    }
    bag.add(pointer(stage, {move: p => setActive(hit(p)), leave: () => setActive(false)}));
    bag.add(() => svg.replaceChildren());
    read.textContent = 'rest';
    return {
      set: v => {
        lift = v;
        const a = act;
        act = !a;
        setActive(a);
      },
      destroy: bag.dispose
    };
  }

  hairline({
    name: 'imprimante',
    means: 'The week’s planning sheet slides out of the printer onto its tray; the sheet under the pointer lifts.',
    rules: [1, 5, 6, 9],
    range: [4, 8, 12],
    tour: [[160, 230], [200, 250], null],
    mount
  });
})();

/** Joue la figure `name` dans une petite fenêtre au milieu de l'écran, puis `after` (toujours appelé, une fois). */
function fxFilm(name, attrs, caption, {ms = 2900, after} = {}) {
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    after?.();
  };
  const fig = HL_FX[name];
  if (!fig || typeof HL === 'undefined' || scnCalm()) return end();
  document.querySelector('.arch-fx')?._close?.();
  const box = document.createElement('div');
  box.className = 'arch-fx';
  box.setAttribute('role', 'status');
  box.innerHTML = `<div class="arch-card"><div class="hl-etagere arch-stage" data-hairline="${name}"></div><p>${caption}</p></div>`;
  document.body.append(box);
  const stage = box.querySelector('.arch-stage');
  for (const [k, v] of Object.entries(attrs || {})) stage.setAttribute('data-' + k, typeof v === 'string' ? v : JSON.stringify(v));
  HL.inject(document);
  const svg = HL.mk('svg', {viewBox: '0 0 400 320', 'aria-hidden': 'true'}, stage);
  const h = fig.mount({stage, svg, read: {textContent: ''}}, fig.range[1]);
  let t;
  const tap = () => box._close();
  box._close = () => {
    clearTimeout(t);
    document.removeEventListener('pointerdown', tap, true);
    if (box.isConnected) {
      h.destroy();
      box.remove();
    }
    end();
  };
  // un toucher n'importe où ferme le film, sans bloquer ce toucher
  setTimeout(() => box.isConnected && document.addEventListener('pointerdown', tap, true), 0);
  t = setTimeout(() => {
    box.classList.add('out');
    t = setTimeout(box._close, 300);
  }, ms);
}
/** Rapport validé : il s'enroule et part aux archives ; s'il vient d'un travail, la carte du travail rejoint la pile « Fait ». */
function archiveFilm(num, tache) {
  if (tache) {
    const recur = tache.freq && tache.freq.unite !== 'once' && tache.actif !== false;
    const prev = db.taches
      .filter(t => t.derniere && t.id !== tache.id)
      .sort((a, b) => b.derniere.localeCompare(a.derniere))
      .slice(0, 3)
      .map(t => t.titre);
    return fxFilm(
      'fait',
      {labels: prev, recur: recur ? '1' : '0'},
      `<b>${esc(tache.titre)}</b> fait${recur && tache.prochaine ? ` · prochaine fois le ${esc(fmtD(tache.prochaine))}` : ''}<br><small>${esc(num || '')} rangé dans les archives</small>`
    );
  }
  const prev = db.interventions
    .filter(i => live(i) && i.statut === 'terminee' && i.num !== num)
    .sort((a, b) => (b.num || '').localeCompare(a.num || ''))
    .slice(0, 4)
    .reverse()
    .map(i => i.num);
  fxFilm('archive', {labels: [...prev, num]}, `<b>${esc(num || 'Rapport')}</b> rangé dans les archives`);
}
/** Sortie du stock : la caisse sort de l'étagère et la pièce saute sur le bon (ou le rapport). */
function sortieFilm(p, l, q, i) {
  fxFilm(
    'sortie',
    {labels: ['', lieuCode(l), '']},
    `<b>−${esc(num(q))} ${esc(p.unite || 'pce')}</b> ${esc(p.designation)}<br><small>sorti de ${esc(lieuCode(l))}${i ? ` pour ${esc(i.num)}` : ''}</small>`,
    {ms: 2400}
  );
}
/** Impression du planning : la feuille sort de l'imprimante, puis la fenêtre d'impression s'ouvre. */
function printFilm(label, go) {
  fxFilm('imprimante', {labels: [label]}, `<b>${esc(label)}</b> à l’impression`, {ms: 2100, after: go});
}

/* Figures posées dans la page (accueil : le carton des rapports du jour) : montées à la fin de render */
const FX_ON = new Map();
function fxMount() {
  for (const [el, m] of FX_ON) if (!el.isConnected) (m.h.destroy(), FX_ON.delete(el));
  if (typeof HL === 'undefined') return;
  for (const stage of document.querySelectorAll('[data-hairline]')) {
    const fig = HL_FX[stage.dataset.hairline];
    if (!fig || stage.closest('.arch-fx')) continue;
    const sig = stage.dataset.labels + stage.dataset.ids,
      was = FX_ON.get(stage);
    if (was && was.sig === sig && stage.querySelector(':scope > svg')) continue;
    if (was) was.h.destroy();
    stage.querySelectorAll(':scope > svg').forEach(x => x.remove());
    HL.inject(document);
    const svg = HL.mk('svg', {viewBox: '0 0 400 320', 'aria-hidden': 'true'}, stage);
    const out = stage.parentNode.querySelector('.hl-read'),
      first = out ? out.textContent : '',
      names = JSON.parse(stage.dataset.names || '[]'),
      labels = JSON.parse(stage.dataset.labels || '[]');
    const read = {
      set textContent(v) {
        const i = labels.indexOf(v);
        stage._fxIdx = i;
        if (out) out.textContent = i < 0 ? first : names[i] || v;
        stage.style.cursor = i >= 0 ? 'pointer' : '';
      }
    };
    if (!was)
      stage.addEventListener('click', () => {
        const id = JSON.parse(stage.dataset.ids || '[]')[stage._fxIdx];
        if (id) ACT.goto({view: 'interventions', id});
      });
    FX_ON.set(stage, {h: fig.mount({stage, svg, read}, fig.range[1]), sig});
  }
}
/** Accueil : les rapports terminés aujourd'hui, roulés dans le carton (survol = le rapport, clic = l'ouvrir). */
function homeCarton() {
  const today = todayISO(),
    L = db.interventions
      .filter(i => live(i) && i.statut === 'terminee' && i.date === today)
      .sort((a, b) => (a.num || '').localeCompare(b.num || ''))
      .slice(-8);
  const txt = L.length ? `${nbs(L.length, 'rapport terminé', 'rapports terminés')} aujourd’hui` : 'Aucun rapport terminé aujourd’hui';
  return `<div class="hcarton"><div class="hl-etagere hc-stage" data-hairline="archive" data-still="1" data-labels="${esc(JSON.stringify(L.map(i => i.num)))}" data-names="${esc(JSON.stringify(L.map(i => `${i.num} · ${i.titre || 'Sans titre'}`)))}" data-ids="${esc(JSON.stringify(L.map(i => i.id)))}"></div><p class="hl-read">${esc(txt)}</p></div>`;
}
