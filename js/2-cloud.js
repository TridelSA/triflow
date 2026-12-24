'use strict';
/* TriFlow — Base partagée Supabase : COLS, CLOUD (chargement, cache, enregistrement, temps réel). (Fichiers chargés dans l'ordre par index.html.) */
/* =====================================================================
   BASE PARTAGÉE (Supabase)
   Renseignez l'adresse du projet et la clé publique ici, ou dans Options › Connexion.
   Sans elles, l'application fonctionne comme avant, avec les données dans ce navigateur.
   ===================================================================== */
const SUPABASE_URL = 'https://gzwmoevwapliqremrqpp.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Mslbg2kd3UQp5lhVkhrXkA_XXN2H9vK';
const SUPABASE_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.js';
/* Copie locale de la base (IndexedDB) : le site s'ouvre tout de suite, puis ne télécharge que ce qui a changé */
const IDB = {
  h: null,
  open() {
    return (
      this.h ||
      (this.h = new Promise((ok, ko) => {
        const r = indexedDB.open('triflow-cache', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      }))
    );
  },
  async get(k) {
    try {
      const d = await this.open();
      return await new Promise(ok => {
        const r = d.transaction('kv').objectStore('kv').get(k);
        r.onsuccess = () => ok(r.result || null);
        r.onerror = () => ok(null);
      });
    } catch (e) {
      return null;
    }
  },
  async set(k, v) {
    try {
      const d = await this.open();
      await new Promise(ok => {
        const t = d.transaction('kv', 'readwrite');
        t.objectStore('kv').put(v, k);
        t.oncomplete = ok;
        t.onerror = ok;
      });
    } catch (e) {}
  },
  async del(k) {
    try {
      const d = await this.open();
      await new Promise(ok => {
        const t = d.transaction('kv', 'readwrite');
        t.objectStore('kv').delete(k);
        t.oncomplete = ok;
        t.onerror = ok;
      });
    } catch (e) {}
  }
};
const COLS = ['salles', 'lieux', 'personnes', 'kks', 'pieces', 'interventions', 'mouvements', 'taches', 'histo', 'plan'];
/* Coupure de réseau (« Load failed » = Safari / iPhone) ; base saturée ou trop lente */
const NET_RE = /fetch|network|load failed|connection/i,
  SAT_RE = /timeout|timed out|57014|50[234]|PGRST003/i;
const errTxt = e => `${e?.code || ''} ${e?.status || ''} ${e?.message || e || ''}`;
const waitMs = ms => new Promise(r => setTimeout(r, ms));
const CLOUD = {
  on: false,
  sb: null,
  user: null,
  synced: new Map(),
  revs: new Map(),
  pushing: false,
  again: false,
  timer: null,
  state: 'ok',
  cfg() {
    let c = {};
    try {
      c = JSON.parse(localStorage.getItem('gmao-cloud') || '{}');
    } catch (e) {}
    return {url: (SUPABASE_URL || c.url || '').trim(), key: (SUPABASE_KEY || c.key || '').trim(), fixed: !!SUPABASE_URL};
  },
  /* Fusion à trois : base = dernière version connue, local = ma version, remote = celle de la base.
     Ce que j'ai changé l'emporte champ par champ ; le reste vient de la base (descend dans config › reglages › comptes). */
  mergeDoc(base, local, remote, depth = 0) {
    const obj = x => x && typeof x === 'object' && !Array.isArray(x);
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    if (!obj(local) || !obj(remote)) return same(local, base) ? remote : local;
    const out = {...remote};
    for (const k of new Set([...Object.keys(local), ...Object.keys(obj(base) ? base : {})])) {
      const lv = local[k],
        bv = obj(base) ? base[k] : undefined;
      if (same(lv, bv)) continue;
      if (lv === undefined) delete out[k];
      else out[k] = depth < 3 && obj(lv) && obj(remote[k]) ? this.mergeDoc(bv, lv, remote[k], depth + 1) : lv;
    }
    return out;
  },
  putLocal(c, v) {
    this.ver = (this.ver || 0) + 1;
    if (c === 'config') Object.assign(db, {meta: v.meta, reglages: v.reglages, listes: v.listes});
    else if (db[c]) {
      const i = db[c].findIndex(x => x.id === v.id);
      if (i >= 0) db[c][i] = v;
      else db[c].push(v);
    }
  },
  async resolve(c, id) {
    const k = c + '|' + id;
    const {data, error} = await this.sb.from('docs').select('collection,id,data,rev').eq('collection', c).in('id', [id]);
    if (error) throw error;
    const r = (data || [])[0],
      base = this.synced.has(k) ? JSON.parse(this.synced.get(k)) : null,
      local = this.docsOf(db).get(k);
    if (!r) {
      this.revs.delete(k);
      this.synced.delete(k);
      return;
    }
    this.revs.set(k, r.rev);
    this.synced.set(k, JSON.stringify(r.data));
    if (local) this.putLocal(c, this.mergeDoc(base, JSON.parse(JSON.stringify(local)), r.data));
  },
  docsOf(d) {
    const m = new Map();
    for (const c of COLS) for (const x of d[c] || []) m.set(c + '|' + x.id, x);
    m.set('config|main', {version: d.version, meta: d.meta, reglages: d.reglages, listes: d.listes});
    return m;
  },
  status(st) {
    this.state = st || this.state;
    const el = $('#sync');
    if (!el) return;
    const txt =
      {
        sync: 'Mise à jour…',
        ok: 'Enregistré',
        saving: 'Enregistrement…',
        offline: 'Hors ligne : modifications en attente',
        error: 'Erreur d’enregistrement'
      }[this.state] || '';
    el.textContent = txt;
    el.dataset.state = this.state;
    const h = $('#hsync');
    if (h) {
      h.hidden = !txt;
      h.dataset.state = this.state;
      h.title = txt;
      h.querySelector('span').textContent = {offline: 'Hors ligne', error: 'Erreur', sync: 'Mise à jour…', saving: ''}[this.state] || '';
    }
  },
  schedule() {
    clearTimeout(this.timer);
    this.status('saving');
    this.unsent = true;
    this.savePend();
    this.timer = setTimeout(() => this.push(), 120);
  },
  /* Copie de l'appareil tenue à jour (ce qui est parti dans la base, ce que les collègues ont changé) :
     après une panne, une page rechargée montre la dernière version, pas celle du matin */
  saveCache() {
    clearTimeout(this.ct);
    this.ct = setTimeout(() => {
      if (!this.user || !this.synced.size) return;
      try {
        const rows = [];
        for (const [k, j] of this.synced) {
          const p = k.indexOf('|');
          rows.push({collection: k.slice(0, p), id: k.slice(p + 1), data: JSON.parse(j), rev: this.revs.get(k) || 0});
        }
        IDB.set(this.cacheKey(), {rows, at: Date.now()});
      } catch (e) {}
    }, 8000);
  },
  /* Page qu'on ferme : copie instantanée (synchrone, localStorage) des seules fiches pas encore envoyées,
     au cas où la copie complète (IndexedDB, asynchrone) n'aurait pas le temps de s'écrire. Relue au démarrage (pendMini). */
  miniKey() {
    return 'tf-pend:' + this.cacheKey();
  },
  savePendSync() {
    if (!this.unsent || !this.user) return;
    try {
      const out = [],
        cur = this.docsOf(db);
      for (const [k, v] of cur) {
        const j = JSON.stringify(v);
        if (this.synced.get(k) !== j) out.push([k, v]);
      }
      for (const k of this.synced.keys()) if (!cur.has(k) && !k.startsWith('carte|')) out.push([k, null]);
      if (out.length) localStorage.setItem(this.miniKey(), JSON.stringify({at: Date.now(), d: out}));
    } catch (e) {}
  },
  /* Au démarrage : repose les fiches de la copie instantanée sur la page (la plus récente l'emporte) */
  pendMini() {
    let m = null;
    try {
      m = JSON.parse(localStorage.getItem(this.miniKey()) || 'null');
    } catch (e) {}
    if (!m || !Array.isArray(m.d) || !m.d.length) return 0;
    for (const [k, v] of m.d) {
      const c = k.slice(0, k.indexOf('|')),
        id = k.slice(k.indexOf('|') + 1);
      if (v) this.putLocal(c, v);
      else if (db[c]) db[c] = db[c].filter(x => x.id !== id);
    }
    this.unsent = true;
    return m.d.length;
  },
  /* Copie de ce qui n'est pas encore dans la base, gardée sur l'appareil à CHAQUE modification
     (0,5 s après la dernière ; tout de suite si now) : une page fermée ou rechargée pendant une panne ne perd rien */
  savePend(now = false) {
    clearTimeout(this.pt);
    const go = () => {
      if (!this.unsent || !this.user) return Promise.resolve();
      try {
        return IDB.set(this.pendKey(), {db: JSON.parse(JSON.stringify(db)), at: Date.now()});
      } catch (e) {
        return Promise.resolve();
      }
    };
    if (now) return go();
    this.pt = setTimeout(go, 500);
    return Promise.resolve();
  },
  /* Modifications faites sans réseau, gardées sur l'appareil jusqu'à leur envoi */
  pendKey() {
    return 'pend:' + this.cacheKey();
  },
  /* Démarrage depuis la copie locale, en gardant l'état « déjà envoyé » pour pouvoir envoyer la différence plus tard */
  async fromCacheKeep() {
    const c = await IDB.get(this.cacheKey());
    if (!c || !Array.isArray(c.rows) || !c.rows.length) return null;
    return this.build(c.rows).d;
  },
  cacheKey() {
    return 'snap:' + (this.cfg().url || '') + ':' + (this.user?.email || '');
  },
  /* Toute la table (sauf le journal), par pages de 1000. Si la base donne le total, 4 pages partent en même temps
     (premier chargement d'un poste nettement plus rapide) et onProg(reçues, total) fait avancer la barre. */
  async fetchAll(cols, onProg) {
    /* Une page ; base lente (délai dépassé) ou coupure brève : jusqu'à 3 nouveaux essais */
    const page = async (from, essai = 0) => {
      const {data, error} = await this.sb
        .from('docs')
        .select(cols)
        .neq('collection', 'journal')
        .neq('collection', 'carte')
        .order('collection')
        .order('id')
        .range(from, from + 999);
      if (error) {
        if (essai < 3 && (NET_RE.test(errTxt(error)) || SAT_RE.test(errTxt(error)))) {
          await waitMs(800 * (essai + 1));
          return page(from, essai + 1);
        }
        throw error;
      }
      return data || [];
    };
    let total = null;
    try {
      /* Total estimé (instantané) : sert à la barre d'avancement et au nombre de pages ; la suite est rattrapée plus bas */
      const {count, error} = await this.sb
        .from('docs')
        .select('id', {count: 'estimated', head: true})
        .neq('collection', 'journal')
        .neq('collection', 'carte');
      if (!error && typeof count === 'number') total = count;
    } catch (e) {}
    const rows = [];
    if (total === null) {
      for (let from = 0; ; from += 1000) {
        const d = await page(from);
        rows.push(...d);
        onProg?.(rows.length, null);
        if (d.length < 1000) break;
      }
      return rows;
    }
    const n = Math.max(1, Math.ceil(total / 1000)),
      out = new Array(n);
    let next = 0,
      got = 0;
    const worker = async () => {
      while (next < n) {
        const i = next++;
        out[i] = await page(i * 1000);
        got += out[i].length;
        onProg?.(got, total);
      }
    };
    await Promise.all(Array.from({length: Math.min(3, n)}, worker));
    for (const d of out) rows.push(...d);
    /* Des fiches ajoutées pendant le chargement : on prend la suite */
    for (let from = n * 1000, last = out[n - 1]; last.length === 1000; from += 1000) {
      last = await page(from);
      rows.push(...last);
    }
    return rows;
  },
  async loadAll() {
    const cache = await IDB.get(this.cacheKey());
    let rows;
    if (cache && Array.isArray(cache.rows) && cache.rows.length) {
      const idx = await this.fetchAll('collection,id,rev'),
        cm = new Map(cache.rows.map(r => [r.collection + '|' + r.id, r]));
      const need = idx.filter(r => cm.get(r.collection + '|' + r.id)?.rev !== r.rev),
        got = new Map();
      const byCol = new Map();
      for (const r of need) {
        if (!byCol.has(r.collection)) byCol.set(r.collection, []);
        byCol.get(r.collection).push(r.id);
      }
      for (const [c, ids] of byCol)
        for (let i = 0; i < ids.length; i += 150) {
          let data, error;
          for (let essai = 0; ; essai++) {
            ({data, error} = await this.sb
              .from('docs')
              .select('collection,id,data,rev')
              .eq('collection', c)
              .in('id', ids.slice(i, i + 150)));
            if (!error) break;
            if (essai >= 3 || !(NET_RE.test(errTxt(error)) || SAT_RE.test(errTxt(error)))) throw error;
            await waitMs(800 * (essai + 1));
          }
          for (const r of data) got.set(r.collection + '|' + r.id, r);
        }
      rows = idx.map(r => got.get(r.collection + '|' + r.id) || cm.get(r.collection + '|' + r.id)).filter(Boolean);
    } else rows = await this.fetchAll('collection,id,data,rev', (n, t) => typeof loadProgress === 'function' && loadProgress(n, t));
    IDB.set(this.cacheKey(), {rows, at: Date.now()});
    return this.build(rows);
  },
  build(rows) {
    const d = blank();
    let cfg = null;
    this.synced.clear();
    this.revs.clear();
    for (const r of rows) {
      const k = r.collection + '|' + r.id;
      this.revs.set(k, r.rev);
      this.synced.set(k, JSON.stringify(r.data));
      if (r.collection === 'config') cfg = r.data;
      else if (d[r.collection]) d[r.collection].push(r.data);
    }
    if (cfg)
      Object.assign(d, {
        version: cfg.version,
        meta: cfg.meta || d.meta,
        reglages: cfg.reglages || d.reglages,
        listes: cfg.listes || d.listes
      });
    d.mouvements.sort((a, b) => b.date.localeCompare(a.date));
    return {d, empty: !rows.length};
  },
  /* Affichage immédiat depuis la copie locale (lecture seule le temps de la mise à jour) */
  async fromCache() {
    const c = await IDB.get(this.cacheKey());
    if (!c || !Array.isArray(c.rows) || !c.rows.length) return null;
    const b = this.build(c.rows);
    this.synced.clear();
    this.revs.clear();
    return b.d;
  },
  async push() {
    if (this.pushing) {
      this.again = true;
      return;
    }
    this.pushing = true;
    try {
      do {
        this.again = false;
        const cur = this.docsOf(db),
          changes = [];
        for (const [k, v] of cur) {
          const j = JSON.stringify(v);
          if (this.synced.get(k) !== j) changes.push({k, j, v});
        }
        /* « Modifié par » : seulement pour les vraies modifications (pas les imports ni les mises à jour en masse) */
        {
          const per = new Map();
          for (const x of changes) {
            const c = x.k.slice(0, x.k.indexOf('|'));
            per.set(c, (per.get(c) || 0) + 1);
          }
          for (const x of changes) {
            const c = x.k.slice(0, x.k.indexOf('|'));
            if (c !== 'config' && this.user?.email && !this.auto && per.get(c) <= 40) {
              x.v._by = this.user.email;
              x.v._at = new Date().toISOString();
              x.j = JSON.stringify(x.v);
            }
          }
        }
        for (const k of this.synced.keys()) if (!cur.has(k) && !k.startsWith('carte|')) changes.push({k, del: true});
        if (!changes.length) break;
        let jr = [];
        try {
          jr = JRN.entries(changes, this.synced, this.auto);
        } catch (e) {}
        this.auto = false;
        let conflict = false;
        for (let i = 0; i < changes.length; i += 400) {
          const part = changes.slice(i, i + 400);
          const payload = part.map(x => {
            const p = x.k.indexOf('|');
            return {c: x.k.slice(0, p), id: x.k.slice(p + 1), rev: this.revs.get(x.k) || 0, del: !!x.del, data: x.del ? null : x.v};
          });
          const {error} = await this.sb.rpc('save_docs', {changes: payload});
          if (error) {
            /* Même fiche modifiée ailleurs au même moment : on fusionne (ce que j'ai changé + ce que l'autre a changé)
               et on renvoie, sans recharger toute la base ni perdre le reste du paquet */
            const cm = /GMAO_CONFLIT (\S+?)\/(\S+)/.exec(error.message || '');
            if (cm && (this.retry = (this.retry || 0) + 1) <= 6) {
              await this.resolve(cm[1], cm[2]);
              this.again = true;
              conflict = true;
              break;
            }
            if (/GMAO_CONFLIT/.test(error.message || '')) {
              this.retry = 0;
              const {d} = await this.loadAll();
              db = migrate(d);
              render();
              toast(
                'Quelqu’un a modifié la même fiche au même moment. Les données à jour ont été rechargées : refaites votre dernière modification.',
                'bad'
              );
              this.status('ok');
              this.pushing = false;
              return;
            }
            throw error;
          }
          for (const x of part) {
            if (x.del) {
              this.synced.delete(x.k);
              this.revs.delete(x.k);
            } else {
              this.synced.set(x.k, x.j);
              this.revs.set(x.k, (this.revs.get(x.k) || 0) + 1);
            }
          }
        }
        if (!conflict) JRN.write(jr);
        jr = [];
        if (conflict) {
          clearTimeout(this.rt);
          this.rt = setTimeout(() => render(), 60);
        }
      } while (this.again);
      this.retry = 0;
      this.pfails = 0;
      this.status('ok');
      this.unsent = false;
      clearTimeout(this.pt);
      IDB.del(this.pendKey());
      try {
        localStorage.removeItem(this.miniKey());
      } catch (e) {}
      this.saveCache();
    } catch (e) {
      this.unsent = true;
      this.savePend(true);
      clearTimeout(this.timer);
      /* 5 s, puis de plus en plus espacé (1 min au plus) : une base saturée n'est pas relancée sans arrêt */
      const n = (this.pfails = (this.pfails || 0) + 1);
      const net = NET_RE.test(errTxt(e)) && !SAT_RE.test(errTxt(e));
      /* une coupure d'un instant ne s'annonce pas : un nouvel essai tout de suite, « Hors ligne » seulement s'il rate aussi */
      if (n === 1 && net) this.timer = setTimeout(() => this.push(), 1200);
      else {
        this.status(navigator.onLine === false || net || SAT_RE.test(errTxt(e)) ? 'offline' : 'error');
        this.timer = setTimeout(() => this.push(), Math.min(60000, 5000 * 2 ** (n - 1 - (net ? 1 : 0))));
      }
    }
    this.pushing = false;
  },
  applyRemote(ev) {
    const row = ev.new && ev.new.collection ? ev.new : ev.old;
    if (!row || !row.collection) return;
    if (row.collection === 'carte') {
      GPS.t++;
      GPS.f = null;
      if (S.view === 'gps') gpsLoad();
      return;
    }
    if (row.collection === 'journal') {
      clearTimeout(this.jt);
      this.jt = setTimeout(() => {
        if ($('[data-jrn]')) jrnRefresh();
        filRefresh();
      }, 400);
      return;
    }
    const k = row.collection + '|' + row.id;
    if (ev.eventType === 'DELETE') {
      if (!this.synced.has(k)) return;
      this.synced.delete(k);
      this.revs.delete(k);
      if (db[row.collection]) db[row.collection] = db[row.collection].filter(x => x.id !== row.id);
      this.ver = (this.ver || 0) + 1;
    } else {
      if ((ev.new.rev || 0) <= (this.revs.get(k) || 0)) return;
      const base = this.synced.has(k) ? JSON.parse(this.synced.get(k)) : null,
        local = this.docsOf(db).get(k);
      this.revs.set(k, ev.new.rev);
      this.ver = (this.ver || 0) + 1;
      this.synced.set(k, JSON.stringify(ev.new.data));
      if (row.collection === 'config') {
        const m = local ? this.mergeDoc(base, JSON.parse(JSON.stringify(local)), ev.new.data) : ev.new.data;
        Object.assign(db, {meta: m.meta, reglages: m.reglages, listes: m.listes});
      } else if (db[row.collection]) {
        const arr = db[row.collection],
          i = arr.findIndex(x => x.id === row.id);
        const mine = local && base && JSON.stringify(local) !== JSON.stringify(base);
        const v = mine ? this.mergeDoc(base, JSON.parse(JSON.stringify(local)), ev.new.data) : ev.new.data;
        if (i >= 0) arr[i] = v;
        else row.collection === 'mouvements' ? arr.unshift(v) : arr.push(v);
      }
    }
    this.saveCache();
    clearTimeout(this.rt);
    // une case du planning en cours d'écriture n'est pas effacée : on attend qu'elle soit fermée
    const go = () => {
      if (document.querySelector('dialog[open]')) this.dirty = true;
      else if (document.querySelector('.pinl')) this.rt = setTimeout(go, 400);
      else render();
    };
    this.rt = setTimeout(go, 100);
  }
};
