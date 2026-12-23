'use strict';
/* TriFlow — Pages : VIEWS, accueil, pièces, doublons, emplacements. (Fichiers chargés dans l'ordre par index.html.) */
/* =====================================================================
   VUES
   ===================================================================== */
const VIEWS = {};

/* ---------- Accueil ---------- */
/* « BONNANT » → « Bonnant » pour le bonjour */
const niceName = n =>
  String(n || '')
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
/* Accueil « une carte par page » : chaque carte résume une page (Travaux, Pièces, Planning, Rapports, Options) et y emmène. */
const MOIS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
VIEWS.accueil = {
  shell() {
    const today = todayISO(),
      Y = today.slice(0, 4),
      P = PLANS[Y];
    if (!P) loadPresence(Y);
    const go = (v, t = 'Ouvrir') => `<button class="bt-go" data-act="nav" data-view="${v}">${t} ›</button>`;
    const head = (v, ic, t, cls) => `<div class="bt-h"><span class="bt-i ${cls}">${icon(ic)}</span><h2>${t}</h2>${go(v)}</div>`;
    /* Travaux */
    const T = db.taches.filter(t => live(t) && t.actif !== false && !openRun(t) && !isListe(t));
    const ret = T.filter(t => tKey(t) === 'retard').sort(urgSort),
      sem = T.filter(t => tKey(t) === 'semaine').sort(urgSort);
    const hau = T.filter(t => isPetit(t) && prioOf(t) === 'haute' && !['retard', 'semaine'].includes(tKey(t))).sort(petitSort);
    const O = db.interventions.filter(i => live(i) && i.statut !== 'terminee').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const trow = (t, tone) => {
      const k = getKks(t.kksId);
      return `<li class="${tone}"><button class="br-l" data-act="goto" data-view="taches" data-id="${t.id}"><i class="d"></i><span class="t">${esc(t.titre)}</span>${k ? `<span class="kk">${esc(k.code)}</span>` : ''}</button><span class="br-r">${dueInfo(t).chip}</span><button class="tick" data-act="do-tache" data-id="${t.id}" title="C’est fait" aria-label="C’est fait : ${esc(t.titre)}">${icon('check')}</button></li>`;
    };
    const irow = i =>
      `<li class="info"><button class="br-l" data-act="goto" data-view="interventions" data-id="${i.id}"><i class="d"></i><span class="t">${esc(i.titre || 'Rapport sans titre')}</span><span class="kk">${esc(i.num)}</span></button><span class="br-r"><span class="chip info">En cours</span></span></li>`;
    const rows = [...ret.map(t => trow(t, 'bad')), ...sem.map(t => trow(t, 'warn')), ...hau.map(t => trow(t, 'hi'))].slice(0, 5);
    const travaux = `<section class="btile bt-w">${head('taches', 'check', 'Travaux', 'w')}
      <div class="bt-n"><b class="cu ${ret.length ? 'bad' : ''}" data-n="${ret.length}">${ret.length}</b><span>en retard · <strong class="${sem.length ? 'warn' : ''}">${sem.length}</strong> cette semaine · <strong>${O.length}</strong> ${plural(O.length, 'rapport en cours', 'rapports en cours')}</span></div>
      ${
        rows.length || O.length
          ? `<ul class="bt-rows">${rows.join('')}${O.slice(0, Math.max(1, 6 - rows.length))
              .map(irow)
              .join('')}</ul>`
          : '<p class="bt-empty">Rien d’urgent</p>'
      }
      </section>`;
    /* Pièces : chercher tout de suite, les derniers mouvements, les pièces les plus sorties ce mois-ci */
    const live_p = db.pieces.filter(live),
      mvs = db.mouvements.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')),
      since = isoAdd(todayISO(), -30),
      outBy = new Map();
    for (const m of mvs) {
      if ((m.date || '') < since) break;
      if (m.qte < 0 && !/^Déplacé|^Fusion/.test(m.motif || '')) outBy.set(m.pieceId, (outBy.get(m.pieceId) || 0) - m.qte);
    }
    const top = [...outBy]
        .sort((a, b) => b[1] - a[1])
        .map(([id, q]) => [getPiece(id), q])
        .filter(([p]) => p && live(p))
        .slice(0, 3),
      last = mvs
        .filter(m => !/^Fusion/.test(m.motif || ''))
        .slice(0, 4)
        .map(m => [m, getPiece(m.pieceId)])
        .filter(([, p]) => p);
    const when = d => (d.slice(0, 10) === todayISO() ? 'auj. ' + d.slice(11, 16) : fmtD(d.slice(0, 10)));
    const pieces = `<section class="btile bt-p"><div class="bt-h"><span class="bt-i p">${icon('box')}</span><h2>Pièces</h2><span class="bt-badge" title="${plural(live_p.length, 'pièce au catalogue', 'pièces au catalogue')}">${num(live_p.length)}</span><button class="bt-go" data-act="nav" data-view="pieces">Ouvrir ›</button></div>
      <form class="bt-find" data-form="acc-find" role="search"><span>${icon('search')}</span><input name="q" type="search" placeholder="Chercher une pièce…" aria-label="Chercher une pièce" autocomplete="off"></form>
      <div class="bp-sec"><h3>Derniers mouvements</h3>${
        last.length
          ? `<ul class="bp-list">${last
              .map(
                ([m, p]) =>
                  `<li><button data-act="goto" data-view="pieces" data-id="${p.id}"><span class="bp-q ${m.qte < 0 ? 'out' : 'in'}">${m.qte < 0 ? '−' : '+'}${num(Math.abs(m.qte))}</span><span class="bp-t">${esc(p.designation)}</span><span class="bp-d">${esc(when(m.date || ''))}</span></button></li>`
              )
              .join('')}</ul>`
          : '<p class="bt-empty">Aucun mouvement pour l’instant</p>'
      }</div>
      ${
        top.length
          ? `<div class="bp-sec"><h3>Les plus sorties ce mois-ci</h3><ul class="bp-list">${top
              .map(
                ([p, q]) =>
                  `<li><button data-act="goto" data-view="pieces" data-id="${p.id}"><span class="bp-t">${esc(p.designation)}</span><span class="bp-d"><b>${num(q)}</b> ${esc(p.unite || '')}</span></button></li>`
              )
              .join('')}</ul></div>`
          : ''
      }</section>`;
    /* Planning */
    const presOk = P && !P.loading && P.byNom.size,
      ap = accPlan(),
      ppl = ap.ppl,
      pids = new Set(ppl.map(p => p.id));
    const here = presOk ? ppl.filter(p => isDispo(presOf(p, today)?.code)).length : null;
    /* Les 7 prochains jours, aujourd'hui à gauche : présence écrite dans chaque case (✓ présent, code d'absence, ou nombre de choses notées) */
    const d7 = Array.from({length: 7}, (_, i) => isoAdd(today, i)),
      DJ = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
    const rowsP = ppl.slice(0, ap.key === 'all' ? 10 : 16);
    const cell = (p, d) => {
      const items = db.plan.filter(x => x.who === p.id && x.date === d),
        txt = items.map(x => (x.tacheId ? get('taches', x.tacheId)?.titre : x.text) || '').filter(Boolean),
        code = presOk ? presOf(p, d)?.code || '' : '',
        we = [0, 6].includes(new Date(d + 'T12:00:00').getDay());
      if (code && !isDispo(code) && items.length)
        return `<td class="q7a q7x" title="${esc(`Absent (${(PCODE[code] || [code])[0]}) mais prévu : ${txt.join(' · ') || 'noté au planning'}`)}">${esc(code)}!</td>`;
      if (code && !isDispo(code)) return `<td class="q7a${we ? ' we' : ''}" title="${esc((PCODE[code] || [code])[0])}">${esc(code)}</td>`;
      if (items.length) return `<td class="q7t" title="${esc(txt.join(' · ') || 'Noté au planning')}">${items.length}</td>`;
      if (code === 'PIQ') return `<td class="q7p q7piq" title="Présent, de piquet">PIQ</td>`;
      if (CHAUF_CODES.has(code) && isChauf(p)) return `<td class="q7p q7job" title="Présent : ${esc(PCODE[code][0])}">${code}</td>`;
      if (code) return `<td class="q7p" title="Présent">✓</td>`;
      return `<td class="q7n${we ? ' we' : ''}" title="${presOk ? 'Rien d’indiqué' : 'Présences en chargement'}">·</td>`;
    };
    const grid = rowsP.length
      ? `<div class="p7-wrap"><table class="p7"><thead><tr><th></th>${d7.map((d, i) => `<th class="${i === 0 ? 'today' : ''}">${i === 0 ? 'Auj.' : DJ[new Date(d + 'T12:00:00').getDay()]}<small>${+d.slice(8)}</small></th>`).join('')}</tr></thead><tbody>${rowsP
          .map(
            p =>
              `<tr><th class="q7nm" style="--gc:${xlsGrp(p.groupe)}" title="${esc(persName(p))}${p.groupe ? ' · ' + esc(p.groupe) : ''}"><span>${esc(nomTC(persName(p)))}</span></th>${d7.map(d => cell(p, d)).join('')}</tr>`
          )
          .join(
            ''
          )}</tbody></table></div>${ppl.length > rowsP.length ? `<p class="bt-txt muted">et ${nbs(ppl.length - rowsP.length, 'autre personne', 'autres personnes')} : voir le planning.</p>` : ''}`
      : '<p class="bt-empty">Personne</p>';
    const planning = `<section class="btile bt-l">${head('planning', 'calendar', 'Planning', 'l')}
      <p class="bt-txt p7-who"><strong>${esc(ap.short || ap.label)}</strong><button class="link" data-act="acc-plan">Changer</button></p>
      ${grid}
</section>`;
    /* Rapports */
    const mon = isoAdd(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7));
    const done = db.interventions
      .filter(i => live(i) && i.statut === 'terminee')
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.num || '').localeCompare(a.num || ''));
    const wk = done.filter(i => i.date >= mon).length;
    const rapports = `<section class="btile bt-r"><div class="bt-h"><span class="bt-i r">${icon('report')}</span><h2>Rapports</h2><span class="bt-badge" title="${plural(wk, 'rapport fait cette semaine', 'rapports faits cette semaine')}"><b>${wk}</b><span class="bb-t"> cette semaine</span></span><button class="bt-go" data-act="wtab" data-w="fait">Ouvrir ›</button></div>
      ${
        done.length
          ? `<ul class="bt-rows br-list">${done
              .slice(0, 5)
              .map(
                i =>
                  `<li><button class="br-l" data-act="goto" data-view="interventions" data-id="${i.id}"><span class="kk">${esc(i.num)}</span><span class="t">${esc(i.titre || 'Sans titre')}</span></button><span class="br-r muted">${fmtD(i.date)}</span></li>`
              )
              .join('')}</ul>`
          : '<p class="bt-empty">Aucun rapport pour l’instant</p>'
      }</section>`;
    /* Options */
    const nP = ppl.length,
      nL = db.lieux.filter(live).length,
      nK = db.kks.filter(live).length;
    const options = `<section class="btile bt-o">${head('options', 'cog', 'Options', 'o')}
      <div class="bt-links"><button data-act="opt" data-sec="personnes">${icon('person')}<span>Personnes</span><small>${nP}</small></button><button data-act="opt" data-sec="lieux">${icon('shelf')}<span>Emplacements</span><small>${nL}</small></button><button data-act="opt" data-sec="kks">${icon('plant')}<span>Installation (KKS)</span><small>${nK}</small></button><button data-act="opt" data-sec="historique">${icon('list')}<span>Historique</span></button></div></section>`;
    /* « Ma journée » : la case du planning d'aujourd'hui, mes travaux, et le scan */
    const me = meId(),
      mp = me && getPers(me);
    let myday = '';
    if (mp) {
      const mine = T.filter(t => forWho(t, 'p:' + me));
      const mr = mine.filter(t => tKey(t) === 'retard').sort(urgSort),
        ms = mine.filter(t => tKey(t) === 'semaine').sort(urgSort),
        mh = mine.filter(t => isPetit(t) && prioOf(t) === 'haute' && !['retard', 'semaine'].includes(tKey(t))).sort(petitSort);
      const mrows = [...mr.map(t => trow(t, 'bad')), ...ms.map(t => trow(t, 'warn')), ...mh.map(t => trow(t, 'hi'))];
      const items = db.plan.filter(x => x.who === me && x.date === today),
        pr = presOk ? presOf(mp, today) : null,
        absent = pr && pr.code && !isDispo(pr.code);
      const it = x => {
        const t = x.tacheId && get('taches', x.tacheId);
        return t
          ? `<span class="md-itw ${doneOn(t, today) ? 'done' : ''}"><button class="md-it task" data-act="goto" data-view="taches" data-id="${t.id}">${mdot(tMet(t))}${esc(t.titre)}</button>${doneOn(t, today) ? `<span class="chip ok">Fait</span>` : `<button class="tick" data-act="plan-done" data-id="${x.id}" aria-label="C’est fait : ${esc(t.titre)}" title="C’est fait">${icon('check')}</button>`}</span>`
          : `<span class="md-it">${esc(x.text)}</span>`;
      };
      myday = `<section class="myday"><div class="md-h"><div class="md-t"><h2>Ma journée</h2>${wxToday()}</div><span class="md-btns"><button class="btn" data-act="signal">${icon('bell')}Signaler un problème</button><button class="md-scan no-desk" data-act="scan">${icon('scan')}<span>Scanner une pièce</span></button><button class="md-scan desk-only" data-act="quick-move" data-type="sortie">${icon('out')}<span>Sortir une pièce</span></button></span></div>
        ${motHTML()}<div class="md-plan"><span class="md-l">${icon('calendar')}Au planning</span>${absent ? '<span class="md-it abs">Pas au planning aujourd’hui</span>' : items.length ? items.map(it).join('') : '<span class="muted">Rien de noté pour aujourd’hui</span>'}</div>${pasFaitHTML(me)}
        ${mrows.length ? `<ul class="bt-rows">${mrows.slice(0, 5).join('')}</ul>${mrows.length > 5 ? `<button class="link" data-act="pour-set-go" data-v="p:${me}">Voir mes ${mrows.length} travaux</button>` : ''}` : '<p class="bt-empty">Aucun travail urgent pour vous</p>'}</section>`;
    } else
      myday = `<section class="myday"><div class="md-h"><div class="md-t"><h2>Aujourd’hui</h2>${wxToday()}</div><span class="md-btns"><button class="btn" data-act="signal">${icon('bell')}Signaler un problème</button></span></div>${motHTML()}</section>`;
    /* Téléphone : « Ma journée » épurée (le reste est dans la barre du bas) */
    const mhome = (() => {
      const all = me ? T.filter(t => forWho(t, 'p:' + me)) : T;
      const r = all.filter(t => tKey(t) === 'retard').sort(urgSort),
        w = all.filter(t => tKey(t) === 'semaine').sort(urgSort),
        h = all.filter(t => isPetit(t) && prioOf(t) === 'haute' && !['retard', 'semaine'].includes(tKey(t))).sort(petitSort);
      const sub = (t, tone) => {
        const k = getKks(t.kksId),
          d =
            tone === 'bad'
              ? lateLbl(-daysTo(t.prochaine)) + ' de retard'
              : tone === 'warn'
                ? DAYN[(new Date(t.prochaine + 'T12:00:00').getDay() + 6) % 7].toLowerCase()
                : 'Haute priorité';
        return (k ? `<span class="kk">${esc(k.code)}</span> · ` : '') + esc(d);
      };
      const row = (t, tone) =>
        `<li class="mh-r ${tone}"><button class="mh-l" data-act="goto" data-view="taches" data-id="${t.id}"><i class="mh-d"></i><span><b>${esc(t.titre)}</b><small>${sub(t, tone)}</small></span></button><button class="tick" data-act="do-tache" data-id="${t.id}" aria-label="C’est fait : ${esc(t.titre)}">${icon('check')}</button></li>`;
      const reps = O.filter(i => !me || (i.intervenants || []).includes(me)).slice(0, 3);
      const rrow = i =>
        `<li class="mh-r info"><button class="mh-l" data-act="goto" data-view="interventions" data-id="${i.id}"><i class="mh-d"></i><span><b>${esc(i.titre || 'Rapport sans titre')}</b><small>Rapport en cours · ${esc(i.num)}</small></span></button><span class="mh-go">${icon('chev')}</span></li>`;
      const rows = [...r.map(t => row(t, 'bad')), ...w.map(t => row(t, 'warn')), ...h.map(t => row(t, 'hi'))];
      const items = me ? db.plan.filter(x => x.who === me && x.date === today) : [],
        pr = mp && presOk ? presOf(mp, today) : null,
        absent = pr && pr.code && !isDispo(pr.code);
      const it = x => {
        const t = x.tacheId && get('taches', x.tacheId);
        return t
          ? `<span class="md-itw ${doneOn(t, today) ? 'done' : ''}"><button class="md-it task" data-act="goto" data-view="taches" data-id="${t.id}">${mdot(tMet(t))}${esc(t.titre)}</button>${doneOn(t, today) ? `<span class="chip ok">Fait</span>` : `<button class="tick" data-act="plan-done" data-id="${x.id}" aria-label="C’est fait : ${esc(t.titre)}" title="C’est fait">${icon('check')}</button>`}</span>`
          : `<span class="md-it">${esc(x.text)}</span>`;
      };
      const dt = new Date(today + 'T12:00:00'),
        ini = mp ? ((mp.prenom || '')[0] || '') + ((mp.nom || '')[0] || '') : '';
      return `<div class="mhome">
        <div class="mh-top"><img class="mh-logo" src="icon-192.png?v=202612102109" alt="TriFlow" width="34" height="34"><button class="mh-av" data-act="navplus" aria-label="Mon compte, options et aide" title="Options et aide">${esc(ini.toUpperCase() || '…')}</button></div>
        <h1 class="mh-h">${DAYN[(dt.getDay() + 6) % 7]} ${dt.getDate()} ${MOIS_L[dt.getMonth()]}</h1>
        <p class="mh-date">Semaine ${isoWeek(today)}</p>
        ${motHTML('mh-mot')}
        ${mp ? `<section class="mh-card"><p class="mh-lbl">Au planning aujourd’hui</p><div class="md-plan">${absent ? '<span class="md-it abs">Pas au planning aujourd’hui</span>' : items.length ? items.map(it).join('') : '<span class="muted">Rien de noté pour aujourd’hui</span>'}</div>${pasFaitHTML(me)}</section>` : ''}
        <p class="mh-lbl">${me ? 'Mes travaux' : 'Travaux urgents'}</p>
        ${rows.length || reps.length ? `<ul class="mh-card mh-list">${rows.slice(0, 6).join('')}${reps.map(rrow).join('')}</ul>${rows.length > 6 ? `<button class="mh-more" data-act="pour-set-go" data-v="${me ? 'p:' + me : ''}">Voir les ${rows.length} travaux ›</button>` : ''}` : `<div class="mh-card mh-ok">${icon('check')}<span>Rien d’urgent${me ? ' pour vous' : ''}.</span></div>`}
        <div class="mh-acts"><button class="mh-card mh-signal mh-gps" data-act="nav" data-view="gps">${icon('gps')}<span>GPS de l’usine</span></button>
        <button class="mh-card mh-signal" data-act="signal">${icon('bell')}<span>Signaler un problème</span></button></div>
      </div>`;
    })();
    const dt0 = new Date(today + 'T12:00:00');
    const hhead = `<header class="page-head home-head"><div><h1>${DAYN[(dt0.getDay() + 6) % 7]} ${dt0.getDate()} ${MOIS_L[dt0.getMonth()]}</h1><p class="hh-sub">Semaine ${isoWeek(today)}</p></div><div class="tools"><span class="head-tools">${niveau() >= 1 && !motNow() ? toolBtn(['mot', 'Écrire le mot du jour', 'edit', {}]) : ''}${toolBtn(['kiosk', 'Écran d’atelier (plein écran pour la télé)', 'tv', {}])}</span></div></header>`;
    return `${db.meta.demo ? `<div class="notice"><p><strong>Données d'exemple.</strong> Elles sont fictives et servent à essayer l'outil.</p><button class="btn" data-act="clear-demo">Effacer les exemples</button></div>` : ''}
    ${mhome}${hhead}${myday}${homeStats(T)}<div class="hgrid"><div class="hcol">${homeUsine()}${travaux}${homePrev(T)}</div><div class="hcol">${homeMagasin()}${homeFil()}${planning}${rapports}</div></div>`;
  },
  list: () => '',
  detail: () => ''
};
/* ---------- Pièces ---------- */
/* Texte de recherche d'une pièce (référence, nom, fabricant, KKS, emplacements…), calculé une fois
   puis gardé tant que les données ne changent pas */
