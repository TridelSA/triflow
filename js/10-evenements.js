'use strict';
/* TriFlow — Actions (ACT), événements du navigateur et démarrage. (Fichiers chargés dans l'ordre par index.html.) */
/* =====================================================================
   ÉVÉNEMENTS
   ===================================================================== */
const ACT = {
  scan: () => scanDialog(),
  /* GPS de l'usine (15-gps) */
  'gps-pick': d => gpsPickDialog(d.k),
  'gps-swap'() {
    [S.gpsFrom, S.gpsTo] = [S.gpsTo, S.gpsFrom];
    render();
  },
  'gps-floor'(d) {
    S.gpsF = d.f || '';
    render();
  },
  'gps-place': () => gpsPlaceDialog(),
  'gps-place-stop'() {
    S.gpsPlace = '';
    render();
  },
  'gps-reload': () => gpsLoad(true),
  pweek(d) {
    const n = +d.n;
    S.pweek = n ? isoAdd(S.pweek || planWeek(), n) : planWeek();
    S.pday = null;
    render();
  },
  pday(d) {
    S.pday = +d.i;
    render();
  },
  'plan-pick'(d) {
    S.ppick = S.ppick === d.id ? null : d.id;
    render();
  },
  'plan-met'(d) {
    S.pmet = d.m || '';
    render();
  },
  'plan-add'(d, t) {
    if (S.ppick) {
      placeTask(S.ppick, d.who, d.date);
      return;
    }
    /* Un seul texte par case : si la case a déjà du texte, on le modifie au lieu d'ajouter un nouveau bloc */
    const ex = planTextItem(d.who, d.date);
    if (ex) {
      if (PLAN_TYPE()) {
        const c = $(`.wkgrid .pc[data-who="${CSS.escape(d.who)}"][data-date="${d.date}"]`) || t;
        planInline(c, d.who, d.date, ex, c.querySelector(`.pit[data-id="${ex.id}"]`));
      } else planDialog(d.who, d.date, ex);
      return;
    }
    if (PLAN_TYPE()) planInline(t, d.who, d.date, null);
    else planDialog(d.who, d.date, null);
  },
  /* Téléphone : case de la semaine touchée = sa petite fenêtre (le texte, ou le choix quand il y a plusieurs choses) */
  'pm-cell'(d) {
    if (S.ppick) {
      placeTask(S.ppick, d.who, d.date);
      return;
    }
    const items = db.plan.filter(x => x.who === d.who && x.date === d.date);
    if (items.length < 2) return planDialog(d.who, d.date, items[0] || null);
    const p = getPers(d.who),
      row = PLAN_ROWS.find(r => r[0] === d.who);
    dialog({
      title: `${esc(p ? persName(p) : row ? row[1] : '')} · ${dayLbl(d.date)}`,
      info: true,
      saveLabel: 'Fermer',
      body: `<div class="pmlist2">${items
        .map(x => {
          const t = x.tacheId ? get('taches', x.tacheId) : null;
          return `<button type="button" class="btn pm-it" data-pm-it="${x.id}">${icon(t ? 'check' : 'edit')}<span>${esc(t ? t.titre : x.text)}${t && x.text ? `<small>${esc(x.text)}</small>` : ''}</span></button>`;
        })
        .join(
          ''
        )}${planTextItem(d.who, d.date) ? '' : `<button type="button" class="btn small" data-pm-it="">${icon('plus')}Ajouter un texte</button>`}</div>`,
      onOpen(f, dl) {
        dl.querySelectorAll('[data-pm-it]').forEach(
          b =>
            (b.onclick = () => {
              dl.close();
              const x = db.plan.find(y => y.id === b.dataset.pmIt);
              setTimeout(() => planDialog(d.who, d.date, x || null), 0);
            })
        );
      }
    });
  },
  'plan-del'(d) {
    const x = db.plan.find(y => y.id === d.id);
    if (!x) return;
    const t = x.tacheId ? get('taches', x.tacheId) : null;
    tx(() => {
      db.plan = db.plan.filter(y => y.id !== d.id);
    });
    render();
    toast(`${t ? t.titre : 'Texte'} retiré du planning`, '', true);
  },
  'plan-edit'(d, t) {
    const x = db.plan.find(y => y.id === d.id);
    if (!x) return;
    if (S.ppick) {
      placeTask(S.ppick, x.who, x.date);
      return;
    }
    if (PLAN_TYPE() && !x.tacheId) planInline(t.closest('.pc'), x.who, x.date, x, t);
    else planDialog(x.who, x.date, x);
  },
  'plan-side'() {
    S.pside = !S.pside;
    try {
      localStorage.setItem('tf-pside', S.pside ? '1' : '0');
    } catch (e) {}
    setPref('pside', S.pside);
    render();
  },
  'plan-hide': () => planHideDialog(),
  'plan-pr'(d, t) {
    planPrSet(d.id, !t.classList.contains('on'));
    render();
  },
  'plan-abs'() {
    setPref('planAbs', pref('planAbs', true) === false);
    render();
  },
  'nac-save': () => nacSave(),
  'dessin-save': ({k}) => {
    if (niveau() < 1) return toast('Réservé aux responsables', 'bad');
    const v = ($(`.dz-g input[name="dz-${k}"]`)?.value || '')
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
    tx(() => {
      db.reglages.dessins = {...(db.reglages.dessins || {}), [k]: v};
    });
    render();
    toast('Mots enregistrés : les dessins suivent', '', true);
  },
  'ray-see': ({k}) => {
    S.rayK = k;
    render();
  },
  'nac-add': () => nacSave([...nacNames(), 'Nacelle ' + (nacNames().length + 1)]),
  'nac-del': ({i}) => nacNames().length > 1 && nacSave(nacNames().filter((_, k) => k !== +i)),
  'acc-plan': () => accPlanDialog(),
  pvue(d) {
    setPref('planVue', d.v === 'all' ? '' : d.v);
    render();
  },
  navplus(d, t) {
    const s2 = $('#navsheet'),
      mp = getPers(meId()),
      w = $('#ns-who');
    if (w)
      w.innerHTML = mp || CLOUD.user ? `<b>${esc(mp ? persName(mp) : 'Mon compte')}</b><small>${esc(CLOUD.user?.email || '')}</small>` : '';
    s2.hidden = !s2.hidden;
    t.setAttribute('aria-expanded', String(!s2.hidden));
  },
  /* Accueil : une équipe → ses travaux (filtre sur le groupe) */
  /* Bandeau sous l'en-tête */
  'photo-open'(d) {
    if (!d.col) return;
    const x = get(d.col, d.id);
    photoViewer(
      d.path,
      x
        ? () => {
            tx(() => {
              x.photos = (x.photos || []).filter(p => p.path !== d.path);
            });
            render();
            toast('Photo retirée', '', true);
          }
        : null
    );
  },
  signal: d => signalDialog(d?.kks),
  'dem-ok'(d) {
    const t = get('taches', d.id);
    if (!t?.demande) return;
    tx(() => {
      t.demande = {...t.demande, ok: true, okBy: meId() || '', okAt: new Date().toISOString()};
    });
    render();
    toast('Demande acceptée : elle est dans les travaux à faire.', '', true);
  },
  'quick-out'(d) {
    const p = getPiece(d.id);
    if (p) quickMove(p);
  },
  'pour-set-go'(d) {
    S.pour = d.v || '';
    S.tf = '';
    S.back = [];
    go('taches');
  },
  wsys: () => sysPickDialog(),
  uz(d, el) {
    const u = USINE.find(x => x.z === (el.closest('[data-uz]') || el).dataset.uz);
    if (!u) return;
    if ($('#kiosk')) kioskClose();
    S.wsys = u.p.join(',');
    S.pour = '';
    S.tf = '';
    S.back = [];
    go('taches');
  },
  'ret-go'(d) {
    S.tf = d.f;
    S.pour = '';
    S.wsys = '';
    S.back = [];
    go('taches');
  },
  mot: () => motDialog(),
  kiosk: () => kioskOpen(),
  'kiosk-close': () => kioskClose(),
  'kiosk-go'(d) {
    HOME.kp = +d.i;
    kioskPaint();
  },
  'wsys-clear'() {
    S.wsys = '';
    fillList();
    fillDetail();
  },
  'pour-set'(d) {
    S.pour = d.v || '';
    if (S.view === 'interventions') S.ryear = null;
    render();
  },
  hband(d) {
    S.back = [];
    S.tf = d.f;
    S.sel.taches = null;
    go('taches');
  },
  'plan-print'(d) {
    // plus de vérification ni de « semaine prête » avant d'imprimer (retirées à la demande de Thomas, décembre 2026)
    const a3 = d.f === 'a3';
    document.body.classList.add('land');
    document.body.classList.toggle('a3', a3);
    printFilm(`Planning, semaine ${isoWeek(S.pweek || planWeek())}`, () =>
      doPrint(fitSheet(planSheetHTML(), a3 ? 396 : 277, a3 ? 271 : 188))
    );
  },
  me: () => meDialog(),
  help: () => helpDialog(),
  'pv-tab'(d) {
    S.pvtab = d.v;
    fillDetail();
  },
  'p-all'(d) {
    S.pAll = S.pAll === d.id ? null : d.id;
    fillDetail();
  },
  'pour-all'() {
    S.pour = '';
    S.ryear = null;
    render();
  },
  'name-ints'(d) {
    S.q.interventions = d.name;
    S.statut = 'toutes';
    S.arch.interventions = false;
    S.ryear = null;
    go('interventions');
  },
  recaler(d) {
    const t = get('taches', d.id);
    if (!t) return;
    const today = todayISO();
    tx(() => {
      if (t.freq.unite === 'once') t.prochaine = today;
      else {
        let n = t.prochaine;
        while (n < today) n = addFreq(n, t.freq.n, t.freq.unite);
        t.prochaine = n;
      }
    });
    render();
    toast(`Prochaine fois : ${fmtD(t.prochaine)}`, '', true);
  },
  'ls-k'(d) {
    S.lsk = d.k;
    render();
  },
  'ls-v'(d) {
    S.lsv = d.v;
    render();
  },
  'ls-xl': () => lsXl(),
  'ls-edit': d => tacheDialog(get('taches', d.id)),
  // cocher / décocher une ligne : fait aujourd'hui, par moi (sans rapport : c'est une liste)
  'ls-done'(d) {
    const t = get('taches', d.id);
    if (!t) return;
    const open = t.actif !== false;
    tx(() => {
      if (open) {
        t.actif = false;
        t.faits = [...(t.faits || []), {date: todayISO(), who: meId() ? [meId()] : []}];
      } else {
        t.actif = true;
        t.faits = (t.faits || []).slice(0, -1);
      }
    });
    render();
    toast(open ? 'Fait' : 'Remis à faire', '', true);
  },
  // la ligne devient un travail habituel de la GMAO (À faire, rapport à la fin) ; elle quitte la liste
  'ls-gmao'(d) {
    const t = get('taches', d.id);
    if (!t || niveau() < 1) return;
    tx(() => {
      t.gmao = 1;
    });
    render();
    toast('Passé dans la GMAO : il est maintenant dans « À faire »', '', true);
  },
  wtab(d) {
    if (d.w === 'listes') {
      go('listes');
      return;
    }
    const q = S.q[S.view === 'taches' ? 'taches' : 'interventions'] || '';
    if (['taches', 'interventions'].includes(S.view)) S.q.taches = S.q.interventions = q;
    if (d.w === 'afaire') {
      S.tf = '';
      go('taches');
      return;
    }
    S.statut = d.w === 'encours' ? 'actives' : 'terminee';
    S.ryear = null;
    S.sel.interventions = null;
    go('interventions');
  },
  'trav-import': () => travImportDialog(),
  tsort(d) {
    S.tsort = d.k || '';
    render();
  },
  /* Choisir plusieurs travaux */
  'tpick-on'() {
    S.tpick = new Set();
    S.sel.taches = null;
    render();
  },
  'tpick-off'() {
    S.tpick = null;
    render();
  },
  tpick(d) {
    if (!S.tpick) return;
    S.tpick.has(d.id) ? S.tpick.delete(d.id) : S.tpick.add(d.id);
    render();
  },
  'tpick-all'() {
    const ids = filteredTaches().map(t => t.id);
    S.tpick = ids.every(id => S.tpick.has(id)) ? new Set() : new Set(ids);
    render();
  },
  'tpick-who'() {
    const ts = [...S.tpick].map(id => get('taches', id)).filter(Boolean);
    if (!ts.length) return;
    const gs = db.listes.groupes.filter(g => db.personnes.some(p => p.groupe === g && p.actif !== false && live(p))),
      ps = db.personnes.filter(p => p.actif !== false && live(p)).sort(persSort),
      fs = db.listes.fournisseurs.filter(n => !(db.listes.fournArch || []).includes(n));
    dialog({
      title: `Donner ${ts.length} ${plural(ts.length, 'travail', 'travaux')} à…`,
      saveLabel: 'Donner',
      body: `<label>Pour qui ?<select name="who"><option value="">N’importe qui</option><optgroup label="Corps de métier">${gs.map(g => opt('g:' + g, g, '')).join('')}</optgroup><optgroup label="Personne">${ps.map(p => opt('p:' + p.id, persName(p), '')).join('')}</optgroup>${fs.length ? `<optgroup label="Entreprise">${fs.map(n => opt('f:' + n, n, '')).join('')}</optgroup>` : ''}</select></label>`,
      onSave(f) {
        const id = val(f, 'who'),
          assign = id ? {type: {g: 'groupe', p: 'personne', f: 'four'}[id[0]], v: id.slice(2)} : {type: 'groupe', v: ''};
        tx(() => ts.forEach(t => (t.assign = {...assign})));
        render();
        toast(
          `${ts.length} ${plural(ts.length, 'travail donné', 'travaux donnés')} à ${id ? assignLabel(assign) : 'n’importe qui'}`,
          '',
          true
        );
      }
    });
  },
  'tpick-prio'() {
    const ts = [...S.tpick].map(id => get('taches', id)).filter(t => t && isPetit(t));
    if (!ts.length) return toast('Les travaux qui reviennent n’ont pas d’urgence', 'bad');
    dialog({
      title: `Urgence de ${ts.length} ${plural(ts.length, 'travail', 'travaux')}`,
      saveLabel: 'Changer',
      body: `<div class="pills" role="radiogroup" aria-label="Urgence">${['basse', 'normale', 'haute'].map(k => sp('prio', k, PRIO[k][0], 'normale', 'p-' + k)).join('')}</div>`,
      onSave(f) {
        const pr = f.querySelector('input[name=prio]:checked')?.value || 'normale';
        tx(() => ts.forEach(t => (t.prio = pr)));
        render();
        toast(`Urgence changée : ${PRIO[pr][0].toLowerCase()}`, '', true);
      }
    });
  },
  'tpick-arch'() {
    const ts = [...S.tpick].map(id => get('taches', id)).filter(t => t && !t.arch);
    if (!ts.length) return;
    tx(() => ts.forEach(t => (t.arch = todayISO())));
    S.tpick = new Set();
    render();
    toast(`${ts.length} ${plural(ts.length, 'travail archivé', 'travaux archivés')}`, '', true);
  },
  tf(d) {
    if (S.view !== 'taches') {
      S.tf = d.f || '';
      S.back = [];
      go('taches');
      return;
    }
    S.tf = d.f || '';
    S.sel.taches = null;
    fillList();
    fillDetail();
  },
  pmore() {
    S.plimit += 300;
    fillList();
  },
  'ploc-set'(d) {
    S.ploc = d.v;
    S.plimit = 200;
    S.sel.pieces = null;
    fillList();
    fillDetail();
  },
  'ploc-clear'() {
    S.ploc = '';
    S.plimit = 200;
    S.sel.pieces = null;
    fillList();
    fillDetail();
  },
  fab(d, t) {
    const m = $('#fab .fab-menu');
    m.hidden = !m.hidden;
    t.setAttribute('aria-expanded', String(!m.hidden));
  },
  ryear(d) {
    S.statut = 'toutes';
    S.ryear = d.y;
    S.sel.interventions = null;
    fillList();
    fillDetail();
  },
  rmore(d) {
    S.rmore = d.k;
    fillList();
  },
  'four-ints'(d) {
    S.q.interventions = d.name;
    S.statut = 'toutes';
    S.arch.interventions = false;
    S.ryear = 'all';
    go('interventions');
  },
  dups: () => dupDialog(),
  'xl-pieces': () => xlPieces(),
  'xl-ints': () => xlInts(),
  'xl-taches': () => xlTaches(),
  'xl-kks': () => xlKks(),
  arch(d) {
    const x = get(d.col, d.id);
    if (!x) return;
    try {
      archiveItem(d.col, x);
    } catch (e) {
      toast(e.message, 'bad');
    }
  },
  unarch(d) {
    const x = get(d.col, d.id);
    if (x) unarchiveItem(d.col, x);
  },
  'arch-view'(d) {
    S.arch[d.v] = !S.arch[d.v];
    S.sel[d.v] = null;
    render();
    winTo(0);
  },
  'four-arch'(d) {
    tx(() => {
      db.listes.fournisseurs = db.listes.fournisseurs.filter(x => x !== d.name);
      if (!db.listes.fournArch.includes(d.name)) db.listes.fournArch.push(d.name);
    });
    S.fourOpen = null;
    render();
    toast(`« ${d.name} » archivé (les pièces gardent leur valeur)`, '', true);
  },
  'four-unarch'(d) {
    tx(() => {
      db.listes.fournArch = db.listes.fournArch.filter(x => x !== d.name);
      if (!db.listes.fournisseurs.includes(d.name)) db.listes.fournisseurs.push(d.name);
      db.listes.fournisseurs.sort(coll.compare);
    });
    render();
    toast(`« ${d.name} » restauré`);
  },
  'hard-del'(d) {
    if (!canDel()) {
      toast('Seuls les cadres peuvent supprimer définitivement.', 'bad');
      return;
    }
    const x = get(d.col, d.id);
    if (!x || !HARD[d.col]) return;
    const [lbl, more] = HARD_LBL[d.col];
    const name = d.col === 'interventions' ? `${x.num} · ${x.titre || ''}` : d.col === 'pieces' ? `${x.ref} · ${x.designation}` : x.titre;
    confirmDialog(
      `Supprimer ${lbl} définitivement ?`,
      `« ${esc(name)} » sera effacé et ne pourra pas être restauré depuis les archives. ${more}`,
      'Supprimer',
      () => HARD[d.col](x)
    );
  },
  jtype(d) {
    S.jf = {...(S.jf || {}), col: d.k};
    S.jlim = 100;
    render();
  },
  jmore() {
    S.jlim = (S.jlim || 100) + 100;
    jrnRefresh();
  },
  'new-access'() {
    if (!canDel()) {
      toast('Réservé aux cadres.', 'bad');
      return;
    }
    accessDialog();
  },
  'four-del'(d) {
    if (!canDel()) {
      toast('Seuls les cadres peuvent supprimer définitivement.', 'bad');
      return;
    }
    confirmDialog(
      'Supprimer le fournisseur',
      `« ${esc(d.name)} » sera retiré définitivement de la liste. Les pièces gardent le nom écrit dans leur fiche.`,
      'Supprimer',
      () => {
        tx(() => {
          db.listes.fournArch = db.listes.fournArch.filter(x => x !== d.name);
        });
        render();
      }
    );
  },
  menu(d, t) {
    const l = t.nextElementSibling,
      open = l.hidden;
    closeMenus(l);
    l.hidden = !open;
    t.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const r = t.getBoundingClientRect(),
      h = l.offsetHeight;
    l.style.right = Math.max(8, innerWidth - r.right) + 'px';
    l.style.top = (r.bottom + 6 + h > innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : r.bottom + 6) + 'px';
    l.querySelector('button')?.focus();
  },
  nav: d => {
    S.back = [];
    /* « Pièces » quand on y est déjà = retour à l'accueil du magasin */
    if (d.view === 'pieces' && S.view === 'pieces') S.sel.pieces = null;
    if (d.view === 'pieces') S.pall = false;
    if (d.view === 'pieces' && S.view === 'pieces') S.pnav = S.ploc = '';
    go(d.view);
  },
  /* Pièces, « Parcourir » : ouvrir / fermer une branche, choisir (installation, équipement, emplacement, tout), revenir */
  'pt-tog'(d) {
    if (S.pexp.has(d.k)) for (const x of [...S.pexp]) x.startsWith(d.k) && S.pexp.delete(x);
    else S.pexp.add(d.k);
    fillList();
  },
  'pt-sel'(d) {
    S.pnav = d.nav || '';
    S.ploc = d.loc || '';
    S.pall = !!d.all;
    S.plimit = 200;
    S.sel.pieces = null;
    fillList();
    fillDetail();
    $('#list')?.scrollTo?.(0, 0);
  },
  'pt-home'() {
    S.pnav = S.ploc = '';
    S.pall = false;
    S.q.pieces = '';
    const i = $('#q-pieces');
    if (i) i.value = '';
    S.sel.pieces = null;
    fillList();
    fillDetail();
  },
  /* Téléphone : de l'accueil « Le magasin » à la liste complète des pièces */
  pall() {
    S.pall = true;
    fillList();
    winTo(0);
  },
  desel() {
    S.sel[S.view] = null;
    if (S.view === 'taches') S.tbint = null;
    fillList();
    fillDetail();
    winTo(0);
  },
  'nav-back'() {
    const b = S.back.pop();
    if (!b) return;
    Object.assign(S, {view: b.view, sel: b.sel, q: b.q, sys: b.sys, sysExp: b.sysExp, psort: b.psort, plimit: b.plimit});
    closeSearch();
    render();
    requestAnimationFrame(() => {
      const l = $('#list');
      if (l) l.scrollTop = b.ls;
      winTo(b.y);
      const si = document.querySelector('.page-head input[type=search]');
      if (si && b.q[si.dataset.search]) {
        /* recherche conservée */
      }
    });
  },
  select(d, el) {
    const r = el?.getBoundingClientRect?.();
    if (S.view === 'taches') S.tbint = null;
    S.sel[S.view] = d.id;
    fillList();
    fillDetail();
    scrollDetail();
    if (typeof growFx === 'function') growFx(r);
  },
  etg(d) {
    S.etg = d.k;
    fillList();
    fillDetail();
  },
  'etg-show'(d) {
    S.etg = document.querySelector('.eg-row.open .eg-rh')?.dataset.k === d.k && !S.sel.lieux ? '' : d.k; // recliquer = refermer
    S.sel.lieux = null;
    render();
  },
  ipick(d, el) {
    if (S.ipick === d.k && el?.classList.contains('on')) return;
    S.ipick = d.k;
    const sc = $('.pv-etg .pv-scene');
    if (sc && sc._v) sc._travel = true;
    fillDetail();
  },
  petg(d, el) {
    if (S.petg === d.k && el?.classList.contains('on')) return;
    S.petg = d.k;
    // dans la fenêtre de sortie ouverte par un scan : redessiner cet endroit-là (pas la fiche derrière)
    const qw = el?.closest('.qm-where');
    if (qw?._p) {
      qw.innerHTML = etgPieceHTML(qw._p);
      hlMount();
      return;
    }
    const sc = $('.pv-etg .pv-scene');
    if (sc && sc._v) sc._travel = true; // la caméra voyage d'un endroit à l'autre
    fillDetail();
  },
  grand(d) {
    setPref('grand', !!d.v);
    applyBig(!!d.v);
    render();
  },
  theme(d) {
    setPref('theme', d.v);
    applyTheme(d.v);
    render();
  },
  goto(d) {
    if (d.view !== S.view || S.sel[d.view] !== d.id) {
      S.back.push({
        view: S.view,
        sel: {...S.sel},
        q: {...S.q},
        sys: S.sys,
        sysExp: new Set(S.sysExp),
        psort: S.psort,
        plimit: S.plimit,
        y: winY(),
        ls: $('#list')?.scrollTop || 0
      });
      if (S.back.length > 20) S.back.shift();
    }
    $('#gq').value = '';
    go(d.view, d.id);
  },
  tab(d) {
    S.tab[S.view] = d.tab;
    fillDetail();
  },
  'sys-sel'(d) {
    const c = d.sys || '';
    S.q.kks = '';
    S.sel.kks = null;
    if (c && c !== '?' && c.length < 3) {
      if (S.sysExp.has(c) && S.sys === c) {
        S.sysExp.delete(c);
        for (const x of [...S.sysExp]) if (x.startsWith(c)) S.sysExp.delete(x);
      } else {
        S.sysExp.add(c[0]);
        S.sysExp.add(c);
      }
    }
    if (c.length === 3) {
      S.sysExp.add(c[0]);
      S.sysExp.add(c.slice(0, 2));
    }
    S.sys = c;
    S.sysAuto = null;
    if (S.view !== 'kks') go('kks');
    else {
      fillList();
      fillDetail();
      scrollDetail();
    }
  },
  kgrp(d) {
    S.grpOpen.has(d.g) ? S.grpOpen.delete(d.g) : S.grpOpen.add(d.g);
    fillDetail();
  },
  'k-all'(d) {
    S.kAll = S.kAll === d.id ? null : d.id;
    fillDetail();
  },
  'kks-back'() {
    S.sel.kks = null;
    fillList();
    fillDetail();
  },
  opt(d) {
    S.opt = d.sec;
    go('options');
  },
  'quick-move': d => moveDialog(null, d.type),
  'new-piece': () => pieceDialog(),
  'edit-piece': d => pieceDialog(getPiece(d.id)),
  move: d => moveDialog(getPiece(d.id), d.type),
  'add-place': d => addPlaceDialog(getPiece(d.id)),
  'hist-all'(d) {
    S.histAll = S.histAll === d.id ? null : d.id;
    fillDetail();
  },
  'unlink-lieu'(d) {
    const p = getPiece(d.piece);
    tx(() => (p.stock = p.stock.filter(s => !(s.lieuId === d.id && !s.qte))));
    fillList();
    fillDetail();
    toast('Emplacement retiré de la pièce');
  },
  'unlink-kks'(d) {
    const p = getPiece(d.piece),
      k = getKks(d.id);
    tx(() => (p.kks = p.kks.filter(id => id !== d.id)));
    fillList();
    fillDetail();
    toast(`Lien ${p.ref} ↔ ${k?.code || ''} retiré`);
  },
  'new-salle': () => salleDialog(),
  'edit-salle': d => salleDialog(getSalle(d.id)),
  'del-salle'(d) {
    const s = getSalle(d.id);
    if (!s) return;
    const ids = new Set(db.lieux.filter(l => l.salleId === s.id).map(l => l.id));
    const n = db.pieces.filter(p => p.stock.some(x => ids.has(x.lieuId) && x.qte > 0)).length;
    if (n) {
      toast(
        `Impossible : ${n > 1 ? `${n} pièces sont encore rangées` : '1 pièce est encore rangée'} dans ${salleCode(s)}. Déplacez-les d’abord.`
      );
      return;
    }
    confirmDialog(
      `Supprimer ${esc(salleCode(s))}`,
      `Le local ${esc(salleCode(s))}${ids.size ? ` et ses ${ids.size > 1 ? `${ids.size} emplacements vides seront supprimés` : 'son emplacement vide sera supprimé'}` : ' sera supprimé'}.`,
      'Supprimer',
      () => {
        tx(() => {
          db.pieces.forEach(p => {
            if (p.stock.some(x => ids.has(x.lieuId))) p.stock = p.stock.filter(x => !ids.has(x.lieuId));
          });
          db.lieux = db.lieux.filter(l => !ids.has(l.id));
          db.salles = db.salles.filter(x => x.id !== s.id);
        });
        render();
        toast(`Local ${salleCode(s)} supprimé`);
      }
    );
  },
  'new-lieu': d => lieuDialog(null, d.salle),
  'del-lieux-vides'(d) {
    if (!canDel()) return;
    const s = getSalle(d.salle),
      ls = db.lieux.filter(l => l.salleId === d.salle && live(l) && lieuVide(l));
    if (!s || !ls.length) return;
    confirmDialog(
      `Supprimer ${ls.length > 1 ? `${ls.length} emplacements vides` : 'l’emplacement vide'}`,
      `Dans ${esc(salleCode(s))} : ${ls
        .slice(0, 12)
        .map(l => esc(pathOf(l).join(' / ') || 'Dans la salle'))
        .join(', ')}${ls.length > 12 ? '…' : ''}. Plus aucune pièce n’y est rangée.`,
      'Supprimer',
      () => {
        lieuxDelete(ls.map(l => l.id));
        render();
        toast(`${ls.length > 1 ? `${ls.length} emplacements supprimés` : 'Emplacement supprimé'}`, '', true);
      }
    );
  },
  'edit-lieu': d => lieuDialog(getLieu(d.id)),
  'gen-series': d => seriesDialog(d.salle),
  'import-lieux': () => importLieuxDialog(),
  'labels-list': () => pieceLabelsDialog(filteredPieces().map(p => p.id)),
  'labels-one': d => pieceLabelsDialog([d.id]),
  'labels-here': d =>
    pieceLabelsDialog(
      contentsOf(d.id)
        .filter(x => x.qte > 0)
        .map(x => x.p.id)
    ),
  'labels-loc': d =>
    locLabelsDialog(
      String(d.ids || '')
        .split(',')
        .filter(Boolean)
    ),
  'new-int': d => interventionDialog(null, d.kks),
  'new-tache': d => newTacheDialog(d.kks),
  'edit-tache': d => tacheDialog(get('taches', d.id)),
  'do-tache': d => doTache(get('taches', d.id)),
  'start-tache': d => startTache(get('taches', d.id)),
  pallw() {
    S.pallw = !S.pallw;
    S.pmine = false;
    render();
  },
  pmine() {
    S.pmine = true;
    S.pallw = false;
    render();
  },
  /* « Pas fait hier » : c'est fait (rapport d'aujourd'hui) ou remis au prochain jour ouvrable */
  'pf-done'(d) {
    const x = db.plan.find(y => y.id === d.id),
      t = x && get('taches', x.tacheId);
    if (t) doTache(t, {who: [x.who]});
  },
  'pf-move'(d) {
    const x = db.plan.find(y => y.id === d.id);
    if (!x) return;
    const nd = nextWorkday();
    tx(() => db.plan.push({id: uid(), date: nd, who: x.who, tacheId: x.tacheId, text: x.text || ''}));
    render();
    toast(`Remis au planning ${dayLbl(nd).toLowerCase()}`, '', true);
  },
  'plan-done'(d) {
    const x = db.plan.find(y => y.id === d.id);
    if (!x) return;
    const t = x.tacheId ? get('taches', x.tacheId) : null;
    const who = db.plan.filter(y => y.date === x.date && (t ? y.tacheId === t.id : y.text === x.text) && getPers(y.who)).map(y => y.who);
    if (t) doTache(t, {who, date: x.date, text: x.text});
    else {
      interventionDialog(null, null, null, {who, date: x.date});
      setTimeout(() => {
        const f = document.querySelector('dialog[open] form');
        if (f && f.elements.titre && !f.elements.titre.value) f.elements.titre.value = x.text.split('\n')[0].slice(0, 120);
      }, 50);
    }
  },
  'print-taches': () => doPrint(tachesSheetHTML()),
  'edit-int': d => interventionDialog(getInt(d.id)),
  'print-int': d => doPrint(reportHTML(getInt(d.id))),
  'print-piece': d => doPrint(pieceSheetHTML(getPiece(d.id))),
  'pers-ints'(d) {
    const p = getPers(d.id);
    S.q.interventions = p.nom;
    S.statut = 'toutes';
    S.ryear = null;
    S.arch.interventions = false;
    go('interventions');
  },
  'new-kks': () => kksDialog(),
  'edit-kks': d => kksDialog(getKks(d.id)),
  'import-kks': () => importKksDialog(),
  'four-open'(d) {
    S.fourOpen = S.fourOpen === d.name ? null : d.name;
    const y = winY();
    render();
    winTo(y);
  },
  'four-pieces'(d) {
    S.back.push({
      view: S.view,
      sel: {...S.sel},
      q: {...S.q},
      sys: S.sys,
      sysExp: new Set(S.sysExp),
      psort: S.psort,
      plimit: S.plimit,
      y: winY(),
      ls: 0
    });
    S.q.pieces = d.name;
    go('pieces');
  },
  'link-four'() {
    let np = 0;
    tx(() => {
      np = linkFournisseurs();
    });
    render();
    toast(`${nbs(np, 'pièce reliée', 'pièces reliées')} à au moins un fournisseur`);
  },
  'new-pers': () => persDialog(),
  password: () => passwordDialog(),
  async logout() {
    await IDB.del(CLOUD.cacheKey());
    await CLOUD.sb.auth.signOut();
    location.reload();
  },
  'cloud-off'() {
    confirmDialog(
      'Revenir aux données du navigateur',
      'Ce poste n’utilisera plus la base partagée. Les données de la base ne sont pas supprimées.',
      'Revenir',
      () => {
        try {
          localStorage.removeItem('gmao-cloud');
        } catch (e) {}
        location.reload();
      }
    );
  },
  'push-local'() {
    let d = null;
    try {
      d = JSON.parse(localStorage.getItem(KEY));
    } catch (e) {}
    if (!d) return toast('Aucune donnée locale trouvée.', 'bad');
    confirmDialog(
      'Envoyer dans la base',
      `Le contenu de la base sera remplacé par les données de ce navigateur (${(d.pieces || []).length} pièces, ${(d.interventions || []).length} rapports, ${(d.taches || []).length} tâches).`,
      'Envoyer',
      () => {
        db = migrate(d);
        db.meta.demo = false;
        save();
        S.sel = {};
        go('accueil');
        toast('Données envoyées dans la base');
      }
    );
  },
  'new-four': () => fourDialog(),
  'edit-four': d => fourDialog(d.name),
  'edit-pers': d => persDialog(getPers(d.id)),
  'list-del'(d) {
    const v = db.listes[d.list][+d.i];
    tx(() => db.listes[d.list].splice(+d.i, 1));
    render();
    toast(`« ${v} » retiré de la liste`);
  },
  'export-json'() {
    download(`triflow-sauvegarde-${todayISO()}.json`, JSON.stringify(db, null, 1), 'application/json');
    toast('Sauvegarde téléchargée');
  },
  'import-json'() {
    if (!canDel()) {
      toast('Réservé aux cadres.', 'bad');
      return;
    }
    $('#file-json').value = '';
    $('#file-json').click();
  },
  'export-csv-stock': exportStock,
  'export-csv-int': exportInts,
  'export-csv-kks': exportKksLinks,
  'clear-demo'() {
    confirmDialog(
      'Effacer les exemples',
      'Les pièces, emplacements, repères et rapports d’exemple seront supprimés. Le personnel du planning, les réglages et les listes sont conservés.',
      'Effacer',
      () => {
        const r = db.reglages,
          li = db.listes,
          staff = db.personnes.filter(p => p.src === 'planning');
        db = blank();
        db.reglages = r;
        db.listes = li;
        db.personnes = staff;
        db.meta.staffV = 1;
        save();
        S.sel = {};
        go('accueil');
        toast('Exemples effacés, personnel conservé');
      }
    );
  },
  'clear-all'() {
    if (!canDel()) {
      toast('Réservé aux cadres.', 'bad');
      return;
    }
    confirmDialog(
      'Tout effacer',
      'Toutes les données de ce navigateur seront supprimées. Exportez d’abord une sauvegarde si vous voulez pouvoir les récupérer.',
      'Tout effacer',
      () => {
        const r = db.reglages,
          li = db.listes;
        db = blank();
        db.reglages = r;
        db.listes = li;
        save();
        S.sel = {};
        go('accueil');
        toast('Données effacées');
      }
    );
  },
  'load-demo'() {
    confirmDialog('Recharger les exemples', 'Les données actuelles seront remplacées par les données d’exemple.', 'Remplacer', () => {
      const r = db.reglages;
      db = seed();
      db.reglages = r;
      save();
      S.sel = {};
      go('accueil');
      toast('Exemples rechargés');
    });
  }
};
const FORMS = {
  // Travaux › Listes : une ligne par travail tapé (on peut en coller plusieurs, une par ligne)
  'ls-add'(f) {
    const l = String(f.t.value || '')
      .split(/\n/)
      .map(x => x.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!l.length) return;
    const v = n => String(f[n]?.value || '').trim(),
      lieu = v('lieu');
    lsAdd(f.dataset.k, l, {lieu, ajout: v('ajout'), pour: v('pour'), urg: !!f.urg?.checked, rem: v('rem')});
    // on garde « Où ? » (souvent plusieurs travaux au même endroit), le reste repart à zéro
    f.t.value = '';
    if (f.rem) f.rem.value = '';
    if (f.pour) f.pour.value = '';
    if (f.urg) f.urg.checked = false;
    if (f.ajout) f.ajout.value = todayISO();
    render();
    const li = $('.ls-x input[name=lieu]');
    if (li) li.value = lieu;
    $('#ls-new')?.focus();
    toast(l.length > 1 ? `${l.length} travaux ajoutés` : 'Ajouté à la liste', '', true);
  },
  /* Accueil : chercher une pièce → page Pièces avec la recherche déjà faite */
  'acc-find'(f) {
    S.q.pieces = val(f, 'q');
    S.sel.pieces = null;
    S.back = [];
    go('pieces');
    const i = document.querySelector('.page-head input[type=search]');
    if (i) i.value = S.q.pieces;
  },
  'link-kks'(f) {
    const p = getPiece(f.dataset.piece),
      raw = val(f, 'kks');
    if (!raw) return;
    const k = findKks(raw);
    if (!k) return toast('Repère inconnu : choisissez-le dans la liste proposée.', 'bad');
    if (p.kks.includes(k.id)) return toast(`${k.code} est déjà lié.`, 'bad');
    tx(() => p.kks.push(k.id));
    fillList();
    fillDetail();
    $('#detail input[name=kks]')?.focus();
    toast(`${p.ref} liée à ${k.code}`);
  },
  'link-piece'(f) {
    const k = getKks(f.dataset.kks),
      raw = val(f, 'piece');
    if (!raw) return;
    const p = findPiece(raw);
    if (!p) return toast('Pièce inconnue : choisissez-la dans la liste proposée.', 'bad');
    if (p.kks.includes(k.id)) return toast(`${p.ref} est déjà liée.`, 'bad');
    tx(() => p.kks.push(k.id));
    fillList();
    fillDetail();
    $('#detail input[name=piece]')?.focus();
    toast(`${p.ref} liée à ${k.code}`);
  },
  'list-add'(f) {
    const key = f.dataset.list,
      v = val(f, 'v');
    if (!v) return;
    if (db.listes[key].some(x => norm(x) === norm(v))) return toast('Déjà dans la liste.', 'bad');
    tx(() => db.listes[key].push(v));
    render();
    $(`form[data-list="${key}"] input`)?.focus();
    toast(`« ${v} » ajouté`);
  },
  cloud(f) {
    const url = val(f, 'url').replace(/\/+$/, ''),
      key = val(f, 'key');
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url))
      return toast('L’adresse doit ressembler à https://xxxx.supabase.co', 'bad');
    if (key.length < 30) return toast('La clé publique semble incomplète.', 'bad');
    try {
      localStorage.setItem('gmao-cloud', JSON.stringify({url, key}));
    } catch (e) {
      return toast('Enregistrement impossible dans ce navigateur.', 'bad');
    }
    location.reload();
  },
  settings(f) {
    const u = val(f, 'qrBase');
    if (u && !/^https?:\/\//i.test(u)) return toast('L’adresse doit commencer par http:// ou https://', 'bad');
    tx(() => {
      db.reglages.qrBase = u;
      db.reglages.labelFmt = val(f, 'labelFmt');
    });
    toast('Réglages enregistrés');
  }
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t || t.closest('dialog') || e.target.closest('.pinl')) return;
  const fn = ACT[t.dataset.act];
  if (!fn) return;
  e.preventDefault();
  if (CLOUD.loading && t.dataset.act !== 'help') {
    toast('Un instant : les données arrivent…');
    return;
  }
  if (t.dataset.act !== 'menu') closeMenus();
  try {
    fn(t.dataset, t);
  } catch (x) {
    toast(x.message, 'bad');
  }
});
/* L'usine de l'accueil : survoler une partie dit ses travaux */
const uzRead = e => {
  const g = e.target.closest && e.target.closest('[data-uz]'),
    out = $('.uz-read');
  if (!g || !out) return;
  const u = USINE.find(x => x.z === g.dataset.uz);
  if (u) out.textContent = uzLine(u, uzCounts()[u.z]);
};
document.addEventListener('mouseover', uzRead);
document.addEventListener('focusin', uzRead);
document.addEventListener('input', e => {
  if (!e.target.matches('[data-jq]')) return;
  clearTimeout(jrnRefresh.t);
  jrnRefresh.t = setTimeout(() => {
    S.jf = {...(S.jf || {}), q: e.target.value};
    jrnRefresh();
  }, 300);
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-act], g[data-act]')) {
    e.preventDefault();
    ACT[e.target.dataset.act]?.(e.target.dataset, e.target);
  }
  if (e.key === 'Escape' && $('#kiosk')) kioskClose();
  if (e.key === '/' && !e.target.closest('input,textarea,select,dialog')) {
    e.preventDefault();
    const q = document.querySelector('.page-head input[type=search]');
    if (q) q.focus();
  }
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (!f.dataset.form) return;
  e.preventDefault();
  try {
    FORMS[f.dataset.form](f);
  } catch (x) {
    toast(x.message, 'bad');
  }
});
document.addEventListener('input', e => {
  const k = e.target.dataset?.search;
  if (!k) return;
  S.q[k] = e.target.value;
  if (e.target.dataset.pside) {
    const mon = S.pweek,
      nd = S.pwe ? 7 : 5,
      days = Array.from({length: nd}, (_, i) => isoAdd(mon, i));
    const el = $('.pside');
    if (el) {
      const pos = e.target.selectionStart;
      el.outerHTML = planSideHTML(days, planPeople());
      const ni = $('.pside input');
      ni.focus();
      ni.setSelectionRange(pos, pos);
    }
    return;
  }
  if (k === 'interventions') S.ryear = null;
  if (e.target.dataset.opt4) {
    render();
    const i = document.querySelector('[data-opt4]');
    if (i) {
      i.focus();
      i.setSelectionRange(i.value.length, i.value.length);
    }
    return;
  }
  if (e.target.dataset.opt) {
    const q = norm(S.q.optkks);
    $('#opt-list').innerHTML = optKksTable(
      db.kks.filter(x => live(x) && (!q || norm(`${x.code} ${x.designation}`).includes(q))).sort(kksSort)
    );
  } else if (k === 'pieces' || k === 'interventions' || k === 'taches') {
    /* frappe rapide : on attend la fin d'une rafale de lettres avant de refaire la liste */
    clearTimeout(fillList.t);
    fillList.t = setTimeout(() => {
      fillList();
      /* Pièces sur ordinateur : la fiche suit la recherche (et son étagère glisse vers la bonne caisse) */
      if (k === 'pieces' && S.q.pieces && matchMedia('(min-width: 981px)').matches) {
        const f = filteredPieces()[0];
        if (f && f.id !== S.sel.pieces) {
          S.sel.pieces = f.id;
          fillDetail();
          fillList();
        }
      }
    }, 90);
  } else {
    fillList();
    if (k === 'lieux' && !S.sel.lieux) fillDetail();
  }
});
document.addEventListener('change', e => {
  const c = e.target.dataset?.change;
  if (!c) return;
  if (c === 'statut') S.statut = e.target.value;
  if (c === 'resp') {
    if (!canDel()) {
      toast('Réservé aux cadres.', 'bad');
      render();
      return;
    }
    const g = e.target.dataset.g,
      v = e.target.value;
    tx(() => {
      db.reglages.resp = {...(db.reglages.resp || {}), [g]: v || undefined};
    });
    toast(v ? `${persName(getPers(v))} : responsable ${g}` : `Plus de responsable ${g}`, '', true);
    return;
  }
  if (c === 'loclect') {
    if (niveau() < 1) return (toast('Réservé aux responsables', 'bad'), render());
    const id = e.target.dataset.id,
      v = e.target.value;
    tx(() => {
      const [lect, n] = v.split(':');
      db.reglages.locaux = {...(db.reglages.locaux || {}), [id]: v ? {...(db.reglages.locaux?.[id] || {}), lect, n: +n || 0} : undefined};
    });
    render();
    toast(v ? 'Local lu en « lettre = niveau »' : 'Numérotation habituelle', '', true);
    return;
  }
  if (c === 'ray') {
    if (niveau() < 1) return (toast('Réservé aux responsables', 'bad'), render());
    const {k, f} = e.target.dataset,
      v = e.target.value;
    tx(() => {
      const o = {...(db.reglages.rayons?.[k] || {}), [f]: v || undefined};
      db.reglages.rayons = {...(db.reglages.rayons || {}), [k]: o.ord || o.sens || o.w ? o : undefined};
    });
    S.rayK = k;
    render();
    toast('Dessin de la rangée mis à jour', '', true);
    return;
  }
  if (c === 'accPlan') {
    setPref('accPlan', e.target.value);
    toast('Accueil : planning de ' + accPlan().label);
    return;
  }
  if (c === 'psort') {
    S.psort = e.target.value;
    fillList();
    return;
  }
  if (c === 'plimit') {
    S.plimit = +e.target.value;
    fillList();
    return;
  }
  if (c === 'rlimit') {
    S.rlimit = +e.target.value;
    fillList();
    return;
  }
  if (c === 'zone') S.zone = e.target.value;
  if (c === 'pour') {
    S.pour = e.target.value;
    e.target.classList.toggle('on', !!S.pour);
    if (S.view === 'interventions') S.ryear = null;
  }
  if (c === 'optGrp') {
    S.optGrp = e.target.value;
    render();
    return;
  }
  fillList();
});
$('#file-json').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    let d;
    try {
      d = JSON.parse(r.result);
    } catch (x) {
      return toast('Ce fichier n’est pas une sauvegarde valide.', 'bad');
    }
    if (!d || !Array.isArray(d.pieces) || !Array.isArray(d.lieux)) return toast('Ce fichier n’est pas une sauvegarde TriFlow.', 'bad');
    confirmDialog(
      'Restaurer la sauvegarde',
      `Les données actuelles seront remplacées par celles du fichier « ${esc(file.name)} » (${d.pieces.length} pièces, ${d.lieux.length} emplacements, ${(d.interventions || []).length} rapports).`,
      'Restaurer',
      () => {
        db = migrate(d);
        save();
        S.sel = {};
        go('accueil');
        toast('Sauvegarde restaurée');
      }
    );
  };
  r.readAsText(file);
});

