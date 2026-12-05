# AstroMatériel

Comparateur de matériel d'astrophotographie qui répond à une question concrète :
**« Ce matériel peut-il photographier cet objet depuis mon lieu et à cette date ? »**

Application statique (HTML + JavaScript modules, sans étape de build). Tous les calculs sont faits dans le navigateur.

## Fonctionnalités (V1)

| Onglet | Contenu |
|---|---|
| **Catalogue** | 75 équipements sur 9 types (caméras, télescopes, réducteurs/correcteurs, objectifs, montures, trépieds, têtes, guidage, filtres). Recherche texte, filtres (type, marque, format de capteur, ouverture, poids, gamme de prix), fiche détaillée avec source, statut et date de vérification, lien vers le site du constructeur. |
| **Comparer** | Tableau côte à côte de 2 à 4 éléments, lignes différentes surlignées, valeur la plus favorable marquée ★, filtre « différences seulement ». |
| **Configuration** | Constructeur pas à pas (caméra → optique → réducteur → monture → trépied → tête → guidage → filtres). Vérifications automatiques : filetage / baïonnette et bagues nécessaires, tirage (backfocus) et entretoises, cercle image vs capteur, vignetage du filetage, charge vs capacité (marge 50 %), trépied et tête, échantillonnage du guidage. Sauvegarde locale et lien de partage. |
| **Faisabilité** | Cible (nom, alias, nom commun ou coordonnées), lieu, date/heure locale, hypothèses (pose, seeing, Bortle, guidage, erreur périodique). Critères : champ, échantillonnage, cadrage, altitude / lever / culmination / coucher, obscurité du ciel, Lune (phase, séparation), pose maximale et trainée (trépied fixe NPF, suivi non guidé, rotation de champ alt-az, guidage), magnitude limite, saturation, brillance de surface, échantillonnage planétaire, sécurité solaire. Verdict *Faisable / Faisable avec précautions / Non recommandé*, avec formule, hypothèses et suggestion pour chaque critère, et courbe d'altitude de la nuit. |
| **Sources & formules** | Licences des catalogues, statuts des données, formules et paramètres de calibration, règle du verdict, mentions légales. |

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

Seuls `index.html`, `css/`, `js/`, `data/` et `LICENSE` sont publiés. Tous les chemins sont relatifs : le site fonctionne dans le sous-dossier `/astromateriel/`.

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
  js/calc/feasibility.js  critères de faisabilité et verdict
  js/vendor/astronomy.js  astronomy-engine 2.1.19 (MIT, Don Cross)
data/equipment/*.json     catalogue de matériel (un fichier par type)
data/targets/*.json       cibles : Système solaire, étoiles brillantes, Messier/NGC/IC
data/locations.json       lieux prédéfinis
schemas/                  schémas JSON (validés par scripts/validate-data.mjs)
tests/                    tests unitaires (cas calculés à la main)
docs/formules.md          formules, hypothèses et cas de référence
```

## Données : à lire avant de s'y fier

- Les **75 fiches de matériel sont au statut `a_verifier`** : elles ont été saisies depuis les fiches techniques des constructeurs mais **n'ont pas encore été revérifiées** une à une sur les sites officiels. Plusieurs valeurs sont particulièrement à confirmer (poids des têtes de monture, cercles image corrigés, tirages requis, capacités des trépieds). L'interface les signale par un badge « À vérifier ». Voir [CONTRIBUTING.md](CONTRIBUTING.md) pour passer une fiche au statut `constructeur`, `verifie_communautaire` ou `mesure`.
- Les modèles photométriques (magnitude limite, saturation, brillance de surface) sont des **estimations simples à calibrer** sur des sessions réelles ; les constantes sont dans `js/calc/optics.js` et affichées dans l'application.
- La « gamme de prix » est indicative ; il n'y a ni prix en temps réel ni vente.

## Licences

- Code : MIT.
- `js/vendor/astronomy.js` : astronomy-engine, MIT © Don Cross.
- `data/targets/deep-sky.json` : dérivé d'OpenNGC (© Mattia Verga et contributeurs), **CC-BY-SA-4.0**.
- `data/targets/stars.json` : catalogue Hipparcos (ESA 1997, CDS I/239) et noms IAU-CSN, via la compilation de PyEphem.
- Les marques citées appartiennent à leurs propriétaires ; aucune image n'est copiée (liens vers les constructeurs).
