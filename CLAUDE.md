# TriFlow — consignes pour Claude

TriFlow est la GMAO de Tridel (usine d'incinération, Lausanne) : pièces et stock, emplacements, équipements (repères KKS), tâches, rapports d'intervention, planning de la semaine, historique. Elle remplace CareOffice. Le README explique l'exploitation (Supabase, sauvegardes, accès) : le lire aussi.

Le demandeur est **Thomas Bonnant**, responsable informatique. Il décrit ses besoins en français, souvent depuis son téléphone, et attend des changements **faits, testés et publiés**. Répondre en français, simplement, sans jargon. Ne pas lui dire d'attendre la mise à jour du site après une publication : il le sait.

## Le mot d'ordre : « facile »
- Interface en **français**, pour des techniciens d'atelier : peu de texte, des mots simples, des actions évidentes.
- Pas de menu « Plus » : actions principales en boutons, actions secondaires en petites icônes (`toolBtn()`, avec leur nom en bulle).
- Préférer **simplifier** plutôt qu'ajouter. Pas de doublon d'accès à une même fonction. **Style minimaliste** partout (bloc « MINIMALISTE » à la fin de `css/triflow.css` : surfaces blanches, filets fins, presque pas d'ombres) sauf la barre de gauche et sa scène. **Filtres = menus** `fmenu(libellé, valeur, items)` (« Pour : Tout le monde ▾ », « Quand », « Période », « Installation », « Afficher ») dans une barre `.fbar`, plus de rangées de pastilles.
- **Typographie** (passage « unslop », décembre 2026, bloc « FINITIONS » à la fin de `css/triflow.css`) : polices Inter (texte), Manrope (grands titres), IBM Plex Mono (codes) ; graisses 400 à 600, jamais plus ; pas de MAJUSCULES espacées ; pas de « ! » ni de « Bonjour … » en titre (le titre dit la page ou la date) ; chiffres alignés (`tabular-nums`).
- **Ordinateur (≥ 1024 px)** : barre latérale à gauche (logo, menu, Aide ; en bas, l'usine Tridel + météo sans cadre ; sa couleur suit la journée : `sideTint()`, claire le jour, bleu nuit le soir), contenu sur toute la largeur, grand titre — bloc « DISPOSITION APPLE » à la fin de `css/triflow.css`. Tablette (761-1023 px) : bandeau vert en haut.
- Toujours penser **ordinateur et téléphone**. Téléphone (≤ 760 px) = style appli : pas de bandeau, barre du bas « Ma journée · Travaux · [Scanner] · Pièces · Planning » (Options et Aide : pastille du compte en haut à droite de Ma journée), accueil `.mhome` (dans `VIEWS.accueil`), pas d'impression.
- Rien n'est supprimé par défaut : on **archive** (champ `arch`). La suppression définitive est réservée aux **cadres** (`canDel()`).

## Où est le code
Pas d'outil de compilation : `index.html` (squelette) charge `css/triflow.css` puis les scripts `js/` **dans l'ordre**. Ce sont des scripts classiques qui partagent les mêmes variables globales. GitHub Pages publie le site à chaque commit sur `main`.

| Fichier | Contenu |
|---|---|
| `css/triflow.css` | Tous les styles. Couleurs dans `:root` et `prefers-color-scheme: dark`. Règles téléphone : `@media (max-width:760px)` (plusieurs blocs). |
| `logo.svg` | Logo TriFlow : tuile blanche, « Tf » vert Tridel, ruban des cinq couleurs du logo Tridel. Les icônes PNG en sont tirées par `python3 outils/logo.py` ; après un changement, mettre un nouveau `?v=` sur les icônes (index.html, manifest.json). |
| `sw.js` | Fonctionnement sans réseau (garde le site sur l'appareil). Ne jamais y mettre en cache la base Supabase. |
| `js/qrcode.js` | Bibliothèque QR (ne pas modifier). |
| `js/1-base.js` | Outils, **`morph()`** (mise à jour ciblée du HTML, utilisée par `render`), `ICONS`, `menu()`, migrations des données (`migrate`, drapeaux `d.meta.xxxV`). |
| `js/2-cloud.js` | `COLS`, `CLOUD` : Supabase (chargement + cache IndexedDB, `push`, temps réel). Hors ligne : les modifications non envoyées sont gardées (`pendKey`) et partent au retour du réseau (`goOffline`, événement `online`). |
| `js/3-coeur.js` | Journal « qui a fait quoi » (`jDescribe`, `JRN`, `jCtx`), connexion, **`tx()`**, identité et droits (`personFromEmail`, `canDel`, `meId`), aide, archives, stock (`addStock`), numéros (`nextNum`), `dueInfo`, état **`S`**, `render`/`fillList`/`fillDetail`. |
| `js/4-accueil-pieces.js` | `VIEWS`, pages Accueil et Pièces (fiche épurée `.pv-*` : nom, code, « Modifier », quantité + « Mouvement », emplacements, équipements, fiche, photos), doublons, emplacements. La fenêtre « Modifier » (`pieceDialog`, 8-fenetres) réunit nom, code article + unité (champ libre avec liste `pe-unites`), équipements (recherche + puces), fabricants ; repliés en bas : fournisseur, notes et **ancien code AIC** (discret : seulement pour d'anciennes pièces). |
| `js/5-travaux-installation.js` | Page Travaux : vues `taches` (onglet À faire) et `interventions` (En cours / Fait), en-tête commun `travauxShell` + `wtabs` ; « C’est fait » = `doTache` (ouvre toujours le rapport) ; lignes en cartes avec barre de couleur selon l'urgence (`tr.trow.tk-retard|semaine|asap|run`) ; au téléphone : recherche + bouton rond « + », menus de filtre sur une ligne qui défile ; filtre « Par installation » (`S.wsys`, `sysPickDialog`, arborescence KKS par `sysEff`) ; recherche mise en mémoire (`srchText`, `qWords`, plusieurs mots) ; `newTacheDialog`, `tacheDialog`. Installation (KKS). |
| `js/6-planning-options.js` | Planning (`PCODE`, `DISPO`, grille, panneau « À planifier », `planInline`, `planSheetHTML` = feuille A3), emplacements (`locDialog`), accès (`accessDialog`), pages Options (`OPT.xxx`, rangées par groupes dans `OPT_GROUPS` ; Administration = cadres). |
| `js/7-recherche-scan.js` | Recherche globale, scan QR. |
| `js/8-fenetres.js` | `quickMove()` (sortie / entrée rapide, liée à un rapport), photos (`photoUpload`, `photoStrip`, seau Supabase « photos »), `dialog()` (fenêtres : `onSave` peut être `async`, une `Error` s'affiche dans la fenêtre, `info:true` = sans Annuler), fenêtres pièce/mouvement/emplacements, imports, étiquettes, impression, `combo()`. |
| `js/9-rapports-exports.js` | Fenêtre rapport (`interventionDialog`), KKS, personnes, synchronisation du personnel, exports Excel. |
| `js/10-evenements.js` | **`ACT`** (toutes les actions : `data-act="nom"` appelle `ACT.nom(dataset, element)`), événements, démarrage. |
| `js/hairline.js` + `js/11-etagere.js` | Moteur de dessin **Hairline** (Lucas Marques, MIT, `js/hairline-LICENCE.txt` : ne pas modifier) et la figure **Étagère**. Codes Tridel « C45A » = rangée C, étagère 40, étage 5, caisse A (`etgParse` sur le chemin mis bout à bout). Une **rangée** = ses étagères côte à côte ; une étagère = 2 caisses de large, chaque étage 2 caisses de haut. Ce qui est dessiné dépend du nombre d'emplacements de l'étage (`etgLayout`) : 0 rien, 1 = palette à l'étage du bas sinon pièces en vrac, 2 côte à côte, 3 = deux empilées + une à côté plus haut, 4 = 2 × 2. Page Emplacements : liste de gauche dessinée avec les mêmes règles (`etgListHTML`), dessin à droite quand rien n'est choisi (`etagereHTML`, ‹ › rangées = `ACT.etg`, clic sur une étagère de la liste = `etg-show`, `S.etg`). Survol = code + pièces, clic = ouvre. **Animations** : recherche dans Emplacements = les caisses trouvées sortent avec un repère pointillé (`etgMatch`, `data-focus`, `h.focus`) ; stock d'un emplacement changé = sa caisse sort un instant avec « +3 rangés » (`hlUpdate`, `h.show`) ; fiche pièce = sa rangée, sa caisse sortie (`etgPieceHTML`) ; sur ordinateur, la fiche pièce suit la recherche (1er résultat). `fillDetail` ne redessine pas `[data-hairline]` et appelle `hlMount()`. |

**Après toute modification d'un fichier `css/` ou `js/`**, changer le numéro `?v=` (date-heure, ex. `?v=202611052215`) sur **toutes** les balises de `index.html`, pour que les navigateurs prennent la nouvelle version.

## Économiser (important : l'abonnement a des limites)
- **Ne jamais lire un fichier en entier sans raison.** Chercher d'abord (Grep sur un nom de fonction ou un texte affiché), puis lire seulement les lignes utiles.
- Ne pas relire un fichier qu'on vient de modifier.
- Tests : `python3 outils/tests/test.py` sans captures pour un petit changement ; `--captures` et regarder **une ou deux** captures seulement quand l'affichage change.
- Réponses courtes : ce qui a changé et où le voir.

### Règles d'écriture
- **Toute modification de données passe par `tx(() => { … })`** (enregistre, met à jour l'historique, permet « Annuler »). Puis `render()` ou `fillList()` / `fillDetail()`.
- Échapper tout texte affiché avec `esc()`. Dates : `todayISO()`, `isoAdd()`, `fmtD()`, `fmtDT()`, `daysTo()`. Recherche sans accents : `norm()`.
- Fiches vivantes : `live(x)` (non archivées). Personnes : `getPers`, `persName`, `meId()` (moi), `personFromEmail()`.
- Messages : `toast(texte, 'bad'?, true /* bouton Annuler */)`.
- Icônes : `icon('nom')` (liste dans `const ICONS`).
- **Réglages personnels = attachés au compte, jamais à l'appareil** : `pref('nom', défaut)` pour lire, `setPref('nom', valeur)` pour écrire (rangés dans `reglages.comptes[e-mail]`, donc identiques sur tous les appareils de la personne), et une ligne dans `PREFS` pour qu'ils apparaissent dans le tableau *Options › Mon compte › Mes réglages*. `localStorage` seulement comme copie de secours (hors ligne, avant la connexion).

## Skills de design (dans `.claude/skills/`)
- **impeccable** (Paul Bakaus, Apache 2.0) : concevoir, auditer, peaufiner l'interface. Lancer d'abord `.claude/skills/impeccable/scripts/impeccable context --target index.html`. TriFlow est en mode **Operate** (outil de travail : lisibilité et précision avant l'effet). Contexte produit dans `PRODUCT.md`, choix visuels dans `DESIGN.md`. Après une modification d'affichage : `impeccable detect --json css/triflow.css js/<fichier>.js`.
- **emil-design-eng** (Emil Kowalski, MIT) : finitions (retour au clic, animations courtes, états de survol et de focus).
- **gmao-tridel** (écrite pour TriFlow) : le métier de la maintenance — correspondances avec une GMAO classique (SAP PM), règles de Tridel, indicateurs, idées. **À lire avant toute fonction liée aux équipements, travaux, rapports, préventif, stock ou indicateurs.**
- **taste-skill** (Leonxlnx, MIT ; seuls `SKILL.md` et `references/` sont copiés) : goût visuel « anti-générique ». Il vise les sites vitrines : n'en prendre que ce qui sert un outil de travail (`references/system.md` : interface neutre, un seul accent = le vert Tridel #0C6E3E ; jaune, orange, rouge du logo Tridel seulement en touches (ruban, alertes), noir doux, titres en minuscules sans capitales espacées, texte lisible, un seul bouton plein par vue ; `references/motion.md` : survol et appui). Ignorer photos, scènes, « une section par écran ». Le thème Tridel est le bloc « THÈME TRIDEL » vers la fin de `css/triflow.css`, complété par le thème « CHALEUREUX » (fond papier, grands arrondis, titres Manrope, boutons ronds) choisi en novembre 2026.
- **apple-design** (github.com/dickwu/apple-design-skill) : revue d'interface d'après les règles d'Apple (HIG). **Pas copié dans ce dépôt public** : le texte des règles appartient à Apple. Le cloner dans un dossier temporaire pour s'en servir. Retenu pour TriFlow : barre latérale sur ordinateur, marque Tridel en un seul endroit, vert réservé aux actions, cibles de 44 px au téléphone, contraste 4,5:1.
- Ne pas les modifier : pour les mettre à jour, recopier depuis github.com/pbakaus/impeccable github.com/emilkowalski/skills et github.com/Leonxlnx/taste-skill.

## Données (Supabase, une seule table `docs`)
Chaque fiche = `(collection, id, data jsonb, rev)`. Collections : `pieces`, `salles`, `lieux`, `kks`, `taches`, `interventions`, `mouvements`, `histo` (stock repris de CareOffice), `personnes`, `plan`, `journal` (non chargé au démarrage), `config` (id `main` : `listes`, `reglages`).
- **Tâches** (appelées « travaux » dans l’interface) : un seul genre de travail à l'écran (plus de « petit / grand ») ; en données `kind:'petit'` (une fois, date facultative, urgence) ou récurrente (`freq`, `prochaine`). **Chaque travail fait = un rapport** : « C'est fait » ouvre toujours le rapport (`doTache`), tout le monde peut le remplir et le terminer. Anciennes données : `faits` (fait sans rapport) restent affichés dans « Fait ». `assign` : `{type:'groupe'|'personne'|'four', v}` (`four` = entreprise, nom pris dans `listes.fournisseurs` ; un rapport créé depuis ce travail met l'entreprise dans ses intervenants, onglet Entreprises).
- **Historique du stock CareOffice** : collection `histo` `{id: pieceId, l:[{d, q, t, lieu, n (sans signe), w, no (n° d'écriture)}]}`, importée par `importHistoDialog` (plus de bouton depuis le retrait des imports CareOffice ; à rebrancher pour un cadre si de nouveaux fichiers arrivent ; Excel/CSV du « Journal des écritures » ou JSON brut ; CareOffice note les entrées en négatif).
- **Révision / arrêt** : retirés en décembre 2026 (les travaux de l'ancienne révision ont été archivés par la migration `noRevV`, champ `archNote`).
- **Pas de nature** : plus de catégorie de pièce, plus de type ni de cause dans les rapports (anciennes valeurs gardées en données, plus affichées).
- **Pièces** : `ref` = le **code article** (jamais appelé « ID » à l'écran). **Plus de stock minimum, de catégorie ni de liste « À commander »** : effacés de la base par la migration `noMinV` (champs `stockMin`, `categorie`, liste `categories`) et masqués des anciennes lignes d'historique (`jNoMin`). Ne pas les réintroduire. Plus d'état « à zéro » non plus : on affiche seulement la quantité. Plusieurs fabricants : `fabricant`/`refFab` + `fabs:[{m, r}]`. **Code AIC** : champ `aic` (texte, plusieurs codes séparés par des virgules), extrait des notes CareOffice et de la fin des désignations par la migration `aicV` ; pièces rassemblées par code AIC (en cliquant le code dans la fiche — le filtre n'apparaît dans la barre Pièces que lorsqu'un code est choisi —, `aicDialog`, `S.paic`, `aicIndex` : code → pièces + équipement KKS du même `aic`, comparaison sans espaces `aicNorm`). Migration `aic2V` : codes écrits explicitement (« AIC … », ligne « Code AIC : … »). Onglet **Codes AIC** à côté d'Installation (`VIEWS.aic`, `instTabs`) : chaque code avec son équipement, ses pièces et ses rapports (`aicAll`, `aicReports` : rapports de l'équipement du code + codes AIC connus cités dans le texte). Format exact du code AIC non confirmé (pas dans les directives KKS) : demander des exemples à Thomas si besoin. Notes CareOffice affichées regroupées (Caractéristiques = Attributs, Utilisation = Application, Repère, Autre nom, Remarques, Autres fournisseurs). Rapport : pièces prises au magasin par une grande recherche (`.pl-find`, résultats avec le stock), quantité − / +, retirées du stock à l'enregistrement. Listes de choix (`combo()`) mises en mémoire : rapides même avec 20 000 repères KKS. Mouvements : pas de motif libre ; une sortie peut être liée à un rapport, une entrée peut être un retour d'un rapport (jamais plus que ce qu'il a pris : `linkPieceToReport`).
- **Rapports** : deux états à l'écran (« C'est terminé » / « Pas fini » ; « Pas commencé » seulement pour un ancien rapport). Numéro `R26-017` (`nextNum`, `renumberInts`) ; `co` = ancien numéro CareOffice. Thomas va fournir les vrais numéros CareOffice : à l'import, les mettre dans `num` et poser `reglages.numSuite = {pre, w, n}` (préfixe, nombre de chiffres, dernier numéro) : `nextNum` continue alors leur suite.
- **Personnes et présences** : viennent du Planning Tridel (`PLANNING_URL`, fichier `planning-AAAA.json`, champs `nom`, `categorie`, `planning{date: code}`). Codes dans `PCODE`. Disponible au planning = `DISPO` (R, PIQ, EN, PI, CA) ; congés = `CONGE`.
- **Niveaux d'utilisateur** : `niveau()` = 0 technicien, 1 responsable d'un groupe (`reglages.resp`, Options › Rôles), 2 cadre (`canDel()`, table `tf_cadres`). Les groupes d'Options ont un niveau minimum (`OPT_GROUPS`, 3e élément) : technicien = Moi + L'usine ; responsable + L'équipe ; cadre + Réglages et Administration. Penser à ce niveau pour toute nouvelle fonction d'administration.
- **Planning** : **météo de Lausanne de la semaine affichée** (Open-Meteo, 16 jours, `loadPrev`/`PREV`, gardée 3 h ; `planWxBand` : une ligne discrète lundi-vendredi — jour, icône `wxIcon`, max/min, % de pluie ; **aucun avis « idéal »**, le responsable choisit ; au téléphone, seulement dans les boutons de jours). Pas de pastille d'initiales devant les noms. Écrit pour une personne devenue indisponible (congé, rotation… : `planClash`) → case **hachurée en jaune** (`.pc.pclash`) + bandeau en haut. Lignes de métier fines sur ordinateur. S'ouvre sur la semaine suivante (`planWeek()`), une case = une personne × un jour ; un seul texte par case ; tâches glissées ou « cliquer puis cliquer la case » ; **poignée de recopie** (`.pfill`, comme Excel) : tirée sur la ligne = étire sur les jours, sur une autre personne = copie pour elle (`planCopyTo`, `planSpan`) ; la fenêtre d'une case propose aussi « Aussi ces jours » et « Aussi pour » (+ « Autre personne… »).

Scripts SQL (à lancer à la main dans Supabase, jamais depuis le site) : `outils/supabase.sql` (table et droits de base), `outils/droits.sql` (suppression réservée aux cadres, journal protégé), `outils/photos.sql`, `outils/acces.sql` (accès réservé aux adresses @tridelsa.ch confirmées ou à la table `tf_exceptions` ; cadres = table `tf_cadres`, lue par `is_cadre()` → `CLOUD.cadre` → `canDel()`). Fonction Supabase : `outils/supabase-fonction/creer-utilisateur.ts`.

## Interdits
- **Le dépôt est public** : jamais de données réelles (pièces, rapports, personnes, planning, exports CareOffice), jamais de clé `service_role` ni de mot de passe. La clé présente dans `index.html` est la clé publique : c'est normal.
- CareOffice : uniquement en **lecture**, jamais de modification.
- Ne pas modifier la base de production depuis un test.

## Tester avant de publier
```
pip install playwright && playwright install chromium   # une fois
python3 outils/tests/test.py --captures
```
Le test ouvre `index.html` dans un vrai navigateur avec une **fausse base** (`outils/tests/supabase-factice.js`, mot de passe `secret`) et un **faux planning** (personnes inventées), crée quelques fiches, fait le tour des pages (ordinateur et téléphone) et vérifie les parcours principaux. Il échoue à la moindre erreur JavaScript. Les captures vont dans `outils/tests/captures/` (non versionné) : **les regarder** quand on touche à l'affichage. Ajouter une vérification au test quand on ajoute une fonction.

Comparaison visuelle : avec `--captures`, chaque capture est comparée à `outils/tests/reference/` (date figée au 4.11.2026 09:30) ; les différences sont listées et dessinées en rouge dans `captures/diff-*.png`. Après un changement d'affichage **voulu**, mettre la référence à jour : `python3 outils/tests/test.py --reference` (et la publier). `--strict` fait échouer le test si une capture a changé.

Mise en forme du code : `node /opt/node22/lib/node_modules/prettier/bin/prettier.cjs --write js/<fichier>.js` (réglages dans `.prettierrc.json`).

Vérification rapide de syntaxe : `node --check js/<fichier>.js`.

## Publier
Commit sur `main` avec un message en français qui dit ce qui change pour l'utilisateur, puis `git push`. Ensuite, résumer à Thomas en quelques lignes ce qui a changé et où le voir.

## Reste à faire côté Thomas (ne pas refaire, rappeler si utile)
- Accès réservé à @tridelsa.ch (README §2) : inscription fermée et scripts SQL lancés (novembre 2026). Reste : installer `creer-utilisateur`, SMTP, URL du site, modèles d'e-mails, puis rouvrir l'inscription.
- Vérifier la région du projet Supabase (idéalement Zurich).
- Idées en attente : lien Microsoft To Do / Teams (rappels), droits par rôle.
