# AstroMatériel

Comparateur de matériel d'astrophotographie qui répond à une question concrète :
**« Ce matériel peut-il photographier cet objet depuis mon lieu et à cette date ? »**

Application statique (HTML + JavaScript modules, sans étape de build). Tous les calculs sont faits dans le navigateur.

## Fonctionnalités

| Onglet | Contenu |
|---|---|
| **Ce soir** (accueil) | Classement des cibles pour une nuit (au choix : sélection de ~280 cibles, ~4 600 objets notables ou **catalogue complet de ~22 800 objets**), un lieu et une configuration : durée observable sans Lune gênante, frise de la nuit, meilleur moment et hauteur, remplissage du champ, intégration conseillée et nombre de nuits. Score sur 100 détaillé (durée / cadrage / accessibilité), filtres par type, durée minimale, « tient dans le champ », recherche et tri. Un clic ouvre la faisabilité au meilleur moment. **Saison** : meilleur mois de chaque objet et filtre « objets de saison » (heures de nuit noire au-dessus de 30° pour chaque mois). |
| **Cadrage** | **Vraie image du ciel** en fond (relevés DSS2, Pan-STARRS, SDSS, 2MASS, Mellinger via le service hips2fits du CDS) et **exploration interactive Aladin Lite** avec le champ du capteur et la mosaïque dessinés sur le ciel. Champ du capteur dessiné sur le ciel (projection gnomonique, nord en haut, est à gauche) avec les objets voisins (OpenNGC, orientations comprises) et les étoiles brillantes ; rotation de la caméra, mosaïque cols × rangées avec recouvrement (calcul automatique), comparaison avec une configuration sauvegardée, Lune à l'échelle, export SVG. **Simulation du rendu** : tous les paramètres modifiables (focale, diamètre, obstruction, capteur, pixels, couleur/mono, bruit de lecture, puits, rendement quantique, courant d'obscurité, binning, pose, nombre de poses, filtre, suivi, guidage, turbulence, SQM) et image simulée — pose brute ou empilement traité, vue entière ou loupe 100 % — avec échantillonnage, FWHM, traînée, fond de ciel, bruits, saturation et étirement automatique ; bilan RSB par pixel. **Planètes et Lune** en imagerie chanceuse (vidéo de milliers d'images, % gardé, accentuation, disque texturé avec phase et anneaux de Saturne). **Export** du cadrage et de la mosaïque : CSV des panneaux (import N.I.N.A. / Telescopius), script Stellarium `.ssc` (centrage, champ, marqueurs, lieu, date), coordonnées à copier. |
| **Partager une session** | Fiche de session (cible, cadrage, configuration, lieu, date, note) encodée **dans le lien** (`#/session?d=…`) : rien n'est stocké sur un serveur. Précision du lieu au choix (~1 km, ~100 m, exacte), matériel personnel inclus, partage natif du téléphone, impression, import en un clic chez le destinataire. |
| **Calibration** | Import d'une **pose brute FITS** (8/16/32 bits, flottants, cubes RVB, matrice de Bayer) lue dans le navigateur : fond de ciel, bruit, étoiles détectées (FWHM, élongation), puis **SQM réel du site**, **turbulence** et bruit de lecture apparent. Les valeurs s'appliquent à la simulation, à la faisabilité et à la classe de Bortle du lieu ; historique des mesures. |
| **Mon matériel** | Inventaire (« J'ai » dans le catalogue), équipements personnels absents du catalogue (caméra, télescope, objectif, monture), filtre « mon matériel uniquement » dans la configuration, export / import JSON de toutes les données locales. |
| **Catalogue** | **≈ 1 530 équipements** sur 9 types : 357 caméras (astro par capteur, 260 reflex et hybrides du Canon EOS 300D aux boîtiers récents), 109 télescopes, 1 005 objectifs (base Lensfun ; montures Canon EF, EF-M et RF, Nikon F et Z, Sony E et A, Pentax K, Fujifilm X, Micro 4/3, L), 39 montures (caméras, télescopes, réducteurs/correcteurs, objectifs, montures, trépieds, têtes, guidage, filtres). Recherche texte, filtres (type, marque, format de capteur, ouverture, poids, gamme de prix), fiche détaillée avec source, statut et date de vérification, lien vers le site du constructeur. |
| **Comparer** | Tableau côte à côte de 2 à 4 éléments, lignes différentes surlignées, valeur la plus favorable marquée ★, filtre « différences seulement ». |
| **Configuration** | Constructeur pas à pas (caméra → optique → réducteur → monture → trépied → tête → guidage → filtres). Vérifications automatiques : filetage / baïonnette et bagues nécessaires, tirage (backfocus) et entretoises, cercle image vs capteur, vignetage du filetage, charge vs capacité (marge 50 %), trépied et tête, échantillonnage du guidage. Sauvegarde locale et lien de partage. |
| **Faisabilité** | Cible (nom, alias, nom commun ou coordonnées), lieu, date/heure locale (bouton « Maintenant »), synthèse de la nuit (nuit noire, Lune, fenêtre utile, meilleur moment, pose optimale, intégration), fenêtre d'observation tenant compte de l'horizon local, estimation d'exposition (pose unitaire optimale, intégration pour un RSB visé, stockage), hypothèses (pose, seeing, Bortle, guidage, erreur périodique). Critères : champ, échantillonnage, cadrage, altitude / lever / culmination / coucher, obscurité du ciel, Lune (phase, séparation), pose maximale et trainée (trépied fixe NPF, suivi non guidé, rotation de champ alt-az, guidage), magnitude limite, saturation, brillance de surface, échantillonnage planétaire, sécurité solaire. Verdict *Faisable / Faisable avec précautions / Non recommandé*, avec formule, hypothèses et suggestion pour chaque critère, et courbe d'altitude de la nuit, puis **heures favorables mois par mois** sur l'année. |
| **Sources & formules** | Licences des catalogues, statuts des données, formules et paramètres de calibration, règle du verdict, mentions légales. |

**Recherche en ligne** : un objet absent du catalogue (UGC, PGC, Abell, nom courant…) se cherche dans **SIMBAD** (CDS, Strasbourg) depuis Faisabilité et Cadrage ; seul le nom saisi est envoyé, l'objet trouvé est gardé localement et inclus dans les fiches de session.

**Lieu d'observation** (partagé par toutes les vues) : liste de villes et d'observatoires, **position GPS de l'appareil** (« 📍 Ma position »), **saisie libre de coordonnées** (décimales, `45,764 ; 4,8357`, DMS `45°45'50"N 4°50'08"E`, liens Google Maps / OpenStreetMap, `geo:`), altitude, fuseau horaire IANA (avec alerte s'il ne correspond pas à la longitude), classe de Bortle, **carte interactive** (Leaflet) avec l'éclairage nocturne NASA Black Marble pour repérer la pollution lumineuse et les lieux du catalogue colorés par Bortle (clic → « Utiliser ce point »), **profil d'horizon local** en 8 directions, sites favoris.

**Météo** à la demande (Open-Meteo, sans clé) : nuages bas / moyens / hauts, température, point de rosée (risque de buée), humidité et vent pour les heures de la nuit. Rien n'est envoyé tant que l'on n'a pas cliqué ; les coordonnées sont arrondies à 0,01°.

**Hors ligne** : application web installable (manifeste + service worker) ; après une première visite, les calculs, les catalogues, la faisabilité, le classement de la nuit et le cadrage schématique fonctionnent sans réseau. Restent en ligne : la météo, les images réelles du ciel et Aladin Lite, les fonds de carte et la recherche SIMBAD. Quand une nouvelle version est publiée, un bandeau propose de recharger la page.

Accessibilité : navigation au clavier, lien d'évitement, contrastes, `aria-live` sur les résultats ; thèmes **sombre**, **vision nocturne (rouge)** et **clair** ; interface **français / anglais** ; mise en page adaptée au téléphone.

## Démarrer

```bash
npm install
```

```bash
npm start
```

puis ouvrir <http://localhost:8080>. N'importe quel serveur statique convient (les données sont chargées par `fetch`, donc l'ouverture directe du fichier `index.html` ne fonctionne pas).

## Publication sur GitHub Pages

Le workflow `.github/workflows/pages.yml` valide les données, lance les tests puis publie le site à chaque push sur `main` (ou sur la branche de développement), ou à la demande depuis l'onglet *Actions*. Activation, une seule fois :

1. *Settings → Pages → Build and deployment → Source* : choisir **GitHub Actions**.
2. Sur un dépôt **privé**, GitHub Pages nécessite un abonnement GitHub Pro, Team ou Enterprise ; sinon, rendre le dépôt public.
3. Relancer le workflow (*Actions → Publication GitHub Pages → Run workflow*). L'adresse est de la forme `https://<utilisateur>.github.io/astromateriel/`.

Seuls `index.html`, `manifest.webmanifest`, `sw.js`, `icons/`, `fonts/`, `css/`, `js/`, `data/`, `LICENSE`, `NOTICE.md` et `licences/` sont publiés. Après toute modification d'un fichier servi, lancez `npm run sw` : la liste de pré-cache et la `VERSION` de `sw.js` (une empreinte du contenu) sont régénérées, et un test échoue si elles ne sont pas à jour. Tous les chemins sont relatifs : le site fonctionne dans le sous-dossier `/astromateriel/`.

```bash
npm run check
```

valide les données (`npm run validate`) puis lance les tests (`npm test`, runner intégré de Node ≥ 20).

## Organisation

```
index.html, css/, js/
  js/calc/optics.js       champ, échantillonnage, NPF, trainée, magnitude limite, saturation (fonctions pures)
  js/calc/astro.js        éphémérides (astronomy-engine), fuseaux horaires
  js/calc/compat.js       vérifications de configuration
  js/calc/simulation.js   simulation du rendu (PSF, traînée, bruits, saturation, empilement, étirement)
  js/calc/feasibility.js  critères de faisabilité et verdict
  js/calc/planning.js     nuit échantillonnée, fenêtres d'observation, classement « Ce soir »
  js/calc/exposure.js     pose unitaire optimale, RSB, intégration totale
  js/calc/geo.js          lecture de coordonnées GPS, DMS, horizon local
  js/calc/saison.js       heures favorables par mois, meilleur mois
  js/calc/export.js       CSV de mosaïque, script Stellarium, formats sexagésimaux
  js/calc/fits.js         lecture / écriture FITS sans dépendance
  js/calc/mesure.js       mesures sur une pose réelle (fond, bruit, FWHM, élongation, SQM)
  js/ui/enligne.js        recherche d'objets en ligne (SIMBAD, CDS)
  js/ui/ciel.js           images du ciel (hips2fits, Aladin Lite)
  js/ui/*.js              vues (core, lieu, cesoir, faisabilite, cadrage, simulation, saison, session, carte, calibration, equipement, materiel, meteo)
  sw.js, manifest.webmanifest, icons/, fonts/   application installable et hors ligne, police Inter
  js/vendor/astronomy.js  astronomy-engine 2.1.19 (MIT, Don Cross)
  js/vendor/leaflet/      Leaflet 1.9.4 (BSD-2-Clause), carte du lieu
data/equipment/*.json     catalogue de matériel (un fichier par type)
data/targets/*.json       cibles : sélection (Système solaire, étoiles brillantes, Messier/NGC/IC choisis) et catalogue étendu
                          (openngc.json, nebuleuses-amas.json, etoiles-hipparcos.json : format compact champs + lignes)
scripts/build/            régénération des cibles (extract_targets.py, extract_catalogues.py), du matériel (generer_materiel.py)
                          et du service worker (maj-sw.mjs, « npm run sw »)
NOTICE.md, licences/      origine et licence de chaque composant et fichier de données
data/locations.json       lieux prédéfinis
schemas/                  schémas JSON (validés par scripts/validate-data.mjs)
tests/                    tests unitaires (cas calculés à la main)
docs/formules.md          formules, hypothèses et cas de référence
```

## Données : à lire avant de s'y fier

- **Toutes les fiches de matériel sont au statut `a_verifier`**. Les ~1 460 fiches ajoutées en lot (caméras générées depuis une table des capteurs, boîtiers, télescopes, montures, objectifs Lensfun sans poids ni filetage) sont les plus à revérifier. Les 75 fiches d'origine ont été saisies depuis les fiches techniques des constructeurs mais **n'ont pas encore été revérifiées** une à une sur les sites officiels. Plusieurs valeurs sont particulièrement à confirmer (poids des têtes de monture, cercles image corrigés, tirages requis, capacités des trépieds). L'interface les signale par un badge « À vérifier ». Voir [CONTRIBUTING.md](CONTRIBUTING.md) pour passer une fiche au statut `constructeur`, `verifie_communautaire` ou `mesure`.
- Les modèles photométriques (magnitude limite, saturation, brillance de surface) sont des **estimations simples à calibrer** sur des sessions réelles ; les constantes sont dans `js/calc/optics.js` et affichées dans l'application.
- La « gamme de prix » est indicative ; il n'y a ni prix en temps réel ni vente.

## Licences

Le code est sous licence **MIT**. Le code tiers embarqué et les données dérivées de catalogues publics gardent leur licence d'origine ; le détail fichier par fichier est dans [`NOTICE.md`](NOTICE.md), les textes dans `licences/`.

- `js/vendor/astronomy.js` : astronomy-engine, MIT © Don Cross. `js/vendor/leaflet/` : Leaflet 1.9.4, BSD-2-Clause. `fonts/` : Inter, SIL OFL 1.1.
- `data/targets/deep-sky.json` : dérivé d'OpenNGC (© Mattia Verga et contributeurs), **CC-BY-SA-4.0**.
- `data/targets/openngc.json` : OpenNGC complet (CC-BY-SA-4.0) complété de noms usuels de Stellarium ; fichier combiné sous **GPL-3.0-or-later**.
- `data/targets/nebuleuses-amas.json` : extrait du catalogue du ciel profond de Stellarium, **GPL-2.0-or-later**.
- `data/targets/etoiles-hipparcos.json` : Hipparcos (ESA) via d3-celestial, BSD-3-Clause © Olaf Frohn. `data/targets/stars.json` : Hipparcos et noms IAU-CSN via PyEphem.
- `data/equipment/objectifs-lensfun.json` : dérivé de la base Lensfun, **CC-BY-SA-3.0**.
- Fonds de carte © OpenStreetMap / CARTO ; éclairage nocturne VIIRS Black Marble, NASA EOSDIS GIBS ; images du ciel et SIMBAD : CDS, Strasbourg.
- Les marques citées appartiennent à leurs propriétaires ; aucune image n'est copiée (liens vers les constructeurs).
