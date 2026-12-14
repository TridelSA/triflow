'use strict';
/* TriFlow — Accueil (ordinateur) : l'usine dessinée, le magasin vivant, les retards par âge, le préventif des deux semaines,
   trois chiffres, le fil de l'atelier, le mot du jour et l'écran d'atelier (plein écran pour la télé de l'atelier). */

/* ---------- Les zones de l'usine : lettres KKS (directives Tridel) → partie de l'usine ---------- */
const USINE = [
  {z: 'fosse', n: 'Fosse et réception des déchets', p: ['EA', 'EN', 'EP', 'EG', 'EK']},
  {z: 'four', n: 'Fours, grilles et mâchefers', p: ['HF', 'HH', 'HL', 'HD', 'ET', 'EU']},
  {z: 'chaud', n: 'Chaudières', p: ['HA', 'HB', 'HC']},
  {z: 'fumees', n: 'Traitement des fumées', p: ['HN', 'HS', 'HT', 'HU']},
  {z: 'vapeur', n: 'Eau et vapeur', p: ['L']},
  {z: 'turbine', n: 'Turbine et alternateur', p: ['M']},
  {z: 'elec', n: 'Électricité et commande', p: ['A', 'B', 'C']},
  {z: 'eau', n: 'Eau et refroidissement', p: ['G', 'P']},
  {z: 'cad', n: 'Chauffage à distance', p: ['N']},
  {z: 'aux', n: 'Bâtiment et services', p: ['Q', 'S', 'U', 'Z']}
];
/** La zone d'un filtre « Installation » écrit « HF,HH,… » (choisi en cliquant l'usine). */
const uzOf = w => USINE.find(u => u.p.join(',') === w) || null;
const uzFor = code => {
  const s = sysEff(code);
  return s ? USINE.find(u => u.p.some(p => s.startsWith(p))) : null;
};
/** Travaux ouverts par zone : en retard, cette semaine, à faire. */
function uzCounts() {
  const c = Object.fromEntries(USINE.map(u => [u.z, {late: 0, week: 0, all: 0}]));
  for (const t of db.taches) {
    if (!live(t) || t.actif === false) continue;
    const k = t.kksId && getKks(t.kksId),
      u = k && uzFor(k.code);
    if (!u) continue;
    const x = c[u.z],
      key = tKey(t);
    x.all++;
    if (key === 'retard' || key === 'vieux') x.late++;
    else if (key === 'semaine') x.week++;
  }
  return c;
}
const uzLine = (u, x) =>
  `${u.n} · ${x.late ? `${x.late} en retard` : x.week ? `${x.week} cette semaine` : x.all ? nbs(x.all, 'travail à faire', 'travaux à faire') : 'rien à faire'}`;
/* Le dessin : une coupe de l'usine, de la fosse à la cheminée ; en dessous, les sous-sols techniques.
   Chaque zone prend la couleur de ses travaux (rouge = en retard, jaune = cette semaine). */
