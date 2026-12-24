'use strict';
/* TriFlow — Planning de la semaine (grille, À planifier, saisie, impression A3), emplacements, accès, options. (Fichiers chargés dans l'ordre par index.html.) */
/* ---------- Options ---------- */
/* ---------- Planning de la semaine ---------- */
/* Présences lues dans le Planning Tridel (même fichier que la liste du personnel) ; affectations enregistrées dans la collection « plan » :
   {id, date:'AAAA-MM-JJ', who:id de personne ou 'row:autres' | 'row:ext' | 'row:nacelle', tacheId?, text} */
const PLAN_ROWS = [
  ['row:autres', 'Autres tâches à effectuer', 'list'],
  ['row:ext', 'Entreprises extérieures', 'truck'],
  ['row:nacelle', 'Réservation nacelles', 'shelf']
];
const EQUIPE_NO = {
  AQUILLON: 1,
  HODZIC: 1,
  MIGUEL: 1,
  DUC: 2,
  IONITA: 2,
  YILDIRIM: 2,
  GARCIA: 3,
  FELISBERTO: 3,
  BRAHIMI: 3,
  SIMONIN: 4,
  LAUNAZ: 4,
  NAHOUNOU: 4,
  MERMOUD: 5,
  SERRANO: 5,
  'DA ROCHA': 5
};
const PCODE = {
  R: ['Réserve', 'on'],
  PO: ['Portes', 'on'],
  CA: ['Camion', 'on'],
  EN: ['Entretien', 'on'],
  GR: ['Groupe', 'on'],
  RF: ['Reprise férié', 'off'],
  PIQ: ['Piquet', 'piq'],
  RM: ['Rotation matin', 'rot'],
  RA: ['Rotation après-midi', 'rot'],
  RN: ['Rotation nuit', 'rot'],
  VA: ['Vacances', 'abs'],
  VJ: ['Vacances', 'abs'],
  HOR: ['Récupération', 'abs'],
  HSR: ['Récupération', 'abs'],
  PI: ['Reprise de piquet', 'abs'],
  FE: ['Formation externe', 'abs'],
  MI: ['Militaire', 'abs'],
  PC: ['Protection civile', 'abs'],
  EM: ['Enfant malade', 'abs'],
  AN: ['Ancienneté', 'abs'],
  AP: ['Accident', 'abs'],
  PR: ['Personnel', 'abs'],
  MS: ['Maladie', 'abs'],
  MC: ['Maladie', 'abs'],
  NS: ['Naissance', 'abs'],
  PA: ['Congé parental', 'abs'],
  DE: ['Déménagement', 'abs'],
  DL: ['Délégation', 'abs'],
  DC: ['Congé décès', 'abs'],
  JT: ['Congé', 'abs']
};
const PLANS = {};
async function loadPresence(year) {
  if (PLANS[year]) return PLANS[year];
  PLANS[year] = {loading: true, byNom: new Map(), order: new Map()};
  try {
    const r = await fetch(`${PLANNING_URL}planning-${year}.json`, {cache: 'no-store'});
    if (r.ok) {
      const j = await r.json();
      (j.employes || []).forEach((e, i) => {
        const n = String(e.nom || '')
          .trim()
          .toUpperCase();
        PLANS[year].byNom.set(n, e);
        PLANS[year].order.set(n, i);
      });
    }
  } catch (e) {}
  PLANS[year].loading = false;
  if (S.view === 'planning' || S.view === 'accueil') render();
  return PLANS[year];
}
const presOf = (p, iso) => {
  const P = PLANS[iso.slice(0, 4)];
  if (!P) return null;
  const e = P.byNom.get(String(p.nom || '').toUpperCase());
  if (!e) return null;
  // commentaires du fichier Excel : seulement pour FE (formation externe, ce qu'ils font) — Thomas, décembre 2026
  const code = e.planning?.[iso] || '';
  return {code, note: String(code).trim().toUpperCase() === 'FE' ? e.commentaires?.[iso] || '' : ''};
};
const isoAdd = (iso, n) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
/* Semaine « en cours » : le week-end, c'est déjà la semaine suivante qu'on prépare */
/* Le planning s'ouvre sur la semaine suivante (c'est celle qu'on prépare) */
const planWeek = () => isoAdd(mondayOf(todayISO()), 7);
const mondayOf = iso => {
  const d = new Date(iso + 'T12:00:00'),
    w = (d.getDay() + 6) % 7;
  return isoAdd(iso, -w);
};
const isoWeek = iso => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const y = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - y) / 864e5 - 3 + ((y.getDay() + 6) % 7)) / 7);
};
const DAYN = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],
  DAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dayLbl = iso =>
  `${DAYN[(new Date(iso + 'T12:00:00').getDay() + 6) % 7].toLowerCase()} ${+iso.slice(8)} ${MOIS[+iso.slice(5, 7) - 1]}`;
/* Personnes masquées du planning : réglage commun à tous (Options partagées). Par défaut : équipes de rotation, administration et la dernière personne de la liste. */
/* Qui voir dans la grille du planning : choix personnel (pastilles au-dessus de la grille), gardé avec le compte */
const planVueKey = () => pref('planVue', 'all');
function planVueFilter(list) {
  return list; // menu « Afficher » retiré (décembre 2026, Thomas) : tout le monde, sauf ce qui est filtré
}
function planVueChips() {
  const abs = pref('planAbs', true) !== false;
  // « Filtrer » = choix durable des groupes / personnes jamais affichés ; « Absents » = les montrer en gris ou les cacher
  return `<div class="fbar pvue"><button type="button" class="btn small pf-btn" data-act="plan-hide" title="Filtrer le planning" aria-label="Filtrer le planning">${icon('person')}<span class="pf-l">Filtrer</span></button><button type="button" class="btn small pf-btn ${abs ? '' : 'on'}" data-act="plan-abs" aria-pressed="${!abs}" title="${abs ? 'Masquer les absents' : 'Afficher les absents'}" aria-label="${abs ? 'Masquer les absents' : 'Afficher les absents'}">${icon('eyeoff')}<span class="pf-l">${abs ? 'Masquer les absents' : 'Afficher les absents'}</span></button></div>`;
}
/* Le choix est daté : chaque enregistrement vaut à partir de la semaine en cours (reglages.planHideH = [{from, g, p}]),
   les semaines passées gardent le choix d'alors. Une personne absente toute la semaine reste masquée quoi qu'il arrive (enConge). */
function planHide(mon = S.pweek || planWeek()) {
  const H = (db.reglages.planHideH || []).filter(x => x.from <= mon).sort((a, b) => a.from.localeCompare(b.from)),
    h = H.length ? H[H.length - 1] : db.reglages.planHide;
  if (h) return {g: new Set(h.g || []), p: new Set(h.p || [])};
  const P = PLANS[(S.pweek || todayISO()).slice(0, 4)];
  let last = null;
  if (P && P.order.size) {
    let mx = -1;
    for (const x of db.personnes) {
      const o = P.order.get(String(x.nom).toUpperCase());
      if (live(x) && x.actif !== false && o != null && o > mx) {
        mx = o;
        last = x.id;
      }
    }
  }
  return {g: new Set(['Équipe', 'Administration']), p: new Set(last ? [last] : [])};
}
function planHideDialog() {
  const now = mondayOf(todayISO()),
    h = planHide((S.pweek || planWeek()) < now ? now : S.pweek || planWeek()),
    ppl = db.personnes.filter(p => live(p) && p.actif !== false).sort(persSort),
    grps = db.listes.groupes.filter(g => ppl.some(p => p.groupe === g)).sort((a, b) => planGrp(a) - planGrp(b));
  planPeople();
  const auto = new Set((planPeople.conge || []).map(p => p.id)),
    mon = S.pweek || planWeek();
  const why = p => {
    const c = [...new Set(Array.from({length: 5}, (_, i) => presOf(p, isoAdd(mon, i))?.code).filter(Boolean))];
    return c.join(', ');
  };
  dialog({
    title: 'Filtrer le planning',
    saveLabel: 'Enregistrer',
    wide: true,
    body: `<p class="hint">Réglage commun à tous les postes, valable <b>à partir de cette semaine (semaine ${isoWeek(now)})</b> : les semaines passées ne changent pas. Décochez un groupe entier, ou seulement certaines personnes (cochez par exemple une seule personne d’un groupe).<br>Les personnes cochées mais <b>sans R, PIQ, EN, PI ou CA</b> dans la semaine sont masquées automatiquement (indiqué en gris).</p>${grps
      .map(
        g =>
          `<fieldset data-g="${esc(g)}"><legend><label class="chk"><input type="checkbox" name="g" value="${esc(g)}"> ${esc(g === 'Équipe' ? 'Équipes de rotation' : g)}</label></legend><div class="pdchk">${ppl
            .filter(p => p.groupe === g)
            .map(
              p =>
                `<label class="chk ${auto.has(p.id) ? 'abs' : ''}"><input type="checkbox" name="p" value="${p.id}" ${h.g.has(g) || h.p.has(p.id) ? '' : 'checked'}> ${esc(persName(p))}${auto.has(p.id) ? ` <small>masqué cette semaine${why(p) ? ' (' + esc(why(p)) + ')' : ''}</small>` : ''}</label>`
            )
            .join('')}</div></fieldset>`
      )
      .join('')}`,
    onOpen(f) {
      const sync = fs => {
        const ps = [...fs.querySelectorAll('input[name=p]')],
          n = ps.filter(x => x.checked).length,
          gi = fs.querySelector('input[name=g]');
        gi.checked = n > 0;
        gi.indeterminate = n > 0 && n < ps.length;
      };
      f.querySelectorAll('fieldset[data-g]').forEach(fs => {
        sync(fs);
        fs.querySelector('input[name=g]').addEventListener('change', e => {
          fs.querySelectorAll('input[name=p]').forEach(x => {
            x.checked = e.target.checked;
          });
          sync(fs);
        });
        fs.querySelectorAll('input[name=p]').forEach(x => x.addEventListener('change', () => sync(fs)));
      });
    },
    onSave(f) {
      const g = [],
        pp = [];
      f.querySelectorAll('fieldset[data-g]').forEach(fs => {
        const ps = [...fs.querySelectorAll('input[name=p]')];
        if (ps.every(x => !x.checked)) g.push(fs.dataset.g);
        else ps.filter(x => !x.checked).forEach(x => pp.push(x.value));
      });
      tx(() => {
        /* première fois : l'ancien choix reste celui des semaines passées */
        const H = (db.reglages.planHideH || []).filter(x => x.from < now);
        if (!H.length) {
          const o = planHide('0000-00-00');
          H.push({from: '0000-00-00', g: [...o.g], p: [...o.p]});
        }
        db.reglages.planHideH = [...H, {from: now, g, p: pp}];
      });
      render();
      toast('Planning mis à jour', '', true);
    }
  });
}
const DISPO = new Set(['R', 'PIQ', 'EN', 'PI', 'CA']);
function enConge(p, mon) {
  const days = Array.from({length: 5}, (_, i) => isoAdd(mon, i)),
    codes = days.map(d => presOf(p, d)?.code || '');
  return (
    !codes.some(c => DISPO.has(c)) &&
    codes.some(Boolean) &&
    !db.plan.some(x => x.who === p.id && x.date >= days[0] && x.date <= isoAdd(mon, 6))
  );
}
/* Nom en minuscules avec majuscules (« LUCAS COUTO » → « Lucas Couto ») : plus petit et plus lisible dans la grille */
const nomTC = n =>
  String(n || '')
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
/* Qui imprimer (Thomas, décembre 2026) : une coche par personne, réglage commun à tous, par semaine.
   Par défaut : les présents (pas absents toute la semaine, ou à qui on a écrit quelque chose). */
const planPrOver = mon => db.reglages.planPrint?.[mon] || {};
function planPrints(p, mon = S.pweek || planWeek()) {
  const o = planPrOver(mon)[p.id];
  if (o != null) return !!o;
  const end = isoAdd(mon, 6);
  return (
    !enConge(p, mon) ||
    db.plan.some(x => live(x) && x.who === p.id && x.date >= mon && x.date <= end && (x.tacheId || (x.text || '').trim()))
  );
}
const planPrBtn = (p, mon) => {
  const on = planPrints(p, mon);
  return `<button type="button" class="pprint ${on ? 'on' : ''}" data-act="plan-pr" data-id="${p.id}" role="checkbox" aria-checked="${on}" aria-label="Imprimer ${esc(persName(p))}" title="${on ? 'Imprimé sur la feuille : toucher pour l’enlever' : 'Pas imprimé : toucher pour l’ajouter'}">${on ? icon('check') : ''}</button>`;
};
function planPrSet(id, on) {
  const mon = S.pweek || planWeek(),
    p = getPers(id);
  if (!p) return;
  tx(() => {
    const all = (db.reglages.planPrint = db.reglages.planPrint || {});
    for (const k of Object.keys(all)) if (k < isoAdd(mon, -56)) delete all[k]; // on garde 8 semaines
    const m = (all[mon] = {...(all[mon] || {})});
    delete m[id];
    if (planPrints(p, mon) !== on) m[id] = on;
  });
}
function planPeople(withLeave = false) {
  const hide = planHide(),
    mon = S.pweek || planWeek();
  const P = PLANS[mon.slice(0, 4)],
    ord = n => P?.order.get(String(n).toUpperCase()) ?? 999;
  // quelqu'un à qui on a écrit quelque chose cette semaine n'est jamais grisé (demande de Thomas)
  const end = isoAdd(mon, 6),
    wrote = new Set(db.plan.filter(x => live(x) && x.date >= mon && x.date <= end && (x.tacheId || (x.text || '').trim())).map(x => x.who)),
    hid = p => (hide.g.has(p.groupe || '') || hide.p.has(p.id)) && !wrote.has(p.id);
  const all = planVueFilter(db.personnes.filter(p => live(p) && p.actif !== false && !hid(p)));
  planPeople.conge = all.filter(p => enConge(p, mon) && !wrote.has(p.id));
  // absents toute la semaine : montrés grisés dans la grille, sauf si « Masquer les absents » (pref planAbs = false) ;
  // les personnes filtrées (« Filtrer ») ne sont jamais montrées (demande de Thomas, décembre 2026)
  planPeople.gris = withLeave || pref('planAbs', true) === false ? [] : planPeople.conge;
  return all
    .filter(p => withLeave || !planPeople.conge.includes(p))
    .sort((a, b) => planGrp(a.groupe) - planGrp(b.groupe) || ord(a.nom) - ord(b.nom) || coll.compare(a.nom, b.nom));
}
/* Case Planning de l'accueil : qui afficher (choix personnel, Options › Connexion).
   '' = comme le planning ; 'me' = moi ; 'team' = mon équipe ; 'g:Groupe' = un corps de métier */
/* Mes groupes : ceux dont je suis responsable (Options › Rôles), sinon le mien */
function myGroups() {
  const me = meId() && getPers(meId());
  if (!me) return [];
  const resp = Object.entries(db.reglages.resp || {})
    .filter(([, v]) => v === me.id)
    .map(([g]) => g);
  return resp.length ? resp : me.groupe && !NOFILTER_GRP.includes(me.groupe) ? [me.groupe] : [];
}
/* Personnes ajoutées à la main à « Mon équipe » (ex. un cadre de plus), gardées avec le compte */
const myPlus = () => (pref('accPlus', []) || []).filter(id => getPers(id));
/* Mon équipe = moi + mes groupes + les personnes ajoutées */
function myTeam() {
  const me = meId() && getPers(meId()),
    gs = myGroups(),
    saved = pref('accTeam', null),
    plus = new Set(myPlus()),
    all = db.personnes.filter(p => live(p) && p.actif !== false).sort(persSort);
  const inTeam = Array.isArray(saved)
    ? (
        ids => p =>
          ids.has(p.id)
      )(new Set(saved))
    : p => p.id === me?.id || gs.includes(p.groupe) || plus.has(p.id);
  return all
    .filter(inTeam)
    .sort(
      (a, b) =>
        (a.id === me?.id ? -1 : b.id === me?.id ? 1 : 0) ||
        (gs.indexOf(a.groupe) + 1 || 99) - (gs.indexOf(b.groupe) + 1 || 99) ||
        persSort(a, b)
    );
}
/* Par défaut : mon équipe ; 'all' = tout le monde ; 'pick' = seulement les personnes cochées */
const hasTeam = () => Array.isArray(pref('accTeam', null)) || myGroups().length > 0 || myPlus().length > 0;
const accPlanKey = () => {
  const k = pref('accPlan', '');
  return k === 'pick' ? 'team' : k || (hasTeam() ? 'team' : 'all');
};
function accPlan() {
  const key = accPlanKey(),
    me = meId() && getPers(meId()),
    all = db.personnes.filter(p => live(p) && p.actif !== false).sort(persSort);
  if (key === 'me' && me) return {key, label: persName(me), short: 'Moi', ppl: [me]};
  if (key === 'team' && hasTeam()) return {key, label: 'Mon équipe', short: 'Mon équipe', ppl: myTeam()};
  if (key.startsWith('g:')) return {key, label: key.slice(2), short: key.slice(2), ppl: all.filter(p => p.groupe === key.slice(2))};
  return {key: 'all', label: 'Tout le monde', short: 'Tout le monde', ppl: all};
}
/* Choisir qui afficher : pastilles + personnes à cocher (ajoutées à Mon équipe, ou seules) */
function accPlanDialog() {
  const k = accPlanKey(),
    team = new Set(myTeam().map(p => p.id)),
    grps = db.listes.groupes.filter(g => db.personnes.some(p => p.groupe === g && p.actif !== false && live(p))),
    ppl = db.personnes.filter(p => live(p) && p.actif !== false).sort(persSort);
  dialog({
    title: 'Qui afficher ?',
    saveLabel: 'Enregistrer',
    body: `<div class="pills" role="radiogroup" aria-label="Afficher">${sp('ap', 'team', 'Mon équipe', k)}${sp('ap', 'all', 'Tout le monde', k)}${meId() ? sp('ap', 'me', 'Moi', k) : ''}${grps.map(g => sp('ap', 'g:' + g, `${mdot(metOf(g))}${esc(g)}`, k)).join('')}</div>
      <div class="ap-team"><p class="hint">Cochez les personnes de votre équipe : <b data-apn>${team.size}</b> pour l’instant.</p>
      <input type="search" data-apq placeholder="Chercher une personne…" aria-label="Chercher une personne">
      <div class="ap-list">${grps
        .map(g => {
          const l = ppl.filter(p => p.groupe === g);
          return l.length
            ? `<fieldset data-g><legend>${mdot(metOf(g))}${esc(g)}</legend>${l.map(p => `<label class="chk" data-n="${esc(norm(persName(p)))}"><input type="checkbox" name="pp" value="${p.id}" ${team.has(p.id) ? 'checked' : ''}> ${esc(persName(p))}</label>`).join('')}</fieldset>`
            : '';
        })
        .join('')}</div></div>`,
    onOpen(f, d) {
      const u = () => {
        $('.ap-team', d).hidden = (f.querySelector('input[name=ap]:checked')?.value || 'team') !== 'team';
        $('[data-apn]', d).textContent = $$('input[name=pp]:checked', f).length;
      };
      f.addEventListener('change', u);
      u();
      $('[data-apq]', d).addEventListener('input', e => {
        const q = norm(e.target.value);
        $$('.ap-list label', d).forEach(l => (l.hidden = !!q && !l.dataset.n.includes(q)));
        $$('.ap-list fieldset', d).forEach(fs => (fs.hidden = !$$('label:not([hidden])', fs).length));
      });
    },
    onSave(f) {
      const v = f.querySelector('input[name=ap]:checked')?.value || 'team',
        ids = $$('input[name=pp]:checked', f).map(x => x.value);
      if (v === 'team') {
        if (!ids.length) throw new Error('Cochez au moins une personne pour votre équipe.');
        setPref('accTeam', ids);
        setPref('accPlus', '');
      }
      setPref('accPlan', v);
      render();
      toast('Accueil : ' + accPlan().label);
    }
  });
}
function accPlanSelect() {
  return `<p>Planning de l’accueil : <strong>${esc(accPlan().label)}</strong>${accPlanKey() === 'team' ? ` · ${nbs(myTeam().length, 'personne', 'personnes')}` : ''}</p><button class="btn" data-act="acc-plan">${icon('person')}Choisir qui afficher</button>`;
}
/* Disponible ce jour-là (R, PIQ, EN, PI, CA, PO…) : case blanche, sans code */
/* Code montré dans la case : les absences, et le piquet (présent, mais de piquet ce jour-là) */
const showCode = c => !!c && (c === 'PIQ' || !isDispo(c));
/* Chauffeurs : leur poste du jour est montré à droite de la case, comme le piquet (Camion, Portes, Entretien ; demande de Thomas, décembre 2026) */
const CHAUF_CODES = new Set(['CA', 'PO', 'EN']);
const isChauf = p => /^chauff/.test(norm(p?.groupe || ''));
const pcOf = (c, p) =>
  !c ? null : CHAUF_CODES.has(c) && isChauf(p) ? [(PCODE[c] || [c])[0], 'job'] : showCode(c) ? PCODE[c] || [c, 'on'] : null;
