// Service worker : fonctionnement hors ligne (terrain sans réseau).
//
// Toute l'application et ses données sont pré-cachées d'un bloc, puis servies depuis ce cache : une page ne
// mélange donc jamais des modules de deux versions. Une nouvelle version s'installe en arrière-plan et prend la
// main au prochain lancement, ou tout de suite si l'utilisateur accepte le rechargement proposé par la page.
// VERSION est une empreinte du contenu, écrite par scripts/build/maj-sw.mjs (un test vérifie qu'elle est à jour).
// Les requêtes vers d'autres domaines (météo, fonds de carte, relevés du ciel) ne passent pas par ce cache.
const PREFIXE = 'astromateriel-';
const VERSION = 'astromateriel-23ecbd294019';
const FICHIERS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './fonts/inter-latin-var.woff2',
  './icons/icon-192.png',
  './icons/icon-512-maskable.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './js/app.js',
  './js/apropos.js',
  './js/calc/astro.js',
  './js/calc/compat.js',
  './js/calc/export.js',
  './js/calc/exposure.js',
  './js/calc/feasibility.js',
  './js/calc/fits.js',
  './js/calc/geo.js',
  './js/calc/mesure.js',
  './js/calc/optics.js',
  './js/calc/planning.js',
  './js/calc/saison.js',
  './js/calc/simulation.js',
  './js/data.js',
  './js/i18n-vues.js',
  './js/i18n.js',
  './js/ui/cadrage.js',
  './js/ui/calibration.js',
  './js/ui/carte.js',
  './js/ui/cesoir.js',
  './js/ui/ciel.js',
  './js/ui/core.js',
  './js/ui/enligne.js',
  './js/ui/equipement.js',
  './js/ui/faisabilite.js',
  './js/ui/lieu.js',
  './js/ui/materiel.js',
  './js/ui/meteo.js',
  './js/ui/saison.js',
  './js/ui/session.js',
  './js/ui/simulation.js',
  './js/vendor/astronomy.js',
  './js/vendor/leaflet/LICENSE',
  './js/vendor/leaflet/images/layers-2x.png',
  './js/vendor/leaflet/images/layers.png',
  './js/vendor/leaflet/images/marker-icon-2x.png',
  './js/vendor/leaflet/images/marker-icon.png',
  './js/vendor/leaflet/images/marker-shadow.png',
  './js/vendor/leaflet/leaflet.css',
  './js/vendor/leaflet/leaflet.js',
  './data/equipment/cameras-catalogue.json',
  './data/equipment/cameras.json',
  './data/equipment/filtres.json',
  './data/equipment/guidage.json',
  './data/equipment/montures-catalogue.json',
  './data/equipment/montures.json',
  './data/equipment/objectifs-lensfun.json',
  './data/equipment/objectifs.json',
  './data/equipment/reducteurs.json',
  './data/equipment/telescopes-catalogue.json',
  './data/equipment/telescopes.json',
  './data/equipment/tetes.json',
  './data/equipment/trepieds.json',
  './data/locations.json',
  './data/targets/deep-sky.json',
  './data/targets/etoiles-hipparcos.json',
  './data/targets/nebuleuses-amas.json',
  './data/targets/openngc.json',
  './data/targets/solar-system.json',
  './data/targets/stars.json',
];

self.addEventListener('install', (ev) => {
  // « reload » : on ne se fie pas au cache HTTP du navigateur, qui pourrait rendre d'anciens fichiers.
  // addAll est tout ou rien : si un fichier manque, l'ancienne version reste en service, intacte.
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (ev) => {
  // Le domaine github.io est partagé avec d'autres sites : on ne supprime que nos propres anciens caches.
  ev.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k.startsWith(PREFIXE) && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// La page demande l'activation immédiate quand l'utilisateur accepte de recharger.
self.addEventListener('message', (ev) => {
  if (ev.data === 'activer') self.skipWaiting();
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  ev.respondWith(caches.open(VERSION).then(async (cache) => {
    // Ouverture de l'application (toute adresse du site) : la page d'accueil du cache.
    if (req.mode === 'navigate') return (await cache.match('./index.html')) || fetch(req);
    // Les paramètres d'adresse (?v=…) ne changent pas le fichier servi.
    return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
  }));
});