const UZ_SHAPE = {
  fosse: ['M16 200V104h96v96z', 'M28 200l10-46h52l10 46M16 92h96M48 92v26M44 118h8', [64, 132], ['Fosse', 64, 196]],
  four: ['M112 200v-84h92v84z', 'M124 116l22 30h20l22-30M126 176l66-14M126 188l66-14', [158, 132], ['Four', 158, 112]],
  chaud: ['M204 200V40h92v160z', 'M220 60v120M232 60v120M244 60v120M256 60v120M268 60v120M280 60v120', [250, 30], ['Chaudière', 250, 52]],
  fumees: [
    'M296 200v-104h144v104z',
    'M310 120h36v64h-36zM356 120h30v64h-30zM398 108a14 10 0 0128 0v76h-28zM446 200V16h16v184',
    [368, 86],
    ['Fumées', 340, 112]
  ],
  vapeur: ['M476 200v-84h56v84z', 'M488 140h32M488 156h32M488 172h32', [504, 106], ['Vapeur', 504, 196]],
  turbine: ['M532 200v-84h92v84zM540 116l12-40h52l12 40', 'M548 170l14-22h36l14 22zM552 96h48', [578, 66], ['Turbine', 578, 112]],
  elec: ['M16 244v-36h152v36z', 'M40 214v24M56 214v24M72 214v24M120 216l-8 12h10l-8 12', [92, 226], ['Électricité', 92, 252]],
  eau: ['M168 244v-36h152v36z', 'M196 226a22 8 0 0044 0M260 214v24M276 214v24', [244, 226], ['Eau', 244, 252]],
  cad: ['M320 244v-36h152v36z', 'M340 222h112M340 232h112', [396, 226], ['Chauffage à distance', 396, 252]],
  aux: ['M472 244v-36h152v36z', 'M496 216h16v20h-16zM532 216h16v20h-16zM568 216h16v20h-16z', [548, 226], ['Services', 548, 252]]
};
function usineSVG(big = false) {
  const c = uzCounts();
  const zones = USINE.map(u => {
    const [area, det, [lx, ly], [lb, tx, ty]] = UZ_SHAPE[u.z],
      x = c[u.z],
      tone = x.late ? 'bad' : x.week ? 'warn' : x.all ? 'some' : '';
    return `<g class="uz ${tone}" data-uz="${u.z}" data-act="uz" tabindex="0" role="button" aria-label="${esc(uzLine(u, x))}"><title>${esc(uzLine(u, x))}</title><path class="uz-a" d="${area}"/><path class="uz-d" d="${det}"/><text class="uz-t" x="${tx}" y="${ty}">${lb}</text>${
      x.late
        ? `<g class="uz-n" transform="translate(${lx} ${ly})"><circle r="9"/><text dy="3.5">${x.late > 99 ? '99+' : x.late}</text></g>`
        : ''
    }</g>`;
  }).join('');
  return `<svg class="usine${big ? ' big' : ''}" viewBox="0 0 640 260" role="group" aria-label="L’usine : cliquer une partie pour voir ses travaux">
    <path class="u-flow" d="M64 150H158H250V120H368V60H454V20"/><path class="u-flow st" d="M296 70H476V130H504"/><path class="u-flow st" d="M578 186V206"/>
    ${zones}<path class="u-ground" d="M8 203H632"/></svg>`;
}
/* Une partie de l'usine dont un retard vient d'être rattrapé (depuis la dernière visite de l'accueil) passe au vert un instant.
   Le compte des retards par partie est gardé pour la session (sessionStorage tf-uz : même après un rechargement). */
function uzFixed(calm) {
  const now = Object.fromEntries(Object.entries(uzCounts()).map(([z, x]) => [z, x.late]));
  let prev = null;
  try {
    prev = JSON.parse(sessionStorage.getItem('tf-uz') || 'null');
    sessionStorage.setItem('tf-uz', JSON.stringify(now));
  } catch (e) {}
  if (!prev || calm) return;
  for (const [z, n] of Object.entries(now)) {
    const k = (prev[z] || 0) - n,
      g = k > 0 && $(`.usine [data-uz="${z}"]`);
    if (!g) continue;
    g.classList.add('uz-ok');
    g._keep = el => el.classList.add('uz-ok'); // une mise à jour de la page pendant l'animation ne la coupe pas
    setTimeout(() => {
      g.classList.remove('uz-ok');
      g._keep = null;
    }, 2600);
    const r = $('.uz-read'),
      u = USINE.find(x => x.z === z);
    if (r && u) r.textContent = `${u.n} : ${nbs(k, 'retard rattrapé', 'retards rattrapés')}`;
  }
}
function homeUsine() {
  const c = uzCounts(),
    late = Object.values(c).reduce((a, x) => a + x.late, 0);
  return `<section class="btile hu"><div class="bt-h"><h2>L’usine</h2><span class="hu-leg"><i class="bad"></i>en retard<i class="warn"></i>cette semaine</span></div>
    ${usineSVG()}<p class="uz-read" aria-live="polite">${late ? `${nbs(late, 'travail en retard', 'travaux en retard')} rattaché${late > 1 ? 's' : ''} à l’usine · survoler une partie` : 'Survoler une partie de l’usine'}</p></section>`;
}

