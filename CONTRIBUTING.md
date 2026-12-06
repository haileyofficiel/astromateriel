# Contribuer aux données

Le catalogue est un ensemble de fichiers JSON versionnés : une contribution est une *pull request* qui modifie `data/equipment/<type>.json`.

## Ajouter ou corriger un équipement

1. Ajoutez une entrée dans le fichier du type concerné (`cameras.json`, `telescopes.json`, …) en suivant les entrées existantes et le schéma `schemas/equipement.schema.json`.
2. Champs obligatoires : `id` (minuscules, chiffres, tirets, unique), `type`, `marque`, `modele`, `annee` (ou `null`), `gamme_prix`, `specs`, `liens.constructeur`, `source_donnees`, `date_verification` (AAAA-MM-JJ).
3. `source_donnees.statut` :
   - `constructeur` : valeurs relues sur la fiche officielle à la date indiquée — renseignez l'URL exacte dans `reference` ;
   - `verifie_communautaire` : valeurs recoupées par un second contributeur ;
   - `mesure` : valeurs mesurées (indiquez la méthode dans `note`) ;
   - `a_verifier` : saisie initiale non revérifiée.
4. Une valeur dont la source diffère du reste de la fiche (ex. bruit de lecture mesuré) se documente dans `specs_sources` :
   ```json
   "specs_sources": { "bruit_lecture_e": { "statut": "mesure", "reference": "Analyse de darks, gain 100", "date": "2026-11-02" } }
   ```
5. Pas d'images copiées : uniquement des liens vers le site du constructeur.
6. Lancez `npm run check` : le script vérifie le schéma, l'unicité des identifiants, la cohérence focale/ouverture/rapport f/D, taille de pixel/largeur/résolution et les références des réducteurs.

## Rythme de mise à jour

Revue trimestrielle des fiches, et ajout à chaque nouvelle sortie de matériel. Lors d'une revue, mettez à jour `date_verification` même si les valeurs n'ont pas changé.

## Fichiers générés : ne pas les modifier à la main

Ces fichiers sont produits par des scripts ; une correction se fait dans le script (ou dans sa table), puis on régénère :

| Fichier | Script | Sources à fournir |
|---|---|---|
| `data/targets/deep-sky.json`, `stars.json` | `scripts/build/extract_targets.py` | base `ongc.db` du paquet `pyongc`, `ephem/stars.py` de PyEphem |
| `data/targets/openngc.json`, `nebuleuses-amas.json`, `etoiles-hipparcos.json` | `scripts/build/extract_catalogues.py` | `NGC.csv`, `addendum.csv` (OpenNGC), `catalog.txt`, `names.dat` (Stellarium), `stars.6.json`, `starnames.json` (d3-celestial) |
| `data/equipment/cameras-catalogue.json`, `telescopes-catalogue.json`, `montures-catalogue.json`, `objectifs-lensfun.json` | `scripts/build/generer_materiel.py` | dossier des fichiers XML de Lensfun |
| `sw.js` (liste de pré-cache et version) | `npm run sw` | — |

```bash
python3 -I scripts/build/extract_targets.py chemin/vers/ongc.db chemin/vers/ephem/stars.py data/targets
```

```bash
python3 -I scripts/build/extract_catalogues.py chemin/vers/sources data/targets
```

```bash
python3 -I scripts/build/generer_materiel.py chemin/vers/lensfun/data/db
```

Les noms français, les noms d'usage manquants et les dimensions corrigées des grandes nébuleuses de la sélection sont dans la table `COMPLEMENTS` de `extract_targets.py`. Les valeurs des caméras, télescopes et montures générés sont dans les tables de `generer_materiel.py`. Les fichiers saisis à la main (`cameras.json`, `telescopes.json`, `objectifs.json`…) se modifient directement.

Après toute modification d'un fichier servi (`js/`, `css/`, `data/`, `index.html`…), lancez `npm run sw` puis `npm run check`.
