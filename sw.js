// Service worker : fonctionnement hors ligne (terrain sans réseau).
// Pré-cache de l'application et des données, puis « stale-while-revalidate » pour les fichiers du site.
// Les requêtes vers d'autres domaines (météo) ne sont jamais mises en cache.
const VERSION = 'astromateriel-v8';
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
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  ev.respondWith(caches.open(VERSION).then(async (cache) => {
    const enCache = await cache.match(req, { ignoreSearch: true });
    const reseau = fetch(req).then((rep) => {
      if (rep.ok) cache.put(req, rep.clone());
      return rep;
    }).catch(() => enCache || cache.match('./index.html'));
    return enCache || reseau;
  }));
});