/* ---------- Retards par âge : une barre, cliquer une part ouvre ces travaux ---------- */
function homeRetard(T) {
  const B = [
    ['moins d’un mois', 0, 30, 'retard'],
    ['1 à 3 mois', 30, 91, 'retard'],
    ['3 à 12 mois', 91, 366, 'retard'],
    ['plus d’un an', 366, 1e9, 'vieux']
  ].map(b => ({b, n: 0}));
  let tot = 0;
  for (const t of T) {
    if (!t.prochaine) continue;
    const a = -daysTo(t.prochaine);
    if (a <= 0) continue;
    tot++;
    B.find(x => a >= x.b[1] && a < x.b[2]).n++;
  }
  if (!tot) return '';
  return `<div class="hr-age"><div class="hr-bar" role="group" aria-label="Travaux en retard selon leur âge">${B.map((x, i) =>
    x.n
      ? `<button class="s${i}" style="flex:${x.n}" data-act="ret-go" data-f="${x.b[3]}" title="${esc(`${x.n} en retard de ${x.b[0]}`)}" aria-label="${esc(`${x.n} en retard de ${x.b[0]}`)}"></button>`
      : ''
  ).join('')}</div><div class="hr-leg">${B.map((x, i) =>
    x.n ? `<button data-act="ret-go" data-f="${x.b[3]}"><i class="s${i}"></i>${esc(x.b[0])} <b>${x.n}</b></button>` : ''
  ).join('')}</div></div>`;
}

/* ---------- Préventif des deux semaines : les travaux récurrents posés sur leur jour ---------- */
function homePrev(T) {
  const today = todayISO(),
    days = Array.from({length: 14}, (_, i) => isoAdd(today, i)),
    rec = T.filter(t => !isPetit(t) && t.prochaine && t.prochaine >= today && t.prochaine <= days[13]).sort((a, b) =>
      a.prochaine.localeCompare(b.prochaine)
    ),
    DJ = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
  const by = new Map(days.map(d => [d, []]));
  for (const t of rec) by.get(t.prochaine).push(t);
  const max = Math.max(1, ...[...by.values()].map(l => l.length));
  const cells = days
    .map((d, i) => {
      const l = by.get(d),
        wd = new Date(d + 'T12:00:00').getDay(),
        we = wd === 0 || wd === 6;
      return `<li class="${i === 0 ? 'today' : ''}${we ? ' we' : ''}${wd === 1 && i ? ' mon' : ''}" title="${esc(l.length ? l.map(t => t.titre).join(' · ') : 'Rien de prévu')}"><span class="hp-c" style="--h:${l.length / max}">${l.length || ''}</span><small>${i === 0 ? 'auj.' : DJ[wd]}<br>${+d.slice(8)}</small></li>`;
    })
    .join('');
  return `<section class="btile hp"><div class="bt-h"><h2>Préventif qui arrive</h2><span class="bt-meta">${nbs(rec.length, 'travail', 'travaux')} en 2 semaines</span></div>
    <ol class="hp-strip">${cells}</ol>
    ${
      rec.length
        ? `<ul class="bt-rows">${rec
            .slice(0, 4)
            .map(t => {
              const k = getKks(t.kksId);
              return `<li><button class="br-l" data-act="goto" data-view="taches" data-id="${t.id}"><i class="d"></i><span class="t">${esc(t.titre)}</span>${k ? `<span class="kk">${esc(k.code)}</span>` : ''}</button><span class="br-r muted">${t.prochaine === today ? 'auj.' : fmtD(t.prochaine)}</span></li>`;
            })
            .join('')}</ul>`
        : '<p class="bt-empty">Aucun préventif dans les deux semaines</p>'
    }</section>`;
}

