'use strict';
/* TriFlow — Pages : travaux (tâches et rapports), installation (KKS). (Fichiers chargés dans l'ordre par index.html.) */
/* ---------- Travaux : une seule page en trois étapes ----------
   À faire = les tâches (une seule fois ou qui reviennent) ; En cours = rapports pas terminés ;
   Fait = rapports terminés (+ anciens travaux cochés avant décembre 2026 : t.faits).
   Chaque travail fait = un rapport : « C'est fait » ouvre toujours le rapport. */
const wTab = () => (S.view === 'listes' ? 'listes' : S.view === 'taches' ? 'afaire' : S.statut === 'actives' ? 'encours' : 'fait');
function wtabs() {
  if (S.arch[S.view] || tBoard()) return '';
  const nT = db.taches.filter(t => live(t) && t.actif !== false && !isListe(t) && forWho(t, S.pour)).length,
    nE = db.interventions.filter(i => live(i) && i.statut !== 'terminee' && intFor(i, S.pour)).length,
    w = wTab();
  const b = (k, ic, t, n) =>
    `<button role="tab" data-act="wtab" data-w="${k}" aria-selected="${w === k}">${icon(ic)}${t}${n != null ? ` <small>${n}</small>` : ''}</button>`;
  return `<div class="ttabs wtabs" role="tablist" aria-label="Étape">${b('afaire', 'list', 'À faire', nT)}${b('encours', 'wrench', 'Commencés', nE)}${b('fait', 'check', 'Fait', num(db.interventions.filter(i => live(i) && i.statut === 'terminee' && intFor(i, S.pour)).length + faitsSans().length))}${lsAll().size ? b('listes', 'excel', 'Listes', null) : ''}</div>`;
}
function travauxShell() {
  const t = S.view === 'taches',
    bd = tBoard();
  return `<header class="page-head"><h1>Travaux</h1><div class="tools">${t && !S.arch.taches ? tvSwitch() : ''}
    ${t ? `<button class="btn primary" data-act="new-tache">${icon('plus')}Nouveau travail</button>` : `<button class="btn primary" data-act="new-int">${icon('plus')}Nouveau rapport</button>`}
    <span class="head-tools">${(t ? [['signal', 'Signaler un problème', 'bell', {}], ['print-taches', 'Imprimer la liste', 'printer', {}], ...(niveau() >= 1 ? [['trav-import', 'Reprendre des listes Excel', 'upload', {}]] : []), ['xl-taches', 'Exporter en Excel', 'excel', {}], archItem('taches')] : [['xl-ints', 'Exporter en Excel', 'excel', {}], archItem('interventions')]).map(x => toolBtn(x)).join('')}</span></div></header>
    ${listPane(t ? 'taches' : 'interventions', t ? 'Machine, lieu, métier, personne…' : 'Rechercher un rapport…', wtabs()).replace('class="split psplit"', `class="split psplit${bd ? ' tbm' : ''}"`)}`;
}
/* Une fiche, trois étapes : À faire → Commencé → Fait */
const tStepHTML = n =>
  `<ol class="tstep" aria-label="Où en est ce travail">${['À faire', 'Commencé', 'Fait'].map((l, i) => `<li class="${i < n ? 'done' : i === n ? 'on' : ''}" ${i === n ? 'aria-current="step"' : ''}><i>${i < n ? icon('check') : ''}</i>${l}</li>`).join('')}</ol>`;
/* « Revient chaque mois » plutôt que « récurrent » */
const revLbl = f => (f?.unite === 'once' ? 'Une seule fois' : 'Revient ' + freqLabel(f).replace(/^C/, 'c').replace(/^T/, 't'));
/* Le nom de la machine d'abord, son code KKS en petit */
const machLbl = k =>
  k.designation ? `${esc(k.designation)} <span class="kc">${esc(k.code)}</span>` : `<span class="kc">${esc(k.code)}</span>`;
