// Carte interactive du lieu d'observation (Leaflet, embarqué) : fond CARTO, éclairage nocturne NASA Black Marble
// (VIIRS) pour repérer la pollution lumineuse, lieux du catalogue colorés par classe de Bortle et sites enregistrés.
// Un clic sur la carte propose d'utiliser ce point comme lieu. Les tuiles sont chargées uniquement à l'ouverture.
import { t, n } from '../i18n.js';
import { h, state } from './core.js';
import { distanceKm } from '../calc/geo.js';

const BASE = './js/vendor/leaflet/';
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png';
let chargement = null;

/** Charge Leaflet (script et feuille de style locaux) une seule fois. */
export function chargerLeaflet() {
  if (!chargement) {
    chargement = new Promise((ok, ko) => {
      if (window.L && window.L.map) { ok(window.L); return; }
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = `${BASE}leaflet.css`;
      document.head.append(css);
      const sc = document.createElement('script');
      sc.src = `${BASE}leaflet.js`;
      sc.onload = () => (window.L ? ok(window.L) : ko(new Error('Leaflet')));
      sc.onerror = () => { chargement = null; ko(new Error('Leaflet')); };
      document.head.append(sc);
    });
  }
  return chargement;
}

/** Couleur d'une classe de Bortle (1 noir → 9 blanc-orangé, comme les cartes de pollution lumineuse). */
export function couleurBortle(b) {
  return ['#1b1f2e', '#2c3a8a', '#2f6fd6', '#2fa36b', '#9bc83a', '#f2d23c', '#f29a2e', '#e2532d', '#f3e6e0'][Math.min(9, Math.max(1, Math.round(b))) - 1];
}

/**
 * Crée le composant carte. `onChoisir({ lat, lon })` est appelé quand l'utilisateur choisit un point.
 * Retourne { element, ouvrir(lieu), centrer(lieu) }.
 */
export function composantCarte(onChoisir) {
  const div = h('div', { class: 'carte-lieu' });
  const etat = h('p', { class: 'muted credit-ciel' });
  const element = h('div', { class: 'carte-zone', hidden: true }, div, etat,
    h('p', { class: 'muted legende-bortle' }, t('carte_legende'), ' ',
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((b) => h('span', { class: 'puce-bortle', style: `background:${couleurBortle(b)}`, title: `Bortle ${b}` }, String(b)))));
  let carte = null; let marqueur = null; let Lf = null;

  const theme = () => (document.documentElement.dataset.theme === 'clair' ? 'light_all' : 'dark_all');

  async function ouvrir(lieu) {
    element.hidden = false;
    if (carte) { carte.invalidateSize(); centrer(lieu); return; }
    etat.textContent = t('carte_chargement');
    try {
      Lf = await chargerLeaflet();
    } catch {
      etat.textContent = t('carte_erreur');
      return;
    }
    carte = Lf.map(div, { zoomControl: true, worldCopyJump: true }).setView([lieu.lat, lieu.lon], 8);
    const fond = Lf.tileLayer(`https://{s}.basemaps.cartocdn.com/${theme()}/{z}/{x}/{y}{r}.png`, {
      subdomains: 'abcd', maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(carte);
    const nuit = Lf.tileLayer(GIBS, {
      maxNativeZoom: 8, maxZoom: 19, opacity: 0.75,
      attribution: 'Black Marble VIIRS 2016 : <a href="https://earthdata.nasa.gov/gibs">NASA EOSDIS GIBS</a>',
    }).addTo(carte);
    let erreurs = 0;
    nuit.on('tileerror', () => { if (++erreurs === 3) etat.textContent = t('carte_tuiles_erreur'); });
    fond.on('tileerror', () => { if (++erreurs === 3) etat.textContent = t('carte_tuiles_erreur'); });
    nuit.on('load', () => { if (!erreurs) etat.textContent = t('carte_aide'); });
    // Lieux du catalogue et sites enregistrés
    const lieux = Lf.layerGroup();
    for (const p of state.data.lieux) {
      Lf.circleMarker([p.lat, p.lon], { radius: 6, weight: 1.5, color: '#000', fillColor: couleurBortle(p.bortle_defaut), fillOpacity: 0.95 })
        .bindTooltip(`${p.nom} — Bortle ${p.bortle_defaut}`).addTo(lieux);
    }
    for (const s of state.sites) {
      Lf.circleMarker([s.lat, s.lon], { radius: 7, weight: 2, color: '#d6b46e', fillColor: couleurBortle(s.bortle || 5), fillOpacity: 0.95 })
        .bindTooltip(`★ ${s.nom}${s.bortle ? ` — Bortle ${s.bortle}` : ''}`).addTo(lieux);
    }
    lieux.addTo(carte);
    Lf.control.layers({}, { [t('carte_couche_nuit')]: nuit, [t('carte_couche_lieux')]: lieux }, { collapsed: true }).addTo(carte);
    Lf.control.scale({ imperial: false }).addTo(carte);
    carte.on('click', (ev) => proposer(ev.latlng.lat, ev.latlng.lng));
    centrer(lieu);
  }

  function proposer(lat, lon) {
    const proche = state.data.lieux.map((p) => ({ p, d: distanceKm({ lat, lon }, p) })).sort((a, b) => a.d - b.d)[0];
    const contenu = h('div', { class: 'carte-popup' },
      h('strong', {}, `${n(lat, 4)}, ${n(lon, 4)}`),
      proche ? h('p', {}, t('carte_proche', { nom: proche.p.nom, km: n(proche.d, 0), b: proche.p.bortle_defaut })) : null,
      h('p', {}, h('a', { href: `https://www.lightpollutionmap.info/#zoom=11&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, target: '_blank', rel: 'noopener noreferrer' }, `${t('carte_sqm_ici')} ↗`)),
      h('button', { type: 'button', class: 'primary', onclick: () => { carte.closePopup(); onChoisir({ lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 }); } }, t('carte_utiliser')));
    Lf.popup().setLatLng([lat, lon]).setContent(contenu).openOn(carte);
  }

  function centrer(lieu) {
    if (!carte) return;
    if (marqueur) marqueur.remove();
    marqueur = Lf.circleMarker([lieu.lat, lieu.lon], { radius: 9, weight: 3, color: '#ff6b5b', fillOpacity: 0 }).bindTooltip(lieu.nom || t('lieu')).addTo(carte);
    carte.panTo([lieu.lat, lieu.lon]);
  }

  return { element, ouvrir, centrer, fermer: () => { element.hidden = true; }, estOuverte: () => !element.hidden };
}