/* ---------- Trois chiffres : rapports terminés, préventif à jour, pièces sorties ---------- */
function homeStats(T) {
  const today = todayISO(),
    ym = today.slice(0, 7),
    pm = isoAdd(ym + '-01', -1).slice(0, 7),
    mo = m => MOIS_L[+m.slice(5) - 1];
  const reps = m => db.interventions.filter(i => live(i) && i.statut === 'terminee' && (i.date || '').slice(0, 7) === m).length;
  const outs = m =>
    db.mouvements.reduce(
      (a, x) => a + ((x.date || '').slice(0, 7) === m && x.qte < 0 && !/^Déplacé|^Fusion/.test(x.motif || '') ? -x.qte : 0),
      0
    );
  const rec = T.filter(t => !isPetit(t) && t.prochaine),
    late = rec.filter(t => daysTo(t.prochaine) < 0).length,
    pct = rec.length ? Math.round((100 * (rec.length - late)) / rec.length) : 100;
  const cmp = (a, b, m) => (a === b ? `autant qu’en ${m}` : `${a > b ? '+' : '−'}${num(Math.abs(a - b))} par rapport à ${m}`);
  const r0 = reps(ym),
    r1 = reps(pm),
    o0 = Math.round(outs(ym)),
    o1 = Math.round(outs(pm));
  const cell = (lbl, n, sub, suf = '') =>
    `<div class="hs"><span class="hs-l">${lbl}</span><b class="hs-n"><span class="cu" data-n="${n}">${num(n)}</span>${suf}</b><span class="hs-s">${sub}</span></div>`;
  return `<section class="hstats">${cell(`Rapports terminés en ${mo(ym)}`, r0, cmp(r0, r1, mo(pm)))}${cell(
    'Préventif à jour',
    pct,
    rec.length ? `${late} en retard sur ${rec.length}` : 'aucun travail récurrent',
    ' %'
  )}${cell(`Pièces sorties en ${mo(ym)}`, o0, cmp(o0, o1, mo(pm)))}</section>`;
}

/* ---------- Le mot du jour : une consigne du responsable, affichée jusqu'à la date choisie ---------- */
const motNow = () => {
  const m = db.reglages.mot;
  return m && m.t && (!m.until || m.until >= todayISO()) ? m : null;
};
function motHTML(cls = '') {
  const m = motNow();
  if (!m) return '';
  const who = m.by ? getPers(m.by) : null;
  return `<div class="hmot ${cls}"><p>${esc(m.t)}</p><span class="hm-by">${who ? esc(persName(who)) + ' · ' : ''}${m.until ? `jusqu’au ${fmtD(m.until)}` : ''}${
    niveau() >= 1 ? `<button class="link" data-act="mot">Modifier</button>` : ''
  }</span></div>`;
}
function motDialog() {
  const m = db.reglages.mot || {};
  dialog({
    title: 'Mot du jour',
    saveLabel: 'Afficher',
    del: m.t ? {label: 'Retirer', soft: true} : null,
    body: `<label class="fld"><span>Consigne pour l’équipe</span><textarea name="t" rows="3" maxlength="280" placeholder="Ex. : Révision de la ligne 2 lundi, prévoir les EPI">${esc(m.t || '')}</textarea></label>
      <label class="fld"><span>Affiché jusqu’au</span><input type="date" name="until" value="${esc(m.until && m.until >= todayISO() ? m.until : isoAdd(todayISO(), 1))}"></label>`,
    onSave(f) {
      const t = f.elements.t.value.trim();
      if (!t) throw new Error('Écrivez la consigne.');
      tx(() => {
        db.reglages.mot = {t, until: f.elements.until.value || '', by: meId() || '', at: new Date().toISOString()};
      });
      render();
    },
    onOpen(d) {
      const b = d.querySelector('[data-del]');
      if (b)
        b.onclick = () => {
          tx(() => {
            db.reglages.mot = null;
          });
          d.close();
          render();
        };
    }
  });
}

/* ---------- La météo d'aujourd'hui (Lausanne) ---------- */
function wxToday() {
  if (typeof prevOf !== 'function') return '';
  if (!PREV) loadPrev();
  const w = prevOf(todayISO());
  return w
    ? `<span class="hw" title="Météo à Lausanne aujourd’hui">${wxIcon(w.code, 30)}<b>${Math.round(w.max)}°</b><span>${Math.round(w.min)}° · ${esc(WX_L[wxKind(w.code)])}${w.pp >= 30 ? ` · pluie ${w.pp} %` : ''}</span></span>`
    : '';
}

