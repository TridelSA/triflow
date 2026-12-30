#!/usr/bin/env python3
"""
Tests automatiques de TriFlow (navigateur réel, fausse base, données inventées).

    pip install playwright && playwright install chromium   # une seule fois
    python3 outils/tests/test.py            # depuis la racine du dépôt
    python3 outils/tests/test.py --captures # garde aussi des captures dans outils/tests/captures/

Le script lance un petit serveur local, ouvre index.html avec une fausse base Supabase
(supabase-factice.js) et un faux Planning Tridel (personnes inventées), crée quelques fiches,
fait le tour des pages sur ordinateur et sur téléphone, vérifie quelques parcours
et s'arrête en erreur à la moindre erreur JavaScript.
"""
import re, asyncio, datetime, functools, http.server, json, os, sys, threading, time
T0 = time.time()

RACINE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ICI = os.path.dirname(os.path.abspath(__file__))
CAPTURES = '--captures' in sys.argv
REFERENCE = '--reference' in sys.argv          # enregistre les captures actuelles comme nouvelle référence
STRICT = '--strict' in sys.argv                # échoue si une capture a changé par rapport à la référence
if REFERENCE: CAPTURES = True
REF_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'reference')
# Date et heure figées (le temps avance mille fois moins vite) : les captures sont comparables d'un jour à l'autre
HEURE_FIXE = '2026-11-04T09:30:00'
PORT = 8799

def serveur():
    class Muet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(Muet, directory=RACINE)
    s = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

def faux_planning(annee):
    """Planning Tridel inventé : quelques personnes par groupe, codes sur toute l'année."""
    groupes = {'Électricien': ['ALPHA', 'BRAVO'], 'Automaticien': ['CHARLIE'], 'Mécanicien': ['DELTA', 'ECHO', 'FOXTROT'],
               'Intendance': ['GOLF', 'HOTEL'], 'Chauffeurs-grutiers': ['INDIA'], 'Cadres': ['JULIETT', 'TESTEUR']}
    d0 = datetime.date(annee, 1, 1); jours = [(d0 + datetime.timedelta(i)) for i in range(366) if (d0 + datetime.timedelta(i)).year == annee]
    emp = []
    for g, noms in groupes.items():
        for i, n in enumerate(noms):
            pl = {}
            for d in jours:
                if d.weekday() >= 5: continue
                code = 'R'
                if n == 'ECHO': code = 'VA'                       # en vacances toute l'année : masqué du planning
                elif n == 'BRAVO' and d.weekday() == 2: code = 'MC'
                elif n == 'DELTA' and d.weekday() < 2: code = 'RM'
                elif n == 'FOXTROT' and d.weekday() == 4: code = 'PIQ'   # de piquet le vendredi
                elif n == 'INDIA': code = ['CA', 'PO', 'EN', 'R', 'CA'][d.weekday()]   # chauffeur : camion, portes, entretien
                pl[d.isoformat()] = code
            emp.append({'nom': n, 'categorie': g, 'planning': pl, 'commentaires': {}})
    return json.dumps({'annee': annee, 'employes': emp})

async def logo_fixe(route):
    """Le logo sans son animation d'ouverture : captures toujours identiques."""
    svg = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'logo.svg'), encoding='utf-8').read()
    await route.fulfill(content_type='image/svg+xml', body=re.sub(r'<style>.*?</style>', '', svg))


