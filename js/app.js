// Point d'entrée : préférences, chargement des données, routage entre les vues.
import { chargerDonnees } from './data.js';
import { chargerCiblesEnLigne } from './ui/enligne.js';
import { t, setLangue, getLangue } from './i18n.js';
import { FORMULES, CALIBRATION_MAG, PHOTOMETRIE } from './calc/optics.js';
import { renderApropos } from './apropos.js';
import { h, $, remplir, stockage, state, enregistrer, configPropre, indexerEquipements, icone } from './ui/core.js';
import { vueCatalogue, vueComparer, vueConfig, majCompteur, decoderConfig } from './ui/equipement.js';
import { vueFaisabilite } from './ui/faisabilite.js';
import { vueCeSoir } from './ui/cesoir.js';
import { vueCadrage } from './ui/cadrage.js';
import { vueMateriel } from './ui/materiel.js';
import { vueSession } from './ui/session.js';
import { vueCalibration } from './ui/calibration.js';

const VUES = {
  cesoir: vueCeSoir,
  faisabilite: vueFaisabilite,
  cadrage: vueCadrage,
  config: vueConfig,
  session: vueSession,
  materiel: vueMateriel,
  calibration: vueCalibration,
  catalogue: vueCatalogue,
  comparer: vueComparer,
  apropos: (m) => renderApropos(m, { h, t, getLangue, data: state.data, FORMULES, CALIBRATION_MAG, PHOTOMETRIE }),
};

function route() {
  const [chemin, query] = location.hash.replace(/^#\/?/, '').split('?');
  const nom = VUES[chemin] ? chemin : 'cesoir';
  const params = new URLSearchParams(query || '');
  if (nom === 'config' && params.get('c')) {
    try { state.config = configPropre(decoderConfig(params.get('c'))); enregistrer(); } catch { /* lien invalide */ }
    history.replaceState(null, '', '#/config');
  }
  document.querySelectorAll('.tabs a').forEach((a) => { if (a.dataset.route === nom) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const main = $('#main');
  main.dataset.vue = nom;
  try {
    VUES[nom](main, params);
  } catch (err) {
    console.error(err);
    remplir(main, h('p', { class: 'verdict non_recommande' }, t('erreur_vue'), h('br'), String(err.message || err)));
  }
  document.title = `${t(`nav_${nom}`)} — AstroMatériel`;
  if (route.precedente && route.precedente !== nom) window.scrollTo(0, 0);
  route.precedente = nom;
}

function traduireStatique() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
}

function appliquerPreferences() {
  const theme = stockage.lire('theme', 'sombre');
  document.documentElement.dataset.theme = theme;
  $('#pref-theme').value = theme;
  const navLangue = (navigator.language || 'fr').startsWith('fr') ? 'fr' : 'en';
  const langue = stockage.lire('langue', navLangue);
  setLangue(langue);
  $('#pref-langue').value = langue;
  traduireStatique();
}

/** Bandeau « nouvelle version » : le rechargement active le service worker en attente. */
function proposerMiseAJour(sw) {
  if (document.getElementById('maj')) return;
  const bandeau = h('div', { id: 'maj', class: 'maj', role: 'status' },
    h('span', {}, t('maj_disponible')),
    h('button', { type: 'button', class: 'primary', onclick: () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      sw.postMessage('activer');
    } }, t('maj_recharger')),
    h('button', { type: 'button', class: 'link', onclick: () => bandeau.remove() }, t('maj_plus_tard')));
  document.body.append(bandeau);
}

function enregistrerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  // Pas de cache en développement local, sauf demande explicite (?sw=1).
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !location.search.includes('sw=1')) return;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // Une version « en attente » n'existe que si une version précédente contrôle déjà la page.
    const surveiller = (sw) => sw && sw.addEventListener('statechange', () => {
      if (sw.state === 'installed' && navigator.serviceWorker.controller) proposerMiseAJour(sw);
    });
    if (reg.waiting && navigator.serviceWorker.controller) proposerMiseAJour(reg.waiting);
    surveiller(reg.installing);
    reg.addEventListener('updatefound', () => surveiller(reg.installing));
  }).catch(() => { /* mode hors ligne indisponible */ });
}

async function init() {
  document.querySelectorAll('.tabs a[data-icone]').forEach((a) => a.prepend(icone(a.dataset.icone)));
  appliquerPreferences();
  $('#pref-theme').addEventListener('change', (ev) => { stockage.ecrire('theme', ev.target.value); document.documentElement.dataset.theme = ev.target.value; });
  $('#pref-langue').addEventListener('change', (ev) => { stockage.ecrire('langue', ev.target.value); setLangue(ev.target.value); traduireStatique(); route(); });
  try {
    state.data = await chargerDonnees();
  } catch (err) {
    remplir($('#main'), h('p', { class: 'verdict non_recommande' }, t('erreur_chargement'), h('br'), String(err.message || err)));
    return;
  }
  chargerCiblesEnLigne();
  indexerEquipements();
  state.comparaison = state.comparaison.filter((id) => state.index.has(id));
  majCompteur();
  window.addEventListener('hashchange', route);
  route();
  enregistrerServiceWorker();
}

init();