/* ---------- Le magasin vivant : la rangée du dernier mouvement ; les derniers mouvements y passent un par un ---------- */
const HOME = {i: 0, timer: 0, key: '', last: '', counted: false, fil: null, filSeen: null, kiosk: 0, kp: 0};
function homeMvs() {
  const rows = etgAllRows(),
    at = new Map();
  for (const R of rows) for (const u of R.units) for (const arr of Object.values(u.lvs)) for (const x of arr) at.set(x.l.id, R);
  const mvs = db.mouvements
    .filter(m => !/^Fusion/.test(m.motif || '') && getPiece(m.pieceId))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 40);
  return {at, mvs, live: mvs.filter(m => at.has(m.lieuId)).slice(0, 6)};
}
function homeMagasin() {
  const H = homeMvs(),
    first = H.live[0],
    R = first ? H.at.get(first.lieuId) : null,
    last = H.mvs.slice(0, 4),
    live_p = db.pieces.filter(live);
  const when = d => (d.slice(0, 10) === todayISO() ? 'auj. ' + d.slice(11, 16) : fmtD(d.slice(0, 10)));
  return `<section class="btile bt-p hm"><div class="bt-h"><h2>Le magasin</h2><span class="bt-meta">${nbs(live_p.length, 'pièce', 'pièces')}</span><button class="bt-go" data-act="nav" data-view="pieces">Ouvrir ›</button></div>
    <form class="bt-find" data-form="acc-find" role="search"><span>${icon('search')}</span><input name="q" type="search" placeholder="Chercher une pièce" aria-label="Chercher une pièce" autocomplete="off"></form>
    ${R ? `<div class="hm-stage">${etgStage(R, [first.lieuId], `${etgName(R)} · ${R.salle}`, 'hm-e')}</div>` : ''}
    ${
      last.length
        ? `<ul class="bp-list hm-list">${last
            .map(m => {
              const p = getPiece(m.pieceId),
                k = H.live.indexOf(m);
              return `<li${k >= 0 ? ` data-mv="${k}"` : ''}><button data-act="goto" data-view="pieces" data-id="${p.id}"><span class="bp-q ${m.qte < 0 ? 'out' : 'in'}">${m.qte < 0 ? '−' : '+'}${num(Math.abs(m.qte))}</span><span class="bp-t">${esc(p.designation)}</span><span class="bp-d">${when(m.date || '')}</span></button></li>`;
            })
            .join('')}</ul>`
        : '<p class="bt-empty">Aucun mouvement pour l’instant</p>'
    }
    <div class="bt-foot"><button class="btn small" data-act="quick-move" data-type="sortie">${icon('move')}Mouvement</button></div></section>`;
}
/** Un pas du magasin vivant : la caisse du mouvement sort avec « −2 Courroie… ». */
function magTick(reset) {
  const box = $('.hm-stage');
  if (!box || document.hidden) return;
  const H = homeMvs();
  if (!H.live.length) return;
  if (reset) HOME.i = 0;
  const k = HOME.i++ % H.live.length,
    m = H.live[k],
    R = H.at.get(m.lieuId),
    p = getPiece(m.pieceId);
  let stage = box.querySelector('[data-hairline]');
  if (!stage || !stage.dataset.ids.includes(m.lieuId)) {
    box.innerHTML = etgStage(R, [m.lieuId], `${etgName(R)} · ${R.salle}`, 'hm-e');
    hlMount();
    stage = box.querySelector('[data-hairline]');
  }
  if (!stage) return;
  const on = HL_ON.get(stage),
    ids = JSON.parse(stage.dataset.ids || '[]'),
    labels = JSON.parse(stage.dataset.labels || '[]'),
    i = ids.indexOf(m.lieuId);
  $$('.hm-list li').forEach(li => li.classList.toggle('on', li.dataset.mv === String(k)));
  if (!on || !on.h.show || i < 0) return;
  const note = `${labels[i].split(' · ')[0]} · ${m.qte < 0 ? '−' : '+'}${num(Math.abs(m.qte))} ${p.designation}`;
  stage._hlNote = [labels[i], note];
  on.h.show(i);
  const out = box.querySelector('.hl-read');
  if (out) out.textContent = note;
}