async def main():
    from playwright.async_api import async_playwright
    srv = serveur()
    factice = open(os.path.join(ICI, 'supabase-factice.js'), encoding='utf-8').read()
    erreurs, echecs = [], []
    if CAPTURES: os.makedirs(os.path.join(ICI, 'captures'), exist_ok=True)
    def ok(cond, msg):
        print((f'{time.time() - T0:6.0f}s' if os.environ.get('TEMPS') else '') + ('  ✓ ' if cond else '  ✗ ') + msg, flush=True)
        if not cond: echecs.append(msg)
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": "/opt/pw-browsers/chromium"} if os.path.isfile("/opt/pw-browsers/chromium") else {}))
        pg = await b.new_page(viewport={'width': 1300, 'height': 820})
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept() if d.type == 'beforeunload' else d.dismiss()))  # « modifications pas envoyées » : on recharge quand même
        pg.on('pageerror', lambda e: erreurs.append(str(e)))
        await pg.add_init_script(f"""(() => {{ const R = Date, base = new R('{HEURE_FIXE}').getTime(), t0 = R.now();
          class D extends R {{ constructor(...a) {{ super(...(a.length ? a : [base + Math.floor((R.now() - t0) / 1000)])); }} static now() {{ return base + Math.floor((R.now() - t0) / 1000); }} }}
          window.Date = D; }})()""")
        await pg.route('**/logo.svg*', logo_fixe)
        await pg.route('**/supabase.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=factice))
        await pg.route('**/planning/planning-*.json', lambda r: r.fulfill(status=200, content_type='application/json', body=faux_planning(int(r.request.url.split('planning-')[1][:4]))))
        # Prévisions météo inventées (16 jours dès le 4.11.2026) : beau lundi et mardi, pluie mercredi, orage jeudi…
        def fausse_meteo(route):
            import datetime as _dt
            if 'meteoswiss_icon_ch2' in route.request.url and 'forecast_days=6' in route.request.url:
                # MétéoSuisse (ICON-CH2) : 5 jours, le 6e vide ; mêmes temps, 1 degré de plus
                t0 = _dt.date(2026, 11, 4); jours = [(t0 + _dt.timedelta(days=i)).isoformat() for i in range(6)]
                codes = [1, 2, 3, 61, 0, None]
                return route.fulfill(status=200, content_type='application/json', body=json.dumps({'daily': {'time': jours, 'weather_code': codes,
                    'temperature_2m_max': [13 - i % 5 for i in range(5)] + [None], 'temperature_2m_min': [3 - i % 4 for i in range(5)] + [None],
                    'precipitation_probability_max': [80 if (c or 0) >= 51 else 10 for c in codes[:5]] + [None], 'precipitation_sum': [6 if (c or 0) >= 51 else 0 for c in codes[:5]] + [None],
                    'wind_speed_10m_max': [15] * 5 + [None]}}))
            if 'forecast_days=16' not in route.request.url: return route.abort()
            t0 = _dt.date(2026, 11, 4); jours = [(t0 + _dt.timedelta(days=i)).isoformat() for i in range(16)]
            codes = [1, 2, 3, 61, 0, 0, 1, 0, 2, 63, 95, 3, 0, 1, 2, 3]
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'daily': {'time': jours, 'weather_code': codes,
                'temperature_2m_max': [12 - i % 5 for i in range(16)], 'temperature_2m_min': [3 - i % 4 for i in range(16)],
                'precipitation_probability_max': [None if i == 8 else 80 if c >= 51 else 10 for i, c in enumerate(codes)], 'precipitation_sum': [6 if c >= 51 else 0 for c in codes],
                'wind_speed_10m_max': [15] * 16}}))
        await pg.route('**/api.open-meteo.com/**', fausse_meteo)
        # Tendance au-delà de 16 jours (prévision saisonnière, 51 calculs inventés)
        def fausse_tendance(route):
            import datetime as _dt
            t0 = _dt.date(2026, 11, 4); jours = [(t0 + _dt.timedelta(days=i)).isoformat() for i in range(35)]
            d = {'time': jours}
            for m in range(51):
                sfx = '' if m == 0 else f'_member{m:02d}'
                d['temperature_2m_max' + sfx] = [8 + m % 3] * 35; d['temperature_2m_min' + sfx] = [1] * 35; d['precipitation_sum' + sfx] = [3 if m < 35 else 0] * 35
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'daily': d}))
        await pg.route('**/seasonal-api.open-meteo.com/**', fausse_tendance)
        await pg.route('**/jsQR*', lambda r: r.fulfill(status=200, content_type='application/javascript', body='window.jsQR=()=>null;'))
        async def capture(nom):
            if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', nom + '.png'))
        async def aller(js, nom, attente=600):
            await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
            await pg.evaluate(js); await pg.wait_for_timeout(attente); await capture(nom)

        print('Connexion')
        await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.wait_for_timeout(400)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('tf-welcome', '1')"); await pg.reload(); await pg.wait_for_timeout(500)
        # Créer mon compte : réservé à @tridelsa.ch ; mot de passe oublié
        await pg.click('#gate [data-mode=signup]'); await pg.fill('#login input[name=email]', 'pirate@gmail.com'); await pg.fill('#login input[name=pw]', 'motdepasse123'); await pg.click('#login button'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("/réservé aux adresses @tridelsa/.test($('#gate .dlg-err').textContent) && !(__srv.mails || []).length"), 'inscription : adresse hors @tridelsa.ch refusée')
        await pg.fill('#login input[name=email]', 'jean.dupont@tridelsa.ch'); await pg.fill('#login input[name=pw]', 'motdepasse123'); await pg.click('#login button'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("__srv.mails?.[0]?.[0] === 'signup' && !!$('#gate .gate-ok')"), 'inscription : e-mail d’activation envoyé')
        await pg.click('#gate [data-mode=forgot]'); await pg.fill('#login input[name=email]', 'jean.dupont@tridelsa.ch'); await pg.click('#login button'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("__srv.mails?.[1]?.[0] === 'reset' && !!$('#gate .gate-ok')"), 'mot de passe oublié : lien envoyé')
        await capture('connexion')
        # Adresse sans accès (hors @tridelsa.ch, non confirmée) : refusée, déconnectée
        await pg.evaluate("window.__noAccess = true")
        await pg.fill('#login input[name=email]', 'test.testeur@exemple.ch'); await pg.fill('#login input[name=pw]', 'secret'); await pg.click('#login button'); await pg.wait_for_timeout(1200)
        ok(await pg.evaluate("!CLOUD.user && /pas accès/.test($('#gate .dlg-err').textContent)"), 'adresse sans accès : refusée')
        await pg.evaluate("window.__noAccess = false")
        await pg.fill('#login input[name=email]', 'test.testeur@exemple.ch'); await pg.fill('#login input[name=pw]', 'secret'); await pg.click('#login button')
        await pg.wait_for_timeout(2000)
        ok(await pg.evaluate("!!CLOUD.user"), 'connecté à la fausse base')
        ok(await pg.evaluate("db.personnes.length > 5"), 'personnel repris du faux Planning Tridel')
        ok(await pg.evaluate("personFromEmail('test.testeur@exemple.ch')?.nom === 'TESTEUR'"), 'personne reconnue par son e-mail')
        ok(await pg.evaluate("canDel()"), 'un cadre peut supprimer définitivement')
        ok(await pg.evaluate("(window.__cadre = false, CLOUD.cadre = false, !canDel())"), 'la liste des cadres de la base fait foi')
        await pg.evaluate("delete window.__cadre; delete CLOUD.cadre")
        await pg.evaluate("passwordDialog()"); await pg.fill('dialog[open] input[name=pw]', 'nouveau-mdp-1'); await pg.fill('dialog[open] input[name=pw2]', 'nouveau-mdp-1'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("__srv.newPw === 'nouveau-mdp-1' && !document.querySelector('dialog[open]')"), 'changer mon mot de passe')

        print('Données de test')
        await pg.evaluate("""tx(() => {
          db.salles.push({id:'s1', code:'E9.99', nom:'Magasin test'}); db.lieux.push({id:'l1', salleId:'s1', chemin:['Étagère test', 'Bac 1']});
          db.kks.push({id:'k1', code:'0ABC10AA001', designation:'Pompe de test'});
          db.pieces.push({id:'p1', ref:'90001', designation:'Contacteur 24V', fabricant:'Marque', unite:'pce', notes:'', kks:['k1'], stock:[{lieuId:'l1', qte:5}]});
          db.taches.push({id:'t1', titre:'Graissage des paliers', kksId:'k1', assign:{type:'groupe', v:'Mécanicien'}, freq:{n:1, unite:'mois'}, prochaine:isoAdd(todayISO(), -3), actif:true, kind:'rec'});
          db.taches.push({id:'t2', titre:'Changer le néon', kksId:'', assign:{type:'groupe', v:'Électricien'}, freq:{n:1, unite:'once'}, prochaine:'', actif:true, kind:'petit', prio:'haute'});
          db.interventions.push({id:'i1', num:nextNum(todayISO()), date:todayISO(), type:'', statut:'terminee', titre:'Remplacement joint', kksId:'k1', constat:'', travaux:'Joint remplacé', duree:'', intervenants:[], pieces:[]});
        })""")
        await pg.wait_for_timeout(800)
        await pg.evaluate("tx(() => addStock(getPiece('p1'), 'l1', -2, 'Sortie test', ''))"); await pg.wait_for_timeout(800)
        ok(await pg.evaluate("getPiece('p1').stock[0].qte === 3"), 'sortie de stock')
        rows = await pg.evaluate("JRN.query({}).then(r => r.map(e => e.txt))")
        ok(any('a sorti 2' in t for t in rows), 'sortie notée dans l’historique')

        await pg.evaluate("quickMove(getPiece('p1'))"); await pg.wait_for_timeout(250)
        await pg.select_option('dialog[open] select[name=rap]', 'i1'); await pg.click('dialog[open] button.qm-out'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("getPiece('p1').stock[0].qte === 2 && getInt('i1').pieces.some(x => x.pieceId === 'p1' && x.qte === 1)"), 'sortie rapide liée au rapport (pièces consommées)')
        ok(await pg.evaluate("(b => !!b?.querySelector('[data-hairline=sortie] svg path') && /pour R/.test(b.textContent))(document.querySelector('.arch-fx'))"), 'sortie : la caisse sort de l’étagère, la pièce saute sur le bon (avec le rapport)')
        await pg.evaluate("document.querySelector('.arch-fx')?._close()")
        await pg.evaluate("quickMove(getPiece('p1'))"); await pg.wait_for_timeout(250)
        await pg.click('dialog[open] .qm-step [data-q=\"1\"]'); await pg.click('dialog[open] button.qm-in'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("getPiece('p1').stock[0].qte === 4"), 'entrée rapide avec le bouton +')
        await pg.evaluate("__srv.offline = true; tx(() => { getPiece('p1').notes = 'hors ligne'; })"); await pg.wait_for_timeout(700)
        ok(await pg.evaluate("CLOUD.state === 'saving' && CLOUD.unsent"), 'coupure d’un instant : nouvel essai avant d’annoncer « Hors ligne »')
        await pg.wait_for_timeout(1500)
        ok(await pg.evaluate("CLOUD.state === 'offline' && IDB.get(CLOUD.pendKey()).then(x => !!x?.db)"), 'hors ligne : modification gardée sur l’appareil')
        await pg.evaluate("__srv.offline = false; dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(900)
        ok(await pg.evaluate("CLOUD.state === 'ok' && [...__srv.rows.values()].some(r => r.data?.notes === 'hors ligne')"), 'retour du réseau : modification envoyée')
        await pg.evaluate("""(async () => { const c = document.createElement('canvas'); c.width = 20; c.height = 20; const b = await new Promise(ok => c.toBlob(ok, 'image/png'));
          const ph = await photoUpload(new File([b], 'x.png', {type:'image/png'}), 'pieces'); tx(() => { getPiece('p1').photos = [ph]; }); S.pall = true; go('pieces', 'p1'); })()"""); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("!!document.querySelector('#detail .ph-th img[src^=\"data:\"]') && !!document.querySelector('#list .ph-row')"), 'photo d’une pièce : envoyée, affichée dans la fiche et la liste')
        # Métier : demande, points à contrôler, cause de panne, pièces de l'équipement
        await pg.evaluate("signalDialog()"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] textarea[name=titre]', 'Fuite sous la pompe'); await pg.click('dialog[open] .prio-o:has(input[name=grp])'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("db.taches.some(t => t.titre === 'Fuite sous la pompe' && t.demande && !t.demande.ok && t.kind === 'petit')"), 'signaler un problème : demande créée')
        await pg.evaluate("const t = db.taches.find(t => t.titre === 'Fuite sous la pompe'); go('taches', t.id)"); await pg.wait_for_timeout(300)
        await pg.click('#detail [data-act=dem-ok]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("db.taches.find(t => t.titre === 'Fuite sous la pompe').demande.ok === true"), 'demande acceptée par un cadre')
        await pg.evaluate("tx(() => db.taches.push({id:'t9', titre:'Contrôle pompe', kksId:'k1', assign:{type:'groupe', v:'Mécanicien'}, freq:{n:1, unite:'mois'}, prochaine:isoAdd(todayISO(), 20), actif:true, kind:'rec', rapport:'oui', points:['Niveau d’huile', 'Bruit anormal']})); interventionDialog(null, null, get('taches', 't9'))"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('dialog[open] input[name=pt]').length === 2"), 'rapport : points à contrôler en cases')
        ok(await pg.evaluate("!!document.querySelector('dialog[open] .pl-sugg [data-sugg=p1]')"), 'rapport : pièces de l’équipement proposées')
        await pg.evaluate("document.querySelector('dialog[open] details.more').open = true"); await pg.click('dialog[open] input[name=pt][value=\"0\"]')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("db.interventions.some(i => i.tacheId === 't9' && i.points.length === 2 && i.points[0].ok && !i.points[1].ok)"), 'rapport : points enregistrés (plus de cause ni de type)')
        # Historique du stock repris de CareOffice (Journal des écritures)
        ok(await pg.evaluate("""(() => { const r = coJournalRows([
            {"N° d'écriture": 45195, "Date d'écriture": '10.06.2026 10:42', "Type d'écriture": 'Entrée de marchandise', "Qté de la transaction": -2, 'Remarque': '', 'Code article': '90001'},
            {"N° d'écriture": 43499, "Date d'écriture": '30.09.2025 16:29', "Type d'écriture": 'Plus-value sur inventaire', "Qté de la transaction": 1, 'Remarque': '', 'Code article': '90001'},
            {"N° d'écriture": 43498, "Date d'écriture": '30.09.2025 16:29', "Type d'écriture": 'Inventaire', "Qté de la transaction": 4, 'Remarque': '', 'Code article': '90001'}]);
          return r.length === 3 && r[0].line.q === 2 && r[0].line.d === '2026-06-10T10:42' && r[1].line.q === 1 && r[2].line.n === 1 && r[2].line.q === 4; })()"""), 'CareOffice : écritures lues avec le bon signe')
        hj = os.path.join(ICI, 'captures', 'histo-test.json')
        open(hj, 'w', encoding='utf-8').write(json.dumps([{'a': '90001', 'ty': 15, 'q': -3, 'd': '2024-07-31 07:22', 'l': 'Tridel/E9/99 Magasin', 'who': 'Testeur', 'des': '', 'an': 0}]))
        await pg.evaluate("importHistoDialog()"); await pg.set_input_files('dialog[open] input[name=file]', hj); await pg.wait_for_timeout(400)
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("get('histo', 'p1')?.l.some(l => l.q === 3 && /Entrée de marchandise/.test(l.t))"), 'CareOffice : historique du stock importé')
        await pg.evaluate("importHistoDialog()"); await pg.set_input_files('dialog[open] input[name=file]', hj); await pg.wait_for_timeout(400)
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("get('histo', 'p1').l.filter(l => l.q === 3).length === 1"), 'CareOffice : pas de doublon à la 2e importation')
        # « Intervenant CareOffice : Ofatec » → Pour qui ? / Intervenants (onglet Entreprises)
        await pg.evaluate("""tx(() => { db.taches.push({id:'tco', titre:'Révision pompe', description:'Contrôler.\\n\\nIntervenant CareOffice : Ofatec', kksId:'', assign:{type:'groupe', v:''}, freq:{n:1, unite:'an'}, prochaine:isoAdd(todayISO(), 90), actif:true, kind:'rec'});
          db.interventions.push({id:'ico', num:'R26-900', date:todayISO(), type:'', statut:'terminee', titre:'Révision', kksId:'', constat:'Intervenant CareOffice : Ofatec', travaux:'', intervenants:[], pieces:[]}); coInterMigrate(db); })""")
        ok(await pg.evaluate("(t => t.assign.type === 'four' && t.assign.v === 'Ofatec' && t.description === 'Contrôler.' && db.listes.fournisseurs.includes('Ofatec'))(get('taches', 'tco'))"), 'CareOffice : intervenant entreprise rangé dans « Pour qui ? »')
        ok(await pg.evaluate("(i => i.intervenants.includes('four:Ofatec') && !i.constat)(get('interventions', 'ico'))"), 'CareOffice : intervenant entreprise rangé dans le rapport')
        await pg.evaluate("interventionDialog(null, null, get('taches', 'tco'))"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelector('dialog[open] [data-psel] [aria-selected=true]')?.textContent.includes('Entreprises') ?? true"), 'rapport depuis un travail d’entreprise : onglet Entreprises')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); tx(() => { db.taches = db.taches.filter(t => t.id !== 'tco'); db.interventions = db.interventions.filter(i => i.id !== 'ico'); })")
        # Modifications : cadres seulement
        ok(await pg.evaluate("(CLOUD.cadre = false, jrnBlock('x') === '') && (CLOUD.cadre = true, jrnBlock('x') !== '')"), 'Modifications : réservé aux cadres')
        await pg.evaluate("delete CLOUD.cadre")
        # Case Planning de l'accueil : qui afficher
        await pg.evaluate("S.opt='accueil'; go('options')"); await pg.wait_for_timeout(300)
        await capture('ordi-options-accueil')
        await pg.evaluate("accPlanDialog()"); await pg.wait_for_timeout(200); await pg.click('dialog[open] .sp:has(input[name=ap][value="g:Électricien"])'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        await pg.evaluate("go('accueil')"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("accPlan().label === 'Électricien' && document.querySelectorAll('.bt-l .p7 tbody tr').length > 0 && document.querySelectorAll('.bt-l .p7 thead th').length === 8 && /Auj/.test(document.querySelector('.bt-l .p7 thead th.today').textContent)"), 'accueil : planning d’un corps de métier, 7 jours dès aujourd’hui, présence écrite')
        ok(await pg.evaluate("db.reglages.comptes[meKey()].accPlan === 'g:Électricien' && !db.reglages.accPlan"), 'réglages du compte : gardés avec le compte (tous les appareils)')
        await pg.evaluate("S.opt='compte'; go('options')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.opt === 'compte' && !$('.prefs-t') && !!$('[data-act=me]')"), 'Options : Mon compte = qui je suis et connexion')
        await pg.evaluate("S.opt='affichage'; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("[...document.querySelectorAll('.opt-nav p.opt-grp')].map(p => p.textContent).join('|').startsWith('Moi|Le magasin|L’usine') && !!$('[data-act=theme]') && !!$('.acc-plan')"), 'Options : menus regroupés, Affichage = apparence + accueil + réglages')
        ok(await pg.evaluate("(S.opt = 'dessins', optCur() === 'rayons') && (S.opt = 'listes', optCur() === 'personnes')"), 'Options : anciennes pages redirigées')
        await pg.evaluate("S.opt='affichage'; render()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("[...document.querySelectorAll('.prefs-t th')].some(th => /Planning de l.accueil/.test(th.textContent)) && /Électricien/.test($('.prefs-t').textContent)"), 'Mon compte : tableau des réglages')
        await capture('ordi-accueil-planning7')
        # Ajouter une personne à la main (ex. un cadre de plus) : elle rejoint « Mon équipe »
        await pg.evaluate("go('accueil'); accPlanDialog()"); await pg.wait_for_timeout(200)
        await pg.click('dialog[open] .sp:has(input[name=ap][value=team])'); await pg.fill('dialog[open] [data-apq]', 'juliett'); await pg.click('dialog[open] .ap-list label:not([hidden]) input'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("accPlan().ppl.some(p => p.nom === 'JULIETT') && /juliett/i.test(document.querySelector('.bt-l .p7').textContent) && !document.querySelector('.p7-leg')"), 'accueil : personne ajoutée à la main dans Mon équipe, sans légende')
        await pg.evaluate("accPlanDialog()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelectorAll('dialog[open] input[name=pp]:checked').length === myTeam().length && [...document.querySelectorAll('dialog[open] input[name=pp]:checked')].some(x => getPers(x.value).nom === 'JULIETT')"), 'Qui afficher : les personnes de Mon équipe sont cochées')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); setPref('accTeam', null); setPref('accPlus', '')")
        await pg.evaluate("setPref('accPlan', '')")
        # Responsable de deux groupes : par défaut, l'accueil montre moi + mes deux groupes ensemble
        ok(await pg.evaluate("""(() => { const me = meId(); tx(() => { db.reglages.resp = {...(db.reglages.resp || {}), 'Électricien': me, 'Mécanicien': me}; });
          const a = accPlan(), g = new Set(a.ppl.map(p => p.groupe)); const r = a.key === 'team' && g.has('Électricien') && g.has('Mécanicien') && a.ppl[0].id === me && a.label === 'Mon équipe';
          tx(() => { delete db.reglages.resp['Électricien']; delete db.reglages.resp['Mécanicien']; }); return r; })()"""), 'accueil : responsable de 2 groupes → les deux groupes ensemble par défaut')
        # Deux postes modifient la même fiche en même temps : fusion, sans recharger la page ni rien perdre
        await pg.evaluate("""(() => { const k = 'config|main', r = __srv.rows.get(k); const d = JSON.parse(JSON.stringify(r.data)); d.reglages.qrBase = 'https://autre-poste.example/'; __srv.rows.set(k, {...r, data: d, rev: r.rev + 1});
          const p = __srv.rows.get('pieces|p1'); const pd = JSON.parse(JSON.stringify(p.data)); pd.notes = 'note venue d’un autre poste'; __srv.rows.set('pieces|p1', {...p, data: pd, rev: p.rev + 1}); })()""")
        await pg.evaluate("window.__reloads = 0; const la = CLOUD.loadAll.bind(CLOUD); CLOUD.loadAll = () => (window.__reloads++, la()); setPref('pside', false); tx(() => { getPiece('p1').refFab = 'R-3'; })")
        await pg.wait_for_timeout(1500)
        ok(await pg.evaluate("""(() => { const c = __srv.rows.get('config|main').data, p = __srv.rows.get('pieces|p1').data;
          return window.__reloads === 0 && c.reglages.qrBase === 'https://autre-poste.example/' && c.reglages.comptes[meKey()].pside === false && p.notes === 'note venue d’un autre poste' && p.refFab === 'R-3' && db.reglages.qrBase === 'https://autre-poste.example/'; })()"""), 'conflit entre deux postes : fusion sans rechargement ni perte')
        await pg.evaluate("setPref('pside', true); tx(() => { db.reglages.qrBase = ''; getPiece('p1').refFab = ''; getPiece('p1').notes = ''; })"); await pg.wait_for_timeout(800)
        # Bande de la date : plus « Aujourd'hui », mais la météo de Lausanne (min / max au survol)
        await pg.evaluate("METEO = {day: todayISO(), at: Date.now(), code: 2, now: 2, isDay: 1, min: 3.4, max: 9.6}; go('accueil')"); await pg.wait_for_timeout(200); await capture('meteo-jour')
        ok(await pg.evaluate("!/Aujourd/.test(document.querySelector('#hband').textContent) && !document.querySelector('#herowx')?.title && !!document.querySelector('#sidefx .cl') && /En retard/.test(document.querySelector('#hband').textContent)"), 'météo dessinée dans l’illustration (sans survol), chiffres aussi sur l’accueil')
        await pg.evaluate("METEO = {day: todayISO(), at: Date.now(), code: 61, now: 61, isDay: 0, min: 1, max: 5}; render()"); await pg.wait_for_timeout(200); await capture('meteo-nuit-pluie')
        ok(await pg.evaluate("moonPhase(new Date('2026-11-24T12:00:00')) > 0.45 && moonPhase(new Date('2026-11-24T12:00:00')) < 0.55 && !!document.querySelector('#sidefx2.rain i') && document.querySelector('.hero-art').dataset.sky === 'nuit'"), 'météo : lune dans sa vraie phase (pleine lune du 24.11.2026), pluie dessinée')
        await pg.evaluate("go('pieces', 'p1')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('.page-head h1').length === 1 && document.querySelectorAll('.split > section.pane').length === 2 && !document.querySelector('.page-head .menu') && !document.querySelector('#detail .pd-tools .menu') && document.querySelectorAll('.page-head .head-tools .tool').length >= 3 && !/CareOffice/.test(document.body.innerHTML.replace(/<script[\\s\\S]*?<\\/script>/g, ''))"), 'Pièces : plus de menus « Plus », outils en icônes, plus d’import CareOffice')
        ok(await pg.evaluate("(CLOUD.cadre = false, niveau() === 0 && optGroups().map(g => g[0]).join('|') === 'Moi|Le magasin|L’usine' && !optGroups()[1][1].some(x => x[0] === 'plans')) && (CLOUD.cadre = true, niveau() === 2 && optGroups().length === 5)"), 'niveaux : un technicien ne voit que Moi, Le magasin et L’usine dans les Options, un cadre tout')
        await pg.evaluate("delete CLOUD.cadre")
        # Révision retirée (décembre 2026) : plus de page ni de menu
        ok(await pg.evaluate("!document.querySelector('[data-view=revision]') && !VIEWS.revision && typeof revDialog === 'undefined'"), 'révision retirée : plus de page ni de bouton')
        print('Pages (ordinateur)')
        for js, nom in [("go('accueil')", 'accueil'), ("S.sel.pieces=null; go('pieces')", 'pieces'), ("go('pieces','p1')", 'piece'),
                        ("go('taches','t2')", 'travaux-afaire'), ("S.statut='actives'; go('interventions')", 'travaux-encours'),
                        ("go('interventions','i1')", 'rapport'), ("go('planning')", 'planning'), ("go('kks')", 'installation'),
                        ("S.opt='historique'; go('options')", 'options-historique'), ("S.opt='roles'; go('options')", 'options-roles'),
                        ("S.opt='personnes'; go('options')", 'options-personnes')]:
            await aller(js, 'ordi-' + nom)
        ok(await pg.evaluate("S.pweek === planWeek()"), 'le planning s’ouvre sur la semaine suivante')
        trop = await pg.evaluate("""(async () => { const r = []; for (const v of ['accueil', 'taches', 'interventions', 'pieces', 'planning', 'options', 'kks']) { go(v); await new Promise(x => setTimeout(x, 250));
          const a = document.querySelector('.app').getBoundingClientRect(); if (document.documentElement.scrollHeight > innerHeight + 1 || a.bottom > innerHeight + 1) r.push(v); } go('accueil'); return r.join(','); })()""")
        ok(trop == '', 'ordinateur : chaque page tient dans la fenêtre (pas de défilement de la page)' + (f' — dépassent : {trop}' if trop else ''))
        ok(await pg.evaluate("(n => n.getBoundingClientRect().left < innerWidth / 2)(document.querySelector('#nav'))"), 'ordinateur : menu à gauche du bandeau')
        ok(await pg.evaluate("(go('interventions'), !/\\(s\\)/.test(document.body.innerText))"), 'pas de « (s) » dans les textes')
        await aller("go('accueil')", 'ordi-accueil', 900)
        ok(await pg.evaluate("document.querySelectorAll('.hgrid .hcol').length === 2 && document.querySelectorAll('.hgrid .btile').length === 7 && !document.querySelector('.bento') && /Semaine \\d+/.test(document.querySelector('.home-head').textContent)"), 'accueil : date en titre, deux colonnes de cartes')
        ok(await pg.evaluate("document.querySelectorAll('svg.usine .uz').length === 10 && document.querySelectorAll('.hstats .hs').length === 3 && !!document.querySelector('.hp-strip') && document.querySelectorAll('.hp-strip li').length === 14 && !!document.querySelector('[data-fil]')"), 'accueil : usine dessinée, trois chiffres, préventif sur 2 semaines, fil de l’atelier')
        ok(await pg.evaluate("(() => { const k = db.kks.find(k => live(k) && uzFor(k.code)); if (!k) return 'pas de kks'; const u = uzFor(k.code); const t = db.taches.find(t => live(t)); tx(() => { t.kksId = k.id; }); go('accueil'); document.querySelector(`svg.usine [data-uz=${u.z}]`).dispatchEvent(new MouseEvent('click', {bubbles: true})); return S.view === 'taches' && S.wsys === u.p.join(',') && wsysOk(k.id) && document.querySelector('.fm-btn').textContent.includes(u.n); })()"), 'accueil : cliquer une partie de l’usine ouvre ses travaux')
        await pg.evaluate("S.wsys=''; go('accueil')")
        ok(await pg.evaluate("(() => { const b = document.querySelector('.hr-leg button'); if (!b) return 'pas de retard'; b.click(); return S.view === 'taches' && ['retard', 'vieux'].includes(S.tf); })()"), 'accueil : barre des retards par âge, une part ouvre ces travaux')
        await pg.evaluate("S.tf=''; go('accueil'); motDialog()"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] textarea[name=t]', 'Révision ligne 2 lundi')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("/Révision ligne 2 lundi/.test(document.querySelector('.myday .hmot')?.textContent || '') && !!db.reglages.mot.until"), 'mot du jour affiché en haut de Ma journée')
        await pg.evaluate("kioskOpen()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!!document.querySelector('#kiosk svg.usine') && /Révision/.test(document.querySelector('#kiosk').textContent) && (ACT['kiosk-go']({i: 1}), /premier/.test(document.querySelector('#kiosk h2').textContent))"), 'écran d’atelier : plein écran, panneaux qui tournent')
        await pg.wait_for_timeout(700); await capture('ordi-ecran-atelier')
        await pg.evaluate("kioskClose(); go('accueil')")
        ok(await pg.evaluate("!document.querySelector('#kiosk')"), 'écran d’atelier : se ferme')
        ok(await pg.evaluate("![...document.querySelectorAll('[data-act=scan]')].some(b => b.offsetParent) && !!document.querySelector('.md-scan.desk-only')?.offsetParent"), 'ordinateur : pas de Scanner, « Sortir une pièce » à la place')
        ok(await pg.evaluate("/Graissage/.test(document.querySelector('.bt-w')?.textContent || '')"), 'accueil : travaux urgents dans la carte Travaux')
        ok(await pg.evaluate("/sem\\. \\d+/.test(document.querySelector('#hband')?.textContent || '') && document.querySelector('#hsub')?.textContent === 'Accueil'"), 'en-tête : nom de la page et bandeau du jour')
        await pg.evaluate("document.querySelector('.bt-l .bt-go').click()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.view === 'planning'"), 'accueil : la carte Planning ouvre le planning')
        await pg.evaluate("S.pour=''; go('accueil')")
        print('Parcours')
        ok(await pg.evaluate("document.querySelectorAll('#nav [data-view=taches]').length === 1 && !document.querySelector('#nav [data-view=interventions]')"), 'une seule entrée « Travaux » dans la navigation')
        await aller("go('taches'); newTacheDialog()", 'dialogue-nouveau-travail', 300)
        ok(await pg.evaluate("!document.querySelector('dialog[open] [data-once]').hidden && document.querySelector('dialog[open] [data-rec]').hidden && document.querySelector('dialog[open] input[name=quand][value=asap]').checked"), 'nouveau travail : « dès que possible » par défaut')
        await pg.fill('dialog[open] [name=titre]', 'Petit travail de test')
        await pg.click('dialog[open] .sp:has(input[name=met][value=elec])'); await pg.click('dialog[open] .sp:has(input[name=quand][value=date])'); await pg.click('dialog[open] [data-pd="1"]')
        ok(await pg.evaluate("/Électricien/.test($('dialog[open] [data-sum]').textContent) && /pour le/.test($('dialog[open] [data-sum]').textContent)"), 'nouveau travail : résumé en une phrase')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("db.taches.some(t => t.titre === 'Petit travail de test' && t.kind === 'petit' && t.prio === 'normale' && t.rapport === 'oui' && t.assign.v === 'Électricien' && t.prochaine === isoAdd(todayISO(), 1))"), 'création d’un travail : pastilles Pour qui / Quand, rapport « Oui » par défaut')
        await pg.evaluate("newTacheDialog()"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] [name=titre]', 'Changer une ampoule'); await pg.click('dialog[open] .sp:has(input[name=quand][value=rec])'); await pg.click('dialog[open] .sp:has(input[name=unite][value=semaine])')
        await capture('dialogue-travail-revient'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("db.taches.some(t => t.titre === 'Changer une ampoule' && t.kind === 'rec' && t.freq.unite === 'semaine' && t.rapport === 'oui' && !document.querySelector('dialog[open]'))"), 'création d’un travail qui revient (plus de choix « sans rapport »)')
        # Plusieurs travaux d'un coup : un par ligne, même groupe
        await pg.evaluate("newTacheDialog()"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] [name=titre]', 'Lot A\nLot B\n\nLot C')
        await pg.click('dialog[open] .sp:has(input[name=met][value=elec])')
        ok(await pg.evaluate("/Créer 3 travaux/.test(document.querySelector('dialog[open] button[type=submit]').textContent)"), 'nouveau travail : plusieurs lignes = « Créer 3 travaux »')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("['Lot A', 'Lot B', 'Lot C'].every(n => db.taches.some(t => t.titre === n && t.assign.v === 'Électricien' && !t.prochaine)) && !db.taches.some(t => /\\n/.test(t.titre))"), 'nouveau travail : un travail par ligne, tous pour le même groupe')
        await pg.evaluate("tacheDialog()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!document.querySelector('dialog[open] textarea[name=points]') && !!document.querySelector('dialog[open] textarea[name=description]') && !document.querySelector('dialog[open] input[name=who][value^=\"g:\"]')"), 'travail : un seul cadre « Ce qu’il faut faire », pas de métier dans « Pour qui ? »')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        # Trier par qui / par installation
        await pg.evaluate("S.tf = ''; S.pour = ''; go('taches'); ACT.tsort({k: 'qui'})"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("[...document.querySelectorAll('#list tr.grp th span:first-child')].map(x => x.textContent).includes('Électricien') && /Par qui/.test(document.querySelector('.fbar').textContent)"), 'Travaux : trier par qui (une section par groupe)')
        await pg.evaluate("ACT.tsort({k: 'inst'})"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("[...document.querySelectorAll('#list tr.grp th span:first-child')].some(x => x.textContent === 'Sans équipement')"), 'Travaux : trier par installation')
        await pg.evaluate("ACT.tsort({k: ''})"); await pg.wait_for_timeout(200)
        # Choisir plusieurs : donner à un groupe, urgence, archiver
        await pg.click('.fm-more > summary'); await pg.wait_for_timeout(100)
        await pg.click('[data-act=tpick-on]'); await pg.wait_for_timeout(300)
        ids = await pg.evaluate("db.taches.filter(t => /^Lot /.test(t.titre)).map(t => t.id)")
        for i in ids: await pg.click(f'#list tr[data-act=tpick][data-id="{i}"]'); await pg.wait_for_timeout(150)
        ok(await pg.evaluate("S.tpick.size === 3 && /3 choisis/.test(document.querySelector('.tpick-bar').textContent)"), 'Travaux : choisir plusieurs (cases cochées, compteur)')
        await pg.click('[data-act=tpick-who]'); await pg.wait_for_timeout(200)
        await pg.select_option('dialog[open] select[name=who]', 'g:Mécanicien'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        await pg.click('[data-act=tpick-prio]'); await pg.wait_for_timeout(200)
        await pg.evaluate("document.querySelector('dialog[open] input[name=prio][value=haute]').click()"); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("db.taches.filter(t => /^Lot /.test(t.titre)).every(t => t.assign.v === 'Mécanicien' && t.prio === 'haute')"), 'Travaux : donner plusieurs travaux à un groupe et changer leur urgence d’un coup')
        await capture('travaux-choisir')
        await pg.click('[data-act=tpick-arch]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("db.taches.filter(t => /^Lot /.test(t.titre)).every(t => t.arch) && S.tpick.size === 0"), 'Travaux : archiver plusieurs travaux d’un coup')
        await pg.click('[data-act=tpick-off]'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!S.tpick && !document.querySelector('.tpick-bar')"), 'Travaux : « Fini » quitte le choix')
        # Reprendre des listes de travaux Excel (fichier inventé) : métier tiré du nom, à faire / fait / annulé, pas de doublon
        import openpyxl, io, datetime as _dt
        wb = openpyxl.Workbook(); ws = wb.active
        ws.append(['Divers travaux serrurerie']); ws.append(['Priorité', 'Date', 'Etage', 'Activité', 'Terminé'])
        ws.append([1, _dt.datetime(2025, 3, 2), 'S1', 'Grille de test à souder', None])
        ws.append([3, _dt.datetime(2024, 1, 5), 'R0 12', 'Rampe de test', _dt.datetime(2024, 2, 9)])
        ws.append([2, _dt.datetime(2024, 1, 6), 'E2', 'Porte de test', 'annulé'])
        buf = io.BytesIO(); wb.save(buf)
        await pg.evaluate("travImportDialog()"); await pg.wait_for_timeout(200)
        await pg.set_input_files('dialog[open] input[name=files]', files=[{'name': 'Divers travaux serrurerie.xlsx', 'mimeType': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'buffer': buf.getvalue()}])
        await pg.wait_for_timeout(1500)
        ok(await pg.evaluate("/1 à faire · 1 terminé · 1 annulé/.test(document.querySelector('dialog[open] .xl-f').textContent) && document.querySelector('dialog[open] select[name=met-0]').value === 'serr'"), 'reprendre une liste Excel : aperçu et métier tiré du nom du fichier')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("(a => a && a.actif && a.met === 'serr' && a.prio === 'haute' && a.lieu === 'S1' && a.ajout === '2025-03-02' && !a.prochaine)(db.taches.find(t => t.titre === 'Grille de test à souder')) && (b => b && b.actif === false && b.faits[0].date === '2024-02-09' && b.prio === 'basse')(db.taches.find(t => t.titre === 'Rampe de test')) && !!db.taches.find(t => t.titre === 'Porte de test')?.arch"), 'reprendre une liste Excel : à faire, fait avec sa date, annulé archivé')
        ok(await pg.evaluate("S.view === 'listes' && S.lsk === 'serr' && /Serrurerie/.test(document.querySelector('.ls-top .fm-v').textContent) && document.querySelectorAll('.ls-l .ls-r').length === 1 && /Grille de test à souder/.test(document.querySelector('.ls-l').textContent) && /S1/.test(document.querySelector('.ls-r .ls-s').textContent) && !!document.querySelector('.ls-r.hi .chip.prio')"), 'Travaux › Listes : la liste reprise, comme dans Excel (urgent, lieu)')
        ok(await pg.evaluate("(() => { const t = db.taches.find(t => t.titre === 'Grille de test à souder'); return !baseTaches().includes(t) && !faitsSans().some(x => x.t.titre === 'Rampe de test') && !!document.querySelector('.wtabs [data-w=listes][aria-selected=true]'); })()"), 'Travaux › Listes : à part de « À faire » et de « Fait »')
        await pg.fill('#ls-new', 'Serrure de test vestiaire'); await pg.press('#ls-new', 'Enter'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(t => t && isListe(t) && lsKey(t) === 'serr' && t.ajout === todayISO() && t.actif)(db.taches.find(t => t.titre === 'Serrure de test vestiaire')) && document.querySelectorAll('.ls-l .ls-r').length === 2"), 'Travaux › Listes : ajouter une ligne')
        await pg.click('.ls-r:has-text("Serrure de test vestiaire") [data-act=ls-done]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(t => t.actif === false && t.faits.length === 1 && t.faits[0].date === todayISO())(db.taches.find(t => t.titre === 'Serrure de test vestiaire')) && document.querySelectorAll('.ls-l .ls-r').length === 1"), 'Travaux › Listes : cocher = fait (sans rapport)')
        await pg.fill('#ls-new', 'Poignée de test'); await pg.fill('.ls-x input[name=lieu]', 'E1 vestiaire'); await pg.fill('.ls-x input[name=pour]', '2026-11-20'); await pg.check('.ls-x input[name=urg]'); await pg.fill('.ls-x input[name=rem]', 'clé chez Lima'); await pg.press('#ls-new', 'Enter'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(t => t && t.lieu === 'E1 vestiaire' && t.prio === 'haute' && t.prochaine === '2026-11-20' && t.description === 'clé chez Lima' && isListe(t))(db.taches.find(t => t.titre === 'Poignée de test')) && $('.ls-x input[name=lieu]').value === 'E1 vestiaire' && !$('.ls-x input[name=urg]').checked && /E1 vestiaire/.test($('#ls-lieux').innerHTML)"), 'Travaux › Listes : ajouter avec lieu, date, urgent, remarque')
        await pg.evaluate("tx(() => { db.taches = db.taches.filter(t => t.titre !== 'Poignée de test'); }); render()"); await pg.wait_for_timeout(200)
        await pg.evaluate("S.lsv = 'tout'; render()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!!document.querySelector('.ls-r.done [aria-checked=true]') && /fait le/.test(document.querySelector('.ls-r.done').textContent)"), 'Travaux › Listes : « Tout » montre aussi les faits, barrés')
        await pg.evaluate("window._xl = null; const d0 = downloadXlsx; downloadXlsx = (n, s, r) => { window._xl = r; }; ACT['ls-xl'](); downloadXlsx = d0; 0")
        ok(await pg.evaluate("(r => r && r[0][0] === 'Priorité' && r[0][3] === 'Activité' && r.some(x => x[3] === 'Grille de test à souder' && x[0] === 1 && x[2] === 'S1') && r.some(x => x[3] === 'Serrure de test vestiaire' && x[4]))(window._xl)"), 'Travaux › Listes : exporter la liste en Excel (mêmes colonnes)')
        await pg.click('.ls-r:has-text("Grille de test à souder") [data-act=ls-gmao]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(t => t.gmao === 1 && !isListe(t) && baseTaches().includes(t))(db.taches.find(t => t.titre === 'Grille de test à souder')) && !/Grille de test/.test(document.querySelector('.ls-page').textContent)"), 'Travaux › Listes : « Passer dans la GMAO » = un travail habituel dans « À faire »')
        await pg.evaluate("S.lsv = 'afaire'; S.tsort = 'met'; go('taches')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("[...document.querySelectorAll('#list tr.grp th span:first-child')].some(x => x.textContent === 'Serrurerie') && !!document.querySelector('#list .mdot.m-serr')"), 'Travaux : un travail passé dans la GMAO garde son métier (tri par métier)')
        n0 = await pg.evaluate("db.taches.length")
        ok(await pg.evaluate("(n => n.deja === 3 && n.open + n.done + n.annule === 0)(xlTravApply([{file: 'Divers travaux serrurerie.xlsx', met: 'serr', items: xlTravParse([['x'], ['Priorité', 'Date', 'Etage', 'Activité', 'Terminé'], [1, new Date(2025, 2, 2), 'S1', 'Grille de test à souder', ''], [3, new Date(2024, 0, 5), 'R0 12', 'Rampe de test', new Date(2024, 1, 9)], [2, new Date(2024, 0, 6), 'E2', 'Porte de test', 'annulé']], 'Divers travaux serrurerie.xlsx').items}], true))") and n0 == await pg.evaluate("db.taches.length"), 'reprendre deux fois la même liste n’ajoute rien en double')
        await pg.evaluate("const t = db.taches.find(t => t.titre === 'Grille de test à souder'); go('taches', t.id)"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("/Serrurerie/.test(document.querySelector('#detail').textContent) && /S1/.test(document.querySelector('#detail').textContent) && /demandé le/.test(document.querySelector('#detail').textContent)"), 'fiche du travail : métier, lieu et date de la demande')
        await pg.evaluate("tacheDialog(db.taches.find(t => t.titre === 'Grille de test à souder'))"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelector('dialog[open] input[name=met][value=serr]').checked && document.querySelector('dialog[open] input[name=lieu]').value === 'S1'"), 'Modifier le travail : métier et « Où ? »')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); S.tsort = ''; tx(() => { db.taches = db.taches.filter(t => !/de test/.test(t.titre)); }); S.sel.taches = null; render()"); await pg.wait_for_timeout(200)
        n_int = await pg.evaluate("db.interventions.length")
        await aller("go('taches','t2'); doTache(get('taches','t2'))", 'dialogue-cest-fait', 300)
        ok(await pg.evaluate("!!document.querySelector('dialog[open] input[name=titre]')?.value && !document.querySelector('dialog[open] [data-r]') && !document.querySelector('dialog[open] [name=type]') && !document.querySelector('dialog[open] [name=cause]')"), 'C’est fait : le rapport s’ouvre tout de suite (plus de question, plus de type ni de cause)')
        # Pièce du stock dans le rapport : recherche, un toucher, + / −, déduite à l'enregistrement
        q0 = await pg.evaluate("stockAt(getPiece('p1'), 'l1')")
        await pg.fill('dialog[open] .pl-find', 'contacteur'); await pg.wait_for_timeout(250)
        await pg.click('dialog[open] .pl-res [data-pick=p1]'); await pg.wait_for_timeout(100); await pg.click('dialog[open] .pline [data-st="1"]')
        await capture('dialogue-rapport-pieces')
        ok(await pg.evaluate("document.querySelectorAll('dialog[open] .pline').length === 1 && document.querySelector('dialog[open] .pl-qte').value === '2'"), 'rapport : pièce ajoutée en un toucher, quantité avec +')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate(f"db.interventions.length === {n_int + 1} && get('taches','t2').actif === false && stockAt(getPiece('p1'), 'l1') === {q0} - 2"), 'rapport enregistré : travail fait, pièces retirées du stock')
        ok(await pg.evaluate("(b => !!b?.querySelector('[data-hairline=fait][data-recur=\"0\"] svg path') && b.textContent.includes(get('taches','t2').titre))(document.querySelector('.arch-fx'))"), 'travail fait : sa carte cochée rejoint la pile (pas de calendrier pour un travail unique)')
        await pg.evaluate("document.querySelector('.arch-fx')?._close()")
        # Rapport « Pas fini » : les pièces sont réservées (stock inchangé) ; « C'est terminé » les retire du stock
        q1 = await pg.evaluate("stockAt(getPiece('p1'), 'l1')")
        await pg.evaluate("interventionDialog(null)"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] input[name=titre]', 'Réservation test')
        await pg.fill('dialog[open] .pl-find', 'contacteur'); await pg.wait_for_timeout(250)
        await pg.click('dialog[open] .pl-res [data-pick=p1]'); await pg.wait_for_timeout(100); await pg.click('dialog[open] .pline [data-st="1"]')
        await pg.click('dialog[open] [data-pasfini]'); await pg.wait_for_timeout(500)
        rv = await pg.evaluate(f"(i => [!!i && i.res === true, stockAt(getPiece('p1'), 'l1') === {q1}, resOf('p1'), (go('interventions', i.id), /Pièces réservées/.test(document.querySelector('#detail').textContent)), (go('pieces', 'p1'), /dont 2 réservées pour/.test(document.querySelector('.pv-res')?.textContent || ''))])(db.interventions.find(i => i.titre === 'Réservation test'))")
        ok(rv == [True, True, 2, True, True], f'rapport « Pas fini » : pièces réservées, stock inchangé, réservation visible sur la fiche pièce ({rv})')
        await pg.evaluate("interventionDialog(db.interventions.find(i => i.titre === 'Réservation test'))"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("/2 réservées/.test(document.querySelector('dialog[open] .pl-lieu option')?.textContent || '') === false"), 'rapport : sa propre réservation n’est pas comptée comme « réservée par un autre »')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate(f"(i => !i.res && i.statut === 'terminee' && stockAt(getPiece('p1'), 'l1') === {q1} - 2 && resOf('p1') === 0 && db.mouvements[0].ref === i.num)(db.interventions.find(i => i.titre === 'Réservation test'))"), 'rapport terminé : les pièces réservées sont retirées du stock automatiquement')
        av = await pg.evaluate("(() => { const b = document.querySelector('.arch-fx'), i = db.interventions.find(i => i.titre === 'Réservation test'); return [!!b, !!b?.querySelector('.arch-stage svg path'), (b?.textContent || '').includes(i.num)]; })()")
        ok(av == [True, True, True], f'rapport validé : la feuille s’enroule et part aux archives ({av})')
        await pg.wait_for_timeout(1300)
        await pg.wait_for_timeout(2200)
        ok(await pg.evaluate("!document.querySelector('.arch-fx')"), 'archivage : la fenêtre se ferme toute seule')
        await pg.evaluate("go('accueil')"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!document.querySelector('.hcarton') && !document.querySelector('.bt-foot') && !document.querySelector('.bt-r .hr-bar') && !document.querySelector('#view .hr-bar')"), 'accueil simplifié : plus de carton, plus de boutons « Nouveau » ni de barre des retards dans les tuiles')
        await pg.evaluate("(() => { const c = uzCounts(), z = Object.keys(c)[0]; window._uz = z; sessionStorage.setItem('tf-uz', JSON.stringify({[z]: c[z].late + 2})); render(); })()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!!document.querySelector(`.usine [data-uz=${_uz}].uz-ok`) && /rattrap/.test(document.querySelector('.uz-read').textContent)"), 'accueil : une partie de l’usine dont le retard est rattrapé passe au vert')
        await pg.evaluate("openCode(getPiece('p1').ref, true)"); await pg.wait_for_timeout(600)
        sc = await pg.evaluate("[!!document.querySelector('dialog[open] .qm-where [data-hairline=etagere] svg'), !!document.querySelector('dialog[open] .qm-where .pl-walk'), !!document.querySelector('dialog[open] .qm-where .pl-start')]")
        ok(sc == [True, True, True], f'scan : la fenêtre de sortie montre l’étagère et le chemin depuis l’entrée du local ({sc})')
        ok(await pg.evaluate("!!document.querySelector('dialog[open] .qm-where')._p"), 'scan : la fenêtre de sortie sait redessiner un autre endroit de la pièce')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); PL_SCAN = null")
        await pg.evaluate("tx(() => { getPiece('p1').stock.find(x => x.lieuId === 'l1').qte += 2; })")  # stock remis pour la suite du test
        await aller("S.statut='terminee'; S.ryear=null; go('interventions')", 'ordi-travaux-fait')
        ok(await pg.evaluate("!!document.querySelector('#list [data-id=i1]') && [...document.querySelectorAll('[data-act=ryear]')].map(b => b.textContent.replace(/\\s*\\d+$/, '')).join('|') === 'Cette semaine|Ce mois|Cette année|Tout' && /\\d/.test(document.querySelector('.wtabs [data-w=fait] small')?.textContent || '')"), 'onglet « Fait » : périodes simples et nombre de travaux faits')
        await pg.click('#main [data-act=wtab][data-w=encours]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.view === 'interventions' && S.statut === 'actives'"), 'onglet « En cours »')
        await aller("go('planning')", 'planning-2')
        ok(await pg.evaluate("document.querySelectorAll('.wkgrid th.pn').length > 3"), 'planning affiché')
        ok(await pg.evaluate("(() => { const s = db.salles[0], l = {id: 'lseul', salleId: s.id, chemin: []}, l2 = {id: 'lseul2', salleId: s.id, chemin: ['Sol']}, l3 = {id: 'lseul3', salleId: s.id, chemin: [salleCode(s), 'Établi']}, r = etgRows0([l, l2, l3]); return !r.rows.some(R => R.ls ? R.ls.includes(l) : JSON.stringify(R.units.map(u => Object.values(u.lvs).flat().map(x => x.l.id))).includes('lseul\"')) && r.rest.includes(l) && r.rest.includes(l2) && r.rest.includes(l3) && !r.rows.some(R => R.row === salleCode(s)); })()"), 'emplacements : ni le local lui-même ni un nom seul (« Sol ») ne font une étagère au nom du local')
        ok(await pg.evaluate("(() => { const p = db.personnes.find(x => presOf(x, S.pweek || planWeek())); if (!p) return false; const e = PLANS[(S.pweek || planWeek()).slice(0, 4)].byNom.get(p.nom.toUpperCase()), d = S.pweek || planWeek(), d2 = isoAdd(d, 1), o = [e.planning[d], e.planning[d2]]; e.commentaires = e.commentaires || {}; e.planning[d] = 'VA'; e.commentaires[d] = 'texte excel'; e.planning[d2] = 'FE'; e.commentaires[d2] = 'Cours SST'; const r = presOf(p, d).note === '' && presOf(p, d2).note === 'Cours SST'; e.planning[d] = o[0]; e.planning[d2] = o[1]; delete e.commentaires[d]; delete e.commentaires[d2]; return r; })()"), 'planning : commentaire Excel montré seulement pour FE (formation externe)')
        ok(await pg.evaluate("(m => m.scrollWidth <= m.clientWidth + 1)(document.querySelector('#main'))"), 'planning : pas de défilement de côté (pastilles « À planifier » à la ligne)')
        ok(await pg.evaluate("!document.querySelector('#main .tool[data-act=plan-hide]') && document.querySelectorAll('[data-act=plan-hide]').length === 1 && !!document.querySelector('.pvue > [data-act=plan-hide]') && !!document.querySelector('.page-head .tools > .pvue > [data-act=plan-abs]') && !document.querySelector('#main .fm [data-act=pvue]') && !document.querySelector('#nav [data-view=gps]')"), 'planning : boutons « Filtrer » et « Masquer les absents » dans l’en-tête, plus de menu « Afficher » (pas de doublon)')
        await pg.evaluate("document.querySelector('.pvue > [data-act=plan-hide]').click()"); await pg.wait_for_timeout(200)
        pid = await pg.evaluate("(() => { const x = document.querySelector('dialog[open] input[name=p]:checked'); x.click(); return x.value; })()")
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(f"planHide(mondayOf(todayISO())).p.has('{pid}') && planHide(planWeek()).p.has('{pid}') && !planHide(isoAdd(mondayOf(todayISO()), -7)).p.has('{pid}') && !planPeople().some(p => p.id === '{pid}')"), 'planning : masquer une personne vaut dès cette semaine, pas pour les semaines passées')
        await pg.evaluate(f"tx(() => {{ db.reglages.planHideH = null; }}); render()")
        # Réservation des nacelles : tableau de la semaine (nacelles × jours), plusieurs réservations le même jour
        await pg.evaluate("window._W = S.pweek || planWeek(); tx(() => { db.plan = db.plan.filter(x => x.who !== 'row:nacelle'); }); planDialog('row:nacelle', _W)"); await pg.wait_for_timeout(200)
        await capture('dialogue-nacelles')
        W = await pg.evaluate("_W"); W1 = await pg.evaluate("isoAdd(_W, 1)"); W2 = await pg.evaluate("isoAdd(_W, 2)")
        ok(await pg.evaluate(f"document.querySelectorAll('dialog[open] .nb .nb-r').length === nacNames().length && !!document.querySelector('dialog[open] .nb-c.sel[data-k=\"0|{W}\"]')"), 'nacelles : tableau de la semaine, la première nacelle libre du jour déjà choisie')
        await pg.click(f'dialog[open] .nb-c[data-k="0|{W}"]'); await pg.click(f'dialog[open] .nb-c[data-k="1|{W}"]'); await pg.click(f'dialog[open] .nb-c[data-k="1|{W1}"]')
        ok(await pg.evaluate("/Réserver 2 cases/.test(document.querySelector('dialog[open] [type=submit]').textContent)"), 'nacelles : le bouton dit combien de cases')
        await pg.fill('dialog[open] input[name=w]', 'Lima'); await pg.fill('dialog[open] input[name=o]', 'halle chaudière')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("db.plan.filter(x => x.who === 'row:nacelle' && x.text === 'Nacelle orange : Lima (halle chaudière)').length === 2"), 'planning : nacelle orange réservée pour Lima sur deux jours')
        # le même jour : la nacelle bleue le matin pour Echo, l'après-midi pour Golf
        await pg.evaluate("planDialog('row:nacelle', _W)"); await pg.wait_for_timeout(200)
        await pg.click('dialog[open] .nb-seg label:has-text("Matin")'); await pg.fill('dialog[open] input[name=w]', 'Echo'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        await pg.evaluate("planDialog('row:nacelle', _W)"); await pg.wait_for_timeout(200)
        await pg.click(f'dialog[open] .nb-c.sel'); await pg.click(f'dialog[open] .nb-c[data-k="0|{W}"]')
        ok(await pg.evaluate("document.querySelector('dialog[open] input[name=h]:checked').value === 'pm' && /Echo/.test(document.querySelector('dialog[open] .nb-info')?.textContent || '')"), 'nacelles : case prise le matin = l’après-midi proposé, la réservation du matin montrée')
        await pg.fill('dialog[open] input[name=w]', 'Golf'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(f"(() => {{ const t = db.plan.find(x => x.who === 'row:nacelle' && x.date === '{W}').text; return t.includes('Nacelle bleue (matin) : Echo') && t.includes('Nacelle bleue (après-midi) : Golf') && t.includes('Nacelle orange : Lima (halle chaudière)'); }})()"), 'nacelles : plusieurs réservations le même jour (matin, après-midi, autre nacelle)')
        ok(await pg.evaluate("document.querySelectorAll('.wkgrid .pnl').length >= 4"), 'planning : une ligne par réservation de nacelle dans la grille')
        await pg.evaluate("planDialog('row:nacelle', _W)"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] input[name=w]', 'India'); await pg.evaluate(f"document.querySelector('dialog[open] .nb-c[data-k=\"0|{W1}\"]').click(); document.querySelector('dialog[open] .nb-c.sel[data-k^=\"2|\"]').click(); window._t = db.plan.find(x => x.who === 'row:nacelle' && x.date === '{W1}').text; nacPut('{W1}', s => (s['Nacelle bleue|am'] = {{w: 'Hotel', o: ''}}))")
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("/déjà prise/.test(document.querySelector('dialog[open]')?.textContent || '')"), 'nacelles : une nacelle déjà prise par quelqu’un d’autre est refusée')
        await pg.evaluate(f"db.plan.find(x => x.who === 'row:nacelle' && x.date === '{W1}').text = _t; document.querySelector('dialog[open]').close(); planInline(document.querySelector('.wkgrid .pc') || document.body, 'row:nacelle', _W, null)"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!!document.querySelector('dialog[open] .nb') && !document.querySelector('.pinl')"), 'nacelles : toucher la case ouvre la fenêtre des nacelles, pas du texte')
        ok(await pg.evaluate("(() => { const b = document.querySelector('dialog[open] [data-nac-g]'); if (!b) return false; b.click(); return document.querySelector('dialog[open] input[name=w]').value === b.dataset.nacG && b.dataset.nacG.length > 0; })()"), 'nacelles : réserver pour un groupe de travail (Mécanique, Électricité…)')
        await pg.click(f'dialog[open] .nb-c[data-k="1|{W}"]')
        ok(await pg.evaluate(f"!document.querySelector('dialog[open] .nb-c.sel[data-k=\"1|{W}\"]') && /Libérer les 2 jours/.test(document.querySelector('dialog[open] .nb-info')?.textContent || '')"), 'nacelles : une case prise toute la journée se montre avec « Libérer »')
        await pg.click('dialog[open] .nb-info [data-nac-free]:not([data-all])'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("db.plan.filter(x => x.who === 'row:nacelle' && /Lima/.test(x.text)).length === 1 && !!document.querySelector('dialog[open] .nb')"), 'nacelles : « Libérer » rend la nacelle ce jour-là, la fenêtre reste ouverte')
        await pg.evaluate(f"tx(() => nacPut('{W2}', s => (s['Nacelle orange|am'] = s['Nacelle orange|pm'] = {{w: 'Lima', o: 'halle chaudière'}}))); document.querySelector('dialog[open] .nb-c[data-k=\"1|{W1}\"]').click()"); await pg.wait_for_timeout(200)
        await pg.click('dialog[open] [data-nac-free][data-all]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!db.plan.some(x => x.who === 'row:nacelle' && /Lima/.test(x.text))"), 'nacelles : « Libérer les N jours » retire toute la réservation de la semaine')
        await pg.evaluate("document.querySelector('dialog[open]')?.close()")
        ok(await pg.evaluate("(() => { const t = planSheetHTML(); return /class=.xd2.>[0-9]{2}[.][0-9]{2}[.][0-9]{2}</.test(t); })()"), 'impression : dates en JJ.MM.AA')
        ok(await pg.evaluate("(() => { const d = document.createElement('div'); d.innerHTML = planSheetHTML(); document.body.append(d); const a = getComputedStyle(d.querySelector('.xd')), b = getComputedStyle(d.querySelector('.xd2')), n = d.querySelector('.xn'), c = d.querySelector('col.xcn').style.width; d.remove(); return a.fontSize === b.fontSize && a.fontFamily === b.fontFamily && a.color === b.color && Math.abs(parseFloat(c) - 3100 / (31 + 50 * 5)) < 0.1; })()"), 'impression : jour et date dans la même police, colonnes 31 / 50 comme dans Excel')
        await pg.evaluate("tx(() => { db.plan = db.plan.filter(x => x.who !== 'row:nacelle'); }); render()")
        ok(await pg.evaluate("(() => { const b = document.querySelector('.wkgrid tr.pnac .pnac0'); return !!b && /toutes libres/.test(b.textContent) && !document.querySelector('.wkgrid .pc[data-who=\"row:nacelle\"]'); })()"), 'planning : nacelles toutes libres = une seule ligne fine')
        await pg.evaluate("document.querySelector('.wkgrid tr.pnac .pnac0').click()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!!document.querySelector('dialog[open] .nb')"), 'planning : la ligne fine des nacelles ouvre la réservation')
        await pg.evaluate("document.querySelector('dialog[open]').close()")
        ok(await pg.evaluate("(() => { tx(() => { db.taches.push({id: 'tmet1', titre: 'Contrôle éclairage halle', kind: 'petit', met: 'elec', actif: true}); db.plan.push({id: 'pmet1', who: 'row:autres', date: S.pweek || planWeek(), tacheId: 'tmet1'}); }); render(); const b = document.querySelector('.wkgrid .pit.pm[data-id=pmet1]'); const r = !!b && /--m-elec/.test(b.getAttribute('style') || '') && getComputedStyle(document.querySelector('.wkgrid .pcode') || document.body).fontWeight !== '600'; tx(() => { db.plan = db.plan.filter(x => x.id !== 'pmet1'); db.taches = db.taches.filter(x => x.id !== 'tmet1'); }); render(); return r; })()"), 'planning : un travail prend la couleur de son métier, codes de présence discrets')
        await aller("S.opt='nacelles'; go('options')", 'options-nacelles')
        await pg.fill('.nac-opt input >> nth=0', 'Nacelle 20 m'); await pg.click('[data-act=nac-save]'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("nacNames()[0] === 'Nacelle 20 m' && nacNames().length === 3"), 'Options › Nacelles : renommer une nacelle')
        await pg.evaluate("tx(() => { delete db.reglages.nacelles; }); go('planning')"); await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(400); await pg.evaluate("render()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelectorAll('.wkgrid thead .pth-wx svg').length >= 5 && !document.querySelector('.pwx') && !/idéal|Bons jours/i.test($('.wkgrid thead').textContent) && !!document.querySelector('.pmh em svg')"), 'planning : météo de Lausanne dans les titres des jours, sans bande à part ni avis')
        ok(await pg.evaluate("(() => { const w = S.pweek, h = m => { S.pweek = m; render(); const t = document.querySelector('.wkgrid thead'); return [t.innerHTML, t.querySelectorAll('.pth-wx').length, t.querySelectorAll('.pth-t small').length, [...t.querySelectorAll('.pth-t small')].map(x => getComputedStyle(x, '::after').content).join()]; }; const a = h('2026-11-09'), b = h('2026-11-23'); S.pweek = w; render(); return (!/null|undefined|NaN/.test(a[0] + b[0]) && a[1] === 5 && a[2] === 5 && b[1] === 5 && b[2] === 5 && !/tendance/.test(b[3])) || [a.slice(1), b.slice(1)]; })()") is True, 'météo du planning : un % chaque jour (trou comblé par la longue durée), ni « null % » ni le mot « tendance » dans les titres des jours')
        ok(await pg.evaluate("(async () => { const g = omGet, av = PREV, tv = TEND, h = prevOf('2026-11-12').pp; let n = 0; omGet = async u => { n++; const d = structuredClone(await g(u)); if (/forecast_days=16/.test(u)) d.temperature_2m_max = d.temperature_2m_max.map(x => x + 7); return d; }; await loadPrev(); const a = n; PREV = {...PREV, at: Date.now() - 2 * 3600e3}; await loadPrev(); const b = n, m = prevOf('2026-11-12').max - av.days['2026-11-12'].max; omGet = async () => { n++; throw new Error('limite'); }; PREV = {...PREV, at: 1}; TEND = {...TEND, at: 1}; await loadPrev(); await loadPrev(); const r = [h === 69, a === 0, b === 2, m === 7, n === b + 2, prevOf('2026-11-12').pp === 69]; omGet = g; PREV = av; TEND = tv; prevTry = 0; omSave('tf-prev3', av); omSave('tf-tend', tv); render(); return r.every(Boolean) || r; })()") is True, 'météo : relue au bout d’une heure, changements affichés ; service en panne = dernière prévision gardée, sans insister')
        ok(await pg.evaluate("(() => { const a = prevOf(isoAdd('2026-11-04', 10)), b = prevOf(isoAdd('2026-11-04', 24)); return !!a && !a.t && !!b && b.t === 1 && b.code === 61 && b.pp === 69; })()"), 'météo : au-delà de 16 jours, la tendance (pluie probable) prend le relais')
        ok(await pg.evaluate("(() => { const a = prevOf('2026-11-04'), f = prevOf('2026-11-09'); return !!a && a.ms === 1 && a.max === 13 && !!f && !f.ms && f.max === 12; })()"), 'météo : les 5 premiers jours viennent du modèle de MétéoSuisse, ensuite le modèle mondial')
        ok(await pg.evaluate("!document.querySelector('.wkgrid th.pn .pav')"), 'planning : noms sans pastille d’initiales')
        ok(await pg.evaluate("[...document.querySelectorAll('.wkgrid tr.pgris th.pn')].some(x => x.textContent.includes('Echo')) && ![...document.querySelectorAll('.wkgrid tr:not(.pgris) th.pn')].some(x => /echo/i.test(x.textContent)) && [...document.querySelectorAll('.wkgrid th.pn')].some(x => x.textContent.includes('Alpha'))"), 'personne en vacances grisée dans le planning, noms en minuscules')
        await pg.evaluate("(() => { const e = db.personnes.find(p => /ECHO/.test(p.nom)), d = S.pweek || planWeek(); tx(() => db.plan.push({id: 'pclash1', who: e.id, date: d, text: 'Travail oublié'})); render(); })()"); await pg.wait_for_timeout(300)
        await capture('planning-absent')
        ok(await pg.evaluate("[...document.querySelectorAll('.wkgrid th.pn')].some(x => x.textContent.includes('Echo')) && !!document.querySelector('.wkgrid .pc.pclash .pabs') && /personne absente/.test(document.querySelector('.pclash-bar')?.textContent || '')"), 'travail prévu pour une personne absente : signalé dans la case et en haut')
        ok(await pg.evaluate("[...document.querySelectorAll('.wkgrid tr:not(.pgris) th.pn')].some(x => x.textContent.includes('Echo'))"), 'planning : une personne grisée à qui on écrit quelque chose redevient normale')
        await pg.evaluate("tx(() => { db.plan = db.plan.filter(x => x.id !== 'pclash1'); }); render()"); await pg.wait_for_timeout(200)
        # Piquet : présent, mais « PIQ » montré dans la case, sans alerte « absent »
        ok(await pg.evaluate("(() => { const f = db.personnes.find(p => /FOXTROT/.test(p.nom)), d = isoAdd(S.pweek || planWeek(), 4); if (!f || presOf(f, d)?.code !== 'PIQ') return false; tx(() => db.plan.push({id: 'piq1', who: f.id, date: d, text: 'Test piquet'})); const h = planCell(f.id, d, f); tx(() => { db.plan = db.plan.filter(x => x.id !== 'piq1'); }); return /k-piq/.test(h) && />PIQ</.test(h) && !/pclash/.test(h) && !planClash({who: f.id, date: d}); })()"), 'Planning : jours de piquet montrés (PIQ), sans alerte d’absence')
        ok(await pg.evaluate("(() => { const c = db.personnes.find(p => /INDIA/.test(p.nom)), f = db.personnes.find(p => /FOXTROT/.test(p.nom)), d = S.pweek || planWeek(), d2 = isoAdd(d, 1); if (!c || presOf(c, d)?.code !== 'CA') return false; tx(() => db.plan.push({id: 'job1', who: c.id, date: d, text: 'Test chauffeur'})); const h = planCell(c.id, d, c), h2 = planCell(c.id, d2, c), h3 = planCell(f.id, d, f); tx(() => { db.plan = db.plan.filter(x => x.id !== 'job1'); }); return /k-job/.test(h) && />CA</.test(h) && /Test chauffeur/.test(h) && !/pclash/.test(h) && />PO</.test(h2) && !/pcode/.test(h3); })()"), 'Planning : poste des chauffeurs montré (CA, PO, EN), le texte écrit reste')
        await pg.click('.pvue [data-act=plan-abs]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!document.querySelector('.wkgrid tr.pgris') && ![...document.querySelectorAll('.wkgrid th.pn')].some(x => /echo/i.test(x.textContent)) && /Afficher les absents/.test(document.querySelector('.pvue [data-act=plan-abs]').textContent) && pref('planAbs') === false"), 'planning : « Masquer les absents » les cache (gardé dans le compte)')
        await pg.click('.pvue [data-act=plan-abs]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("[...document.querySelectorAll('.wkgrid tr.pgris th.pn')].some(x => /echo/i.test(x.textContent))"), 'planning : « Afficher les absents » les remontre en gris')
        ok(await pg.evaluate("(() => { const a = pref('planAbs', true); CLOUD.warming = true; let err = null; try { ACT['plan-abs'](); } catch (e) { err = e; } const vu = pref('planAbs', true) === !a && !!document.querySelector('.pvue [data-act=plan-abs]'); CLOUD.warming = false; prefFlush(); const ok = !err && vu && myPrefs().planAbs === !a; setPref('planAbs', a); render(); return ok; })()"), 'planning : « Masquer les absents » marche aussi pendant le chargement de la base (réglage enregistré après)')
        ok(await pg.evaluate("(() => { const g = document.querySelector('.wkgrid tr.pgris th.ppc .pprint'), n = document.querySelector('.wkgrid tr:not(.pgris) th.ppc .pprint'); return !!g && !g.classList.contains('on') && !!n && n.classList.contains('on'); })()"), 'planning : coche « imprimer » à gauche, hors de la grille : présents cochés, absents pas cochés par défaut')
        ok(await pg.evaluate("(() => { const b = document.querySelector('.wkgrid tr.pgris th.ppc .pprint'), id = b.dataset.id, nm = persName(getPers(id)), avant = planSheetHTML().includes('>' + nm + '<'); b.click(); const apres = planSheetHTML().includes('>' + nm + '<'), mon = S.pweek || planWeek(), saved = db.reglages.planPrint?.[mon]?.[id] === true, on = document.querySelector('.wkgrid .pprint[data-id=\"' + id + '\"]').classList.contains('on'); document.querySelector('.wkgrid .pprint[data-id=\"' + id + '\"]').click(); return !avant && apres && saved && on && !planSheetHTML().includes('>' + nm + '<') && !(id in (db.reglages.planPrint?.[mon] || {})); })()"), 'planning : cocher un absent l’ajoute à la feuille imprimée (réglage commun), décocher l’enlève')
        ok(await pg.evaluate("(() => { const n = document.querySelector('.wkgrid tr:not(.pgris) th.ppc .pprint'), id = n.dataset.id, nm = persName(getPers(id)); n.click(); const r = !planSheetHTML().includes('>' + nm + '<'); document.querySelector('.wkgrid .pprint[data-id=\"' + id + '\"]').click(); return r && planSheetHTML().includes('>' + nm + '<'); })()"), 'planning : décocher un présent l’enlève de la feuille imprimée')
        await pg.evaluate("planInline(document.querySelector('.wkgrid .pc[data-who=\"row:autres\"]'), 'row:autres', S.pweek || planWeek(), null)"); await pg.wait_for_timeout(100)
        await pg.evaluate("(() => { const x = {id: 'rt1', who: 'row:ext', date: S.pweek || planWeek(), text: 'Écrit par un collègue'}; CLOUD.applyRemote({eventType: 'INSERT', new: {collection: 'plan', id: 'rt1', data: x, rev: 1}}); })()"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!!document.querySelector('.pinl textarea')"), 'planning partagé : un texte reçu d’un collègue n’efface pas la case qu’on écrit')
        await pg.evaluate("document.querySelector('.pinl')._commit(); render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("[...document.querySelectorAll('.wkgrid .pit')].some(b => /Écrit par un collègue/.test(b.textContent))"), 'planning partagé : le texte du collègue s’affiche')
        await pg.evaluate("tx(() => { db.plan = db.plan.filter(x => x.id !== 'rt1'); }); render()")
        await pg.evaluate("tx(() => { const e = db.personnes.find(p => /ECHO/.test(p.nom)); db.plan.push({id: 'pclash1', who: e.id, date: S.pweek || planWeek(), text: 'Travail oublié'}); }); render()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(() => { const th = [...document.querySelectorAll('.wkgrid tbody th.pn')].filter(x => x.style.getPropertyValue('--gc')); return th.length > 3 && th.every(x => x.style.getPropertyValue('--gc').startsWith('#')) && !/Éq\\./.test(document.querySelector('.wkgrid').textContent) && !document.querySelector('.wkgrid tr.pg'); })()"), 'planning : noms aux couleurs des groupes du fichier Excel, sans titres de groupe ni « Éq. »')
        await pg.evaluate("tx(() => { db.plan = db.plan.filter(x => x.id !== 'pclash1'); }); render()"); await pg.wait_for_timeout(200)
        await pg.evaluate("tx(() => db.taches.push({id:'t3', titre:'Contrôle éclairage', kksId:'', met:'elec', lieu:'E2 halle', src:'xl:divers travaux electriques|controle eclairage||1', assign:{type:'groupe', v:'Électricien'}, freq:{n:1, unite:'once'}, prochaine:'', actif:true, kind:'petit', prio:'haute'}, {id:'t3c', titre:'Réparer prise atelier', kksId:'', met:'elec', src:'xl:divers travaux electriques|reparer prise atelier||2', assign:{type:'groupe', v:'Électricien'}, freq:{n:1, unite:'once'}, prochaine:'', actif:true, kind:'petit'}, {id:'t3b', titre:'Préventif hors liste', kksId:'', assign:{type:'groupe', v:'Électricien'}, freq:{n:1, unite:'once'}, prochaine:'', actif:true, kind:'petit'})); S.pside = true; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(() => { const c = [...document.querySelectorAll('.pside .ps-t')]; return c.length > 0 && c.every(x => isListe(get('taches', x.dataset.tid))) && !document.querySelector('.pside [data-tid=t3b]') && /Électricité/.test(document.querySelector('.pside .ps-g summary').textContent) && /E2 halle/.test(document.querySelector('.pside [data-tid=t3]').textContent) && !document.querySelector('.pside [data-act=plan-met]'); })()"), 'Listes de travaux : seulement les listes Excel, rangées par métier, avec le lieu')
        await pg.evaluate("window._pr = 0; window._print1 = window.print; window.print = () => { window._pr++ }; window._noFilm = true; ACT['plan-print']({f:'a3'})"); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("!document.querySelector('dialog[open]') && window._pr === 1"), 'planning : imprimer en A3 directement, sans fenêtre de vérification')
        await pg.evaluate("window.print = window._print1; window._noFilm = false; document.body.classList.remove('land', 'a3')")
        await pg.evaluate("window._pr = 0; window._print0 = window.print; window.print = () => { window._pr++ }; ACT['plan-print']({f:'a4'})"); await pg.wait_for_timeout(300)
        pf = await pg.evaluate("[!!document.querySelector('.arch-fx [data-hairline=imprimante] svg path'), window._pr]")
        await pg.wait_for_timeout(2500)
        pf += await pg.evaluate("[!document.querySelector('.arch-fx'), window._pr]")
        await pg.evaluate("window.print = window._print0; endPrint(); endPrintLand()")
        ok(pf == [True, 0, True, 1], f'impression du planning : la feuille sort de l’imprimante, puis l’impression ({pf})')
        await capture('planning-metier')
        who = await pg.evaluate("db.personnes.find(p => p.nom === 'ALPHA').id"); mon = await pg.evaluate("S.pweek")
        # Glisser un travail du panneau « À planifier » dans une case
        tue = await pg.evaluate("isoAdd(S.pweek, 1)"); tid = await pg.evaluate("document.querySelector('.pside .ps-t[data-tid]').dataset.tid"); n_plan = await pg.evaluate("db.plan.length")
        await pg.drag_and_drop(f'.pside .ps-t[data-tid="{tid}"]', f'.wkgrid .pc[data-who="{who}"][data-date="{tue}"]'); await pg.wait_for_timeout(1500)
        ok(await pg.evaluate(f"db.plan.length === {n_plan} + 1 && db.plan.some(x => x.tacheId === '{tid}' && x.who === '{who}' && x.date === '{tue}') && !!document.querySelector('.wkgrid .pc[data-who=\"{who}\"][data-date=\"{tue}\"] .pit.task') && [...__srv.rows.values()].some(r => r.collection === 'plan' && r.data.tacheId === '{tid}')"), 'glisser un travail dans le planning : il reste dans la case et part dans la base')
        # au doigt : appui long sur un travail puis glisser jusqu'à une case (aperçu qui suit, case éclairée)
        wed = await pg.evaluate("isoAdd(S.pweek, 2)"); n_plan = await pg.evaluate("db.plan.length")
        tid2 = await pg.evaluate("(document.querySelector('.pside .ps-t[data-tid]') || {}).dataset?.tid || ''")
        if tid2:
            await pg.evaluate(f"(() => {{ const t = document.querySelector('.pside .ps-t[data-tid=\"{tid2}\"]'), r = t.getBoundingClientRect(); window._pd = (type, x, y, el) => (el || window).dispatchEvent(new PointerEvent(type, {{pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true}})); _pd('pointerdown', r.x + 10, r.y + 10, t); }})()")
            await pg.wait_for_timeout(350)
            ok(await pg.evaluate(f"(() => {{ const c = document.querySelector('.wkgrid .pc[data-who=\"{who}\"][data-date=\"{wed}\"]'); c.scrollIntoView({{block: 'center'}}); const r = c.getBoundingClientRect(); _pd('pointermove', r.x + r.width / 2, r.y + r.height / 2); const ok1 = !!document.querySelector('.ps-ghost') && c.classList.contains('drop'); _pd('pointerup', r.x + r.width / 2, r.y + r.height / 2); return ok1 && !document.querySelector('.ps-ghost') && db.plan.some(x => x.tacheId === '{tid2}' && x.date === '{wed}'); }})()"), 'planning au doigt : appui long, glisser, la case s’éclaire et reçoit le travail')
            await pg.wait_for_timeout(1300)
        # Poignée de recopie : étirer le travail sur mercredi et jeudi, puis le copier pour une autre personne
        thu = await pg.evaluate(f"isoAdd('{tue}', 2)")
        other = await pg.evaluate(f"document.querySelector('.wkgrid .pc[data-who]:not([data-who=\"{who}\"]):not([data-who^=\"row:\"])').dataset.who")
        async def tirer(dst_who, dst_date):
            h = await pg.query_selector(f'.wkgrid .pc[data-who="{who}"][data-date="{tue}"] .pit.task .pfill')
            await pg.hover(f'.wkgrid .pc[data-who="{who}"][data-date="{tue}"] .pit.task'); b = await h.bounding_box()
            c = await (await pg.query_selector(f'.wkgrid .pc[data-who="{dst_who}"][data-date="{dst_date}"]')).bounding_box()
            await pg.mouse.move(b['x'] + 5, b['y'] + 5); await pg.mouse.down(); await pg.mouse.move(c['x'] + 20, c['y'] + 10, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(400)
        await tirer(who, thu)
        ok(await pg.evaluate(f"['{tue}', isoAdd('{tue}', 1), '{thu}'].every(d => db.plan.some(x => x.who === '{who}' && x.date === d && x.tacheId === '{tid}')) && !document.querySelector('dialog[open]')"), 'planning : travail étiré sur plusieurs jours avec la poignée')
        await tirer(other, tue)
        ok(await pg.evaluate(f"db.plan.some(x => x.who === '{other}' && x.date === '{tue}' && x.tacheId === '{tid}')"), 'planning : travail copié pour une autre personne avec la poignée')
        # Comme Excel : la case visée est remplacée (pas mélangée), vers le bas toutes les personnes entre les deux, « Annuler » remet tout
        sauf = await pg.evaluate("JSON.stringify(db.plan)")
        gens = await pg.evaluate("""([who, d]) => { const abs = w => PCODE[presOf(getPers(w), d)?.code]?.[1] === 'abs';
          const w = [...new Set([...document.querySelectorAll('.wkgrid tbody .pc[data-who]')].map(c => c.dataset.who))].filter(w => !w.startsWith('row:') && (w === who || !abs(w))), i = w.indexOf(who);
          return i + 3 <= w.length ? w.slice(i + 1, i + 3) : w.slice(i - 2, i).reverse(); }""", [who, tue])
        await pg.evaluate("""([g, d]) => { tx(() => { db.plan = db.plan.filter(x => !(g.includes(x.who) && x.date === d)); db.plan.push({id: 'fx1', who: g[0], date: d, text: 'Ancien texte'}, {id: 'fx2', who: g[1], date: d, text: 'Autre ancien'}); }); render(); }""", [gens, tue]); await pg.wait_for_timeout(200)
        await tirer(gens[1], tue)
        r = await pg.evaluate("""([g, d, tid]) => { const l = g.map(w => db.plan.filter(x => x.who === w && x.date === d)); return (l.every(a => a.length === 1 && a[0].tacheId === tid) && /dont 2 remplacées/.test(document.querySelector('#toast').textContent)) || JSON.stringify([l, document.querySelector('#toast').textContent]); }""", [gens, tue, tid])
        if r is not True: print('     ', r)
        ok(r is True, 'planning : tiré vers le bas, toutes les personnes entre les deux, contenu remplacé')
        await pg.evaluate("undoLast(LASTTX.rev)")
        ok(await pg.evaluate("db.plan.some(x => x.id === 'fx1' && x.text === 'Ancien texte') && db.plan.some(x => x.id === 'fx2')"), 'planning : « Annuler » remet ce qui a été remplacé')
        r = await pg.evaluate("""([who, g, d]) => { const a = {id: 'fa', who, date: d, text: 'Nouveau'}, b = isoAdd(d, 1);
          tx(() => { db.plan = db.plan.filter(x => !(x.who === who && (x.date === d || x.date === b))); db.plan.push(a, {id: 'fb', who, date: b, text: 'Vieux'}); });
          const c = planFillCells(a, who, b); let n; tx(() => (n = planFill(a, c)));
          const l = db.plan.filter(x => x.who === who && x.date === b), v = planFillCells(a, g[1], b, 5, 60);
          return (c.length === 1 && n.rep === 1 && l.length === 1 && l[0].text === 'Nouveau' && v.length >= 2 && v.every(z => z.d === d)) || JSON.stringify([c, n, l, v]); }""", [who, gens, tue])
        if r is not True: print('     ', r)
        ok(r is True, 'planning : un texte tiré sur un autre jour remplace ; un petit écart de côté ne déborde pas sur le jour voisin')
        await pg.evaluate("s => { tx(() => { db.plan = JSON.parse(s); }); render(); }", sauf); await pg.wait_for_timeout(300)
        await pg.click(f'.wkgrid .pc[data-who="{who}"][data-date="{mon}"]'); await pg.keyboard.type('Texte de test'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate(f"db.plan.some(x => x.who === '{who}' && x.text === 'Texte de test')"), 'saisie directe dans le planning')
        await pg.evaluate(f"planDialog('{who}', '{mon}', db.plan.find(x => x.who === '{who}' && x.text === 'Texte de test'))"); await pg.wait_for_timeout(200)
        await pg.evaluate(f"document.querySelector('dialog[open] input[name=d][value=\"{tue}\"]').click(); document.querySelector('dialog[open] h2').click()"); await capture('dialogue-planning-copier')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(f"!!document.querySelector('.wkgrid') && db.plan.some(x => x.who === '{who}' && x.date === '{tue}' && /Texte de test/.test(x.text || ''))"), 'planning : texte copié sur un autre jour depuis sa fenêtre')
        await pg.evaluate(f"planDialog('{who}', '{mon}')"); await pg.wait_for_timeout(200)
        await pg.fill('dialog[open] textarea[name=text]', 'Ronde hebdo'); await pg.evaluate("document.querySelector('dialog[open] .pcopy').open = true"); await pg.click('dialog[open] input[name=rep][value="4"]', force=True); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(f"[0, 7, 14, 21].every(k => db.plan.some(x => x.who === '{who}' && x.date === isoAdd('{mon}', k) && x.text === 'Ronde hebdo')) && !db.plan.some(x => x.text === 'Ronde hebdo' && x.date === isoAdd('{mon}', 28)) && planRepeat(['2026-12-14'], 'an').all.join() === '2026-12-14,2026-12-21,2026-12-28'"), 'planning : « Chaque semaine » remplit les semaines suivantes')
        # Pièces, ordinateur : « Parcourir » = une seule arborescence (installation KKS, emplacements) à la place des menus
        await pg.evaluate("tx(() => { const ks = db.kks.filter(k => sysEff(k.code)); if (ks.length) db.pieces.slice(0, 3).forEach(p => { p.kks = [...new Set([...p.kks, ks[0].id])]; }); })")
        await aller("S.sel.pieces=null; S.ploc=''; S.pnav=''; S.pall=false; S.q.pieces=''; go('pieces')", 'pieces-parcourir', 300)
        ok(await pg.evaluate("!!document.querySelector('#list .ptree') && !document.querySelector('details[data-ploc]') && !document.querySelector('#locpop') && /Par installation/.test(document.querySelector('.ptree').textContent) && /Par emplacement/.test(document.querySelector('.ptree').textContent)"), 'Pièces : « Parcourir » par installation et par emplacement, plus de menu Emplacement')
        for _ in range(3):
            await pg.evaluate("(() => { const b = [...document.querySelectorAll('.ptree [data-act=pt-tog][aria-expanded=false]')].find(b => b.dataset.k.startsWith('s:')); b && b.click(); })()"); await pg.wait_for_timeout(100)
        await pg.evaluate("document.querySelector('.ptree .tk').click()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(() => { const k = getKks(S.pnav.slice(2)); return !!k && document.querySelectorAll('#list .prow').length > 0 && [...document.querySelectorAll('#list .prow')].every(r => getPiece(r.dataset.id).kks.includes(k.id)) && !!document.querySelector('.pcrumb'); })()"), 'Pièces : un équipement de l’arborescence montre ses pièces')
        await pg.evaluate("document.querySelector('[data-act=pt-home]').click()"); await pg.wait_for_timeout(150)
        await pg.evaluate("document.querySelector('.ptree [data-k^=\"l:\"]').click()"); await pg.wait_for_timeout(100)
        await pg.evaluate("document.querySelector('.ptree [data-loc]').click()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!!S.ploc && document.querySelectorAll('#list .prow').length > 0 && !S.pnav"), 'Pièces : un local de l’arborescence filtre la liste')
        ok(await pg.evaluate("(() => { const L = db.lieux.find(l => /^[A-Z]\\d/.test(lieuCode(l).split(' / ').pop())); if (!L) return true; const c = lieuCode(L), g = c.slice(0, c.lastIndexOf(' / ') + 4) + '*', o = c.slice(0, c.lastIndexOf(' / ') + 3) + (c[c.lastIndexOf(' / ') + 3] === 'Z' ? 'Y' : 'Z') + '*', p = {stock: [{lieuId: L.id, qte: 1}]}; return plocHas(p, g) && !plocHas(p, o) && plocHas(p, c.split(' / ')[0]); })()"), 'Pièces : « Rangée A » prend A10A, pas une autre rangée')
        await pg.evaluate("ACT['pt-home'](); fillList()")
        await aller("go('interventions'); interventionDialog(null)", 'dialogue-rapport', 300)
        ok(await pg.evaluate("!!document.querySelector('dialog[open] [data-padd]') && !document.querySelector('dialog[open] [data-pgrid]')"), 'intervenants par recherche seule')

        # Recherche de pièces rapide, même avec beaucoup de pièces
        t = await pg.evaluate("""(() => { const k = db.kks.map(x => x.id), l = db.lieux.map(x => x.id), keep = db.pieces;
          for (let i = 0; i < 6000; i++) db.kks.push({id: 'pk' + i, code: '0XYZ' + i, designation: 'Équipement ' + i});
          db.pieces = keep.concat(Array.from({length: 6000}, (_, i) => ({id: 'pp' + i, ref: String(100000 + i), designation: 'Pièce de test ' + i + (i % 7 ? ' joint' : ' roulement'), fabricant: 'Fab ' + (i % 50), kks: ['pk' + i, ...k.slice(0, 1)], stock: l.length ? [{lieuId: l[i % l.length], qte: i % 5}] : [], arch: false})));
          S.view = 'pieces'; S.sel.pieces = null; render();
          const t0 = performance.now();
          for (const q of ['r', 'ro', 'rou', 'roul', 'roulement 12', '0xyz59']) { S.q.pieces = q; fillList(); }
          const ms = performance.now() - t0;
          const n = (S.q.pieces = 'roulement 12', filteredPieces().length);
          db.pieces = keep; db.kks = db.kks.filter(x => !String(x.id).startsWith('pk')); S.q.pieces = ''; render();
          return [Math.round(ms), n]; })()""")
        print('     recherche 6000 pièces :', t[0], 'ms pour 6 frappes,', t[1], 'résultats')
        ok(t[0] < 1500 and t[1] > 0, 'recherche de pièces rapide (6000 pièces, plusieurs mots)')
        # Étagère (figure Hairline) : page Emplacements sans choix ; « C54A » = rangée C, étage 5, étagère 4, caisse A (règle Tridel : étage d'abord)
        await pg.set_viewport_size({'width': 1300, 'height': 820})
        await pg.evaluate("""(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close());
          const s = db.salles[0].id;
          /* les caisses vides ne sont plus dessinées (garde-fou etgFull) : les emplacements des tests reçoivent une pièce */
          window._plein = rx => tx(() => { let z = db.pieces.find(p => p.id === 'pzfull'); if (!z) db.pieces.push(z = {id: 'pzfull', ref: 'ZFULL', designation: 'Pièce de remplissage', unite: 'pce', notes: '', kks: [], stock: []}); for (const l of db.lieux) if (rx.test(l.id) && !db.pieces.some(p => p.stock.some(x => x.lieuId === l.id && x.qte > 0))) z.stock.push({lieuId: l.id, qte: 1}); });
          tx(() => { for (const [id, ch] of [['et1', ['C14', 'A']], ['et2', ['C14', 'B']], ['et3', ['C34', 'C']], ['et4', ['C54', 'A']], ['et6', ['C14', 'C']], ['et5', ['A11', 'B']], ['et7', ['A', '21', 'Palette 1']], ['et8', ['A', '21', 'Palette 2']], ['et9', ['Armoire F (informatique)', 'F1']], ['et10', ['Armoire F (informatique)', 'F5']]]) db.lieux.push({id, salleId: s, chemin: ch});
            db.pieces[0].stock.push({lieuId: 'et3', qte: 2}); }); _plein(/^et\\d+$/);
          S.view = 'lieux'; S.sel.lieux = null; S.etg = null; render(); })()"""); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('[data-hairline=etagere] svg path.caisse').length === 5 && document.querySelector('[data-hairline=etagere]').dataset.rows === '5' && JSON.parse(document.querySelector('[data-hairline=etagere]').dataset.items).map(c => c.slice(0, 6).join()).join(' ') === '0,0,c,0,0,0 0,0,c,1,0,0 0,0,c,2,0,0 0,2,c,0,0,0 0,4,c,0,0,0' && document.querySelector('[data-hairline=etagere]').dataset.units === '1'"), 'rangée C : seule l’étagère 4 est dessinée (aucune étagère vide) : 3 emplacements = 3 caisses côte à côte, 1 seul avec une lettre = une caisse')
        ok(await pg.evaluate("etgLayout([{cr: 0}], 1)[0].k === 'p' && etgLayout([{cr: 0}, {cr: 1}], 2).every(x => x.k === 'c' && !x.st) && etgLayout([0, 1, 2, 3].map(cr => ({cr})), 2).filter(x => x.st).length === 2 && etgLayout([0, 1, 2].map(cr => ({cr})), 2).map(x => x.k + x.x + x.st + x.nc).join() === 'c003,c103,c203'"), 'étage : 1 en bas = palette, 2 côte à côte, 3 côte à côte sans place vide, 4 = 2 × 2')
        ok(await pg.evaluate("document.querySelectorAll('#list .eg-row').length >= 3 && document.querySelectorAll('#list .eg-row.open').length === 1 && document.querySelectorAll('#list .eg-row.open .eg-sh').length === 1 && document.querySelectorAll('#list .eg-row.open .eg-c').length === 5 && document.querySelector('#list .eg-c.full').textContent.startsWith('Caisse') && document.querySelector('#list').scrollWidth <= document.querySelector('#list').clientWidth + 1"), 'liste en texte : rangées, la rangée dessinée ouverte, ses étages en pastilles, sans défilement de côté')
        ok(await pg.evaluate("etgParse({chemin: ['C54', 'A']}).lv === 5 && etgParse({chemin: ['C54', 'A']}).row === 'C' && etgParse({chemin: ['C31', 'A']}).lv === 3 && etgParse({chemin: ['C31', 'A']}).sh === 10 && etgParse({chemin: ['C31', 'A']}).cr === 0 && /étagère 1 · étage 3 · caisse A/.test(etgWords(etgParse({chemin: ['C31', 'A']}))) && etgParse({chemin: ['A', '11', '1']}).sh === 10 && (p => p.row === 'A' && p.sh === 20 && p.lv === 2 && p.pal === 2 && p.cr === null)(etgParse({chemin: ['A', '22', 'Palette 2']})) && etgCode(etgParse({chemin: ['A', '22', 'Palette 2']})) === 'A22 · Palette 2'"), 'codes d’emplacement compris (C45A, A / 11 / 1, A / 22 / Palette 2)')
        ok(await pg.evaluate("(() => { const d = structuredClone(db); delete d.meta.ordEtageV; d.salles.push({id: 'sx21', code: 'E1.21'}, {id: 'sx22', code: 'E1.22'}); d.lieux.push({id: 'lx1', salleId: 'sx21', chemin: ['B10', 'A']}, {id: 'lx2', salleId: 'sx21', chemin: ['A10', 'A']}, {id: 'lx3', salleId: 'sx22', chemin: ['C31', 'A']}); d.reglages.rayons = {...(d.reglages.rayons || {}), 'sx21|A': {ord: 'etage', sens: 'd'}}; const r = migrate(d).reglages.rayons; return r['sx21|B'].ord === 'etagere' && r['sx21|A'].ord === 'etage' && r['sx21|A'].sens === 'd' && !r['sx22|C']; })()"), 'E1.21 garde sa lecture actuelle, les autres locaux suivent la règle étage d’abord')
        ok(await pg.evaluate("(() => { const d = structuredClone(db); delete d.meta.large121V; d.salles.push({id: 'sy21', code: 'E1.21'}, {id: 'sy22', code: 'E1.22'}); d.lieux.push({id: 'ly1', salleId: 'sy21', chemin: ['B10', 'A']}, {id: 'ly2', salleId: 'sy21', chemin: ['Armoire F', 'F5']}, {id: 'ly3', salleId: 'sy22', chemin: ['C31', 'A']}); const r = migrate(d).reglages.rayons; return r['sy21|B'].w === 3 && !r['sy21|A'] && !r['sy22|C']; })()"), 'E1.21 : étagères de 3 caisses de large')
        ok(await pg.evaluate("(() => { tx(() => { db.salles.push({id: 'spl', code: 'E9.91'}); db.reglages.rayons = {...db.reglages.rayons, 'spl|C': {ord: 'etage', w: 3}, 'spl|A': {w: 3}}; db.lieux.push({id: 'lpl1', salleId: 'spl', chemin: ['C', '40', 'Palette 1'], rang: 'palette'}, {id: 'lpl2', salleId: 'spl', chemin: ['C', '10']}, {id: 'lpl4', salleId: 'spl', chemin: ['C', '1 Gauche']}, {id: 'lpl3', salleId: 'spl', chemin: ['A', '10', '1'], rang: 'bac'}); }); const o = planLayout('spl'), L = k => (o.rows || o).find(x => (x.R?.row || x.key) === k)?.L; const r = [L('C'), L('A')]; tx(() => { db.lieux = db.lieux.filter(l => l.salleId !== 'spl'); db.salles = db.salles.filter(x => x.id !== 'spl'); delete db.reglages.rayons['spl|C']; delete db.reglages.rayons['spl|A']; }); return Math.abs(r[0] - 5.7) < 0.01 && Math.abs(r[1] - 1.8) < 0.01; })()"), 'plan : dans un palettier, chaque étagère a la largeur de 3 palettes ; 3 caisses = 1,8 m')
        ok(await pg.evaluate("(() => { const d = structuredClone(db); delete d.meta.e113V; d.salles.push({id: 'sz13', code: 'E1.13'}); const r = migrate(d).reglages; return r.locaux.sz13.lect === 'lettre' && r.locaux.sz13.n === 3 && r.rayons['sz13|Palettier 1'].w === 3; })()"), 'E1.13 : palettiers de 3 niveaux, 3 palettes de large')
        ok(await pg.evaluate("(() => { const ls = [], z = {id: 'pz13', ref: 'Z13', designation: 'Palette test', unite: 'pce', notes: '', kks: [], stock: []}; tx(() => { db.salles.push({id: 'st13', code: 'E7.13'}); db.reglages.locaux = {...(db.reglages.locaux || {}), st13: {lect: 'lettre', n: 3}}; db.pieces.push(z); let i = 0; for (const L of 'ABCDEF') for (const n of [1, 2]) { db.lieux.push({id: 'pt' + i, salleId: 'st13', chemin: [L, 'Palette ' + n]}); z.stock.push({lieuId: 'pt' + i, qte: 1}); i++; } }); const p = id => etgParse(getLieu(id)); const a = p('pt0'), c = p('pt5'), dd = p('pt6'); const res = a.row === 'Palettier 1' && a.lv === 2 && c.lv === 0 && c.pal === 2 && dd.row === 'Palettier 2' && dd.lv === 2 && ltLetter({salleId: 'st13', row: 'Palettier 2'}, 0) === 'F'; tx(() => { db.lieux = db.lieux.filter(l => l.salleId !== 'st13'); db.salles = db.salles.filter(x => x.id !== 'st13'); db.pieces = db.pieces.filter(x => x.id !== 'pz13'); delete db.reglages.locaux.st13; }); return res; })()"), 'lettres empilées par 3 : A en haut, C au sol, D-E-F à côté')
        # Toutes les combinaisons : rangées A-D, étages 1 à 9, étagères 0 à 9, caisses A-B, dans un autre local que E1.21
        bad = await pg.evaluate("""(() => { const sid = 'sall'; tx(() => { db.salles.push({id: sid, code: 'E7.77', nom: 'Contrôle'}); for (const r of 'ABCD') for (let e = 1; e <= 9; e++) for (let g = 0; g <= 9; g++) for (const c of 'AB') db.lieux.push({id: `z${r}${e}${g}${c}`, salleId: sid, chemin: [`${r}${e}${g}${c}`]}); });
          const rows = etgAllRows().filter(R => R.salleId === sid), err = [];
          for (const l of db.lieux.filter(l => l.salleId === sid)) { const [, r, e, g, c] = l.id.match(/^z(.)(.)(.)(.)$/), R = rows.find(R => R.row === r), u = R && R.units.find(u => u.sh === +g * 10), here = u && (u.lvs[+e] || []).find(x => x.l.id === l.id), x = etgParse(l);
            if (!here || x.cr !== 'AB'.indexOf(c) || etgCode(x) !== r + e + g + c || etgWords(x) !== `étagère ${g} · étage ${e} · caisse ${c}`) err.push(l.id); }
          const R = rows.find(R => R.row === 'C'), ok31 = R.units.indexOf(R.units.find(u => u.sh === 10)) === 1;
          tx(() => { db.lieux = db.lieux.filter(l => l.salleId !== sid); db.salles = db.salles.filter(s => s.id !== sid); });
          return ok31 ? err.slice(0, 5).join(' ') + (err.length ? ` (${err.length})` : '') : 'étagère 1 pas en 2e position'; })()""")
        bad2 = await pg.evaluate("""(() => { const s = db.salles[0].id, t = ch => etgParse({id: 'tmp' + ch.join(), salleId: s, chemin: ch}), err = [];
          for (const ch of [['C31A'], ['C31', 'A'], ['C', '31', 'A'], ['C3', '1', 'A'], ['c31a'], ['C 31 A'], ['C3.1', 'A'], ['C-31-A']]) { const x = t(ch); if (!x || x.row !== 'C' || x.lv !== 3 || x.sh !== 10 || x.cr !== 0) err.push(ch.join('/')); }
          const p = t(['C', '31', 'Palette 2']); if (!p || p.lv !== 3 || p.sh !== 10 || p.pal !== 2) err.push('palette');
          return err.join(' '); })()""")
        ok(bad2 == '', 'C31A compris quelle que soit l’écriture (C31 / A, C / 31 / A, c31a, C3.1A, palette) ' + bad2)
        bad3 = await pg.evaluate("""(() => { const sid = 'sdup'; tx(() => { db.salles.push({id: sid, code: 'E7.78', nom: 'Doublons'}); for (const [id, ch] of [['d1', ['D21A']], ['d2', ['D21B']], ['d3', ['D', '21']], ['d4', ['D01A']], ['d5', ['D', 'Sol']], ['d6', ['D91A']], ['d7', ['D21']], ['d8', ['D', '1', 'A']]]) db.lieux.push({id, salleId: sid, chemin: ch}); }); _plein(/^d\\d$/);
          const rows = etgAllRows().filter(R => R.salleId === sid), err = [];
          if (rows.length !== 1 || rows[0].row !== 'D') err.push('rangées : ' + rows.map(R => R.row).join(','));
          const drawn = new Set(rows.flatMap(R => R.units.flatMap(u => Object.values(u.lvs).flat().map(x => x.l.id))));
          for (const id of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8']) if (!drawn.has(id)) err.push('pas dessiné ' + id);
          const box = document.createElement('div'); box.innerHTML = etgStage(rows[0], [], ''); if (!box.firstChild?.dataset?.items) return 'pas de dessin : ' + box.innerHTML.slice(0, 160) + ' · ' + ['d1', 'd5', 'd8'].map(id => etgN(getLieu(id))).join(); const st = box.firstChild, it = JSON.parse(st.dataset.items), ids = JSON.parse(st.dataset.ids), at = id => it[ids.indexOf(id)];
          const u21 = rows[0].units.find(u => Object.values(u.lvs).flat().some(x => x.l.id === 'd1'));
          for (const id of ['d2', 'd3', 'd7']) if (!(u21.lvs[2] || []).some(x => x.l.id === id)) err.push(id + ' pas sur étagère 1, étage 2');
          if (rows[0].units.some(u => u.g && Object.values(u.lvs).flat().some(x => ['d1', 'd2', 'd3', 'd4', 'd6', 'd7'].includes(x.l.id)))) err.push('code lisible dans « autres »');
          if (at('d4')[1] !== 0 || at('d1')[1] !== 2 || at('d6')[1] !== 9 || +st.dataset.rows !== 10) err.push('étages ' + [at('d4')[1], at('d1')[1], at('d6')[1], st.dataset.rows]);
          tx(() => { db.lieux = db.lieux.filter(l => l.salleId !== sid); db.salles = db.salles.filter(s => s.id !== sid); });
          return err.join(' ; '); })()""")
        ok(bad3 == '', 'une seule rangée par lettre : D21A, D / 21, D01A (au sol), D91A (étage 9), « D / Sol » tous dans la rangée D ' + bad3)
        # Contrôle complet des rayons : 14 locaux tirés au hasard (graine fixe), toutes les écritures de code,
        # lecture « étage d'abord » et « étagère d'abord », sens droite, puis ajout d'étagères, d'étages, de rangées.
        bad4 = await pg.evaluate("""(() => {
          let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
          const err = [], exp = new Map(), sids = [];
          const write = (L, a, b, tail, st) => {
            const d = '' + a + b, l = st % 2 ? L.toLowerCase() : L;
            if (!tail) return st % 3 === 0 ? [l + d] : [l, d];
            if (/^Palette/.test(tail)) return [l, d, tail];
            return [[l + d + tail], [l + d, tail], [l, d, tail], [l + ' ' + d + ' / ' + tail.toLowerCase()]][st % 4];
          };
          let n = 0;
          const zp = {id: 'rzp', ref: 'RZP', designation: 'Pièce du contrôle', unite: 'pce', notes: '', kks: [], stock: []};
          db.pieces.push(zp);
          const add = (sid, L, eg, et, tail, ord) => {
            const id = 'rz' + (n++), [a, b] = ord === 'etagere' ? [eg, et] : [et, eg];
            db.lieux.push({id, salleId: sid, chemin: write(L, a, b, tail, rnd(12))});
            const vide = rnd(7) === 0; // garde-fou : environ un emplacement sur sept est vide, il ne doit jamais être dessiné ni listé
            if (!vide) zp.stock.push({lieuId: id, qte: 1});
            exp.set(id, {sid, L, eg, et, vide});
          };
          const verify = tag => {
            const all = etgAllRows();
            for (const sid of sids) {
              const rows = all.filter(R => R.salleId === sid), seen = new Map();
              for (const R of rows) {
                if (R.gen) { err.push(tag + ' rangée automatique ' + R.row); continue; }
                const shs = R.units.map(u => u.sh);
                if (shs.some((v, i) => i && v <= shs[i - 1])) err.push(tag + ' ' + R.key + ' étagères ' + shs);
                if (R.units.some(u => u.g)) err.push(tag + ' ' + R.key + ' étagère « autres »');
                if (etgCount(R) !== R.units.length + ' ' + plural(R.units.length, 'étagère', 'étagères')) err.push(tag + ' compte ' + R.key);
                for (const u of R.units) for (const [lv, arr] of Object.entries(u.lvs)) for (const x of arr) {
                  const e = exp.get(x.l.id);
                  if (seen.has(x.l.id)) err.push(tag + ' deux fois ' + x.l.id);
                  seen.set(x.l.id, 1);
                  if (!e) { err.push(tag + ' inconnu ' + x.l.id); continue; }
                  if (R.row !== e.L || u.sh !== e.eg * 10 || +lv !== e.et || x.sh !== u.sh) err.push(tag + ' ' + x.l.chemin.join('/') + ' lu ' + R.row + ' ét.' + u.sh / 10 + ' étage ' + lv + ' attendu ' + e.L + ' ét.' + e.eg + ' étage ' + e.et);
                }
                const F = etgFull(R), nb = F.units.flatMap(u => Object.values(u.lvs).flat()).length;
                if (!nb) continue;
                const box = document.createElement('div');
                box.innerHTML = etgStage(R, [], '');
                const st = box.firstChild, it = JSON.parse(st.dataset.items), ids = JSON.parse(st.dataset.ids);
                if (ids.length !== nb || new Set(ids).size !== nb) err.push(tag + ' dessin ' + R.key + ' ' + ids.length + '/' + nb);
                if (+st.dataset.units !== F.units.length) err.push(tag + ' largeur ' + R.key);
                const lo = Math.min(...F.units.flatMap(u => Object.keys(u.lvs).map(Number))), base = Math.max(R.b ?? 1, lo);
                if (!it.some(x => x[1] === 0)) err.push(tag + ' étage vide en bas (ça flotte) ' + R.key);
                if (!it.some(x => x[1] === +st.dataset.rows - 1)) err.push(tag + ' étage vide en haut ' + R.key);
                ids.forEach((id, i) => {
                  const e = exp.get(id), k = F.units.findIndex(u => !u.g && u.sh === e.eg * 10), pos = R.sens === 'd' ? F.units.length - 1 - k : k;
                  if (e.vide) err.push(tag + ' caisse vide dessinée ' + id);
                  if (k < 0) err.push(tag + ' étagère absente ' + id);
                  if (F.units.some(u => !Object.values(u.lvs).some(a => a.length))) err.push(tag + ' étagère vide dessinée ' + R.key);
                  if (it[i][0] !== pos || it[i][1] !== e.et - base) err.push(tag + ' place dessinée ' + id);
                });
                S.etg = R.key;
                const li = document.createElement('div');
                li.innerHTML = etgListHTML(db.lieux.filter(l => l.salleId === sid && liveLieu(l)), null).html;
                const chips = [...li.querySelectorAll('.eg-row.open [data-id]')].map(b => b.dataset.id).filter(id => exp.get(id)?.L === R.row);
                if (chips.some(id => exp.get(id).vide)) err.push(tag + ' caisse vide listée ' + R.key);
                if (chips.length !== nb || new Set(chips).size !== nb) err.push(tag + ' liste ' + R.key + ' ' + chips.length + '/' + nb);
              }
              for (const [id, e] of exp) if (e.sid === sid && !seen.has(id)) err.push(tag + ' manque ' + id);
            }
          };
          tx(() => {
            for (let s = 0; s < 14; s++) {
              const sid = 'rzs' + s; sids.push(sid);
              db.salles.push({id: sid, code: 'E8.' + (10 + s), nom: 'Contrôle ' + s});
              for (const L of 'ABCDEFGH'.slice(0, 1 + rnd(5))) {
                const ord = rnd(4) === 0 ? 'etagere' : 'etage';
                db.reglages.rayons = {...(db.reglages.rayons || {}), [sid + '|' + L]: {ord, sens: rnd(3) === 0 ? 'd' : ''}};
                for (let eg = 0; eg < 10; eg++) {
                  if (rnd(3) === 0) continue;
                  for (let et = 0; et < 10; et++) {
                    const k = rnd(9);
                    if (k < 4) continue;
                    if (k === 4) add(sid, L, eg, et, '', ord);
                    else if (k === 5) { add(sid, L, eg, et, '', ord); add(sid, L, eg, et, 'A', ord); add(sid, L, eg, et, 'B', ord); }
                    else if (k === 6) for (const c of 'ABCDEF'.slice(0, 1 + rnd(6))) add(sid, L, eg, et, c, ord);
                    else if (k === 7) { add(sid, L, eg, et, 'Palette 1', ord); add(sid, L, eg, et, 'Palette 2', ord); }
                    else add(sid, L, eg, et, 'ABCD'[rnd(4)], ord);
                  }
                }
              }
            }
          });
          verify('départ');
          // ajouter une étagère au bout, une étagère au milieu, un étage tout en haut, une nouvelle rangée
          tx(() => {
            add('rzs0', 'A', 9, 9, 'A', (db.reglages.rayons['rzs0|A'] || {}).ord);
            add('rzs1', 'A', 0, 0, '', (db.reglages.rayons['rzs1|A'] || {}).ord);
            add('rzs2', 'A', 5, 9, 'C', (db.reglages.rayons['rzs2|A'] || {}).ord);
            add('rzs3', 'Z', 3, 4, 'B', 'etage');
            add('rzs3', 'Z', 3, 4, '', 'etage');
          });
          verify('ajout');
          // changer la lecture d'une rangée : tout est relu
          tx(() => {
            const k = 'rzs0|A', o = db.reglages.rayons[k].ord || 'etage', nw = o === 'etage' ? 'etagere' : 'etage';
            db.reglages.rayons[k] = {ord: nw};
            for (const [id, e] of exp) if (e.sid === 'rzs0' && e.L === 'A') exp.set(id, {...e, eg: e.et, et: e.eg});
          });
          verify('lecture changée');
          // le dessin se monte vraiment dans la page, sans erreur
          const host = document.createElement('div'); document.body.appendChild(host);
          host.innerHTML = etgAllRows().filter(R => sids.includes(R.salleId)).slice(0, 6).map(R => etgStage(R, [], '')).join('');
          hlMount();
          if (host.querySelectorAll('svg').length < 6) err.push('dessins non montés ' + host.querySelectorAll('svg').length);
          host.remove(); hlMount();
          { const e0 = [...exp].find(([id, e]) => e.vide), b2 = document.createElement('div'), R0 = e0 && etgAllRows().find(R => R.units.some(u => Object.values(u.lvs).flat().some(x => x.l.id === e0[0])));
            if (R0) { b2.innerHTML = etgStage(R0, [e0[0]], ''); if (!b2.querySelector('[data-ids]') || !JSON.parse(b2.querySelector('[data-ids]').dataset.ids).includes(e0[0])) err.push('fiche d’un emplacement vide : sa caisse doit rester'); } }
          tx(() => { db.pieces = db.pieces.filter(p => p !== zp); db.lieux = db.lieux.filter(l => !sids.includes(l.salleId)); db.salles = db.salles.filter(s => !sids.includes(s.id)); for (const k of Object.keys(db.reglages.rayons)) if (sids.some(s => k.startsWith(s + '|'))) delete db.reglages.rayons[k]; });
          return err.length + ' erreurs sur ' + exp.size + ' emplacements' + (err.length ? ' : ' + err.slice(0, 12).join(' ; ') : '');
        })()""")
        ok(bad4.startswith('0 erreurs'), 'contrôle complet des rayons (14 locaux, ajout d’étagères, d’étages, de rangées, lecture changée) : ' + bad4)
        ok(bad == '', 'règle partout : 720 codes (A-D, étages 1-9, étagères 0-9) tous à leur place, C31A = étagère 1 (la 2e), étage 3, caisse A ' + bad)
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-etagere.png'))
        # Dessin des rayons (Options) : rangée B lue « étage puis étagère », qui commence à droite (comme le local E1.21)
        await pg.evaluate("""(() => { const s = db.salles[0].id; tx(() => { for (let e = 0; e < 4; e++) for (let g = 1; g <= 3; g++) db.lieux.push({id: 'rb' + g + e, salleId: s, chemin: ['B' + g + e]}); }); _plein(/^rb/); S.rayK = s + '|B'; S.opt = 'rayons'; go('options'); })()"""); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("document.querySelectorAll('.ray-t li').length >= 2 && !!document.querySelector('.ray-v [data-hairline] svg')"), 'Options › Dessin des rayons : une ligne par rangée et son dessin')
        await pg.select_option('.ray-t select[data-k$="|B"][data-f=ord]', 'etage'); await pg.wait_for_timeout(300)
        await pg.select_option('.ray-t select[data-k$="|B"][data-f=sens]', 'd'); await pg.wait_for_timeout(400)
        await capture('options-rayons')
        ok(await pg.evaluate("(st => { const it = JSON.parse(st.dataset.items), ids = JSON.parse(st.dataset.ids); return st.dataset.units === '4' && st.dataset.rows === '3' && it[ids.indexOf('rb10')][0] === 3 && it[ids.indexOf('rb10')][1] === 0 && it[ids.indexOf('rb30')][1] === 2 && it[ids.indexOf('rb13')][0] === 0; })(document.querySelector('.ray-v [data-hairline]')) && etgCode(etgParse(get('lieux', 'rb21'))) === 'B21' && /étagère 1 · étage 2/.test(etgWords(etgParse(get('lieux', 'rb21'))))"), 'rangée B : B10 en bas à droite, B30 au-dessus, Bx3 à gauche')
        await pg.evaluate("window._noFilm = true; tx(() => { db.lieux = db.lieux.filter(l => !/^rb/.test(l.id)); delete db.reglages.rayons; }); S.view = 'lieux'; S.sel.lieux = null; S.etg = null; render()"); await pg.wait_for_timeout(300)
        box = await pg.evaluate("(() => { const e = document.querySelector('[data-hairline=etagere]'); e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
        await pg.wait_for_timeout(300)
        found = False
        for gy in range(10, 95, 2):
            for gx in range(4, 98, 2):
                await pg.mouse.move(box[0] + box[2] * gx / 100, box[1] + box[3] * gy / 100)
                if 'C34C' in (await pg.inner_text('.hl-read')): found = True; break
            if found: break
        await pg.wait_for_timeout(900)
        ok(found and '1 pièce' in await pg.inner_text('.hl-read'), 'étagère : la caisse survolée dit son code et ses pièces')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-etagere-survol.png'))
        await pg.mouse.click(box[0] + box[2] * gx / 100, box[1] + box[3] * gy / 100); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("S.sel.lieux === 'et3'"), 'étagère : un clic ouvre l’emplacement')
        await pg.evaluate("S.sel.lieux = null; render()"); await pg.wait_for_timeout(100)
        await pg.click('#list .eg-rh'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelector('.etg-h b').textContent === 'Rangée A' && document.querySelector('#list .eg-row.open .eg-rh b').textContent === 'Rangée A'"), 'liste : un clic sur une rangée l’ouvre et la montre à droite')
        ok(await pg.evaluate("(t => t.includes('Palette 1') && t.includes('Palette 2'))(document.querySelector('#list .eg-row.open').textContent) && (s => /(^| )\\d+,1,p,0,2,0/.test(s) && /(^| )\\d+,1,p,1,2,0/.test(s))(JSON.parse(document.querySelector('[data-hairline=etagere]').dataset.items).map(c => c.slice(0, 6).join()).join(' '))"), 'palettes numérotées : côte à côte sur leur étage')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-etagere-palettes.png'))
        await pg.evaluate("tx(() => { getLieu('et5').chemin = ['A', '11', 'Palette 1']; }); render()"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("JSON.parse(document.querySelector('[data-hairline=etagere]').dataset.items).some(q => q[1] === 0 && q[2] === 'p')"), 'étagère : palette tout en bas (posée par terre)')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-etagere-palette-sol.png'))
        await pg.evaluate("tx(() => { getLieu('et5').chemin = ['A11', 'B']; }); render()"); await pg.wait_for_timeout(300)
        await pg.evaluate("tx(() => addStock(getPiece('p1'), 'et3', 2, 'Test magasin')); go('accueil')"); await pg.wait_for_timeout(1600)
        ok(await pg.evaluate("!!document.querySelector('.hm-stage [data-hairline=etagere]') && /\\+2/.test(document.querySelector('.hm-stage .hl-read').textContent) && !!document.querySelector('.hm-list li.on')"), 'accueil : le magasin vivant sort la caisse du dernier mouvement')
        await pg.evaluate("render(); render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('.hm-stage [data-hairline] svg path').length > 10 && document.querySelectorAll('.hm-stage .hl-read').length === 1"), 'accueil : le dessin du magasin reste affiché après une mise à jour, un seul texte dessous')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-accueil-magasin.png'))
        await pg.evaluate("go('lieux')"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(() => { tx(() => { db.pieces.push({...structuredClone(getPiece('p1')), id: 'p0zero', ref: '77777', designation: 'Pièce épuisée', stock: [], photos: [], kks: []}); db.mouvements.push({id: 'mz', date: '2026-10-01T08:00:00', pieceId: 'p0zero', lieuId: 'et3', qte: -2, motif: ''}); }); go('pieces', 'p0zero'); const t = document.querySelector('.pv-kw').textContent; const ok = /Se range ici/.test(t) && /E9\\.99/.test(t) && !!document.querySelector('.pv-etg'); tx(() => { db.pieces = db.pieces.filter(p => p.id !== 'p0zero'); db.mouvements = db.mouvements.filter(m => m.id !== 'mz'); }); go('lieux'); return ok; })()"), 'pièce à 0 : on voit quand même où elle se range')
        ok(await pg.evaluate("(p => p && p.arm && p.lv === 5 && p.row === 'Armoire F (informatique)' && etgCode(p) === 'F5')(etgParse({chemin: ['Armoire F (informatique)', 'F5']})) && lieuAuto({chemin: ['Armoire F (informatique)', 'F5']}).meuble === 'armoire' && lieuAuto({chemin: ['A', '21', 'Palette 1']}).rang === 'palette' && lieuAuto({chemin: ['C54', 'A']}).rang === 'bac'"), 'emplacements : armoire (F5 = étage 5), palette et bac reconnus dans les codes')
        await pg.evaluate("S.etg = etgAllRows().find(R => R.arm).key; S.sel.lieux = null; render()"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("document.querySelector('[data-hairline=etagere]').dataset.kind === 'armoire' && document.querySelector('[data-hairline=etagere]').dataset.rows === '5' && document.querySelector('.etg-h b').textContent === 'Armoire F (informatique)'"), 'armoire dessinée à part, 5 étages (1 en bas)')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-armoire.png'))
        await pg.evaluate("lieuDialog(getLieu('et9'))"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelector('dialog[open] input[name=meuble][value=armoire]').checked && document.querySelectorAll('dialog[open] input[name=rang]').length === 3"), 'emplacement : on choisit le meuble et le rangement')
        await pg.click('dialog[open] input[name=rang][value=bac] + *', force=True) if False else await pg.evaluate("document.querySelector('dialog[open] input[name=rang][value=bac]').click()")
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("getLieu('et9').rang === 'bac' && getLieu('et9').meuble === 'armoire'"), 'emplacement : meuble et rangement enregistrés')
        await pg.evaluate("S.sel.lieux = null; S.etg = etgAllRows().find(R => R.row === 'A').key; render()"); await pg.wait_for_timeout(300)
        await pg.click('.etg-go:not(.prev)'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(A => document.querySelector('.etg-h b').textContent === etgName(A[(A.findIndex(R => R.row === 'A') + 1) % A.length]))(etgAllRows()) && document.querySelectorAll('[data-hairline=etagere] > svg').length === 1"), 'rangée suivante, dessinée une seule fois')
        # Tout emplacement a un dessin, même sans code d'étagère (ex. « Étagère 3 / Bac 12 »)
        ok(await pg.evaluate("""(() => { const s = db.salles[0].id; tx(() => { for (let i = 1; i <= 11; i++) db.lieux.push({id: 'gx' + i, salleId: s, chemin: ['Étagère métal', 'Bac ' + i]}); db.lieux.push({id: 'gy', salleId: s, chemin: ['Sol']}); }); _plein(/^g[xy]/); const A = etgAllRows(), R = A.find(r => r.row === 'Étagère métal'), all = db.lieux.filter(l => liveLieu(l) && !isStatut(l)); const drawn = new Set(A.flatMap(r => r.units.flatMap(u => Object.values(u.lvs).flat().map(x => x.l.id)))); go('lieux', 'gx3'); const ok = R && R.units.length === 2 && all.every(l => drawn.has(l.id) || etgRows0([l]).rest.includes(l)) && !drawn.has('gy') && !!document.querySelector('.lieu-etg [data-hairline] svg') && /Bac 3/.test(document.querySelector('.lieu-etg').textContent); return ok; })()"""), 'tout emplacement rangé est dessiné, même sans code d’étagère (et sur sa fiche) ; « Sol » seul ne l’est pas')
        await capture('ordi-emplacement-auto')
        # Dessins d'objets : câbles en vrac, moteurs sur palette, choisis d'après les pièces ; Options › Dessins des objets
        ok(await pg.evaluate("""(() => { const s = db.salles[0].id; tx(() => { db.lieux.push({id: 'oc', salleId: s, chemin: ['Câbles', 'Sol 1'], rang: 'vrac'}, {id: 'om', salleId: s, chemin: ['Câbles', 'Sol 2'], rang: 'palette'}, {id: 'of', salleId: s, chemin: ['Câbles', 'Sol 3'], objet: 'fut'}); db.pieces.push({...structuredClone(getPiece('p1')), id: 'pc', ref: '88001', designation: 'Câble 5G2.5 souple', stock: [{lieuId: 'oc', qte: 50}], photos: [], kks: []}, {...structuredClone(getPiece('p1')), id: 'pm', ref: '88002', designation: 'Moteur 4 kW 1500 t/min', stock: [{lieuId: 'om', qte: 1}], photos: [], kks: []}); }); _plein(/^o[cmf]$/); go('lieux', 'oc'); const st = document.querySelector('.lieu-etg [data-hairline]'), it = JSON.parse(st.dataset.items), ids = JSON.parse(st.dataset.ids); const o = id => it[ids.indexOf(id)]; return lieuObj(getLieu('oc')) === 'cable' && o('oc')[2] === 'v' && o('oc')[6] === 'cable' && o('om')[2] === 'p' && o('om')[6] === 'moteur' && o('of')[6] === 'fut' && st.querySelectorAll('svg .o-cable').length >= 2 && st.querySelectorAll('svg .o-moteur').length >= 4; })()"""), 'câbles en vrac et moteurs sur palette dessinés tout seuls d’après les pièces')
        await pg.evaluate("document.querySelector('.lieu-etg').scrollIntoView()"); await pg.wait_for_timeout(300)
        await capture('ordi-dessins-objets')
        # Câble seul sur son étage = posé sur tout l'étage, sans palette ; variateurs à la taille de leur puissance
        ok(await pg.evaluate("""(() => { const L = (a, lv) => etgLayout(a.map(x => ({l: {id: 'x'}, cr: null, pal: null, nm: '', ...x})), lv); const c1 = L([{o: 'cable', rang: 'palette'}], 1)[0], c2 = L([{o: 'cable', rang: 'palette'}, {o: 'moteur', rang: 'palette'}], 1), v1 = L([{o: 'variateur', kw: 90}], 1)[0], v2 = L([{o: 'variateur', kw: 90}], 3)[0], v3 = L([{o: 'variateur', kw: 2.2}], 1)[0]; return [c1.k, c2.map(x => x.k).join(), v1.k, v2.k, v3.k].join(' '); })()""") == 'v v,p p v v', 'câble seul = posé sur l’étage ; gros variateur en bas sur palette')
        ok(await pg.evaluate("""(() => { const s = db.salles[0].id; tx(() => { db.lieux.push({id: 'ov', salleId: s, chemin: ['Variateurs', 'Sol']}, {id: 'ov2', salleId: s, chemin: ['Variateurs', 'Haut']}); db.pieces.push({...structuredClone(getPiece('p1')), id: 'pv', ref: '88003', designation: 'Variateur de fréquence ACS880 90 kW', stock: [{lieuId: 'ov', qte: 1}], photos: [], kks: []}, {...structuredClone(getPiece('p1')), id: 'pv2', ref: '88004', designation: 'Variateur Altivar 2,2kW', stock: [{lieuId: 'ov2', qte: 3}], photos: [], kks: []}); }); go('lieux', 'ov'); const st = document.querySelector('.lieu-etg [data-hairline]'), it = JSON.parse(st.dataset.items), ids = JSON.parse(st.dataset.ids), lb = JSON.parse(st.dataset.labels); const o = id => it[ids.indexOf(id)]; const r = [lieuKw(getLieu('ov')), o('ov')[6], o('ov')[7], o('ov2')[7], /90 kW/.test(lb[ids.indexOf('ov')]), st.querySelectorAll('svg .o-variateur').length >= 4]; return JSON.stringify(r); })()""") == '[90,"variateur",90,2.2,true,true]', 'variateurs : puissance lue dans le nom, dessinés à leur taille')
        await pg.evaluate("document.querySelector('.lieu-etg').scrollIntoView()"); await pg.wait_for_timeout(300)
        await capture('ordi-variateurs')
        await pg.evaluate("lieuDialog(getLieu('oc'))"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelectorAll('dialog[open] input[name=objet]').length === 8 && /Automatique : câbles/.test(document.querySelector('dialog[open] .dessin-seg').textContent)"), 'Modifier l’emplacement : choisir le dessin (automatique = câbles)')
        await aller("S.opt='dessins'; go('options')", 'options-dessins', 800)
        ok(await pg.evaluate("document.querySelectorAll('.dz-c').length === 9 && document.querySelectorAll('.dz-c [data-hairline] svg').length === 9 && /1 emplacement/.test(document.querySelector('[name=dz-cable]').closest('.dz-c').textContent)"), 'Options › Dessins des objets : la galerie et les mots')
        await pg.fill('.dz-g input[name=dz-cable]', 'gaine'); await pg.click('[data-act=dessin-save][data-k=cable]'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("lieuObj(getLieu('oc')) === '' && dessinMots('cable')[0] === 'gaine'"), 'Options › Dessins : changer les mots change le dessin')
        await pg.evaluate("tx(() => { delete db.reglages.dessins; db.lieux = db.lieux.filter(l => !['oc', 'om', 'of', 'ov', 'ov2'].includes(l.id)); db.pieces = db.pieces.filter(p => !['pc', 'pm', 'pv', 'pv2'].includes(p.id)); }); S.view = 'lieux'; S.sel.lieux = null; render()"); await pg.wait_for_timeout(200)
        await pg.evaluate("tx(() => { db.lieux = db.lieux.filter(l => !/^g[xy]/.test(l.id)); }); S.sel.lieux = null; render()"); await pg.wait_for_timeout(200)
        # Râtelier à sondes : 5 barres, une place par emplacement (numéro du code), les sondes debout entre les barres
        rt = await pg.evaluate("""(() => { const sid = db.salles[0].id; tx(() => { for (const k of [1, 3]) db.lieux.push({id: 'rt' + k, salleId: sid, chemin: ['Râtelier à sondes', String(k)]}); db.lieux.push({id: 'rtx', salleId: sid, chemin: ['Râtelier à sondes', 'Sol']}); });
          const R = etgAllRows().find(R => R.rat), ps = ratPlaces(R).map(x => x.l.id + ':' + (x.x + 1));
          S.view = 'lieux'; S.sel.lieux = null; S.etg = R.key; render();
          const st = document.querySelector('[data-hairline][data-kind=ratelier]');
          return [lieuKind(getLieu('rt1')).meuble, ps.join(','), etgCount(R), !!st && st.querySelectorAll('svg .sonde').length, [...document.querySelectorAll('.eg-row.open .eg-c')].map(b => b.textContent).join(',')]; })()""")
        ok(rt[0] == 'ratelier' and rt[1] == 'rt1:1,rtx:2,rt3:3' and rt[2] == '5 barres' and rt[3] == 6 and rt[4] == 'Place 1,Place 2,Place 3', f'râtelier à sondes : chaque emplacement à sa place, 5 barres, les sondes dessinées ({rt})')
        await pg.evaluate("tx(() => { db.lieux = db.lieux.filter(l => !/^rt/.test(l.id)); }); S.etg = null; render()"); await pg.wait_for_timeout(200)
        # « Q / Palette 3 » (sans étage ni étagère) : palettes posées par terre, côte à côte, dans l'ordre de leur numéro
        fp = await pg.evaluate("""(() => { const sid = db.salles[0].id; tx(() => { for (const k of [3, 1, 2]) db.lieux.push({id: 'fp' + k, salleId: sid, chemin: ['Q', 'Palette ' + k]}); }); _plein(/^fp/);
          const R = etgAllRows().find(R => R.row === 'Q' && R.salleId === sid);
          S.view = 'lieux'; S.sel.lieux = null; S.etg = R.key; render();
          return [!R.gen, R.b, R.units.map(u => Object.keys(u.lvs).join('') + ':' + u.lvs[0].map(x => x.l.id).join('')).join(','), etgCode(etgParse(getLieu('fp2'))), etgWords(etgParse(getLieu('fp2'))), etgCount(R)]; })()""")
        ok(fp == [True, 0, '0:fp1,0:fp2,0:fp3', 'Q · Palette 2', 'au sol · palette 2', '3 palettes'], f'palettes « Q / Palette N » : au sol, côte à côte, une par place ({fp})')
        await pg.evaluate("tx(() => { db.lieux = db.lieux.filter(l => !/^fp/.test(l.id)); }); S.etg = null; render()"); await pg.wait_for_timeout(200)
        # Plan des locaux : le local en 3D (rangée allumée), réglé dans Options (glisser, tourner)
        await pg.evaluate("window._noFilm = false; S.sel.lieux = null; S.etg = etgAllRows().find(R => R.row === 'A').key; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('.placeholder .plan-iso .pl-row').length >= 2 && document.querySelectorAll('.placeholder .plan-iso .pl-hi').length === 1 && !!document.querySelector('.placeholder .plan-iso .pl-pin')"), 'plan du local : toutes les rangées, celle affichée allumée avec l’épingle')
        # Accueil des pièces « Le magasin » : aucune pièce ouverte d'office, chiffres, plus demandées, mouvements, locaux
        await pg.evaluate("window._noFilm = true; S.sel.pieces = null; go('pieces')"); await pg.wait_for_timeout(800)
        # Emplacement au long nom (« Armoire F (informatique) / F5 ») : rien ne passe sur la quantité ni hors du cadre
        r = await pg.evaluate("""(() => { const kp = {...S.sel}, vue = S.view, sauf = JSON.stringify(db), out = [];
          tx(() => { db.lieux.push({id:'llong', salleId:'s1', chemin:['Armoire F (informatique)', 'F5']}, {id:'llong2', salleId:'s1', chemin:['Container analyses fumées', 'Étagère 1', 'Caisse 3']}); const p = getPiece('p1'); p.stock.push({lieuId:'llong', qte:4}, {lieuId:'llong2', qte:12}); });
          go('pieces', 'p1');
          for (const li of document.querySelectorAll('#detail .pv-places li')) { const b = li.querySelector('.pv-sw').getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(li.querySelector('.pv-sw')); const q = li.querySelector('.pv-q')?.getBoundingClientRect(); if (q && t.getBoundingClientRect().right > q.left + 1) out.push(li.textContent); }
          const n = document.querySelectorAll('#detail .pv-places li').length;
          db = JSON.parse(sauf); tx(() => {}); Object.assign(S.sel, kp); go(vue); return (n >= 3 && !out.length) || JSON.stringify([n, out]); })()""")
        if r is not True: print('     ', r)
        ok(r is True, 'fiche pièce : un long nom d’emplacement ne passe pas sur la quantité')
        # Pièce (29.12.2026) : code article sous le nom partout, une seule ligne « Remarques », plus de « (repris des articles) », ranger ailleurs = Déplacer
        r = await pg.evaluate("""(async () => { const kp = {...S.sel}, vue = S.view, sauf = JSON.stringify(db), o = {}, D = () => document.querySelector('#detail'), ss = ms => new Promise(f => setTimeout(f, ms));
          const m = {...blank(), kks: [{id: 'z', code: '0EUF10AE006', designation: '(repris des articles) Moteur chariot'}], interventions: [{id: 'zi', num: 'R26-900', date: '2026-01-02', statut: 'terminee', titre: 'x', intervenants: [], pieces: [], ks: {code: '0EUF10AE006', designation: '(repris des articles) Moteur chariot'}}]};
          migrate(m); o.repris = m.kks[0].designation === 'Moteur chariot' && m.interventions[0].ks.designation === 'Moteur chariot';
          tx(() => { db.kks.push({id: 'kzz', code: '0EUF10AE006', designation: 'Moteur chariot'}); db.lieux.push({id: 'lz1', salleId: 's1', chemin: ['Z', '11', 'A']}, {id: 'lz2', salleId: 's1', chemin: ['Z', '12', 'A']}, {id: 'lz3', salleId: 's1', chemin: ['Z', '12', 'B']});
            db.pieces.push({id: 'pzz', ref: '3873', designation: 'Moteur chariot', fabricant: 'NORD', refFab: 'SK 2282', unite: 'pce', kks: ['kzz'], notes: 'Désignation libre : Pont roulant\\nApplication : halle\\nAttribut 1 : 400 V', stock: [{lieuId: 'lz1', qte: 0}]});
            db.histo.push({id: 'pzz', l: [{d: '2026-01-05T10:00', q: 1, n: 1, t: 'Sortie non planifiée'}]}); });
          S.q.pieces = 'moteur chariot'; go('pieces', 'pzz'); await ss(150);
          o.code = D().querySelector('.fi-meta')?.textContent.replace(/\\s+/g, ' ') === 'ID : 3873Fournisseur : NORDRéférence : SK 2282' && document.querySelector('.prow.sel .cart')?.textContent === 'ID : 3873' && document.querySelector('.prow.sel .pfab')?.textContent === 'Fournisseur : NORD' && pieceQui({fabricant: 'SKF', fournisseur: 'Bossard'}).join('|') === 'Fournisseur,Bossard|Fabricant,SKF' && pieceQui({}).length === 0;
          const dt = [...D().querySelectorAll('.pd-fiche dt')].map(x => x.textContent), dd = [...D().querySelectorAll('.pd-fiche dd')].map(x => x.textContent);
          o.rem = dt.join() === 'Équipement,Remarques' && dd[0] === '0EUF10AE006' && dd[1] === 'Pont roulant\\nUtilisation : halle\\n400 V' || [dt, dd];
          o.boutons = !/Ranger aussi|Retirer/.test(D().textContent) && D().querySelector('.pmv .q').textContent === '−1';
          const dep = async (de, vers, q) => { moveDialog(getPiece('pzz'), 'transfert'); await ss(80); const d = document.querySelector('dialog[open]'), f = d.querySelector('form'); f.elements.lieu.value = lieuCode(getLieu(de)); f.elements.dest.value = lieuCode(getLieu(vers)); f.dispatchEvent(new Event('input', {bubbles: true})); if (q) f.elements.qte.value = q; const cache = d.querySelector('[data-qtew]').hidden; f.requestSubmit(d.querySelector('button[type=submit]')); await ss(150); document.querySelectorAll('dialog[open]').forEach(x => x.close()); return cache; };
          const st = () => getPiece('pzz').stock.map(x => x.lieuId + ':' + x.qte).join();
          o.vide = await dep('lz1', 'lz2') === true && st() === 'lz2:0' || st();
          tx(() => addStock(getPiece('pzz'), 'lz2', 3, 'Entrée'));
          o.part = await dep('lz2', 'lz3', '1') === false && st() === 'lz2:2,lz3:1' || st();
          await dep('lz2', 'lz3', '2'); o.tout = st() === 'lz3:3' || st();
          // destination fausse puis corrigée : le stock bouge vraiment ; mauvais départ : refusé ; rapport déjà fait : le rouvrir ne change pas le stock
          moveDialog(getPiece('pzz'), 'transfert'); await ss(80);
          { const d = document.querySelector('dialog[open]'), f = d.querySelector('form'), b = d.querySelector('button[type=submit]'), v = (k, x) => { f.elements[k].value = x; f.dispatchEvent(new Event('input', {bubbles: true})); };
            v('dest', 'zzz'); v('qte', '3'); f.requestSubmit(b); await ss(80); const err = d.open;
            v('dest', lieuCode(getLieu('lz1'))); v('lieu', lieuCode(getLieu('lz2'))); f.requestSubmit(b); await ss(80); const err2 = d.open && st() === 'lz3:3';
            v('lieu', lieuCode(getLieu('lz3'))); f.requestSubmit(b); await ss(150); o.corrige = err && err2 && st() === 'lz1:3' || [err, err2, st()]; }
          document.querySelectorAll('dialog[open]').forEach(x => x.close());
          tx(() => { addStock(getPiece('pzz'), 'lz1', -1, 'Sortie intervention', 'R26-901'); db.interventions.push({id: 'izz', num: 'R26-901', date: todayISO(), statut: 'terminee', titre: 'Essai', kksId: '', constat: '', travaux: 'fait', intervenants: [db.personnes[0].id], pieces: [{pieceId: 'pzz', lieuId: 'lz1', qte: 1}]}); });
          await dep('lz1', 'lz2', '2'); const avant = st();
          interventionDialog(getInt('izz')); await ss(150); { const d = document.querySelector('dialog[open]'); const w = d.querySelector('.pl-lieu').value; d.querySelector('form').requestSubmit(d.querySelector('button[type=submit]')); await ss(250); o.rapport = w === 'lz1' && avant === 'lz2:2' && st() === avant && getInt('izz').pieces[0].lieuId === 'lz1' || [w, avant, st()]; }
          document.querySelectorAll('dialog[open]').forEach(x => x.close());
          { const seul = {...getPiece('pzz'), fabricant: '', fournisseur: 'Bossard'}; pieceDialog(seul); await ss(80); const d = document.querySelector('dialog[open]'); o.modif = d.querySelector('details.more').open && !d.querySelector('[data-four]').hidden && d.querySelector('[name=fournisseur]').value === 'Bossard' && d.querySelector('[data-lfab]').textContent === 'Fabricant'; d.close(); }
          document.querySelectorAll('dialog[open]').forEach(x => x.close());
          pieceDialog(getPiece('pzz')); await ss(80); { const d = document.querySelector('dialog[open]'); o.modif1 = d.querySelector('[data-lfab]').textContent === 'Fournisseur' && !d.querySelector('details.more').open; }
          document.querySelectorAll('dialog[open]').forEach(x => x.close());
          S.sel.kks = 'kzz'; go('kks', 'kzz'); await ss(150); { const n = D().querySelector('.kp .pv-sw b'); o.machine = !!n && n.textContent === 'Moteur chariot' && n.offsetWidth > 60 && /ID : 3873/.test(D().querySelector('.kp').textContent) || (n ? n.offsetWidth : 'absent'); }
          o.court = noteParts({...getPiece('pzz'), notes: 'Remarques : M8'}).rem.join() === 'M8';
          S.q.pieces = ''; db = JSON.parse(sauf); tx(() => {}); Object.assign(S.sel, kp); go(vue); return Object.values(o).every(x => x === true) || JSON.stringify(o); })()""")
        if r is not True: print('     ', r)
        ok(r is True, 'pièce : « ID : … », « Fournisseur : … », « Référence : … » sous le nom, une ligne « Remarques », plus de « repris des articles », Déplacer range ailleurs')
        # Fiches cohérentes : même en-tête pour la pièce, l'emplacement et le rapport ; dans le rapport, l'état et chaque pièce une seule fois
        r = await pg.evaluate("""(() => { const kp = {...S.sel}, el = document.createElement('div'), voir = v => (el.innerHTML = VIEWS[v].detail(), el), out = {};
          S.sel.pieces = 'p1'; S.sel.lieux = 'l1'; S.sel.interventions = 'i1';
          for (const v of ['pieces', 'lieux', 'interventions']) { voir(v); out[v] = el.querySelectorAll('.fi-h .pd-title').length === 1 && el.querySelectorAll('.fi-h .fi-tools .tool').length > 0 && el.querySelectorAll('[data-act=edit-piece],[data-act=edit-lieu],[data-act=edit-int]').length === 1; }
          const i = getInt('i1'); voir('interventions'); out.etat = (el.textContent.match(/Terminé/g) || []).length === 1 && !el.querySelector('.tstep');
          out.pieces = i.pieces.every(x => el.querySelectorAll('.fi-part[data-id="' + x.pieceId + '"]').length >= 1) && el.querySelectorAll('.fi-part').length === i.pieces.length;
          Object.assign(S.sel, kp); return Object.values(out).every(Boolean) || JSON.stringify(out); })()""")
        if r is not True: print('     ', r)
        ok(r is True, 'fiches pièce, emplacement et rapport : même en-tête, chaque information une seule fois')
        ok(await pg.evaluate("S.sel.pieces === null && !!document.querySelector('#detail .ph .ph-nums') && !!document.querySelector('#detail .ph-mv li') && !!document.querySelector('#detail .ph-loc svg')"), 'Pièces : page d’accueil « Le magasin » au lieu de la première pièce')
        await pg.click('#detail .ph-mv button'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!!S.sel.pieces && !!document.querySelector('#detail .pv-home')"), 'Le magasin : un mouvement ouvre sa pièce, « Le magasin » pour revenir')
        await pg.click('#detail .pv-home'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("S.sel.pieces === null && !!document.querySelector('#detail .ph')"), 'Le magasin : retour à l’accueil des pièces')
        await pg.evaluate("window._noFilm = false")
        # rangées tournées vers le fond : la caméra tourne autour du local en s'approchant
        sav = await pg.evaluate("""(() => { const R = etgAllRows().find(R => R.row === 'A'), sid = R.salleId, L = planLayout(sid), old = JSON.stringify(db.reglages.plans || {});
          const p = {}; for (const o of L.rows) p[o.R.key] = {x: o.x, y: o.y, a: 180};
          tx(() => { db.reglages.plans = {...(db.reglages.plans || {}), [sid]: {w: L.w, h: L.h, p}}; }); go('pieces', 'p1'); return old; })()""")
        await pg.wait_for_timeout(5200)
        ok(await pg.evaluate("(p => !!p && Math.abs(+p.dataset.yaw) === 180 && Math.abs(p.querySelector('svg')._yv) === 180 && document.querySelector('.pv-scene').classList.contains('pv-orb'))(document.querySelector('.pl-zm[data-yaw]'))"), 'fiche pièce : rangée tournée de 180° = la caméra tourne autour du local pour arriver devant')
        ok(await pg.evaluate("[0, 15, 45, 90, 135, 180, 200, 270, -90, 330].every(a => { const y = planYaw({a}); return ((((a + y) % 360) + 360) % 360) === 0 && Math.abs(y) <= 180; })"), 'plan : quelle que soit l’orientation de la rangée, la caméra arrive dans le sens du dessin du rayon (jamais en miroir)')
        ok(await pg.evaluate("(s => !!s && s.querySelectorAll('.pl-ghost').length >= 0 && !document.querySelector('.pl-zm .pl-row.pl-hi.pl-ghost'))(document.querySelector('.pv-scene'))"), 'plan : la rangée visée n’est jamais rendue transparente')
        await pg.evaluate("document.querySelector('.pv-loc').click()"); await pg.wait_for_timeout(2400)
        ok(await pg.evaluate("document.querySelector('.pv-scene').dataset.v === 'room' && !document.querySelector('.pl-zm svg')._own && !document.querySelector('.pv-scene').classList.contains('pv-orb')"), 'fiche pièce : retour au local = la caméra revient à sa place')
        await pg.evaluate("old => { tx(() => { db.reglages.plans = JSON.parse(old); }); go('lieux'); }", sav); await pg.wait_for_timeout(300)
        await pg.evaluate("go('pieces', 'p1')"); await pg.wait_for_timeout(300)
        d0 = await pg.evaluate("document.querySelectorAll('.pv-etg [data-hairline] svg path.dash').length")
        ok(await pg.evaluate("document.querySelector('.pv-scene').dataset.v === 'room' && !!document.querySelector('.pv-etg .plan-iso.pl-zm.go .pl-cam .pl-hi') && !!document.querySelector('.pv-etg .plan-iso .pl-pin') && /scale/.test(document.querySelector('.pl-cam').style.transform)"), 'fiche pièce : d’abord le local entier, l’épingle sur la rangée')
        await pg.wait_for_timeout(1700)
        ok(await pg.evaluate("document.querySelector('.pv-scene').dataset.v === 'zoom' && getComputedStyle(document.querySelector('.pv-scene .pl-cam path') || document.querySelector('.pv-scene .pl-cam polygon')).vectorEffect === 'non-scaling-stroke'"), 'fiche pièce : puis zoom lent sur la rangée, traits restés fins')
        await pg.wait_for_timeout(3500)
        d1 = await pg.evaluate("document.querySelectorAll('.pv-etg [data-hairline] svg path.dash').length")
        ok(d0 == 0 and d1 >= 1, f'fiche pièce : le tiroir s’ouvre après le zoom ({d0} → {d1})')
        ok(await pg.evaluate("(s => !!s.querySelector('.plan-iso ~ .hl-etagere') && +getComputedStyle(s.querySelector('.plan-iso')).opacity < 0.05 && +getComputedStyle(s.querySelector('.hl-etagere')).opacity > 0.95)(document.querySelector('.pv-etg .pv-scene'))"), 'fiche pièce : du local entier au rayon dans la même case, puis le rayon reste affiché')
        ok(await pg.evaluate("(document.querySelector('.pv-loc').click(), document.querySelector('.pv-scene').dataset.v === 'room')"), 'fiche pièce : « Le local » revient au local entier')
        await pg.wait_for_timeout(1200)
        ok(await pg.evaluate("+getComputedStyle(document.querySelector('.pv-scene .plan-iso')).opacity > 0.9 && /Le rayon/.test(document.querySelector('.pv-loc').innerText)"), 'fiche pièce : le local est affiché, le bouton propose le rayon')
        ok(await pg.evaluate("(s => { const w = d => s.querySelector('.plan-iso svg').dispatchEvent(new WheelEvent('wheel', {deltaY: d, bubbles: true, cancelable: true})); w(-100); const a = s.dataset.v; s._wl = 0; w(-100); const b = s.dataset.v; s._wl = 0; w(100); return a === 'zoom' && b === 'rayon' && s.dataset.v === 'zoom'; })(document.querySelector('.pv-scene'))"), 'fiche pièce : molette = du local au rayon et retour, un cran à la fois')
        await pg.evaluate("(s => { s._wl = 0; s.querySelector('.plan-iso svg').dispatchEvent(new WheelEvent('wheel', {deltaY: -100, bubbles: true, cancelable: true})); })(document.querySelector('.pv-scene'))")
        await pg.wait_for_timeout(1200)
        await capture('ordi-piece-plan')
        # rangée à plusieurs endroits : parcours numéroté, numéros et chemin sur le plan, la caméra voyage
        ok(await pg.evaluate("(b => b.length === 2 && b[0].classList.contains('on') && b[0].querySelector('.pv-n').textContent === '1' && /pce/.test(b[0].textContent) && /2 endroits/.test(document.querySelector('.pv-etg .pv-kl').textContent))([...document.querySelectorAll('.pv-etg .pv-stop')])"), 'pièce à 2 endroits : un parcours numéroté avec la quantité de chaque endroit')
        ok(await pg.evaluate("!!document.querySelector('.pv-scene .pl-route') && document.querySelectorAll('.pv-scene .pl-mark').length === 1"), 'pièce à 2 endroits : sur le plan, l’autre endroit numéroté et un chemin entre les deux')
        k2 = await pg.evaluate("(s => { s._user = false; sceneSet(s, 'rayon', true); const b = document.querySelectorAll('.pv-etg .pv-stop')[1]; b.click(); return [S.petg === b.dataset.k, s.dataset.v]; })(document.querySelector('.pv-scene'))")
        await pg.wait_for_timeout(1500)
        ok(k2[0] and k2[1] == 'room' and await pg.evaluate("document.querySelector('.pv-scene').dataset.v === 'zoom' && document.querySelectorAll('.pv-etg .pv-stop')[1].classList.contains('on')"), f'pièce à 2 endroits : choisir l’endroit 2 = recul au local puis zoom sur le nouveau rayon ({k2})')
        await pg.wait_for_timeout(2000)
        ok(await pg.evaluate("(() => { window._plTouch = Date.now(); const g = document.querySelector('.pv-scene .pl-row:not(.pl-hi)'); g && g.dispatchEvent(new MouseEvent('click', {bubbles: true})); return !!g && S.view === 'pieces'; })()"), 'fiche pièce au doigt : toucher le plan pour faire défiler n’ouvre pas une autre page')
        await pg.evaluate("window._plTouch = 0; S.petg = null; fillDetail()"); await pg.wait_for_timeout(300)
        # pendant le film : défiler ne le coupe pas, et une mise à jour de la page (base reçue, collègue) ne le fait pas sauter
        ok(await pg.evaluate("(s => { s._played = null; scenePlay(s, true); document.dispatchEvent(new TouchEvent('touchmove', {touches: [new Touch({identifier: 3, target: document.body, clientX: 5, clientY: 5})], bubbles: true})); return s.dataset.v === 'room' && s._tm.length >= 1; })(document.querySelector('.pv-scene'))"), 'fiche pièce : défiler pendant l’animation la laisse continuer')
        await pg.wait_for_timeout(2000)
        fm = await pg.evaluate("(s => { const c = s.querySelector('.pl-cam'), n = c.getAnimations().length; render(); const s2 = document.querySelector('.pv-scene'); return [n, s2 === s, s.dataset.v, c.isConnected && c.getAnimations().length, s.querySelector('.plan-iso').classList.contains('go')]; })(document.querySelector('.pv-scene'))")
        ok(fm[0] > 0 and fm[1] and fm[2] == 'zoom' and fm[3] and fm[4], f'fiche pièce : une mise à jour de la page pendant le zoom ne le fait pas sauter ({fm})')
        await pg.wait_for_timeout(3400)
        ok(await pg.evaluate("(s => s.dataset.v === 'rayon' && getComputedStyle(s.querySelector('.plan-iso')).visibility === 'hidden' && getComputedStyle(s.querySelector('[data-hairline]')).display !== 'none' && !s.classList.contains('pv-hold'))(document.querySelector('.pv-scene'))"), 'fiche pièce : le film va jusqu’au rayon, le plan est alors caché')
        ok(await pg.evaluate("(() => { spotSave(); const x = JSON.parse(sessionStorage.getItem('tf-spot')); return x.v === 'pieces' && x.sel.pieces === S.sel.pieces && typeof x.y === 'number'; })()"), 'page relancée : la page, la fiche et l’endroit sont gardés pour y revenir')
        # iPhone : une mise à jour en arrière-plan (base reçue, collègue) ne fait plus remonter la fiche
        vp0 = pg.viewport_size; await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.evaluate("render()"); await pg.wait_for_timeout(400)
        y2 = await pg.evaluate("(() => { winTo(winY() + 500); const y = winY(); render(); render(); return [y, winY()]; })()")
        ok(y2[0] > 100 and abs(y2[0] - y2[1]) < 2, f'téléphone : une mise à jour de la page ne remonte plus en haut de la fiche ({y2})')
        await pg.set_viewport_size(vp0); await pg.evaluate("render()"); await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(300)
        await pg.evaluate("S.sel.lieux = null; S.etg = etgAllRows().find(R => R.row === 'A').key; go('lieux')"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("(s => !!s && s.dataset.v === 'room' && !!s.querySelector('.plan-iso.pl-zm .pl-hi') && !!s.querySelector('.hl-etagere'))(document.querySelector('.placeholder .pv-scene'))"), 'Emplacements : même case que la fiche pièce, le film part du local entier')
        await pg.evaluate("(s => { sceneStop(s); s._user = true; sceneSet(s, 'room', true); })(document.querySelector('.placeholder .pv-scene'))"); await pg.wait_for_timeout(100)
        r = await pg.evaluate("(() => { const g = document.querySelector('.placeholder .plan-iso .pl-row:not(.pl-hi)'), b = g.querySelector('.pl-top').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; window._pt = (type, x, y) => { const el = document.elementFromPoint(x, y), t = new Touch({identifier: 2, target: el, clientX: x, clientY: y}); el.dispatchEvent(new TouchEvent(type, {touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true})); }; _pt('touchstart', x, y); return [x, y, g.dataset.k, document.elementFromPoint(x, y).closest('.pl-row') === g]; })()")
        await pg.wait_for_timeout(450)
        ok(r[3] and await pg.evaluate(f"(() => {{ _pt('touchmove', {r[0]} + 1, {r[1]}); const g = document.querySelector('.placeholder .plan-iso .pl-row.pl-hov'); return !!g && g.dataset.k === {json.dumps(r[2])} && /pièce/.test(document.querySelector('.hl-tip')?.textContent || ''); }})()"), 'plan au doigt : appui long = le rayon sous le doigt s’allume, avec son nom')
        ok(await pg.evaluate(f"(_pt('touchend', {r[0]} + 1, {r[1]}), S.view === 'lieux' && S.etg === {json.dumps(r[2])} && !document.querySelector('.hl-tip'))"), 'plan au doigt : lâcher sur le rayon l’ouvre')
        await pg.evaluate("window._plTouch = 0; go('pieces', 'p1')"); await pg.wait_for_timeout(400)
        await pg.evaluate("(g => g.dispatchEvent(new MouseEvent('click', {bubbles: true})))(document.querySelector('.pv-etg .plan-iso .pl-row:not(.pl-hi)'))"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.view === 'lieux' && !!S.etg && document.querySelector('.etg-h b').textContent === etgName(etgAllRows().find(R => R.key === S.etg))"), 'plan : un clic sur une rangée l’ouvre dans Emplacements')
        await aller("window._noFilm = true; S.opt='plans'; S.planSalle = db.salles[0].id; S.planSel = null; go('options')", 'options-plans', 800)
        ok(await pg.evaluate("document.querySelectorAll('.pe-svg .pe-row').length >= 2 && !!document.querySelector('.pe-v .plan-iso svg')"), 'Options › Plan des locaux : vue de dessus et résultat en 3D')
        r = await pg.evaluate("(() => { const k = etgAllRows().find(R => R.row === 'A').key, g = document.querySelector('.pe-svg [data-pk=\"' + CSS.escape(k) + '\"] rect').getBoundingClientRect(); return [k, g.x + g.width / 2, g.y + g.height / 2, document.querySelector('.pe-svg').getBoundingClientRect().width / (+document.querySelector('.pe-svg').viewBox.baseVal.width), planLayout(db.salles[0].id).rows.find(o => o.R.key === k).x]; })()")
        await pg.mouse.move(r[1], r[2]); await pg.mouse.down(); await pg.mouse.move(r[1] + r[3] * 2, r[2] + r[3], steps=5); await pg.mouse.up(); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("(p => p && Math.abs(p.x - " + str(r[4]) + " - 2) < 0.3 && S.planSel === '" + r[0] + "')(db.reglages.plans?.[db.salles[0].id]?.p?.['" + r[0] + "'])"), 'Options › Plan : glisser une rangée la déplace')
        # toujours dans le local, et le geste interrompu ne déplace rien
        await pg.mouse.move(r[1] + r[3] * 2, r[2] + r[3]); await pg.mouse.down(); await pg.mouse.move(r[1] + r[3] * 60, r[2] - r[3] * 40, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("(sid => { const L = planLayout(sid), o = L.rows.find(x => x.R.key === '" + r[0] + "'), b = planBox(o); return b[0] >= -0.01 && b[1] >= -0.01 && b[2] <= L.w + 0.01 && b[3] <= L.h + 0.01; })(db.salles[0].id)"), 'Options › Plan : une rangée glissée hors du local reste dedans, collée au mur')
        ok(await pg.evaluate("(sid => { const L = planLayout(sid), o = L.rows.find(x => x.R.key === '" + r[0] + "'), p = planSnap(o, -planBox(o, 0, 0)[0] + 0.07, o.y, L); return Math.abs(planBox(o, p.x, p.y)[0]) < 0.01 && p.guides.some(g => g[0] === 'v' && g[1] === 0); })(db.salles[0].id)"), 'Options › Plan : près d’un mur, la rangée s’y colle d’équerre (trait d’aide)')
        await pg.click('[data-act=plan-rot][data-d="90"]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("db.reglages.plans[db.salles[0].id].p['" + r[0] + "'].a === 90 && /90°/.test(document.querySelector('.pe-sel').textContent)"), 'Options › Plan : tourner une rangée de 90°')
        ok(await pg.evaluate("(sid => { const L = planLayout(sid), b = planBox(L.rows.find(x => x.R.key === '" + r[0] + "')); return b[0] >= -0.01 && b[1] >= -0.01 && b[2] <= L.w + 0.01 && b[3] <= L.h + 0.01; })(db.salles[0].id)"), 'Options › Plan : une rangée tournée reste dans le local')
        ok(await pg.evaluate("""(() => { const sid = db.salles[0].id, prev = structuredClone(db.reglages.plans?.[sid]); tx(() => { db.reglages.plans = {...(db.reglages.plans || {}), [sid]: {...(db.reglages.plans?.[sid] || {}), w: 9.35, h: 6.4, doors: [{m: 'l', t: 0.8, L: 1.2}]}}; }); ACT['plan-auto']({id: sid}); const c = db.reglages.plans[sid], L = planLayout(sid); const z = [0, 0.2, 1.2, 1.4]; const ok = c.w === 9.35 && c.h === 6.4 && c.doors.length === 1 && c.doors[0].m === 'l' && L.rows.every(o => { const b = planBox(o); return b[0] >= -0.01 && b[1] >= -0.01 && b[2] <= 9.36 && b[3] <= 6.41 && !(b[0] < z[2] && b[2] > z[0] && b[1] < z[3] && b[3] > z[1]); }) && document.querySelector('.pe-front') && document.querySelector('.pe-size input').step === '0.01'; tx(() => { const p = {...db.reglages.plans}; if (prev) p[sid] = prev; else delete p[sid]; db.reglages.plans = p; }); render(); return ok; })()"""), 'Options › Plan : « Ranger tout seul » garde la taille du local (décimales) et ses portes, laisse la porte libre ; l’avant de chaque rangée est marqué')
        # container, emplacements « statut » (dessins d'état), suppression des emplacements vides
        await pg.evaluate("""(() => { const sid = db.salles[0].id; tx(() => { db.salles.push({id: 'st1', code: 'En révision externe', nom: '', statut: true}); db.lieux.push({id: 'ct1', salleId: sid, chemin: ['container essais', 'Étagère 1'], note: ''}, {id: 'ct2', salleId: sid, chemin: ['container essais', 'Étagère 2'], note: ''}, {id: 'st1a', salleId: 'st1', chemin: ['Auma'], note: ''}, {id: 'st1b', salleId: 'st1', chemin: ['B12'], note: ''}, {id: 'vd1', salleId: sid, chemin: ['vide à supprimer'], note: ''}); db.pieces[0].stock.push({lieuId: 'ct1', qte: 1}, {lieuId: 'st1a', qte: 1}); }); S.view = 'lieux'; S.sel.lieux = 'ct1'; render(); })()"""); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("(() => { const R = etgAllRows().find(R => R.cont); return R && R.row === 'container essais' && etgCount(R) === 'container' && document.querySelector('#detail .cont-fig svg') && !etgAllRows().some(R => R.units.some(u => Object.values(u.lvs).flat().some(x => x.l.salleId === 'st1'))) && (o => o && o.L > 6 && o.D > 2.4)(planLayout(R.salleId).rows.find(o => o.R.cont)); })()"), 'container : rangée à part, son dessin (pas d’étagère), 6 × 2,4 m sur le plan ; les emplacements « statut » ne sont jamais sur une étagère')
        await pg.evaluate("S.sel.lieux = 'st1a'; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("statutKind(getSalle('st1')) === 'externe' && !!document.querySelector('#detail .sfig-b svg.sfig') && !document.querySelector('#detail [data-hairline]') && ['attente', 'fonction', 'pret', 'atelier', 'externe', 'out'].every(k => statutFig(k).includes('<polygon'))"), 'hors magasin : un dessin par état (en attente, monté, prêté, atelier, entreprise), pas d’étagère')
        await capture('ordi-statut')
        await pg.evaluate("window._noFilm = true; S.opt = 'lieux'; go('options'); document.querySelectorAll('details.oroom').forEach(d => d.open = true)"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("canDel() ? !!document.querySelector('[data-act=del-lieux-vides]') && lieuVide(getLieu('vd1')) && !lieuVide(getLieu('ct1')) : lieuVide(getLieu('vd1'))"), 'Options › Emplacements : « Supprimer les emplacements vides » (cadres)')
        await pg.evaluate("(() => { lieuxDelete(['vd1', 'ct2']); tx(() => { db.pieces[0].stock = db.pieces[0].stock.filter(s => !['ct1', 'st1a'].includes(s.lieuId)); db.lieux = db.lieux.filter(l => !['ct1', 'st1a', 'st1b'].includes(l.id)); db.salles = db.salles.filter(s => s.id !== 'st1'); }); S.opt = 'plans'; go('options'); })()"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("!getLieu('vd1') && !getLieu('ct2')"), 'emplacements vides supprimés')
        # GPS de l'usine : plan inventé (2 étages de 40 × 30 m, un couloir, 4 locaux par étage, un escalier), jamais les vrais plans
        await pg.evaluate("""(() => {
          const g = 0.25, gw = 160, gh = 120, W = new Uint8Array(gw * gh).fill(1);
          const blk = (x0, y0, x1, y1) => { for (let y = Math.round(y0 / g); y < Math.round(y1 / g); y++) for (let x = Math.round(x0 / g); x < Math.round(x1 / g); x++) W[y * gw + x] = 0; };
          blk(0, 0, 40, 0.5); blk(0, 29.5, 40, 30); blk(0, 0, 0.5, 30); blk(39.5, 0, 40, 30);
          for (const y of [12, 16]) for (let x = 0; x < 40; x += 10) { blk(x, y, x + 4, y + 0.25); blk(x + 5.5, y, x + 10, y + 0.25); }
          for (const x of [10, 20, 30]) { blk(x, 0, x + 0.25, 12); blk(x, 16.25, x + 0.25, 30); }
          const rle = () => { const r = []; let v = W[0], k = 0; for (const c of W) { if (c === v) k++; else { r.push(k.toString(36)); v = c; k = 1; } } r.push(k.toString(36)); return W[0] + ':' + r.join(','); };
          const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1].map(v => v * 10);
          const fl = n => ({id: n, z: 0, w: 40, h: 30, g, gw, gh, walk: rle(), walls: [rect(0, 0, 40, 0.5), rect(0, 29.5, 40, 30), rect(0, 0, 0.5, 30), rect(39.5, 0, 40, 30), rect(10, 0, 10.25, 12), rect(20, 0, 20.25, 12), rect(30, 0, 30.25, 12)], slab: [rect(0, 0, 40, 30)], voids: [], rooms: [1, 2, 3, 4].map(i => ({n: n + '.0' + i, x: i * 10 - 5, y: 6}))});
          const add = (id, data) => window.__srv.rows.set('carte|' + id, {collection: 'carte', id, data, rev: 1});
          add('E1', {...fl('E1'), clean: 1, rm: [[5, 5, 95, 5, 95, 115, 5, 115]], co: [[5, 125, 395, 125, 395, 155, 5, 155]], dr: [[100, 60, 100, 72, 1]]}); add('E2', fl('E2')); add('meta', {stairs: [{id: 'A', f: {E1: [37, 14], E2: [37, 14]}}]});
          GPS.f = null; go('gps');
        })()""")
        await pg.wait_for_timeout(700)
        ok(await pg.evaluate("!!(GPS.f && GPS.f.E1 && GPS.f.E1.W.length === 160 * 120 && document.querySelector('.gp-map svg.gp-svg .gp-fl'))"), 'GPS : plans chargés à l’ouverture de la page (collection carte), étages dessinés')
        ok(await pg.evaluate("!db.carte && !CLOUD.synced.has('carte|E1')"), 'GPS : les plans ne sont pas chargés avec le reste de la base')
        ok(await pg.evaluate("VIEWS.accueil.shell().includes('data-view=\"gps\"')"), 'GPS : bouton sur l’accueil du téléphone')
        ok(await pg.evaluate("(() => { const f = GPS.f; GPS.f = {E2: 1, R0: 1, S3: 1, E1: 1, S1: 1}; const o = gpsFloors().join(); GPS.f = f; return o === 'S3,S1,R0,E1,E2'; })()"), 'GPS : étages dans l’ordre, du plus bas (S3) au plus haut (E5)')
        await pg.evaluate("S.gpsFrom = 'E1.01'; S.gpsTo = 'E1.04'; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(r => r && r.legs.length === 1 && r.m > 28 && r.m < 50 && r.legs[0].pts.every(([x, y]) => GPS.f.E1.W[Math.floor(y / 0.25) * 160 + Math.floor(x / 0.25)]))(gpsCur().r) && !!document.querySelector('.gp-route') && /Arrivée : E1.04/.test(document.querySelector('.gp-steps').textContent)"), 'GPS : chemin sur le même étage, par les portes, sans traverser de mur')
        await pg.evaluate("S.gpsTo = 'E2.03'; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(r => r && r.legs.length === 2 && r.st.id === 'A' && r.up === 1)(gpsCur().r) && /Escalier A : monter au E2/.test(document.querySelector('.gp-steps').textContent) && !!document.querySelector('.gp-st.on')"), 'GPS : d’un étage à l’autre par l’escalier')
        await capture('ordi-gps')
        ok(await pg.evaluate("(() => { const st = GPS.meta.stairs; GPS.meta.stairs = [{id: 'L', k: 'asc', n: 'Ascenseur', f: {E1: [37, 14], E2: [37, 14]}}]; GPS.t++; const r = gpsCur().r; render(); const t = document.querySelector('.gp-steps').textContent; GPS.meta.stairs = st; GPS.t++; render(); return !!r && r.hops[0].s.id === 'L' && /Ascenseur : monter au E2/.test(t); })()"), 'GPS : par l’ascenseur quand il n’y a que lui')
        await pg.evaluate("S.gpsF = ''; S.gpsFrom = ''; S.gpsTo = ''; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('.gp-room').length > 0 && !document.querySelector('.gp-room text')"), 'GPS : tous les étages = points des locaux sans leurs numéros')
        await pg.evaluate("S.gpsF = 'E1'; S.gpsFrom = 'E1.01'; S.gpsTo = ''; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!!document.querySelector('.gp-room text')"), 'GPS : un seul étage = numéros des locaux')
        ok(await pg.evaluate("GPS.flat && document.querySelectorAll('.gp-fl.cln .gp-rm').length === 1 && !!document.querySelector('.gp-fl.cln .gp-co') && !!document.querySelector('.gp-fl.cln .gp-wtop') && !document.querySelector('.gp-fl.cln .gp-wside') && !!document.querySelector('.gp-fl.cln .gp-door')"), 'GPS : un étage = vue de dessus, pièces, couloirs, murs pleins et portes')
        await pg.click('.gp-room[data-room="E1.03"] circle', force=True); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.gpsTo === 'E1.03' && !!gpsCur().r"), 'GPS : toucher un local sur le plan = y aller')
        await pg.evaluate("S.gpsPlace = 'E2.09'; S.gpsF = 'E2'; render()"); await pg.wait_for_timeout(300)
        gb = await pg.evaluate("(() => { const r = document.querySelector('.gp-map').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
        await pg.mouse.click(gb[0], gb[1]); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(r => r && r.f === 'E2' && r.x > -50 && r.x < 90)(db.reglages.carte && db.reglages.carte.rooms['E2.09']) && gpsRooms().some(r => r.n === 'E2.09')"), 'GPS : un responsable place un local sur le plan')
        await pg.evaluate("S.opt = 'plans'; go('options')"); await pg.wait_for_timeout(300)
        # Portes : on en ajoute, on les glisse le long des murs ; le chemin du scan part de la porte la plus proche
        await pg.click('[data-act=plan-door-add]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('.pe-svg .pe-door').length === 2 && S.planSel === 'door:1' && db.reglages.plans[db.salles[0].id].doors[1].m === 't' && /Porte 2/.test(document.querySelector('.pe-sel').textContent)"), 'Options › Plan : ajouter une porte')
        d = await pg.evaluate("(() => { const svg = document.querySelector('.pe-svg'), b = document.querySelector('.pe-door[data-door=\"1\"] .pe-dhit').getBoundingClientRect(), r = svg.getBoundingClientRect(), k = r.width / svg.viewBox.baseVal.width; return [b.x + b.width / 2, b.y + b.height / 2, r.x + k * 0.3 + 2, r.y + k * 2.3]; })()")
        await pg.mouse.move(d[0], d[1]); await pg.mouse.down(); await pg.mouse.move(d[2], d[3], steps=6); await pg.mouse.up(); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("(x => x.m === 'l' && x.t > 1 && x.t < 3)(db.reglages.plans[db.salles[0].id].doors[1])"), 'Options › Plan : glisser une porte sur un autre mur')
        ok(await pg.evaluate("document.querySelectorAll('.pe-v .plan-iso .pl-door').length === 2"), 'plan 3D : les deux portes dessinées')
        # Porte : charnière de l'autre côté, ouvre vers l'extérieur, double porte (deux battants)
        await pg.click('[data-act=plan-door-set][data-k=h]'); await pg.wait_for_timeout(250)
        await pg.click('[data-act=plan-door-set][data-k=o]'); await pg.wait_for_timeout(250)
        ok(await pg.evaluate("(x => x.h === 1 && x.o === 'x' && !x.d)(db.reglages.plans[db.salles[0].id].doors[1]) && /extérieur/.test(document.querySelector('.pe-sel').textContent)"), 'Options › Plan : porte tournée (charnière) et ouverte vers l’extérieur')
        await pg.click('[data-act=plan-door-set][data-k=d]'); await pg.wait_for_timeout(250)
        ok(await pg.evaluate("(x => x.d === 1 && x.L >= 1.6 && !x.h)(db.reglages.plans[db.salles[0].id].doors[1]) && document.querySelectorAll('.pe-door[data-door=\"1\"] .pe-leaf').length === 2 && document.querySelectorAll('.pe-v .plan-iso .pl-door .pl-leaf').length === 3 && /Double porte/.test(document.querySelector('.pe-sel').textContent) && !document.querySelector('[data-act=plan-door-set][data-k=h]')"), 'Options › Plan : double porte = deux battants (vue de dessus et 3D)')
        await pg.fill('input[data-change=plan-door-w]', '2.4'); await pg.press('input[data-change=plan-door-w]', 'Enter'); await pg.wait_for_timeout(250)
        ok(await pg.evaluate("db.reglages.plans[db.salles[0].id].doors[1].L === 2.4"), 'Options › Plan : largeur de la porte')
        await pg.click('[data-act=plan-door-set][data-k=d]'); await pg.wait_for_timeout(250)
        ok(await pg.evaluate("(x => !x.d && x.L === 1)(db.reglages.plans[db.salles[0].id].doors[1])"), 'Options › Plan : redevenue porte simple')
        ok(await pg.evaluate("""(() => { const sid = db.salles[0].id, L = planLayout(sid), o = L.rows[0]; PL_SCAN = {k: o.R.key, t: Date.now()}; const box = document.createElement('div'); box.innerHTML = planIsoSVG(sid, o.R.key); PL_SCAN = null; const st = box.querySelector('.pl-walk').getAttribute('points').split(' ')[0].split(',').map(Number); const ds = planDoors(sid, L.w, L.h).map(d => planIso(d.p[0], d.p[1], 0)); return ds.some(p => Math.hypot(p[0] - st[0], p[1] - st[1]) < 0.2); })()"""), 'scan : le chemin part d’une porte du local')
        await capture('options-plans')
        await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("document.documentElement.scrollWidth <= 392 && document.querySelector('.pe-svg').getBoundingClientRect().width > 250 && document.querySelector('.pe-btns .btn').getBoundingClientRect().height >= 44"), 'téléphone : Plan des locaux tient dans l’écran, boutons assez grands')
        await capture('tel-options-plans')
        await pg.set_viewport_size({'width': 1300, 'height': 820}); await pg.wait_for_timeout(300)
        # Local qui n'est pas rectangulaire : un coin en moins (clic sur le petit carré), réglé au mètre près, rangées et portes hors du coin
        await pg.click('.pe-corner[data-c="tl"]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(() => { const sid = db.salles[0].id, c = db.reglages.plans[sid].cuts; return c.length === 1 && c[0].c === 'tl' && S.planSel === 'cut:tl' && !!document.querySelector('.pe-cut[data-cut=tl] .pe-knob') && document.querySelector('.pe-v .pl-floor').getAttribute('points').split(' ').length === 6 && document.querySelector('.pe-room').getAttribute('points').split(' ').length === 6; })()"), 'Options › Plan : un coin en moins (sol à 6 côtés, vue de dessus et 3D)')
        await pg.fill('input[data-change=plan-cut][data-f=w]', '2.5'); await pg.press('input[data-change=plan-cut][data-f=w]', 'Enter'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(() => { const sid = db.salles[0].id, L = planLayout(sid), k = L.cuts.tl; tx(() => { db.reglages.plans[sid].doors = [{m: 't', t: 0.2, L: 1}]; }); const d = planDoors(sid, L.w, L.h)[0]; const z = planCutBoxes(L.w, L.h, L.cuts)[0]; ACT['plan-auto']({id: sid}); const L2 = planLayout(sid); return k.w === 2.5 && d.t >= 2.5 + 0.5 - 0.001 && L2.rows.every(o => { const b = planBox(o); return !(b[0] < z[2] - 0.01 && b[2] > z[0] + 0.01 && b[1] < z[3] - 0.01 && b[3] > z[1] + 0.01); }); })()"), 'coin en moins : largeur réglée, porte et rangées hors du coin')
        await pg.evaluate("render()"); await pg.wait_for_timeout(200)
        await pg.click('.pe-cut[data-cut=tl] .pe-knob'); await pg.wait_for_timeout(300)
        await pg.click('[data-act=plan-cut-del]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!db.reglages.plans[db.salles[0].id].cuts.length && document.querySelectorAll('.pe-corner').length === 4"), 'coin remis')
        # Plans d'architecte (inventés) : taille, coin en moins, portes (dont une double) repris pour le local, rangées gardées dans le local
        await pg.evaluate("""(() => { window._gpsF = GPS.f; const c = salleCode(db.salles[0]); GPS.f = {[c.split('.')[0]]: {rooms: [{n: c, x: 5, y: 6, w: 9, h: 11}, {n: 'Z9.99', x: 50, y: 50, w: 4, h: 4}], rm: [[5, 5, 95, 5, 95, 75, 65, 75, 65, 115, 5, 115]], dr: [[95, 40, 95, 52, 1], [50, 115, 40, 115, -1], [30, 115, 40, 115, 1]]}}; })()""")
        await pg.click('[data-act=plan-dwg]'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("(() => { const d = document.querySelector('dialog[open]'); return !!d && d.querySelectorAll('.dwg-r').length >= 1 && !!d.querySelector('input[name=dwg]:checked') && /porte/.test(d.textContent); })()"), 'plans d’architecte : la liste des locaux du magasin avec leur taille')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(400)
        bad6 = await pg.evaluate("""(() => { const sid = db.salles[0].id, c = db.reglages.plans[sid], L = planLayout(sid), bad = [];
          if (!((c.w === 9 && c.h === 11) || (c.w === 11 && c.h === 9))) bad.push('taille ' + c.w + '×' + c.h);
          if (!c.cuts || c.cuts.length !== 1 || Math.abs(c.cuts[0].w * c.cuts[0].h - 12) > 0.6) bad.push('coin ' + JSON.stringify(c.cuts));
          if (c.doors.length !== 2 || !c.doors.some(d => d.d === 1 && Math.abs(d.L - 2) < 0.05) || !c.doors.some(d => d.o === 'x' && !d.d)) bad.push('portes ' + JSON.stringify(c.doors));
          if (!c.dwg) bad.push('date');
          for (const o of L.rows) { const b = planBox(o); if (b[0] < -0.01 || b[1] < -0.01 || b[2] > L.w + 0.01 || b[3] > L.h + 0.01) bad.push('rangée hors du local'); }
          GPS.f = window._gpsF; return bad.join(' | '); })()""")
        ok(not bad6, 'plans d’architecte : taille, coin en moins, double porte et porte qui ouvre dehors repris ' + (bad6 or ''))
        # Étagères de 3 caisses de large (E1.21) et numérotation « lettre = niveau » (E1.13)
        bad5 = await pg.evaluate("""(() => { tx(() => { db.salles.push({id: 'sw1', code: 'E7.21', nom: 'Larges'}, {id: 'sl1', code: 'E7.13', nom: 'Palettier'}); for (const c of 'ABCDEF') db.lieux.push({id: 'ww' + c, salleId: 'sw1', chemin: ['W11' + c]}); db.lieux.push({id: 'ww1', salleId: 'sw1', chemin: ['W21A']}); for (const L of 'ABC') for (let n = 1; n <= 4; n++) db.lieux.push({id: 'll' + L + n, salleId: 'sl1', chemin: [L + n]}); db.reglages.rayons = {...(db.reglages.rayons || {}), 'sw1|W': {w: '3'}}; db.reglages.locaux = {...(db.reglages.locaux || {}), sl1: {lect: 'lettre'}}; }); _plein(/^(ww|ll)/);
          const bad = [], W = etgAllRows().find(R => R.salleId === 'sw1' && R.row === 'W'), P = etgAllRows().filter(R => R.salleId === 'sl1');
          if (!W || W.cw !== 3) bad.push('largeur 3 non lue');
          else { const lay = etgLayout(W.units[0].lvs[1], 1, 3); if (Math.max(...lay.map(q => q.x)) !== 2 || Math.max(...lay.map(q => q.st)) !== 1 || lay.some(q => q.nc !== 3)) bad.push('6 caisses pas en 3 × 2 : ' + JSON.stringify(lay.map(q => [q.x, q.st, q.nc]))); if (!/data-cw="3"/.test(etgStage(W))) bad.push('dessin sans data-cw'); }
          if (P.length !== 1 || P[0].row !== 'Palettier') bad.push('lettre = niveau : ' + P.map(R => R.row).join(','));
          else { const lv = L => P[0].units.flatMap(u => Object.entries(u.lvs).flatMap(([k, a]) => a.filter(x => x.code.startsWith(L)).map(() => +k))); if (!(lv('A')[0] > lv('B')[0] && lv('B')[0] > lv('C')[0])) bad.push('A n’est pas en haut'); if (!/Palettier/.test(etgListHTML ? etgName(P[0]) : '')) bad.push('nom'); }
          return bad.join(' | '); })()""")
        ok(not bad5, 'étagères de 3 caisses de large, lettre = niveau (A en haut) ' + (bad5 or ''))
        await pg.evaluate("S.opt = 'rayons'; go('options')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!!document.querySelector('select[data-change=loclect][data-id=sl1]') && !!document.querySelector('select[data-f=w]')"), 'Options › Dessin des rayons : largeur et numérotation du local')
        await pg.evaluate("(() => { tx(() => { db.lieux = db.lieux.filter(l => !/^(ww|ll)/.test(l.id)); db.salles = db.salles.filter(s => !['sw1', 'sl1'].includes(s.id)); for (const p of db.pieces) p.stock = p.stock.filter(x => !/^(ww|ll)/.test(x.lieuId)); delete db.reglages.locaux; delete db.reglages.rayons['sw1|W']; }); S.opt = 'plans'; go('options'); })()"); await pg.wait_for_timeout(200)
        await pg.evaluate("tx(() => { delete db.reglages.plans; }); S.view = 'lieux'; S.sel.lieux = null; S.etg = null; render()"); await pg.wait_for_timeout(200)
        # Recherche dans Emplacements : la caisse trouvée sort, avec un repère jusqu'au sol
        await pg.evaluate("S.sel.lieux = null; S.etg = null; render()"); await pg.wait_for_timeout(200)
        await pg.fill('#q-lieux', 'contacteur'); await pg.wait_for_timeout(1000)
        ok(await pg.evaluate("JSON.parse(document.querySelector('[data-hairline=etagere]').dataset.focus).includes('et3') && document.querySelectorAll('[data-hairline=etagere] svg path.dash').length === 1 && /C34C/.test(document.querySelector('.hl-read').textContent)"), 'recherche : la caisse trouvée sort, avec un repère')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-etagere-recherche.png'))
        await pg.fill('#q-lieux', ''); await pg.wait_for_timeout(300)
        # Pièce ajoutée dans une caisse affichée : elle sort et dit « +3 rangés »
        await pg.evaluate("tx(() => { db.pieces[0].stock.find(x => x.lieuId === 'et3').qte += 3; }); render()"); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("/C34C · \\+3 rangés/.test(document.querySelector('.hl-read').textContent)"), 'stock changé : la caisse sort et dit +3 rangés')
        await pg.evaluate("go('pieces'); S.sel.pieces = db.pieces[0].id; render()"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!!document.querySelector('.pv-etg [data-hairline=etagere] svg') && JSON.parse(document.querySelector('.pv-etg [data-hairline]').dataset.focus).includes('et3') && /étagère 4 · étage 3 · caisse C/.test(document.querySelector('.pv-etg').textContent.replace(/\u00a0/g, ' '))"), 'fiche pièce : sur l’étagère, sa caisse sortie et sa position en mots')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-piece-etagere.png'))
        await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.wait_for_timeout(300)
        await pg.evaluate("window.scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; })"); await pg.wait_for_timeout(4500)
        await capture('tel-piece')
        ok(await pg.evaluate("(() => { const e = document.querySelector('.pv-etg'), sc = e.querySelector('.pv-scene').getBoundingClientRect(), r = e.getBoundingClientRect(); return e.classList.contains('pv-small') && sc.width < 160 && sc.left > r.left + r.width / 2 && sc.top < innerHeight; })()"), 'téléphone : fiche pièce compacte, le rayon en petit à droite, visible sans défiler')
        await pg.click('.pv-etg .pv-size'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("!document.querySelector('.pv-etg').classList.contains('pv-small') && pref('pvBig') === true"), 'téléphone : un toucher sur le petit rayon l’agrandit (réglage du compte)')
        await pg.evaluate("document.querySelector('.pv-etg').scrollIntoView()"); await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(4200)
        await capture('tel-piece-etagere')
        ok(await pg.evaluate("(r => r.width >= 300)(document.querySelector('.pv-etg .hl-etagere').getBoundingClientRect())"), 'téléphone : l’étagère de la fiche pièce est dessinée en grand')
        ok(await pg.evaluate("((a, b) => a.left >= b.left - 1 && a.right <= b.right + 1)(document.querySelector('.pv-scene .hl-etagere').getBoundingClientRect(), document.querySelector('.pv-scene').getBoundingClientRect())"), 'téléphone : le rayon entier tient dans le cadre (aucune caisse coupée)')
        ok(await pg.evaluate('''(() => { const sc = document.querySelector('.pv-scene'), r = sc.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, el = document.elementFromPoint(cx, cy);
          let el2 = el; const T = (i, x) => new Touch({identifier: i, target: el2, clientX: x, clientY: cy});
          const fire = (type, d) => el2.dispatchEvent(new TouchEvent(type, {touches: type === 'touchend' ? [] : [T(1, cx - d), T(2, cx + d)], changedTouches: [T(1, cx - d), T(2, cx + d)], bubbles: true, cancelable: true}));
          fire('touchstart', 100); fire('touchmove', 60); const a = sc._v; fire('touchmove', 35); const b = sc._v; fire('touchend', 35); el2 = document.elementFromPoint(cx, cy);
          fire('touchstart', 40); fire('touchmove', 60); const c = sc._v; fire('touchmove', 90); const d = sc._v; fire('touchend', 130);
          return a === 'zoom' && b === 'room' && c === 'zoom' && d === 'rayon' && !sc.querySelector('[data-hairline]').style.transform; })()'''), 'téléphone : pincer = du rayon au local entier, écarter = retour au rayon')
        await pg.set_viewport_size({'width': 1300, 'height': 820}); await pg.wait_for_timeout(300)
        # Au doigt : appui court = infos sans changer de page ; appui long puis lâcher hors du dessin = rien ; lâcher sur la caisse = l'ouvre
        ok(await pg.evaluate("!document.querySelector('.pd-mbar') && (() => { const st = document.querySelector('.pv-etg [data-hairline]'); st.releasePointerCapture = () => {}; st.dispatchEvent(new PointerEvent('pointerdown', {pointerType: 'touch', bubbles: true})); st.click(); return S.view === 'pieces'; })()"), 'fiche pièce au doigt : un appui sur l’étagère ne change pas de page (plus de boutons vides)')
        await pg.evaluate("window._st = document.querySelector('.pv-etg [data-hairline]'); window._tt = (type, x, y) => { const t = new Touch({identifier: 1, target: _st, clientX: x, clientY: y}); _st.dispatchEvent(new TouchEvent(type, {touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true})); }; const r = _st.getBoundingClientRect(); window._c = [r.left + r.width / 2, r.top + r.height / 2]; _tt('touchstart', ..._c)")
        await pg.wait_for_timeout(500)
        ok(await pg.evaluate("_st.classList.contains('hl-hold') && (_tt('touchmove', 5, 5), _tt('touchend', 5, 5), S.view === 'pieces')"), 'appui long puis doigt lâché hors de l’étagère : rien ne se passe')
        # le doigt posé à côté des caisses : rien n'est choisi (avant, la caisse de la pièce revenait toujours)
        await pg.evaluate("_tt('touchstart', ..._c)"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("(() => { const r = _st.getBoundingClientRect(); for (let y = r.top + 2; y < r.bottom; y += 4) for (let x = r.left + 2; x < r.right; x += 4) { _st.dispatchEvent(new PointerEvent('pointermove', {clientX: x, clientY: y, pointerType: 'touch', bubbles: true})); if (_st._hlAct < 0) { _tt('touchmove', x, y); window._c0 = [x, y]; return !document.querySelector('.hl-tip'); } } return false; })()"), 'appui long à côté des caisses : pas de bulle, la caisse de la pièce n’est pas choisie d’office')
        ok(await pg.evaluate("(_tt('touchend', ..._c0), S.view === 'pieces')"), 'lâché à côté des caisses : rien ne s’ouvre')
        await pg.evaluate("window._st = document.querySelector('.pv-etg [data-hairline]'); const r = _st.getBoundingClientRect(), k = JSON.parse(_st.dataset.ids).indexOf('et3'); window._c = null; for (let y = r.top + 2; y < r.bottom && !_c; y += 3) for (let x = r.left + 2; x < r.right && !_c; x += 3) { _st.dispatchEvent(new PointerEvent('pointermove', {clientX: x, clientY: y, pointerType: 'touch', bubbles: true})); if (_st._hlAct === k) window._c = [x, y]; } _tt('touchstart', ..._c)"); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("(_tt('touchmove', _c[0], _c[1]), /C34C/.test(document.querySelector('.hl-tip')?.textContent || ''))"), 'appui long : une bulle au-dessus du doigt dit le code de la caisse sous le doigt')
        ok(await pg.evaluate("(_tt('touchend', ..._c), S.view === 'lieux' && !document.querySelector('.hl-tip'))"), 'appui long puis doigt lâché sur la caisse : elle s’ouvre')
        await pg.evaluate("go('pieces'); S.sel.pieces = db.pieces[0].id; render()"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("""(() => { const st = document.querySelector('.pv-etg [data-hairline]'), r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const ev = (type, d) => { const ts = d == null ? [] : [new Touch({identifier: 1, target: st, clientX: cx - d, clientY: cy}), new Touch({identifier: 2, target: st, clientX: cx + d, clientY: cy})]; st.dispatchEvent(new TouchEvent(type, {touches: ts, changedTouches: ts, bubbles: true, cancelable: true})); };
          ev('touchstart', 20); ev('touchmove', 50); const z = st._z && st._z.z; ev('touchend', null); return z > 2.2 && z < 2.8 && /scale/.test(st.style.transform); })()"""), 'deux doigts : le dessin se zoome')
        await pg.evaluate("go('lieux'); S.sel.lieux = null; render()"); await pg.wait_for_timeout(200)
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-etagere-ajout.png'))
        await pg.wait_for_timeout(1900)
        # Fiche pièce : sa rangée dessinée, sa caisse sortie
        await pg.evaluate("go('lieux'); S.sel.lieux = null; render()"); await pg.wait_for_timeout(200)
        await pg.evaluate("tx(() => { db.lieux = db.lieux.filter(l => !String(l.id).startsWith('et')); db.pieces[0].stock = db.pieces[0].stock.filter(x => x.lieuId !== 'et3'); }); render()")
        # Apparence : fond sombre comme l'ordinateur, ou choisi dans Options (réglage du compte)
        await pg.emulate_media(color_scheme='dark'); await pg.evaluate("go('accueil'); render()"); await pg.wait_for_timeout(300)
        lum = "(() => { const m = getComputedStyle(document.body).backgroundColor.match(/\\d+/g).map(Number); return (m[0] + m[1] + m[2]) / 3; })()"
        ok(await pg.evaluate(lum) < 80 and await pg.evaluate("!!document.querySelector('#sidefx')"), 'sombre : suit l’ordinateur, et la scène météo reste dans la barre de gauche')
        if CAPTURES: await pg.screenshot(path=os.path.join(ICI, 'captures', 'ordi-sombre.png'))
        # Lisibilité en sombre (et en clair) : aucun texte trop pâle sur son fond, page par page, une fiche ouverte
        CONTRASTE = open(os.path.join(ICI, 'contraste.js'), encoding='utf-8').read()
        async def lisible(nom):
            pales = []
            for v, sel in [('accueil', None), ('taches', 'taches'), ('interventions', 'interventions'), ('pieces', 'pieces'), ('lieux', None), ('kks', None), ('planning', None), ('options', None)]:
                await pg.evaluate(f"go('{v}'); " + (f"S.sel.{sel} = (db.{sel}.find(x => !x.arch) || {{}}).id; " if sel else '') + "render()"); await pg.wait_for_timeout(250)
                pales += [v + ' · ' + x for x in await pg.evaluate(CONTRASTE + '(3)')]
            uniq = list(dict.fromkeys(x.split(' « ')[0].split(' ', 2)[0] + ' ' + x.split(' » ')[-1] + '  « ' + x.split(' « ')[1].split(' » ')[0] + ' »' for x in pales))
            for x in uniq[:40]: print('     ', x)
            ok(not pales, f'{nom} : tous les textes sont lisibles sur leur fond ({len(pales)} trop pâles)')
        await lisible('sombre')
        await pg.emulate_media(color_scheme='light'); await lisible('clair'); await pg.emulate_media(color_scheme='dark')
        await pg.evaluate("go('options'); S.opt = 'affichage'; render()"); await pg.wait_for_timeout(200)
        await pg.click('[data-act=theme][data-v=light]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate(lum) > 200 and await pg.evaluate("pref('theme') === 'light' && document.documentElement.dataset.theme === 'light'"), 'Options : « Clair » force le fond clair, gardé dans le compte')
        await pg.click('[data-act=theme][data-v=auto]'); await pg.emulate_media(color_scheme='light'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!document.documentElement.dataset.theme"), 'Options : « Comme l’ordinateur » rétabli')
        # Barre latérale : couleur selon le moment de la journée (ici le soleil « se couche » à 8h30, il est 9h30)
        await pg.set_viewport_size({'width': 1300, 'height': 820})
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); go('accueil'); window.__m = METEO; METEO = {...(METEO || {}), day: todayISO(), at: Date.now(), sunrise: '07:40', sunset: '08:30', isDay: 0}; sideTint(); meteoHero()"); await pg.wait_for_timeout(400)
        await capture('ordi-barre-soir')
        ok(await pg.evaluate("document.querySelector('.app > .hero').dataset.tint === 'sombre'"), 'barre latérale foncée le soir')
        await pg.evaluate("METEO = {...METEO, sunset: '17:00', isDay: 1}; sideTint(); meteoHero()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("document.querySelector('.app > .hero').dataset.tint === 'clair'"), 'barre latérale claire le jour')
        for nom, m in [('soleil', "{sunset: '17:00', sunrise: '07:40', now: 0, code: 0, isDay: 1}"), ('nuit', "{sunset: '06:00', sunrise: '07:40', now: 0, code: 0, isDay: 0}"), ('pluie', "{sunset: '17:00', sunrise: '07:40', now: 63, code: 63, isDay: 1}"), ('neige-soir', "{sunset: '08:45', sunrise: '07:40', now: 73, code: 73, isDay: 0}")]:
            await pg.evaluate(f"METEO = {{...METEO, ...{m}}}; sideTint(); meteoHero()"); await pg.wait_for_timeout(2600)
            await capture('ordi-barre-' + nom)
        # Ciel de la barre : toujours sous le dernier bouton du menu, à toute heure et sur toutes les hauteurs
        r = await pg.evaluate("""(async () => { const m0 = METEO, out = [], ss = ms => new Promise(f => setTimeout(f, ms));
          for (const v of ['accueil', 'pieces']) { go(v);
            for (const [sr, su] of [['07:40', '17:00'], ['09:20', '20:00'], ['02:00', '09:40'], ['07:40', '06:00'], ['09:50', '08:50'], ['09:35', '16:00']]) {
              METEO = {...m0, now: 0, code: 0, sunrise: sr, sunset: su}; sideTint(); await ss(60);
              const bas = Math.max(...[...document.querySelectorAll('#nav button')].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect().bottom));
              const ciel = document.querySelector('#sidefx'), astre = ciel.querySelector('.moon');
              if (ciel.getBoundingClientRect().top < bas || (astre && astre.getBoundingClientRect().top < bas)) out.push([v, sr, su, bas, ciel.getBoundingClientRect().top]); } }
          METEO = m0; sideTint(); return !out.length || JSON.stringify(out); })()""")
        if r is not True: print('     ', r)
        ok(r is True, 'barre de gauche : soleil et lune jamais derrière le menu')
        ok(await pg.evaluate("!document.querySelector('.hero-inner .help-btn').offsetWidth"), 'plus de bouton Aide dans la barre')
        ok(await pg.evaluate("!!document.querySelector('#sidefx2.snow i') && document.querySelector('.app > .hero').dataset.tint === 'sombre'"), 'barre latérale : neige le soir')
        await pg.evaluate("METEO = {...METEO, sunset: '17:00', now: 0, code: 0, isDay: 1}; sideTint(); meteoHero()")
        # Stock minimum et catégorie effacés de la base (migration), et des anciennes lignes d'historique
        ok(await pg.evaluate("(() => { const d = {meta: {}, listes: {categories: ['X'], unites: [], groupes: [], fournisseurs: [], types: [], pannes: []}, reglages: {}, pieces: [{id: 'm1', ref: '1', designation: 'x', stockMin: 4, categorie: 'Méca', stock: [], kks: []}], salles: [], lieux: [], kks: [], taches: [], interventions: [], mouvements: [], histo: [], personnes: [], plan: []}; try { migrate(d); } catch (e) {} return !('stockMin' in d.pieces[0]) && !('categorie' in d.pieces[0]) && !d.listes.categories && jNoMin('a modifié la pièce 1 : stock minimum : 3 → 2 · notes : x') === 'a modifié la pièce 1 : notes : x' && jNoMin('a modifié la pièce 1 : stock minimum : 3 → 2') === ''; })()"), 'stock minimum et catégorie effacés de la base et de l’historique')
        # Travaux par installation (arborescence KKS) et recherche fluide dans les rapports
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); S.wsys = ''; S.q.taches = ''; S.tf = ''; go('taches')"); await pg.wait_for_timeout(300)
        sysk = await pg.evaluate("sysEff(getKks('k1').code)")
        await pg.click('.fm-more > summary'); await pg.wait_for_timeout(100)
        await pg.click('[data-act=wsys]'); await pg.wait_for_timeout(200)
        for lv in (1, 2): await pg.click(f'dialog[open] [data-into="{sysk[:lv]}"]'); await pg.wait_for_timeout(100)
        await capture('dialogue-par-installation')
        await pg.click(f'dialog[open] [data-pick="{sysk}"]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.wsys && filteredTaches().length > 0 && filteredTaches().every(t => t.kksId === 'k1') && !!document.querySelector('.fm.set [data-act=wsys]')"), 'travaux filtrés par installation (arborescence KKS)')
        await pg.click('[data-act=wsys-clear]'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("(S.statut = 'terminee', S.q.interventions = 'joint remplacement', filteredInts().some(i => i.id === 'i1')) && (S.q.interventions = '', true)"), 'recherche de rapports : plusieurs mots, dans n’importe quel ordre')
        ok(await pg.evaluate("!document.querySelector('[data-act=new-int][title*=\"sans\"]') && !/sans rapport|à zéro|Préparer/i.test(document.body.innerText)"), 'plus de « sans rapport », de « à zéro » ni de « Préparer et imprimer »')
        # Plus de stock minimum ni de « À commander »
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); go('pieces','p1')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!/commander|minimum|Sous le min/i.test(['.page-head', '#list', '.pd-stock', '.pd-dl, dl'].map(q => document.querySelector(q)?.textContent || '').join(' ')) && !document.querySelector('[data-act=to-order]') && (go('accueil'), !/commander/i.test(document.querySelector('#main').textContent + document.querySelector('#hband').textContent))"), 'plus de stock minimum ni de « À commander » (pièces, accueil, bandeau)')
        # Accueil : carte Pièces (recherche, derniers mouvements, plus sorties)
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); go('accueil')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('.hm .hm-list li').length >= 1"), 'accueil : carte Pièces avec les derniers mouvements')
        await pg.fill('.bt-p .bt-find input', 'contacteur'); await pg.press('.bt-p .bt-find input', 'Enter'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.view === 'pieces' && S.q.pieces === 'contacteur' && filteredPieces().some(p => p.id === 'p1')"), 'accueil : chercher une pièce mène à la page Pièces filtrée')
        await pg.evaluate("S.q.pieces = ''")
        # Codes AIC rangés à part, « onglets » CareOffice regroupés, rapport à deux états, numéros qui continuent CareOffice
        ok(await pg.evaluate("""(() => { const d = {meta: {}, listes: {unites: [], groupes: [], fournisseurs: []}, reglages: {}, pieces: [{id: 'a1', ref: '5', designation: 'Moteur ventilateur 21 HL C1', notes: 'N° / repère : 10 PU 1\\nAttribut 1 : 400 V\\nRemarques : à garder', stock: [], kks: []}], salles: [], lieux: [], kks: [], taches: [], interventions: [], mouvements: [], histo: [], personnes: [], plan: []};
          try { migrate(d); } catch (e) {} const p = d.pieces[0]; return !('aic' in p) && d.meta.noAicV && p.designation === 'Moteur ventilateur' && !/10 PU 1/.test(p.notes) && /Attribut 1 : 400 V/.test(p.notes); })()"""), 'anciens codes AIC effacés des notes et de la désignation, le reste gardé')
        await pg.evaluate("tx(() => { getPiece('p1').notes = 'Attribut 1 : 24 V\\nAttribut 2 : 3 pôles\\nApplication : armoire'; }); go('pieces','p1')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("/Remarques/.test($('#detail').textContent) && !/Autre (remarque|nom)/.test($('#detail').textContent) && /24 V\\s3 pôles/.test($('#detail').textContent) && !/AIC/.test($('#detail').textContent) && /Utilisation/.test($('#detail').textContent) && !/Attribut 1/.test($('#detail').textContent)"), 'fiche pièce : notes CareOffice regroupées en quelques lignes claires')
        # Fiche pièce : chaque information une seule fois, le mot « Attribut » retiré sous toutes ses formes
        ok(await pg.evaluate("""(() => { const p = getPiece('p1'), av = JSON.stringify(p); Object.assign(p, {fabricant: 'ABB', refFab: 'ZX-4410', fours: ['ABB', 'Grossiste Test'], notes: 'Attribut 1 : 24 V\\nattribut 12: 3 pôles\\nAttribut libre 3 : largeur 45 mm\\nAttribut 2 IP55\\nAttribut 4 :\\nAutre fournisseur : Grossiste Test\\nZX-4410\\nABB\\nRemarques : à garder'});
          VIEWS.pieces.detail(); const d = document.createElement('div'); d.innerHTML = VIEWS.pieces.detail(); const t = d.textContent, n = w => t.split(w).length - 1;
          const rem = [...d.querySelectorAll('.pd-fiche dt')].find(x => x.textContent === 'Remarques').nextElementSibling.textContent;
          const r = [rem === '24 V\\n3 pôles\\nlargeur 45 mm\\nIP55\\nà garder', !/attribut/i.test(t), n('ZX-4410') === 1, n('ABB') === 1, n('Grossiste Test') === 1, d.querySelectorAll('.pv-card').length === 1, !d.querySelector('.pv-key')];
          Object.assign(p, JSON.parse(av)); return r.every(Boolean) || r; })()""") is True, 'fiche pièce : aucun doublon, attributs regroupés dans « Remarques », une ligne chacun')
        # Plus aucune trace des codes AIC : champ effacé, aucun onglet, aucune page
        ok(await pg.evaluate("(() => { const d = {...blank(), pieces: [{id: 'z', ref: '9', designation: 'Relais', notes: '', aic: '21 HL C1', stock: [], kks: []}], kks: [{id: 'y', code: '0HAA10AP001', designation: 'Pompe 14 DF J1', aic: 'X'}]}; d.meta = {aicV: 1, aic2V: 1}; migrate(d); go('kks'); const r = [!/aic\"/i.test(JSON.stringify([d.pieces, d.kks])), d.kks[0].designation === 'Pompe', !VIEWS.aic, !/AIC/.test(document.querySelector('.app').innerHTML)]; go('pieces', 'p1'); return r.every(Boolean) || r; })()") is True, 'plus aucune trace des codes AIC (données, pages, recherche)')
        # Planning jamais effacé : un travail supprimé définitivement laisse son nom dans ses cases
        ok(await pg.evaluate("(() => { const n = db.plan.length, T = {...structuredClone(db.taches[0]), id: 'tdel', titre: 'Travail effacé'}; tx(() => { db.taches.push(T); db.plan.push({id: 'pdel', who: db.personnes[0].id, date: '2026-03-03', tacheId: 'tdel', text: 'avec Lima'}); }); HARD.taches(get('taches', 'tdel')); const x = db.plan.find(y => y.id === 'pdel'); const r = [db.plan.length === n + 1, !get('taches', 'tdel'), x?.text === 'Travail effacé – avec Lima', !x?.tacheId]; tx(() => { db.plan = db.plan.filter(y => y.id !== 'pdel'); }); go('pieces', 'p1'); return r.every(Boolean) || r; })()") is True, 'planning : un travail supprimé reste écrit dans ses cases')
        # Planning : groupes dans l'ordre du fichier Excel (une ancienne base au mauvais ordre est remise d'aplomb)
        ok(await pg.evaluate("(() => { const want = 'Équipe,Électricien,Automaticien,Mécanicien,Intendance,Chauffeurs-grutiers,Administration,Cadres', d = blank(); d.listes.groupes = ['Électricien', 'Cadres', 'Équipe', 'Administration', 'Autre']; migrate(d); const o = [...db.listes.groupes].sort((a, b) => planGrp(a) - planGrp(b)).filter(g => want.split(',').includes(g)).join(); const av = db.personnes; db.personnes = want.split(',').reverse().map((g, i) => ({id: 'zg' + i, nom: 'ZG' + i, prenom: '', groupe: g, actif: true})); const seen = planPeople(true).map(p => p.groupe).filter((g, i, a) => a.indexOf(g) === i); db.personnes = av; const w = want.split(',').filter(g => seen.includes(g)); return (o === want && d.listes.groupes.indexOf('Cadres') === d.listes.groupes.indexOf('Administration') + 1 && seen.length > 4 && seen.join() === w.join() && seen.at(-1) === 'Cadres') || [o, seen.join(), d.listes.groupes.join()]; })()") is True, 'planning : groupes dans l’ordre du fichier Excel, administration puis cadres en bas')
        # Fiche emplacement : même cadre que la fiche pièce ; « Modifications » replié, chargé seulement à l'ouverture
        ok(await pg.evaluate("(() => { const l = getPiece('p1').stock.map(s => getLieu(s.lieuId)).find(l => l && !isStatut(l)); go('lieux', l.id); const t = document.querySelector('#detail').textContent; const r = [t.split(lieuCode(l)).length === 2, document.querySelectorAll('#detail .pv-card').length === 1, !!document.querySelector('#detail .lieu-l [data-id=p1]')]; S.sel.lieux = null; go('pieces', 'p1'); return r.every(Boolean) || r; })()") is True, 'fiche emplacement : un seul cadre, le code écrit une seule fois')
        ok(await pg.evaluate("(async () => { const q = JRN.query; let n = 0; JRN.query = (...a) => (n++, q.apply(JRN, a)); fillDetail(); await new Promise(o => setTimeout(o, 100)); const a = n, d = document.querySelector('.jrn-d'); d.open = true; await new Promise(o => setTimeout(o, 400)); const r = [a === 0, n === 1, !/Chargement/.test(d.textContent)]; d.open = false; await new Promise(o => setTimeout(o, 100)); JRN.query = q; return r.every(Boolean) || r.concat(a, n); })()") is True, 'Modifications : repliées, lues sur le serveur seulement à l’ouverture')
        ok(await pg.evaluate("""(() => { const d = {meta: {aicV: 1}, listes: {unites: [], groupes: [], fournisseurs: []}, reglages: {}, pieces: [{id: 'b1', ref: '6', designation: 'Vanne AIC 31-PV-12', notes: 'Code AIC : XY 44\\nRemarques : ok', stock: [], kks: []}], salles: [], lieux: [], kks: [], taches: [], interventions: [], mouvements: [], histo: [], personnes: [], plan: []};
          try { migrate(d); } catch (e) {} const p = d.pieces[0]; return !('aic' in p) && p.designation === 'Vanne' && !/AIC/.test(p.notes); })()"""), 'codes AIC écrits explicitement (« AIC … », « Code AIC : … ») effacés aussi')
        r = await pg.evaluate("""(() => { const d = {meta: {aicV: 1, aic2V: 1}, listes: {unites: [], groupes: [], fournisseurs: []}, reglages: {}, pieces: [{id: 'c1', ref: '8192', refFab: 'AB-123.45', designation: 'Relais', notes: 'Code article : 8192\\nAB 123 45\\nRéférence : AB-123.45\\nRéf. 8192\\nAttribut libre 1 : 12AAC1/002\\nAttribut libre B : AB-123.45\\nAttribut libre 4 : U\\nAttribut libre 5 : 1\\nA\\nRemarques : garder AB-123.45 en stock', stock: [], kks: []}, {id: 'c2', ref: '8193', designation: 'Relais', notes: 'Remarques : rien  ', stock: [], kks: []}], salles: [], lieux: [], kks: [], taches: [], interventions: [], mouvements: [], histo: [], personnes: [], plan: []};
          let err = ''; try { migrate(d); } catch (e) { err = e.message } if (!(d.pieces[0].notes === '12AAC1/002\\nRemarques : garder AB-123.45 en stock')) return err + JSON.stringify(d.pieces.map(p => p.notes)); return d.pieces[0].notes === '12AAC1/002\\nRemarques : garder AB-123.45 en stock' && /Remarques : rien/.test(d.pieces[1].notes); })()""")
        if r is not True: print('     ', r)
        ok(r is True, 'notes : lignes qui répètent le code article ou la référence effacées, « Attribut libre X : » retiré, la valeur gardée, lettres seules effacées')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); ")
        await pg.evaluate("tx(() => { getPiece('p1').notes = ''; })")
        ok(await pg.evaluate("(interventionDialog(null), !!document.querySelector('dialog[open] [data-pasfini]') && /C’est terminé/.test(document.querySelector('dialog[open] button[type=submit]').textContent))"), 'rapport : deux gros boutons en bas, « Pas fini » et « C’est terminé »')
        ok(await pg.evaluate("(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); const t = db.taches.find(t => live(t) && t.actif !== false && !openRun(t)); const p = db.personnes.find(p => p.id !== meId() && live(p)); tx(() => db.plan.push({id: 'pzt', date: todayISO(), who: p.id, tacheId: t.id, text: ''})); doTache(t); return new Promise(res => setTimeout(() => { const ok = [...document.querySelectorAll('dialog[open] [data-psel] .c')].some(c => c.textContent.includes(persName(p))) && /Aujourd/.test(document.querySelector('dialog[open] .r-sum').textContent); document.querySelectorAll('dialog[open]').forEach(d => d.close()); tx(() => { db.plan = db.plan.filter(x => x.id !== 'pzt'); }); res(ok); }, 60)); })()"), 'rapport : ceux qui avaient le travail au planning sont mis d’office, résumé « Aujourd’hui · … »')
        # Étape 2 : une fiche, trois étapes ; « Je commence » ouvre le rapport sans fenêtre ; filtres avancés pour les responsables
        r = await pg.evaluate("""(() => { const t = db.taches.find(t => live(t) && t.actif !== false && !openRun(t)); go('taches', t.id);
          const a = document.querySelector('#detail .tstep li.on')?.textContent === 'À faire' && !!document.querySelector('#detail [data-act=start-tache]');
          document.querySelector('#detail [data-act=start-tache]').click(); const r = openRun(t);
          const b = !!r && r.statut === 'encours' && r.intervenants.includes(meId()) && !document.querySelector('dialog[open]') && document.querySelector('#detail .tstep li.on')?.textContent === 'Commencé' && /Continuer le rapport/.test($('#detail').textContent) && !!document.querySelector('#detail .t-run');
          const c = revLbl({unite: 'mois', n: 1}) === 'Revient chaque mois'; if (r) tx(() => { db.interventions = db.interventions.filter(i => i.id !== r.id); });
          return [a, b, c].join(); })()""")
        ok(r == 'true,true,true', 'travail : À faire → « Je commence » → Commencé (rapport ouvert, sans fenêtre), « Revient chaque mois » (' + r + ')')
        r = await pg.evaluate("""(() => { const n0 = niveau; niveau = () => 0; S.sel.taches = null; go('taches'); const a = !document.querySelector('[data-act=tpick-on]') && !document.querySelector('[data-act=wsys]') && ![...document.querySelectorAll('.fm-l')].some(x => x.textContent === 'Trier'); niveau = n0; render(); const b = !!document.querySelector('[data-act=tpick-on]'); return a && b; })()""")
        ok(r is True, 'Travaux : « Trier », « Installation » et « Choisir plusieurs » seulement pour les responsables')
        # Travaux, décembre 2026 : recherche qui comprend, tableau, « Aujourd'hui pour moi », barre de la semaine, Demain, Plus aucun retard
        r = await pg.evaluate("""(() => { S.pour = ''; S.tf = ''; S.wsys = ''; S.q.taches = 'retard'; const a = filteredTaches().length > 0 && filteredTaches().every(t => ['retard', 'vieux'].includes(tKey(t)));
          const t = db.taches.find(x => live(x) && x.actif !== false && !isListe(x)); const m0 = t.met; tx(() => { t.met = 'elec'; }); S.q.taches = 'electricien'; const b = filteredTaches().includes(t); tx(() => { t.met = m0; }); S.q.taches = ''; return [a, b].join(); })()""")
        ok(r == 'true,true', 'Travaux : la recherche comprend « retard » et le métier (« électricien ») (' + r + ')')
        vpT = pg.viewport_size; await pg.set_viewport_size({'width': 1360, 'height': 860})
        r = await pg.evaluate("""(() => { go('taches'); ACT.tboard({v: '1'}); const a = document.querySelectorAll('.tboard .tbcol').length === 3 && !document.querySelector('#detail .pd-title') && !document.querySelector('.wtabs');
          const i = db.interventions.find(x => live(x) && x.statut !== 'terminee'); let b = true; if (i) { ACT['tb-int']({id: i.id}); b = !!document.querySelector('.split.tbm.has-sel') && !!document.querySelector('#detail .tb-close'); document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})); b = b && !document.querySelector('.split.tbm.has-sel'); }
          const c = !!document.querySelector('.tboard .tbc[data-drag=t]'); ACT.tboard({v: ''}); const d = !document.querySelector('.tboard') && !!document.querySelector('.wtabs'); return [a, b, c, d].join(); })()""")
        await pg.set_viewport_size(vpT); await pg.evaluate("render()")
        ok(r == 'true,true,true,true', 'Travaux : tableau « À faire → Commencé → Fait » sur ordinateur, fiche en panneau, Échap la ferme (' + r + ')')
        r = await pg.evaluate("""(() => { const me = meId(); const t = db.taches.find(x => live(x) && x.actif !== false && !isListe(x) && !openRun(x)); const a0 = t.assign, p0 = t.prochaine; tx(() => { t.assign = {type: 'personne', v: me}; t.prochaine = todayISO(); }); S.q.taches = ''; go('taches');
          const a = !!document.querySelector(`.tday .td-c.first [data-act=start-tache][data-id="${t.id}"]`); tLater(t); const b = t.prochaine === nextWorkday(); tx(() => { t.assign = a0; t.prochaine = p0; }); render(); return [a, b].join(); })()""")
        ok(r == 'true,true', 'Travaux : « Aujourd’hui pour moi » avec « Je commence », « Demain » repousse au prochain jour ouvrable (' + r + ')')
        r = await pg.evaluate("""(() => { tLateWatch.w = {ret: 2, k: S.pour || '', rev: 'avant'}; tLateWatch(0); return !!document.querySelector('.nolate') || /Plus aucun retard/.test(document.body.innerText); })()""")
        ok(r is True, 'Travaux : « Plus aucun retard » quand le dernier retard est rattrapé')
        # Étape 3 : l'équipement scanné = ses derniers rapports + deux gros boutons ; Signaler = dicter + photo, machine déjà choisie
        r = await pg.evaluate("""(() => { const k = db.kks.find(live); go('kks', k.id); const a = !!document.querySelector('#detail .kbig [data-act=signal][data-kks]') && !!document.querySelector('#detail .kbig [data-act=new-int][data-kks]') && document.querySelectorAll('#detail .pd-sec')[0].querySelectorAll('tr[data-id], tr[data-act]').length <= 3;
          document.querySelector('#detail .kbig [data-act=signal]').click(); const d = document.querySelector('dialog[open]'); const b = !!d && d.querySelector('input[name=kks]').dataset.id === k.id && !!d.querySelector('textarea[name=titre]') && !!d.querySelector('.r-photo');
          d.querySelector('textarea[name=titre]').value = 'Bruit anormal test'; const g = d.querySelector('input[name=grp]'); g.checked = true; d.querySelector('button[type=submit]').click();
          const t = db.taches.find(t => t.titre === 'Bruit anormal test'); const c = !!t && t.kksId === k.id && !!t.demande; if (t) tx(() => { db.taches = db.taches.filter(x => x !== t); }); return [a, b, c].join(); })()""")
        ok(r == 'true,true,true', 'équipement : derniers rapports + « Signaler un problème » / « J’ai fait un travail » ; signalement sur cette machine (' + r + ')')
        # Étape 4 : planning branché
        r = await pg.evaluate("""(() => { const me = meId(); const t = db.taches.find(t => live(t) && t.actif !== false && !openRun(t) && !db.plan.some(x => x.tacheId === t.id)); const y = isoAdd(todayISO(), -1);
          tx(() => { db.plan.push({id: 'pft', date: y, who: me, tacheId: t.id, text: ''}); });
          const a = planPasFait(me).some(o => o.t.id === t.id); go('accueil'); const b = !!document.querySelector('.pasfait [data-act=pf-move][data-id=pft]');
          document.querySelector('.pasfait [data-act=pf-move]').click(); const c = !planPasFait(me).some(o => o.t.id === t.id) && db.plan.some(x => x.tacheId === t.id && x.date === nextWorkday());
          tx(() => { db.plan = db.plan.filter(x => x.tacheId !== t.id); }); return [a, b, c].join(); })()""")
        ok(r == 'true,true,true', 'planning : « Pas fait hier » dans Ma journée, « Demain » le replace au planning (' + r + ')')
        r = await pg.evaluate("""(() => { const me = meId(); const n0 = niveau, pw0 = S.pweek; S.pweek = mondayOf(todayISO()); S.pallw = false; niveau = () => 0; go('planning'); const a = !!document.querySelector('.pmobile .mywk') && !document.querySelector('.wkgrid .pload');
          ACT.pallw(); const b = !document.querySelector('.pmobile .mywk') && !!document.querySelector('.pmobile .pmgrid'); niveau = n0; S.pallw = false; S.pweek = pw0; render();
          planDialog(me, todayISO(), null); const d = document.querySelector('dialog[open]'); const c = !!d.querySelector('details.pcopy') && !d.querySelector('details.pcopy').open; d.close(); return [a, b, c].join(); })()""")
        ok(r == 'true,true,true', 'planning : « Ma semaine » en liste pour les techniciens, charge de chacun, « Copier / répéter » replié (' + r + ')')
        ok(await pg.evaluate("(() => { setPref('grand', true); render(); const a = document.documentElement.hasAttribute('data-big') && parseFloat(getComputedStyle(document.documentElement).fontSize) > 17; setPref('grand', false); render(); return a && !document.documentElement.hasAttribute('data-big'); })()"), 'Mon compte : grand texte (réglage du compte)')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        ok(await pg.evaluate("(db.reglages.numSuite = {pre: 'RA-', w: 5, n: 4120}, nextNum() === 'RA-04121') && (delete db.reglages.numSuite, /^R\\d{2}-\\d{3}$/.test(nextNum()))"), 'numéros de rapport : continuent la suite CareOffice quand elle est reprise')
        # Fiche d'une pièce : « Modifier » bien visible ; la fenêtre réunit nom, unité, équipements, fabricants
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); go('pieces','p1')"); await pg.wait_for_timeout(300)
        await pg.click('#detail .pv-act [data-act=edit-piece]'); await pg.wait_for_timeout(300)
        await capture('dialogue-piece')
        ok(await pg.evaluate("document.querySelector('dialog[open] input[name=unite]')?.value === 'pce' && !document.querySelector('dialog[open] .pills input[name=unite]') && !!document.querySelector('dialog[open] [data-kin]') && document.querySelectorAll('dialog[open] [data-kchips] .c, dialog[open] [data-kchips] > *').length >= 1"), 'pièce : Modifier ouvre une fenêtre claire (unité, équipements, fabricants)')
        await pg.fill('dialog[open] input[name=unite]', 'm'); await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("getPiece('p1').unite === 'm' && (tx(() => { getPiece('p1').unite = 'pce'; }), true)"), 'pièce : unité changée depuis la fenêtre')
        # Plusieurs fabricants pour une pièce
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); pieceDialog(getPiece('p1'))"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("!document.querySelector('dialog[open] [name=categorie]')"), 'pièce : plus de catégorie')
        await pg.click('dialog[open] [data-fabadd]'); await pg.fill('dialog[open] .fab-row [name=fabM]', 'FAG'); await pg.fill('dialog[open] .fab-row [name=fabR]', '6205-2Z')
        await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("getPiece('p1').fabs?.[0]?.m === 'FAG' && (S.q.pieces = '6205-2z', filteredPieces().some(p => p.id === 'p1'))"), 'pièce : plusieurs fabricants, retrouvée par la référence d’un autre fabricant')
        await pg.evaluate("S.q.pieces = ''")
        # Choisir un équipement parmi 20 000 repères KKS : rapide
        ms = await pg.evaluate("""(async () => { for (let i = 0; i < 20000; i++) db.kks.push({id: 'zk' + i, code: '1ZZZ' + String(i).padStart(5, '0'), designation: 'Repère ' + i}); interventionDialog(null);
          await new Promise(r => setTimeout(r, 200)); const inp = document.querySelector('dialog[open] input[name=kks]'); inp.focus(); await new Promise(r => setTimeout(r, 50));
          const t0 = performance.now(); for (const q of ['1', '1z', '1zz', '1zzz0', '1zzz01']) { inp.value = q; inp.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 90)); }
          const ms = performance.now() - t0 - 5 * 90; const n = document.querySelectorAll('.combo-list:not([hidden]) .combo-opt').length;
          document.querySelectorAll('dialog[open]').forEach(d => d.close()); db.kks = db.kks.filter(k => !String(k.id).startsWith('zk')); return [Math.round(ms), n]; })()""")
        print('     KKS 20 000 :', ms[0], 'ms de calcul pour 5 frappes,', ms[1], 'propositions')
        ok(ms[0] < 600 and ms[1] > 0, 'choix d’un équipement rapide avec 20 000 repères KKS')
        # Mouvement de stock lié à un rapport : plus de « motif » ; prise puis retour, sans pouvoir rendre plus que pris
        await pg.set_viewport_size({'width': 1300, 'height': 820})
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); tx(() => { db.interventions.push({id:'imv', num:'R26-950', date:todayISO(), type:'', statut:'encours', titre:'Test mouvement', kksId:'', constat:'', travaux:'', intervenants:[], pieces:[]}); const p = getPiece('p1'); p.stock[0].qte = 10; })")
        async def mouvement(typ, q, rap):
            await pg.evaluate(f"moveDialog(getPiece('p1'), '{typ}')"); await pg.wait_for_timeout(200)
            await pg.fill('dialog[open] input[name=qte]', str(q)); await pg.dispatch_event('dialog[open] input[name=qte]', 'input'); await pg.wait_for_timeout(100)
            if rap: await pg.select_option('dialog[open] select[name=rap]', rap)
            await pg.click('dialog[open] button[type=submit]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("moveDialog(getPiece('p1'), 'sortie'), !document.querySelector('dialog[open] input[name=motif]')"), 'mouvement : plus de case « motif »')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        await mouvement('sortie', 3, 'imv')
        ok(await pg.evaluate("takenFor(getInt('imv'), getPiece('p1')) === 3 && stockAt(getPiece('p1'), 'l1') === 7 && db.mouvements[0].ref === 'R26-950'"), 'mouvement : sortie pour un rapport (pièces ajoutées au rapport)')
        await mouvement('entree', 5, 'imv')
        ok(await pg.evaluate("!!document.querySelector('dialog[open]') && /n’a pris que 3/.test(document.querySelector('dialog[open] .dlg-err').textContent) && stockAt(getPiece('p1'), 'l1') === 7"), 'mouvement : impossible de rendre plus que ce que le rapport a pris')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        await mouvement('entree', 2, 'imv')
        ok(await pg.evaluate("takenFor(getInt('imv'), getPiece('p1')) === 1 && stockAt(getPiece('p1'), 'l1') === 9 && db.mouvements[0].motif === 'Retour intervention'"), 'mouvement : retour d’un rapport (rapport et stock à jour)')
        await pg.evaluate("tx(() => { db.interventions = db.interventions.filter(i => i.id !== 'imv'); })")
        print('Pages (téléphone)')
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); S.sel.taches=null; go('taches')"); await pg.wait_for_timeout(300)
        await pg.evaluate("""(() => { const r = document.querySelector('#list [data-act=do-tache][data-id=t1]').closest('tr, li'), b = r.getBoundingClientRect(), y = b.top + b.height / 2;
          const ev = (t, x, el) => (el || document).dispatchEvent(new PointerEvent(t, {pointerType:'touch', clientX:x, clientY:y, bubbles:true, isPrimary:true}));
          ev('pointerdown', 40, r.querySelector('td, span, b') || r); ev('pointermove', 80); ev('pointermove', 200); ev('pointerup', 200); })()""")
        await pg.wait_for_timeout(500)
        ok(await pg.evaluate("document.querySelectorAll('dialog[open]').length === 1 && /C.est fait|rapport/.test(document.querySelector('dialog[open] h2').textContent)"), 'glisser un travail vers la droite : « C’est fait »')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        for js, nom in [("go('accueil')", 'accueil'), ("S.sel.pieces=null; go('pieces')", 'pieces'), ("S.sel.taches=null; go('taches')", 'travaux'), ("S.sel.interventions=null; S.statut='terminee'; go('interventions')", 'travaux-fait'),
                        ("go('interventions','i1')", 'rapport'), ("go('planning')", 'planning'), ("go('accueil'); quickMove(getPiece('p1'))", 'sortie-rapide')]:
            await aller(js, 'tel-' + nom)
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); go('planning')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(() => { const g = document.querySelector('.pmgrid'), r = g && g.getBoundingClientRect(), w = g && g.querySelector('.pmw'); return !!w && w.querySelectorAll('.pmc').length >= 5 && r.right <= innerWidth + 1 && document.scrollingElement.scrollWidth <= innerWidth + 1; })()"), 'téléphone : planning de toute la semaine, une petite colonne par jour, sans défilement de côté')
        ok(await pg.evaluate("[...document.querySelectorAll('.pmgrid .pmw.pgris .pn')].some(x => /echo/i.test(x.textContent))"), 'téléphone : les absents sont aussi montrés, en gris et discrets')
        ok(await pg.evaluate("(() => { const bs = [...document.querySelectorAll('.pvue > .pf-btn')], m = document.querySelector('.page-head .pweek'); return bs.length === 2 && bs.every(b => b.offsetWidth <= 44 && (r => r.top < m.getBoundingClientRect().bottom && r.bottom > m.getBoundingClientRect().top)(b.getBoundingClientRect()) && !!b.getAttribute('aria-label')); })()"), 'téléphone : « Filtrer » et « Masquer les absents » en petites icônes sur la ligne de la semaine')
        await pg.evaluate("(() => { const c = document.querySelectorAll('.pmw .pmc')[2], o = {who: c.dataset.who, date: c.dataset.date}; tx(() => { db.plan = db.plan.filter(x => !(x.who === o.who && x.date === o.date)); db.plan.push({id: 'pm1', ...o, text: 'Première chose'}, {id: 'pm2', ...o, tacheId: db.taches[0].id, text: ''}); }); render(); })()"); await pg.wait_for_timeout(200)
        await pg.click('.pmw .pmc >> nth=2'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelectorAll('dialog[open]').length === 1 && !!document.querySelector('dialog[open] [data-pm-it]')"), 'téléphone : toucher une case à plusieurs choses ouvre le choix')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        await pg.click('.pmw .pmc:not(.has) >> nth=0'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("!!document.querySelector('dialog[open] textarea[name=text]')"), 'téléphone : toucher une case du planning ouvre sa petite fenêtre')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); go('accueil')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(() => { const v = [...document.querySelectorAll('#nav > button')].filter(b => b.offsetParent && getComputedStyle(b).display !== 'none'); return v.length === 5 && v.some(b => b.dataset.view === 'planning') && !v.some(b => b.classList.contains('nav-plus')); })()"), 'téléphone : barre du bas à 5 entrées, Planning compris')
        await aller("S.sel.pieces = null; go('pieces')", 'tel-pieces-onglets', 300)
        await pg.click('.inst-tabs [data-view=lieux]'); await pg.wait_for_timeout(500)
        await capture('tel-etageres')
        ok(await pg.evaluate("S.view === 'lieux' && !!document.querySelector('#list .etg-mob [data-hairline] svg') && document.querySelector('#list .etg-mob').getBoundingClientRect().width > 300 && !!document.querySelector('.etg-mob .fm')"), 'téléphone : Pièces › Emplacements montre les étagères dessinées, avec le menu des rangées')
        await pg.evaluate("document.querySelector('.etg-mob details.fm').open = true"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("getComputedStyle(document.querySelector('.etg-mob .pv-scene') || document.body).visibility === 'hidden' || !document.querySelector('.etg-mob .pv-scene')"), 'téléphone : menu des rangées ouvert = le dessin ne passe plus par-dessus')
        ok(await pg.evaluate("document.querySelectorAll('.etg-mob .fm-g > summary').length >= 1 && !!document.querySelector('.etg-mob .fm-g[open] button[data-act=etg]')"), 'téléphone : menu des rangées rangé par salle, la salle ouverte montre ses rangées')
        await pg.evaluate("document.querySelector('.etg-mob details.fm').open = false")
        await pg.evaluate("S.q.pieces = ''; S.sel.pieces = null; document.querySelector('#nav [data-view=pieces]').click()"); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("!!document.querySelector('#list .ph-mob .ph-nums') && !!document.querySelector('.ph-all') && !document.querySelector('#list .prow')"), 'téléphone : l’onglet Pièces ouvre l’accueil « Le magasin »')
        await pg.click('.ph-all'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("!!document.querySelector('#list .prow') && !document.querySelector('#list .ph-mob')"), 'téléphone : « Toutes les pièces » montre la liste')
        # Passe de contrôle (décembre 2026)
        ok(await pg.evaluate("(() => { go('lieux', db.lieux.find(l => liveLieu(l) && !getSalle(l.salleId)?.statut).id); const r = [getComputedStyle(document.querySelector('.plpane')).display, !!document.querySelector('#detail .back-list')]; document.querySelector('#detail .back-list').click(); return r.concat([S.sel.lieux, getComputedStyle(document.querySelector('.plpane')).display]); })()") == ['none', True, None, 'flex'], 'téléphone : fiche d’un emplacement seule à l’écran, avec « Retour »')
        ok(await pg.evaluate("(() => { toast('70296 : 10 pce en stock', '', true); const t = document.querySelector('#toast'), h = t.getBoundingClientRect().height; t.classList.remove('show'); return h < 60; })()"), 'téléphone : message du bas sur une ligne (plus coupé en trois)')
        ok(await pg.evaluate("(() => { S.opt = 'rayons'; go('options'); const g = document.querySelector('.ray-g'); return !g || getComputedStyle(g).gridTemplateColumns.split(' ').length === 1; })()"), 'téléphone : Dessin des rayons sur une colonne')
        ok(await pg.evaluate("(() => { go('pieces', 'p1'); S.back.push({view: 'pieces', sel: {...S.sel}, q: {...S.q}}); render(); return !document.querySelector('[data-act=nav-back]') && !S.back.length; })()"), 'pas de « Retour à … » qui ramène à la page affichée')
        await pg.evaluate("go('lieux')"); await pg.wait_for_timeout(300)
        await pg.evaluate("go('accueil')"); await pg.wait_for_timeout(200)
        await pg.click('.mh-av'); await pg.wait_for_timeout(300)
        await capture('tel-compte')
        ok(await pg.evaluate("!document.querySelector('#navsheet').hidden && !!document.querySelector('#navsheet [data-view=options]')"), 'téléphone : la pastille du compte ouvre Options et Aide')
        await pg.click('#navsheet [data-view=options]'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("S.view === 'options' && document.querySelector('#navsheet').hidden"), 'téléphone : Options ouvert, menu refermé')
        await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); S.sel.taches=null; go('taches')"); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("(() => { const a = document.querySelector('.app'), n = document.querySelector('#nav').getBoundingClientRect(); a.scrollTop = 400; return document.scrollingElement.scrollTop === 0 && a.scrollTop > 0 && Math.abs(n.bottom - innerHeight) < 2 && Math.abs(document.querySelector('#nav').getBoundingClientRect().bottom - innerHeight) < 2; })()"), 'téléphone : seule la liste défile, la barre du bas reste en bas')
        ok(await pg.evaluate("[...document.querySelectorAll('.wtabs button, .fbar')].every(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; })"), 'téléphone : onglets et filtres Travaux entiers (rien de coupé)')
        await pg.evaluate("(() => { const r = __srv.rows.get('config|main'); r.data = JSON.parse(JSON.stringify(r.data)); r.data.reglages.comptes = {...(r.data.reglages.comptes || {})}; const k = meKey(); r.data.reglages.comptes[k] = {...(r.data.reglages.comptes[k] || {}), planVue: 'team'}; r.rev = (r.rev || 1) + 50; })()")
        await pg.evaluate("catchUp()"); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("pref('planVue') === 'team'"), 'retour sur la page : les réglages changés sur un autre appareil sont relus')
        print('Premier chargement sur un nouveau poste')
        await pg.set_viewport_size({'width': 1300, 'height': 820})
        await pg.evaluate("localStorage.setItem('__slow', '2500'); IDB.del(CLOUD.cacheKey())"); await pg.wait_for_timeout(200)
        await pg.reload(); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("CLOUD.loading === true && !!document.querySelector('.loadcard') && document.body.dataset.view === 'accueil'"), 'nouveau poste : « Chargement des données… » affiché, menu en place')
        await capture('chargement-nouveau-poste')
        await pg.click('#nav [data-view=pieces]'); await pg.wait_for_timeout(150)
        ok(await pg.evaluate("S.view === 'accueil' && /données arrivent/.test(document.querySelector('#toast')?.textContent || '')"), 'nouveau poste : menu bloqué pendant le chargement, avec un message')
        await pg.wait_for_timeout(4000)
        ok(await pg.evaluate("!CLOUD.loading && !document.querySelector('.loadcard') && db.pieces.length > 0"), 'nouveau poste : données affichées une fois chargées')
        await pg.evaluate("localStorage.removeItem('__slow')")
        # Réseau pas prêt à l'arrivée (PC qui sort de veille) : rien d'annoncé si ça revient vite ; sinon rebranchement tout seul
        await pg.evaluate("localStorage.setItem('__netdown', 3000)"); await pg.reload()
        await pg.wait_for_function("typeof CLOUD === 'object' && CLOUD.on"); etats = []
        for _ in range(38):
            etats.append(await pg.evaluate("[CLOUD.state, !!CLOUD.offline, /réseau|ne répond/.test(document.querySelector('#toast')?.textContent || '')].join()")); await pg.wait_for_timeout(200)
        ok(etats[-1] == 'ok,false,false' and all(',false,false' in x and 'offline' not in x for x in etats), f'arrivée avec un réseau lent : jamais « hors ligne », connecté tout seul ({sorted(set(etats))})')
        await pg.evaluate("localStorage.setItem('__netdown', 11000)"); await pg.reload()
        await pg.wait_for_function("typeof CLOUD === 'object' && CLOUD.netOff", timeout=12000)
        ok(await pg.evaluate("CLOUD.state === 'offline' && db.pieces.length > 0 && !document.querySelector('#gate form')"), 'réseau vraiment coupé : annoncé, la page reste utilisable')
        await pg.evaluate("netOk = async () => performance.now() > +localStorage.getItem('__netdown')")
        try: await pg.wait_for_function("CLOUD.state === 'ok' && !CLOUD.offline && !CLOUD.netOff", timeout=20000); revenu = True
        except Exception: revenu = False
        ok(revenu, 'réseau revenu : TriFlow se rebranche tout seul, sans actualiser')
        await pg.evaluate("localStorage.removeItem('__netdown')")
        # Base trop lente pendant la mise à jour en arrière-plan : la page (copie de l'appareil) reste, pas d'écran d'erreur
        await pg.evaluate("localStorage.setItem('__fail', '1')"); await pg.reload(); await pg.wait_for_timeout(9000)
        ok(await pg.evaluate("document.querySelector('#gate')?.hidden !== false && db.pieces.length > 0 && /ne répond pas/.test(document.querySelector('#toast').textContent)"), 'base lente : la page reste affichée, nouvel essai automatique')
        # Panne de la base (16.12.2026, planning perdu) : on continue à écrire, c'est gardé sur l'ordinateur, envoyé au retour
        await pg.evaluate("localStorage.setItem('__rpcfail', '1')")
        ok(await pg.evaluate("(() => { try { tx(() => { db.plan.push({id: 'panne1', who: db.personnes[0].id, date: todayISO(), text: 'Écrit pendant la panne'}); }); return true; } catch (e) { return false; } })()"), 'panne de la base : le planning se remplit quand même (rien de bloqué)')
        await pg.wait_for_timeout(1500)
        ok(await pg.evaluate("IDB.get(CLOUD.pendKey()).then(x => !!x?.db?.plan?.some(p => p.id === 'panne1'))"), 'panne de la base : ce qui est tapé est gardé sur l’ordinateur')
        await pg.reload(); await pg.wait_for_timeout(9000)
        ok(await pg.evaluate("db.plan.some(p => p.id === 'panne1') && !__srv.rows.has('plan|panne1') && !CLOUD.warming"), 'panne de la base : page rechargée, rien de perdu')
        # Page fermée aussitôt après avoir tapé dans une case (avant l'enregistrement automatique de 0,7 s)
        await pg.evaluate("go('planning')"); await pg.wait_for_timeout(600)
        await pg.evaluate("(() => { const c = document.querySelector('.wkgrid .pc[data-who=\"row:autres\"]'); planInline(c, 'row:autres', S.pweek || planWeek(), null); document.querySelector('.pinl textarea').value = 'Tapé juste avant de fermer'; })()")
        await pg.reload(); await pg.wait_for_timeout(9000)
        ok(await pg.evaluate("db.plan.some(p => p.text === 'Tapé juste avant de fermer') && !!localStorage.getItem(CLOUD.miniKey())"), 'page fermée en pleine frappe : le texte de la case est gardé sur l’ordinateur')
        await pg.evaluate("localStorage.removeItem('__fail'); localStorage.removeItem('__rpcfail'); CLOUD.pfails = 0; startCloud(true)"); await pg.wait_for_timeout(3000)
        ok(await pg.evaluate("CLOUD.state === 'ok' && __srv.rows.get('plan|panne1')?.data?.text === 'Écrit pendant la panne' && db.plan.some(p => p.id === 'panne1')"), 'base revenue : ce qui a été tapé pendant la panne est envoyé')
        ok(await pg.evaluate("[...__srv.rows.values()].some(r => r.data?.text === 'Tapé juste avant de fermer') && !localStorage.getItem(CLOUD.miniKey())"), 'base revenue : le texte tapé juste avant de fermer est envoyé')
        await pg.evaluate("tx(() => { db.plan = db.plan.filter(p => p.id !== 'panne1' && p.text !== 'Tapé juste avant de fermer'); }); go('accueil')"); await pg.wait_for_timeout(400)
        for w in (1024, 1366):
            await pg.set_viewport_size({'width': w, 'height': 768}); await pg.evaluate("go('accueil')"); await pg.wait_for_timeout(300); await capture(f'ordi-{w}-accueil')
            ok(await pg.evaluate("(() => { const n = document.querySelector('#nav').getBoundingClientRect(), h = document.querySelector('.help-btn').getBoundingClientRect(), t = document.querySelector('.hero-copy').getBoundingClientRect(); return n.left < 40 && n.width > 180 && n.top > t.bottom && h.width === 0 && document.documentElement.scrollWidth <= innerWidth; })()"), f'barre latérale bien placée à {w} px de large')
        await b.close()
    srv.shutdown()
    if CAPTURES: comparer(echecs)
    for e in erreurs: print('  ✗ Erreur JavaScript : ' + e)
    if erreurs or echecs:
        print(f'\nÉCHEC : {len(echecs)} vérification(s) et {len(erreurs)} erreur(s) JavaScript.'); sys.exit(1)
    print('\nTout est bon.' + (' Captures : outils/tests/captures/' if CAPTURES else ''))