/* Travail commencé : le rapport en cours, en quelques mots */
function runHTML(i) {
  const who = (i.intervenants || []).map(id => (String(id).startsWith('four:') ? id.slice(5) : persName(getPers(id)))).filter(Boolean);
  const np = (i.pieces || []).length;
  return `<section class="pd-sec t-run"><h3>${icon('wrench')}Commencé le ${fmtD(i.date)}${who.length ? ` par ${esc(who.join(', '))}` : ''}</h3>
    <p class="${i.travaux ? 'pre' : 'muted'}">${i.travaux ? esc(i.travaux) : 'Rien d’écrit pour l’instant.'}</p>${np ? `<p class="muted">${np} ${plural(np, 'pièce réservée', 'pièces réservées')}</p>` : ''}</section>`;
}
/* « Je commence » : le rapport est ouvert tout de suite, en « Pas fini », sans fenêtre */
function startTache(t) {
  if (!t || openRun(t)) return;
  const d0 = todayISO(),
    me = meId(),
    who = new Set();
  if (t.assign?.type === 'personne' && getPers(t.assign.v)) who.add(t.assign.v);
  if (t.assign?.type === 'four' && t.assign.v) who.add('four:' + t.assign.v);
  for (const x of db.plan) if (x.tacheId === t.id && x.date === d0 && getPers(x.who)) who.add(x.who);
  if (me) who.add(me);
  let rec;
  tx(() => {
    rec = {
      id: uid(),
      num: nextNum(d0),
      date: d0,
      type: db.listes.types.find(x => /pr[ée]ventive/i.test(x)) || db.listes.types[0] || '',
      statut: 'encours',
      kksId: t.kksId || '',
      titre: t.titre,
      constat: t.description || '',
      travaux: '',
      duree: '',
      intervenants: [...who],
      pieces: [],
      tacheId: t.id,
      ...((t.points || []).length ? {points: t.points.map(x => ({t: x, ok: false}))} : {})
    };
    db.interventions.push(rec);
  });
  render();
  toast(`Commencé · rapport ${rec.num}`, '', true);
}
const doneOn = (t, d) => db.interventions.some(i => i.tacheId === t.id && i.date === d) || (t.faits || []).some(f => f.date === d);
/* « C'est fait » : chaque travail fait = un rapport (tout le monde peut le remplir et le terminer) */
function doTache(t, opts = {}) {
  if (!t) return;
  const run = openRun(t);
  if (run) return interventionDialog(run);
  return interventionDialog(null, null, t, opts);
}
function doneHTML(t) {
  const reps = db.interventions.filter(i => i.tacheId === t.id && live(i)),
    fs = t.faits || [];
  if (!reps.length && !fs.length) return '<p class="empty-line">Pas encore fait</p>';
  const names = ids =>
    (ids || [])
      .map(id => getPers(id))
      .filter(Boolean)
      .map(persName)
      .join(', ');
  const rows = [
    ...reps.map(i => ({
      d: i.date,
      h: `<tr data-act="goto" data-view="interventions" data-id="${i.id}" tabindex="0"><td class="ref">${fmtD(i.date)}</td><td>${esc(i.titre || '(sans titre)')}<span class="sub">${esc(i.num)}</span></td><td class="num">${i.statut !== 'terminee' ? statutChip(i.statut) : ''}</td></tr>`
    })),
    ...fs.map(f => ({
      d: f.date,
      h: `<tr><td class="ref">${fmtD(f.date)}</td><td>Fait${names(f.who) ? `<span class="sub">${esc(names(f.who))}</span>` : ''}</td><td></td></tr>`
    }))
  ].sort((a, b) => b.d.localeCompare(a.d));
  return `<div class="tbl-wrap"><table class="tbl compact itbl"><tbody>${rows.map(r => r.h).join('')}</tbody></table></div>`;
}
/* Quand ? : regroupement des travaux à faire */
const tKey = t => {
  if (t.actif === false) return 'fait';
  if (!t.prochaine) return 'asap';
  const n = daysTo(t.prochaine);
  return n < -365 ? 'vieux' : n < 0 ? 'retard' : n <= 7 ? 'semaine' : 'plus';
};
const T_GRP = [
  ['retard', 'En retard', 'bad'],
  ['semaine', 'Cette semaine', 'warn'],
  ['asap', 'Dès que possible', ''],
  ['plus', 'Plus tard', ''],
  ['vieux', 'En retard depuis plus d’un an', '']
];
/* Texte de recherche d'une fiche, calculé une fois puis gardé tant que les données ne changent pas */
const STXT = new WeakMap();
function srchText(o, build) {
  const key = REV + '|' + (CLOUD.ver || 0) + '|' + todayISO(),
    c = STXT.get(o);
  if (c && c.k === key) return c.t;
  const t = norm(build(o));
  STXT.set(o, {k: key, t});
  return t;
}
/* Tous les mots tapés doivent s'y trouver, dans n'importe quel ordre */
const qWords = q =>
  norm(q || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
/* Recherche qui comprend (décembre 2026) : « électricité retard », « E1 pompe », « Lima » : le métier (et son équipe),
   le lieu, la personne (aussi celles qui l'ont au planning), l'urgence et le moment (« retard », « semaine », « urgent ») */
const T_WHEN = {
  retard: 'en retard',
  semaine: 'cette semaine',
  asap: 'des que possible',
  plus: 'plus tard',
  vieux: 'en retard ancien',
  fait: 'fait'
};
const tachText = t =>
  srchText(t, x => {
    const m = METIERS.find(z => z[0] === tMet(x)),
      d0 = todayISO();
    return [
      x.titre,
      x.description,
      x.lieu,
      m ? m[1] + ' ' + m[3] : '',
      getKks(x.kksId)?.code,
      getKks(x.kksId)?.designation,
      assignLabel(x.assign),
      T_WHEN[tKey(x)],
      prioOf(x) === 'haute' ? 'urgent' : '',
      x.prochaine === d0 ? 'aujourd hui' : '',
      openRun(x) ? 'commence en cours' : '',
      ...db.plan.filter(p => p.tacheId === x.id && p.date >= d0).map(p => persName(getPers(p.who)))
    ].join(' ');
  });
const intText = i =>
  srchText(i, x => [x.num, x.titre, x.constat, x.travaux, kInfo(x)?.code, kInfo(x)?.designation, ...intPers(x).map(snapLabel)].join(' '));
/* Filtre « Par installation » : système KKS choisi dans l'arborescence (A › AG › AGA) */
const wsysOk = kid => {
  if (!S.wsys) return true;
  const k = getKks(kid);
  return !!k && S.wsys.split(',').some(w => sysEff(k.code).startsWith(w));
};
function baseTaches() {
  const w = qWords(S.q.taches);
  return db.taches.filter(
    t =>
      (S.arch.taches ? t.arch : !t.arch) &&
      !isListe(t) &&
      (S.arch.taches || forWho(t, S.pour)) &&
      wsysOk(t.kksId) &&
      (!w.length || w.every(x => tachText(t).includes(x)))
  );
}
function filteredTaches() {
  const rows = baseTaches().filter(t => S.arch.taches || (S.tf ? tKey(t) === S.tf : t.actif !== false));
  return rows.sort(
    (a, b) =>
      (a.actif === false) - (b.actif === false) ||
      (a.prochaine && b.prochaine ? a.prochaine.localeCompare(b.prochaine) : 0) ||
      petitSort(a, b)
  );
}
/* Trier la liste des travaux : par date (groupes habituels), par qui, par installation */
const T_SORT = [
  ['', 'Par date'],
  ['met', 'Par métier'],
  ['qui', 'Par qui'],
  ['inst', 'Par installation']
];
function tSortKey(t) {
  if (S.tsort === 'met') return metLbl(tMet(t)) || '~Sans métier';
  if (S.tsort === 'qui') return t.assign?.v ? assignLabel(t.assign) : '~Pour n’importe qui';
  const k = getKks(t.kksId);
  return k ? sysLabel(k.code) || k.code.slice(0, 4) : '~Sans équipement';
}
/* « Choisir plusieurs » : on coche des travaux, puis on les donne à quelqu'un, on change l'urgence ou on les archive d'un coup */
function tpickBar(rows) {
  if (!S.tpick) return '';
  const n = S.tpick.size,
    all = rows.length && rows.every(t => S.tpick.has(t.id));
  return `<div class="tpick-bar" role="toolbar" aria-label="Travaux choisis"><span class="tp-n"><b>${n}</b> ${plural(n, 'choisi', 'choisis')}</span><button class="btn small" data-act="tpick-all">${all ? 'Aucun' : 'Tous'}</button>
    <span class="tp-acts"><button class="btn small" data-act="tpick-who" ${n ? '' : 'disabled'}>${icon('person')}Donner à…</button><button class="btn small" data-act="tpick-prio" ${n ? '' : 'disabled'}>${icon('bell')}Urgence…</button><button class="btn small" data-act="tpick-arch" ${n ? '' : 'disabled'}>${icon('archive')}Archiver</button></span>
    <button class="btn small primary" data-act="tpick-off">Fini</button></div>`;
}
/* Pastille « Par installation » (ou le système choisi, avec × pour l'enlever) */
const wsysChip = () =>
  `<span class="fm fm-btn ${S.wsys ? 'set' : ''}"><button type="button" class="fm-b" data-act="wsys"><span class="fm-l">Installation</span><b class="fm-v">${S.wsys ? (uzOf(S.wsys) ? esc(uzOf(S.wsys).n) : `${esc(S.wsys)}<span class="ws-n"> · ${esc(sysName(S.wsys))}</span>`) : 'Toute l’usine'}</b>${icon('chev')}</button>${S.wsys ? `<button type="button" class="fm-x" data-act="wsys-clear" aria-label="Retirer le filtre d’installation">×</button>` : ''}</span>`;
/* Choisir une partie de l'installation : on descend dans l'arborescence KKS (comme Options › Installation),
   avec le nombre de travaux (ou de rapports) dans chaque branche */
function sysPickDialog() {
  const ids =
    S.view === 'taches'
      ? db.taches.filter(t => live(t) && t.actif !== false).map(t => t.kksId)
      : db.interventions.filter(live).map(i => i.kksId);
  const cnt = new Map();
  for (const id of ids) {
    const k = id && getKks(id),
      c = k ? sysEff(k.code) : '';
    if (!c) continue;
    for (const p of new Set([c[0], c.slice(0, 2), c])) cnt.set(p, (cnt.get(p) || 0) + 1);
  }
  const what = S.view === 'taches' ? ['travail', 'travaux'] : ['rapport', 'rapports'];
  let cur = S.wsys && !S.wsys.includes(',') ? S.wsys : '';
  const d = dialog({
    title: 'Par installation',
    saveLabel: 'Fermer',
    info: true,
    body: '<div class="sysp" data-sysp></div>',
    onOpen(f, dd) {
      const draw = () => {
        const kids = [...cnt.keys()].filter(c => c.length === cur.length + 1 && c.startsWith(cur)).sort();
        $('[data-sysp]', dd).innerHTML = `<nav class="crumbs"><button type="button" class="link" data-into="">Toute l’usine</button>${[
          ...cur
        ]
          .map((_, i) => cur.slice(0, i + 1))
          .map(c => ` <span class="muted">›</span> <button type="button" class="link" data-into="${c}">${c}</button>`)
          .join('')}</nav>
          ${cur ? `<button type="button" class="btn primary sysp-all" data-pick="${cur}">${icon('check')}Voir ${nbs(cnt.get(cur) || 0, what[0], what[1])} de ${esc(cur)}</button>` : ''}
          <div class="sysp-l">${
            kids.length
              ? kids
                  .map(
                    c =>
                      `<button type="button" class="sysp-k" ${c.length < 3 ? `data-into="${c}"` : `data-pick="${c}"`}><b class="code">${c}</b><span class="t">${esc(sysName(c)) || '<span class="muted">Sans nom</span>'}</span><span class="cnt">${cnt.get(c)}</span>${icon('chev')}</button>`
                  )
                  .join('')
              : `<p class="muted">${cur ? 'Rien de plus détaillé.' : `Aucun ${what[0]} lié à un équipement.`}</p>`
          }</div>`;
      };
      dd.addEventListener('click', e => {
        const a = e.target.closest('[data-into]');
        if (a) {
          cur = a.dataset.into;
          draw();
          return;
        }
        const p = e.target.closest('[data-pick]');
        if (p) {
          S.wsys = p.dataset.pick;
          dd.close();
          fillList();
          fillDetail();
        }
      });
      draw();
    },
    onSave() {}
  });
  return d;
}
function pourSelect() {
  /* Menu « Pour : … » : tout le monde, moi, mon équipe, un corps de métier, ou une personne (liste en bas) */
  const me = meId(),
    mg = me && getPers(me)?.groupe,
    groups = db.listes.groupes.filter(g => g !== mg && db.personnes.some(p => p.groupe === g && p.actif !== false));
  const items = [
    {act: 'pour-set', data: {v: ''}, l: 'Tout le monde', on: !S.pour, base: true},
    ...(me ? [{act: 'pour-set', data: {v: 'p:' + me}, l: mg ? 'Moi et mon équipe' : 'Moi', on: S.pour === 'p:' + me}] : []),
    ...(mg ? [{act: 'pour-set', data: {v: 'g:' + mg}, l: 'Mon équipe', on: S.pour === 'g:' + mg}] : []),
    ...groups.map(g => ({act: 'pour-set', data: {v: 'g:' + g}, l: `${mdot(metOf(g))}${esc(g)}`, on: S.pour === 'g:' + g}))
  ];
  const cur = !S.pour
    ? 'Tout le monde'
    : S.pour === 'p:' + me
      ? mg
        ? 'Moi et mon équipe'
        : 'Moi'
      : S.pour === 'g:' + mg
        ? 'Mon équipe'
        : esc(pourLabel(S.pour));
  return fmenu('Pour', cur, items, `<div class="fm-sep"></div>${pourOther(S.pour && S.pour.startsWith('p:') && S.pour !== 'p:' + me)}`);
}
function pourOther(on) {
  const groups = db.listes.groupes.filter(g => db.personnes.some(p => p.groupe === g && p.actif !== false));
  const people = db.personnes.filter(p => p.actif !== false && live(p)).sort(persSort);
  return `<select class="mini pour ${on ? 'on' : ''}" data-change="pour" aria-label="Une personne"><option value="" ${on ? '' : 'selected'}>Une personne…</option><optgroup label="Personne">${people.map(p => opt('p:' + p.id, persName(p), S.pour)).join('')}</optgroup></select>`;
}
function tacheRow(t, withSel = true) {
  const k = getKks(t.kksId),
    run = openRun(t),
    off = t.actif === false,
    pick = withSel && S.tpick,
    on = pick && S.tpick.has(t.id);
  if (pick)
    return `<tr data-act="tpick" data-id="${t.id}" class="trow tpk tk-${off ? 'fait' : run ? 'run' : tKey(t)} ${on ? 'sel' : ''}" tabindex="0" role="checkbox" aria-checked="${!!on}">
    <td><span class="tpk-box">${on ? icon('check') : ''}</span><span class="des">${mdot(tMet(t))}${esc(t.titre)}</span><span class="sub">${k ? machLbl(k) + ' · ' : ''}${esc(t.assign?.v ? assignLabel(t.assign) : 'N’importe qui')}</span></td>
    <td class="num"><span class="trow-r">${off ? '<span class="chip ok">Fait</span>' : dueInfo(t).chip}</span></td></tr>`;
  return `<tr data-act="${withSel ? 'select' : 'goto'}" ${withSel ? '' : 'data-view="taches"'} data-id="${t.id}" class="trow tk-${off ? 'fait' : run ? 'run' : tKey(t)} ${withSel && S.sel.taches === t.id ? 'sel' : ''}" tabindex="0">
    <td><span class="des">${t.demande && !t.demande.ok ? '<span class="chip info dem">Demande</span> ' : ''}${esc(t.titre)}</span>${k ? `<span class="mach">${machLbl(k)}</span>` : ''}<span class="sub">${tMet(t) ? `<span class="tm">${mdot(tMet(t))}${esc(metLbl(tMet(t)))}</span>` : ''}${t.lieu ? `<span>${icon('pin')}${esc(t.lieu)}</span>` : ''}<span>${esc(t.assign?.v ? assignLabel(t.assign) : 'N’importe qui')}</span>${isPetit(t) ? '' : `<span class="rep">${icon('repeat')}${esc(revLbl(t.freq))}</span>`}</span>${!off && !run ? `<span class="mdue">${dueInfo(t).chip}</span>` : ''}</td>
    <td class="num"><span class="trow-r">${off ? '<span class="chip ok">Fait</span>' : run ? '<span class="chip info">Commencé</span>' : dueInfo(t).chip} ${run && !off && !t.arch ? `<button class="btn small tgo" data-act="edit-int" data-id="${run.id}">Continuer</button>` : ''}${!off && !run && !t.arch ? `<button class="tick" data-act="do-tache" data-id="${t.id}" title="C’est fait" aria-label="C’est fait : ${esc(t.titre)}">${icon('check')}</button>` : ''}</span></td></tr>`;
}
VIEWS.taches = {
  shell: travauxShell,
  list() {
    const head = '';
    if (!db.taches.length)
      return (
        head +
        empty(
          'Rien à faire',
          `<p>Une réparation, un contrôle, un entretien qui revient…</p><button class="btn primary" data-act="new-tache">${icon('plus')}Nouveau travail</button>`
        )
      );
    const rows = filteredTaches(),
      base = S.arch.taches ? [] : baseTaches().filter(t => t.actif !== false);
    const cnt = {};
    for (const t of base) {
      const k = tKey(t);
      cnt[k] = (cnt[k] || 0) + 1;
    }
    const chip = (f, t, n, tone = '') =>
      f && !n && S.tf !== f
        ? ''
        : `<button role="tab" class="ychip ${tone}" data-act="tf" data-f="${f}" aria-selected="${(S.tf || '') === f}">${t} <small>${n || 0}</small></button>`;
    const chips = S.arch.taches
      ? ''
      : `<div class="fbar">${pourSelect()}${fmenu(
          'Quand',
          S.tf ? (T_GRP.find(g => g[0] === S.tf) || [, 'Tout'])[1].replace('En retard depuis plus d’un an', 'Anciens retards') : 'Tout',
          [
            {act: 'tf', data: {f: ''}, l: 'Tout', n: base.length, on: !S.tf, base: true},
            ...T_GRP.filter(([k]) => cnt[k] || S.tf === k).map(([k, l, tone]) => ({
              act: 'tf',
              data: {f: k},
              l: tone === 'bad' ? `<span class="fm-bad">${l}</span>` : k === 'vieux' ? 'Anciens retards' : l,
              n: cnt[k] || 0,
              on: S.tf === k
            }))
          ]
        )}${S.wsys ? wsysChip() : ''}${niveau() < 1 ? '' : tMoreMenu()}${tBoard() && lsAll().size ? `<button type="button" class="btn small tb-ls" data-act="wtab" data-w="listes">${icon('excel')}Listes</button>` : ''}</div>${tpickBar(rows)}${S.tpick ? '' : tdayHTML()}${tBoard() ? '' : tProgHTML()}`;
    if (tBoard()) return chips + boardHTML();
    if (!rows.length)
      return (
        head +
        chips +
        (S.arch.taches
          ? empty('Aucun travail archivé', '')
          : empty(
              'Rien à faire',
              S.pour || S.tf
                ? `<p>Aucun travail pour cette sélection</p><button class="btn" data-act="pour-set" data-v="">Tout voir</button>`
                : `<p>Tout est à jour</p><button class="btn" data-act="new-tache">${icon('plus')}Nouveau travail</button>`
            ))
      );
    const grp = {},
      gk = t => tKey(t);
    if (S.tsort) {
      // trié par qui ou par installation : une section par valeur, dans l'ordre alphabétique, « sans » à la fin
      const by = {};
      for (const t of rows) (by[tSortKey(t)] ||= []).push(t);
      const keys = Object.keys(by).sort((a, b) => (a[0] === '~') - (b[0] === '~') || coll.compare(a, b));
      return `${head}${chips}<div class="tbl-wrap"><table class="tbl">${keys
        .map(
          k2 =>
            `<tbody><tr class="grp"><th colspan="2"><span>${esc(k2.replace(/^~/, ''))}</span> <span class="muted" style="font-family:var(--f-body);font-size:.8rem">${by[k2].length}</span></th></tr>${by[k2].map(t => tacheRow(t)).join('')}</tbody>`
        )
        .join('')}</table></div>`;
    }
    rows.forEach(t => (grp[gk(t)] ||= []).push(t));
    const sec = (key, title) =>
      grp[key]?.length
        ? `<tbody><tr class="grp ${key === 'vieux' ? 'old' : ''}"><th colspan="2"><span>${title}</span> <span class="muted" style="font-family:var(--f-body);font-size:.8rem">${grp[key].length}</span></th></tr>${grp[key].map(t => tacheRow(t)).join('')}</tbody>`
        : '';
    return `${head}${chips}<div class="tbl-wrap"><table class="tbl">${T_GRP.map(([k, l]) => sec(k, l)).join('')}${sec('fait', 'Faits')}</table></div>`;
  },
  detail() {
    if (tBoard() && S.tbint && getInt(S.tbint)) return VIEWS.interventions.detail();
    const t = get('taches', S.sel.taches);
    if (!t) return placeholder('check', 'Choisissez un travail');
    const k = getKks(t.kksId),
      run = openRun(t),
      last = [...db.interventions.filter(i => i.tacheId === t.id && live(i)).map(i => i.date), ...(t.faits || []).map(f => f.date)]
        .sort()
        .pop();
    const off = t.actif === false,
      di = dueInfo(t),
      _r = 0;
    return `${archBanner('taches', t)}<div class="pd-head"><span class="pd-id txt">${isPetit(t) ? 'Travail' : `${icon('repeat')}${esc(revLbl(t.freq))}`}</span><div class="pd-tools"><button class="btn small" data-act="edit-tache" data-id="${t.id}">${icon('edit')}Modifier</button>${toolBtn(t.arch ? ['unarch', 'Restaurer', 'archive', {col: 'taches', id: t.id}] : ['arch', 'Archiver', 'archive', {col: 'taches', id: t.id}])}${toolBtn(hardItem('taches', t.id), 'danger-ghost')}</div></div>
      <h2 class="pd-title">${esc(t.titre)}</h2>
      ${t.arch ? '' : tStepHTML(off ? 2 : run ? 1 : 0)}
      ${k ? `<div class="equip-hero">${k.designation ? `<span class="eh-n">${esc(k.designation)}</span>` : ''}${kksTag(k)}</div>` : ''}
      ${t.lieu || tMet(t) || t.ajout ? `<p class="pd-sub">${[tMet(t) ? `${mdot(tMet(t))}${esc(metLbl(tMet(t)))}` : '', t.lieu ? `${icon('pin')}${esc(t.lieu)}` : '', t.ajout ? `demandé le ${fmtD(t.ajout)}` : ''].filter(Boolean).join(' · ')}</p>` : ''}
      <p class="pd-sub">${t.assign?.v ? `Pour <strong style="font-weight:600">${esc(assignLabel(t.assign))}</strong>` : '<span class="muted">Pour personne en particulier</span>'}${last ? ` · fait la dernière fois le ${fmtD(last)}` : ''}</p>
      <div class="pd-stock ${!off && (di.k === 'retard' || tKey(t) === 'retard') ? 'late' : ''}">
        <div class="pd-qty">${off ? '<span class="l" style="font-size:1rem">Fait</span>' : isPetit(t) ? `<span class="l">${t.prochaine ? 'Pour le' : 'Quand ?'}</span>${t.prochaine ? `<span class="n" style="font-size:1.5rem">${fmtD(t.prochaine)}</span>` : '<span class="n" style="font-size:1.2rem">Dès que possible</span>'}${prioOf(t) !== 'normale' ? di.chip : ''}` : `<span class="l">Prochaine fois</span><span class="n" style="font-size:1.5rem">${fmtD(t.prochaine)}</span>${di.k === 'plus' ? '' : di.chip}`}</div>
        ${off || t.arch ? '' : run ? `<div class="tdo"><button class="btn primary" data-act="edit-int" data-id="${run.id}">${icon('report')}Continuer le rapport</button></div>` : `<div class="tdo"><button class="btn" data-act="start-tache" data-id="${t.id}">${icon('wrench')}Je commence</button><button class="btn primary" data-act="do-tache" data-id="${t.id}">${icon('check')}C’est fait</button></div>`}
      </div>
      ${run && !t.arch ? runHTML(run) : ''}
      ${!off && !t.arch && !isPetit(t) && daysTo(t.prochaine) < 0 ? `<p class="recal">${icon('repeat')}<span>Plus d’actualité ?</span><button class="btn small" data-act="recaler" data-id="${t.id}">Recaler sur la prochaine échéance</button></p>` : ''}
      ${demandeHTML(t)}
      ${t.description ? `<section class="pd-sec"><h3>${icon('list')}Ce qu’il faut faire</h3><p class="pre">${esc(t.description)}</p></section>` : ''}
      ${(t.points || []).length ? `<section class="pd-sec"><h3>${icon('check')}Points à contrôler</h3><ul class="pts-list">${t.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul></section>` : ''}
      ${(t.photos || []).length || t.demande ? `<section class="pd-sec"><h3>${icon('camera')}Photos</h3>${photoStrip(t.photos, {col: 'taches', id: t.id})}</section>` : ''}
      ${(() => {
        const h = doneHTML(t);
        return h.includes('empty-line') ? '' : `<section class="pd-sec"><h3>${icon('check')}Déjà fait</h3>${h}</section>`;
      })()}${byLine(t)}`;
  }
};
/* ---------- Travaux, décembre 2026 (Thomas : « plus simple et plus fun ») ----------
   Ordinateur : « Liste » ou « Tableau » (À faire → Commencé → Fait, cartes à glisser, fiche en panneau à droite ; pref tboard).
   Partout : « Aujourd'hui pour moi » en tête ; téléphone et tablette : barre d'avancement de la semaine ;
   « Trier », « Par installation » et « Choisir plusieurs » rangés derrière une seule icône (tMoreMenu). */
const tBoard = () =>
  S.view === 'taches' && !S.arch.taches && !S.tpick && !!pref('tboard', false) && matchMedia('(min-width: 1024px)').matches;
const tvSwitch = () =>
  `<div class="tvsw" role="group" aria-label="Affichage des travaux"><button type="button" data-act="tboard" data-v="" aria-pressed="${!pref('tboard', false)}">${icon('list')}Liste</button><button type="button" data-act="tboard" data-v="1" aria-pressed="${!!pref('tboard', false)}">${icon('board')}Tableau</button></div>`;
function tMoreMenu() {
  const so = T_SORT.find(x => x[0] === (S.tsort || '')) || T_SORT[0],
    bd = tBoard();
  return `<details class="fm fm-more ${S.tsort && !bd ? 'set' : ''}"><summary title="Réglages de la liste" aria-label="Réglages de la liste">${icon('sliders')}${S.tsort && !bd ? `<b class="fm-v">${esc(so[1])}</b>` : ''}</summary><div class="fm-pop" role="menu">${
    bd
      ? ''
      : `<p class="fm-h">Trier</p>${T_SORT.map(([k, l]) => `<button type="button" role="menuitemradio" aria-checked="${(S.tsort || '') === k}" data-act="tsort" data-k="${k}"><span>${l}</span></button>`).join('')}<div class="fm-sep"></div>`
  }<button type="button" role="menuitem" data-act="wsys"><span>${icon('plant')}Par installation…</span></button>${S.tpick ? '' : `<button type="button" role="menuitem" data-act="tpick-on"><span>${icon('check')}Choisir plusieurs</span></button>`}</div></details>`;
}
/* « Aujourd'hui pour moi » : ce que j'ai commencé, ce qui est à mon nom au planning du jour, puis mes retards (3 au plus) */
function tdayList() {
  const me = meId();
  if (!me) return [];
  const d0 = todayISO(),
    seen = new Set(),
    out = [];
  const add = t => {
    if (!t || !live(t) || t.actif === false || isListe(t) || seen.has(t.id)) return;
    const run = openRun(t);
    if (!run && doneOn(t, d0)) return;
    seen.add(t.id);
    out.push(t);
  };
  for (const i of db.interventions)
    if (live(i) && i.tacheId && i.statut !== 'terminee' && (i.intervenants || []).includes(me)) add(get('taches', i.tacheId));
  for (const x of db.plan) if (x.who === me && x.date === d0 && x.tacheId) add(get('taches', x.tacheId));
  db.taches
    .filter(t => t.assign?.type === 'personne' && t.assign.v === me && t.prochaine && t.prochaine <= d0 && tKey(t) !== 'vieux')
    .sort(petitSort)
    .forEach(add);
  return out.slice(0, 3);
}
function tdayHTML() {
  if (S.arch.taches || S.q.taches) return '';
  const l = tdayList();
  if (!l.length) return '';
  const card = (t, i) => {
    const k = getKks(t.kksId),
      run = openRun(t),
      b = i ? 'btn small' : 'btn primary';
    return `<div class="td-c ${i ? '' : 'first'} tk-${run ? 'run' : tKey(t)}" data-tid="${t.id}"><button type="button" class="td-t" data-act="select" data-id="${t.id}"><b>${esc(t.titre)}</b><small>${[k ? machLbl(k) : '', t.lieu ? esc(t.lieu) : '', run ? 'commencé' : ''].filter(Boolean).join(' · ')}</small></button>${run ? `<button class="${b}" data-act="edit-int" data-id="${run.id}">${icon('report')}Continuer</button>` : `<button class="${b}" data-act="start-tache" data-id="${t.id}">${icon('wrench')}Je commence</button>`}</div>`;
  };
  return `<section class="tday" aria-label="Aujourd’hui pour moi"><h2>Aujourd’hui pour moi</h2><div class="td-l">${l.map(card).join('')}</div></section>`;
}
/* Téléphone et tablette : où en est la semaine (à faire, commencés, faits depuis lundi) */
function tProgHTML() {
  if (S.arch.taches || S.tpick) return '';
  const a = db.taches.filter(t => live(t) && t.actif !== false && !isListe(t) && forWho(t, S.pour) && !openRun(t)).length,
    r = db.interventions.filter(i => live(i) && i.statut !== 'terminee' && intFor(i, S.pour)).length,
    mon = mondayOf(todayISO()),
    f = db.interventions.filter(i => live(i) && i.statut === 'terminee' && (i.date || '') >= mon && intFor(i, S.pour)).length;
  const seg = (k, v, l, w) =>
    `<button type="button" class="tp-s tp-${k}" data-act="wtab" data-w="${w}"><i></i><b>${num(v)}</b> ${l}</button>`;
  return `<div class="tprog"><div class="tp-bar" aria-hidden="true"><i class="tp-a" style="flex-grow:${a}"></i><i class="tp-r" style="flex-grow:${r}"></i><i class="tp-f" style="flex-grow:${f}"></i></div><div class="tp-l">${seg('a', a, 'à faire', 'afaire')}${seg('r', r, plural(r, 'commencé', 'commencés'), 'encours')}${seg('f', f, plural(f, 'fait', 'faits') + ' depuis lundi', 'fait')}</div></div>`;
}
/* Tableau (ordinateur) : trois colonnes ; une carte d'« À faire » glissée sur « Commencé » = « Je commence »,
   sur « Fait » = le rapport ; une carte de « Commencé » glissée sur « Fait » = le rapport à terminer */
const T_GO = ['retard', 'semaine', 'asap', 'plus', 'vieux'];
const tbMeta = t =>
  `${tMet(t) ? `<span class="tm">${mdot(tMet(t))}${esc(metLbl(tMet(t)))}</span>` : ''}${t.lieu ? `<span>${icon('pin')}${esc(t.lieu)}</span>` : ''}<span>${esc(t.assign?.v ? assignLabel(t.assign) : 'N’importe qui')}</span>`;
function tbTache(t) {
  const k = getKks(t.kksId);
  return `<article class="tbc tk-${tKey(t)} ${S.sel.taches === t.id && !S.tbint ? 'sel' : ''}" data-act="select" data-id="${t.id}" data-drag="t" tabindex="0"><span class="des">${t.demande && !t.demande.ok ? '<span class="chip info dem">Demande</span> ' : ''}${esc(t.titre)}</span>${k ? `<span class="mach">${machLbl(k)}</span>` : ''}<span class="sub">${tbMeta(t)}</span><span class="tbc-f">${dueInfo(t).chip}<button class="tick" data-act="do-tache" data-id="${t.id}" title="C’est fait" aria-label="C’est fait : ${esc(t.titre)}">${icon('check')}</button></span></article>`;
}
function tbInt(i) {
  const t = i.tacheId ? get('taches', i.tacheId) : null,
    k = kInfo(i),
    done = i.statut === 'terminee',
    who = intPers(i).map(persName).filter(Boolean);
  return `<article class="tbc ${done ? 'tk-fait' : 'tk-run'} ${S.tbint === i.id ? 'sel' : ''}" data-act="tb-int" data-id="${i.id}" ${done ? '' : 'data-drag="r"'} tabindex="0"><span class="des">${esc(i.titre || t?.titre || '(sans titre)')}</span>${k?.code ? `<span class="mach">${esc(k.designation || '')} <span class="kc">${esc(k.code)}</span></span>` : ''}<span class="sub"><span class="ref">${esc(i.num || '')}</span><span>${fmtD(i.date)}</span>${who.length ? `<span>${esc(who.slice(0, 2).join(', '))}${who.length > 2 ? ' …' : ''}</span>` : ''}</span>${done ? '' : `<span class="tbc-f"><span class="chip info">Pas fini</span><button class="btn small tgo" data-act="edit-int" data-id="${i.id}">Continuer</button></span>`}</article>`;
}
function boardHTML() {
  const w = qWords(S.q.taches),
    d0 = todayISO(),
    from = isoAdd(d0, -7);
  const okI = i => live(i) && intFor(i, S.pour) && wsysOk(i.kksId) && (!w.length || w.every(x => intText(i).includes(x)));
  const todo = filteredTaches()
    .filter(t => t.actif !== false && !openRun(t))
    .sort(
      (a, b) => T_GO.indexOf(tKey(a)) - T_GO.indexOf(tKey(b)) || (a.prochaine || '9').localeCompare(b.prochaine || '9') || petitSort(a, b)
    );
  const run = db.interventions.filter(i => i.statut !== 'terminee' && okI(i)).sort((a, b) => b.date.localeCompare(a.date));
  const done = db.interventions
    .filter(i => i.statut === 'terminee' && (i.date || '') >= from && okI(i))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.num).localeCompare(String(a.num)));
  const LIM = 150;
  const col = (k, title, n, cards, none, foot = '') =>
    `<section class="tbcol" data-col="${k}" aria-label="${title}"><h2><span>${title}</span> <small>${num(n)}</small></h2><div class="tbc-l">${cards || `<p class="tb-none">${none}</p>`}</div>${foot}</section>`;
  return `<div class="tboard">${col(
    'afaire',
    'À faire',
    todo.length,
    todo.slice(0, LIM).map(tbTache).join('') +
      (todo.length > LIM ? `<p class="tb-more">Et ${num(todo.length - LIM)} autres : cherchez ou filtrez</p>` : ''),
    'Rien à faire'
  )}${col('run', 'Commencé', run.length, run.map(tbInt).join(''), 'Glissez un travail ici pour le commencer', `<button type="button" class="link tb-all" data-act="wtab" data-w="encours">Voir en liste</button>`)}${col(
    'fait',
    'Fait',
    done.length,
    done.slice(0, 60).map(tbInt).join(''),
    'Rien de fait ces 7 derniers jours',
    `<button type="button" class="link tb-all" data-act="wtab" data-w="fait">Tous les rapports faits</button>`
  )}</div>`;
}
function newTacheDialog(kksId) {
  tacheDialog(null, kksId);
}
/* Pastille de choix (bouton radio stylé) et pastille interrupteur (case à cocher) : grandes zones à toucher */
const sp = (name, value, label, cur, cls = '') =>
  `<label class="sp ${cls}"><input type="radio" name="${name}" value="${esc(value)}" ${String(cur) === String(value) ? 'checked' : ''}><span>${label}</span></label>`;