/* ---------- Le fil de l'atelier : qui a fait quoi, en direct (journal) ---------- */
const relT = at => {
  const s = (Date.now() - new Date(at).getTime()) / 1000;
  return s < 60
    ? 'à l’instant'
    : s < 3600
      ? `il y a ${Math.round(s / 60)} min`
      : s < 86400
        ? `il y a ${Math.round(s / 3600)} h`
        : fmtD(at.slice(0, 10));
};
const filName = n => {
  const w = String(n || '').split(/\s+/);
  return niceName(w[0] || '');
};
function homeFil() {
  return `<section class="btile hf"><div class="bt-h"><h2>Fil de l’atelier</h2><span class="hf-live" title="Mis à jour en direct"><i></i>en direct</span></div><ul class="hf-list" data-fil>${filItems()}</ul></section>`;
}
function filItems() {
  const L = HOME.fil || [];
  if (!L.length) return `<li class="bt-empty">${HOME.fil ? 'Rien de neuf pour l’instant' : 'Chargement…'}</li>`;
  return L.slice(0, 7)
    .map(
      e =>
        `<li class="${HOME.filSeen && !HOME.filSeen.has(e.id) ? 'new' : ''}"><span class="hf-t"><b>${esc(filName(e.nom))}</b> ${esc(e.txt)}</span><span class="hf-w">${relT(e.at)}</span></li>`
    )
    .join('');
}
let filBusy = false;
async function filRefresh() {
  if (filBusy || (!$('[data-fil]') && !$('#kiosk'))) return;
  filBusy = true;
  try {
    let L = [];
    try {
      L = (await JRN.query({limit: 12})).filter(e => e.act !== 'bulk');
    } catch (e) {}
    if (!L.length) {
      /* sans journal (hors ligne) : les derniers rapports terminés et mouvements connus */
      L = [
        ...db.interventions
          .filter(i => live(i) && i.statut === 'terminee' && i.date)
          .map(i => ({id: 'i' + i.id, at: i.date + 'T12:00:00', nom: '', txt: `Rapport ${i.num} terminé : ${i.titre || ''}`})),
        ...db.mouvements
          .filter(m => m.date && getPiece(m.pieceId))
          .slice(0, 20)
          .map(m => ({
            id: 'm' + m.id,
            at: m.date,
            nom: '',
            txt: `${m.qte < 0 ? 'Sortie' : 'Entrée'} de ${num(Math.abs(m.qte))} ${getPiece(m.pieceId).designation}`
          }))
      ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 12);
    }
    if (HOME.fil) HOME.filSeen = new Set(HOME.fil.map(e => e.id));
    HOME.fil = L;
    const el = $('[data-fil]');
    if (el) el.innerHTML = filItems();
    if ($('#kiosk')) kioskPaint();
  } finally {
    filBusy = false;
  }
}

/* ---------- Après chaque affichage de l'accueil : chiffres qui montent, magasin vivant, fil ---------- */
function homeAfter() {
  const on = S.view === 'accueil' && $('.hgrid');
  if (!on) {
    clearInterval(HOME.timer);
    HOME.timer = 0;
    if (FX_ON.size) fxMount(); // libère le carton de l'accueil quitté
    return;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!HOME.counted) {
    HOME.counted = true;
    if (!calm)
      $$('.cu[data-n]').forEach(el => {
        const n = +el.dataset.n,
          t0 = performance.now();
        if (!n) return;
        const step = t => {
          const k = Math.min(1, (t - t0) / 900);
          el.textContent = num(Math.round(n * (1 - Math.pow(1 - k, 3))));
          if (k < 1) requestAnimationFrame(step);
        };
        el.textContent = '0';
        requestAnimationFrame(step);
      });
  }
  if (!HOME.fil) filRefresh();
  fxMount();
  uzFixed(calm);
  const newest = db.mouvements[0]?.id || '';
  if (!calm && !HOME.timer) {
    HOME.timer = setInterval(() => magTick(), 4200);
    setTimeout(() => magTick(true), 900);
  } else if (newest !== HOME.last && HOME.last) setTimeout(() => magTick(true), 300);
  HOME.last = newest;
}