const PTXT = new WeakMap();
function pieceText(p) {
  const key = REV + '|' + (CLOUD.ver || 0),
    c = PTXT.get(p);
  if (c && c.k === key) return c.t;
  const t = norm(
    [
      p.ref,
      p.designation,
      p.fabricant,
      ...(p.fabs || []).flatMap(x => [x.m, x.r]),
      p.aic,
      p.fournisseur,
      ...(p.fours || []),
      p.refFab,
      ...(p.kks || []).map(id => getKks(id)?.code),
      ...(p.stock || []).map(s => lieuCode(getLieu(s.lieuId)))
    ].join(' ')
  );
  PTXT.set(p, {k: key, t});
  return t;
}
/* Codes AIC : une pièce peut en avoir plusieurs (« 21 HL C1, 10 PU 1 ») ; comparés sans espaces ni casse */
const aicNorm = c =>
  String(c || '')
    .toUpperCase()
    .replace(/\s+/g, '');
const aicList = p =>
  String(p.aic || '')
    .split(/\s*,\s*/)
    .filter(Boolean);
/* Index des codes AIC : code → pièces qui le portent, et l'équipement KKS du même code s'il existe */
let AICIDX = null;
function aicIndex() {
  const key = REV + '|' + (CLOUD.ver || 0);
  if (AICIDX && AICIDX.k === key && AICIDX.db === db) return AICIDX;
  const m = new Map();
  for (const p of db.pieces) {
    if (!live(p)) continue;
    for (const c of aicList(p)) {
      const n = aicNorm(c);
      if (!m.has(n)) m.set(n, {label: c, ids: [], kks: null});
      m.get(n).ids.push(p.id);
    }
  }
  for (const k of db.kks) if (live(k) && k.aic && m.has(aicNorm(k.aic))) m.get(aicNorm(k.aic)).kks = k;
  return (AICIDX = {k: key, db, m});
}
/* Rapports d'un code AIC : ceux de l'équipement qui porte ce code, et ceux qui citent un code AIC connu dans leur texte
   (seuls les codes déjà connus par les pièces ou les équipements sont retenus : pas de faux codes inventés) */
