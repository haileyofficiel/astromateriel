# Mentions et licences

Le code d'AstroMatériel est sous licence **MIT** (fichier `LICENSE`). Les composants et les données ci-dessous
restent sous leur licence d'origine ; les textes complets se trouvent dans le dossier `licences/` ou à l'adresse
indiquée.

## Code tiers embarqué

| Fichier | Origine | Licence |
|---|---|---|
| `js/vendor/astronomy.js` | [astronomy-engine](https://github.com/cosinekitty/astronomy) 2.1.19, © Don Cross | MIT |
| `js/vendor/leaflet/` | [Leaflet](https://leafletjs.com) 1.9.4, © Volodymyr Agafonkin, CloudMade | BSD-2-Clause (`js/vendor/leaflet/LICENSE`) |
| `fonts/inter-latin-var.woff2` | [Inter](https://rsms.me/inter/), © The Inter Project Authors | SIL Open Font License 1.1 (`fonts/OFL-Inter.txt`) |

## Données

| Fichier | Origine | Licence |
|---|---|---|
| `data/targets/deep-sky.json` | [OpenNGC](https://github.com/mattiaverga/OpenNGC), © Mattia Verga et contributeurs, extrait via pyongc 1.2.2 ; noms français, noms d'usage manquants et dimensions de quelques grandes nébuleuses complétés à la main | [CC-BY-SA-4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode.fr) |
| `data/targets/openngc.json` | OpenNGC complet (NGC, IC, addendum), complété de noms usuels repris de Stellarium | Fichier combiné diffusé sous **GPL-3.0-or-later** (`licences/GPL-3.0.txt`) : les données OpenNGC sont sous CC-BY-SA-4.0, licence que Creative Commons déclare compatible à sens unique avec la GPLv3, et les noms de Stellarium sous GPL-2.0-or-later |
| `data/targets/nebuleuses-amas.json` | Catalogue d'objets du ciel profond de [Stellarium](https://github.com/Stellarium/stellarium) 3.23 (Sharpless, Barnard, LBN, LDN, van den Bergh, RCW, Cederblad, Collinder, Melotte, Trumpler, Stock, Ruprecht, DWB, Arp, HCG, PK), © Alexander Wolf et contributeurs | GPL-2.0-or-later (`licences/GPL-2.0.txt`) |
| `data/targets/etoiles-hipparcos.json` | Catalogue Hipparcos (ESA 1997) jusqu'à la magnitude 6 et désignations, via [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn | BSD-3-Clause (texte ci-dessous) ; données Hipparcos de l'ESA |
| `data/targets/stars.json` | Catalogue Hipparcos (ESA 1997, CDS I/239), noms IAU-CSN, positions J2000 compilées par [PyEphem](https://github.com/brandon-rhodes/pyephem) 4.2.1 | Données factuelles de l'ESA diffusées par le CDS ; PyEphem est sous licence MIT |
| `data/targets/solar-system.json`, `data/locations.json` | Saisie du projet | MIT |
| `data/equipment/objectifs-lensfun.json` | Base [Lensfun](https://lensfun.github.io) (noms, focales, ouvertures, montures), © projet Lensfun et contributeurs | [CC-BY-SA-3.0](https://creativecommons.org/licenses/by-sa/3.0/legalcode) |
| autres fichiers de `data/equipment/` | Caractéristiques publiées par les constructeurs, saisies par le projet (statut `a_verifier`) | MIT |

Les fichiers de `data/targets/` et de `data/equipment/` marqués « générés » sont produits par les scripts de
`scripts/build/` à partir des sources ci-dessus ; ces scripts constituent la forme source préférée des fichiers
dérivés et sont publiés dans ce dépôt.

## Services interrogés par le navigateur (rien n'est embarqué)

| Service | Usage | Mention |
|---|---|---|
| CDS, Université de Strasbourg / CNRS : hips2fits, Aladin Lite | Images du ciel (DSS2, Pan-STARRS, SDSS, 2MASS, Mellinger) | Citer le CDS et le relevé en cas de réutilisation d'une image |
| CDS : SIMBAD, Sesame (qui interroge aussi NED et VizieR) | Recherche d'un objet par son nom | *This research has made use of the SIMBAD database, operated at CDS, Strasbourg, France.* |
| [Open-Meteo](https://open-meteo.com) | Prévisions météo de la nuit | Données sous CC-BY 4.0 |
| OpenStreetMap, CARTO | Fond de carte du lieu | © les contributeurs d'OpenStreetMap, © CARTO |
| NASA EOSDIS GIBS | Éclairage nocturne VIIRS Black Marble | NASA Earth Observatory |

## Licence BSD-3-Clause de d3-celestial

Copyright (c) 2015, Olaf Frohn. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the
   following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the
   following disclaimer in the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote
   products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE
USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Marques

Les marques et noms de produits cités appartiennent à leurs propriétaires ; leur mention est descriptive et
n'implique aucune affiliation. Aucune image de produit n'est copiée.