def comparer(echecs):
    """Compare chaque capture à la référence (outils/tests/reference/) et signale ce qui a changé visuellement."""
    import shutil
    from PIL import Image, ImageChops
    cap = os.path.join(ICI, 'captures'); os.makedirs(REF_DIR, exist_ok=True)
    noms = sorted(f for f in os.listdir(cap) if f.endswith('.png') and not f.startswith('diff-'))
    if REFERENCE:
        for f in noms: shutil.copy(os.path.join(cap, f), os.path.join(REF_DIR, f))
        print(f'Référence mise à jour : {len(noms)} captures.'); return
    changees, nouvelles = [], []
    for f in noms:
        r = os.path.join(REF_DIR, f)
        if not os.path.exists(r): nouvelles.append(f); continue
        a, b = Image.open(r).convert('RGB'), Image.open(os.path.join(cap, f)).convert('RGB')
        if a.size != b.size: changees.append((f, 100.0)); continue
        d = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 24 else 0)
        n = sum(d.histogram()[255:]) ; part = 100 * n / (a.size[0] * a.size[1])
        if part > 0.3:
            changees.append((f, part))
            rouge = Image.new('RGB', b.size, (230, 30, 40)); Image.composite(rouge, b, d).save(os.path.join(cap, 'diff-' + f))
    print('Comparaison visuelle : ' + (f'{len(noms) - len(changees) - len(nouvelles)} identiques' if noms else 'aucune capture'))
    for f, part in changees: print(f'  ≠ {f} a changé ({part:.1f} % de la surface) : voir captures/diff-{f}')
    if nouvelles: print('  + nouvelles captures sans référence : ' + ', '.join(nouvelles))
    if STRICT and changees: echecs.append('captures différentes de la référence')

asyncio.run(main())