function aicReports(m) {
  const known = new Set(m.keys()),
    byKks = new Map();
  for (const [n, x] of m) if (x.kks) byKks.set(x.kks.id, n);
  const RX = /(?<![\w])\d{2}\s?[A-Z]{2,3}\s?[A-Z]?\d{1,2}(?![\w])/g;
  for (const i of db.interventions) {
    if (!live(i)) continue;
    const hit = new Set();
    if (byKks.has(i.kksId)) hit.add(byKks.get(i.kksId));
    for (const t of [i.titre, i.travaux, i.constat].join(' ').toUpperCase().match(RX) || []) if (known.has(aicNorm(t))) hit.add(aicNorm(t));
    for (const n of hit) (m.get(n).ints ||= []).push(i.id);
  }
}
function aicAll() {
  const idx = aicIndex();
  if (!idx.withInts) {
    for (const k of db.kks)
      if (live(k) && k.aic) {
        const n = aicNorm(k.aic);
        if (!idx.m.has(n)) idx.m.set(n, {label: k.aic, ids: [], kks: k});
      }
    for (const x of idx.m.values()) x.ints = [];
    aicReports(idx.m);
    idx.withInts = true;
  }
  return idx.m;
}
VIEWS.aic = {
  shell: () => `<header class="page-head"><h1>Codes AIC</h1></header>
    ${listPane('aic', 'Code AIC, équipement, pièce…', instTabs())}`,
  list() {
    const w = qWords(S.q.aic);
    const rows = [...aicAll()]
      .map(([n, x]) => ({n, ...x}))
      .filter(x => !w.length || w.every(t => norm(`${x.label} ${x.n} ${x.kks ? x.kks.code + ' ' + x.kks.designation : ''}`).includes(t)))
      .sort((a, b) => coll.compare(a.label, b.label));
    if (!rows.length)
      return empty(
        S.q.aic ? 'Rien ne correspond' : 'Aucun code AIC',
        '<p>Les codes AIC des pièces et des équipements apparaissent ici</p>'
      );
    return `<div class="list-bar"><span class="muted">${nbs(rows.length, 'code AIC', 'codes AIC')}</span></div><div class="aic-rows">${rows
      .slice(0, 600)
      .map(
        x =>
          `<button class="prow ${S.sel.aic === x.n ? 'sel' : ''}" data-act="select" data-id="${esc(x.n)}"><span class="pm"><span class="pdes mono">${esc(x.label)}</span><span class="pfab">${x.kks ? `${esc(x.kks.designation || '')} <span class="mono">${esc(x.kks.code)}</span>` : '<span class="muted">Pas d’équipement</span>'}</span></span><span class="aic-n"><span>${nbs(x.ids.length, 'pièce', 'pièces')}</span><span>${nbs(x.ints.length, 'rapport', 'rapports')}</span></span></button>`
      )
      .join('')}</div>`;
  },
  detail() {
    const x = S.sel.aic && aicAll().get(S.sel.aic);
    if (!x) return placeholder('tag', 'Choisissez un code AIC');
    const ps = x.ids.map(getPiece).filter(Boolean),
      ints = x.ints
        .map(getInt)
        .filter(Boolean)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return `<div class="pv-top"><div><h2 class="pd-title mono">${esc(x.label)}</h2><p class="pv-meta">Code AIC</p></div></div>
      <section class="pv-sec"><h3>Équipement</h3>${x.kks ? `<div class="pv-k">${kksTag(x.kks)}<span>${esc(x.kks.designation || '')}</span></div>` : '<p class="empty-line">Aucun équipement ne porte ce code</p>'}</section>
      <section class="pv-sec"><h3>${nbs(ps.length, 'pièce', 'pièces')}</h3>${
        ps.length
          ? `<ul class="bp-list">${ps.map(p => `<li><button data-act="goto" data-view="pieces" data-id="${p.id}"><span class="bp-q in">${num(dispo(p))}</span><span class="bp-t">${esc(p.designation)}</span><span class="bp-d mono">${esc(p.ref)}</span></button></li>`).join('')}</ul>`
          : '<p class="empty-line">Aucune pièce</p>'
      }</section>
      <section class="pv-sec"><h3>${nbs(ints.length, 'rapport', 'rapports')}</h3>${ints.length ? intTable(ints.slice(0, 50)) : '<p class="empty-line">Aucun rapport</p>'}</section>`;
  }
};
/* Onglets Installation · Codes AIC */
/* Onglets Pièces | Emplacements (en tête de la liste, comme Installation | Codes AIC) */
const stockTabs = () =>
  `<div class="ttabs inst-tabs" role="tablist"><button role="tab" data-act="nav" data-view="pieces" aria-selected="${S.view === 'pieces'}">Pièces</button><button role="tab" data-act="nav" data-view="lieux" aria-selected="${S.view === 'lieux'}">Emplacements</button></div>`;
/* Téléphone : les étagères dessinées en tête de la liste des emplacements (menu des rangées, ‹ ›, appui long pour ouvrir) */
function etgMobHTML() {
  if (!matchMedia('(max-width: 760px)').matches || S.arch.lieux) return '';
  const all = etgAllRows();
  if (!all.length) return '';
  const cur = all.find(R => R.key === S.etg);
  /* Menu par salle (demande de Thomas, décembre 2026) : d'abord les salles, un toucher ouvre ses rangées */
  const by = new Map();
  for (const R of all) (by.get(R.salleId) || by.set(R.salleId, []).get(R.salleId)).push(R);
  const groups = [...by]
    .map(([sid, rs]) => {
      const sa = getSalle(sid),
        nom = sa && sa.nom && sa.nom !== rs[0].salle ? sa.nom : '';
      const open = rs.includes(cur) || by.size === 1;
      return `<details class="fm-g"${open ? ' open' : ''}><summary><span><b>${esc(rs[0].salle)}</b>${nom ? ` ${esc(nom)}` : ''}</span><small>${nbs(rs.length, 'rangée', 'rangées')}</small>${icon('chev')}</summary>${rs
        .map(
          R =>
            `<button type="button" role="menuitemradio" aria-checked="${cur === R}" data-act="etg" data-k="${esc(R.key)}"><span>${esc(etgName(R))}</span><small>${etgCount(R)}</small></button>`
        )
        .join('')}</details>`;
    })
    .join('');
  return `<div class="etg-mob"><div class="fbar">${fmenu('Rangée', cur ? `${esc(etgName(cur))} · ${esc(cur.salle)}` : 'la plus remplie', [], groups, 'fm-salles')}</div>${etagereHTML('Appui long sur une caisse pour l’ouvrir')}</div>`;
}
const instTabs = () =>
  `<div class="ttabs inst-tabs" role="tablist"><button role="tab" data-act="nav" data-view="kks" aria-selected="${S.view === 'kks'}">Équipements (KKS)</button><button role="tab" data-act="nav" data-view="aic" aria-selected="${S.view === 'aic'}">Codes AIC</button></div>`;
/* Choisir un code AIC : tous les codes, avec le nombre de pièces et l'équipement correspondant ; recherche en haut */
function aicDialog() {
  const all = [...aicIndex().m].map(([n, x]) => ({n, ...x})).sort((a, b) => b.ids.length - a.ids.length || coll.compare(a.label, b.label));
  dialog({
    title: 'Pièces par code AIC',
    saveLabel: 'Fermer',
    info: true,
    body: `<input class="aic-q" type="search" placeholder="Chercher un code AIC ou un équipement…" aria-label="Chercher un code AIC" autocomplete="off"><div class="aic-l" data-aicl></div>`,
    onOpen(f, d) {
      const q = $('.aic-q', d),
        draw = () => {
          const w = qWords(q.value),
            hits = all
              .filter(
                x =>
                  !w.length ||
                  w.every(t => norm(x.label + ' ' + x.n + ' ' + (x.kks ? x.kks.code + ' ' + x.kks.designation : '')).includes(t))
              )
              .slice(0, 200);
          $('[data-aicl]', d).innerHTML = hits.length
            ? hits
                .map(
                  x =>
                    `<button type="button" class="sysp-k" data-aicpick="${esc(x.n)}" data-label="${esc(x.label)}"><b class="code">${esc(x.label)}</b><span class="t">${x.kks ? `${esc(x.kks.designation || x.kks.code)} <span class="muted mono">${esc(x.kks.code)}</span>` : '<span class="muted">—</span>'}</span><span class="cnt">${nbs(x.ids.length, 'pièce', 'pièces')}</span>${icon('chev')}</button>`
                )
                .join('')
            : `<p class="muted">${all.length ? 'Aucun code ne correspond.' : 'Aucune pièce n’a encore de code AIC.'}</p>`;
        };
      q.addEventListener('input', draw);
      d.addEventListener('click', e => {
        const b = e.target.closest('[data-aicpick]');
        if (!b) return;
        S.paic = b.dataset.aicpick;
        S.paicL = b.dataset.label;
        S.sel.pieces = null;
        d.close();
        fillList();
        fillDetail();
      });
      draw();
      setTimeout(() => q.focus(), 30);
    },
    onSave() {}
  });
}
/* Pièces rangées par installation : système KKS (H, HL, HLA) et équipement → pièces liées. Gardé tant que rien ne change. */
function pkIndex() {
  if (pkIndex.c && pkIndex.c.rev === REV && pkIndex.c.db === db) return pkIndex.c;
  const bySys = new Map(),
    byK = new Map(),
    add = (m, k, id) => (m.get(k) || m.set(k, new Set()).get(k)).add(id);
  for (const p of db.pieces) {
    if (p.arch) continue;
    for (const id of p.kks || []) {
      const k = getKks(id);
      if (!k || !live(k)) continue;
      const s = sysEff(k.code) || '?';
      add(byK, id, p.id);
      for (const pre of s === '?' ? ['?'] : [s[0], s.slice(0, 2), s]) add(bySys, pre, p.id);
    }
  }
  return (pkIndex.c = {rev: REV, db, bySys, byK});
}
/* « Parcourir » (ordinateur et tablette) : une seule arborescence pour trouver une pièce, à la place des menus.
   Par installation = la même arborescence KKS que la page Installation (système › sous-système › équipement) ;
   Par emplacement = local › rayon… ; chaque branche ouverte propose d'abord « Tout … ». */
