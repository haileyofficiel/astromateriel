// Panneau « Lieu d'observation » partagé : liste de lieux, sites favoris, position GPS de l'appareil,
// saisie libre de coordonnées (décimales, DMS, liens de cartes), fuseau horaire, Bortle, horizon local.
import { t, n } from '../i18n.js';
import { h, remplir, toast, state, enregistrer, icone } from './core.js';
import { composantCarte } from './carte.js';
import { parseCoordonnees, formatDMS, listeFuseaux, fuseauValide, fuseauApproximatif, DIRECTIONS_HORIZON, distanceKm } from '../calc/geo.js';
import { BORTLE_SQM } from '../calc/optics.js';

const fuseauAppareil = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Coordonnées, fuseau, Bortle et horizon remis au propre (données importées ou reçues par lien) ; null si la position est invalide. */
export function positionPropre(s) {
  if (!s || typeof s !== 'object') return null;
  const lat = typeof s.lat === 'number' ? s.lat : NaN; const lon = typeof s.lon === 'number' ? s.lon : NaN;
  if (!(lat >= -90 && lat <= 90) || !(lon >= -180 && lon <= 180)) return null;
  const alt = typeof s.altitude_m === 'number' && Number.isFinite(s.altitude_m) ? Math.max(-500, Math.min(9000, Math.round(s.altitude_m))) : 0;
  const bortle = Number.isInteger(s.bortle) && s.bortle >= 1 && s.bortle <= 9 ? s.bortle : null;
  const horizon = Array.isArray(s.horizon) && s.horizon.length === 8 && s.horizon.every((x) => typeof x === 'number' && x >= 0 && x <= 90) ? [...s.horizon] : [0, 0, 0, 0, 0, 0, 0, 0];
  return {
    nom: typeof s.nom === 'string' && s.nom.trim() ? s.nom.trim().slice(0, 80) : t('ma_position'), lat, lon, altitude_m: alt,
    fuseau: typeof s.fuseau === 'string' && fuseauValide(s.fuseau) ? s.fuseau : fuseauApproximatif(lon), bortle, horizon,
  };
}

/** Site favori importé : identifiant et position valides, sinon null. */
export function sitePropre(s) {
  const p = positionPropre(s);
  if (!p || typeof s.id !== 'string' || !/^[\w-]{1,40}$/.test(s.id)) return null;
  return { id: s.id, ...p };
}

/** Lieu effectif, prêt pour les calculs. */
export function lieuCourant() {
  const l = state.lieu;
  let base = l;
  if (l.mode === 'liste') {
    const p = state.data.lieux.find((x) => x.id === l.id);
    if (p) base = { ...l, nom: p.nom, lat: p.lat, lon: p.lon, altitude_m: p.altitude_m, fuseau: p.fuseau, bortleDefaut: p.bortle_defaut };
  } else if (l.mode === 'site') {
    const s = state.sites.find((x) => x.id === l.id);
    if (s) base = { ...l, ...s, horizon: s.horizon || l.horizon };
  }
  const bortle = +(l.bortle ?? base.bortle ?? base.bortleDefaut ?? 5);
  return {
    nom: base.nom || t('ma_position'), lat: +base.lat, lon: +base.lon, altitude_m: +(base.altitude_m || 0),
    fuseau: fuseauValide(base.fuseau) ? base.fuseau : 'UTC', bortle, horizon: (Array.isArray(base.horizon) ? base.horizon : Array.isArray(l.horizon) ? l.horizon : []).map((x) => +x || 0),
    bortleEstime: l.bortle == null && base.bortle == null && base.bortleDefaut == null,
  };
}

function decalage(tz, date = new Date()) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(date);
    return p.find((x) => x.type === 'timeZoneName')?.value.replace('GMT', 'UTC') || '';
  } catch { return ''; }
}

function decalageHeures(tz) {
  const s = decalage(tz);
  const m = s.match(/UTC([+-])(\d+)(?::(\d+))?/);
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60);
}

/**
 * Fuseau d'une position saisie ou pointée sur la carte : celui qu'on utilisait tant qu'il reste plausible à cette
 * longitude, sinon le fuseau « nautique » de la longitude. Sans cela, des coordonnées à Sydney saisies depuis la
 * France garderaient l'heure de Paris et toutes les heures affichées seraient décalées de dix heures.
 */