const tchip = (name, label, on) =>
  `<label class="tchip"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
function tacheDialog(t, kksId) {
  const isNew = !t,
    petit0 = t ? isPetit(t) : true;
  const v = t || {
    titre: '',
    description: '',
    kksId: kksId || '',
    assign: {type: 'groupe', v: ''},
    freq: {n: 1, unite: 'once'},
    prochaine: '',
    actif: true,
    prio: 'normale',
    rapport: 'oui'
  };
  const k = getKks(v.kksId);
  const assignItems = () => [
    ...db.listes.groupes
      .filter(g => db.personnes.some(p => p.groupe === g && p.actif !== false))
      .map(g => ({
        id: 'g:' + g,
        label: g,
        search: 'groupe métier ' + g,
        html: `<strong>${esc(g)}</strong>`,
        right: '<span class="muted">Corps de métier</span>'
      })),
    ...db.personnes
      .filter(p => p.actif !== false && live(p))
      .sort(persSort)
      .map(p => ({
        id: 'p:' + p.id,
        label: persName(p),
        search: persName(p) + ' ' + (p.groupe || ''),
        html: esc(persName(p)),
        right: `<span class="muted">${esc(p.groupe || '')}</span>`
      })),
    ...db.listes.fournisseurs
      .filter(n => !(db.listes.fournArch || []).includes(n))
      .map(n => ({
        id: 'f:' + n,
        label: n,
        search: 'entreprise ' + n,
        html: esc(n),
        right: '<span class="muted">Entreprise</span>'
      }))
  ];
  const aId = v.assign?.v ? ({personne: 'p:', four: 'f:'}[v.assign.type] || 'g:') + v.assign.v : '';
  /* Pastilles « Pour qui ? » : moi, puis « Autre… » (recherche : personne ou entreprise). Les corps de métier sont dans « Métier »
     (Thomas, décembre 2026) : donné à un groupe de métier = « N'importe qui » + ce métier, et l'inverse à l'enregistrement. */
  const me = meId() && getPers(meId());
  const whoPills = me ? [['p:' + me.id, 'Moi']] : [];
  const gMet = v.assign?.type === 'groupe' && v.assign.v ? metOf(v.assign.v) : '';
  const whoCur = !aId || gMet ? '' : whoPills.some(w => w[0] === aId) ? aId : 'other';
  const met0 = v.met || gMet;
  const quand0 = petit0 ? (v.prochaine ? 'date' : 'asap') : 'rec';
  dialog({
    title: isNew ? 'Nouveau travail' : 'Modifier le travail',
    cls: 'tdlg',
    body: `${
      isNew
        ? `<textarea class="t-title" name="titre" rows="1" required placeholder="Quel travail ? ex. Changer le néon de l’atelier" aria-label="Quel travail ? (plusieurs : un par ligne)" autocomplete="off"></textarea><p class="hint t-multi">Plusieurs travaux d’un coup : un par ligne</p>`
        : `<input class="t-title" name="titre" value="${esc(v.titre)}" required placeholder="Quel travail ? ex. Changer le néon de l’atelier" aria-label="Quel travail ?" autocomplete="off">`
    }
      <p class="t-sum" data-sum aria-live="polite"></p>
      <div class="fgrp"><span class="fl">${icon('calendar')}Quand ?</span>
        <div class="pills" role="radiogroup" aria-label="Quand ?">${sp('quand', 'asap', 'Dès que possible', quand0)}${sp('quand', 'date', 'À une date', quand0)}${sp('quand', 'rec', `${icon('repeat')}Ça revient`, quand0)}</div>
        <div class="dsub" data-q="date"><div class="qd">${[
          ['0', 'Aujourd’hui'],
          ['1', 'Demain'],
          ['mon', 'Lundi prochain']
        ]
          .map(([k2, l]) => `<button type="button" class="qd-b" data-pd="${k2}">${l}</button>`)
          .join('')}</div><input name="pdate" type="date" value="${petit0 ? esc(v.prochaine || '') : ''}" aria-label="Date"></div>
        <div class="dsub" data-q="rec" data-rec><div class="freq2"><span>Tous les</span><input name="n" type="number" min="1" step="1" value="${esc(v.freq.n || 1)}" aria-label="Intervalle" data-n><div class="pills" role="radiogroup" aria-label="Unité">${[
          ['jour', 'jours'],
          ['semaine', 'semaines'],
          ['mois', 'mois'],
          ['an', 'ans']
        ]
          .map(([k2, l]) => sp('unite', k2, l, petit0 ? 'mois' : v.freq.unite))
          .join('')}</div></div>
          <label>${isNew || petit0 ? 'Première fois le' : 'Prochaine fois le'}<input name="prochaine" type="date" value="${esc(petit0 ? v.prochaine || todayISO() : v.prochaine)}"></label><p class="hint" data-fprev></p></div>
      </div>
      <div class="fgrp" data-once><span class="fl">${icon('bell')}Urgence</span><div class="pills" role="radiogroup" aria-label="Urgence">${['basse', 'normale', 'haute'].map(k2 => sp('prio', k2, PRIO[k2][0], prioOf(v), 'p-' + k2)).join('')}</div></div>
      <div class="fgrp"><span class="fl">${icon('person')}Pour qui ?</span>
        <div class="pills" role="radiogroup" aria-label="Pour qui ?">${sp('who', '', 'N’importe qui', whoCur)}${whoPills.map(([k2, l]) => sp('who', k2, l, whoCur)).join('')}${sp('who', 'other', 'Autre…', whoCur)}</div>
        <div class="dsub" data-q="other"><input name="assign" data-id="${esc(whoCur === 'other' ? aId : '')}" data-label="${esc(whoCur === 'other' ? assignLabel(v.assign) : '')}" value="${esc(whoCur === 'other' ? assignLabel(v.assign) : '')}" placeholder="Tapez un nom : personne, équipe ou entreprise" aria-label="Personne, équipe ou entreprise"></div>
      </div>
      <div class="fgrp"><span class="fl">${icon('list')}Métier</span>
        <div class="pills" role="radiogroup" aria-label="Métier">${sp('met', '', 'Aucun', met0)}${T_METS.map(k2 => sp('met', k2, `${mdot(k2)}${esc(metLbl(k2))}`, met0)).join('')}</div></div>
      <div class="fgrp"><span class="fl">${icon('pin')}Où ? <span class="muted">· étage, local, facultatif</span></span><input name="lieu" value="${esc(v.lieu || '')}" placeholder="ex. S1, E3 local 12" aria-label="Où ?" autocomplete="off"></div>
      <div class="fgrp"><span class="fl">${icon('plant')}Équipement <span class="muted">· facultatif</span></span><input name="kks" data-id="${k ? k.id : ''}" data-label="${k ? esc(kksLabel(k)) : ''}" value="${k ? esc(kksLabel(k)) : ''}" placeholder="Code KKS ou nom de l’équipement" aria-label="Équipement"></div>
      <div class="fgrp"><span class="fl">${icon('edit')}Ce qu’il faut faire <span class="muted">· facultatif</span></span><textarea name="description" rows="4" placeholder="Consignes, détails…" aria-label="Ce qu’il faut faire">${esc(v.description)}</textarea></div>`,
    onOpen(f, d) {
      combo(f.elements.kks, {
        items: () =>
          db.kks.filter(live).map(x => ({
            id: x.id,
            key: x.code,
            label: kksLabel(x),
            search: x.code + ' ' + x.designation,
            html: `<span class="kks">${esc(x.code)}</span> ${esc(x.designation)}`
          }))
      });
      combo(f.elements.assign, {items: assignItems});
      const rv = n => f.querySelector(`input[name="${n}"]:checked`)?.value || '';
      /* Dates rapides */
      d.addEventListener('click', e => {
        const b = e.target.closest('[data-pd]');
        if (!b) return;
        const k2 = b.dataset.pd,
          dow = (new Date(todayISO() + 'T12:00').getDay() + 6) % 7;
        f.elements.pdate.value = k2 === 'mon' ? isoAdd(todayISO(), 7 - dow) : isoAdd(todayISO(), +k2);
        u();
      });
      const u = () => {
        const q = rv('quand'),
          rec = q === 'rec',
          un = rv('unite') || 'mois',
          n = Math.max(1, +val(f, 'n') || 1),
          p = val(f, 'prochaine'),
          who = rv('who');
        for (const el of $$('[data-q]', d)) el.hidden = el.dataset.q !== q && el.dataset.q !== who;
        $('[data-once]', d).hidden = rec;
        for (const b of $$('[data-pd]', d)) {
          const dow = (new Date(todayISO() + 'T12:00').getDay() + 6) % 7;
          b.classList.toggle(
            'on',
            f.elements.pdate.value === (b.dataset.pd === 'mon' ? isoAdd(todayISO(), 7 - dow) : isoAdd(todayISO(), +b.dataset.pd))
          );
        }
        $('[data-fprev]', d).textContent =
          !rec || !p ? '' : `${fmtD(p)}, puis ${fmtD(addFreq(p, n, un))}, ${fmtD(addFreq(addFreq(p, n, un), n, un))}…`;
        /* Résumé en une phrase : ce qui va être créé */
        const mt = rv('met'),
          whoL =
            who === 'other'
              ? f.elements.assign.value.trim()
              : who
                ? who.startsWith('p:')
                  ? 'moi'
                  : who.slice(2)
                : mt
                  ? db.listes.groupes.find(
                      x => metOf(x) === mt && db.personnes.some(p => p.groupe === x && p.actif !== false && live(p))
                    ) || metLbl(mt)
                  : '';
        const pd = val(f, 'pdate');
        const when = rec ? freqLabel({n, unite: un}).toLowerCase() : q === 'date' && pd ? 'pour le ' + fmtD(pd) : 'dès que possible';
        const prio = rv('prio');
        const kk = f.elements.kks.value.trim().split(' ')[0];
        const bits = [
          whoL ? `Pour <b>${esc(whoL)}</b>` : 'Pour <b>n’importe qui</b>',
          `<b>${esc(when)}</b>`,
          !rec && prio === 'haute' ? '<b class="hot">urgent</b>' : '',
          kk ? `sur <b class="mono">${esc(kk)}</b>` : ''
        ].filter(Boolean);
        // plusieurs lignes = plusieurs travaux : le bouton le dit
        const nl = isNew ? f.elements.titre.value.split('\n').filter(x => x.trim()).length : 1;
        if (isNew) {
          const ta = f.elements.titre;
          ta.style.height = 'auto';
          ta.style.height = Math.min(ta.scrollHeight + 2, 260) + 'px';
          $('button[type=submit]', d).textContent = nl > 1 ? `Créer ${nl} travaux` : 'Enregistrer';
        }
        $('[data-sum]', d).innerHTML = (nl > 1 ? `<b>${nl} travaux</b> · ` : '') + bits.join(' · ');
      };
      f.addEventListener('input', u);
      f.addEventListener('change', u);
      u();
      if (isNew) setTimeout(() => f.elements.titre.focus(), 30);
    },
    del: isNew ? null : archDel('taches', t, () => HARD.taches(t)),
    onSave(f) {
      const rv = n2 => f.querySelector(`input[name="${n2}"]:checked`)?.value || '';
      const titre = val(f, 'titre'),
        quand = rv('quand'),
        petit = quand !== 'rec',
        unite = petit ? 'once' : rv('unite') || 'mois',
        n = petit ? 1 : Math.max(1, Math.round(+val(f, 'n') || 1)),
        prochaine = quand === 'date' ? val(f, 'pdate') : quand === 'rec' ? val(f, 'prochaine') : '';
      if (quand === 'date' && !prochaine) throw new Error('Choisissez la date, ou « Dès que possible ».');
      if (!titre) throw new Error('Indiquez le travail.');
      if (!petit && !/^\d{4}-\d{2}-\d{2}$/.test(prochaine)) throw new Error('Indiquez la date de la première fois.');
      let kk = null;
      const ki = f.elements.kks;
      if (ki.value.trim()) {
        kk = getKks(ki.dataset.id) || findKks(ki.value);
        if (!kk) throw new Error('Repère KKS inconnu : choisissez-le dans la liste.');
      }
      const ai = f.elements.assign,
        who = rv('who');
      let assign = {type: 'groupe', v: ''},
        id = who === 'other' ? '' : who;
      if (who === 'other' && ai.value.trim()) {
        id = ai.dataset.id || '';
        if (!id) throw new Error('Choisissez une personne, une équipe ou une entreprise dans la liste.');
      }
      if (id) assign = {type: {g: 'groupe', p: 'personne', f: 'four'}[id[0]] || 'groupe', v: id.slice(2)};
      // « N'importe qui » + un métier = l'équipe de ce métier (pour « Moi et mon équipe » et le planning)
      else if (rv('met')) {
        const g = db.listes.groupes.find(
          x => metOf(x) === rv('met') && db.personnes.some(p => p.groupe === x && p.actif !== false && live(p))
        );
        if (g) assign = {type: 'groupe', v: g};
      }
      const data = {
        titre,
        description: val(f, 'description'),
        points: v.points || [],
        kksId: kk ? kk.id : '',
        met: rv('met'),
        lieu: val(f, 'lieu'),
        assign,
        freq: {n, unite},
        prochaine,
        rapport: 'oui',
        ...(petit ? {kind: 'petit', prio: rv('prio') || 'normale'} : {kind: 'rec'})
      };
      const lines = isNew
        ? titre
            .split('\n')
            .map(x => x.trim())
            .filter(Boolean)
        : [titre];
      tx(() => {
        if (isNew) {
          for (const l of lines) {
            const x = {id: uid(), actif: true, ...data, titre: l, points: [...data.points]};
            db.taches.push(x);
            S.sel.taches = x.id;
          }
          if (lines.length > 1) S.sel.taches = null;
        } else {
          Object.assign(t, data, petit && t.actif === false && isPetit(t) ? {} : {actif: true});
          delete t.arret;
        }
      });
      S.view = 'taches';
      S.tf = '';
      render();
      toast(
        isNew ? (lines.length > 1 ? `${lines.length} travaux ajoutés` : 'Travail ajouté') : 'Enregistré',
        '',
        isNew && lines.length > 1
      );
    }
  });
}
/* ---------- Reprendre des listes de travaux Excel (« Divers travaux électriques / mécanique / serrurerie… », décembre 2026) ----------
   Une ligne = un travail ordinaire : à faire (sans date, donc dans « À planifier » du Planning), fait (historique, avec sa date)
   ou annulé (archivé). Le métier vient du nom du fichier ; on peut le changer avant de reprendre. Reprendre deux fois le même
   fichier n'ajoute rien en double (clé src). */
const XL_MET = [
  [/electri/, 'elec'],
  [/automat/, 'auto'],
  [/meca/, 'meca'],
  [/serrur/, 'serr'],
  [/peint/, 'pein'],
  [/entretien|intend|nettoy/, 'intend']
];
const xlMet = txt => (XL_MET.find(([r]) => r.test(norm(txt || ''))) || [])[1] || '';
/** Date d'une case Excel (date, nombre de jours Excel, ou « 09.11.2021 ») en AAAA-MM-JJ, sinon ''. */
function xlDate(v) {
  const two = n => String(n).padStart(2, '0');
  if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${two(v.getMonth() + 1)}-${two(v.getDate())}`;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 864e5));
    return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
  }
  const m = String(v || '').match(/^\s*(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${two(m[2])}-${two(m[1])}`;
  return '';
}
/** Lit une liste (tableau de lignes) : {met, items: [{titre, prio, ajout, lieu, etat: 'open'|'done'|'annule', fin, desc, no}]}. */
function xlTravParse(rows, fileName) {
  const h = rows.findIndex(r => r.some(c => norm(String(c)).trim() === 'activite'));
  if (h < 0) return {met: xlMet(fileName), items: [], err: 'Colonne « Activité » introuvable'};
  const hd = rows[h].map(c => norm(String(c)).trim()),
    col = (...ns) => hd.findIndex(x => ns.includes(x)),
    cA = col('activite'),
    cP = col('priorite'),
    cD = col('date'),
    cL = col('etage', 'lieu'),
    cT = col('termine'),
    cF = col('fait'),
    cW = col('travaux'),
    cR = col('remarques', 'remarque'),
    cN = col('n°', 'no', 'numero'),
    title = rows
      .slice(0, h)
      .flat()
      .find(c => String(c).trim()),
    cell = (r, i) => (i < 0 ? '' : (r[i] ?? ''));
  const items = [];
  for (const r of rows.slice(h + 1)) {
    const titre = String(cell(r, cA)).replace(/\s+/g, ' ').trim();
    if (!titre) continue;
    const tv = cell(r, cT),
      ts = norm(String(tv)).trim(),
      fin = xlDate(tv);
    let etat = 'open';
    if (fin) etat = 'done';
    else if (/annul/.test(ts)) etat = 'annule';
    else if (/en cours/.test(ts)) etat = 'open';
    else if (ts || /^x$/i.test(String(cell(r, cF)).trim())) etat = 'done';
    const p = +cell(r, cP);
    const desc = [
      cell(r, cR) ? String(cell(r, cR)).trim() : '',
      cell(r, cW) ? 'Fait par : ' + String(cell(r, cW)).trim() : '',
      etat === 'open' && /en cours/.test(ts) ? 'En cours (liste Excel)' : '',
      etat === 'done' && !fin && ts ? 'Terminé : ' + String(tv).trim() : ''
    ]
      .filter(Boolean)
      .join('\n');
    items.push({
      titre,
      prio: p === 1 ? 'haute' : p === 3 ? 'basse' : 'normale',
      ajout: xlDate(cell(r, cD)),
      lieu: String(cell(r, cL)).replace(/\s+/g, ' ').trim(),
      etat,
      fin,
      desc,
      no: String(cell(r, cN) || '').trim()
    });
  }
  return {met: xlMet(fileName) || xlMet(title), title: String(title || '').trim(), items};
}
const xlSrc = (file, it) => 'xl:' + norm(file.replace(/\.[a-z]+$/i, '')) + '|' + norm(it.titre) + '|' + it.ajout + '|' + it.no;
/** Reprend les listes lues : [{file, met, items}] ; withDone = aussi les terminés et les annulés. Rend le nombre repris par état. */
function xlTravApply(lists, withDone) {
  const have = new Set(db.taches.map(t => t.src).filter(Boolean)),
    n = {open: 0, done: 0, annule: 0, deja: 0};
  tx(() => {
    for (const L of lists) {
      const g = db.listes.groupes.find(x => metOf(x) === L.met && db.personnes.some(p => p.groupe === x && p.actif !== false && live(p)));
      for (const it of L.items) {
        if (it.etat !== 'open' && !withDone) continue;
        const src = xlSrc(L.file, it);
        if (have.has(src)) {
          n.deja++;
          continue;
        }
        have.add(src);
        const t = {
          id: uid(),
          actif: it.etat === 'open',
          kind: 'petit',
          titre: it.titre,
          description: it.desc,
          points: [],
          kksId: '',
          met: L.met,
          lieu: it.lieu,
          assign: {type: 'groupe', v: g || ''},
          freq: {n: 1, unite: 'once'},
          prochaine: '',
          prio: it.prio,
          rapport: 'oui',
          ajout: it.ajout,
          src
        };
        if (it.etat === 'done') t.faits = [{date: it.fin || it.ajout || todayISO(), who: []}];
        if (it.etat === 'annule') Object.assign(t, {arch: todayISO(), archNote: 'Annulé (liste Excel)'});
        db.taches.push(t);
        n[it.etat]++;
      }
    }
  });
  return n;
}
function travImportDialog() {
  let lists = [];
  const prev = () =>
    lists.length
      ? `<div class="xl-l">${lists
          .map((L, i) => {
            const c = {open: 0, done: 0, annule: 0};
            L.items.forEach(it => c[it.etat]++);
            const deja = L.items.filter(it => db.taches.some(t => t.src === xlSrc(L.file, it))).length;
            return `<div class="xl-f"><b>${esc(L.file)}</b><span class="muted">${L.err ? esc(L.err) : `${c.open} à faire · ${c.done} ${plural(c.done, 'terminé', 'terminés')}${c.annule ? ` · ${c.annule} ${plural(c.annule, 'annulé', 'annulés')}` : ''}${deja ? ` · ${deja} déjà repris` : ''}`}</span>
              <label class="xl-m">Métier<select name="met-${i}">${opt('', 'Aucun', L.met)}${T_METS.map(k => opt(k, metLbl(k), L.met)).join('')}</select></label></div>`;
          })
          .join('')}</div>`
      : '';
  dialog({
    title: 'Reprendre des listes de travaux',
    saveLabel: 'Reprendre',
    body: `<p class="hint">Fichiers Excel avec les colonnes Priorité, Date, Étage (ou Lieu), Activité, Terminé. Chaque ligne devient un travail : à faire (dans « À planifier » du Planning), fait (avec sa date) ou annulé (archivé). Le métier vient du nom du fichier</p>
      <label class="xl-pick btn">${icon('upload')}Choisir les fichiers<input type="file" name="files" multiple accept=".xlsx,.xlsm,.xls,.csv" hidden></label>
      <div data-xl></div>
      <label class="tchip"><input type="checkbox" name="done" checked><span>Aussi les travaux terminés et annulés (historique)</span></label>`,
    onOpen(f, d) {
      f.elements.files.addEventListener('change', async e => {
        const box = $('[data-xl]', d);
        box.innerHTML = '<p class="muted">Lecture…</p>';
        await loadXlsx();
        lists = [];
        for (const file of e.target.files) {
          try {
            const wb = XLSX.read(await file.arrayBuffer(), {cellDates: true});
            let got = null;
            for (const n of wb.SheetNames) {
              const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], {header: 1, defval: '', raw: true});
              const r = xlTravParse(rows, file.name);
              if (r.items.length || !got) got = r;
              if (r.items.length) break;
            }
            lists.push({file: file.name, ...got});
          } catch (er) {
            lists.push({file: file.name, met: '', items: [], err: 'Fichier illisible'});
          }
        }
        box.innerHTML = prev();
      });
    },
    onSave(f) {
      const ok = lists.filter(L => L.items.length);
      if (!ok.length) throw new Error('Choisissez un ou plusieurs fichiers de travaux.');
      lists.forEach((L, i) => f.elements['met-' + i] && (L.met = f.elements['met-' + i].value));
      const n = xlTravApply(ok, f.elements.done.checked);
      // les listes restent à part : on les montre dans Travaux › Listes
      S.view = 'listes';
      S.lsk = ok[0].met || 'x:' + norm(ok[0].file.replace(/\.[a-z]+$/i, ''));
      S.lsv = 'afaire';
      render();
      toast(
        `${n.open} ${plural(n.open, 'travail à faire', 'travaux à faire')}${n.done ? `, ${n.done} ${plural(n.done, 'terminé', 'terminés')}` : ''}${n.annule ? `, ${n.annule} ${plural(n.annule, 'annulé', 'annulés')}` : ''} repris${n.deja ? ` · ${n.deja} déjà là` : ''}`,
        '',
        true
      );
    }
  });
}
function tachesSheetHTML() {
  const rows = [
    ...baseTaches()
      .filter(t => t.actif !== false && isPetit(t) && (prioOf(t) === 'haute' || daysTo(t.prochaine) <= 7))
      .sort(petitSort),
    ...baseTaches()
      .filter(t => t.actif !== false && !isPetit(t) && daysTo(t.prochaine) <= 7)
      .sort(urgSort)
  ];
  const who = S.pour ? (S.pour.startsWith('g:') ? S.pour.slice(2) : persName(getPers(S.pour.slice(2)) || {nom: ''})) : 'Tout le monde';
  return `<article class="rpt"><header class="rpt-head"><div><div class="rpt-org">Tridel · Maintenance</div><h1>Liste de travail</h1></div><div class="rpt-num"><div>${esc(who)}</div><div>${fmtD(todayISO())}</div></div></header>
    ${
      rows.length
        ? `<table class="rpt-tbl"><thead><tr><th style="width:8mm"></th><th>Tâche</th><th>Équipement</th><th>Pour</th><th>Prévue</th></tr></thead><tbody>${rows
            .map(t => {
              const k = getKks(t.kksId);
              return `<tr><td><span class="box"></span></td><td><strong>${esc(t.titre)}</strong>${t.description ? `<br><span style="font-size:8.5pt">${esc(t.description)}</span>` : ''}</td><td class="mono">${k ? esc(k.code) : ''}</td><td>${esc(assignLabel(t.assign))}</td><td>${fmtD(t.prochaine)}${daysTo(t.prochaine) < 0 ? ' (retard)' : ''}</td></tr>`;
            })
            .join('')}</tbody></table>`
        : '<p>Aucune tâche en retard ou prévue dans les 7 jours</p>'
    }
    <footer class="rpt-foot">Tâches en retard et des 7 prochains jours · imprimé le ${fmtDT(new Date().toISOString())} · TriFlow</footer></article>`;
}

function filteredInts() {
  const w = qWords(S.q.interventions);
  const rows = db.interventions.filter(
    i =>
      (S.arch.interventions ? i.arch : !i.arch) &&
      (S.arch.interventions || intFor(i, S.pour)) &&
      (S.arch.interventions || (S.statut === 'actives' ? i.statut !== 'terminee' : i.statut === 'terminee')) &&
      wsysOk(i.kksId) &&
      (!w.length || w.every(x => intText(i).includes(x)))
  );
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.num.localeCompare(a.num));
}
/* Anciens travaux cochés (avant décembre 2026), affichés dans l'onglet « Fait » */
function faitsSans() {
  const q = norm(S.q.interventions || ''),
    out = [];
  for (const t of db.taches) {
    if (!live(t) || isListe(t) || !(t.faits || []).length || !forWho(t, S.pour) || !wsysOk(t.kksId)) continue;
    const k = getKks(t.kksId);
    for (const f of t.faits) {
      const who = (f.who || []).map(getPers).filter(Boolean);
      if (q && !norm([t.titre, k?.code, k?.designation, assignLabel(t.assign), ...who.map(persName)].join(' ')).includes(q)) continue;
      out.push({virt: true, id: 't:' + t.id, t, k, date: f.date, num: '', who});
    }
  }
  return out;
}
VIEWS.interventions = {
  shell: travauxShell,
  list() {
    const head = '',
      openOnly = S.statut === 'actives' && !S.arch.interventions;
    const all = [...filteredInts(), ...(S.arch.interventions || openOnly ? [] : faitsSans())].sort(
      (a, b) => b.date.localeCompare(a.date) || String(b.num).localeCompare(String(a.num))
    );
    const pour = S.arch.interventions ? '' : `<div class="fbar">${pourSelect()}${niveau() < 1 && !S.wsys ? '' : wsysChip()}</div>`;
    if (!all.length) {
      const bar = pour;
      if (S.arch.interventions) return head + empty('Aucun rapport archivé', '');
      if (S.pour)
        return (
          head +
          bar +
          empty(`Rien pour ${esc(pourLabel(S.pour))}`, '<p><button class="btn small" data-act="pour-all">Voir tout le monde</button></p>')
        );
      if (norm(S.q.interventions)) return head + bar + empty('Rien ne correspond', '');
      return (
        head +
        bar +
        (openOnly
          ? empty(
              'Rien en cours',
              `<p>Tous les rapports sont terminés</p><button class="btn" data-act="new-int">${icon('report')}Nouveau rapport</button>`
            )
          : empty(
              'Rien de fait pour l’instant',
              `<p>Les rapports terminés et les travaux cochés arrivent ici</p><button class="btn" data-act="new-int">${icon('report')}Nouveau rapport</button>`
            ))
      );
    }
    /* Périodes simples : cette semaine, ce mois, cette année, tout (avec le nombre) ; en cherchant : tout */
    const t0 = todayISO(),
      PER = [
        ['sem', 'Cette semaine', isoAdd(t0, -((new Date(t0 + 'T12:00:00').getDay() + 6) % 7))],
        ['mois', 'Ce mois', t0.slice(0, 8) + '01'],
        ['an', 'Cette année', t0.slice(0, 5) + '01-01'],
        ['all', 'Tout', '']
      ],
      inPer = (i, k) => {
        const from = PER.find(p => p[0] === k)[2];
        return !from || (i.date || '') >= from;
      };
    const searching = !!norm(S.q.interventions);
    let y = openOnly
      ? 'all'
      : PER.some(p => p[0] === S.ryear)
        ? S.ryear
        : searching
          ? 'all'
          : all.filter(i => inPer(i, 'mois')).length >= 8 // début de mois : l'année, pour que la liste ne paraisse pas vide
            ? 'mois'
            : 'an';
    const rows = y === 'all' ? all : all.filter(i => inPer(i, y));
    const MO = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
      MS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const lim = S.rmore === y + norm(S.q.interventions) ? 1e9 : 400,
      shown = rows.slice(0, lim);
    const groups = [];
    for (const i of shown) {
      const k = (i.date || '').slice(0, 7);
      if (!groups.length || groups[groups.length - 1].k !== k) groups.push({k, list: []});
      groups[groups.length - 1].list.push(i);
    }
    const mcount = new Map();
    for (const i of rows) {
      const k = (i.date || '').slice(0, 7);
      mcount.set(k, (mcount.get(k) || 0) + 1);
    }
    const yrs = openOnly
      ? ''
      : fmenu(
          'Période',
          PER.find(p => p[0] === y)[1],
          PER.map(([k, l]) => ({act: 'ryear', data: {y: k}, l, n: all.filter(i => inPer(i, k)).length, on: y === k, base: k === 'all'}))
        );
    const pourM = S.arch.interventions ? '' : pourSelect(),
      chips =
        pourM || yrs ? `<div class="fbar">${pourM}${yrs}${S.arch.interventions || (niveau() < 1 && !S.wsys) ? '' : wsysChip()}</div>` : '';
    const day = d => `<span class="rday"><b>${+d.slice(8, 10) || ''}</b><small>${MS[+d.slice(5, 7) - 1] || ''}</small></span>`;
    const rq = k =>
      `<span class="requip" title="${esc([k.designation, k.code].filter(Boolean).join(' · '))}"><span class="rq">${esc(k.designation || '')}</span>${k.code ? `<span class="mono">${esc(k.code)}</span>` : ''}</span>`;
    const row = i => {
      const d = i.date || '';
      if (i.virt)
        return `<button class="rrow ${S.sel.interventions === i.id ? 'sel' : ''}" data-act="select" data-id="${i.id}">${day(d)}
        <span class="pm"><span class="pdes">${esc(i.t.titre)}</span>${i.k ? rq(i.k) : ''}<span class="ploc">${
          i.who.length
            ? `<span class="muted rwho">${esc(
                i.who
                  .slice(0, 3)
                  .map(x => x.nom)
                  .join(', ')
              )}</span>`
            : ''
        }</span></span></button>`;
      const k = kInfo(i),
        who =
          intPers(i)
            .slice(0, 3)
            .map(x => x.nom)
            .join(', ') + (i.intervenants.length > 3 ? ` +${i.intervenants.length - 3}` : '');
      return `<button class="rrow ${S.sel.interventions === i.id ? 'sel' : ''}" data-act="select" data-id="${i.id}">${day(d)}
        <span class="pm"><span class="pdes">${esc(i.titre || '(sans titre)')}</span>${k?.code || k?.designation ? rq(k) : ''}<span class="ploc">${i.num ? `<span class="pid">${esc(i.num)}</span>` : ''}${who ? `<span class="muted rwho">${esc(who)}</span>` : ''}</span></span>
        ${i.statut !== 'terminee' && (!openOnly || i.statut !== 'encours') ? statutChip(i.statut) : ''}</button>`;
    };
    return `${head}${chips}${yrs || openOnly ? '' : `<div class="list-bar"><span class="muted">${nbs(rows.length, 'rapport', 'rapports')}</span></div>`}
      <div class="rlist">${groups.map(g => `<div class="rmonth"><span>${g.k ? MO[+g.k.slice(5, 7) - 1].replace(/^./, c => c.toUpperCase()) + ' ' + g.k.slice(0, 4) : 'Sans date'}</span><small>${mcount.get(g.k) || g.list.length}</small></div>${g.list.map(row).join('')}`).join('')}
      ${rows.length > shown.length ? `<p class="list-note"><button class="link" data-act="rmore" data-k="${esc(y + norm(S.q.interventions))}">Afficher les ${rows.length - shown.length} autres</button></p>` : ''}</div>`;
  },
  detail() {
    const sid = String(S.sel.interventions || '');
    if (sid.startsWith('t:')) {
      const keep = S.sel.taches;
      S.sel.taches = sid.slice(2);
      const h = VIEWS.taches.detail();
      S.sel.taches = keep;
      return h;
    }
    const i = getInt(sid);
    if (!i) return placeholder('report', 'Choisissez un élément de la liste');
    const k = kInfo(i),
      T = tInfo(i);
    const fini = i.statut === 'terminee',
      suite = !fini && !i.arch; // « Continuer le rapport » ouvre la même fenêtre que « Modifier » : un seul des deux
    const whoBtn = x =>
      getPers(x.id)
        ? `data-act="pers-ints" data-id="${x.id}"`
        : isFourId(x.id)
          ? `data-act="four-ints" data-name="${esc(x.id.slice(5))}"`
          : `data-act="name-ints" data-name="${esc(x.nom)}"`;
    const who = intPers(i)
      .map(
        x =>
          `<span class="fi-who"><button class="link" ${whoBtn(x)} title="Tous ses rapports">${esc(persName(x))}</button>${x.groupe ? `<small>${esc(x.groupe)}</small>` : ''}</span>`
      )
      .join('');
    const pts = i.points || [],
      pick = i.res ? intPickHTML(i) : '';
    const etat = {terminee: ['ok', 'Terminé'], encours: ['run', 'Commencé']}[i.statut] || ['', 'Pas commencé'];
    return `${archBanner('interventions', i)}${ficheHead({
      code: i.num,
      title: i.titre || '(sans titre)',
      meta: `<span class="fi-st ${etat[0]}">${etat[1]}</span>${i.date ? `<span>${esc(new Date(i.date + 'T12:00:00').toLocaleDateString('fr-CH', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}).replace(',', ''))}</span>` : ''}`,
      main: suite ? `<button class="btn primary" data-act="edit-int" data-id="${i.id}">${icon('report')}Continuer le rapport</button>` : '',
      edit: suite ? '' : `<button class="btn" data-act="edit-int" data-id="${i.id}">${icon('edit')}Modifier</button>`,
      tools: `${toolBtn(['print-int', 'Imprimer', 'printer', {id: i.id}])}${toolBtn(i.arch ? ['unarch', 'Restaurer le rapport', 'archive', {col: 'interventions', id: i.id}] : ['arch', 'Archiver le rapport', 'archive', {col: 'interventions', id: i.id}])}${toolBtn(hardItem('interventions', i.id), 'danger-ghost')}`
    })}${ficheRows([
      ['Équipement', k ? equipHTML(k.designation, k.code ? kTagI(i) : '') : ''],
      [
        'Tâche',
        T
          ? `${get('taches', i.tacheId) ? `<button class="link" data-act="goto" data-view="taches" data-id="${i.tacheId}">${esc(T.titre)}</button>` : esc(T.titre)} <span class="muted">· ${esc(T.freq)}</span>`
          : ''
      ],
      [intPers(i).length > 1 ? 'Intervenants' : 'Intervenant', who, {c: 'who'}],
      ['Constat', i.constat ? `<p class="pre">${esc(i.constat)}</p>` : '', {w: 1, c: 'txt'}],
      ['Travaux réalisés', i.travaux ? travauxHTML(i.travaux) : '<p class="muted">Rien d’écrit pour l’instant</p>', {w: 1, c: 'txt'}],
      [
        'Points contrôlés',
        pts.length
          ? `<ul class="fi-pts">${pts.map(p => `<li class="${p.ok ? 'ok' : 'no'}">${p.ok ? icon('check') : '<i class="bx"></i>'}<span>${esc(p.t)}${p.ok ? '' : ' <small>pas fait</small>'}</span></li>`).join('')}</ul>`
          : '',
        {w: 1, n: `${pts.filter(p => p.ok).length} / ${pts.length}`}
      ],
      ['Photos', (i.photos || []).length ? photoStrip(i.photos, {col: 'interventions', id: i.id}) : '', {w: 1}],
      [
        i.res ? 'Pièces réservées' : 'Pièces utilisées',
        i.pieces.length && !pick
          ? `<ul class="fi-parts">${i.pieces
              .map(x => {
                const s = lineInfo(x, i);
                return partLine({id: getPiece(x.pieceId)?.id, name: s.designation, ref: s.ref, place: s.lieu, qty: x.qte, unit: s.unite});
              })
              .join('')}</ul>${i.res ? '<p class="fi-hint">Elles sortent du stock quand le rapport est terminé</p>' : ''}`
          : '',
        {w: 1}
      ]
    ])}${pick}${byLine(i)}`;
  }
};

/* Rapport « Pas fini » : les pièces réservées et où les prendre, dans le même cadre que la fiche pièce. Une ligne par pièce ;
   le numéro est celui de sa rangée sur le plan (S.ipick = la rangée dessinée). Rien si aucune n'est sur une étagère. */
function intPickHTML(i) {
  const ids = new Set(i.pieces.map(x => x.lieuId)),
    xsOf = r => r.units.flatMap(u => Object.values(u.lvs).flat()).filter(x => ids.has(x.l.id)),
    rows = etgAllRows().filter(r => xsOf(r).length);
  if (!rows.length) return '';
  const R = rows.find(r => r.key === S.ipick) || rows[0],
    at = new Map(rows.flatMap((r, n) => xsOf(r).map(x => [x.l.id, n]))),
    many = rows.length > 1;
  const line = x => {
    const s = lineInfo(x, i),
      n = at.get(x.lieuId),
      r = rows[n],
      p = getPiece(x.pieceId),
      body = partBody({
        lead: many && r ? `<span class="pv-n">${n + 1}</span>` : '',
        name: s.designation,
        ref: s.ref,
        place: s.lieu,
        qty: x.qte,
        unit: s.unite
      });
    return `<li>${many && r ? `<button class="pv-stop${r === R ? ' on' : ''}" data-act="ipick" data-k="${esc(r.key)}" aria-pressed="${r === R}" title="Voir cet endroit">${body}</button>` : `<div class="pv-line">${body}</div>`}${p ? goArrow('pieces', p.id, 'Ouvrir la pièce ' + p.ref) : ''}</li>`;
  };
  return `<section class="pv-card pv-etg pick"><div class="pv-c1"><span class="pv-kl">Pièces réservées · où les prendre</span>
      <ol class="pv-places">${[...i.pieces]
        .sort((a, b) => (at.get(a.lieuId) ?? 99) - (at.get(b.lieuId) ?? 99))
        .map(line)
        .join('')}</ol>
      <p class="pv-kl fi-hint">Elles sortent du stock quand le rapport est terminé</p></div>
    <div class="pv-c2">${etgStage(
      R,
      xsOf(R).map(x => x.l.id),
      ' ',
      'small',
      4900,
      etgSceneHTML(R, many ? Object.fromEntries(rows.map((r, n) => [r.key, n + 1])) : null)
    )}</div></section>`;
}

const kksRows = rows =>
  `<div class="tbl-wrap"><table class="tbl"><tbody>${rows.map(k => `<tr data-act="select" data-id="${k.id}" class="${S.sel.kks === k.id ? 'sel' : ''}" tabindex="0"><td style="width:1%"><span class="kks">${esc(k.code)}</span></td><td>${esc(k.designation)}</td></tr>`).join('')}</tbody></table></div>`;
/* Regroupement des équipements d'un système : 1HHX10… (n° de sous-ensemble), puis par type (AA vannes, AP pompes…) */
const KKS_TYPES = {
  AA: 'Vannes et robinetterie',
  AB: 'Clapets et registres',
  AC: 'Échangeurs de chaleur',
  AE: 'Levage et rotation',
  AF: 'Convoyeurs',
  AH: 'Chauffage et refroidissement',
  AJ: 'Broyage',
  AM: 'Agitateurs et mélangeurs',
  AN: 'Ventilateurs et compresseurs',
  AP: 'Pompes',
  AT: 'Filtres et nettoyage',
  AU: 'Transmissions et réducteurs',
  BB: 'Réservoirs et bâches',
  BN: 'Éjecteurs et injecteurs',
  BP: 'Diaphragmes',
  BR: 'Tuyauteries et gaines',
  BS: 'Silencieux',
  BZ: 'Supports et divers',
  CE: 'Mesures électriques',
  CF: 'Mesures de débit',
  CG: 'Mesures de position',
  CL: 'Mesures de niveau',
  CP: 'Mesures de pression',
  CQ: 'Analyses',
  CS: 'Mesures de vitesse',
  CT: 'Mesures de température',
  CY: 'Vibrations',
  CU: 'Mesures combinées'
};
const kksParts = code => {
  const m = String(code)
    .replace(/\s+/g, '')
    .match(/^(\d?)([A-Z]{3})(\d{2})([A-Z]{2})?/);
  return m ? {grp: m[1] + m[2] + m[3], unit: m[1], num: m[3], type: m[4] || ''} : {grp: '', unit: '', num: '', type: ''};
};
const typeName = t => KKS_TYPES[t] || (t[0] === 'C' ? 'Mesures' : t[0] === 'E' ? 'Signaux et automatisme' : t ? 'Autres' : 'Ensemble');
function kksGroups(rows) {
  const byCode = new Map(db.kks.map(k => [k.code.replace(/\s+/g, ''), k]));
  const groups = new Map();
  for (const k of rows) {
    const g = kksParts(k.code).grp || '—';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(k);
  }
  return `<div class="kgroups">${[...groups]
    .sort((a, b) => coll.compare(a[0].slice(1), b[0].slice(1)) || coll.compare(a[0], b[0]))
    .map(([g, ks]) => {
      const own = byCode.get(g),
        p = kksParts(g),
        open = S.grpOpen.has(g) || groups.size === 1;
      const name =
        g === '—'
          ? 'Général'
          : own
            ? own.designation
            : (() => {
                const c = ks.filter(k => /\d$/.test(k.code) && kksParts(k.code).type !== 'BR');
                return (c.length ? c : ks).map(k => k.designation).sort((x, y) => y.length - x.length)[0];
              })();
      const line = p.unit === '1' ? 'Ligne 1' : p.unit === '2' ? 'Ligne 2' : p.unit === '0' ? 'Commun' : '';
      if (ks.length === 1 && !own) return `<div class="kgrp single">${kksRows(ks)}</div>`;
      const types = new Map();
      for (const k of ks) {
        const t = kksParts(k.code).type;
        const n = typeName(t);
        if (!types.has(n)) types.set(n, []);
        types.get(n).push(k);
      }
      return `<div class="kgrp ${open ? 'open' : ''}"><button class="kgrp-h" data-act="kgrp" data-g="${esc(g)}" aria-expanded="${open}"><span class="chev ${open ? 'open' : ''}">${icon('chev')}</span><b class="code">${esc(g)}</b><span class="t">${esc(name)}</span>${line ? `<span class="chip">${line}</span>` : ''}<span class="cnt">${ks.length}</span></button>
      ${open ? [...types].map(([n, list]) => `${types.size > 1 ? `<div class="ktype">${esc(n)} <span class="muted">${list.length}</span></div>` : ''}${kksRows(list)}`).join('') : ''}</div>`;
    })
    .join('')}</div>`;
}
const kksSort = (a, b) => coll.compare(a.code.replace(/^\d+/, ''), b.code.replace(/^\d+/, '')) || coll.compare(a.code, b.code);
VIEWS.kks = {
  shell: () => `<header class="page-head"><h1>Installation</h1><div class="tools">
    ${menu(
      [
        ['new-kks', 'Un seul équipement', 'plus', {}],
        ['import-kks', 'Plusieurs (coller une liste)', 'list', {}]
      ],
      'Ajouter',
      'plus',
      'primary'
    )}<span class="head-tools">${toolBtn(['xl-kks', 'Exporter en Excel', 'excel', {}])}${toolBtn(archItem('kks'))}</span></div></header>
    ${listPane('kks', 'KKS ou équipement…')}`,
  list() {
    if (!db.kks.length) return empty('Aucun équipement', '<p>Ajoutez-les avec « Coller une liste »</p>');
    if (S.arch.kks) {
      const ar = db.kks.filter(k => k.arch).sort(kksSort);
      return ar.length
        ? `<p class="list-note">${nbs(ar.length, 'équipement archivé', 'équipements archivés')}</p>${kksRows(ar)}`
        : empty('Aucun équipement archivé', '');
    }
    const q = norm(S.q.kks);
    if (q) {
      const rows = db.kks
        .filter(live)
        .filter(k => norm(`${k.code} ${k.designation}`).includes(q) || norm(k.code.replace(/\s+/g, '')).includes(q.replace(/\s+/g, '')))
        .sort(kksSort);
      if (!rows.length) return empty('Rien ne correspond', '');
      return `<p class="list-note">${nbs(rows.length, 'équipement', 'équipements')}${rows.length > 300 ? ', les 300 premiers affichés' : ''}</p>${kksRows(rows.slice(0, 300))}`;
    }
    const k = getKks(S.sel.kks);
    if (k && S.sysAuto !== k.id) {
      S.sysAuto = k.id;
      S.sys = sysEff(k.code) || '?';
      if (S.sys !== '?') {
        S.sysExp.add(S.sys[0]);
        S.sysExp.add(S.sys.slice(0, 2));
      }
    }
    const cnt = new Map();
    for (const x of db.kks.filter(live)) {
      const c = sysEff(x.code) || '?';
      cnt.set(c, (cnt.get(c) || 0) + 1);
    }
    const s3 = [...cnt.keys()].filter(c => c !== '?').sort();
    const n = pre => s3.filter(c => c.startsWith(pre)).reduce((a, c) => a + cnt.get(c), 0);
    const node = (c, lvl, open, label) =>
      `<button class="tnode l${lvl} ${S.sys === c ? 'sel' : ''}" data-act="sys-sel" data-sys="${c}" ${lvl < 3 ? `aria-expanded="${open}"` : ''}>${lvl < 3 ? `<span class="chev ${open ? 'open' : ''}">${icon('chev')}</span>` : '<span class="tdot"></span>'}<span class="t"><b class="code">${c}</b>${label}</span><span class="cnt">${lvl < 3 ? n(c) : cnt.get(c)}</span></button>`;
    let h = '<div class="tree">';
    for (const L of [...new Set(s3.map(c => c[0]))]) {
      const o1 = S.sysExp.has(L);
      h += node(L, 1, o1, esc(sysName(L)));
      if (!o1) continue;
      for (const L2 of [...new Set(s3.filter(c => c[0] === L).map(c => c.slice(0, 2)))]) {
        const o2 = S.sysExp.has(L2);
        h += node(L2, 2, o2, esc(sysName(L2)));
        if (o2) for (const c of s3.filter(c => c.startsWith(L2))) h += node(c, 3, false, esc(sysName(c)));
      }
    }
    if (cnt.get('?'))
      h += `<button class="tnode l1 ${S.sys === '?' ? 'sel' : ''}" data-act="sys-sel" data-sys="?"><span class="tdot"></span><span class="t">Sans système</span><span class="cnt">${cnt.get('?')}</span></button>`;
    return h + '</div>';
  },
  detail() {
    const k = getKks(S.sel.kks);
    if (!k) {
      const cnt = new Map();
      for (const x of db.kks.filter(live)) {
        const c = sysEff(x.code) || '?';
        cnt.set(c, (cnt.get(c) || 0) + 1);
      }
      const n = pre => [...cnt].filter(([c]) => c !== '?' && c.startsWith(pre)).reduce((a, [, v]) => a + v, 0);
      const cur = S.sys === '?' ? '' : S.sys;
      const crumb = `<nav class="crumbs"><button class="link" data-act="sys-sel" data-sys="">Installation</button>${[...cur]
        .map((_, i) => cur.slice(0, i + 1))
        .map(
          c =>
            ` <span class="muted">›</span> ${c === cur ? `<strong>${c}</strong>` : `<button class="link" data-act="sys-sel" data-sys="${c}">${c}</button>`}`
        )
        .join('')}</nav>`;
      if (S.sys === '?' || cur.length === 3) {
        const rows = db.kks.filter(x => live(x) && (S.sys === '?' ? !sysEff(x.code) : sysEff(x.code) === S.sys)).sort(kksSort);
        return `${crumb}<div class="sys-head"><h3><b class="code">${S.sys === '?' ? '' : cur}</b>${S.sys === '?' ? 'Sans système' : esc(sysName(cur))}</h3><span class="cnt">${rows.length} équip.</span></div>
          ${rows.length ? (rows.length > 12 && S.sys !== '?' ? kksGroups(rows) : kksRows(rows)) : '<p class="empty-line" style="padding:16px 0">Aucun équipement</p>'}`;
      }
      if (!cur) return placeholder('plant', 'Choisissez un système');
      const kids = [...new Set([...cnt.keys()].filter(c => c !== '?' && c.startsWith(cur)).map(c => c.slice(0, cur.length + 1)))].sort();
      return `${crumb}${cur ? `<div class="sys-head"><h3><b class="code">${cur}</b>${esc(sysName(cur))}</h3><span class="cnt">${n(cur)} équip.</span></div>` : ''}
        <div class="sys-kids">${kids.map(c => `<button class="sys-kid" data-act="sys-sel" data-sys="${c}"><b class="code">${c}</b><span class="t">${esc(sysName(c)) || '<span class="muted">Sans nom</span>'}</span><span class="cnt">${n(c)}</span>${icon('chev')}</button>`).join('')}</div>`;
    }
    const ps = db.pieces.filter(p => live(p) && p.kks.includes(k.id)).sort((a, b) => coll.compare(a.designation, b.designation)),
      ints = db.interventions.filter(i => live(i) && i.kksId === k.id).sort((a, b) => b.date.localeCompare(a.date)),
      ts = db.taches.filter(t => live(t) && t.kksId === k.id);
    const nxt = ts.filter(t => t.actif !== false).sort((a, b) => a.prochaine.localeCompare(b.prochaine))[0],
      inStock = ps.filter(p => dispo(p) > 0).length,
      allI = S.kAll === k.id;
    const stat = (n, t, sub, tone = '') =>
      `<div class="kst ${tone}"><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    return `${S.q.kks || S.arch.kks ? `<button class="btn small m-only back-list" data-act="desel">${icon('chev')}Retour</button>` : `<button class="btn small back" data-act="kks-back">${icon('chev')}${sysEff(k.code) ? `${sysEff(k.code)} ${esc(sysName(sysEff(k.code)))}` : 'Retour'}</button>`}${archBanner('kks', k)}
      <div class="pd-head"><span class="kks big">${esc(k.code)}</span><div class="pd-tools"><button class="btn small" data-act="edit-kks" data-id="${k.id}">${icon('edit')}Modifier</button>${niveau() >= 1 ? `<button class="btn small k-newt" data-act="new-tache" data-kks="${k.id}">${icon('plus')}Travail</button>` : ''}${toolBtn(k.arch ? ['unarch', 'Restaurer l’équipement', 'archive', {col: 'kks', id: k.id}] : ['arch', 'Archiver l’équipement', 'archive', {col: 'kks', id: k.id}])}</div></div>
      <h2 class="pd-title">${esc(k.designation)}</h2>
      <p class="pd-sub">${sysEff(k.code) ? `<button class="link" data-act="sys-sel" data-sys="${sysEff(k.code)}">${esc(sysLabel(k.code))}</button>` : '<span class="muted">Sans système</span>'}</p>
      <div class="kstats">${stat(ps.length, plural(ps.length, 'pièce de rechange', 'pièces de rechange'), ps.length ? `${inStock} en stock` : '', ps.length && !inStock ? 'bad' : '')}${stat(ints.length, plural(ints.length, 'rapport', 'rapports'), ints[0] ? `dernier le ${fmtD(ints[0].date)}` : '')}${stat(ts.length, plural(ts.length, 'travail', 'travaux'), nxt ? `prochaine le ${fmtD(nxt.prochaine)}` : '', nxt && daysTo(nxt.prochaine) < 0 ? 'bad' : '')}</div>
      <div class="kacts kbig"><button class="btn kb-sig" data-act="signal" data-kks="${k.id}">${icon('bell')}<span>Signaler un problème</span></button><button class="btn primary kb-fait" data-act="new-int" data-kks="${k.id}">${icon('report')}<span>J’ai fait un travail</span></button></div>
      <section class="pd-sec"><h3>${icon('report')}${allI ? 'Rapports' : 'Les derniers rapports'} <span class="muted">${ints.length || ''}</span></h3>${ints.length ? intTable(allI ? ints : ints.slice(0, 3), true) + (ints.length > 3 ? `<button class="link" data-act="k-all" data-id="${k.id}">${allI ? 'Réduire' : `Voir les ${ints.length} rapports`}</button>` : '') : '<p class="empty-line">Aucun rapport sur cet équipement</p>'}</section>
      ${ts.length ? `<section class="pd-sec"><h3>${icon('repeat')}Travaux</h3><div class="tbl-wrap"><table class="tbl compact"><tbody>${ts.map(t => tacheRow(t, false)).join('')}</tbody></table></div></section>` : ''}
      <section class="pd-sec"><h3>${icon('box')}Pièces de rechange <span class="muted">${ps.length || ''}</span></h3>
        ${
          ps.length
            ? `<div class="four-list">${ps
                .map(p => {
                  const mp = mainPlace(p);
                  return `<div class="kp"><button class="four-p" data-act="goto" data-view="pieces" data-id="${p.id}"><span class="pid">${esc(p.ref)}</span><span class="t">${esc(p.designation)}</span>${mp ? plate(mp, false) : ''}<span class="q">${num(dispo(p))} <small>${esc(p.unite)}</small></span></button><button class="icon-btn" data-act="unlink-kks" data-piece="${p.id}" data-id="${k.id}" aria-label="Retirer ${esc(p.ref)}" title="Retirer le lien">×</button></div>`;
                })
                .join('')}</div>`
            : '<p class="empty-line">Aucune pièce liée</p>'
        }
        <form class="inline-form" data-form="link-piece" data-kks="${k.id}"><input name="piece" list="dl-pieces" placeholder="Lier une pièce (ID ou désignation)" aria-label="Pièce à lier" autocomplete="off"><button class="btn">Lier</button></form></section>`;
  }
};