function pTreeHTML(total) {
  const ix = pkIndex(),
    E = S.pexp,
    {under, kids, salleName} = locIndex();
  const row = (d, inner, n, attrs, cls = '') =>
    `<button class="tnode ${cls}" style="--d:${d}" ${attrs}>${inner}<span class="cnt">${num(n)}</span></button>`;
  const fold = (d, key, code, label, n) =>
    row(
      d,
      `<span class="chev ${E.has(key) ? 'open' : ''}">${icon('chev')}</span><span class="t">${code ? `<b class="code">${esc(code)}</b>` : ''}${label}</span>`,
      n,
      `data-act="pt-tog" data-k="${esc(key)}" aria-expanded="${E.has(key)}"`
    );
  const leaf = (d, code, label, n, attrs, cls) =>
    row(
      d,
      `<span class="tdot"></span><span class="t">${code ? `<b class="code">${esc(code)}</b>` : ''}${label}</span>`,
      n,
      `data-act="pt-sel" ${attrs}`,
      cls
    );
  const tout = (d, what, n, attrs) => leaf(d, '', `Tout ${esc(what)}`, n, attrs, 'tall');
  let h = `<div class="ptree tree">${leaf(0, '', 'Toutes les pièces', total, 'data-all="1"', 'l1')}`;
  /* Par installation */
  const s3 = [...ix.bySys.keys()].filter(c => c.length === 3).sort();
  if (s3.length || ix.bySys.has('?')) {
    h += `<p class="pt-h">${icon('plant')}Par installation</p>`;
    for (const L of [...new Set(s3.map(c => c[0]))]) {
      h += fold(0, 's:' + L, L, esc(sysName(L)), ix.bySys.get(L).size);
      if (!E.has('s:' + L)) continue;
      h += tout(1, L, ix.bySys.get(L).size, `data-nav="s:${L}"`);
      for (const L2 of [...new Set(s3.filter(c => c[0] === L).map(c => c.slice(0, 2)))]) {
        h += fold(1, 's:' + L2, L2, esc(sysName(L2)), ix.bySys.get(L2).size);
        if (!E.has('s:' + L2)) continue;
        h += tout(2, L2, ix.bySys.get(L2).size, `data-nav="s:${L2}"`);
        for (const c of s3.filter(c => c.startsWith(L2))) {
          h += fold(2, 's:' + c, c, esc(sysName(c)), ix.bySys.get(c).size);
          if (!E.has('s:' + c)) continue;
          h += tout(3, c, ix.bySys.get(c).size, `data-nav="s:${c}"`);
          const ks = [...ix.byK.keys()]
            .map(getKks)
            .filter(k => k && sysEff(k.code) === c)
            .sort(kksSort);
          for (const k of ks) h += leaf(3, k.code, esc(k.designation), ix.byK.get(k.id).size, `data-nav="k:${k.id}"`, 'tk');
        }
      }
    }
    if (ix.bySys.has('?')) h += leaf(0, '', 'Équipements sans système', ix.bySys.get('?').size, 'data-nav="s:?"');
  }
  /* Par emplacement */
  const locs = kids('');
  if (locs.length) {
    h += `<p class="pt-h">${icon('shelf')}Par emplacement</p>`;
    const walk = (k, seg, d, name) => {
      const n = under(k);
      if (!n) return '';
      let sub = kids(k).filter(([c]) => under(c));
      /* beaucoup de places (A10A, A20D, B11B…) : regroupées par rangée, « Rangée A », « Rangée B »… */
      const rg = c => (c.match(/^([A-Za-z]{1,2})\d/) || [])[1];
      if (sub.length > 10 && sub.filter(([, c]) => rg(c)).length > sub.length / 2) {
        const groups = new Map();
        for (const x of sub) {
          const g = rg(x[1]) ? rg(x[1]).toUpperCase() : '';
          (groups.get(g) || groups.set(g, []).get(g)).push(x);
        }
        let o = fold(d, 'l:' + k, seg, name ? esc(name) : '', n);
        if (!E.has('l:' + k)) return o;
        o += tout(d + 1, seg, n, `data-loc="${esc(k)}"`);
        for (const [g, xs] of [...groups].sort((a, b) => coll.compare(a[0] || '~', b[0] || '~'))) {
          if (!g) {
            for (const [c, s2] of xs) o += walk(c, s2, d + 1, '');
            continue;
          }
          const gk = k + ' / ' + g + '*',
            gn = plocCount(gk);
          o += fold(d + 1, 'l:' + gk, '', `Rangée ${esc(g)}`, gn);
          if (E.has('l:' + gk)) {
            o += tout(d + 2, 'la rangée ' + g, gn, `data-loc="${esc(gk)}"`);
            for (const [c, s2] of xs) o += walk(c, s2, d + 2, '');
          }
        }
        return o;
      }
      if (!sub.length) return leaf(d, seg, name ? esc(name) : '', n, `data-loc="${esc(k)}"`, 'tl');
      let o = fold(d, 'l:' + k, seg, name ? esc(name) : '', n);
      if (E.has('l:' + k)) {
        o += tout(d + 1, seg, n, `data-loc="${esc(k)}"`);
        for (const [c, s] of sub) o += walk(c, s, d + 1, '');
      }
      return o;
    };
    for (const [k, seg] of locs) h += walk(k, seg, 0, salleName(seg));
  }
  return h + '</div>';
}
/* Au-dessus de la liste : ce qu'on regarde (installation, emplacement, code AIC, tout) et « ‹ Parcourir » pour revenir */
function pCrumbHTML() {
  let t = '';
  if (S.pnav.startsWith('k:')) {
    const k = getKks(S.pnav.slice(2));
    t = k ? `<b class="code">${esc(k.code)}</b>${esc(k.designation)}` : '';
  } else if (S.pnav === 's:?') t = 'Équipements sans système';
  else if (S.pnav) t = `<b class="code">${esc(S.pnav.slice(2))}</b>${esc(sysName(S.pnav.slice(2)))}`;
  else if (S.ploc)
    t = S.ploc.endsWith('*')
      ? `<b class="code">${esc(S.ploc.slice(0, S.ploc.lastIndexOf(' / ')))}</b>Rangée ${esc(S.ploc.slice(S.ploc.lastIndexOf(' / ') + 3, -1))}`
      : `<b class="code">${esc(S.ploc)}</b>${(n => (n && n !== S.ploc ? esc(n) : ''))(S.ploc.includes(' / ') ? '' : locIndex().salleName(S.ploc))}`;
  else if (S.paic) t = `Code AIC <b class="code">${esc(S.paicL || S.paic)}</b>`;
  else if (S.pall) t = 'Toutes les pièces';
  else return '';
  return `<div class="pcrumb"><button class="link" data-act="pt-home">${icon('chev')}Parcourir</button><span class="t">${t}</span></div>`;
}
/* Filtre par emplacement : « E1.21 » = tout le local, « E1.21 / A* » = toute la rangée A (A10A, A21B…) */
function plocHas(p, P) {
  const star = P.endsWith('*'),
    b = star ? P.slice(0, -1) : P;
  return p.stock.some(x => {
    const c = lieuCode(getLieu(x.lieuId));
    return star ? c.startsWith(b) && /^\d/.test(c.slice(b.length)) : c === P || c.startsWith(P + ' / ');
  });
}
function plocCount(P) {
  const m = plocCount.m && plocCount.m.rev === REV && plocCount.m.db === db ? plocCount.m : (plocCount.m = {rev: REV, db, c: new Map()});
  if (!m.c.has(P)) m.c.set(P, db.pieces.filter(p => !p.arch && plocHas(p, P)).length);
  return m.c.get(P);
}
function filteredPieces() {
  const q = norm(S.q.pieces).trim();
  /* plusieurs mots : chacun doit se trouver quelque part (« bekomat 13 » trouve « Kit Bekomat 13-13 ») */
  const words = q.split(/\s+/).filter(Boolean);
  let rows = db.pieces
    .filter(p => (S.arch.pieces ? p.arch : !p.arch))
    .filter(p => {
      if (!words.length) return true;
      const t = pieceText(p);
      return words.every(w => t.includes(w));
    });
  if (S.paic) rows = rows.filter(p => aicList(p).some(c => aicNorm(c) === S.paic));
  if (S.pnav) {
    const ix = pkIndex(),
      set = S.pnav.startsWith('k:') ? ix.byK.get(S.pnav.slice(2)) : ix.bySys.get(S.pnav.slice(2));
    rows = rows.filter(p => !!set && set.has(p.id));
  }
  if (S.ploc) rows = rows.filter(p => plocHas(p, S.ploc));
  const idn = p => (/^\d+$/.test(p.ref) ? +p.ref : Infinity);
  if (S.psort === 'alpha') return rows.sort((a, b) => coll.compare(a.designation, b.designation));
  if (S.psort === 'recent' || S.psort === 'old') {
    const last = new Map();
    for (const m of db.mouvements) if (!last.has(m.pieceId) || m.date > last.get(m.pieceId)) last.set(m.pieceId, m.date);
    for (const h of db.histo) {
      const d = h.l && h.l[0] && h.l[0].d;
      if (d && (!last.has(h.id) || d > last.get(h.id))) last.set(h.id, d);
    }
    const k = p => last.get(p.id) || '';
    return S.psort === 'recent'
      ? rows.sort((a, b) => k(b).localeCompare(k(a)) || idn(b) - idn(a))
      : rows.sort((a, b) => (k(a) || '9').localeCompare(k(b) || '9') || idn(a) - idn(b));
  }
  if (S.psort === 'iddesc') return rows.sort((a, b) => idn(b) - idn(a) || coll.compare(b.ref, a.ref));
  return rows.sort((a, b) => idn(a) - idn(b) || coll.compare(a.ref, b.ref));
}
/* État du stock d'une pièce : en stock / stock bas / épuisé, et petite jauge par rapport au minimum (le minimum est au milieu) */
VIEWS.pieces = {
  shell:
    () => `<header class="page-head"><h1>Pièces</h1><div class="tools"><button class="btn primary" data-act="new-piece">${icon('plus')}Nouvelle pièce</button>
<span class="head-tools">${toolBtn(['xl-pieces', 'Exporter en Excel', 'excel', {}])}${toolBtn(['labels-list', 'Imprimer les étiquettes QR', 'qr', {}])}${canDel() ? toolBtn(['dups', 'Trouver les doublons', 'merge', {}]) : ''}${toolBtn(archItem('pieces'))}</span></div></header>
    ${listPane('pieces', 'Rechercher une pièce…', stockTabs(), `<button class="btn icon-only no-desk" data-act="scan" title="Scanner un QR code" aria-label="Scanner un QR code">${icon('scan')}</button>`)}`,
  list() {
    const rows = filteredPieces();
    if (!db.pieces.length) return empty('Aucune pièce', '<p>Créez la première avec « Nouvelle pièce »</p>');

    const phone = matchMedia('(max-width: 760px)').matches;
    /* Ordinateur et tablette : sans recherche ni choix, la liste devient « Parcourir » (installation puis emplacements) */
    if (!S.arch.pieces && !phone && !S.pall && !S.q.pieces && !S.paic && !S.ploc && !S.pnav) return pTreeHTML(rows.length);
    const chips = S.arch.pieces ? '' : pCrumbHTML();
    if (!rows.length)
      return (
        chips +
        (S.arch.pieces
          ? empty('Aucune pièce archivée', '')
          : empty(
              'Aucune pièce ne correspond',
              `<p>Essayez un autre mot, ou scannez l’étiquette</p><button class="btn no-desk" data-act="scan">${icon('scan')}Scanner</button>`
            ))
      );
    const more = `${chips}<div class="list-bar"><span class="muted">${nbs(rows.length, 'pièce', 'pièces')}</span><span class="lb-r lb-sort"><label><select class="mini" data-change="psort" aria-label="Trier les pièces">${[
      ['iddesc', 'Par code article (décroissant)'],
      ['id', 'Par code article (croissant)'],
      ['alpha', 'Alphabétique'],
      ['recent', 'Mouvement le plus récent'],
      ['old', 'Mouvement le plus ancien']
    ]
      .map(([v, t]) => `<option value="${v}" ${S.psort === v ? 'selected' : ''}>${t}</option>`)
      .join('')}</select></label></span></div>`;
    /* Téléphone : l'onglet Pièces ouvre l'accueil « Le magasin » ; la liste vient avec une recherche, un filtre ou « Toutes les pièces » */
    if (!S.arch.pieces && !S.pall && !S.q.pieces && !S.paic && !S.ploc && !S.pnav && phone) {
      /* une pièce ouverte : la liste est cachée, on ne dessine pas l'accueil derrière (le film du rayon saccadait) */
      if (S.sel.pieces && getPiece(S.sel.pieces)) return '';
      return `<button class="btn ph-all" data-act="pall">${icon('box')}Toutes les pièces <span class="muted">${num(rows.length)}</span></button>${piecesHome(true)}`;
    }
    return `${more}<div class="plist">${rows
      .slice(0, S.plimit)
      .map(p => {
        const mp = mainPlace(p),
          n = sortedStock(p).length,
          hm = horsMag(p);
        return `<button class="prow ${S.sel.pieces === p.id ? 'sel' : ''}" data-act="select" data-id="${p.id}">
        <span class="pthumb">${p.photos?.length ? photoImg(p.photos[0].path, 'ph-row') : icon('box')}</span><span class="pm"><span class="pdes" title="${esc(p.designation)}">${esc(p.designation)}</span>${p.fabricant || p.refFab ? `<span class="pfab">${esc(p.fabricant || '')}${p.fabricant && p.refFab ? ' · ' : ''}${p.refFab ? `<span class="mono">${esc(p.refFab)}</span>` : ''}</span>` : ''}
          <span class="ploc"><span class="pid">${esc(p.ref)}</span>${mp ? plate(mp, false) + (n > 1 ? ` <span class="muted">+${n - 1}</span>` : '') : '<span class="muted">Sans emplacement</span>'}${hm.length ? ` <span class="muted" style="color:var(--stat)">+${num(hm.reduce((a, s) => a + s.qte, 0))} hors magasin</span>` : ''}</span></span>
        <span class="pq"><span class="pqn"><b>${num(dispo(p))}</b><small>${esc(p.unite)}</small></span></span></button>`;
      })
      .join(
        ''
      )}${rows.length > S.plimit ? `<p class="list-note"><button class="link" data-act="pmore" data-autoload>Afficher les suivantes (${num(rows.length - S.plimit)} de plus)</button></p>` : ''}</div>`;
  },
  detail() {
    const p = getPiece(S.sel.pieces);
    if (!p) return matchMedia('(max-width: 760px)').matches ? placeholder('box', 'Choisissez une pièce') : piecesHome();
    const lines = sortedStock(p),
      phys = lines.filter(x => !isStatut(getLieu(x.lieuId))),
      out = horsMag(p);
    const ks = p.kks.map(getKks).filter(Boolean);
    const salleOf = l => {
      const sa = l && getSalle(l.salleId);
      return sa && sa.nom ? sa.nom : '';
    };
    const desk = matchMedia('(min-width: 761px)').matches,
      ph = p.photos || [];
    const tools = [
      toolBtn(['labels-one', 'Imprimer l’étiquette QR', 'qr', {id: p.id}]),
      toolBtn(['print-piece', 'Imprimer la fiche', 'printer', {id: p.id}]),
      !p.arch
        ? `<label class="btn icon-only small tool" title="Ajouter une photo" aria-label="Ajouter une photo">${icon('camera')}<input type="file" accept="image/*" capture="environment" data-photo-add="pieces" data-id="${esc(p.id)}" hidden></label>`
        : '',
      toolBtn(
        p.arch
          ? ['unarch', 'Restaurer la pièce', 'archive', {col: 'pieces', id: p.id}]
          : ['arch', 'Archiver la pièce', 'archive', {col: 'pieces', id: p.id}]
      ),
      toolBtn(hardItem('pieces', p.id), 'danger-ghost')
    ].join('');
    const resHTML = (r =>
      r
        ? `<p class="pv-res">dont ${num(r)} ${plural(r, 'réservée', 'réservées')} pour ${resInts(p.id)
            .map(i => `<button class="link" data-act="goto" data-view="interventions" data-id="${i.id}">${esc(i.num)}</button>`)
            .join(', ')}</p>`
        : '')(resOf(p.id));
    return `<button class="btn small m-only back-list" data-act="desel">${icon('chev')}Retour</button><button class="link pv-home" data-act="desel">${icon('chev')}Le magasin</button>${archBanner('pieces', p)}
      <div class="pv-top"><div class="pv-id">${ph.length ? photoStrip(ph.slice(0, 1), {col: 'pieces', id: p.id}, false) : ''}<div><h2 class="pd-title">${esc(p.designation)}</h2>
        <p class="pv-meta"><span class="pv-ref" title="Code article">${icon('tag')}<span class="mono">${esc(p.ref)}</span></span></p></div></div>
        <div class="pv-act"><button class="btn" data-act="edit-piece" data-id="${p.id}">${icon('edit')}Modifier</button><span class="head-tools">${tools}</span></div></div>
      ${
        desk
          ? pieceCardHTML(p, resHTML)
          : `<div class="pv-key">
        <div class="pv-kq"><span class="pv-kl">En magasin</span><div class="pv-q"><b>${num(dispo(p))}</b><span>${esc(p.unite)}</span></div>${resHTML}<button class="btn primary" data-act="move" data-id="${p.id}" data-type="sortie">${icon('move')}Mouvement</button></div>
        <div class="pv-kw"><span class="pv-kl">Où la trouver</span>
        ${
          phys.length
            ? `<div class="pd-where">${phys
                .map(x => {
                  const l = getLieu(x.lieuId);
                  return `<div class="pd-loc">${plate(l)}<span class="t">${x.qte ? esc(salleOf(l)) : ''}</span><span class="q">${num(x.qte)} <small>${esc(p.unite)}</small></span>${!x.qte ? `<button class="link danger" data-act="unlink-lieu" data-piece="${p.id}" data-id="${x.lieuId}">Retirer</button>` : ''}</div>`;
                })
                .join('')}</div>`
            : (u =>
                u.length
                  ? `<p class="pv-usual">Plus en stock · se range d’habitude ici</p><div class="pd-where">${u
                      .map(id => {
                        const l = getLieu(id);
                        return `<div class="pd-loc">${plate(l)}<span class="t">${esc(salleOf(l))}</span><span class="q">0 <small>${esc(p.unite)}</small></span></div>`;
                      })
                      .join('')}</div>`
                  : '<p class="empty-line">Rangée nulle part pour l’instant</p>')(usualPlaces(p))
        }
        ${out.length ? `<div class="pd-where out">${out.map(x => `<div class="pd-loc">${statutFig(statutKind(getSalle(getLieu(x.lieuId)?.salleId)), true)}${plate(getLieu(x.lieuId))}<span class="t">hors magasin</span><span class="q">${num(x.qte)} <small>${esc(p.unite)}</small></span></div>`).join('')}</div>` : ''}
        <button class="link pv-add" data-act="add-place" data-id="${p.id}">${icon('plus')}Ranger aussi ailleurs</button></div>
      </div>
      ${etgPieceHTML(p)}`
      }
      ${pieceInfoHTML(p, ks)}
      ${ph.length > 1 ? `<section class="pv-sec"><h3>Autres photos</h3>${photoStrip(ph.slice(1), {col: 'pieces', id: p.id}, false)}</section>` : ''}
      ${pieceLogHTML(p)}${byLine(p)}`;
  }
};

