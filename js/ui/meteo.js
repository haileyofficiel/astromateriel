// Prévisions météo à la demande (Open-Meteo, sans clé) : couverture nuageuse par étage, humidité,
// point de rosée, vent. Rien n'est envoyé tant que l'utilisateur n'a pas cliqué (vie privée).
import { t, n } from '../i18n.js';
import { h, remplir, icone } from './core.js';
import { utilsHeure } from './core.js';

const API = 'https://api.open-meteo.com/v1/forecast';
const VARIABLES = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'relative_humidity_2m',
  'dew_point_2m', 'temperature_2m', 'wind_speed_10m', 'wind_gusts_10m'];
const cache = new Map();

/** URL de la requête (coordonnées arrondies à 0,01° ≈ 1 km : suffisant et plus discret). */
export function urlMeteo(lat, lon) {
  const p = new URLSearchParams({
    latitude: (Math.round(lat * 100) / 100).toFixed(2), longitude: (Math.round(lon * 100) / 100).toFixed(2),
    hourly: VARIABLES.join(','), timeformat: 'unixtime', forecast_days: '7', wind_speed_unit: 'kmh', timezone: 'GMT',
  });
  return `${API}?${p}`;
}

/** Extrait les heures d'une nuit [debut, fin] d'une réponse Open-Meteo, avec indicateurs utiles. */
export function heuresNuit(json, debut, fin) {
  const hr = json && json.hourly;
  if (!hr || !Array.isArray(hr.time)) return [];
  const out = [];
  hr.time.forEach((ts, i) => {
    const t0 = ts * 1000;
    if (t0 < debut.getTime() || t0 > fin.getTime()) return;
    const temp = hr.temperature_2m[i];
    const rosee = hr.dew_point_2m[i];
    out.push({
      t: new Date(t0), nuages: hr.cloud_cover[i], bas: hr.cloud_cover_low[i], moyens: hr.cloud_cover_mid[i], hauts: hr.cloud_cover_high[i],
      humidite: hr.relative_humidity_2m[i], temp, rosee, vent: hr.wind_speed_10m[i], rafales: hr.wind_gusts_10m[i],
      risqueBuee: temp != null && rosee != null && temp - rosee < 2.5,
    });
  });
  return out;
}

/** Résumé : couverture moyenne pendant la nuit astronomique et qualification. */
export function resumeMeteo(heures) {
  if (!heures.length) return null;
  const moy = heures.reduce((s, x) => s + (x.nuages ?? 0), 0) / heures.length;
  const degagees = heures.filter((x) => x.nuages != null && x.nuages <= 20).length;
  const qualite = moy <= 20 ? 'degage' : moy <= 50 ? 'partiel' : moy <= 80 ? 'nuageux' : 'couvert';
  return { moy, degagees, qualite, buee: heures.some((x) => x.risqueBuee), ventMax: Math.max(...heures.map((x) => x.rafales ?? x.vent ?? 0)) };
}

async function charger(lat, lon) {
  const url = urlMeteo(lat, lon);
  const c = cache.get(url);
  if (c && Date.now() - c.t < 30 * 60e3) return c.json;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const json = await r.json();
  cache.set(url, { t: Date.now(), json });
  return json;
}

/** Panneau météo pour une nuit préparée (preparerNuit). */
export function panneauMeteo(lieu, nuit) {
  const corps = h('div', { 'aria-live': 'polite' });
  const u = utilsHeure(lieu.fuseau);
  const debut = nuit.nuitSombre ? nuit.nuitSombre.debut : nuit.echantillons.find((e) => e.soleil < -6)?.t;
  const fin = nuit.nuitSombre ? nuit.nuitSombre.fin : [...nuit.echantillons].reverse().find((e) => e.soleil < -6)?.t;
  const horsPortee = nuit.debut.getTime() > Date.now() + 6.5 * 86400e3 || nuit.fin.getTime() < Date.now() - 3600e3;

  const lancer = async (btn) => {
    btn.disabled = true;
    remplir(corps, h('p', { class: 'muted' }, t('meteo_chargement')));
    try {
      const json = await charger(lieu.lat, lieu.lon);
      const heures = heuresNuit(json, debut || nuit.debut, fin || nuit.fin);
      const r = resumeMeteo(heures);
      if (!r) { remplir(corps, h('p', { class: 'muted' }, t('meteo_aucune'))); return; }
      remplir(corps,
        h('p', { class: `meteo-resume q-${r.qualite}` }, h('strong', {}, t(`meteo_${r.qualite}`)), ' — ',
          t('meteo_resume', { moy: n(r.moy, 0), deg: r.degagees, total: heures.length }),
          r.buee ? [' · ', icone('goutte'), t('meteo_buee')] : null, r.ventMax >= 30 ? [' · ', icone('vent'), t('meteo_vent', { v: n(r.ventMax, 0) })] : null),
        h('div', { class: 'table-wrap' }, h('table', { class: 'meteo' },
          h('thead', {}, h('tr', {}, [t('heure'), t('meteo_nuages'), t('meteo_bas'), t('meteo_moyens'), t('meteo_hauts'), t('meteo_temp'), t('meteo_rosee'), t('meteo_humidite'), t('meteo_vent_col')]
            .map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, heures.map((x) => h('tr', {},
            h('th', { scope: 'row' }, u.h(x.t)),
            h('td', { class: `nuage n${Math.min(4, Math.floor((x.nuages ?? 0) / 20.01))}` }, `${n(x.nuages, 0)} %`),
            h('td', {}, `${n(x.bas, 0)} %`), h('td', {}, `${n(x.moyens, 0)} %`), h('td', {}, `${n(x.hauts, 0)} %`),
            h('td', {}, `${n(x.temp, 1)} °C`), h('td', { class: x.risqueBuee ? 's-limite' : null }, `${n(x.rosee, 1)} °C`, x.risqueBuee ? icone('goutte') : null),
            h('td', {}, `${n(x.humidite, 0)} %`), h('td', {}, `${n(x.vent, 0)} (${n(x.rafales, 0)}) km/h`)))))),
        h('p', { class: 'muted' }, t('meteo_source')));
    } catch (err) {
      remplir(corps, h('p', { class: 's-echec' }, t('meteo_erreur'), ' ', String(err.message || err)));
    } finally {
      btn.disabled = false;
    }
  };

  const btn = h('button', { type: 'button', onclick: () => lancer(btn), disabled: horsPortee || null }, icone('nuage'), t('meteo_charger'));
  remplir(corps, h('p', { class: 'muted' }, horsPortee ? t('meteo_hors_portee') : t('meteo_vie_privee')));
  return h('section', { class: 'panel meteo-panel' }, h('h2', {}, t('meteo_titre')), btn, corps);
}