const pcPresent = pc => !!pc && ['piq', 'job'].includes(pc[1]);
const isDispo = code => !!code && (DISPO.has(code) || ['on', 'piq'].includes((PCODE[code] || [])[1]));
/* Prévu au planning mais la personne est absente ce jour-là (vacances, rotation, congé… même un seul jour) :
   renvoie le code d'absence, sinon '' */
function planClash(x) {
  const p = getPers(x.who),
    c = p ? presOf(p, x.date)?.code || '' : '';
  return c && !isDispo(c) ? c : '';
}
/* Tout ce qui est prévu entre deux dates pour une personne absente */
const planClashes = (d0, d1) =>
  db.plan
    .filter(x => x.date >= d0 && x.date <= d1 && getPers(x.who))
    .map(x => ({x, c: planClash(x)}))
    .filter(o => o.c)
    .sort((a, b) => a.x.date.localeCompare(b.x.date));
const clashTxt = o => {
  const t = o.x.tacheId ? get('taches', o.x.tacheId) : null;
  return `${esc(persName(getPers(o.x.who)))} · ${DAYN[(new Date(o.x.date + 'T12:00:00').getDay() + 6) % 7] || ''} ${fmtD(o.x.date)} (${esc((PCODE[o.c] || [o.c])[0])}) : ${esc(t ? t.titre : o.x.text || '')}`;
};
/* ---------- Météo de la semaine (Lausanne) : pour choisir les bons jours pour les travaux dehors ---------- */
/* Tenue à jour toute seule : prévision relue toutes les heures, longue durée toutes les 6 h (elle n'est recalculée qu'une fois par jour),
   aussi quand la page reste ouverte. Service en panne ou limité : on garde la dernière prévision reçue, nouvel essai 10 min après. */
let PREV = null,
  TEND = null, // longue durée : {at, days: {date: {max, min, pp, mm}}}
  prevBusy = false,
  prevTry = 0;
const OM_JOUR = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max';
const OM_LIEU = 'latitude=46.52&longitude=6.63&timezone=Europe%2FZurich';
async function omGet(u) {
  const r = await fetch(u),
    j = await r.json();
  if (!j.daily) throw new Error(j.reason || 'météo indisponible');
  return j.daily;
}
const omKeep = k => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch (e) {
    return null;
  }
};
const omSave = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {}
};
/* Au-delà de 16 jours : tendance (51 calculs de la prévision saisonnière, jusqu'à 5 semaines), moins sûre */
async function loadTend() {
  TEND = TEND || omKeep('tf-tend');
  if (TEND && Date.now() - TEND.at < 6 * 3600e3) return;
  try {
    const T = await omGet(
      `https://seasonal-api.open-meteo.com/v1/seasonal?${OM_LIEU}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=35`
    );
    const med = a => (a.sort((x, y) => x - y), a[a.length >> 1]),
      ks = Object.keys(T).filter(k => k.startsWith('temperature_2m_max')),
      days = {};
    T.time.forEach((t, i) => {
      const pick = f => ks.map(k => T[k.replace('temperature_2m_max', f)]?.[i]).filter(v => v != null),
        mx = pick('temperature_2m_max'),
        mn = pick('temperature_2m_min'),
        pr = pick('precipitation_sum');
      if (!mx.length || !mn.length || !pr.length) return;
      days[t] = {max: med(mx), min: med(mn), pp: Math.round((pr.filter(v => v >= 1).length / pr.length) * 100), mm: med(pr)};
    });
    TEND = {at: Date.now(), days};
    omSave('tf-tend', TEND);
  } catch (e) {}
}
/* Jours sans prévision = la tendance (t:1) ; jours où le service ne donne pas le risque de pluie (les 2 derniers des 16) =
   celui de la longue durée : jamais de trou d'un jour à l'autre (demande de Thomas, décembre 2026) */
function prevFill(days, tend) {
  const out = {...days};
  for (const [t, w] of Object.entries(tend || {}))
    if (!out[t]) out[t] = {code: w.pp >= 60 ? (w.max <= 1 ? 73 : 61) : w.pp >= 35 ? 3 : 2, ...w, wind: null, t: 1};
    else if (out[t].pp == null) out[t] = {...out[t], pp: w.pp};
  return out;
}
async function loadPrev() {
  if (!PREV) PREV = omKeep('tf-prev3');
  const old = PREV && Date.now() - PREV.at >= 3600e3;
  if (prevBusy || (PREV && !old) || (prevTry && Date.now() - prevTry < 600e3)) return;
  prevBusy = true;
  prevTry = Date.now();
  const avant = JSON.stringify(PREV?.days || null);
  try {
    let days = {},
      ok = false;
    try {
      const D = await omGet(`https://api.open-meteo.com/v1/forecast?${OM_LIEU}&daily=${OM_JOUR}&forecast_days=16`);
      D.time.forEach((t, i) => {
        if (D.weather_code[i] == null || D.temperature_2m_max[i] == null) return;
        days[t] = {
          code: D.weather_code[i],
          max: D.temperature_2m_max[i],
          min: D.temperature_2m_min[i],
          pp: D.precipitation_probability_max[i],
          mm: D.precipitation_sum[i],
          wind: D.wind_speed_10m_max[i]
        };
      });
      ok = true;
    } catch (e) {
      days = PREV?.days || {};
    }
    /* Les 5 premiers jours : le modèle de MétéoSuisse (ICON-CH2, maillage de 2 km, fait pour le relief suisse), plus juste que le modèle
       mondial (demande de Thomas, décembre 2026) ; au-delà, le modèle mondial et la tendance */
    if (ok)
      try {
        const M = await omGet(
          `https://api.open-meteo.com/v1/forecast?${OM_LIEU}&daily=${OM_JOUR}&forecast_days=6&models=meteoswiss_icon_ch2`
        );
        M.time.forEach((t, i) => {
          if (M.weather_code[i] == null || M.temperature_2m_max[i] == null) return;
          days[t] = {
            code: M.weather_code[i],
            max: M.temperature_2m_max[i],
            min: M.temperature_2m_min[i],
            pp: M.precipitation_probability_max[i] ?? days[t]?.pp ?? null,
            mm: M.precipitation_sum[i] ?? days[t]?.mm ?? 0,
            wind: M.wind_speed_10m_max[i] ?? days[t]?.wind ?? null,
            ms: 1
          };
        });
      } catch (e) {}
    await loadTend();
    days = prevFill(days, TEND?.days);
    if (!Object.keys(days).length) return;
    PREV = {at: ok ? Date.now() : PREV?.at || 0, days};
    if (ok) {
      prevTry = 0;
      omSave('tf-prev3', PREV);
    }
    // affiché seulement si quelque chose a changé, sans déranger une case ou une fenêtre ouverte
    if (JSON.stringify(days) !== avant && ['planning', 'accueil'].includes(S.view)) {
      const go = () => (document.querySelector('dialog[open], .pinl') ? setTimeout(go, 2000) : render());
      go();
    }
  } finally {
    prevBusy = false;
  }
}
/* Page laissée ouverte : la météo suit toute seule (la demande ne part que si la dernière a plus d'une heure) */
const prevLive = () => !document.hidden && ['planning', 'accueil'].includes(S.view) && loadPrev();
setInterval(prevLive, 5 * 60000);
document.addEventListener('visibilitychange', prevLive);
/* Risque de pluie : rien d'écrit quand le service ne le donne pas (sinon « null % ») */
const wxPct = w => (w.pp == null ? '' : `${w.pp} %`);
const prevOf = iso => PREV?.days?.[iso] || null;
/* Type de temps d'après le code météo (WMO) */
const wxKind = c =>
  c >= 95
    ? 'orage'
    : (c >= 71 && c <= 77) || c === 85 || c === 86
      ? 'neige'
      : c >= 51
        ? 'pluie'
        : c >= 45
          ? 'brouillard'
          : c >= 3
            ? 'couvert'
            : c >= 1
              ? 'eclaircies'
              : 'soleil';