// Écart toléré entre l'heure légale et l'heure « de la longitude » : l'Espagne en été est à UTC+2 pour une
// longitude qui donnerait UTC, la Chine occidentale à UTC+8 pour UTC+5. Au-delà de 3 h, le fuseau n'est plus crédible.
const ECART_FUSEAU_MAX_H = 3;
function fuseauPourPosition(lon, actuel) {
  const approx = fuseauApproximatif(lon);
  return fuseauValide(actuel) && Math.abs(decalageHeures(actuel) - decalageHeures(approx)) <= ECART_FUSEAU_MAX_H ? actuel : approx;
}

/** Construit le panneau ; `onChange` est appelé après toute modification du lieu. */
export function panneauLieu(onChange) {
  const racine = h('section', { class: 'panel lieu', 'aria-labelledby': 'lieu-titre' });
  const carte = composantCarte(({ lat, lon }) => {
    const L = lieuCourant();
    changer({ mode: 'gps', nom: t('point_carte'), lat, lon, precision_m: null, fuseau: fuseauPourPosition(lon, L.fuseau), altitude_m: L.altitude_m, bortle: null });
    toast(t('carte_lieu_choisi'));
  });
  const changer = (maj, rerender = true) => {
    Object.assign(state.lieu, maj);
    enregistrer();
    if (rerender) rendre();
    onChange();
  };

  const rendre = () => {
    const L = lieuCourant();
    const l = state.lieu;
    const perso = l.mode === 'gps';
    const valeurSelect = l.mode === 'gps' ? 'gps' : `${l.mode}:${l.id}`;

    // Sélecteur
    const select = h('select', { id: 'lieu-select', onchange: (ev) => {
      const v = ev.target.value;
      if (v === 'gps') changer({ mode: 'gps', nom: l.nom && l.mode === 'gps' ? l.nom : t('position_perso'), lat: L.lat, lon: L.lon, altitude_m: L.altitude_m, fuseau: L.fuseau, bortle: l.bortle ?? L.bortle });
      else {
        const [mode, id] = v.split(':');
        changer({ mode, id, bortle: null });
      }
    } },
    state.sites.length ? h('optgroup', { label: t('mes_sites') }, state.sites.map((s) => h('option', { value: `site:${s.id}`, selected: valeurSelect === `site:${s.id}` }, s.nom))) : null,
    h('optgroup', { label: t('villes_observatoires') }, state.data.lieux.map((p) => h('option', { value: `liste:${p.id}`, selected: valeurSelect === `liste:${p.id}` }, p.nom))),
    h('option', { value: 'gps', selected: perso }, t('position_perso')));

    // Position de l'appareil
    const btnGps = h('button', { type: 'button', class: 'primary', onclick: () => localiser(btnGps) }, icone('position'), h('span', {}, t('ma_position')));

    // Saisie libre
    const retour = h('span', { class: 'muted', 'aria-live': 'polite' });
    const saisie = h('input', { type: 'text', id: 'lieu-coord', placeholder: t('coord_ph'), autocomplete: 'off', spellcheck: 'false',
      oninput: (ev) => {
        const c = parseCoordonnees(ev.target.value);
        retour.className = c ? 's-ok' : 'muted';
        retour.textContent = ev.target.value.trim() ? (c ? `✓ ${formatDMS(c.lat, 'lat')}, ${formatDMS(c.lon, 'lon')}` : `✗ ${t('coord_non_reconnues')}`) : '';
      },
      onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); appliquerSaisie(); } } });
    const appliquerSaisie = () => {
      const c = parseCoordonnees(saisie.value);
      if (!c) { retour.className = 's-echec'; retour.textContent = `✗ ${t('coord_non_reconnues')}`; saisie.focus(); return; }
      changer({ mode: 'gps', nom: t('position_perso'), lat: c.lat, lon: c.lon, precision_m: null, fuseau: fuseauPourPosition(c.lon, l.mode === 'gps' ? l.fuseau : fuseauAppareil()) });
      toast(`${formatDMS(c.lat, 'lat')}, ${formatDMS(c.lon, 'lon')}`);
    };

    // Champs détaillés
    const num = (cle, label, attrs) => h('label', { class: 'field' }, h('span', {}, label),
      h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: l.mode === 'gps' ? l[cle] : L[cle === 'altitude_m' ? 'altitude_m' : cle], disabled: !perso, ...attrs,
        onchange: (ev) => { const v = parseFloat(ev.target.value); if (Number.isFinite(v)) changer({ [cle]: Math.min(attrs.max, Math.max(attrs.min, v)) }); else rendre(); } }));

    const fuseaux = listeFuseaux();
    const listeTz = h('datalist', { id: 'liste-fuseaux' }, fuseaux.map((z) => h('option', { value: z })));
    const tzApprox = fuseauApproximatif(L.lon);
    const ecartTz = Math.abs(decalageHeures(L.fuseau) - decalageHeures(tzApprox));
    const champTz = h('input', { type: 'text', list: 'liste-fuseaux', value: L.fuseau, disabled: !perso, spellcheck: 'false',
      onchange: (ev) => {
        if (fuseauValide(ev.target.value)) changer({ fuseau: ev.target.value });
        else { toast(t('fuseau_invalide')); ev.target.value = L.fuseau; }
      } });

    // Bortle
    const bortle = h('select', { onchange: (ev) => changer({ bortle: +ev.target.value }) },
      Object.entries(BORTLE_SQM).map(([b, sqm]) => h('option', { value: b, selected: String(L.bortle) === b }, `${b} — SQM ${n(sqm, 1)} (${t(`bortle_${b}`)})`)));

    // Horizon local
    const horizonActif = L.horizon.some((x) => x > 0);
    const horizon = h('details', { class: 'horizon', open: horizonActif ? true : null },
      h('summary', {}, `${t('horizon_local')}${horizonActif ? ` — ${t('horizon_actif')}` : ''}`),
      h('p', { class: 'muted' }, t('horizon_aide')),
      h('div', { class: 'horizon-grid' }, DIRECTIONS_HORIZON.map((d, i) => h('label', { class: 'field' }, h('span', {}, `${t(`dir_${d.cle}`)} (${d.az}°)`),
        h('input', { type: 'number', min: 0, max: 80, step: 1, inputmode: 'numeric', value: L.horizon[i] || 0,
          onchange: (ev) => {
            const hz = [...(state.lieu.horizon || [0, 0, 0, 0, 0, 0, 0, 0])];
            hz[i] = Math.max(0, Math.min(80, +ev.target.value || 0));
            if (state.lieu.mode === 'site') {
              const s = state.sites.find((x) => x.id === state.lieu.id);
              if (s) s.horizon = hz;
            }
            changer({ horizon: hz }, false);
          } })))),
      h('button', { type: 'button', class: 'link', onclick: () => {
        const zero = [0, 0, 0, 0, 0, 0, 0, 0];
        if (state.lieu.mode === 'site') { const s = state.sites.find((x) => x.id === state.lieu.id); if (s) s.horizon = zero; }
        changer({ horizon: zero });
      } }, t('horizon_reinit')));

    // Sites favoris
    const nomSite = h('input', { type: 'text', placeholder: t('nom_site'), 'aria-label': t('nom_site') });
    const sites = h('div', { class: 'row' }, nomSite,
      h('button', { type: 'button', onclick: () => {
        const nom = nomSite.value.trim() || `${t('site')} ${state.sites.length + 1}`;
        const L = lieuCourant(); // valeurs à jour (l'horizon peut avoir changé sans nouveau rendu)
        const site = { id: `s${Date.now().toString(36)}`, nom, lat: L.lat, lon: L.lon, altitude_m: L.altitude_m, fuseau: L.fuseau, bortle: L.bortle, horizon: L.horizon };
        state.sites.push(site);
        changer({ mode: 'site', id: site.id, bortle: null });
        toast(t('site_enregistre'));
      } }, icone('etoile'), t('enregistrer_site')),
      l.mode === 'site' ? h('button', { type: 'button', onclick: () => {
        state.sites = state.sites.filter((x) => x.id !== l.id);
        changer({ mode: 'gps', nom: L.nom });
      } }, t('supprimer_site')) : null);

    // Lieu de la liste le plus proche (pour une position GPS)
    let proche = null;
    if (l.mode === 'gps') {
      proche = state.data.lieux.map((p) => ({ p, d: distanceKm(L, p) })).sort((a, b) => a.d - b.d)[0];
    }

    remplir(racine,
      h('h2', { id: 'lieu-titre' }, t('lieu_observation')),
      h('div', { class: 'row' }, h('label', { class: 'field', style: 'flex:2 1 14rem' }, h('span', {}, t('lieu')), select), btnGps),
      h('div', { class: 'row' },
        h('label', { class: 'field', style: 'flex:3 1 16rem' }, h('span', {}, t('coord_gps')), saisie),
        h('button', { type: 'button', onclick: appliquerSaisie }, t('appliquer'))),
      retour,
      h('p', { class: 'lieu-resume' },
        h('strong', {}, L.nom), ' — ', `${formatDMS(L.lat, 'lat')}, ${formatDMS(L.lon, 'lon')}`,
        ` (${n(L.lat, 5)}, ${n(L.lon, 5)})`, ` — ${n(L.altitude_m, 0)} m`,
        l.precision_m ? ` — ± ${n(l.precision_m, 0)} m` : '',
        ` — ${L.fuseau} (${decalage(L.fuseau)})`, h('br'),
        h('a', { href: `https://www.openstreetmap.org/?mlat=${L.lat}&mlon=${L.lon}#map=12/${L.lat}/${L.lon}`, target: '_blank', rel: 'noopener noreferrer' }, `${t('voir_carte')} ↗`),
        ' · ',
        h('a', { href: `https://www.lightpollutionmap.info/#zoom=10&lat=${L.lat}&lon=${L.lon}`, target: '_blank', rel: 'noopener noreferrer' }, `${t('carte_pollution')} ↗`),
        proche && proche.d < 60 ? ` · ${t('proche_de', { nom: proche.p.nom, km: n(proche.d, 0) })}` : ''),
      h('button', { type: 'button', class: 'bouton-carte', 'aria-expanded': String(carte.estOuverte()), onclick: (ev) => {
        if (carte.estOuverte()) { carte.fermer(); ev.currentTarget.setAttribute('aria-expanded', 'false'); } else { carte.ouvrir(lieuCourant()); ev.currentTarget.setAttribute('aria-expanded', 'true'); }
      } }, icone('carte'), t('carte_bouton')),
      carte.element,
      perso ? h('div', { class: 'row' },
        num('lat', t('latitude'), { min: -90, max: 90 }),
        num('lon', t('longitude'), { min: -180, max: 180 }),
        num('altitude_m', t('altitude_m'), { min: -500, max: 6000, step: 1 }),
        h('label', { class: 'field', style: 'flex:2 1 14rem' }, h('span', {}, t('fuseau')), champTz),
        h('button', { type: 'button', onclick: () => changer({ fuseau: fuseauAppareil() }) }, t('fuseau_appareil')),
        listeTz) : null,
      perso && ecartTz > ECART_FUSEAU_MAX_H ? h('p', { class: 's-limite' }, t('fuseau_a_verifier', { tz: L.fuseau, approx: decalage(tzApprox) })) : null,
      h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, `${t('bortle')}${L.bortleEstime ? ` (${t('estimation')})` : ''}`), bortle)),
      horizon,
      sites,
    );
    if (carte.estOuverte()) carte.centrer(L);
  };

  const localiser = (btn) => {
    if (!('geolocation' in navigator)) { toast(t('gps_indisponible')); return; }
    if (!window.isSecureContext) { toast(t('gps_https')); return; }
    btn.disabled = true;
    btn.lastChild.textContent = t('gps_en_cours'); btn.classList.add('occupe');
    navigator.geolocation.getCurrentPosition((pos) => {
      const c = pos.coords;
      changer({
        mode: 'gps', nom: t('ma_position'), lat: Math.round(c.latitude * 1e6) / 1e6, lon: Math.round(c.longitude * 1e6) / 1e6,
        altitude_m: c.altitude != null ? Math.round(c.altitude) : (state.lieu.altitude_m || 0),
        precision_m: c.accuracy ? Math.round(c.accuracy) : null, fuseau: fuseauAppareil(),
      });
      toast(t('gps_ok', { precision: c.accuracy ? Math.round(c.accuracy) : '?' }));
    }, (err) => {
      btn.disabled = false;
      btn.lastChild.textContent = t('ma_position'); btn.classList.remove('occupe');
      toast(t({ 1: 'gps_refuse', 2: 'gps_indisponible', 3: 'gps_delai' }[err.code] || 'gps_indisponible'));
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  };

  rendre();
  return racine;
}
