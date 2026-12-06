// Saisonnalité des cibles : pour chaque mois de l'année, nombre d'heures de nuit astronomique pendant
// lesquelles la cible est au-dessus de la hauteur minimale (Lune ignorée : c'est la saison, pas la nuit).
// Le Soleil est calculé une fois par mois (astronomy-engine) ; les cibles fixes par trigonométrie (rapide).
import * as A from '../vendor/astronomy.js';
import { heureLocaleVersUtc } from './astro.js';
import { hauteurAzimut, SOLEIL_NUIT, SOLEIL_NAUTIQUE } from './planning.js';
import { hauteurHorizon } from './geo.js';

export const PAS_SAISON_MIN = 15;

/** Nuits du 15 de chaque mois de `annee` : échantillons (heure sidérale locale) de nuit astronomique (Soleil sous −18°, ou −12° à défaut). */
export function nuitsAnnee(lieu, annee) {
  const obs = new A.Observer(lieu.lat, lieu.lon, lieu.altitude_m || 0);
  const nuits = [];
  for (let m = 0; m < 12; m++) {
    const dateStr = `${annee}-${String(m + 1).padStart(2, '0')}-15`;
    const debut = heureLocaleVersUtc(dateStr, '12:00', lieu.fuseau || 'UTC');
    const points = [];
    for (let k = 0; k < (24 * 60) / PAS_SAISON_MIN; k++) {
      const d = new Date(debut.getTime() + k * PAS_SAISON_MIN * 60e3);
      const time = A.MakeTime(d);
      const eq = A.Equator(A.Body.Sun, time, obs, true, true);
      points.push({ soleil: A.Horizon(time, obs, eq.ra, eq.dec, 'normal').altitude, lst: (A.SiderealTime(time) + lieu.lon / 15 + 48) % 24 });
    }
    // Sans nuit astronomique (été des hautes latitudes), on compte les heures de crépuscule nautique.
    const nautique = !points.some((x) => x.soleil < SOLEIL_NUIT);
    const seuil = nautique ? SOLEIL_NAUTIQUE : SOLEIL_NUIT;
    nuits.push({ mois: m, lst: points.filter((x) => x.soleil < seuil).map((x) => x.lst), nautique });
  }
  return { lieu, annee, nuits };
}

/** Heures utiles par mois (tableau de 12) pour une cible fixe ; null pour les corps du Système solaire. */
export function heuresParMois(cible, annee, { altitudeMin = 30, horizon = null } = {}) {
  if (cible.corps) return null;
  const lat = annee.lieu.lat;
  return annee.nuits.map((nuit) => {
    let n = 0;
    for (const lst of nuit.lst) {
      const { alt, az } = hauteurAzimut((lst - cible.ascension_droite_h) * 15, cible.declinaison_deg, lat);
      if (alt >= Math.max(altitudeMin, hauteurHorizon(horizon, az))) n++;
    }
    return (n * PAS_SAISON_MIN) / 60;
  });
}

/** Résumé : meilleur mois, mois favorables (≥ 60 % du meilleur et ≥ 1 h), cible « de saison » au mois donné. */
export function resumeSaison(heures, moisCourant) {
  if (!heures) return null;
  const max = Math.max(...heures);
  if (max < 0.25) return { max, meilleur: null, favorables: [], deSaison: false };
  const meilleur = heures.indexOf(max);
  const favorables = heures.map((h, i) => (h >= Math.max(1, 0.6 * max) ? i : -1)).filter((i) => i >= 0);
  return { max, meilleur, favorables, deSaison: moisCourant != null && favorables.includes(moisCourant) };
}