/* ---------- Écran d'atelier : plein écran, gros caractères, l'usine, les urgences, la journée et le fil tournent ---------- */
const KIOSK_P = ['usine', 'urgences', 'jour', 'fil'];
function kioskOpen() {
  if ($('#kiosk')) return;
  const k = document.createElement('div');
  k.id = 'kiosk';
  k.className = 'kiosk';
  k.setAttribute('role', 'dialog');
  k.setAttribute('aria-label', 'Écran d’atelier');
  document.body.append(k);
  HOME.kp = 0;
  kioskPaint();
  if (!HOME.fil) filRefresh();
  try {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } catch (e) {}
  HOME.kiosk = setInterval(() => {
    HOME.kp = (HOME.kp + 1) % KIOSK_P.length;
    kioskPaint();
  }, 20000);
}
function kioskClose() {
  clearInterval(HOME.kiosk);
  $('#kiosk')?.remove();
  try {
    if (document.fullscreenElement) document.exitFullscreen();
  } catch (e) {}
}
function kioskPaint() {
  const k = $('#kiosk');
  if (!k) return;
  const today = todayISO(),
    dt = new Date(),
    T = db.taches.filter(t => live(t) && t.actif !== false && !openRun(t)),
    late = T.filter(t => ['retard', 'vieux'].includes(tKey(t))).sort(urgSort),
    week = T.filter(t => tKey(t) === 'semaine').sort(urgSort),
    p = KIOSK_P[HOME.kp];
  let body = '';
  if (p === 'usine') body = `<h2>L’usine</h2>${usineSVG(true)}`;
  else if (p === 'urgences')
    body = `<h2>À faire en premier</h2><ul class="k-list">${
      [...week.map(t => [t, 'warn']), ...late.slice(0, 8).map(t => [t, 'bad'])]
        .slice(0, 9)
        .map(([t, tone]) => {
          const kk = getKks(t.kksId);
          return `<li class="${tone}"><i></i><span>${esc(t.titre)}</span><small>${kk ? esc(kk.code) + ' · ' : ''}${tone === 'bad' ? lateLbl(-daysTo(t.prochaine)) + ' de retard' : fmtD(t.prochaine)}</small></li>`;
        })
        .join('') || '<li>Rien d’urgent</li>'
    }</ul>`;
  else if (p === 'jour') {
    const it = db.plan.filter(x => x.date === today),
      by = new Map();
    for (const x of it) {
      const pe = getPers(x.who);
      if (!pe) continue;
      if (!by.has(pe.id)) by.set(pe.id, [pe, []]);
      by.get(pe.id)[1].push((x.tacheId ? get('taches', x.tacheId)?.titre : x.text) || '');
    }
    body = `<h2>Aujourd’hui au planning</h2>${
      by.size
        ? `<ul class="k-day">${[...by.values()]
            .slice(0, 14)
            .map(([pe, l]) => `<li><b>${esc(pe.nom || persName(pe))}</b><span>${esc(l.filter(Boolean).join(' · '))}</span></li>`)
            .join('')}</ul>`
        : '<p class="k-empty">Rien de noté au planning aujourd’hui</p>'
    }`;
  } else body = `<h2>Fil de l’atelier</h2><ul class="hf-list k-fil">${filItems()}</ul>`;
  k.innerHTML = `<header class="k-h"><div><b class="k-clock">${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}</b><span>${DAYN[(dt.getDay() + 6) % 7]} ${dt.getDate()} ${MOIS_L[dt.getMonth()]} · semaine ${isoWeek(today)}</span></div>${wxToday()}<div class="k-n"><span><b>${late.length}</b> en retard</span><span><b>${week.length}</b> cette semaine</span></div><button class="btn" data-act="kiosk-close">Quitter</button></header>
    ${motHTML('k-mot')}<div class="k-b k-${p}">${body}</div>
    <nav class="k-dots">${KIOSK_P.map((x, i) => `<button class="${i === HOME.kp ? 'on' : ''}" data-act="kiosk-go" data-i="${i}" aria-label="${x}"></button>`).join('')}</nav>`;
}