/* ---------- Signaler un problème (demande d'intervention) ----------
   N'importe qui : quoi, où (facultatif), quel métier, urgent ?, photo. Devient un petit travail marqué « Demande »,
   que le responsable du métier (Options › Rôles) ou un cadre accepte ou refuse. */
const canValidate = t =>
  canDel() || (db.reglages.resp || {})[t.assign?.type === 'groupe' ? t.assign.v : getPers(t.assign?.v)?.groupe] === meId();
function demandeHTML(t) {
  if (!t.demande) return '';
  const by = getPers(t.demande.by);
  if (t.demande.ok)
    return `<p class="dem-line">${icon('check')}<span>Demande de ${esc(by ? persName(by) : 'quelqu’un')} le ${fmtD(t.demande.at.slice(0, 10))}, acceptée${getPers(t.demande.okBy) ? ' par ' + esc(persName(getPers(t.demande.okBy))) : ''}.</span></p>`;
  return `<div class="dem-box"><p><b>Demande à valider</b> · signalée par ${esc(by ? persName(by) : 'quelqu’un')} le ${fmtD(t.demande.at.slice(0, 10))}.</p>${
    canValidate(t) && !t.arch
      ? `<div class="dem-act"><button class="btn primary" data-act="dem-ok" data-id="${t.id}">${icon('check')}Accepter</button><button class="btn" data-act="arch" data-col="taches" data-id="${t.id}">Refuser</button></div>`
      : '<p class="muted">En attente du responsable du métier</p>'
  }</div>`;
}
function signalDialog(kksId) {
  const k0 = kksId ? getKks(kksId) : null;
  const groups = METIERS.map(([k, lbl]) => [k, lbl, db.listes.groupes.find(g => metOf(g) === k)]).filter(x => x[2]);
  const mine = metOf(getPers(meId())?.groupe);
  dialog({
    title: 'Signaler un problème',
    saveLabel: 'Envoyer',
    cls: 'rdlg sdlg',
    body: `${k0 ? `<p class="s-mach">${icon('plant')}<b>${esc(k0.designation || k0.code)}</b> <span class="kc">${esc(k0.code)}</span></p>` : ''}
      <section class="r-fait"><label for="s-titre">Quel est le problème ?</label><textarea id="s-titre" name="titre" rows="3" required placeholder="ex. Fuite d’huile sous la pompe"></textarea>
      <div class="r-acts">${HAS_DICT ? `<button type="button" class="btn r-dict" data-dict="titre" aria-label="Dicter le problème">${icon('mic')}<span>Dicter</span></button>` : ''}<label class="btn r-photo">${icon('camera')}<span>Photo</span><input type="file" accept="image/*" capture="environment" data-photo-pick hidden></label></div>
      <div data-phwrap>${photoStrip([], {}, false)}</div></section>
      <label ${k0 ? 'hidden' : ''}>Sur quel équipement ? <span class="muted">(facultatif)</span><input name="kks" data-id="${k0 ? k0.id : ''}" value="${k0 ? esc(kksLabel(k0)) : ''}" placeholder="Code ou nom de l’équipement"></label>
      <fieldset><legend>Pour quel métier ?</legend><div class="prio-pick">${groups.map(([k, lbl, g]) => `<label class="prio-o"><input type="radio" name="grp" value="${esc(g)}" ${k === mine ? 'checked' : ''}><span>${mdot(k)}${lbl}</span></label>`).join('')}</div></fieldset>
      <label class="toggle"><input type="checkbox" name="urgent"> C’est urgent</label>`,
    onOpen(f, d) {
      d._photos = [];
      combo(f.elements.kks, {
        items: () =>
          db.kks.filter(live).map(x => ({
            id: x.id,
            key: x.code,
            label: kksLabel(x),
            search: x.code + ' ' + x.designation,
            html: `<span class="kks">${esc(x.code)}</span> ${esc(x.designation)}`
          }))
      });
      d.addEventListener('change', async e => {
        const inp = e.target.closest('[data-photo-pick]');
        if (!inp || !inp.files?.length) return;
        try {
          for (const fl of inp.files) d._photos.push(await photoUpload(fl, 'demandes'));
          $('[data-phwrap]', d).innerHTML = photoStrip(d._photos, {}, false);
        } catch (er) {
          toast(er.message, 'bad');
        }
      });
    },
    onSave(f, d) {
      const titre = val(f, 'titre');
      if (!titre) throw new Error('Décrivez le problème en quelques mots.');
      const kk = f.elements.kks.dataset.id ? getKks(f.elements.kks.dataset.id) : null;
      if (val(f, 'kks') && !kk) throw new Error('Repère inconnu : choisissez-le dans la liste, ou laissez vide.');
      const g = (f.querySelector('input[name=grp]:checked') || {}).value || '';
      if (!g) throw new Error('Choisissez le métier concerné (une touche).');
      const x = {
        id: uid(),
        titre,
        description: '',
        kksId: kk ? kk.id : '',
        assign: {type: 'groupe', v: g},
        freq: {n: 1, unite: 'once'},
        prochaine: '',
        actif: true,
        kind: 'petit',
        prio: f.elements.urgent.checked ? 'haute' : 'normale',
        rapport: '',
        photos: d._photos || [],
        demande: {by: meId() || '', at: new Date().toISOString(), ok: false}
      };
      tx(() => db.taches.push(x));
      render();
      toast('Merci, c’est signalé. Le responsable du métier va le prendre en charge.', '', true);
    }
  });
}