/* Lien direct (QR code) : #piece=P-00001, #lieu=E1.11%20C45%20A, #int=INT-2026-0001 */
function applyHash() {
  let h = '';
  try {
    h = decodeURIComponent(location.hash.slice(1));
  } catch (e) {
    return false;
  }
  const m = h.match(/^(lieu|piece|int)=(.+)$/);
  if (!m) return false;
  if (m[1] === 'piece') {
    const p = findPiece(m[2]);
    if (p) {
      S.view = 'pieces';
      S.sel.pieces = p.id;
      return true;
    }
    toast(`Pièce ${m[2]} introuvable.`, 'bad');
  }
  if (m[1] === 'lieu') {
    const l = findLieu(m[2]);
    if (l) {
      S.view = 'lieux';
      S.sel.lieux = l.id;
      return true;
    }
  }
  if (m[1] === 'int') {
    const i = db.interventions.find(x => x.num === m[2]);
    if (i) {
      S.view = 'interventions';
      S.sel.interventions = i.id;
      return true;
    }
  }
  return false;
}
window.addEventListener('hashchange', () => {
  if (applyHash()) {
    render();
    scrollDetail();
  }
});
hydrateIcons();
if (CLOUD.cfg().url) {
  bootCloud();
  /* Téléphone : le menu du bas vit hors du bandeau, pour qu'aucun contenu ne passe jamais par-dessus */
  {
    const mq = matchMedia('(max-width: 760px)'),
      place = () => {
        const n = $('#nav'),
          side = $('.hero-side');
        if (!n || !side) return;
        if (mq.matches) {
          if (n.parentElement !== document.body) document.body.append(n);
        } else if (n.parentElement !== side) side.append(n);
      };
    mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place);
    place();
  }
  /* iPhone : clavier ouvert → on cache la barre du bas pour laisser la place à la saisie */
  if (window.visualViewport) {
    const vv = window.visualViewport;
    let raf = 0;
    const fit = () => {
      raf = 0;
      const n = $('#nav');
      if (!n || n.parentElement !== document.body) return;
      const off = Math.round(innerHeight - vv.height - vv.offsetTop);
      document.body.classList.toggle('kbd', off > 150);
    };
    const ask = () => raf || (raf = requestAnimationFrame(fit));
    vv.addEventListener('resize', ask);
    vv.addEventListener('scroll', ask);
    fit();
  }
  /* Le site reste utilisable sans réseau (pas en test local) */
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
} else {
  applyHash();
  render();
  syncPlanning();
  setTimeout(maybeWelcome, 400);
}

