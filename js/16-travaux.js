'use strict';
/* TriFlow — Page Travaux : gestes et petites animations (décembre 2026, demande de Thomas : « plus simple et plus fun »).
   - Tableau (ordinateur) : glisser une carte d'une colonne à l'autre (souris).
   - Téléphone : glisser une ligne vers la droite = « Je commence », vers la gauche = « Demain ».
   - Une ligne faite se coche et s'en va, les autres remontent ; un nouveau travail s'allume à sa place (tFxSnap / tFxPlay,
     appelés par fillList) ; les compteurs roulent (rollFx) ; « Plus aucun retard » quand le dernier retard est rattrapé.
   - La fiche s'ouvre depuis la carte touchée (growFx).
   Jamais bloquant, rien si « réduire les animations » ou window._noFilm (tests). */
const tCalm = () => !!window._noFilm || matchMedia('(prefers-reduced-motion: reduce)').matches;
const T_EASE = 'cubic-bezier(.2,.8,.2,1)';

/* ---------- Lignes qui bougent quand les données changent ---------- */
const tFxKey = () => [S.view, S.q.taches, S.tf, S.pour, S.tsort, S.wsys, tBoard(), !!S.tpick, S.arch.taches].join('|');
const tFxRev = () => REV + '|' + (CLOUD.ver || 0);
function tDoneToday() {
  const d0 = todayISO(),
    s = new Set();
  for (const i of db.interventions) if (i.tacheId && i.date === d0) s.add(i.tacheId);
  for (const t of db.taches) if ((t.faits || []).some(f => f.date === d0)) s.add(t.id);
  return s;
}
/* tx() change les données avant l'affichage : on compare donc avec l'état du dernier affichage de la liste (tFxSnap.p) */
function tFxSnap() {
  const prev = tFxSnap.p,
    cur = S.view === 'taches' ? {key: tFxKey(), rev: tFxRev(), done: tDoneToday()} : null;
  tFxSnap.p = cur;
  if (!cur || !prev || prev.rev === cur.rev || prev.key !== cur.key || tCalm()) return null;
  const list = $('#list');
  if (!list) return null;
  const els = $$('tr.trow[data-id], .tbc[data-id]', list);
  if (!els.length || els.length > 600) return null;
  const m = new Map(),
    vh = innerHeight;
  for (const e of els) {
    const r = e.getBoundingClientRect(),
      vis = r.bottom > 0 && r.top < vh && r.height > 0;
    m.set(e.dataset.id, {r, c: vis ? e.cloneNode(true) : null});
  }
  return {m, key: prev.key, rev: prev.rev, done: prev.done};
}
function tFxPlay(s) {
  if (!s || s.key !== tFxKey() || s.rev === tFxRev()) return; // seulement quand les données ont changé, pas un filtre
  const list = $('#list');
  if (!list) return;
  const now = $$('tr.trow[data-id], .tbc[data-id]', list),
    ids = new Set(),
    done = tDoneToday(),
    fresh = [];
  // une ligne vient d'être faite : les autres attendent qu'elle soit cochée avant de remonter
  const ids0 = new Set(now.map(e => e.dataset.id)),
    wait = [...s.m].some(([id, o]) => !ids0.has(id) && o.c && done.has(id)) ? 420 : 0;
  for (const e of now) {
    const id = e.dataset.id;
    ids.add(id);
    const o = s.m.get(id);
    if (!o) {
      fresh.push(e);
      continue;
    }
    const r = e.getBoundingClientRect(),
      dx = o.r.left - r.left,
      dy = o.r.top - r.top;
    if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && Math.abs(dy) < innerHeight * 2)
      e.animate([{transform: `translate(${dx}px, ${dy}px)`}, {transform: 'none'}], {
        duration: 380,
        delay: wait,
        easing: T_EASE,
        fill: 'backwards'
      });
    if (done.has(id) && !s.done.has(id)) tFlash(e, 'tk-justdone', 1400);
  }
  // nouveau travail (ou arrivé d'un collègue) : il s'allume à sa place, et on le montre s'il est hors de l'écran
  if (fresh.length && fresh.length <= 5) {
    for (const e of fresh) tFlash(e, 'tk-new', 1700);
    if (fresh.length === 1) {
      const r = fresh[0].getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) fresh[0].scrollIntoView({block: 'center', behavior: 'smooth'});
    }
  }
  // ligne partie : cochée (faite) puis elle glisse et s'efface ; archivée : elle s'efface
  let n = 0;
  for (const [id, o] of s.m)
    if (!ids.has(id) && o.c && n++ < 6) {
      const t = get('taches', id);
      tGhost(o, done.has(id) || (t && t.actif === false && !t.arch));
    }
}
function tFlash(e, cls, ms) {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
  clearTimeout(e._fl);
  e._fl = setTimeout(() => e.classList.remove(cls), ms);
}
function tGhost(o, ok) {
  const r = o.r,
    w = document.createElement('div');
  for (const x of [o.c, ...o.c.querySelectorAll('[data-act], [data-id]')]) {
    x.removeAttribute('data-act');
    x.removeAttribute('data-id');
  }
  w.className = 'tk-ghost' + (ok ? ' ok' : '');
  w.setAttribute('aria-hidden', 'true');
  w.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  if (o.c.tagName === 'TR') {
    const tb = document.createElement('table');
    tb.className = 'tbl';
    tb.appendChild(document.createElement('tbody')).appendChild(o.c);
    w.appendChild(tb);
  } else w.appendChild(o.c);
  if (ok) w.insertAdjacentHTML('beforeend', '<svg class="tk-gck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
  document.body.appendChild(w);
  const a = w.animate(
    ok
      ? [
          {opacity: 1, transform: 'none'},
          {opacity: 1, transform: 'none', offset: 0.5},
          {opacity: 0, transform: 'translateX(56px) scale(.97)'}
        ]
      : [{opacity: 1}, {opacity: 0, transform: 'scale(.97)'}],
    {duration: ok ? 950 : 380, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards'}
  );
  a.onfinish = a.oncancel = () => w.remove();
  setTimeout(() => w.remove(), 1500);
}

/* ---------- Compteurs qui roulent ---------- */
function rollFx(el, old) {
  if (!el || old == null || tCalm()) return;
  const a = parseInt(old, 10),
    b = parseInt(el.textContent, 10);
  if (isNaN(a) || isNaN(b) || a === b) return;
  el.classList.remove('roll-up', 'roll-dn');
  void el.offsetWidth;
  el.classList.add(b < a ? 'roll-dn' : 'roll-up');
}
/* « Plus aucun retard » : le dernier retard vient d'être rattrapé (même filtre « Pour », données changées) */
function tLateWatch(ret) {
  const k = S.pour || '',
    w = tLateWatch.w;
  tLateWatch.w = {ret, k, rev: tFxRev()};
  if (!w || w.k !== k || w.rev === tFxRev() || !(w.ret > 0) || ret !== 0 || CLOUD.warming) return;
  if (tCalm()) {
    toast('Plus aucun retard');
    return;
  }
  $('.nolate')?.remove();
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div class="nolate" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>Plus aucun retard</span></div>'
  );
  const n = $('.nolate');
  setTimeout(() => n?.classList.add('out'), 3200);
  setTimeout(() => n?.remove(), 3800);
}

/* ---------- La fiche s'ouvre depuis la carte ---------- */
function growFx(r) {
  if (!r || !r.width || tCalm() || !['taches', 'interventions'].includes(S.view)) return;
  const el = $('#detail');
  if (!el || el.querySelector('.placeholder')) return;
  const d = el.getBoundingClientRect();
  if (d.width < 40 || d.height < 40) return;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)),
    top = cl(r.top - d.top, 0, d.height - 24),
    bottom = cl(d.bottom - r.bottom, 0, d.height - top - 24),
    left = cl(r.left - d.left, 0, d.width - 24),
    right = cl(d.right - r.right, 0, d.width - left - 24);
  el.getAnimations?.().forEach(a => a.id === 'grow' && a.cancel());
  const a = el.animate(
    [
      {clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round 14px)`, opacity: 0.55},
      {clipPath: 'inset(0px 0px 0px 0px round 14px)', opacity: 1}
    ],
    {duration: 360, easing: T_EASE}
  );
  a.id = 'grow';
}

/* ---------- Actions ---------- */
Object.assign(ACT, {
  tboard(d) {
    setPref('tboard', !!d.v);
    S.tbint = null;
    if (d.v) S.sel.taches = null; // le tableau s'ouvre sans fiche
    S.tpick = null;
    render();
  },
  'tb-int'(d, el) {
    const r = el?.getBoundingClientRect?.();
    S.tbint = d.id;
    S.sel.interventions = d.id;
    S.sel.taches = null;
    fillList();
    fillDetail();
    growFx(r);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && tBoard() && $('#main .split.tbm.has-sel') && !document.querySelector('dialog[open]')) ACT.desel();
});

/* ---------- Tableau : glisser une carte (souris) ---------- */
const TDRAG = {};
const tbAllowed = (kind, col) => (kind === 't' ? col === 'run' || col === 'fait' : kind === 'r' && col === 'fait');
document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.pointerType === 'touch') return;
  const c = e.target.closest?.('.tboard .tbc[data-drag]');
  if (!c || e.target.closest('button, a, input')) return;
  Object.assign(TDRAG, {c, kind: c.dataset.drag, id: c.dataset.id, x: e.clientX, y: e.clientY, on: false, g: null, over: null});
});
document.addEventListener('pointermove', e => {
  if (!TDRAG.c) return;
  const dx = e.clientX - TDRAG.x,
    dy = e.clientY - TDRAG.y;
  if (!TDRAG.on) {
    if (Math.hypot(dx, dy) < 7) return;
    TDRAG.on = true;
    const r = TDRAG.c.getBoundingClientRect(),
      g = TDRAG.c.cloneNode(true);
    g.className += ' tbc-ghost';
    g.removeAttribute('data-id');
    g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px`;
    document.body.appendChild(g);
    TDRAG.g = g;
    TDRAG.r = r;
    TDRAG.c.classList.add('dragging');
    document.body.classList.add('tb-dragging');
    $$('.tboard .tbcol').forEach(col => col.classList.toggle('tb-ok', tbAllowed(TDRAG.kind, col.dataset.col)));
  }
  e.preventDefault();
  TDRAG.g.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-3, Math.min(3, dx / 60))}deg)`;
  const col = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.tboard .tbcol'),
    ok = col && tbAllowed(TDRAG.kind, col.dataset.col) ? col : null;
  if (ok !== TDRAG.over) {
    TDRAG.over?.classList.remove('tb-over');
    ok?.classList.add('tb-over');
    TDRAG.over = ok;
  }
});
function tbDragEnd(drop) {
  const {c, g, over, kind, id, on} = TDRAG;
  for (const k of Object.keys(TDRAG)) delete TDRAG[k];
  if (!on) return;
  document.body.classList.remove('tb-dragging');
  $$('.tboard .tbcol').forEach(col => col.classList.remove('tb-ok', 'tb-over'));
  c?.classList.remove('dragging');
  // le clic qui suit le lâcher n'ouvre pas la carte
  const eat = ev => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  document.addEventListener('click', eat, {capture: true, once: true});
  setTimeout(() => document.removeEventListener('click', eat, {capture: true}), 300);
  const col = drop && over ? over.dataset.col : '';
  if (!col) {
    // retour à sa place
    if (g) g.animate([{transform: g.style.transform}, {transform: 'none'}], {duration: 220, easing: T_EASE}).onfinish = () => g.remove();
    return;
  }
  g?.remove();
  if (kind === 't') {
    const t = get('taches', id);
    if (col === 'run') startTache(t);
    else doTache(t);
  } else if (kind === 'r') interventionDialog(getInt(id));
}
document.addEventListener('pointerup', () => TDRAG.c && tbDragEnd(true));
document.addEventListener('pointercancel', () => TDRAG.c && tbDragEnd(false));
document.addEventListener('keydown', e => e.key === 'Escape' && TDRAG.on && tbDragEnd(false));

/* ---------- Téléphone : glisser une ligne (droite = Je commence, gauche = Demain) ---------- */
const TSW = {};
const SW_MIN = 90;
document.addEventListener(
  'touchstart',
  e => {
    if (e.touches.length !== 1 || S.view !== 'taches' || S.tpick || S.arch.taches || !matchMedia('(max-width: 760px)').matches) return;
    const row = e.target.closest?.('#list tr.trow[data-act=select]');
    if (!row || e.target.closest('button')) return;
    const t = get('taches', row.dataset.id);
    if (!t || t.actif === false) return;
    const p = e.touches[0];
    Object.assign(TSW, {row, t, x: p.clientX, y: p.clientY, mode: '', dx: 0, lab: null});
  },
  {passive: true}
);
document.addEventListener(
  'touchmove',
  e => {
    if (!TSW.row) return;
    const p = e.touches[0],
      dx = p.clientX - TSW.x,
      dy = p.clientY - TSW.y;
    if (!TSW.mode) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) return swEnd(false);
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      TSW.mode = 'h';
      const r = TSW.row.getBoundingClientRect();
      TSW.lab = document.createElement('div');
      TSW.lab.className = 'sw-lab';
      TSW.lab.setAttribute('aria-hidden', 'true');
      TSW.lab.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
      TSW.lab.innerHTML = `<span class="sw-a">${icon('wrench')}${openRun(TSW.t) ? 'Continuer' : 'Je commence'}</span><span class="sw-b">Demain${icon('calendar')}</span>`;
      document.body.appendChild(TSW.lab);
      TSW.row.classList.add('swiping');
    }
    if (e.cancelable) e.preventDefault();
    TSW.dx = dx;
    const v = dx > 0 ? Math.min(dx, 160) : Math.max(dx, -160);
    $$(':scope > td', TSW.row).forEach(td => (td.style.transform = `translateX(${v}px)`));
    TSW.lab.classList.toggle('r', dx > 0);
    TSW.lab.classList.toggle('l', dx < 0);
    TSW.lab.classList.toggle('arm', Math.abs(dx) >= SW_MIN);
  },
  {passive: false}
);
document.addEventListener('touchend', () => TSW.row && swEnd(true));
document.addEventListener('touchcancel', () => TSW.row && swEnd(false));
function swEnd(act) {
  const {row, t, dx, lab, mode} = TSW;
  for (const k of Object.keys(TSW)) delete TSW[k];
  if (!mode) return;
  const tds = $$(':scope > td', row),
    go = act && Math.abs(dx) >= SW_MIN;
  const back = () => {
    tds.forEach(td => {
      td.style.transition = 'transform .22s ' + T_EASE;
      td.style.transform = '';
    });
    setTimeout(() => {
      tds.forEach(td => (td.style.transition = ''));
      row.classList.remove('swiping');
      lab?.remove();
    }, 240);
  };
  // le toucher qui finit le geste n'ouvre pas la fiche
  const eat = ev => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  document.addEventListener('click', eat, {capture: true, once: true});
  setTimeout(() => document.removeEventListener('click', eat, {capture: true}), 400);
  if (!go) return back();
  tds.forEach(td => {
    td.style.transition = 'transform .2s ease-in';
    td.style.transform = `translateX(${dx > 0 ? 110 : -110}%)`;
  });
  setTimeout(() => {
    row.classList.remove('swiping');
    lab?.remove();
    tds.forEach(td => (td.style.cssText = ''));
    if (dx > 0) {
      const run = openRun(t);
      if (run) interventionDialog(run);
      else startTache(t);
    } else tLater(t);
  }, 200);
}
/* « Demain » : le travail passe au prochain jour ouvrable */
function tLater(t) {
  if (!t) return;
  const d = nextWorkday();
  tx(() => {
    t.prochaine = d;
  });
  render();
  toast(`Pour ${dayLbl(d)}`, '', true);
}