/* ---------- Travaux › Listes (décembre 2026, compromis entre Thomas et un collègue) ----------
   Les listes de travaux (fichiers Excel repris, ou lignes ajoutées ici) restent à part : elles ne se mélangent plus
   avec « À faire », se lisent comme le fichier (priorité, date, lieu, travail, fait), se cochent d'un toucher et se
   ré-exportent en Excel. Le lien avec la GMAO : chaque ligne est un travail de la base (planning, machine facultative)
   et « Passer dans la GMAO » (gmao:1) en fait un travail habituel, avec son rapport. */
function lsAll() {
  const m = new Map();
  for (const t of db.taches) if (live(t) && isListe(t)) (m.get(lsKey(t)) || m.set(lsKey(t), []).get(lsKey(t))).push(t);
  return m;
}
const lsKeys = m => [...m.keys()].sort((a, b) => (T_METS.indexOf(a) + 1 || 99) - (T_METS.indexOf(b) + 1 || 99) || a.localeCompare(b));
const lsCur = m => (m.has(S.lsk) ? S.lsk : lsKeys(m)[0] || '');
const lsOpen = t => t.actif !== false;
const lsDone = t => (t.faits || []).slice(-1)[0]?.date || '';
function lsRows(k, m = lsAll()) {
  const w = qWords(S.q.listes),
    l = (m.get(k) || []).filter(
      t => (S.lsv === 'tout' ? true : S.lsv === 'fait' ? !lsOpen(t) : lsOpen(t)) && (!w.length || w.every(x => tachText(t).includes(x)))
    );
  const ord = t => (prioOf(t) === 'haute' ? 0 : prioOf(t) === 'basse' ? 2 : 1);
  return l.sort(
    (a, b) =>
      lsOpen(b) - lsOpen(a) ||
      (lsOpen(a) ? ord(a) - ord(b) || (a.ajout || '9').localeCompare(b.ajout || '9') : lsDone(b).localeCompare(lsDone(a))) ||
      coll.compare(a.titre, b.titre)
  );
}
function lsRowHTML(t) {
  const open = lsOpen(t),
    hi = prioOf(t) === 'haute',
    k = getKks(t.kksId),
    pl = db.plan.filter(x => x.tacheId === t.id && x.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))[0];
  return `<li class="ls-r ${open ? '' : 'done'} ${hi && open ? 'hi' : ''}">
    <button class="ls-ck" data-act="ls-done" data-id="${t.id}" role="checkbox" aria-checked="${!open}" aria-label="${open ? 'Fait' : 'Pas encore fait'} : ${esc(t.titre)}" title="${open ? 'C’est fait' : 'Remettre à faire'}">${icon('check')}</button>
    <div class="ls-m"><p class="ls-t">${hi && open ? '<span class="chip prio bad">Urgent</span> ' : ''}${esc(t.titre)}</p>
      <p class="ls-s">${[t.lieu ? `<span>${esc(t.lieu)}</span>` : '', t.ajout ? `<span>noté le ${fmtD(t.ajout)}</span>` : '', open && t.prochaine ? `<span>pour le ${fmtD(t.prochaine)}</span>` : '', open ? '' : `<span>fait le ${fmtD(lsDone(t))}</span>`, k ? `<span class="ls-k">${machLbl(k)}</span>` : '', pl && open ? `<span class="ls-p">au planning le ${fmtD(pl.date)}</span>` : ''].filter(Boolean).join('')}</p>
      ${t.description ? `<p class="ls-d">${esc(t.description)}</p>` : ''}</div>
    <span class="ls-a">${toolBtn(['ls-edit', 'Modifier (lieu, machine, urgence…)', 'edit', {id: t.id}])}${niveau() >= 1 && open ? toolBtn(['ls-gmao', 'Passer dans la GMAO (travail avec rapport)', 'arrow', {id: t.id}]) : ''}</span></li>`;
}
VIEWS.listes = {
  shell() {
    const m = lsAll(),
      k = lsCur(m),
      resp = niveau() >= 1,
      tools = [
        ['ls-xl', 'Exporter cette liste en Excel', 'excel', {}],
        ...(resp ? [['trav-import', 'Reprendre des listes Excel', 'upload', {}]] : [])
      ];
    const head = `<header class="page-head"><h1>Travaux</h1><div class="tools"><span class="head-tools">${tools.map(x => toolBtn(x)).join('')}</span></div></header>`;
    if (!k)
      return (
        head +
        `<div class="ls-page">${wtabs()}${empty('Aucune liste', `<p>Les listes de travaux reprises d’Excel s’affichent ici</p>${resp ? `<button class="btn primary" data-act="trav-import">${icon('upload')}Reprendre des listes Excel</button>` : ''}`)}</div>`
      );
    const all = m.get(k),
      nOpen = all.filter(lsOpen).length,
      rows = lsRows(k, m),
      V = {afaire: 'À faire', fait: 'Fait', tout: 'Tout'},
      v = S.lsv || 'afaire';
    const bar = `<div class="fbar">${fmenu(
      'Liste',
      esc(lsName(k)),
      lsKeys(m).map(x => ({
        act: 'ls-k',
        data: {k: x},
        l: `${mdot(x.startsWith('x:') ? '' : x)}${esc(lsName(x))}`,
        n: m.get(x).filter(lsOpen).length,
        on: x === k
      }))
    )}${fmenu(
      'Afficher',
      V[v],
      Object.entries(V).map(([x, l]) => ({
        act: 'ls-v',
        data: {v: x},
        l,
        n: x === 'afaire' ? nOpen : x === 'fait' ? all.length - nOpen : all.length,
        on: x === v,
        base: x === 'afaire'
      }))
    )}</div>`;
    return `${head}<div class="ls-page">${wtabs()}
      <div class="ls-top">${bar}<input class="ls-q search" type="search" placeholder="Rechercher dans la liste…" value="${esc(S.q.listes || '')}" data-search="listes" data-opt4="1" aria-label="Rechercher dans la liste"></div>
      <form class="ls-add" data-form="ls-add" data-k="${esc(k)}"><div class="ls-a1"><input id="ls-new" name="t" placeholder="Ajouter un travail à la liste ${esc(lsName(k))}…" autocomplete="off" aria-label="Nouveau travail"><button class="btn primary">${icon('plus')}Ajouter</button></div>
        <div class="ls-x"><label>Où ?<input name="lieu" list="ls-lieux" placeholder="Étage, local…" autocomplete="off"></label><label>Noté le<input type="date" name="ajout" value="${todayISO()}"></label><label>À faire pour le<input type="date" name="pour"></label><label class="ls-u"><input type="checkbox" name="urg">Urgent</label><label class="ls-rq">Remarque<input name="rem" placeholder="Facultatif" autocomplete="off"></label></div>
        <datalist id="ls-lieux">${[...new Set(all.map(t => t.lieu).filter(Boolean))]
          .sort(coll.compare)
          .map(x => `<option value="${esc(x)}">`)
          .join('')}</datalist></form>
      ${rows.length ? `<ul class="ls-l">${rows.map(lsRowHTML).join('')}</ul>` : `<p class="muted ls-none">${v === 'fait' ? 'Rien de fait pour l’instant' : 'Rien à faire dans cette liste'}</p>`}
      <p class="hint ls-foot">${nOpen} ${plural(nOpen, 'travail à faire', 'travaux à faire')} · les lignes se placent au planning depuis le panneau « Listes de travaux »</p></div>`;
  }
};
/** Nouvelle ligne dans une liste (même métier, même équipe que les autres lignes). */
function lsAdd(k, titres, o = {}) {
  const met = k.startsWith('x:') ? '' : k,
    g = met ? db.listes.groupes.find(x => metOf(x) === met && db.personnes.some(p => p.groupe === x && p.actif !== false && live(p))) : '',
    ids = [];
  tx(() => {
    for (const titre of titres) {
      const id = uid();
      ids.push(id);
      db.taches.push({
        id,
        actif: true,
        kind: 'petit',
        titre,
        description: o.rem || '',
        points: [],
        kksId: '',
        met,
        lieu: o.lieu || '',
        assign: {type: 'groupe', v: g || ''},
        freq: {n: 1, unite: 'once'},
        prochaine: o.pour || '',
        prio: o.urg ? 'haute' : 'normale',
        rapport: 'oui',
        ajout: o.ajout || todayISO(),
        src: 'xl:' + (met || k.slice(2)) + '|' + id
      });
    }
  });
  return ids;
}
function lsXl() {
  const m = lsAll(),
    k = lsCur(m);
  if (!k) return;
  const out = [['Priorité', 'Date', 'Lieu', 'Activité', 'Terminé', 'Remarques', 'Repère KKS']];
  for (const t of lsRows(k, m)) {
    const kk = getKks(t.kksId);
    out.push([
      {haute: 1, normale: 2, basse: 3}[prioOf(t)],
      t.ajout ? fmtD(t.ajout) : '',
      t.lieu || '',
      t.titre,
      lsOpen(t) ? '' : fmtD(lsDone(t)),
      t.description || '',
      kk ? kk.code : ''
    ]);
  }
  downloadXlsx(xlName('liste-' + norm(lsName(k)).replace(/[^a-z0-9]+/g, '-')), lsName(k).slice(0, 30), out);
  toast(`${nbs(out.length - 1, 'ligne exportée', 'lignes exportées')}`);
}