const WX_L = {
  soleil: 'Ensoleillé',
  eclaircies: 'Éclaircies',
  couvert: 'Couvert',
  brouillard: 'Brouillard',
  pluie: 'Pluie',
  neige: 'Neige',
  orage: 'Orage'
};
/* Petite icône dessinée (soleil, nuage, pluie, neige, orage, brouillard) */
function wxIcon(code, sz = 40) {
  const k = wxKind(code),
    sun =
      '<g><circle cx="20" cy="18" r="8" fill="#FFC93C"/><g stroke="#FFC93C" stroke-width="2.4" stroke-linecap="round">' +
      [0, 45, 90, 135, 180, 225, 270, 315]
        .map(a => {
          const r = (a * Math.PI) / 180;
          return `<line x1="${(20 + Math.cos(r) * 11.5).toFixed(1)}" y1="${(18 + Math.sin(r) * 11.5).toFixed(1)}" x2="${(20 + Math.cos(r) * 14.5).toFixed(1)}" y2="${(18 + Math.sin(r) * 14.5).toFixed(1)}"/>`;
        })
        .join('') +
      '</g></g>',
    cloud = (x, y, f = '#E9EEF4', st = '#C9D3DE') =>
      `<g transform="translate(${x} ${y})"><path d="M8 24h20a7 7 0 0 0 0-14 9 9 0 0 0-17-2A7 7 0 0 0 8 24z" fill="${f}" stroke="${st}" stroke-width="1.2"/></g>`;
  let b = '';
  if (k === 'soleil') b = sun;
  else if (k === 'eclaircies') b = `<g transform="translate(-4 -3) scale(.8)">${sun}</g>` + cloud(4, 8, '#FFFFFF');
  else if (k === 'couvert') b = cloud(-2, 2, '#DCE3EA') + cloud(5, 7, '#EEF2F6');
  else if (k === 'brouillard')
    b =
      cloud(2, 0, '#E3E8ED') +
      '<g stroke="#AAB6C2" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="30" x2="34" y2="30"/><line x1="10" y1="35" x2="30" y2="35"/></g>';
  else if (k === 'pluie')
    b =
      cloud(2, -1, '#D5DEE8') +
      '<g stroke="#3D8BD9" stroke-width="2.4" stroke-linecap="round"><line x1="13" y1="28" x2="11" y2="34"/><line x1="20" y1="28" x2="18" y2="34"/><line x1="27" y1="28" x2="25" y2="34"/></g>';
  else if (k === 'neige')
    b =
      cloud(2, -1, '#E6ECF2') +
      '<g fill="#7FA9D6"><circle cx="12" cy="31" r="2"/><circle cx="20" cy="34" r="2"/><circle cx="28" cy="31" r="2"/></g>';
  else b = cloud(2, -1, '#C2CCD7') + '<path d="M21 25l-5 8h4l-2 6 7-9h-4l3-5z" fill="#FFB300"/>';
  return `<svg class="wxi" viewBox="0 0 40 40" width="${sz}" height="${sz}" aria-hidden="true">${b}</svg>`;
}
const DJ_L = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
/* Case de la ligne des nacelles : une ligne par réservation, pastille de la couleur de la nacelle */
function nacCellHTML(text) {
  const {s, rest} = nacParse(text),
    out = [];
  for (const n of nacNames()) {
    const a = s[n + '|am'],
      p = s[n + '|pm'],
      l = (h, x) =>
        `<span class="pnl" style="--nc:${nacColor(n)}" title="${esc(n + (h ? ' · ' + NAC_H[h] : '') + ' : ' + x.w + (x.o ? ' · ' + x.o : ''))}"><i></i>${h ? `<small>${h === 'am' ? 'matin' : 'ap.-m.'}</small> ` : ''}${esc(x.w)}</span>`;
    if (nacSame(a, p)) out.push(l('', a));
    else {
      if (a) out.push(l('am', a));
      if (p) out.push(l('pm', p));
    }
  }
  return `<span class="pnls">${out.join('')}${rest.map(r => `<span class="pnl">${esc(r)}</span>`).join('')}</span>`;
}
function planCell(who, iso, p) {
  const items = db.plan.filter(x => x.who === who && x.date === iso),
    pr = p ? presOf(p, iso) : null,
    pc = pr ? pcOf(pr.code, p) : null;
  const done = x => {
    const t = x.tacheId && get('taches', x.tacheId);
    return !!t && doneOn(t, iso);
  };
  const clash = !!pc && !pcPresent(pc) && items.length > 0,
    pf = iso < todayISO() ? planCell.pf || (planCell.pf = new Set(planPasFait().map(o => o.t.id))) : null;
  return `<div class="pc ${pc ? 'k-' + pc[1] : p && pr && !pr.code ? 'k-none' : ''} ${clash ? 'pclash' : ''} ${S.pdrop === who + '|' + iso ? 'drop' : ''}" data-act="plan-add" data-who="${esc(who)}" data-date="${iso}" ${items.length ? '' : `aria-label="${esc((p ? persName(p) : who) + ' · ' + fmtD(iso))}"`}>
    ${clash ? `<span class="pabs" title="Prévu, mais absent ce jour-là : ${esc(pc[0])}">${icon('alert')}Absent</span>` : ''}
    ${pc ? `<span class="pcode" title="${esc(pc[0])}${pr.note ? ' · ' + esc(pr.note) : ''}">${esc(pr.code)}</span>` : ''}
    ${items
      .map(x => {
        const t = x.tacheId ? get('taches', x.tacheId) : null,
          k = t ? getKks(t.kksId) : null,
          m = t ? tMet(t) : '';
        return `<button class="pit ${t ? 'task' : ''} ${m ? 'pm' : ''} ${done(x) ? 'done' : ''} ${clash ? 'clash' : ''} ${t && pf && pf.has(t.id) ? 'pnot' : ''}" ${m ? `style="--mc:var(--m-${m})"` : ''} data-act="plan-edit" data-id="${x.id}" title="${esc(t ? t.titre : x.text)}${t && pf && pf.has(t.id) ? ' · pas fait' : ''}">${!t && who === 'row:nacelle' ? nacCellHTML(x.text) : `<span>${esc(t ? t.titre : x.text)}</span>`}<span class="pfill" data-fill="${x.id}" title="Tirer pour recopier sur d’autres jours ou d’autres personnes (remplace ce qu’il y a)" aria-hidden="true"></span>${k ? `<small>${esc(k.code)}</small>` : ''}${t && x.text ? `<small>${esc(x.text)}</small>` : ''}${t ? `<span class="pdel" data-act="plan-del" data-id="${x.id}" role="button" aria-label="Retirer du planning" title="Retirer du planning">×</span>` : ''}</button>`;
      })
      .join('')}
    ${pr && pr.note ? `<span class="pnote">${esc(pr.note)}</span>` : ''}</div>`;
}
VIEWS.planning = {
  shell() {
    const mon = S.pweek || (S.pweek = planWeek());
    loadPresence(mon.slice(0, 4));
    if (isoAdd(mon, 6).slice(0, 4) !== mon.slice(0, 4)) loadPresence(isoAdd(mon, 6).slice(0, 4));
    const nd = S.pwe ? 7 : 5,
      days = Array.from({length: nd}, (_, i) => isoAdd(mon, i)),
      today = todayISO();
    const ppl = planPeople(),
      conge = planPeople.conge,
      gris = new Set(planPeople.gris.map(p => p.id)),
      me = meId(),
      P = PLANS[mon.slice(0, 4)];
    const grps = db.listes.groupes.filter(g => db.personnes.some(p => live(p) && p.actif !== false && p.groupe === g));
    const d0 = days[0],
      d1 = days[nd - 1];
    const range =
      d0.slice(5, 7) === d1.slice(5, 7)
        ? `${+d0.slice(8)} – ${+d1.slice(8)} ${MOIS[+d1.slice(5, 7) - 1]} ${d1.slice(0, 4)}`
        : `${+d0.slice(8)} ${MOIS[+d0.slice(5, 7) - 1]} – ${+d1.slice(8)} ${MOIS[+d1.slice(5, 7) - 1]} ${d1.slice(0, 4)}`;
    const mday = Math.min(S.pday ?? Math.max(0, Math.min(nd - 1, days.indexOf(today))), nd - 1);
    let rows = '',
      lastG = null,
      lastEq = null;
    // la grille : les personnes affichées, plus les cachées et les absentes grisées à la fin de leur groupe
    const rowsP = [...ppl, ...planPeople.gris].sort(
      (a, b) =>
        planGrp(a.groupe) - planGrp(b.groupe) ||
        gris.has(a.id) - gris.has(b.id) ||
        (P?.order.get(String(a.nom).toUpperCase()) ?? 999) - (P?.order.get(String(b.nom).toUpperCase()) ?? 999) ||
        coll.compare(a.nom, b.nom)
    );
    for (const p of rowsP) {
      const g = p.groupe || 'Sans groupe',
        eq = g === 'Équipe' ? EQUIPE_NO[String(p.nom).toUpperCase()] || '' : '';
      // plus de titre de groupe : le nom est rempli de la couleur de son groupe ; un filet sépare les groupes
      const g1 = g !== lastG;
      if (g1) {
        lastG = g;
        lastEq = null;
      }
      if (eq && eq !== lastEq && lastEq !== null) rows += `<tr class="peq"><th class="ppc"></th><td colspan="${nd + 1}"></td></tr>`;
      lastEq = eq || lastEq;
      const gr = gris.has(p.id);
      rows += `<tr class="${p.id === me ? 'me' : ''} ${gr ? 'pgris' : ''} ${g1 ? 'g1' : ''}"><th class="ppc">${planPrBtn(p, mon)}</th><th class="pn" style="--gc:${xlsGrp(g)}" title="${esc(persName(p))} · ${esc(g === 'Équipe' ? 'Équipes de rotation' : g)}${gr ? (conge.includes(p) ? ' · absent cette semaine' : ' · filtré') : ''}"><span class="pn-t">${esc(nomTC(persName(p)))}</span></th>${days.map(d => `<td class="${d === today ? 'today' : ''}">${planCell(p.id, d, p)}</td>`).join('')}</tr>`;
    }
    // nacelles : une seule ligne fine quand aucune n'est réservée cette semaine
    const nacVide = !db.plan.some(x => x.who === 'row:nacelle' && days.includes(x.date) && (x.tacheId || (x.text || '').trim())),
      nacLibre = `<button type="button" class="pnac0" data-act="pm-cell" data-who="row:nacelle" data-date="${days.includes(today) ? today : days[0]}">${icon('shelf')}Nacelles : toutes libres cette semaine<span>Réserver</span></button>`;
    rows += PLAN_ROWS.map(([w, t, ic], i) =>
      w === 'row:nacelle' && nacVide
        ? `<tr class="prow2 pnac ${i ? '' : 'g1'}"><th class="ppc"></th><td colspan="${nd + 1}">${nacLibre}</td></tr>`
        : `<tr class="prow2 ${i ? '' : 'g1'}"><th class="ppc"></th><th class="pn">${icon(ic)}${t}</th>${days.map(d => `<td class="${d === today ? 'today' : ''}">${planCell(w, d, null)}</td>`).join('')}</tr>`
    ).join('');
    /* Téléphone : toute la semaine en petites colonnes ; un toucher sur une case ouvre sa petite fenêtre (pm-cell) */
    const mcell = (who, d, p) => {
      const items = db.plan.filter(x => x.who === who && x.date === d),
        pr = p ? presOf(p, d) : null,
        pc = pr ? pcOf(pr.code, p) : null,
        txt = items.map(x => {
          const t = x.tacheId ? get('taches', x.tacheId) : null;
          return t ? t.titre : x.text || '';
        }),
        t1 = items[0]?.tacheId ? get('taches', items[0].tacheId) : null,
        m = t1 ? tMet(t1) : '';
      return `<button class="pmc ${pc ? 'k-' + pc[1] : ''} ${pc && !pcPresent(pc) && items.length ? 'pclash' : ''} ${d === today ? 'today' : ''} ${items.length ? 'has' : ''} ${m ? 'pm' : ''} ${S.ppick ? 'pick' : ''}" ${m ? `style="--mc:var(--m-${m})"` : ''} data-act="pm-cell" data-who="${esc(who)}" data-date="${d}" aria-label="${esc(dayLbl(d))}${txt.length ? ' : ' + esc(txt.join(', ')) : ''}">${pc ? `<span class="pcode">${esc(pr.code)}</span>` : ''}${txt.length ? `<span class="pmt">${esc(txt[0])}</span>${txt.length > 1 ? `<small>+${txt.length - 1}</small>` : ''}` : ''}</button>`;
    };
    planCell.pf = null;
    const myWk = me && getPers(me) && (niveau() < 1 ? !S.pallw : S.pmine);
    const mobile = myWk
      ? `${myWeekHTML(me, days)}<button class="btn mw-all" data-act="pallw">${icon('person')}Voir tout le monde</button>`
      : `${me && getPers(me) ? `<button class="btn mw-all" data-act="pmine">${icon('calendar')}Ma semaine</button>` : ''}<div class="pmgrid" style="--nd:${nd}">
      <div class="pmh"><span></span>${days.map((d, i) => `<span class="${d === today ? 'today' : ''}"><b>${DAYS[i]}</b><i>${+d.slice(8)}</i>${prevOf(d) ? `<em>${wxIcon(prevOf(d).code, 16)}${Math.round(prevOf(d).max)}°</em>` : ''}</span>`).join('')}</div>
      ${(() => {
        let h = '',
          lg = null;
        for (const p of rowsP) {
          const g = p.groupe || 'Sans groupe';
          const g1 = g !== lg;
          lg = g;
          h += `<div class="pmw ${p.id === me ? 'me' : ''} ${g1 ? 'g1' : ''} ${gris.has(p.id) ? 'pgris' : ''}"><span class="pn" style="--gc:${xlsGrp(g)}">${esc(nomTC(persName(p)))}</span>${days.map(d => mcell(p.id, d, p)).join('')}</div>`;
        }
        h +=
          '<div class="pmg">Général</div>' +
          PLAN_ROWS.map(([w, t]) =>
            w === 'row:nacelle' && nacVide
              ? `<div class="pmw pnac">${nacLibre}</div>`
              : `<div class="pmw"><span class="pn">${t}</span>${days.map(d => mcell(w, d, null)).join('')}</div>`
          ).join('');
        return h;
      })()}</div>`;
    loadPrev(); // météo de la semaine, dans les titres des jours
    return `<header class="page-head"><h1>Planning</h1><div class="tools">
        ${planVueChips()}<div class="pweek"><button class="btn icon-only" data-act="pweek" data-n="-7" aria-label="Semaine précédente">${icon('chev')}</button>${mon !== planWeek() ? `<button class="pw-l pw-back" data-act="pweek" data-n="0" title="Revenir à la semaine prochaine">` : '<div class="pw-l">'}<b>Semaine ${isoWeek(mon)}</b><span>${range}</span>${mon !== planWeek() ? '</button>' : '</div>'}<button class="btn icon-only" data-act="pweek" data-n="7" aria-label="Semaine suivante">${icon('chev')}</button></div>
        <button class="btn side-tg ${S.pside ? 'on' : ''}" data-act="plan-side" title="Liste des travaux à glisser dans le planning">${icon('list')}Listes de travaux${(() => {
          const n = planSideCount(days, ppl);
          return n ? ` <span class="badge">${n}</span>` : '';
        })()}</button>
        <button class="btn primary" data-act="plan-print" data-f="a3" title="Imprimer la semaine sur une feuille A3 paysage">${icon('printer')}Imprimer A3</button></div></header>
      ${P && !P.loading && !P.byNom.size ? '<p class="hint ptip">Présences indisponibles (Planning Tridel non joignable)</p>' : ''}
      ${(() => {
        const l = planClashes(days[0], days[nd - 1]);
        return l.length
          ? `<div class="pclash-bar" role="alert">${icon('alert')}<div><b>${nbs(l.length, 'chose prévue', 'choses prévues')} pour une personne absente</b><span>${l
              .slice(0, 6)
              .map(clashTxt)
              .join('<br>')}${l.length > 6 ? `<br>et ${nbs(l.length - 6, 'autre', 'autres')}` : ''}</span></div></div>`
          : '';
      })()}
      <div class="pwrap ${S.pside ? '' : 'noside'}"><div class="wkgrid-wrap"><table class="wkgrid"><thead><tr><th class="ppc"></th><th></th>${days.map((d, i) => `<th class="${d === today ? 'today' : ''}"><span class="pth"><span class="pth-d">${DAYN[i]}<small>${+d.slice(8)}.${d.slice(5, 7)}</small></span>${prevOf(d) ? `<span class="pth-wx" title="${prevOf(d).t ? 'Tendance, moins sûre · ' : ''}${esc(WX_L[wxKind(prevOf(d).code)])}${wxPct(prevOf(d)) && ` · pluie ${wxPct(prevOf(d))}`}${prevOf(d).wind != null ? ` · vent ${Math.round(prevOf(d).wind)} km/h` : ''}"${prevOf(d).t ? ' data-t="1"' : ''}>${wxIcon(prevOf(d).code, 26)}<span class="pth-t"><span><b>${Math.round(prevOf(d).max)}°</b> ${Math.round(prevOf(d).min)}°</span>${wxPct(prevOf(d)) && `<small>${wxPct(prevOf(d))}</small>`}</span></span>` : ''}</span></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>${S.pside ? planSideHTML(days, ppl) : ''}</div>
      <div class="pmobile">${mobile}</div>`;
  },
  list: () => '',
  detail: () => ''
};
/* Les quatre métiers qui reviennent le plus : même nom et même couleur dans « À planifier » et dans la grille */
/* Métiers : [clé, nom du groupe, reconnaissance du nom de groupe, nom du genre de travail].
   Serrurerie et peinture (listes de travaux de Thomas, décembre 2026) : genres de travail sans groupe de personnes. */
const METIERS = [
  ['elec', 'Électricien', /^elec/, 'Électricité'],
  ['auto', 'Automaticien', /^auto/, 'Automatisme'],
  ['meca', 'Mécanicien', /^meca/, 'Mécanique'],
  ['serr', 'Serrurerie', /^serr/, 'Serrurerie'],
  ['pein', 'Peinture', /^pein/, 'Peinture'],
  ['intend', 'Intendance', /^intend/, 'Intendance'],
  ['chauf', 'Chauffeur-grutier', /^chauf|grut/, 'Chauffeur-grutier'],
  ['cadre', 'Cadres', /^cadre/, 'Cadres']
];
const T_METS = ['elec', 'auto', 'meca', 'serr', 'pein', 'intend']; // genres proposés pour un travail
const metLbl = k => (METIERS.find(m => m[0] === k) || [])[3] || '';
const metOf = g => (METIERS.find(m => m[2].test(norm(g || ''))) || [''])[0];
// métier d'un travail : celui choisi sur le travail, sinon celui du groupe (ou de la personne) à qui il est donné
const tMet = t => t.met || metOf(t.assign?.type === 'personne' ? getPers(t.assign.v)?.groupe : t.assign?.v);
const mdot = k => (k ? `<i class="mdot m-${k}" aria-hidden="true"></i>` : '');
/* Quand ? par rapport à la semaine affichée */
const pKey = (t, start, end) =>
  !t.prochaine ? 'asap' : daysTo(t.prochaine) < -365 ? 'vieux' : t.prochaine < start ? 'retard' : t.prochaine <= end ? 'semaine' : 'plus';
const P_URG = ['retard', 'semaine', 'asap'];
/* Prévu au planning ces 10 derniers jours, pas fait, pas replanifié : « Pas fait, à replanifier » */
function planPasFait(who) {
  const today = todayISO(),
    d0 = isoAdd(today, -10),
    out = [],
    seen = new Set();
  const l = db.plan
    .filter(x => x.tacheId && x.date < today && x.date >= d0 && (!who || x.who === who))
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const x of l) {
    const t = get('taches', x.tacheId);
    if (!t || !live(t) || t.actif === false || seen.has(t.id)) continue;
    seen.add(t.id);
    if (db.plan.some(y => y.tacheId === t.id && y.date >= today)) continue;
    if (db.interventions.some(i => i.tacheId === t.id && live(i) && i.date >= x.date) || (t.faits || []).some(f => f.date >= x.date))
      continue;
    out.push({x, t});
  }
  return out;
}
const pfDay = iso =>
  daysTo(iso) === -1 ? 'hier' : `${DAYN[(new Date(iso + 'T12:00:00').getDay() + 6) % 7].toLowerCase()} ${+iso.slice(8)}`;
/* Ma journée : ce qui était prévu et n'a pas été fait */
function pasFaitHTML(me) {
  const l = me ? planPasFait(me).slice(0, 3) : [];
  return l.length
    ? `<div class="pasfait">${l.map(({x, t}) => `<div class="pf-r">${icon('alert')}<span class="pf-t">Pas fait ${pfDay(x.date)} : <b>${esc(t.titre)}</b></span><span class="pf-b"><button class="btn small" data-act="pf-move" data-id="${x.id}">Demain</button><button class="btn small primary" data-act="pf-done" data-id="${x.id}">${icon('check')}C’est fait</button></span></div>`).join('')}</div>`
    : '';
}
/* Le prochain jour ouvrable après aujourd'hui */
const nextWorkday = () => {
  let d = isoAdd(todayISO(), 1);
  while ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) d = isoAdd(d, 1);
  return d;
};
/* Téléphone, technicien : « Ma semaine » en liste (la grille reste pour les responsables, ou sur demande) */
function myWeekHTML(me, days) {
  const p = getPers(me),
    today = todayISO();
  return `<div class="mywk">${days
    .map(d => {
      const items = db.plan.filter(x => x.who === me && x.date === d),
        c = p ? presOf(p, d)?.code : '',
        pc = pcOf(c, p);
      return `<section class="mw-d ${d === today ? 'today' : ''} ${d < today ? 'past' : ''}"><h3>${DAYN[days.indexOf(d)] || dayLbl(d)} <span>${+d.slice(8)}.${d.slice(5, 7)}</span>${pc ? `<em class="pcode k-${pc[1]}">${esc(pc[0])}</em>` : ''}</h3>${
        items.length
          ? items
              .map(x => {
                const t = x.tacheId ? get('taches', x.tacheId) : null,
                  k = t ? getKks(t.kksId) : null,
                  ok = t && doneOn(t, d);
                return t
                  ? `<div class="mw-it ${ok ? 'done' : ''}"><button class="mw-l" data-act="goto" data-view="taches" data-id="${t.id}"><b>${mdot(tMet(t))}${esc(t.titre)}</b>${k || x.text ? `<small>${k ? machLbl(k) : ''}${k && x.text ? ' · ' : ''}${esc(x.text || '')}</small>` : ''}</button>${ok ? `<span class="chip ok">Fait</span>` : `<button class="tick" data-act="plan-done" data-id="${x.id}" aria-label="C’est fait : ${esc(t.titre)}">${icon('check')}</button>`}</div>`
                  : `<div class="mw-it"><button class="mw-l" data-act="plan-edit" data-id="${x.id}"><b>${esc(x.text)}</b></button></div>`;
              })
              .join('')
          : `<p class="mw-none">${pc ? '' : 'Rien de noté'}</p>`
      }</section>`;
    })
    .join('')}</div>`;
}
/* Travaux pas encore placés cette semaine, pour les personnes affichées, à glisser dans une case */
function planSideTasks(days, ppl) {
  const end = days[days.length - 1],
    start = days[0],
    q = norm(S.q.planside || '');
  const whoKeys = ppl.map(p => 'p:' + p.id),
    pf = new Set(planPasFait().map(o => o.t.id)),
    planned = new Set(db.plan.filter(x => x.tacheId && x.date >= start && x.date <= end && !pf.has(x.tacheId)).map(x => x.tacheId));
  let ts = db.taches.filter(t => live(t) && t.actif !== false && !planned.has(t.id) && (!t.assign?.v || whoKeys.some(k => forWho(t, k))));
  if (q) ts = ts.filter(t => norm(`${t.titre} ${getKks(t.kksId)?.code || ''} ${assignLabel(t.assign)}`).includes(q));
  return ts;
}
/* Panneau « À planifier » = seulement les listes de travaux des collègues (fichiers Excel repris, clé src « xl: »), demande de Thomas,
   décembre 2026 : une section par liste (métier), travaux en entier, priorité haute d'abord, puis les plus anciens. */
/* Une ligne d'une liste de travaux (fichier Excel repris ou ligne ajoutée dans Travaux › Listes) ; passée dans la GMAO = gmao:1 */
const isListe = t => /^xl:/.test(t.src || '') && !t.gmao;
const planListTasks = (days, ppl) => planSideTasks(days, ppl).filter(isListe);
const planSideCount = (days, ppl) => planListTasks(days, ppl).length;
const lsKey = t => t.met || 'x:' + (t.src || '').slice(3).split('|')[0];
const lsName = k => (k.startsWith('x:') ? k.slice(2).replace(/^./, c => c.toUpperCase()) : metLbl(k)) || 'Autres';
function planSideHTML(days, ppl) {
  const ts = planListTasks(days, ppl),
    pfs = new Set(planPasFait().map(o => o.t.id)),
    groups = new Map();
  const ord = t => (prioOf(t) === 'haute' ? 0 : 1);
  ts.sort((a, b) => ord(a) - ord(b) || (a.ajout || '9').localeCompare(b.ajout || '9') || a.titre.localeCompare(b.titre));
  const pf = ts.filter(t => pfs.has(t.id));
  for (const t of ts) if (!pfs.has(t.id)) (groups.get(lsKey(t)) || groups.set(lsKey(t), []).get(lsKey(t))).push(t);
  const keys = [...groups.keys()].sort((a, b) => (T_METS.indexOf(a) + 1 || 99) - (T_METS.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const card = t => {
    const hi = prioOf(t) === 'haute';
    return `<div class="ps-t ${hi ? 'hi' : ''} ${S.ppick === t.id ? 'picked' : ''}" draggable="false" data-tid="${t.id}" data-act="plan-pick" data-id="${t.id}" tabindex="0" title="${esc(t.description || 'Glissez dans une case, ou cliquez puis cliquez la case')}"><span class="t">${esc(t.titre)}</span>${hi || t.lieu || t.ajout ? `<small>${hi ? '<span class="chip prio bad">Urgent</span>' : ''}${t.lieu ? `<span class="lieu">${esc(t.lieu)}</span>` : ''}${t.ajout ? `<span class="when">noté le ${fmtD(t.ajout)}</span>` : ''}</small>` : ''}</div>`;
  };
  const block = (k, title, l, dot) =>
    `<details class="ps-g" data-k="${esc(k)}" ${(S.psOpen || {})[k] === false ? '' : 'open'}><summary><span>${dot}${esc(title)}</span><b>${l.length}</b></summary>${l.map(card).join('')}</details>`;
  const pk = S.ppick && get('taches', S.ppick);
  const body =
    (pf.length ? block('pf', 'Pas fait, à replanifier', pf, '') : '') +
    keys.map(k => block(k, lsName(k), groups.get(k), mdot(k.startsWith('x:') ? '' : k))).join('');
  return `<aside class="pside"><div class="ps-h"><div class="ps-top"><b>Listes de travaux</b><button class="icon-btn" data-act="plan-side" aria-label="Fermer la liste" title="Fermer">×</button></div>
      <input type="search" data-search="planside" data-pside="1" placeholder="Chercher un travail…" value="${esc(S.q.planside || '')}" aria-label="Chercher dans les listes de travaux"></div>
    ${pk ? `<div class="ps-pick">${icon('calendar')}<span>Cliquez la case où placer <b>${esc(pk.titre)}</b></span><button class="link" data-act="plan-pick" data-id="${pk.id}">Annuler</button></div>` : ''}
    <div class="ps-l">${ts.length ? body : `<p class="empty-line" style="padding:12px">${S.q.planside ? 'Rien trouvé.' : 'Tout est au planning.'}</p>`}<p class="ps-hint">Glissez un travail dans une case</p></div></aside>`;
}
// une liste repliée le reste (sinon chaque mise à jour de la page la rouvrait)
document.addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (d.matches?.('.pside details.ps-g[data-k]')) S.psOpen = {...(S.psOpen || {}), [d.dataset.k]: d.open};
  },
  true
);
function planSuggest(tid) {
  $$('.wkgrid .pc.sug').forEach(x => x.classList.remove('sug'));
  const t = tid && get('taches', tid);
  if (!t) return;
  $$('.wkgrid .pc[data-who]').forEach(c => {
    if (getPers(c.dataset.who) && forWho(t, 'p:' + c.dataset.who)) c.classList.add('sug');
  });
}
function placeTask(tid, who, date) {
  const t = get('taches', tid);
  if (!t) return;
  const p = getPers(who),
    pr = p ? presOf(p, date) : null,
    abs = pr && PCODE[pr.code]?.[1] === 'abs';
  S.ppick = null;
  tx(() => {
    db.plan.push({id: uid(), date, who, tacheId: t.id, text: ''});
  });
  render();
  const cell = $(`.wkgrid .pc[data-who="${CSS.escape(who)}"][data-date="${date}"]`);
  if (cell) {
    cell.classList.add('flash', 'm-' + (tMet(t) || 'none'));
    setTimeout(() => cell.classList.remove('flash'), 600);
  }
  toast(
    `${t.titre} → ${p ? persName(p) : PLAN_ROWS.find(r => r[0] === who)?.[1] || ''}, ${dayLbl(date)}${abs ? ` · attention : absent (${pr.code})` : ''}`,
    abs ? 'bad' : '',
    true
  );
}
/* Poignée de recopie, comme dans Excel (Thomas, décembre 2026) : tirée à droite ou à gauche = les jours ; tirée en haut ou en bas =
   toutes les personnes jusqu'à la case visée. Un seul sens à la fois (le plus grand), comme Excel. Ce qui était dans les cases visées
   est REMPLACÉ (jamais mélangé) ; elles sont montrées en orange pendant le geste, et « Annuler » remet tout. En descendant, une personne
   absente ce jour-là est sautée. Nacelles : seulement sur les jours, et ajouté (une réservation n'en efface pas une autre). */
function planFillCells(x, who, date, px = 0, py = 0) {
  const nac = w => w === 'row:nacelle',
    rows = [...new Set($$('.wkgrid tbody .pc[data-who]').map(c => c.dataset.who))],
    i0 = rows.indexOf(x.who),
    i1 = rows.indexOf(who),
    dd = planSpan(x.date, date).length - 1,
    dw = Math.abs(i1 - i0);
  if (i0 < 0 || i1 < 0 || nac(x.who) || dd > dw || !dw || (dd === dw && Math.abs(px) > Math.abs(py)))
    return planSpan(x.date, date)
      .filter(d => d !== x.date)
      .map(d => ({w: x.who, d}));
  return rows
    .slice(Math.min(i0, i1), Math.max(i0, i1) + 1)
    .filter(w => {
      if (w === x.who || nac(w)) return false;
      const p = getPers(w),
        c = p ? presOf(p, x.date)?.code : '';
      return w === who || !(c && PCODE[c]?.[1] === 'abs');
    })
    .map(w => ({w, d: x.date}));
}
/* Écrit x dans ces cases à la place de ce qu'il y avait. Renvoie {n: cases remplies, rep: cases dont le contenu a été remplacé} */
function planFill(x, cells) {
  if (x.who === 'row:nacelle') {
    const jours = cells.map(c => c.d);
    return {n: planCopyTo(x, [x.who], jours), rep: 0};
  }
  let n = 0,
    rep = 0;
  for (const {w, d} of cells) {
    const old = db.plan.filter(y => y.who === w && y.date === d);
    if (old.length === 1 && (old[0].tacheId || '') === (x.tacheId || '') && (old[0].text || '') === (x.text || '')) continue;
    // l'ancienne fiche est retirée (et non réécrite) : l'historique garde ce qui était écrit
    if (old.length) {
      const ids = new Set(old.map(y => y.id));
      db.plan = db.plan.filter(y => !ids.has(y.id));
      rep++;
    }
    db.plan.push({id: uid(), who: w, date: d, ...(x.tacheId ? {tacheId: x.tacheId} : {}), text: x.text || ''});
    n++;
  }
  return {n, rep};
}
document.addEventListener('pointerdown', e => {
  const h = e.target.closest?.('[data-fill]');
  if (!h || S.view !== 'planning') return;
  const x = db.plan.find(y => y.id === h.dataset.fill);
  if (!x) return;
  e.preventDefault();
  e.stopPropagation();
  document.body.classList.add('filling');
  let tgt = null,
    raf = 0,
    X = e.clientX,
    Y = e.clientY;
  const cells = () => (tgt ? planFillCells(x, tgt.w, tgt.d, X - e.clientX, Y - e.clientY) : []);
  const unmark = () => $$('.pc.fillon, .pc.fillrep').forEach(z => z.classList.remove('fillon', 'fillrep'));
  const over = () => {
    const c0 = document.elementFromPoint(X, Y)?.closest('.wkgrid .pc[data-who][data-date]');
    if (!c0) return;
    tgt = {w: c0.dataset.who, d: c0.dataset.date};
    unmark();
    for (const {w, d} of cells()) {
      const c = document.querySelector(`.wkgrid .pc[data-who="${CSS.escape(w)}"][data-date="${d}"]`);
      c?.classList.add('fillon');
      if (c?.querySelector('.pit') && w !== 'row:nacelle') c.classList.add('fillrep');
    }
  };
  const move = ev => {
    X = ev.clientX;
    Y = ev.clientY;
    over();
  };
  // près du haut ou du bas, la grille défile toute seule
  const tick = () => {
    const g = $('.wkgrid-wrap'),
      own = g && g.scrollHeight > g.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(g).overflowY),
      r = own ? g.getBoundingClientRect() : {top: 0, bottom: innerHeight},
      top = Math.max(0, r.top) + 60,
      bot = Math.min(innerHeight, r.bottom) - 40,
      v = Y < top ? -Math.min(14, (top - Y) / 3) : Y > bot ? Math.min(14, (Y - bot) / 3) : 0;
    if (v && tgt) {
      own ? g.scrollBy(0, v) : scrollBy(0, v);
      over();
    }
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', stop);
    removeEventListener('keydown', echap, true);
    cancelAnimationFrame(raf);
    document.body.classList.remove('filling');
    unmark();
  };
  const echap = ev => {
    if (ev.key !== 'Escape') return;
    ev.stopPropagation();
    stop();
  };
  const up = () => {
    const cs = cells(),
      cur = db.plan.find(y => y.id === x.id) || x;
    stop();
    if (!cs.length) return;
    let r = {n: 0, rep: 0};
    tx(() => (r = planFill(cur, cs)));
    render();
    const rep = r.rep ? `, dont ${nbs(r.rep, 'remplacée', 'remplacées')}` : '';
    toast(r.n ? nbs(r.n, 'case remplie', 'cases remplies') + rep : 'Déjà au planning', '', !!r.n);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', stop);
  addEventListener('keydown', echap, true);
  raf = requestAnimationFrame(tick);
});
document.addEventListener(
  'click',
  e => {
    if (e.target.closest?.('[data-fill]')) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true
);
/* Glisser un travail du panneau « À planifier » dans une case : souris = glisser ; doigt = appui long (0,25 s) puis glisser.
   Un aperçu suit le pointeur, la case visée s'éclaire, la page défile toute seule près des bords ; Échap ou geste
   interrompu = rien n'est placé. Un simple clic garde « cliquer puis cliquer la case ». */
(() => {
  let D = null;
  const cellAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('.wkgrid .pc[data-who][data-date]') || null;
  const clean = () => {
    if (!D) return;
    clearTimeout(D.lt);
    cancelAnimationFrame(D.raf);
    D.ghost?.remove();
    D.t.classList.remove('drag');
    $$('.pc.drop').forEach(x => x.classList.remove('drop'));
    document.body.classList.remove('dragging-t');
    if (!S.ppick) {
      document.body.classList.remove('placing');
      planSuggest(null);
    }
    D = null;
  };
  const begin = () => {
    D.on = true;
    const r = D.t.getBoundingClientRect();
    D.dx = D.x - r.left;
    D.dy = D.y - r.top;
    D.ghost = document.body.appendChild(D.t.cloneNode(true));
    D.ghost.className = 'ps-t ps-ghost';
    D.ghost.style.width = r.width + 'px';
    D.t.classList.add('drag');
    document.body.classList.add('placing', 'dragging-t');
    planSuggest(D.tid);
    navigator.vibrate?.(8);
    follow();
    // la page défile toute seule quand le pointeur approche du bord
    const tick = () => {
      if (!D?.on) return;
      const e = 60,
        vy = D.y < e ? -(e - D.y) / 3 : D.y > innerHeight - e ? (D.y - innerHeight + e) / 3 : 0;
      if (vy) {
        scrollBy(0, vy);
        over();
      }
      D.raf = requestAnimationFrame(tick);
    };
    D.raf = requestAnimationFrame(tick);
  };
  const follow = () => {
    D.ghost.style.transform = `translate(${D.x - D.dx}px, ${D.y - D.dy}px) rotate(-1.5deg)`;
    over();
  };
  const over = () => {
    const c = cellAt(D.x, D.y);
    if (c === D.c) return;
    D.c?.classList.remove('drop');
    D.c = c;
    c?.classList.add('drop');
  };
  document.addEventListener('pointerdown', e => {
    const t = e.target.closest?.('.ps-t[data-tid]');
    if (!t || e.button > 0 || S.view !== 'planning') return;
    clean();
    D = {
      t,
      tid: t.dataset.tid,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      touch: e.pointerType !== 'mouse',
      on: false
    };
    if (D.touch) D.lt = setTimeout(() => D && !D.on && begin(), 250);
  });
  addEventListener('pointermove', e => {
    if (!D || e.pointerId !== D.id) return;
    D.x = e.clientX;
    D.y = e.clientY;
    if (!D.on) {
      const far = Math.hypot(D.x - D.x0, D.y - D.y0) > (D.touch ? 10 : 5);
      if (far && D.touch) return clean(); // le doigt a bougé avant l'appui long : on fait défiler la page
      if (far) begin();
      return;
    }
    follow();
  });
  // au doigt, une fois le glisser commencé, la page ne défile plus sous le doigt
  document.addEventListener(
    'touchmove',
    e => {
      if (D?.on) e.preventDefault();
    },
    {passive: false}
  );
  addEventListener('pointerup', e => {
    if (!D || e.pointerId !== D.id) return;
    if (!D.on) return clean();
    const c = cellAt(e.clientX, e.clientY),
      tid = D.tid;
    // le clic qui suit le lâcher ne doit pas « choisir » le travail
    const eat = ev => (ev.stopPropagation(), ev.preventDefault());
    addEventListener('click', eat, {capture: true, once: true});
    setTimeout(() => removeEventListener('click', eat, {capture: true}), 350);
    clean();
    if (c) placeTask(tid, c.dataset.who, c.dataset.date);
  });
  addEventListener('pointercancel', e => {
    if (D && e.pointerId === D.id && !D.on) clean();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && D?.on) clean();
  });
  addEventListener('blur', clean);
})();
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.ppick && S.view === 'planning') {
    S.ppick = null;
    document.body.classList.remove('placing');
    render();
  }
});
/* Saisie directe dans la case (grand écran) : on tape, Entrée valide, Tab passe au jour suivant */
const PLAN_TYPE = () => matchMedia('(min-width: 761px)').matches;
function planInline(pc, who, date, item, pit) {
  // nacelles : toujours la fenêtre des nacelles (choisir la nacelle), jamais du texte tapé dans la case
  if (who === 'row:nacelle' && !item?.tacheId) return nacelleDialog(date, item);
  const prev = $('.pinl');
  if (prev) {
    const ch = prev._commit ? prev._commit() : (prev.remove(), false);
    if (ch) {
      render();
      pc = $(`.wkgrid .pc[data-who="${CSS.escape(who)}"][data-date="${date}"]`);
      pit = item && pc ? pc.querySelector(`.pit[data-id="${item.id}"]`) : null;
    }
  }
  if (!pc) return;
  const p = getPers(who),
    pr = p ? presOf(p, date) : null,
    pc2 = pr && pr.code ? PCODE[pr.code] : null,
    abs = pc2 && pc2[1] === 'abs';
  const box = document.createElement('div');
  box.className = 'pinl';
  box.innerHTML = `${abs ? `<span class="pinl-w">${icon('out')}Absent : ${esc(pc2[0])}</span>` : ''}<textarea rows="2" placeholder="Travail à faire…" aria-label="Travail à faire">${esc(item?.text || '')}</textarea><button type="button" class="pinl-more" data-more title="Lier une tâche, plusieurs jours, plusieurs personnes" aria-label="Plus d’options">⋯</button>`;
  if (pit) {
    pit.classList.add('editing');
    pit.after(box);
  } else pc.append(box);
  const ta = box.querySelector('textarea'),
    fit = () => {
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 'px';
    };
  ta.addEventListener('input', fit);
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  requestAnimationFrame(fit);
  /* Enregistrement au fur et à mesure : chaque pause de frappe enregistre le texte (rien ne se perd si on ferme la page) */
  const orig = item ? item.text || '' : '';
  let done = false,
    curId = item ? item.id : null,
    dirty = false,
    timer = null;
  const persist = text => {
    const cur = curId && db.plan.find(x => x.id === curId);
    if (cur) {
      if (!text || text === (cur.text || '')) return;
      tx(() => {
        cur.text = text;
      });
      dirty = true;
      return;
    }
    if (!text) return;
    const id = uid();
    tx(() => {
      db.plan.push({id, date, who, text});
    });
    curId = id;
    dirty = true;
  };
  ta.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!done)
        try {
          persist(ta.value.trim());
        } catch (e) {}
    }, 700);
  });
  /* Page fermée en pleine frappe : le texte est enregistré tout de suite (pendNow, 3-coeur) */
  box._flush = () => {
    clearTimeout(timer);
    if (!done)
      try {
        persist(ta.value.trim());
      } catch (e) {}
  };
  const save = () => {
    if (done) return false;
    done = true;
    clearTimeout(timer);
    const text = ta.value.trim(),
      cur = curId && db.plan.find(x => x.id === curId);
    if (cur && !text) {
      tx(() => {
        db.plan = db.plan.filter(x => x.id !== curId);
      });
      toast('Retiré du planning', '', true);
      return true;
    }
    persist(text);
    return dirty;
  };
  box._flush = () => {
    clearTimeout(timer);
    if (!done)
      try {
        persist(ta.value.trim());
      } catch (e) {}
  };
  box._commit = () => {
    const ch = save();
    box.remove();
    pit?.classList.remove('editing');
    return ch;
  };
  const next = n => {
    const nd = S.pwe ? 7 : 5,
      mon = S.pweek,
      i = Math.round((new Date(date + 'T12:00:00') - new Date(mon + 'T12:00:00')) / 864e5) + n;
    if (i < 0 || i >= nd) return;
    const c = $(`.wkgrid .pc[data-who="${CSS.escape(who)}"][data-date="${isoAdd(mon, i)}"]`);
    if (c) planInline(c, who, isoAdd(mon, i), null);
  };
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      save();
      render();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      done = true;
      clearTimeout(timer);
      if (dirty)
        tx(() => {
          if (item) {
            const c = db.plan.find(x => x.id === curId);
            if (c) c.text = orig;
          } else db.plan = db.plan.filter(x => x.id !== curId);
        });
      render();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const ch = save();
      if (ch) render();
      else {
        box.remove();
        pit?.classList.remove('editing');
      }
      next(e.shiftKey ? -1 : 1);
    }
  });
  ta.addEventListener('blur', () =>
    setTimeout(() => {
      if (done || !box.isConnected) return;
      if (box.contains(document.activeElement)) return;
      const ch = save();
      if (ch) render();
      else {
        box.remove();
        pit?.classList.remove('editing');
      }
    }, 120)
  );
  const more = box.querySelector('[data-more]');
  more.addEventListener('mousedown', e => e.preventDefault());
  more.addEventListener('click', () => {
    done = true;
    const t = ta.value.trim();
    box.remove();
    pit?.classList.remove('editing');
    planDialog(who, date, item, t);
  });
}
window.addEventListener('pagehide', () => {
  const b = document.querySelector('.pinl');
  if (b && b._flush) {
    b._flush();
    try {
      CLOUD.push();
    } catch (e) {}
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    const b = document.querySelector('.pinl');
    if (b && b._flush) b._flush();
  }
});
/* Texte libre d'une case (un seul par case ; s'il y en a plusieurs, ils sont fusionnés) */
function planTextItem(who, date) {
  const l = db.plan.filter(x => x.who === who && x.date === date && !x.tacheId);
  if (!l.length) return null;
  if (l.length > 1) {
    tx(() => {
      l[0].text = l
        .map(x => x.text)
        .filter(Boolean)
        .join('\n');
      const rm = new Set(l.slice(1).map(x => x.id));
      db.plan = db.plan.filter(x => !rm.has(x.id));
    });
    render();
  }
  return db.plan.find(x => x.id === l[0].id);
}
/* Création d'un compte TriFlow (cadres) : passe par la fonction Supabase « creer-utilisateur » (outils/supabase-fonction) */
function genPass() {
  const c = 'bcdfghjkmnprstvz',
    v = 'aeiou',
    r = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  let w = '';
  for (let i = 0; i < 4; i++) w += c[r(c.length)] + v[r(v.length)];
  return w[0].toUpperCase() + w.slice(1) + '-' + String(r(90) + 10) + String(r(90) + 10);
}
function accessDialog() {
  const dom = (CLOUD.user?.email || '').split('@')[1] || 'tridelsa.ch',
    ppl = db.personnes.filter(p => live(p) && p.actif !== false).sort(persSort);
  const taken = new Set(Object.keys(db.reglages.moi || {}));
  dialog({
    title: 'Créer un accès à TriFlow',
    saveLabel: 'Créer le compte',
    body: `<p class="hint">Le compte est créé directement, sans e-mail de confirmation. Transmettez ensuite l’adresse et le mot de passe au collègue.</p>
      <label>Pour qui ? <span class="muted">(facultatif : propose l’adresse)</span><select name="p"><option value="">—</option>${ppl.map(p => `<option value="${p.id}">${esc(persName(p))}${p.groupe ? ' · ' + esc(p.groupe) : ''}</option>`).join('')}</select></label>
      <label>Adresse e-mail<input type="email" name="email" placeholder="prenom.nom@${esc(dom)}" autocomplete="off" required></label>
      <label>Mot de passe<span class="pw-row"><input name="pw" value="${genPass()}" autocomplete="off" spellcheck="false"><button type="button" class="btn small" data-regen>Autre</button></span></label>
      <p class="hint">Pour que TriFlow reconnaisse la personne, son nom de famille doit figurer dans l’adresse (prenom.<b>nom</b>@…).</p>`,
    onOpen(f, d) {
      f.elements.p.onchange = () => {
        const p = getPers(f.elements.p.value);
        if (p) f.elements.email.value = `${p.prenom ? letters(p.prenom) + '.' : ''}${letters(p.nom)}@${dom}`;
      };
      $('[data-regen]', d).onclick = () => {
        f.elements.pw.value = genPass();
      };
    },
    async onSave(f) {
      const email = val(f, 'email').toLowerCase(),
        password = val(f, 'pw');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Adresse e-mail invalide.');
      if (password.length < 10) throw new Error('Mot de passe trop court (10 caractères minimum).');
      const {data, error} = await CLOUD.sb.functions.invoke('creer-utilisateur', {body: {email, password}});
      if (error) {
        let m = '';
        try {
          m = (await error.context?.json())?.erreur || '';
        } catch (e) {}
        throw new Error(
          m ||
            (/not found|404|Failed to send/i.test(error.message || '')
              ? 'La fonction « creer-utilisateur » n’est pas encore installée dans Supabase (voir le README, §2).'
              : error.message)
        );
      }
      if (data && data.erreur) throw new Error(data.erreur);
      const site = location.origin + location.pathname,
        msg = `Ton accès à TriFlow :\n${site}\nAdresse : ${email}\nMot de passe : ${password}`;
      setTimeout(
        () =>
          dialog({
            title: 'Compte créé',
            saveLabel: 'Fermer',
            info: true,
            body: `<p>Transmettez ces informations au collègue :</p><pre class="acc-msg">${esc(msg)}</pre><button type="button" class="btn small" data-copy>Copier le message</button>`,
            onOpen(ff, dd) {
              $('[data-copy]', dd).onclick = async () => {
                try {
                  await navigator.clipboard.writeText(msg);
                  toast('Message copié');
                } catch (e) {
                  toast('Copie impossible : sélectionnez le texte.', 'bad');
                }
              };
            },
            onSave() {}
          }),
        50
      );
    }
  });
}
/* Recherche des pièces par emplacement : on descend Local › allée › étagère… et on voit combien de pièces il y a à chaque niveau */
function locIndex() {
  if (locIndex.c && locIndex.c.rev === REV && locIndex.c.db === db) return locIndex.c;
  const live2 = db.lieux.filter(liveLieu),
    codes = new Map(live2.map(l => [l.id, lieuCode(l)]));
  const per = new Map();
  for (const p of db.pieces)
    if (live(p))
      for (const x of p.stock) {
        const c = codes.get(x.lieuId);
        if (!c) continue;
        if (!per.has(c)) per.set(c, new Set());
        per.get(c).add(p.id);
      }
  const allCodes = [...new Set(codes.values())];
  const under = pre => {
    const set = new Set();
    for (const [c, ids] of per) if (!pre || c === pre || c.startsWith(pre + ' / ')) ids.forEach(i => set.add(i));
    return set.size;
  };
  const salleName = code => {
    const sa = db.salles.find(x => salleCode(x) === code);
    return sa && sa.nom && sa.nom !== code ? sa.nom : '';
  };
  const kids = pre => {
    const m = new Map();
    for (const c of allCodes) {
      if (pre && !(c === pre || c.startsWith(pre + ' / '))) continue;
      const rest = pre ? c.slice(pre.length + 3) : c;
      if (!rest) continue;
      const seg = rest.split(' / ')[0];
      const k = pre ? pre + ' / ' + seg : seg;
      if (!m.has(k)) m.set(k, seg);
    }
    return [...m].sort((a, b) => coll.compare(a[1], b[1]));
  };
  return (locIndex.c = {rev: REV, db, under, kids, salleName, all: allCodes});
}
/* Copier un élément du planning (travail ou texte) vers d'autres cases : personne × jours.
   Un même travail n'est jamais mis deux fois dans une case ; un texte rejoint le texte déjà présent. Renvoie le nombre de cases remplies. */
function planCopyTo(x, whos, dates, skip) {
  let n = 0;
  for (const w of whos)
    for (const d of dates) {
      if ((w === x.who && d === x.date) || skip?.(w, d)) continue;
      if (x.tacheId) {
        if (db.plan.some(y => y.who === w && y.date === d && y.tacheId === x.tacheId)) continue;
        db.plan.push({id: uid(), who: w, date: d, tacheId: x.tacheId, text: x.text || ''});
      } else {
        const y = db.plan.find(z => z.who === w && z.date === d && !z.tacheId);
        if (y) {
          if ((y.text || '').split(' · ').includes(x.text)) continue;
          y.text = [y.text, x.text].filter(Boolean).join(' · ');
        } else db.plan.push({id: uid(), who: w, date: d, text: x.text || ''});
      }
      n++;
    }
  return n;
}
/* Répéter chaque semaine (demande de Thomas, décembre 2026 : « remplir toutes les semaines ») :
   les mêmes jours, les semaines suivantes. Une personne absente ce jour-là (congé, vacances…) est sautée. */
const PLAN_REP = [
  ['', 'Non'],
  ['4', '4 semaines'],
  ['13', '3 mois'],
  ['an', 'Jusqu’à fin d’année']
];
function planRepeat(dates, rep) {
  const end = rep === 'an' ? dates[0].slice(0, 4) + '-12-31' : rep ? isoAdd(dates[0], 7 * +rep - 1) : dates[0];
  const all = new Set(dates);
  if (rep) for (const d of dates) for (let k = 1; isoAdd(d, 7 * k) <= end; k++) all.add(isoAdd(d, 7 * k));
  const extra = new Set([...all].filter(d => !dates.includes(d)));
  const skip = (w, d) => {
    if (!extra.has(d)) return false;
    const p = getPers(w),
      q = p ? presOf(p, d) : null;
    return !!(q && q.code && PCODE[q.code]?.[1] === 'abs');
  };
  const wk = new Set([...all].map(mondayOf));
  return {all: [...all].sort(), skip, weeks: wk.size};
}
/* Jours entre deux dates (incluses), dans l'ordre */
const planSpan = (a, b) => {
  const [d0, d1] = a <= b ? [a, b] : [b, a],
    out = [];
  for (let d = d0; d <= d1; d = isoAdd(d, 1)) out.push(d);
  return out;
};
/* Réservation des nacelles, rangée dans le texte de la case de la ligne « Réservation nacelles » :
   « Nacelle bleue : Lima (halle) » = toute la journée ; « Nacelle bleue (matin) : Lima · Nacelle bleue (après-midi) : Echo »
   = deux réservations le même jour (décembre 2026, Thomas : « d'autres réservations le même jour »).
   Noms des nacelles : reglages.nacelles. */
const nacNames = () => (db.reglages.nacelles?.length ? db.reglages.nacelles : ['Nacelle bleue', 'Nacelle orange', 'Nacelle jaune']);
const NAC_H = {am: 'matin', pm: 'après-midi'};
/* couleur d'une nacelle d'après son nom (« Nacelle bleue » = bleu), sinon gris */
const NAC_COL = [
  [/bleu/, '#2f6fd0'],
  [/orange/, '#e8862a'],
  [/jaune/, '#e2b400'],
  [/rouge/, '#d2453b'],
  [/vert/, '#2e9e5b'],
  [/blanc/, '#c9c9c9'],
  [/gris/, '#8a8f98'],
  [/noir/, '#333']
];
const nacColor = n => (NAC_COL.find(([r]) => r.test(norm(n))) || [0, 'var(--muted)'])[1];
/* texte → {s: {"nom|am": {w, o}, "nom|pm": …}, rest} */
function nacParse(text) {
  const s = {},
    rest = [];
  for (const part of String(text || '').split(' · ')) {
    let ok = false;
    for (const n of nacNames()) {
      const r = part.startsWith(n) && part.slice(n.length).match(/^(?: \((matin|après-midi)\))? : (.*)$/);
      if (!r) continue;
      const v = r[2],
        q = v.match(/^(.*?)\s*\((.*)\)$/),
        x = q ? {w: q[1], o: q[2]} : {w: v, o: ''};
      for (const h of r[1] === 'matin' ? ['am'] : r[1] ? ['pm'] : ['am', 'pm']) s[n + '|' + h] = {...x};
      ok = true;
      break;
    }
    if (!ok && part.trim()) rest.push(part.trim());
  }
  return {s, rest};
}
const nacSame = (a, b) => !!a && !!b && a.w === b.w && (a.o || '') === (b.o || '');
const nacTxt1 = (n, h, x) => `${n}${h ? ` (${NAC_H[h]})` : ''} : ${x.w}${x.o ? ` (${x.o})` : ''}`;
function nacText(s, rest) {
  const out = [];
  for (const n of nacNames()) {
    const a = s[n + '|am'],
      p = s[n + '|pm'];
    if (nacSame(a, p)) out.push(nacTxt1(n, '', a));
    else {
      if (a?.w) out.push(nacTxt1(n, 'am', a));
      if (p?.w) out.push(nacTxt1(n, 'pm', p));
    }
  }
  return [...out, ...rest].join(' · ');
}
const nacItem = d => db.plan.find(z => z.who === 'row:nacelle' && z.date === d && !z.tacheId);
const nacSlots = d => nacParse(nacItem(d)?.text).s;
/* jours de la semaine où cette nacelle est prise (matin ou après-midi) pour la même personne */
const nacDays = (days, n, w) => days.filter(d => ['am', 'pm'].some(h => nacSlots(d)[n + '|' + h]?.w === w));
function nacPut(d, f) {
  const y = nacItem(d),
    o = nacParse(y?.text);
  f(o.s);
  const txt = nacText(o.s, o.rest);
  if (!txt) db.plan = db.plan.filter(z => z !== y);
  else if (y) y.text = txt;
  else db.plan.push({id: uid(), who: 'row:nacelle', date: d, text: txt});
}
/* Réserver une nacelle : le tableau de la semaine (une ligne par nacelle, une colonne par jour, matin en haut,
   après-midi en bas) ; toucher les cases libres, « Pour qui », « Quand » (journée, matin, après-midi), Réserver.
   Toucher une réservation la montre en dessous avec « Libérer » ; la fenêtre reste ouverte. */
function nacelleDialog(date, item, pick) {
  const mon = mondayOf(date),
    days = Array.from({length: S.pwe ? 7 : 5}, (_, i) => isoAdd(mon, i)),
    me = getPers(meId()),
    names = [
      ...new Set([
        ...db.personnes
          .filter(x => live(x) && x.actif !== false)
          .sort(persSort)
          .map(persName),
        ...db.listes.fournisseurs
      ])
    ],
    // groupes de travail (Thomas, décembre 2026) : « Mécanique », « Électricité »… à la place d'une personne
    grps = db.listes.groupes
      .filter(g => g !== 'Cadres' && db.personnes.some(x => x.groupe === g && live(x) && x.actif !== false))
      .map(g => metLbl(metOf(g)) || g),
    N = nacNames(),
    sel = new Set(),
    st = {h: 'j', focus: null};
  // au départ : la nacelle demandée, sinon la première libre ce jour-là (journée), sinon on montre celle qui est prise
  {
    const s0 = nacSlots(date),
      free = n => !s0[n + '|am'] && !s0[n + '|pm'],
      half = n => !s0[n + '|am'] || !s0[n + '|pm'],
      n0 = (pick && N.includes(pick) && pick) || N.find(free) || N.find(half);
    if (n0) {
      sel.add(N.indexOf(n0) + '|' + date);
      if (!free(n0)) st.h = s0[n0 + '|am'] ? 'pm' : 'am';
    } else st.focus = '0|' + date;
  }
  const short = w => String(w || '').split(/\s+/)[0];
  const cellHTML = (n, i, d) => {
    const s = nacSlots(d),
      a = s[n + '|am'],
      p = s[n + '|pm'],
      k = i + '|' + d,
      cls = `nb-c${sel.has(k) ? ' sel' : ''}${st.focus === k ? ' foc' : ''}${a && p ? ' full' : a || p ? ' half' : ''}${d === todayISO() ? ' today' : ''}`,
      lbl = `${n}, ${dayLbl(d)} : ${a || p ? (nacSame(a, p) ? a.w : `matin ${a ? a.w : 'libre'}, après-midi ${p ? p.w : 'libre'}`) : 'libre'}`;
    const part = (x, h) =>
      `<span class="nb-b ${x ? 'on' : ''}" data-h="${h}" title="${x ? esc(`${NAC_H[h]} : ${x.w}${x.o ? ' · ' + x.o : ''}`) : ''}">${x ? esc(short(x.w)) : ''}</span>`;
    return `<button type="button" class="${cls}" data-k="${k}" aria-pressed="${sel.has(k)}" aria-label="${esc(lbl)}">${
      nacSame(a, p)
        ? `<span class="nb-b on nb-j" title="${esc(a.w + (a.o ? ' · ' + a.o : ''))}">${esc(short(a.w))}</span>`
        : part(a, 'am') + part(p, 'pm')
    }</button>`;
  };
  const boardHTML = () =>
    `<div class="nb-h"><span></span>${days.map((d, i) => `<span class="${d === date ? 'cur' : ''}"><b>${DAYS[i]}</b> ${+d.slice(8)}</span>`).join('')}</div>${N.map(
      (n, i) =>
        `<div class="nb-r" style="--nc:${nacColor(n)}"><span class="nb-n">${esc(n)}</span>${days.map(d => cellHTML(n, i, d)).join('')}</div>`
    ).join('')}`;
  const infoHTML = () => {
    if (!st.focus) return '';
    const [i, d] = st.focus.split('|'),
      n = N[+i],
      s = nacSlots(d),
      a = s[n + '|am'],
      p = s[n + '|pm'],
      lines = nacSame(a, p) ? [['j', a]] : [a && ['am', a], p && ['pm', p]].filter(Boolean);
    if (!lines.length) return '';
    return `<div class="nb-info"><div class="nb-it" style="--nc:${nacColor(n)}">${esc(n)} · ${dayLbl(d)}</div>${lines
      .map(([h, x]) => {
        const k = nacDays(days, n, x.w).length;
        return `<div class="nac-fr"><span><b>${h === 'j' ? 'Journée' : h === 'am' ? 'Matin' : 'Après-midi'}</b> · ${esc(x.w)}${x.o ? ` <small class="muted">· ${esc(x.o)}</small>` : ''}</span><button type="button" class="btn small danger-ghost" data-nac-free="${h}">Libérer</button>${k > 1 ? `<button type="button" class="btn small danger-ghost" data-nac-free="${h}" data-all="1">Libérer les ${k} jours</button>` : ''}</div>`;
      })
      .join('')}</div>`;
  };
  dialog({
    title: `Nacelles · semaine ${isoWeek(mon)}`,
    saveLabel: 'Réserver',
    wide: true,
    cls: 'nacdlg',
    body: `<datalist id="dl-nac">${[...grps, ...names].map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <p class="hint nb-tip">Touchez les cases libres, puis dites pour qui.</p>
      <div class="nb" data-h="${st.h}" style="--nd:${days.length}" role="group" aria-label="Nacelles de la semaine">${boardHTML()}</div>
      <div class="nb-infos">${infoHTML()}</div>
      <div class="nb-form">
        <fieldset class="seg-f"><legend>Quand</legend><div class="seg nb-seg">${[
          ['j', 'Journée'],
          ['am', 'Matin'],
          ['pm', 'Après-midi']
        ]
          .map(
            ([v, t]) =>
              `<label class="btn${st.h === v ? ' on' : ''}"><input type="radio" name="h" value="${v}" ${st.h === v ? 'checked' : ''}>${t}</label>`
          )
          .join('')}</div></fieldset>
        <label class="nb-w">Pour qui<input name="w" list="dl-nac" value="${esc(me ? persName(me) : '')}" autocomplete="off"></label>
        ${grps.length ? `<div class="nac-g" aria-label="Ou un groupe de travail">${grps.map(g => `<button type="button" class="ychip" data-nac-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
        <label class="nb-o">Où <small class="muted">(facultatif)</small><input name="o" placeholder="ex. halle chaudière"></label>
      </div>`,
    onOpen(f) {
      const board = f.querySelector('.nb'),
        infos = f.querySelector('.nb-infos'),
        btn = f.closest('dialog')?.querySelector('[type=submit]');
      const label = () => {
        if (btn) btn.textContent = sel.size > 1 ? `Réserver ${sel.size} cases` : 'Réserver';
      };
      const setH = h => {
        st.h = h;
        board.dataset.h = h;
        f.querySelectorAll('.nb-seg label').forEach(l => {
          const r = l.querySelector('input');
          r.checked = r.value === h;
          l.classList.toggle('on', r.checked);
        });
      };
      const draw = () => {
        board.innerHTML = boardHTML();
        infos.innerHTML = infoHTML();
        label();
      };
      f._draw = draw;
      label();
      board.addEventListener('click', e => {
        const c = e.target.closest('.nb-c');
        if (!c) return;
        const k = c.dataset.k,
          [i, d] = k.split('|'),
          s = nacSlots(d),
          n = N[+i],
          a = s[n + '|am'],
          p = s[n + '|pm'];
        st.focus = a || p ? k : null;
        if (a && p)
          sel.delete(k); // toute la journée prise : on la montre seulement
        else if (sel.has(k)) sel.delete(k);
        else {
          sel.add(k);
          if (a && st.h !== 'pm') setH('pm');
          else if (p && st.h !== 'am') setH('am');
        }
        draw();
      });
      f.querySelectorAll('.nb-seg input').forEach(r => r.addEventListener('change', () => setH(r.value)));
      f.querySelectorAll('[data-nac-g]').forEach(b => b.addEventListener('click', () => (f.elements.w.value = b.dataset.nacG)));
      infos.addEventListener('click', e => {
        const b = e.target.closest('[data-nac-free]');
        if (!b || !st.focus) return;
        e.preventDefault();
        const [i, d] = st.focus.split('|'),
          n = N[+i],
          h = b.dataset.nacFree,
          hs = h === 'j' ? ['am', 'pm'] : [h],
          w = nacSlots(d)[n + '|' + hs[0]]?.w,
          ds = b.dataset.all ? nacDays(days, n, w) : [d];
        tx(() =>
          ds.forEach(x =>
            nacPut(x, s => {
              for (const hh of b.dataset.all ? ['am', 'pm'] : hs) if (s[n + '|' + hh]?.w === w) delete s[n + '|' + hh];
            })
          )
        );
        render();
        draw();
        toast(`${n} libérée${ds.length > 1 ? ' · ' + nbs(ds.length, 'jour', 'jours') : ''}`, '', true);
      });
    },
    onSave(f) {
      const w = val(f, 'w'),
        o = val(f, 'o'),
        h = f.querySelector('input[name=h]:checked')?.value || 'j',
        hs = h === 'j' ? ['am', 'pm'] : [h],
        cells = [...sel].map(k => {
          const [i, d] = k.split('|');
          return [N[+i], d];
        });
      if (!cells.length) throw new Error('Touchez au moins une case libre dans le tableau.');
      if (!w) throw new Error('Pour qui ?');
      for (const [n, d] of cells)
        for (const hh of hs) {
          const x = nacSlots(d)[n + '|' + hh];
          if (x && x.w !== w)
            throw new Error(`${n} est déjà prise ${dayLbl(d)} ${h === 'j' ? NAC_H[hh] : ''} par ${x.w}.`.replace(/ {2}/g, ' '));
        }
      tx(() => {
        for (const [n, d] of cells) nacPut(d, s => hs.forEach(hh => (s[n + '|' + hh] = {w, o})));
      });
      render();
      const ns = [...new Set(cells.map(c => c[0]))];
      toast(
        `${ns.join(', ')} réservée${ns.length > 1 ? 's' : ''} pour ${w}${h !== 'j' ? ' · ' + NAC_H[h] : ''}${cells.length > 1 ? ' · ' + nbs(cells.length, 'case', 'cases') : ''}`,
        '',
        true
      );
    }
  });
}
function planDialog(who, date, item, pre = '') {
  if (who === 'row:nacelle' && !item?.tacheId) return nacelleDialog(date, item || (pre ? {text: pre} : null));
  const isNew = !item,
    p = getPers(who),
    row = PLAN_ROWS.find(r => r[0] === who),
    mon = mondayOf(date);
  const t0 = item?.tacheId ? get('taches', item.tacheId) : null,
    pr = p ? presOf(p, date) : null,
    pc = pr && pr.code ? PCODE[pr.code] : null;
  const days = Array.from({length: S.pwe ? 7 : 5}, (_, i) => isoAdd(mon, i));
  const mates = p ? db.personnes.filter(x => live(x) && x.actif !== false && x.groupe === p.groupe && x.id !== p.id).sort(persSort) : [];
  const titre = `${p ? esc(persName(p)) : esc(row ? row[1] : '')} · ${dayLbl(date)}`;
  dialog({
    title: isNew ? `Planifier · ${titre}` : titre,
    saveLabel: isNew ? 'Ajouter' : 'Enregistrer',
    body: `${pc && pc[1] === 'abs' ? `<p class="dlg-warn">${icon('out')}${esc(persName(p))} est absent ce jour-là : ${esc(pc[0])}${pr.note ? ' · ' + esc(pr.note) : ''}.</p>` : pc ? `<p class="hint">Au planning : <b>${esc(pr.code)}</b> · ${esc(pc[0])}${pr.note ? ' · ' + esc(pr.note) : ''}</p>` : ''}
      ${row && who !== 'row:autres' ? '' : `<label>Quel travail ?<input name="tache" data-id="${t0 ? t0.id : ''}" data-label="${t0 ? esc(t0.titre) : ''}" value="${t0 ? esc(t0.titre) : ''}" placeholder="Choisir une tâche : tapez un mot ou un KKS…"></label>`}
      <label>${row && who !== 'row:autres' ? (who === 'row:ext' ? 'Entreprise et travail' : 'Réservation') : 'Ou autre chose (texte libre)'}<textarea name="text" rows="3" ${who === 'row:ext' ? 'list="dl-marques"' : ''} placeholder="${who === 'row:ext' ? 'ex. Caliqua : révision vanne 1LAB40AA410' : who === 'row:nacelle' ? 'ex. Nacelle 20 m · halle chaudière · 8h–12h' : 'ex. Aider Lima au remplacement des toiles'}">${esc(item?.text || pre)}</textarea></label>
      <details class="more pcopy"><summary>${icon('repeat')}Copier / répéter</summary>${
        p
          ? `<fieldset><legend>${isNew ? 'Jours' : 'Aussi ces jours'}</legend><div class="pdchk">${days.map((d, i) => `<label class="chk"><input type="checkbox" name="d" value="${d}" ${d === date ? 'checked' : ''} ${!isNew && d === date ? 'disabled' : ''}> ${DAYS[i]} ${+d.slice(8)}</label>`).join('')}</div></fieldset>
      <fieldset><legend>Aussi pour</legend>${
        mates.length
          ? `<div class="pdchk">${mates
              .map(x => {
                const q = presOf(x, date),
                  a = q && PCODE[q.code]?.[1] === 'abs';
                return `<label class="chk ${a ? 'abs' : ''}"><input type="checkbox" name="m" value="${x.id}"> ${esc(persName(x))}${a ? ` <small>(${esc(q.code)})</small>` : ''}</label>`;
              })
              .join('')}</div>`
          : ''
      }<input name="other" placeholder="Autre personne…" aria-label="Aussi pour une autre personne" autocomplete="off"></fieldset>`
          : ''
      }
      <fieldset class="prep"><legend>${icon('repeat')}Chaque semaine</legend><div class="pills" role="radiogroup" aria-label="Répéter chaque semaine">${PLAN_REP.map(([k, l]) => sp('rep', k, l, '')).join('')}</div></fieldset></details>
      ${!isNew ? `<div class="tools">${t0 ? `<button type="button" class="btn small" data-go-task="${t0.id}">${icon('repeat')}Ouvrir la tâche</button>` : ''}<button type="button" class="btn small primary" data-plan-done="${item.id}">${icon('check')}${t0 ? 'C’est fait' : 'C’est fait : faire le rapport'}</button></div>` : ''}`,
    del: isNew
      ? null
      : {
          label: 'Retirer du planning',
          soft: true,
          run() {
            tx(() => {
              db.plan = db.plan.filter(x => x !== item);
            });
            render();
            toast('Retiré du planning', '', true);
          }
        },
    onOpen(f, d) {
      if (f.elements.other)
        combo(f.elements.other, {
          items: () =>
            db.personnes
              .filter(x => live(x) && x.actif !== false && x.id !== who)
              .sort(persSort)
              .map(x => ({
                id: x.id,
                label: persName(x),
                search: persName(x) + ' ' + (x.groupe || ''),
                html: esc(persName(x)),
                right: `<span class="muted">${esc(x.groupe || '')}</span>`
              }))
        });
      if (f.elements.tache) {
        const wantG = p ? 'p:' + p.id : '';
        combo(f.elements.tache, {
          items: () =>
            db.taches
              .filter(t => live(t) && t.actif !== false)
              .sort((a, b) => (wantG ? forWho(b, wantG) - forWho(a, wantG) : 0) || a.prochaine.localeCompare(b.prochaine))
              .map(t => {
                const k = getKks(t.kksId);
                return {
                  id: t.id,
                  label: t.titre,
                  search: `${t.titre} ${k ? k.code + ' ' + k.designation : ''} ${assignLabel(t.assign)}`,
                  html: `${esc(t.titre)}${k ? ` <span class="kks">${esc(k.code)}</span>` : ''}`,
                  right: `<span class="muted">${esc(assignLabel(t.assign))} · ${fmtD(t.prochaine)}</span>`
                };
              })
        });
      }
      /* le curseur va dans le texte (pas dans la liste des travaux, qui s'ouvrirait et cacherait la fenêtre) */
      setTimeout(() => f.elements.text.focus(), 0);
      const gb = $('[data-go-task]', d);
      if (gb)
        gb.onclick = () => {
          d.close();
          go('taches', gb.dataset.goTask);
        };
      const db2 = $('[data-plan-done]', d);
      if (db2)
        db2.onclick = () => {
          d.close();
          ACT['plan-done']({id: db2.dataset.planDone});
        };
    },
    onSave(f) {
      const ti = f.elements.tache;
      let tid = '';
      if (ti && ti.value.trim()) {
        tid = ti.dataset.id || '';
        if (!get('taches', tid)) throw new Error('Choisissez la tâche dans la liste, ou videz le champ.');
      }
      const text = val(f, 'text');
      if (!tid && !text) throw new Error('Choisissez une tâche ou écrivez le travail à faire.');
      const oth = f.elements.other && f.elements.other.value.trim() ? f.elements.other.dataset.id : '';
      if (f.elements.other && f.elements.other.value.trim() && !getPers(oth)) throw new Error('Choisissez l’autre personne dans la liste.');
      const extraW = [...f.querySelectorAll('input[name=m]:checked')].map(x => x.value).concat(oth ? [oth] : []);
      if (!isNew) {
        const ds2 = planRepeat([date, ...[...f.querySelectorAll('input[name=d]:checked:not(:disabled)')].map(x => x.value)], val(f, 'rep'));
        let n = 0;
        tx(() => {
          item.text = text;
          if (tid) item.tacheId = tid;
          else delete item.tacheId;
          n = planCopyTo(item, [who, ...extraW], ds2.all, ds2.skip);
        });
        render();
        toast(n ? `Enregistré · ${nbs(n, 'case de plus', 'cases de plus')}` : 'Planning enregistré', '', true);
        return;
      }
      const ds = [...f.querySelectorAll('input[name=d]:checked')].map(x => x.value),
        ws = [who, ...extraW];
      if (!ds.length) throw new Error('Cochez au moins un jour.');
      const rp = planRepeat(ds, val(f, 'rep'));
      let n = 0;
      tx(() => {
        for (const w of ws)
          for (const dd of rp.all) {
            if (rp.skip(w, dd)) continue;
            db.plan.push({id: uid(), date: dd, who: w, ...(tid ? {tacheId: tid} : {}), text});
            n++;
          }
      });
      render();
      toast(`${nbs(n, 'case remplie', 'cases remplies')}${rp.weeks > 1 ? ` · ${rp.weeks} semaines` : ''}`, '', true);
    }
  });
}
/* Feuille imprimée : reprend la mise en page et les couleurs du modèle Excel « Planification de la maintenance » */
const XLS_GRP = [
  ['equipe', '#FCD5B5'],
  ['elect', '#FFC000'],
  ['autom', '#558ED5'],
  ['meca', '#FFFF00'],
  ['intend', '#B7DEE8'],
  ['chauff', '#CCC1DA'],
  ['admin', '#4BACC6'],
  ['cadre', '#D99694']
];
const xlsGrp = g => {
  const n = norm(g || '');
  return (XLS_GRP.find(([k]) => n.startsWith(k)) || [null, '#FFFFFF'])[1];
};
const XLS_CODE = {
  R: ['#92D050', '#000'],
  VA: ['#FF0000', '#000'],
  RA: ['#0070C0', '#fff'],
  RN: ['#FFC000', '#000'],
  RM: ['#D99694', '#000'],
  GR: ['#00B0F0', '#000'],
  C1: ['#F79646', '#000'],
  C2: ['#B3A2C7', '#000']
};
const xlsCode = c => (!c ? ['#808080', '#808080'] : /FE/i.test(c) ? ['#7030A0', '#fff'] : XLS_CODE[c] || ['#fff', '#000']);
function planSheetHTML() {
  const mon = S.pweek,
    nd = S.pwe ? 7 : 5,
    days = Array.from({length: nd}, (_, i) => isoAdd(mon, i)),
    gris0 = planPeople.gris,
    ppl = planPeople(true).filter(p => planPrints(p, mon));
  planPeople.gris = gris0;
  const items = (w, d) =>
    db.plan
      .filter(x => x.who === w && x.date === d)
      .map(x => {
        const t = x.tacheId ? get('taches', x.tacheId) : null,
          k = t ? getKks(t.kksId) : null;
        return `<div class="xi">${esc(t ? t.titre : x.text)}${k ? ` <span class="xk">${esc(k.code)}</span>` : ''}${t && x.text ? ` – ${esc(x.text)}` : ''}</div>`;
      })
      .join('');
  const cell = (w, d, p) => {
    const pr = p ? presOf(p, d) : null,
      code = pr ? pr.code || '' : '',
      its = items(w, d);
    if (!p) return `<td class="xc xw">${its}</td>`;
    const [bg, fg] = xlsCode(code);
    return its ? `<td class="xc xw">${its}</td>` : `<td class="xc xcode" style="background:${bg};color:${fg}">${esc(code)}</td>`;
  };
  let body = '',
    lg,
    lastEq = null;
  for (const p of ppl) {
    const g = p.groupe || '',
      eq = g === 'Équipe' ? EQUIPE_NO[String(p.nom).toUpperCase()] || '' : '';
    if (g === 'Équipe' && eq && lastEq !== null && eq !== lastEq) body += `<tr class="xsep"><td colspan="${nd + 1}"></td></tr>`;
    const first = g !== lg;
    lg = g;
    lastEq = eq || lastEq;
    body += `<tr class="${first ? 'xg' : ''}"><th class="xn" style="background:${xlsGrp(g)}">${esc(persName(p))}</th>${days.map(d => cell(p.id, d, p)).join('')}</tr>`;
  }
  body += PLAN_ROWS.map(
    ([w, t], i) => `<tr class="xo ${i ? '' : 'xg'}"><th class="xn">${t}</th>${days.map(d => cell(w, d, null)).join('')}</tr>`
  ).join('');
  const d0 = days[0],
    d1 = days[nd - 1];
  return `<article class="plan-sheet xls"><h1 class="xt">Planification des tâches pour le personnel en maintenance et les chauffeurs de réserve</h1>
    <table class="xtbl"><colgroup><col class="xcn" style="width:${((31 / (31 + 50 * nd)) * 100).toFixed(2)}%">${days.map(() => '<col>').join('')}</colgroup>
      <thead><tr><th class="xs">Semaine ${isoWeek(mon)}</th>${days.map((d, i) => `<th class="xd">${DAYN[i]}</th>`).join('')}</tr>
      <tr><th class="xs2"></th>${days.map(d => `<th class="xd2">${d.slice(8)}.${d.slice(5, 7)}.${d.slice(2, 4)}</th>`).join('')}</tr></thead>
      <tbody>${body}</tbody></table>
    <p class="xf">Imprimé le ${fmtDT(new Date().toISOString())} · TriFlow</p></article>`;
}

/* Options rangées par groupes. '@kks' = lien vers la page Installation. Administration : cadres seulement. */
/* Menu des options (décembre 2026, revu pour Thomas) : groupe = [titre, pages, niveau minimum] ;
   page = [clé, libellé, icône, niveau minimum de la page] */
const OPT_GROUPS = [
  [
    'Moi',
    [
      ['compte', 'Mon compte', 'person'],
      ['affichage', 'Affichage', 'sliders']
    ]
  ],
  [
    'Le magasin',
    [
      ['lieux', 'Emplacements', 'shelf'],
      ['rayons', 'Dessin des rayons', 'box', 1],
      ['plans', 'Plan des locaux', 'home', 1],
      ['etiquettes', 'Étiquettes & QR', 'qr'],
      ['fournisseurs', 'Fournisseurs', 'truck', 1]
    ]
  ],
  [
    'L’usine',
    [
      ['@kks', 'Installation', 'plant'],
      ['nacelles', 'Nacelles', 'calendar', 1]
    ]
  ],
  [
    'L’équipe',
    [
      ['personnes', 'Personnes', 'person'],
      ['roles', 'Rôles', 'tag']
    ],
    1
  ],
  [
    'Administration',
    [
      ['historique', 'Historique', 'list'],
      ['donnees', 'Sauvegarde', 'save']
    ],
    2
  ]
];
const optGroups = () =>
  OPT_GROUPS.filter(g => !g[2] || niveau() >= g[2])
    .map(([t, items, n]) => [t, items.filter(x => !x[3] || niveau() >= x[3]), n])
    .filter(g => g[1].length);
/* Anciennes adresses de pages (liens, réglages gardés) */
const OPT_ALIAS = {
  accueil: 'affichage',
  apparence: 'affichage',
  connexion: 'compte',
  kks: 'historique',
  dessins: 'rayons',
  listes: 'personnes'
};
function optCur() {
  let k = OPT_ALIAS[S.opt] || S.opt;
  if (!optGroups().some(g => g[1].some(x => x[0] === k))) k = 'compte';
  return (S.opt = k);
}
const OPT = {};
/* Tableau des réglages du compte : libellé et valeur lisible de chaque réglage connu */
const PREFS = {
  accPlan: ['Planning de l’accueil', () => accPlan().label],
  accTeam: ['Mon équipe', v => (Array.isArray(v) ? v.map(id => persName(getPers(id) || {nom: '?'})).join(', ') : '')],
  planAbs: ['Absents au planning', v => (v === false ? 'Masqués' : 'Montrés en gris')],
  planVue: ['Personnes visibles au planning', v => (v === 'all' ? 'Tout le monde' : v === 'team' ? 'Mon équipe' : String(v).slice(2))],
  pside: ['Liste « À planifier » du planning', v => (v ? 'Ouverte' : 'Fermée')],
  pvBig: ['Rayon de la fiche pièce (téléphone)', v => (v ? 'En grand' : 'En petit à droite')],
  tboard: ['Travaux sur ordinateur', v => (v ? 'Tableau' : 'Liste')],
  grand: ['Taille du texte', v => (v ? 'Grand' : 'Normal')],
  theme: ['Apparence', v => ({light: 'Clair', dark: 'Sombre'})[v] || 'Comme l’ordinateur'],
  bienvenue: ['Message de bienvenue', () => 'Déjà vu']
};
OPT.prefs = () => {
  const p = myPrefs(),
    me = db.reglages.moi?.[meKey()] && getPers(db.reglages.moi[meKey()]);
  const rows = [
    ['Qui je suis', me ? persName(me) : '—'],
    ...Object.entries(PREFS).map(([k, [l, f]]) => [l, k in p ? f(p[k]) : '<span class="muted">par défaut</span>']),
    ...Object.keys(p)
      .filter(k => !PREFS[k])
      .map(k => [esc(k), esc(JSON.stringify(p[k]))])
  ];
  return `<section class="opt-sec"><div class="head"><h2>Mes réglages</h2></div><div class="pad">
    <table class="tbl compact prefs-t"><tbody>${rows.map(([l, v]) => `<tr><th>${l}</th><td>${l === 'Qui je suis' ? esc(v) : v}</td></tr>`).join('')}</tbody></table></div></section>`;
};
/* Mon compte = qui je suis, connexion */
OPT.compte = () => OPT.connexion();
/* Affichage = apparence, taille du texte, ma page d'accueil, tous mes réglages */
OPT.affichage = () => OPT.apparence() + OPT.accueil() + OPT.prefs();
/* Mon accueil : réglages personnels de la page d'accueil */
OPT.accueil = () =>
  `<section class="opt-sec"><div class="head"><h2>Ma page d’accueil</h2></div><div class="pad"><div class="acc-plan">${accPlanSelect()}</div></div></section>`;
/* Apparence : clair, sombre ou comme l'ordinateur (Windows, téléphone) */
OPT.apparence = () => {
  const v = pref('theme', 'auto');
  return `<section class="opt-sec"><div class="head"><h2>Apparence</h2></div><div class="pad"><div class="seg theme-seg" role="radiogroup" aria-label="Apparence">${[
    ['auto', 'Comme l’ordinateur'],
    ['light', 'Clair'],
    ['dark', 'Sombre']
  ]
    .map(
      ([k, l]) =>
        `<button class="btn${v === k ? ' on' : ''}" role="radio" aria-checked="${v === k}" data-act="theme" data-v="${k}">${l}</button>`
    )
    .join('')}</div>
    <div class="seg big-seg" role="radiogroup" aria-label="Taille du texte"><span class="seg-l">Taille du texte</span>${[
      [false, 'Normal'],
      [true, 'Grand']
    ]
      .map(
        ([k, l]) =>
          `<button class="btn${!!pref('grand', false) === k ? ' on' : ''}" role="radio" aria-checked="${!!pref('grand', false) === k}" data-act="grand" data-v="${k ? 1 : ''}">${l}</button>`
      )
      .join('')}</div></div></section>`;
};
OPT.lieux = () => {
  const salles = db.salles.filter(live).sort((a, b) => !!a.statut - !!b.statut || coll.compare(salleCode(a), salleCode(b))),
    sArch = db.salles.filter(x => x.arch);
  const add = menu(
    [
      ['new-lieu', 'Un emplacement', 'shelf'],
      ['new-salle', 'Un local', 'plus'],
      ['gen-series', 'Une série (ex. A / 1 à 20)', 'list'],
      '-',
      ['import-lieux', 'Coller une liste', 'save']
    ],
    'Ajouter',
    'plus',
    'primary'
  );
  const room = (s, i) => {
    const ls = db.lieux.filter(l => l.salleId === s.id && live(l)).sort(lieuSort);
    return `${s.statut && !salles[i - 1]?.statut ? `<div class="stat-head" style="margin:0">${icon('out')}<div><strong>Hors magasin</strong><span>En prêt, en révision, en attente… : suivi, mais pas compté dans le stock.</span></div></div>` : ''}<details class="oroom"><summary><span class="chev">${icon('chev')}</span>${s.statut ? `<span class="stat">${icon('out')}${esc(salleCode(s))}</span>` : `<span class="plate">${esc(salleCode(s))}</span>`}${s.nom && s.nom !== salleCode(s) ? `<span class="rname">${esc(s.nom)}</span>` : ''}<span class="cnt">${ls.length}</span></summary>
      <div class="otree">${ls.length ? lieuTree(ls, 'edit-lieu', null) : '<span class="muted">Aucun emplacement</span>'}
        <div class="rtools"><button class="btn small" data-act="new-lieu" data-salle="${s.id}">${icon('plus')}Emplacement</button><button class="btn small" data-act="edit-salle" data-id="${s.id}">${icon('edit')}Modifier le local</button>${(v => (canDel() && v ? `<button class="link danger" data-act="del-lieux-vides" data-salle="${s.id}">Supprimer ${v > 1 ? `les ${v} emplacements vides` : 'l’emplacement vide'}</button>` : ''))(ls.filter(lieuVide).length)}${canDel() && !ls.some(l => !lieuVide(l)) ? `<button class="link danger" data-act="del-salle" data-id="${s.id}">Supprimer le local</button>` : ''}<button class="link del-salle" data-act="arch" data-col="salles" data-id="${s.id}">Archiver</button></div></div></details>`;
  };
  return `<section class="opt-sec"><div class="head"><h2>Emplacements</h2><div class="tools">${add}</div></div>
    ${salles.length ? salles.map(room).join('') : `<div class="pad">${empty('Aucun local', '<p>Utilisez « Ajouter »</p>')}</div>`}
    ${sArch.length ? `<details class="arch-sec"><summary>${icon('archive')}Locaux archivés <span class="muted">${sArch.length}</span></summary>${sArch.map(x => `<div class="arch-line"><span class="plate">${esc(salleCode(x))}</span><span class="t">${esc(x.nom && x.nom !== salleCode(x) ? x.nom : '')} <span class="muted">· archivé le ${fmtD(x.arch)}</span></span><button class="btn small" data-act="unarch" data-col="salles" data-id="${x.id}">Restaurer</button><button class="link danger" data-act="del-salle" data-id="${x.id}">Supprimer</button></div>`).join('')}</details>` : ''}</section>`;
};
/* Dessins des objets : la galerie de ce que TriFlow sait dessiner, et les mots qui choisissent chaque dessin tout seul */
const dessinFig = (items, labels) =>
  `<div class="hl-etagere dz-fig" data-hairline="etagere" role="img" aria-label="${esc(labels[0])}" data-kind="rayon" data-units="1" data-rows="2" data-items="${esc(JSON.stringify(items))}" data-labels="${esc(JSON.stringify(labels))}" data-ids="${esc(JSON.stringify(items.map(() => '')))}" data-focus="[]" data-rest=""></div>`;
OPT.dessins = () => {
  const edit = niveau() >= 1,
    used = {};
  for (const R of etgAllRows())
    for (const u of R.units)
      for (const a of Object.values(u.lvs)) for (const x of etgLayout(a, 1)) if (x.k !== 'c' && x.o) used[x.o] = (used[x.o] || 0) + 1;
  const base = [
    [
      'Caisses',
      'Bacs gris : une lettre à la fin du code (C45A)',
      [
        [0, 0, 'c', 0, 0, 0],
        [0, 0, 'c', 1, 0, 0],
        [0, 1, 'c', 0, 0, 0],
        [0, 1, 'c', 0, 1, 0],
        [0, 1, 'c', 1, 0, 0.5]
      ]
    ],
    [
      'Palette CFF',
      'Palette avec deux cadres, « Palette » dans le code',
      [
        [0, 0, 'p', 0, 0, 0],
        [0, 1, 'p', 0, 0, 0]
      ]
    ],
    [
      'Vrac',
      'Pièces posées sur la tablette',
      [
        [0, 0, 'v', 0, 0, 0],
        [0, 1, 'v', 0, 0, 0]
      ]
    ]
  ];
  const card = (name, txt, fig, extra = '') =>
    `<div class="dz-c">${fig}<div class="dz-t"><b>${esc(name)}</b><span class="muted">${esc(txt)}</span>${extra}</div></div>`;
  return `<section class="opt-sec"><div class="head"><h2>Dessins des objets</h2></div>
    <div class="pad"><p class="hint">Ce que TriFlow dessine dans les rayons. Un emplacement en vrac ou sur palette prend tout seul le dessin de ses pièces, d’après les mots de leur nom. On peut aussi le choisir à la main : Emplacements › l’emplacement › Modifier › Dessin</p></div>
    <div class="dz-g">${DESSINS.map(([k, name, txt]) =>
      card(
        name,
        txt,
        dessinFig(
          k === 'variateur'
            ? [
                [0, 0, 'p', 0, 0, 0, k, 110],
                [0, 1, 'v', 0, 0, 0, k, 3]
              ]
            : [
                [0, 0, k === 'cable' ? 'v' : 'p', 0, 0, 0, k],
                [0, 1, 'v', 0, 0, 0, k]
              ],
          k === 'variateur'
            ? ['Gros variateur (110 kW) sur petite palette', 'Petits variateurs (3 kW)']
            : [`${name} ${k === 'cable' ? 'posé' : 'sur palette'}`, `${name} en vrac`]
        ),
        `<label class="dz-m"><span>Choisi tout seul si le nom d’une pièce contient</span><input name="dz-${k}" value="${esc(dessinMots(k).join(', '))}" ${edit ? '' : 'disabled'} aria-label="Mots pour ${esc(name)}"></label>
        <span class="dz-f">${used[k] ? `<span class="muted">${used[k]} ${plural(used[k], 'emplacement', 'emplacements')}</span>` : '<span class="muted">Pas encore utilisé</span>'}${edit ? `<button type="button" class="btn small" data-act="dessin-save" data-k="${k}">${icon('check')}Enregistrer</button>` : ''}</span>`
      )
    ).join('')}
    ${base
      .map(([n, t, it]) =>
        card(
          n,
          t,
          dessinFig(
            it,
            it.map(() => n)
          )
        )
      )
      .join('')}</div></section>`;
};
/* Dessin des rayons : pour chaque rangée, comment lire son numéro et de quel côté elle commence. Aperçu du dessin à côté. */
function rayList() {
  const by = new Map();
  for (const l of db.lieux) {
    if (!liveLieu(l) || isStatut(l) || ['armoire', 'ratelier'].includes(lieuKind(l).meuble)) continue;
    const s = getSalle(l.salleId),
      lt = s && salleLect(l.salleId) === 'lettre' ? ltParse(l) : null,
      c = lt || (s && live(s) ? etgParse0(pathOf(l).map(x => String(x).trim())) : null);
    if (!c) continue;
    const k = l.salleId + '|' + c.row;
    if (!by.has(k)) by.set(k, {k, salleId: l.salleId, row: c.row, n: 0, ex: ''});
    const R = by.get(k);
    R.n++;
    if (!R.ex || coll.compare(etgCode(c), R.ex) < 0) R.ex = c.lt ? c.code : etgCode({...c, cr: null, pal: null, nm: ''});
    R.lt = c.lt || 0;
  }
  return [...by.values()].sort(
    (a, b) => coll.compare(salleCode(getSalle(a.salleId)), salleCode(getSalle(b.salleId))) || coll.compare(a.row, b.row)
  );
}
/* Dessin des rayons : lecture des codes par rangée, puis dessins des objets (une seule page) */
OPT.rayons = () => OPT.rayons0() + OPT.dessins();
OPT.rayons0 = () => {
  const L = rayList(),
    edit = niveau() >= 1,
    cur = L.find(x => x.k === S.rayK) || L[0];
  if (!L.length)
    return `<section class="opt-sec"><div class="head"><h2>Dessin des rayons</h2></div><div class="pad">${empty('Aucune rangée', '<p>Les emplacements au code comme « C45A » forment des rangées</p>')}</div></section>`;
  const sel = (R, f, opts, v) =>
    `<select class="mini" data-change="ray" data-k="${esc(R.k)}" data-f="${f}" ${edit ? '' : 'disabled'} aria-label="${f === 'ord' ? 'Numéro' : f === 'w' ? 'Largeur' : 'Côté'} rangée ${esc(R.row)}">${opts.map(([val, l]) => opt(val, l, v)).join('')}</select>`;
  const rows = L.map(R => {
    const o = rayOpt(R.salleId, R.row),
      r = R.row;
    return `<li class="${cur && cur.k === R.k ? 'on' : ''}"><button type="button" class="ray-n" data-act="ray-see" data-k="${esc(R.k)}" title="Voir le dessin"><b>${R.lt ? esc(r) : 'Rangée ' + esc(r)}</b> <span class="plate">${esc(salleCode(getSalle(R.salleId)))}</span></button>
      ${
        R.lt
          ? ''
          : `<label><span>Empiler</span>${sel(
              R,
              'ord',
              [
                ['etage', `Oui : ${r}10, ${r}20, ${r}30 l’un sur l’autre (1er chiffre = étage)`],
                ['etagere', `Non : ${r}10, ${r}20, ${r}30 côte à côte (1er chiffre = étagère)`]
              ],
              o.ord || 'etage'
            )}</label>`
      }
      <label><span>Largeur</span>${sel(
        R,
        'w',
        [
          ['', '2 places'],
          ['3', '3 places']
        ],
        String(o.w || '')
      )}</label>
      <label><span>Commence</span>${sel(
        R,
        'sens',
        [
          ['', 'À gauche'],
          ['d', 'À droite']
        ],
        o.sens || ''
      )}</label></li>`;
  }).join('');
  const R = cur && etgAllRows().find(x => x.salleId === cur.salleId && x.row === cur.row);
  // numérotation de chaque local qui a des rayons : habituelle (C31A) ou « lettre = niveau » (palettier, A en haut)
  const sids = [...new Set(db.lieux.filter(l => liveLieu(l) && !isStatut(l)).map(l => l.salleId))]
    .map(getSalle)
    .filter(x => x && live(x) && !x.statut)
    .sort((a, b) => coll.compare(salleCode(a), salleCode(b)));
  const locs = sids
    .map(
      x =>
        `<li><span class="plate">${esc(salleCode(x))}</span><label><span>Numérotation</span><select class="mini" data-change="loclect" data-id="${x.id}" ${edit ? '' : 'disabled'} aria-label="Numérotation du local ${esc(salleCode(x))}">${[
          ['', 'Habituelle : C31A = rangée C, étage 3, étagère 1'],
          ['lettre', 'Lettre = niveau : A en haut, B4 = niveau B, 4e palette'],
          ['lettre:2', 'Lettre = niveau, empilé par 2 : A sur B, C sur D…'],
          ['lettre:3', 'Lettre = niveau, empilé par 3 : A-B-C, D-E-F…'],
          ['lettre:4', 'Lettre = niveau, empilé par 4 : A-B-C-D, E-F-G-H…']
        ]
          .map(([v, l]) => opt(v, l, salleLect(x.id) + (salleLect(x.id) && ltN(x.id) ? ':' + ltN(x.id) : '')))
          .join('')}</select></label></li>`
    )
    .join('');
  return `<section class="opt-sec"><div class="head"><h2>Dessin des rayons</h2></div>
    <div class="pad"><p class="hint">Pour chaque rangée : dans quel ordre lire son numéro, sa largeur (2 ou 3 caisses ou palettes par étagère) et de quel côté elle commence quand on est face à elle. ${edit ? 'Le dessin se met à jour tout de suite' : 'Seuls les responsables peuvent modifier'}</p></div>
    <details class="more ray-loc"><summary>Numérotation des locaux</summary><p class="hint">Pour un local où les palettes sont rangées l’une au-dessus de l’autre et où la lettre dit le niveau. « Empilé par 3 » : chaque palettier a 3 niveaux, A en haut, C au sol, puis D-E-F à côté</p><ul class="ray-t">${locs}</ul></details>
    <div class="ray-g"><ul class="ray-t">${rows}</ul>
    <div class="ray-v">${R ? `<b>${esc(etgName(R))}</b> <span class="muted">${esc(R.salle)} · ${etgCount(R)}</span>${etgStage(R, [], 'Survolez une caisse pour lire son code')}` : '<p class="muted">Rien à dessiner</p>'}</div></div></section>`;
};
OPT.kks = () => {
  const q = norm(S.q.optkks);
  const rows = db.kks.filter(k => live(k) && (!q || norm(`${k.code} ${k.designation}`).includes(q))).sort(kksSort);
  return `<section class="opt-sec"><div class="head"><h2>Équipements (KKS)</h2><div class="tools">${menu(
    [
      ['new-kks', 'Un équipement', 'plus'],
      ['import-kks', 'Coller une liste', 'list']
    ],
    'Ajouter',
    'plus',
    'primary'
  )}</div></div>
    <div class="pad">
    <input type="search" data-search="optkks" data-opt="1" placeholder="Filtrer la liste…" value="${esc(S.q.optkks)}" aria-label="Filtrer les repères" style="max-width:320px"></div>
    <div id="opt-list">${optKksTable(rows)}</div></section>`;
};
function optKksTable(rows) {
  if (!db.kks.length) return `<div class="pad">${empty('Liste vide', '<p>Ajoutez un repère ou collez la liste de l’usine</p>')}</div>`;
  return `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Code</th><th>Désignation</th></tr></thead><tbody>${rows
    .slice(0, 300)
    .map(
      k =>
        `<tr data-act="edit-kks" data-id="${k.id}" tabindex="0"><td><span class="kks">${esc(k.code)}</span></td><td>${esc(k.designation)}</td></tr>`
    )
    .join(
      ''
    )}</tbody></table></div>${rows.length > 300 ? `<p class="list-note" style="padding:10px 18px">${rows.length} équipements : filtrez pour affiner.</p>` : ''}`;
}
OPT.personnes = () => OPT.pers0() + (canDel() ? listBlock('groupes', 'Groupes de personnes', 'Les mêmes que sur le Planning Tridel') : '');
OPT.pers0 = () => {
  const g = S.optGrp || '';
  const rows = db.personnes.filter(p => live(p) && (!g || p.groupe === g)).sort((a, b) => b.actif - a.actif || persSort(a, b)),
    pArch = db.personnes.filter(p => p.arch).sort(persSort);
  const groups = db.listes.groupes.filter(x => db.personnes.some(p => p.groupe === x));
  return `<section class="opt-sec"><div class="head"><h2>Personnes <span class="muted" style="font-family:var(--f-mono);font-size:.9rem">${db.personnes.length}</span></h2><div class="tools">${CLOUD.on && canDel() ? `<button class="btn" data-act="new-access" title="Créer un compte de connexion à TriFlow">${icon('person')}Créer un accès</button>` : ''}<button class="btn primary" data-act="new-pers">${icon('plus')}Personne</button></div></div>
    <div class="pad">
    ${groups.length ? `<div><select class="mini" data-change="optGrp" aria-label="Filtrer par groupe"><option value="">Tous les groupes</option>${groups.map(x => opt(x, x, g)).join('')}</select></div>` : ''}</div>
    ${
      rows.length
        ? `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Nom</th><th>Groupe</th><th class="num hide-sm">Rapports</th></tr></thead><tbody>${rows
            .map(
              p =>
                `<tr data-act="edit-pers" data-id="${p.id}" tabindex="0"><td><strong style="font-weight:500">${esc(p.nom)}</strong> ${esc(p.prenom || '')}${respOf(
                  p.id
                )
                  .map(g => ` <span class="chip info">Resp. ${esc(g)}</span>`)
                  .join(
                    ''
                  )}${p.actif ? '' : ' <span class="chip off">Plus au planning</span>'}</td><td>${grpChip(p.groupe) || '<span class="muted">—</span>'}</td><td class="num qty hide-sm">${db.interventions.filter(i => i.intervenants.includes(p.id)).length || ''}</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : `<div class="pad">${empty('Aucune personne', '<p>Utilisez « Reprendre du Planning Tridel »</p>')}</div>`
    }
    ${pArch.length ? `<details class="arch-sec"><summary>${icon('archive')}Personnes archivées <span class="muted">${pArch.length}</span></summary>${pArch.map(p => `<div class="arch-line"><span class="t"><strong style="font-weight:500">${esc(p.nom)}</strong> ${esc(p.prenom || '')} <span class="muted">· ${esc(p.groupe || '')} · archivée le ${fmtD(p.arch)}</span></span><button class="btn small" data-act="unarch" data-col="personnes" data-id="${p.id}">Restaurer</button><button class="link" data-act="edit-pers" data-id="${p.id}">Ouvrir</button></div>`).join('')}</details>` : ''}</section>`;
};
OPT.fournisseurs = () => {
  const q = norm(S.q.optfour || '');
  const cnt = new Map();
  for (const p of db.pieces) {
    const set = new Set([p.fabricant, p.fournisseur, ...(p.fours || [])].filter(Boolean).map(norm));
    for (const k of set) cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  const rows = [...db.listes.fournisseurs].filter(n => !q || norm(n).includes(q)).sort(coll.compare);
  const rc = new Map();
  if (S.fourOpen)
    for (const i of db.interventions)
      for (const id of i.intervenants) if (isFourId(id)) rc.set(id.slice(5), (rc.get(id.slice(5)) || 0) + 1);
  return `<section class="opt-sec"><div class="head"><h2>Fournisseurs <span class="muted" style="font-family:var(--f-mono);font-size:.9rem">${db.listes.fournisseurs.length}</span></h2><div class="tools">${menu(
    [
      ['new-four', 'Un fournisseur', 'plus'],
      ['link-four', 'Relier les pièces aux fournisseurs', 'repeat']
    ],
    'Ajouter',
    'plus',
    'primary'
  )}</div></div>
    <div class="pad">
    <input type="search" data-search="optfour" data-opt4="1" placeholder="Filtrer…" value="${esc(S.q.optfour || '')}" aria-label="Filtrer les fournisseurs" style="max-width:320px"></div>
    <div id="opt-four">${
      rows.length
        ? `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Nom</th><th class="num">Pièces</th></tr></thead><tbody>${rows
            .map(n => {
              const open = S.fourOpen === n,
                c = cnt.get(norm(n)) || 0;
              const ps = open
                ? db.pieces
                    .filter(p => [p.fabricant, p.fournisseur, ...(p.fours || [])].some(x => x && norm(x) === norm(n)))
                    .sort((a, b) => coll.compare(a.designation, b.designation))
                : [];
              return `<tr class="four-row ${open ? 'open' : ''}" data-act="four-open" data-name="${esc(n)}" tabindex="0"><td><span class="fr-n"><span class="chev ${open ? 'open' : ''}">${icon('chev')}</span>${esc(n)}</span></td><td class="num qty">${c || ''}</td></tr>
      ${
        open
          ? `<tr class="four-sub"><td colspan="2"><div class="four-tools"><button class="btn small" data-act="four-pieces" data-name="${esc(n)}">${icon('box')}Ouvrir dans Pièces</button>${rc.get(n) || 0 ? `<button class="btn small" data-act="four-ints" data-name="${esc(n)}">${icon('report')}${nbs(rc.get(n), 'rapport', 'rapports')}</button>` : ''}<button class="btn small" data-act="edit-four" data-name="${esc(n)}">${icon('edit')}Renommer</button><button class="btn small ghost" data-act="four-arch" data-name="${esc(n)}">${icon('archive')}Archiver</button></div>
        ${
          ps.length
            ? `<div class="four-list">${ps
                .slice(0, 200)
                .map(p => {
                  const mp = mainPlace(p);
                  return `<button class="four-p" data-act="goto" data-view="pieces" data-id="${p.id}"><span class="pid">${esc(p.ref)}</span><span class="t">${esc(p.designation)}</span>${mp ? plate(mp, false) : ''}<span class="q">${num(dispo(p))} <small>${esc(p.unite)}</small></span></button>`;
                })
                .join(
                  ''
                )}${ps.length > 200 ? `<p class="list-note">${nbs(ps.length - 200, 'autre', 'autres')} : « Ouvrir dans Pièces » pour tout voir.</p>` : ''}</div>`
            : '<p class="empty-line" style="padding:8px 0">Aucune pièce reliée</p>'
        }</td></tr>`
          : ''
      }`;
            })
            .join('')}</tbody></table></div>`
        : `<div class="pad">${empty('Aucun fournisseur', '')}</div>`
    }</div>
    ${
      db.listes.fournArch.length
        ? `<details class="arch-sec"><summary>${icon('archive')}Fournisseurs archivés <span class="muted">${db.listes.fournArch.length}</span></summary>${[
            ...db.listes.fournArch
          ]
            .sort(coll.compare)
            .map(
              n =>
                `<div class="arch-line"><span class="t">${esc(n)}</span><button class="btn small" data-act="four-unarch" data-name="${esc(n)}">Restaurer</button>${canDel() ? `<button class="link danger" data-act="four-del" data-name="${esc(n)}">Supprimer</button>` : ''}</div>`
            )
            .join('')}</details>`
        : ''
    }</section>`;
};
/* Relie chaque pièce aux fournisseurs dont le nom apparaît dans sa désignation ou ses notes (à appeler dans tx) */
function linkFournisseurs() {
  const nz = t =>
    String(t || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const SUF = /\b(ag|sa|gmbh|s\.?r\.?l\.?|sarl|sàrl|ltd|inc|co|kg|sas|bv|spa|ab|oy)\b\.?/gi;
  const long = new Map(),
    acro = new Map();
  for (const n of db.listes.fournisseurs) {
    const c = nz(n)
      .replace(SUF, '')
      .replace(/[^a-z0-9&+ -]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (c.length >= 4) {
      if (!long.has(c)) long.set(c, n);
    } else {
      const a = n.replace(SUF, '').trim();
      if (/^[A-Z0-9&]{3,4}$/.test(a) && !acro.has(a)) acro.set(a, n);
    }
  }
  const esc2 = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const RL = long.size
    ? new RegExp(
        '(?<![a-z0-9])(' +
          [...long.keys()]
            .sort((a, b) => b.length - a.length)
            .map(esc2)
            .join('|') +
          ')(?![a-z0-9])',
        'g'
      )
    : null;
  const RA = acro.size
    ? new RegExp(
        '(?<![A-Za-z0-9])(' +
          [...acro.keys()]
            .sort((a, b) => b.length - a.length)
            .map(esc2)
            .join('|') +
          ')(?![A-Za-z0-9])',
        'g'
      )
    : null;
  let np = 0;
  for (const p of db.pieces) {
    const raw = `${p.designation || ''} ${p.notes || ''}`,
      txt = nz(raw),
      found = new Set();
    if (RL) for (const m of txt.matchAll(RL)) found.add(long.get(m[1]));
    if (RA) for (const m of raw.matchAll(RA)) found.add(acro.get(m[1]));
    const list = [...found].sort(coll.compare);
    if (list.length) {
      np++;
      if (!p.fournisseur) p.fournisseur = list[0];
    }
    if (list.length || p.fours) p.fours = list;
  }
  return np;
}
function fourDialog(name) {
  const isNew = name == null;
  dialog({
    title: isNew ? 'Nouveau fournisseur' : 'Modifier le fournisseur',
    body: `<label>Nom<input name="nom" value="${esc(name || '')}" required placeholder="ex. SKF, Hydac, Brütsch Rüegger…"></label>`,
    del: isNew
      ? null
      : {
          label: 'Archiver',
          soft: true,
          run() {
            ACT['four-arch']({name});
          }
        },
    onSave(f) {
      const n = val(f, 'nom');
      if (!n) throw new Error('Indiquez un nom.');
      if (db.listes.fournisseurs.some(x => x !== name && norm(x) === norm(n))) throw new Error(`« ${n} » est déjà dans la liste.`);
      tx(() => {
        if (isNew) db.listes.fournisseurs.push(n);
        else {
          db.listes.fournisseurs = db.listes.fournisseurs.map(x => (x === name ? n : x));
          for (const i of db.interventions)
            if (i.intervenants.includes('four:' + name)) {
              i.intervenants = i.intervenants.map(x => (x === 'four:' + name ? 'four:' + n : x));
              if (i.snap) {
                i.snap['four:' + n] = fourSnap(n);
                delete i.snap['four:' + name];
              }
            }
          for (const p of db.pieces) {
            if (p.fabricant === name) p.fabricant = n;
            if (p.fournisseur === name) p.fournisseur = n;
            if (p.fours?.includes(name)) p.fours = p.fours.map(x => (x === name ? n : x));
          }
        }
        db.listes.fournisseurs.sort(coll.compare);
      });
      render();
      toast(isNew ? 'Fournisseur ajouté' : 'Fournisseur renommé');
    }
  });
}
OPT.historique = () => {
  if (!CLOUD.on)
    return `<section class="opt-sec"><div class="head"><h2>Historique</h2></div><div class="pad"><p>L’historique est tenu par la base partagée : il est disponible une fois connecté.</p></div></section>`;
  const f = S.jf || (S.jf = {}),
    ppl = [...new Set(Object.keys(db.reglages.moi || {}))];
  return `<section class="opt-sec"><div class="head"><h2>Historique</h2></div><div class="pad">
    <div class="ychips" role="tablist" style="padding:0;border:0;margin:8px 0">${J_TYPES.map(([k, t]) => `<button role="tab" class="ychip" data-act="jtype" data-k="${k}" aria-selected="${(f.col || '') === k}">${t}</button>`).join('')}</div>
    <div class="tools" style="margin-bottom:10px"><input type="search" data-jq placeholder="Chercher : nom, pièce, rapport…" value="${esc(f.q || '')}" style="max-width:340px" aria-label="Chercher dans l’historique"></div>
    <div data-jrn="" data-full="1"><p class="empty-line">Chargement…</p></div></div></section>`;
};
/* Nacelles : leurs noms, proposés dans la ligne « Réservation nacelles » du planning */
OPT.nacelles = () =>
  `<section class="opt-sec"><div class="head"><h2>Nacelles</h2></div><div class="pad">
    <p class="hint">Proposées dans le planning, ligne « Réservation nacelles ». Un nom changé est aussi changé dans les réservations à venir</p>
    <div class="nac-opt">${nacNames()
      .map(
        (n, i) =>
          `<span class="nac-o"><input name="nac" value="${esc(n)}" data-old="${esc(n)}" aria-label="Nacelle ${i + 1}">${toolBtn(['nac-del', 'Retirer cette nacelle', 'trash', {i}])}</span>`
      )
      .join('')}</div>
    <div class="tools"><button type="button" class="btn small" data-act="nac-add">${icon('plus')}Ajouter une nacelle</button><button type="button" class="btn small primary" data-act="nac-save">${icon('check')}Enregistrer</button></div></div></section>`;
function nacSave(list) {
  const ins = [...document.querySelectorAll('.nac-opt input[name=nac]')],
    names = list || ins.map(x => x.value.trim());
  if (!names.every(Boolean) || new Set(names).size !== names.length) return toast('Chaque nacelle a besoin d’un nom différent', 'bad');
  const ren = list ? [] : ins.map(x => [x.dataset.old, x.value.trim()]).filter(([a, b]) => a && a !== b),
    t0 = todayISO();
  tx(() => {
    for (const x of db.plan)
      if (x.who === 'row:nacelle' && x.date >= t0 && x.text)
        x.text = x.text
          .split(' · ')
          .map(part => {
            const r = ren.find(([a]) => part.startsWith(a + ' : ') || part.startsWith(a + ' ('));
            return r ? r[1] + part.slice(r[0].length) : part;
          })
          .join(' · ');
    db.reglages.nacelles = names;
  });
  render();
  toast('Nacelles enregistrées', '', true);
}
OPT.roles = () => {
  const R0 = db.reglages.resp || {},
    edit = canDel(),
    ppl = db.personnes.filter(p => live(p) && p.actif !== false).sort(persSort);
  const grps = db.listes.groupes.filter(g => g !== 'Cadres' && ppl.some(p => p.groupe === g));
  const cadres = ppl.filter(p => p.groupe === 'Cadres');
  return `<section class="opt-sec"><div class="head"><h2>Rôles</h2></div><div class="pad">
    ${edit ? '' : '<p class="hint">Seuls les cadres peuvent modifier</p>'}</div>
    <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Groupe</th><th>Responsable</th></tr></thead><tbody>
    ${grps
      .map(g => {
        const cur = R0[g] && getPers(R0[g]);
        return `<tr><td>${grpChip(g)}</td><td>${
          edit
            ? `<select class="mini" data-change="resp" data-g="${esc(g)}" aria-label="Responsable ${esc(g)}"><option value="">— Aucun —</option><optgroup label="${esc(g)}">${ppl
                .filter(p => p.groupe === g)
                .map(p => opt(p.id, persName(p), R0[g] || ''))
                .join('')}</optgroup><optgroup label="Autres">${ppl
                .filter(p => p.groupe !== g)
                .map(p => opt(p.id, persName(p) + (p.groupe ? ' · ' + p.groupe : ''), R0[g] || ''))
                .join('')}</optgroup></select>`
            : cur
              ? esc(persName(cur))
              : '<span class="muted">—</span>'
        }</td></tr>`;
      })
      .join('')}
    </tbody></table></div>
    <div class="pad"><h3 class="roles-h">Ce que chaque rôle peut faire aujourd’hui</h3>
    <dl class="roles">
      <dt>Cadres <span class="muted">(${cadres.length})</span></dt><dd>Tout, plus : supprimer définitivement, créer des accès, restaurer ou effacer la base.</dd>
      <dt>Responsables de groupe</dt><dd>Comme tout le monde pour l’instant (droits à définir)</dd>
      <dt>Tout le monde</dt><dd>Consulter, créer et modifier pièces, rapports, tâches et planning ; archiver.</dd>
    </dl></div></section>`;
};
const respOf = id =>
  Object.entries(db.reglages.resp || {})
    .filter(([, v]) => v === id)
    .map(([g]) => g);
OPT.connexion = () => {
  const c = CLOUD.cfg();
  return `<section class="opt-sec"><div class="head"><h2>Qui je suis</h2></div><div class="pad"><p class="niv-l"><span class="niv">${NIVEAUX[niveau()][0]}</span>${NIVEAUX[niveau()][1]}</p><p>${meId() ? `Vous êtes <strong>${esc(persName(getPers(meId())))}</strong>. ${NOFILTER_GRP.includes(getPers(meId()).groupe) ? 'Comme cadre / administration, vous voyez tout par défaut.' : 'À chaque ouverture, l’accueil, les tâches et les rapports sont filtrés sur vous et votre groupe ; le filtre se désactive avec « Tout le monde ». Les archives ne sont jamais filtrées.'}` : 'Personne n’est choisi : tout le monde voit tout.'}</p><div class="tools"><button class="btn" data-act="me">${icon('person')}${meId() ? 'Changer' : 'Choisir mon nom'}</button></div></div></section><section class="opt-sec"><div class="head"><h2>Connexion</h2></div><div class="pad">
    ${
      CLOUD.on
        ? `<p>Connecté en tant que <strong>${esc(CLOUD.user?.email || '')}</strong>. Les données sont partagées par tous les postes connectés.</p>
      <div class="tools"><button class="btn" data-act="password">Changer mon mot de passe</button><button class="btn" data-act="logout">Se déconnecter</button></div>`
        : `<p>Pour l’instant, les données sont enregistrées <strong>dans ce navigateur seulement</strong>. Pour les partager entre tous les postes et téléphones, renseignez la base Supabase.</p>`
    }</div></section>
  ${
    c.fixed
      ? ''
      : `<section class="opt-sec"><div class="head"><h2>Réglages Supabase</h2></div><form class="pad" data-form="cloud">
    <p class="hint">Dans Supabase : Project Settings › API. Utilisez la clé <strong>anon / public</strong>, jamais la clé « service_role ».</p>
    <label>Adresse du projet (Project URL)<input name="url" type="url" placeholder="https://xxxx.supabase.co" value="${esc(c.url)}"></label>
    <label>Clé publique (anon key)<input name="key" placeholder="eyJhbGciOi…" value="${esc(c.key)}" autocomplete="off"></label>
    <div class="tools"><button class="btn primary">Enregistrer et se connecter</button>${c.url ? '<button type="button" class="btn danger-ghost" data-act="cloud-off">Revenir aux données du navigateur</button>' : ''}</div></form></section>`
  }
  ${
    CLOUD.on && localStorage.getItem(KEY)
      ? `<section class="opt-sec"><div class="head"><h2>Transférer les données de ce navigateur</h2></div><div class="pad">
    <p>Ce navigateur contient encore les données de l’ancienne version (enregistrées localement). Vous pouvez les envoyer dans la base partagée : elles <strong>remplacent</strong> le contenu actuel de la base.</p>
    <div class="tools"><button class="btn" data-act="push-local">Envoyer dans la base…</button></div></div></section>`
      : ''
  }`;
};
/* Petite liste modifiable (unités, groupes) : réservée aux cadres */
const listBlock = (key, title, hint) =>
  `<section class="opt-sec"><div class="head"><h2>${title}</h2></div><div class="pad"><p class="hint">${esc(hint)}</p><div class="chips">${db.listes[key].map((v, i) => `<span class="c">${esc(v)}<button class="icon-btn" data-act="list-del" data-list="${key}" data-i="${i}" aria-label="Retirer ${esc(v)}">×</button></span>`).join('')}</div>
    <form class="inline-form" data-form="list-add" data-list="${key}"><input name="v" placeholder="Ajouter…" aria-label="Ajouter à ${title}"><button class="btn">Ajouter</button></form></div></section>`;
OPT.listes = () =>
  listBlock('unites', 'Unités des pièces', 'pce, m, kg…') +
  listBlock('groupes', 'Groupes de personnes', 'Les mêmes que sur le Planning Tridel');
OPT.etiquettes = () => OPT.etiq0() + (canDel() ? listBlock('unites', 'Unités des pièces', 'pce, m, kg…') : '');
OPT.etiq0 = () => `<section class="opt-sec"><div class="head"><h2>Étiquettes & QR codes</h2></div>
  <form class="pad" data-form="settings"><p>Chaque étiquette QR mène directement à la fiche de sa pièce. ${qrBase() ? `Adresse utilisée : <span class="mono">${esc(qrBase())}</span>` : '<strong>L’application est ouverte depuis un fichier sur ce PC</strong> : le QR contient pour l’instant la référence de la pièce, qui ouvre la fiche quand on la scanne dans la barre de recherche. Une fois l’application en ligne, le QR ouvrira la fiche depuis n’importe quel téléphone, automatiquement.'}</p>
    <div class="grid2"><label>Adresse de l’application (si différente)<input name="qrBase" type="url" placeholder="https://…" value="${esc(db.reglages.qrBase)}"></label>
    <label>Format d’étiquette par défaut<select name="labelFmt">${opt('sheet', 'Planche A4 · 21 étiquettes 63,5 × 38,1 mm', db.reglages.labelFmt)}${opt('roll', 'Étiqueteuse · 62 × 29 mm', db.reglages.labelFmt)}</select></label></div>
    <div><button class="btn primary">Enregistrer</button></div></form></section>`;
OPT.donnees =
  () => `<section class="opt-sec"><div class="head"><h2>Sauvegarde</h2></div><div class="pad"><p>${CLOUD.on ? 'Les données sont dans la base partagée. Une copie de sauvegarde téléchargée de temps en temps reste une bonne précaution.' : 'Les données restent dans ce navigateur, sur ce poste. Exportez régulièrement une sauvegarde : elle permet de restaurer les données ou de les passer sur un autre ordinateur.'}</p>
    <div class="tools"><button class="btn primary" data-act="export-json">${icon('save')}Exporter la sauvegarde</button>${canDel() ? '<button class="btn" data-act="import-json">Restaurer une sauvegarde…</button>' : ''}</div>${canDel() ? '' : '<p class="hint">Restaurer une sauvegarde est réservé aux cadres</p>'}</div></section>
  <section class="opt-sec"><div class="head"><h2>Exports pour Excel</h2></div><div class="pad"><p>Fichiers Excel (.xlsx). Chaque liste (pièces, rapports, tâches, installation) s’exporte aussi depuis son menu « Plus », avec les filtres en cours.</p>
    <div class="tools"><button class="btn" data-act="export-csv-stock">Stock par emplacement</button><button class="btn" data-act="export-csv-int">Rapports</button><button class="btn" data-act="export-csv-kks">Liens pièces ↔ KKS</button></div></div></section>
  ${
    !canDel()
      ? ''
      : `<section class="opt-sec"><div class="head"><h2>Réinitialiser</h2></div><div class="pad"><p>${db.meta.demo ? 'Les données actuelles sont des exemples. Effacez-les pour commencer avec vos vraies données.' : CLOUD.on ? 'Efface toutes les données de la base partagée, pour tout le monde.' : 'Efface toutes les pièces, emplacements, personnes, repères et rapports de ce navigateur.'}</p>
    <div class="tools">${db.meta.demo ? '<button class="btn" data-act="clear-demo">Effacer les exemples</button>' : '<button class="btn danger-ghost" data-act="clear-all">Tout effacer…</button>'}${CLOUD.on ? '' : '<button class="btn" data-act="load-demo">Recharger les exemples</button>'}</div></div></section>`
  }`;
VIEWS.options = {
  shell: () => `<header class="page-head"><h1>Options</h1></header>
    <div class="opt"><nav class="opt-nav" aria-label="Sections des options">${(() => {
      const cur = optCur();
      return optGroups()
        .map(
          ([g, items]) =>
            `<p class="opt-grp">${esc(g)}</p>${items
              .map(([k, t, ic]) =>
                k === '@kks'
                  ? `<button data-act="nav" data-view="kks" title="Fiche de chaque équipement : rapports, travaux et pièces">${icon(ic)}${t}</button>`
                  : `<button data-act="opt" data-sec="${k}" aria-current="${cur === k}">${icon(ic)}${t}</button>`
              )
              .join('')}`
        )
        .join('');
    })()}</nav>
    <div class="opt-body">${OPT[optCur()]()}</div></div>`,
  list: () => '',
  detail: () => ''
};