/* ---------- Gestes au doigt (téléphone) ----------
   - glisser une ligne de travail vers la droite : « C'est fait »
   - tirer une fenêtre vers le bas : la fermer
   - glisser le planning à gauche / à droite : jour suivant / précédent */
(() => {
  let g = null;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType !== 'touch' || e.button > 0) return;
      const tick = e.target.closest('input, textarea, select, a, .tick') ? null : e.target.closest('tr, li');
      const row = tick && tick.querySelector('[data-act="do-tache"]') ? tick : null;
      const dlg = e.target.closest('dialog.dlg > form > header');
      const plan = !row && !dlg && e.target.closest('.pmlist') && !e.target.closest('textarea, input, .pinl');
      if (!row && !dlg && !plan) return;
      g = {x: e.clientX, y: e.clientY, row, dlg: dlg && dlg.closest('dialog'), plan, dir: null, dx: 0, dy: 0};
    },
    {passive: true}
  );
  document.addEventListener(
    'pointermove',
    e => {
      if (!g) return;
      g.dx = e.clientX - g.x;
      g.dy = e.clientY - g.y;
      if (!g.dir) {
        if (Math.abs(g.dx) < 10 && Math.abs(g.dy) < 10) return;
        g.dir = Math.abs(g.dx) > Math.abs(g.dy) ? 'h' : 'v';
      }
      if (g.row && g.dir === 'h' && g.dx > 0) {
        g.row.classList.add('sw-on');
        g.row.style.transform = `translateX(${Math.min(g.dx, 160)}px)`;
        g.row.classList.toggle('sw-go', g.dx > 90);
      } else if (g.dlg && g.dir === 'v' && g.dy > 0) {
        g.dlg.style.transition = 'none';
        g.dlg.style.transform = `translateY(${g.dy}px)`;
      }
    },
    {passive: true}
  );
  const end = () => {
    if (!g) return;
    const {row, dlg, plan, dir, dx, dy} = g;
    g = null;
    if (row) {
      row.style.transition = reduce() ? 'none' : 'transform .2s cubic-bezier(.23,1,.32,1)';
      if (dir === 'h' && dx > 90) {
        const id = row.querySelector('[data-act="do-tache"]').dataset.id;
        try {
          navigator.vibrate?.(15);
        } catch (x) {}
        row.style.transform = '';
        setTimeout(() => {
          row.classList.remove('sw-on', 'sw-go');
          row.style.transition = '';
          doTache(get('taches', id));
        }, 120);
      } else {
        row.style.transform = '';
        setTimeout(() => {
          row.classList.remove('sw-on', 'sw-go');
          row.style.transition = '';
        }, 220);
      }
    }
    if (dlg) {
      dlg.style.transition = reduce() ? 'none' : 'transform .22s cubic-bezier(.32,.72,0,1)';
      if (dir === 'v' && dy > 110) {
        dlg.style.transform = 'translateY(100%)';
        setTimeout(() => dlg.close(), reduce() ? 0 : 200);
      } else dlg.style.transform = '';
    }
    if (plan && dir === 'h' && Math.abs(dx) > 70) {
      const nd = S.pwe ? 7 : 5,
        cur = $('.pday.on') ? [...$$('.pday')].indexOf($('.pday.on')) : 0,
        n = Math.max(0, Math.min(nd - 1, cur + (dx < 0 ? 1 : -1)));
      if (n !== cur) {
        S.pday = n;
        render();
      }
    }
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', () => {
    if (g?.row) {
      g.row.style.transform = '';
      g.row.classList.remove('sw-on', 'sw-go');
    }
    if (g?.dlg) g.dlg.style.transform = '';
    g = null;
  });
})();
/* Menu « Rangée » du téléphone ouvert : le dessin est caché (classe posée ici plutôt qu'un sélecteur :has, coûteux pendant le film) */
document.addEventListener(
  'toggle',
  e => {
    const m = e.target.closest?.('.etg-mob');
    if (m && e.target.matches('details.fm')) m.classList.toggle('menu-on', e.target.open);
  },
  true
);
/* Menus de filtre (fmenu) : un seul ouvert à la fois ; se ferment après un choix ou en cliquant ailleurs */
document.addEventListener(
  'click',
  e => {
    const inMenu = e.target.closest('details.fm');
    for (const d of document.querySelectorAll('details.fm[open]')) if (d !== inMenu) d.open = false;
    if (inMenu && e.target.closest('.fm-pop [data-act]')) setTimeout(() => (inMenu.open = false), 0);
  },
  true
);
document.addEventListener('change', e => {
  const m = e.target.closest?.('details.fm');
  if (m && e.target.matches('select')) m.open = false;
});
/* Fenêtre qui passe à la taille téléphone, ou l'inverse (tablette tournée) : les fiches pièce et emplacement n'ont pas la même disposition */
matchMedia('(max-width: 760px)').addEventListener?.('change', () => {
  if (S.view === 'pieces' || S.view === 'lieux') {
    fillList();
    fillDetail();
  }
});
/* « Modifications » (repli en bas des fiches) : l'historique est demandé au serveur seulement à l'ouverture */
document.addEventListener(
  'toggle',
  e => {
    if (!e.target.matches?.('details.jrn-d') || S.jopen === e.target.open) return;
    S.jopen = e.target.open;
    if (S.jopen) jrnRefresh();
  },
  true
);