/* ---------- Fiche pièce : chaque information une seule fois (décembre 2026, demande de Thomas) ---------- */
const NOTE_L = {application: 'Utilisation', 'désignation libre': 'Autre nom', 'n° / repère': 'Repère'};
/** « Attribut 1 : », « attribut 12: », « Attribut libre 3 : », « Attribut 2 24 V » : le mot est retiré, la valeur gardée, une par ligne. */
const noAttr = t =>
  String(t || '')
    .replace(/[ \t]*[·;,|]?[ \t]*(?=\battributs?\s+(?:libres?\s+)?\d{1,2}\s*[:=])/gi, (m, i) => (i ? '\n' : ''))
    .split('\n')
    .map(l => l.replace(/^\s*attributs?(?:\s+libres?)?(?:\s*(?:n°\s*)?(?:\d{1,2}|[a-z](?=\s*[:=])))?(?:\s*[:=]\s*|\s+(?=\S)|\s*$)/i, ''))
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
/** Notes rangées : {rows: [[libellé, valeur]], rem: [une remarque par ligne], fours: [fournisseurs]}, sans ce que la fiche dit déjà. */
function noteParts(p) {
  const k = t => norm(t).replace(/[^a-z0-9]/g, ''),
    seen = new Set(
      [
        p.ref,
        p.designation,
        p.fabricant,
        p.refFab,
        `${p.fabricant || ''}${p.refFab || ''}`,
        p.fournisseur,
        ...(p.fabs || []).flatMap(f => [f.m, f.r]),
        ...p.kks.map(id => getKks(id)?.code)
      ]
        .filter(Boolean)
        .map(k)
    ),
    fresh = v => {
      const c = k(v);
      if (!c) return !!String(v).trim();
      return !seen.has(c) && !!seen.add(c);
    },
    rows = new Map(),
    rem = [],
    fours = [];
  for (const raw of noteSansRef({...p, notes: noAttr(p.notes)}).split('\n')) {
    const ln = raw.trim(),
      m = ln.match(/^([^:]{2,30}?)\s:\s(.*)$/),
      lb = m && m[1].trim().toLowerCase(),
      v = m ? m[2].trim() : ln;
    if (!v) continue;
    if (lb === 'autre fournisseur') fours.push(v);
    else if (lb && !/^(autres? )?remarques?$/.test(lb)) {
      const l = NOTE_L[lb] || m[1].trim();
      if (fresh(v)) rows.set(l, [...(rows.get(l) || []), v]);
    } else if (fresh(v)) rem.push(v);
  }
  return {rows: [...rows].map(([l, v]) => [l, v.join('\n')]), rem, fours};
}
/** « Informations » : fabricants, fournisseurs, équipements, utilisation, autre remarque. */
function pieceInfoHTML(p, ks) {
  const n = noteParts(p),
    k = t => norm(t).trim(),
    fabs = [{m: p.fabricant, r: p.refFab}, ...(p.fabs || [])].filter(x => x.m || x.r),
    known = new Set(fabs.map(f => k(f.m)).filter(Boolean)),
    fours = [p.fournisseur, ...(p.fours || []), ...n.fours].filter(x => x && !known.has(k(x)) && known.add(k(x))),
    row = (l, html, cls = '') => (html ? `<dt${cls && ` class="${cls}-dt"`}>${l}</dt><dd${cls && ` class="${cls}-dd"`}>${html}</dd>` : '');
  const html = [
    row(
      fabs.length > 1 ? 'Fabricants' : 'Fabricant',
      fabs.map(x => `${esc(x.m || '')}${x.m && x.r ? ' · ' : ''}${x.r ? `<span class="mono">${esc(x.r)}</span>` : ''}`).join('\n')
    ),
    row(fours.length > 1 ? 'Fournisseurs' : 'Fournisseur', fours.map(esc).join('\n')),
    row(
      ks.length > 1 ? 'Équipements' : 'Équipement',
      ks.map(x => `<span class="pi-k">${kksTag(x)}<span>${esc(x.designation)}</span></span>`).join('')
    ),
    ...n.rows.map(([l, v]) => row(esc(l), esc(v))),
    row('Autre remarque', n.rem.map(esc).join('\n')),
    row(
      'Ancien code AIC',
      p.aic
        ? aicList(p)
            .map(c => {
              const x = aicIndex().m.get(aicNorm(c)),
                o = x ? x.ids.length - 1 : 0;
              return `<span class="aic-row"><button class="aic-b mono" data-act="paic-set" data-v="${esc(aicNorm(c))}" data-label="${esc(c)}" title="Toutes les pièces de ce code AIC">${esc(c)}</button>${o ? `<span class="muted">· ${nbs(o, 'autre pièce', 'autres pièces')}</span>` : ''}${x?.kks && !p.kks.includes(x.kks.id) ? ` <span class="muted">· équipement</span> ${kksTag(x.kks)}` : ''}</span>`;
            })
            .join('')
        : '',
      'aic'
    )
  ].join('');
  return html ? `<section class="pv-sec"><h3>Informations</h3><dl class="pd-info pd-fiche">${html}</dl></section>` : '';
}
/** Mouvements et rapports : une seule case, deux onglets. Le lieu n'est écrit que s'il n'est pas celui affiché plus haut. */
function pieceLogHTML(p) {
  const hist = pieceHistory(p),
    ints = [...(matIndex().usedIn.get(p.id) || [])]
      .map(getInt)
      .filter(Boolean)
      .sort((a, b) => b.date.localeCompare(a.date)),
    rep = S.pvtab === 'r' && ints.length > 0,
    here = p.stock.filter(s => s.qte > 0).map(s => getLieu(s.lieuId)),
    only = here.length === 1 && here[0] ? lieuCode(here[0]) : null,
    all = rep ? S.pAll === p.id : S.histAll === p.id,
    list = rep ? ints : hist,
    tab = (v, t, n) =>
      `<button type="button" data-act="pv-tab" data-v="${v}" aria-pressed="${rep === (v === 'r')}">${t} <span class="n">${num(n)}</span></button>`;
  return `<section class="pv-sec pv-log">${
    ints.length
      ? `<div class="pv-tabs">${tab('m', 'Mouvements', hist.length)}${tab('r', 'Rapports', ints.length)}</div>`
      : '<h3>Mouvements</h3>'
  }${
    rep
      ? intTable(all ? ints : ints.slice(0, 5))
      : hist.length
        ? `<div class="pd-hist">${(all ? hist : hist.slice(0, 5))
            .map(
              h =>
                `<div class="pmv"><span class="d">${fmtD(h.date)}</span><span class="q ${h.neutral ? '' : h.qte < 0 ? 'neg' : 'pos'}">${h.neutral ? '' : h.qte > 0 ? '+' : h.qte < 0 ? '−' : ''}${num(Math.abs(h.qte))}</span><span class="m">${esc(h.motif)}${h.who ? ` <span class="muted">· ${esc(h.who)}</span>` : ''}</span><span class="lw">${h.lieu && h.lieu !== only ? esc(h.lieu) : ''}</span></div>`
            )
            .join('')}</div>`
        : '<p class="empty-line">Aucun mouvement enregistré</p>'
  }${list.length > 5 ? `<button class="link" data-act="${rep ? 'p-all' : 'hist-all'}" data-id="${p.id}">${all ? 'Réduire' : rep ? `Voir les ${ints.length} rapports` : `Voir les ${hist.length} mouvements`}</button>` : ''}</section>`;
}
/** Ordinateur : un seul cadre = combien, où (une ligne par endroit) et le dessin. */
function pieceCardHTML(p, res) {
  const lines = sortedStock(p),
    phys = lines.filter(x => !isStatut(getLieu(x.lieuId))),
    out = horsMag(p),
    usual = phys.length ? [] : usualPlaces(p).map(id => ({lieuId: id, qte: 0, usual: true})),
    e = etgPieceParts(p),
    many = e && e.rows.length > 1,
    spot = id => {
      for (let i = 0; e && i < e.rows.length; i++) {
        const x = e.at(e.rows[i]).find(x => x.l.id === id);
        if (x) return {i, R: e.rows[i], x};
      }
      return null;
    },
    all = [...phys, ...usual].map(x => ({...x, sp: spot(x.lieuId)})).sort((a, b) => (a.sp ? a.sp.i : 99) - (b.sp ? b.sp.i : 99)),
    several = all.length + out.length > 1,
    noms = [...new Set(all.map(x => getSalle(getLieu(x.lieuId)?.salleId)?.nom || ''))],
    nom1 = noms.length === 1 ? noms[0] : ''; // même local partout : écrit une seule fois, dans le titre
  const go = l =>
    `<button class="btn icon-only small ghost pl-go" data-act="goto" data-view="lieux" data-id="${l.id}" title="Ouvrir l’emplacement" aria-label="Ouvrir l’emplacement ${esc(lieuCode(l))}">${icon('chev')}</button>`;
  const line = x => {
    const l = getLieu(x.lieuId),
      code = lieuCode(l),
      sa = getSalle(l.salleId),
      nom = x.sp ? etgName(x.sp.R) : '',
      words =
        x.sp && !x.sp.x.gen
          ? [code.includes(nom) ? '' : nom, etgWords(x.sp.x).replace(/(étagère|étage|caisse|palette|place|niveau) /g, '$1\u00a0')]
          : [],
      sub = [sa?.nom && !nom1 && !code.includes(sa.nom) ? sa.nom : '', ...words].filter(Boolean).join(' · '),
      on = many && x.sp && x.sp.R === e.R,
      body = `${many && x.sp ? `<span class="pv-n">${x.sp.i + 1}</span>` : ''}<span class="pv-sw"><b class="mono">${esc(code)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${several && !x.usual ? `<span class="pv-q">${num(x.qte)}<small>${esc(p.unite || 'pce')}</small></span>` : ''}`;
    return `<li>${many && x.sp ? `<button class="pv-stop${on ? ' on' : ''}" data-act="petg" data-k="${esc(x.sp.R.key)}" aria-pressed="${on}" title="Voir cet endroit">${body}</button>` : `<div class="pv-line">${body}</div>`}${!x.qte && !x.usual ? `<button class="link danger" data-act="unlink-lieu" data-piece="${p.id}" data-id="${x.lieuId}">Retirer</button>` : ''}${go(l)}</li>`;
  };
  const hors = x => {
    const l = getLieu(x.lieuId);
    return `<li><div class="pv-line">${statutFig(statutKind(getSalle(l?.salleId)), true)}<span class="pv-sw"><b>${esc(statutLabel(l))}</b><small>hors magasin</small></span><span class="pv-q">${num(x.qte)}<small>${esc(p.unite || 'pce')}</small></span></div>${l ? go(l) : ''}</li>`;
  };
  return `<section class="pv-card pv-etg${e ? '' : ' nofig'}"><div class="pv-c1">
      <div class="pv-kq"><div class="pv-q"><b>${num(dispo(p))}</b><span>${esc(p.unite)} en magasin</span></div><button class="btn primary" data-act="move" data-id="${p.id}" data-type="sortie">${icon('move')}Mouvement</button></div>${res}
      <div class="pv-kw"><span class="pv-kl">${usual.length ? 'Plus en stock · se range d’habitude ici' : `Où la trouver${many ? ` · ${e.rows.length} endroits` : ''}`}${nom1 ? ` · ${esc(nom1)}` : ''}</span>
      ${all.length + out.length ? `<ol class="pv-places">${all.map(line).join('')}${out.map(hors).join('')}</ol>` : '<p class="empty-line">Rangée nulle part pour l’instant</p>'}
      <button class="link pv-add" data-act="add-place" data-id="${p.id}">${icon('plus')}Ranger aussi ailleurs</button></div></div>
    ${e ? `<div class="pv-c2">${e.stage(' ')}</div>` : ''}</section>`;
}

/* ---------- Doublons : seulement des pièces strictement identiques (désignation, marque, réf. et notes), jamais fusionnées sans accord ---------- */
const dupKey = p =>
  [p.designation, p.fabricant, p.refFab, p.notes]
    .map(x =>
      String(x || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
    )
    .join('|');
function dupGroups() {
  const ok = new Set(db.meta.notDup || []),
    m = new Map();
  for (const p of db.pieces) {
    if (!live(p)) continue;
    const k = dupKey(p);
    if (k.split('|')[0].length < 6) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  const idn = p => (/^\d+$/.test(p.ref) ? +p.ref : Infinity);
  return [...m.values()]
    .filter(g => g.length > 1)
    .map(g => g.sort((a, b) => idn(a) - idn(b)))
    .filter(
      g =>
        !ok.has(
          g
            .map(p => p.id)
            .sort()
            .join('|')
        )
    );
}
function mergePieces(keep, others) {
  tx(() => {
    for (const o of others) {
      for (const st of o.stock.filter(x => x.qte)) {
        if (getLieu(st.lieuId)) {
          const q = st.qte;
          addStock(o, st.lieuId, -q, 'Fusion doublon', `vers l’article ${keep.ref}`);
          addStock(keep, st.lieuId, q, 'Fusion doublon', `de l’article ${o.ref}`);
        } else {
          const k = keep.stock.find(x => x.lieuId === st.lieuId);
          if (k) k.qte = round(k.qte + st.qte);
          else keep.stock.push({...st});
          st.qte = 0;
        }
      }
      o.stock = o.stock.filter(x => x.qte);
      for (const id of o.kks) if (!keep.kks.includes(id)) keep.kks.push(id);
      if (o.fours?.length) keep.fours = [...new Set([...(keep.fours || []), ...o.fours])];
      if (!keep.fournisseur && o.fournisseur) keep.fournisseur = o.fournisseur;
      for (const m of db.mouvements) if (m.pieceId === o.id && m.motif !== 'Fusion doublon') m.pieceId = keep.id;
      for (const i of db.interventions) for (const x of i.pieces) if (x.pieceId === o.id) x.pieceId = keep.id;
      const ho = db.histo.find(h => h.id === o.id);
      if (ho?.l?.length) {
        let hk = db.histo.find(h => h.id === keep.id);
        if (!hk) {
          hk = {id: keep.id, l: []};
          db.histo.push(hk);
        }
        hk.l = [...hk.l, ...ho.l.map(h => ({...h, t: `${h.t} (article ${o.ref})`}))].sort((a, b) => String(b.d).localeCompare(String(a.d)));
      }
      o.arch = todayISO();
      o.mergedInto = keep.ref;
    }
  });
}
function dupDialog() {
  const body = () => {
    const gs = dupGroups();
    return gs.length
      ? `<p class="hint">Seules les pièces <strong>strictement identiques</strong> sont proposées : même désignation, même marque, même référence et mêmes notes. Rien n’est fusionné sans votre accord. La pièce fusionnée n’est pas supprimée : elle est archivée, et son stock, ses KKS et son historique passent sur la pièce gardée.</p>
    ${gs
      .map(g => {
        const gid = g.map(p => p.id).join(',');
        return `<div class="dupg" data-g="${gid}"><div class="dup-t">${esc(g[0].designation)}${g[0].fabricant ? ` <span class="muted">· ${esc(g[0].fabricant)}</span>` : ''}${g[0].refFab ? ` <span class="muted">· réf. <span class="mono">${esc(g[0].refFab)}</span></span>` : ''}</div>
      <p class="hint" style="margin:0 0 4px">Ouvrez chaque fiche pour comparer si besoin :${g.map(p => ` <button type="button" class="link" data-dopen="${p.id}">${esc(p.ref)}</button>`).join(',')}</p>
      ${g
        .map((p, n) => {
          const ls = sortedStock(p);
          return `<label class="dup-p"><input type="radio" name="keep-${g[0].id}" value="${p.id}" ${n === 0 ? 'checked' : ''}><span class="pid">${esc(p.ref)}</span><span class="t">${ls.length ? ls.map(x => `${plate(getLieu(x.lieuId), false)} ${num(x.qte)}`).join(' ') : '<span class="muted">sans emplacement</span>'}</span><span class="muted">${p.kks.length} KKS · ${pieceHistory(p).length} mvt</span></label>`;
        })
        .join('')}
      <div class="dup-a"><button type="button" class="btn small primary" data-dmerge="${gid}">${icon('merge')}Fusionner dans la pièce cochée</button><button type="button" class="btn small" data-dnot="${gid}">Ce ne sont pas des doublons</button></div></div>`;
      })
      .join('')}`
      : '<p>Aucun doublon : aucune pièce n’est strictement identique à une autre.</p>';
  };
  dialog({
    title: 'Doublons de pièces',
    wide: true,
    saveLabel: 'Fermer',
    body: `<div data-dups>${body()}</div>`,
    onSave() {},
    onOpen(f, d) {
      const box = $('[data-dups]', d);
      box.addEventListener('click', e => {
        const mb = e.target.closest('[data-dmerge]'),
          nb = e.target.closest('[data-dnot]');
        if (mb) {
          const ids = mb.dataset.dmerge.split(','),
            keepId = $(`input[name="keep-${ids[0]}"]:checked`, box)?.value,
            keep = getPiece(keepId),
            others = ids
              .filter(id => id !== keepId)
              .map(getPiece)
              .filter(Boolean);
          if (!keep || !others.length) return;
          if (!mb.dataset.armed) {
            mb.dataset.armed = 1;
            mb.innerHTML = `Confirmer : garder l’article ${esc(keep.ref)}, archiver ${others.map(o => 'l’article ' + esc(o.ref)).join(', ')}`;
            return;
          }
          try {
            mergePieces(keep, others);
            toast(`Fusionné dans l’article ${keep.ref} · ${nbs(others.length, 'pièce archivée', 'pièces archivées')}`, '', true);
          } catch (x) {
            toast(x.message, 'bad');
          }
          box.innerHTML = body();
          render();
        }
        const ob = e.target.closest('[data-dopen]');
        if (ob) {
          d.close();
          go('pieces', ob.dataset.dopen);
          return;
        }
        if (nb) {
          const key = nb.dataset.dnot.split(',').sort().join('|');
          tx(() => {
            db.meta.notDup = [...(db.meta.notDup || []), key];
          });
          box.innerHTML = body();
        }
      });
    }
  });
}

/* Matériel des rapports CareOffice (« · 2 × Désignation ») relié à une pièce du stock quand la désignation est identique et unique */
const normDes = x =>
  String(x || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const MAT_RX = /^·\s*(?:([\d.,]+)\s*×\s*)?(.+)$/;
let MATIDX = null;
function matIndex() {
  if (MATIDX && MATIDX.db === db && MATIDX.rev === REV) return MATIDX;
  const byDes = new Map();
  for (const p of db.pieces) {
    if (!live(p)) continue;
    const k = normDes(p.designation);
    if (k.length < 5) continue;
    byDes.set(k, byDes.has(k) ? null : p);
  }
  const usedIn = new Map(),
    add = (pid, iid) => {
      if (!usedIn.has(pid)) usedIn.set(pid, new Set());
      usedIn.get(pid).add(iid);
    };
  for (const i of db.interventions) {
    if (!live(i)) continue;
    for (const x of i.pieces || []) add(x.pieceId, i.id);
    const t = i.travaux || '',
      k = t.indexOf('Matériel utilisé');
    if (k < 0) continue;
    for (const ln of t.slice(k).split('\n')) {
      const m = ln.match(MAT_RX);
      if (m) {
        const p = byDes.get(normDes(m[2]));
        if (p) add(p.id, i.id);
      }
    }
  }
  return (MATIDX = {db, rev: REV, byDes, usedIn});
}
const matPiece = des => matIndex().byDes.get(normDes(des)) || null;
function travauxHTML(t) {
  const k = t.indexOf('Matériel utilisé :');
  const head = k >= 0 ? t.slice(0, k).trim() : t,
    mat =
      k >= 0
        ? t
            .slice(k)
            .split('\n')
            .slice(1)
            .filter(l => l.trim())
        : [];
  return `${head ? `<p class="pre">${esc(head)}</p>` : ''}${
    mat.length
      ? `<div class="matl"><div class="matl-h">${icon('box')}Matériel utilisé</div>${mat
          .map(l => {
            const m = l.match(MAT_RX);
            const des = m ? m[2] : l.replace(/^·\s*/, ''),
              q = m && m[1] ? m[1] : '',
              p = matPiece(des);
            return `<div class="matl-r"><span class="q">${q ? esc(q) + ' ×' : ''}</span>${p ? `<button class="link" data-act="goto" data-view="pieces" data-id="${p.id}" title="Ouvrir l’article ${esc(p.ref)}">${esc(des)}</button><span class="pid">${esc(p.ref)}</span>` : `<span>${esc(des)}</span>`}</div>`;
          })
          .join('')}</div>`
      : ''
  }`;
}

/* Historique d'une pièce : mouvements TriFlow + historique repris de CareOffice */
function pieceHistory(p) {
  const own = db.mouvements
    .filter(m => m.pieceId === p.id)
    .map(m => ({
      date: m.date,
      qte: m.qte,
      motif: m.motif + (m.ref ? ' ' + m.ref : ''),
      lieu: getLieu(m.lieuId) ? lieuCode(getLieu(m.lieuId)) : '',
      who: m.who || (m._by ? byWho(m._by) : '')
    }));
  const old = (get('histo', p.id)?.l || []).map(h => ({
    date: h.d,
    qte: h.q,
    neutral: !!h.n,
    motif: h.t,
    lieu: h.lieu || '',
    who: h.w || ''
  }));
  return [...own, ...old].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/* ---------- Emplacements (consultation) ---------- */
/* Arborescence d'une salle : chaque niveau du chemin devient un groupe, les emplacements sont des boutons. */
function lieuTree(ls, act, selId) {
  const root = {kids: new Map(), lieu: null};
  for (const l of ls) {
    let n = root;
    for (const seg of pathOf(l)) {
      if (!n.kids.has(seg)) n.kids.set(seg, {kids: new Map(), lieu: null});
      n = n.kids.get(seg);
    }
    n.lieu = l;
  }
  const slot = (label, l) => {
    const c = contentsOf(l.id).filter(x => x.qte > 0).length;
    return `<button class="slot ${c ? 'filled' : ''} ${selId === l.id ? 'sel' : ''}" data-act="${act}" data-id="${l.id}" title="${esc(lieuCode(l))}">${esc(label)}${c ? `<small>${c}</small>` : ''}</button>`;
  };
  const draw = (node, depth) => {
    const keys = [...node.kids.keys()].sort(coll.compare);
    const leaves = keys.filter(k => !node.kids.get(k).kids.size),
      groups = keys.filter(k => node.kids.get(k).kids.size);
    return (
      (leaves.length ? `<div class="slots">${leaves.map(k => slot(k, node.kids.get(k).lieu)).join('')}</div>` : '') +
      groups
        .map(k => {
          const g = node.kids.get(k);
          return `<div class="rack"><div class="rack-head">${g.lieu ? slot(k, g.lieu) : esc(k)}</div>${draw(g, depth + 1)}</div>`;
        })
        .join('')
    );
  };
  return (root.lieu ? `<div class="slots">${slot('Dans la salle', root.lieu)}</div>` : '') + draw(root, 0);
}
VIEWS.lieux = {
  shell:
    () => `<header class="page-head"><h1>Emplacements</h1><div class="tools"><button class="btn primary" data-act="new-lieu">${icon('plus')}Nouvel emplacement</button><span class="head-tools">${toolBtn(['new-salle', 'Nouveau local', 'home', {}])}${toolBtn(['gen-series', 'Plusieurs emplacements d’un coup', 'list', {}])}${toolBtn(archItem('lieux'))}</span></div></header>
    ${listPane('lieux', 'Code, salle ou pièce rangée…', stockTabs()).replace('split psplit', 'split psplit lsplit')}`,
  list() {
    if (!db.salles.length)
      return empty('Aucun emplacement défini', '<p>Les salles et emplacements se créent dans Options › Emplacements.</p>');
    if (S.arch.lieux) {
      const ss = db.salles.filter(x => x.arch),
        ls = db.lieux.filter(l => l.arch && live(getSalle(l.salleId))).sort(lieuSort);
      if (!ss.length && !ls.length) return empty('Aucun emplacement archivé', '');
      return `<div class="plist">${ss.map(x => `<div class="prow arch-row"><span class="pm"><span class="pdes"><span class="plate">${esc(salleCode(x))}</span> ${esc(x.nom || '')}</span><span class="ploc"><span class="muted">Local archivé le ${fmtD(x.arch)} · ${nbs(db.lieux.filter(l => l.salleId === x.id).length, 'emplacement', 'emplacements')}</span></span></span><button class="btn small" data-act="unarch" data-col="salles" data-id="${x.id}">Restaurer</button></div>`).join('')}
        ${ls.map(l => `<div class="prow arch-row"><span class="pm"><span class="pdes"><span class="plate">${esc(lieuCode(l))}</span></span><span class="ploc"><span class="muted">Archivé le ${fmtD(l.arch)}</span></span></span><button class="btn small" data-act="unarch" data-col="lieux" data-id="${l.id}">Restaurer</button></div>`).join('')}</div>`;
    }
    const q = norm(S.q.lieux),
      out = [];
    const sorted = db.salles.filter(live).sort((a, b) => !!a.statut - !!b.statut || coll.compare(salleCode(a), salleCode(b)));
    let statHead = false;
    for (const s of sorted) {
      const salleMatch = !q || norm(salleCode(s) + ' ' + s.nom).includes(q);
      let ls = db.lieux.filter(l => l.salleId === s.id && live(l)).sort(lieuSort);
      if (q && !salleMatch)
        ls = ls.filter(l =>
          norm(
            lieuCode(l) +
              ' ' +
              l.note +
              ' ' +
              contentsOf(l.id)
                .map(x => x.p.designation + ' ' + x.p.ref)
                .join(' ')
          ).includes(q)
        );
      if (q && !salleMatch && !ls.length) continue;
      if (s.statut && !statHead) {
        statHead = true;
        out.push(
          `<div class="stat-head">${icon('out')}<div><strong>Hors magasin</strong><span>Pièces sorties du stock mais suivies : en prêt, en révision, en attente…</span></div></div>`
        );
      }
      const full = ls.filter(l => contentsOf(l.id).some(x => x.qte > 0)).length,
        pct = ls.length ? Math.round((full / ls.length) * 100) : 0;
      out.push(`<div class="room ${s.statut ? 'is-stat' : ''}"><div class="room-head">${s.statut ? `${statutFig(statutKind(s), true)}<span class="stat">${icon('out')}${esc(salleCode(s))}</span>` : `<span class="plate">${esc(salleCode(s))}</span>`}<strong>${esc(s.nom)}</strong><span class="fill" title="${nbs(full, 'case occupée', 'cases occupées')} sur ${ls.length}"><span class="fill-bar"><i style="width:${pct}%"></i></span><span class="muted">${full}/${ls.length} occupées</span></span></div>
        ${(eg => eg.html + (eg.rest.length ? lieuTree(eg.rest, 'select', S.sel.lieux) : ''))(etgListHTML(ls, S.sel.lieux))}
        ${!ls.length ? '<p class="empty-line">Aucun emplacement dans cette salle</p>' : ''}</div>`);
    }
    return out.length ? etgMobHTML() + out.join('') : empty('Aucun emplacement ne correspond', '');
  },
  detail() {
    const l = getLieu(S.sel.lieux);
    if (l && !liveLieu(l)) return archBanner(l.arch ? 'lieux' : 'salles', l.arch ? l : getSalle(l.salleId));
    if (!l) return etagereHTML('Choisissez un emplacement');
    const s = getSalle(l.salleId),
      items = contentsOf(l.id);
    const parts = [
      ...(s?.code ? [esc(s.code)] : [`Bâtiment ${esc(s?.batiment || 'E')}`, `étage ${esc(s?.etage)}`, `local ${esc(s?.numero)}`]),
      ...pathOf(l).map(esc)
    ].join(' › ');
    const withStock = items.filter(x => x.qte > 0);
    if (s?.statut)
      return `<button class="btn small m-only back-list" data-act="desel">${icon('chev')}Retour</button><div class="d-head"><div class="d-title"><span>${plate(l, false).replace('class="stat"', 'class="stat big"')}</span><h2>Hors magasin</h2><p class="muted">Les pièces ici ne sont pas en stock : elles sont ${esc(salleCode(s).toLowerCase())}${pathOf(l).length ? ' (' + esc(pathOf(l).join(' › ')) + ')' : ''}. Pour les remettre en magasin, faites un « Déplacer » vers un emplacement physique.</p></div>
      <div class="d-actions">${[
        ['edit-lieu', 'Modifier l’emplacement', 'edit', {id: l.id}],
        ['edit-salle', 'Modifier le statut', 'tag', {id: l.salleId}]
      ]
        .map(x => toolBtn(x))
        .join('')}</div></div>
      <section class="block"><h3>Pièces concernées</h3>${items.length ? `<div class="tbl-wrap"><table class="tbl compact"><tbody>${items.map(x => `<tr data-act="goto" data-view="pieces" data-id="${x.p.id}" tabindex="0"><td><span class="ref">${esc(x.p.ref)}</span> ${esc(x.p.designation)}</td><td class="num qty">${num(x.qte)} <span class="muted">${esc(x.p.unite)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-line">Aucune pièce</p>'}</section>
      ${statutHTML(l)}`;
    return `<button class="btn small m-only back-list" data-act="desel">${icon('chev')}Retour</button><div class="d-head"><div class="d-title"><span><span class="plate big">${esc(lieuCode(l))}</span></span><h2>${esc(s?.nom || '')}</h2><p class="muted">${parts}</p>${(k => (k.meuble || k.rang ? `<p class="lieu-kind">${[MEUBLES.find(x => x[0] === k.meuble)?.[1], RANGS.find(x => x[0] === k.rang)?.[1]?.toLowerCase()].filter(Boolean).join(' · ')}</p>` : ''))(lieuKind(l))}</div>
      <div class="d-actions"><button class="btn primary" data-act="labels-here" data-id="${l.id}" ${withStock.length ? '' : 'disabled'}>${icon('qr')}Étiquettes du matériel (${withStock.length})</button>
        <button class="btn" data-act="edit-lieu" data-id="${l.id}">${icon('edit')}Modifier</button>${[
          ['edit-salle', 'Modifier le local', 'home', {id: l.salleId}],
          ['labels-loc', 'Imprimer l’étiquette de l’emplacement', 'tag', {ids: l.id}],
          ['arch', 'Archiver l’emplacement', 'archive', {col: 'lieux', id: l.id}]
        ]
          .map(x => toolBtn(x))
          .join('')}</div></div>
      <section class="block"><h3>Rangé ici</h3>${items.length ? `<div class="tbl-wrap"><table class="tbl compact"><tbody>${items.map(x => `<tr data-act="goto" data-view="pieces" data-id="${x.p.id}" tabindex="0"><td><span class="ref">${esc(x.p.ref)}</span> ${esc(x.p.designation)}</td><td class="num qty">${num(x.qte)} <span class="muted">${esc(x.p.unite)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-line">Emplacement vide</p>'}</section>
      ${etgLieuHTML(l)}
      ${l.note ? `<section class="block"><h3>Note</h3><p class="pre">${esc(l.note)}</p></section>` : ''}`;
  }
};

/* =====================================================================
   ACCUEIL DES PIÈCES « Le magasin » (décembre 2026, demande de Thomas : « une page d'accueil pour les pièces, pas la
   première pièce par défaut ; original et fonctionnel ») : chiffres du mois, pièces à préparer pour les rapports en cours,
   les plus demandées (3 mois), derniers mouvements, et les locaux dessinés en petit (clic = pièces de ce local).
   Ordinateur : à la place de la fiche tant qu'aucune pièce n'est choisie ; téléphone : c'est la page de l'onglet Pièces (la liste vient avec une recherche, un filtre ou « Toutes les pièces »).
   ===================================================================== */
function piecesHome(mob) {
  const P = db.pieces.filter(live),
    now = todayISO(),
    mois = now.slice(0, 7),
    d90 = isoAdd(now, -90);
  const mvs = db.mouvements.filter(m => !/^Fusion/.test(m.motif || '') && getPiece(m.pieceId));
  let sorti = 0,
    entre = 0;
  const dem = new Map();
  for (const m of mvs) {
    const d = (m.date || '').slice(0, 10);
    if (d.slice(0, 7) === mois) m.qte < 0 ? (sorti += -m.qte) : (entre += +m.qte);
    if (m.qte < 0 && d >= d90) dem.set(m.pieceId, (dem.get(m.pieceId) || 0) - m.qte);
  }
  /* À préparer : pièces réservées par les rapports pas finis, rangées par rapport */
  const byI = new Map();
  for (const [pid, rs] of resMap())
    for (const r of rs) if (getPiece(pid)) (byI.get(r.i) || byI.set(r.i, []).get(r.i)).push({p: getPiece(pid), r});
  const nRes = [...byI.values()].reduce((a, xs) => a + xs.reduce((b, x) => b + x.r.qte, 0), 0);
  const fig = (n, l, s) => `<div class="ph-n"><b>${num(round(n))}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const nums = `<div class="ph-nums">${fig(sorti, 'sorties ce mois')}${fig(entre, 'entrées ce mois')}${fig(nRes, 'réservées', byI.size ? nbs(byI.size, 'rapport', 'rapports') : '')}</div>`;
  const prep = byI.size
    ? `<section class="ph-sec"><h3>À préparer</h3><ul class="ph-prep">${[...byI]
        .slice(0, 6)
        .map(
          ([i, xs]) =>
            `<li><button class="ph-rep" data-act="goto" data-view="interventions" data-id="${i.id}"><span class="mono">${esc(i.num || '')}</span> ${esc(i.titre || i.desc || 'Rapport')}</button><div class="ph-chips">${xs
              .map(({p, r}) => {
                const l = getLieu(r.lieuId);
                return `<button class="ph-chip" data-act="goto" data-view="pieces" data-id="${p.id}"><b>${num(r.qte)} ×</b> ${esc(p.designation)}${l ? ` <span class="muted mono">${esc(lieuCode(l))}</span>` : ''}</button>`;
              })
              .join('')}</div></li>`
        )
        .join('')}</ul></section>`
    : '';
  const top = [...dem].sort((a, b) => b[1] - a[1]).slice(0, 8),
    max = top.length ? top[0][1] : 1;
  const tops = `<section class="ph-sec"><h3>Les plus demandées <small>3 derniers mois</small></h3>${
    top.length
      ? `<ol class="ph-top">${top
          .map(([pid, n]) => {
            const p = getPiece(pid);
            return `<li><button data-act="goto" data-view="pieces" data-id="${pid}"><span class="ph-t">${esc(p.designation)}</span><span class="ph-bar"><i style="width:${Math.max(4, Math.round((n / max) * 100))}%"></i></span><span class="ph-q"><b>${num(round(n))}</b> sorties · ${num(dispo(p))} en stock</span></button></li>`;
          })
          .join('')}</ol>`
      : '<p class="muted ph-empty">Pas encore de sortie enregistrée</p>'
  }</section>`;
  const when = d => (d.slice(0, 10) === now ? 'auj. ' + d.slice(11, 16) : fmtD(d.slice(0, 10)));
  const last = mvs
    .slice()
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 8);
  const mv = `<section class="ph-sec"><h3>Derniers mouvements</h3>${
    last.length
      ? `<ul class="ph-mv">${last
          .map(m => {
            const p = getPiece(m.pieceId),
              l = getLieu(m.lieuId);
            return `<li><button data-act="goto" data-view="pieces" data-id="${p.id}"><span class="ph-sg ${m.qte < 0 ? 'out' : 'in'}">${m.qte < 0 ? '−' : '+'}${num(Math.abs(m.qte))}</span><span class="ph-t">${esc(p.designation)}${l ? `<small class="mono">${esc(lieuCode(l))}</small>` : ''}</span><span class="muted ph-w">${when(m.date || '')}</span></button></li>`;
          })
          .join('')}</ul>`
      : '<p class="muted ph-empty">Aucun mouvement pour l’instant</p>'
  }</section>`;
  /* Les locaux : petit plan 3D de chacun (le même que dans les fiches), nombre de pièces ; clic = les pièces de ce local */
  const cnt = new Map(),
    nl = new Map();
  for (const l of db.lieux) if (live(l)) nl.set(l.salleId, (nl.get(l.salleId) || 0) + 1);
  for (const p of P) {
    const seen = new Set();
    for (const x of p.stock) {
      const l = getLieu(x.lieuId);
      if (l && x.qte > 0 && !seen.has(l.salleId)) {
        seen.add(l.salleId);
        cnt.set(l.salleId, (cnt.get(l.salleId) || 0) + 1);
      }
    }
  }
  const rooms = db.salles
    .filter(s => live(s) && !s.statut && cnt.get(s.id))
    .sort((a, b) => cnt.get(b.id) - cnt.get(a.id))
    .slice(0, 6);
  let plan = s => {
    try {
      return planIsoSVG(s.id, null, 'ph-iso');
    } catch (e) {
      return '';
    }
  };
  const locs = rooms.length
    ? `<section class="ph-sec"><h3>Les locaux</h3><div class="ph-locs">${rooms
        .map(
          s =>
            `<button class="ph-loc" data-act="ploc-set" data-v="${esc(salleCode(s))}"><span class="ph-pl">${plan(s)}</span><span class="ph-ln"><b>${esc(salleCode(s))}</b>${s.nom && s.nom !== salleCode(s) ? ` ${esc(s.nom)}` : ''}</span><small>${nbs(cnt.get(s.id), 'pièce', 'pièces')} · ${nbs(nl.get(s.id) || 0, 'emplacement', 'emplacements')}</small></button>`
        )
        .join('')}</div></section>`
    : '';
  return `<div class="ph${mob ? ' ph-mob' : ''}"><header class="ph-h"><h2>Le magasin</h2><p class="muted">${nbs(P.length, 'pièce', 'pièces')} · ${nbs(db.lieux.filter(live).length, 'emplacement', 'emplacements')}</p></header>
    ${nums}${prep}<div class="ph-cols">${tops}${mv}</div>${locs}</div>`;
}
