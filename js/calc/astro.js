// Éphémérides : positions, altitude, lever/coucher, Lune, crépuscule.
// S'appuie sur astronomy-engine (MIT, Don Cross), copié dans js/vendor/.
import * as A from '../vendor/astronomy.js';
import { diametreApparent } from './optics.js';

export const RAYONS_KM = {
  Soleil: 696000, Lune: 1737.4, Mercure: 2439.7, Venus: 6051.8, Mars: 3389.5,
  Jupiter: 69911, Saturne: 58232, Uranus: 25362, Neptune: 24622,
};

/** Corps du Système solaire calculés (id de cible → corps astronomy-engine). */
export const CORPS = {
  soleil: { body: A.Body.Sun, nom: 'Soleil', type: 'soleil', rayon: RAYONS_KM.Soleil },
  lune: { body: A.Body.Moon, nom: 'Lune', type: 'lune', rayon: RAYONS_KM.Lune },
  mercure: { body: A.Body.Mercury, nom: 'Mercure', type: 'planete', rayon: RAYONS_KM.Mercure },
  venus: { body: A.Body.Venus, nom: 'Vénus', type: 'planete', rayon: RAYONS_KM.Venus },
  mars: { body: A.Body.Mars, nom: 'Mars', type: 'planete', rayon: RAYONS_KM.Mars },
  jupiter: { body: A.Body.Jupiter, nom: 'Jupiter', type: 'planete', rayon: RAYONS_KM.Jupiter },
  saturne: { body: A.Body.Saturn, nom: 'Saturne', type: 'planete', rayon: RAYONS_KM.Saturne },
  uranus: { body: A.Body.Uranus, nom: 'Uranus', type: 'planete', rayon: RAYONS_KM.Uranus },
  neptune: { body: A.Body.Neptune, nom: 'Neptune', type: 'planete', rayon: RAYONS_KM.Neptune },
};

function observer(lieu) {
  return new A.Observer(lieu.lat, lieu.lon, lieu.altitude_m || 0);
}

/** Corps astronomy-engine à utiliser pour une cible (étoile définie à la volée pour les objets fixes). */
function corpsPour(cible) {
  if (cible.corps && CORPS[cible.corps]) return CORPS[cible.corps].body;
  A.DefineStar(A.Body.Star1, ((cible.ascension_droite_h % 24) + 24) % 24, cible.declinaison_deg, 1000);
  return A.Body.Star1;
}

/** Position apparente (date) d'une cible : ascension droite (h), déclinaison (°), distance (UA). */
export function positionApparente(cible, date, lieu) {
  const body = corpsPour(cible);
  const eq = A.Equator(body, date, observer(lieu), true, true);
  return { ra: eq.ra, dec: eq.dec, distUA: eq.dist };
}

/** Altitude (°, réfraction normale incluse) et azimut (° depuis le nord vers l'est). */
export function altAz(cible, date, lieu) {
  const body = corpsPour(cible);
  const obs = observer(lieu);
  const eq = A.Equator(body, date, obs, true, true);
  const hor = A.Horizon(date, obs, eq.ra, eq.dec, 'normal');
  return { alt: hor.altitude, az: hor.azimuth, ra: eq.ra, dec: eq.dec, distUA: eq.dist };
}

/** Magnitude et diamètre apparent calculés pour les corps du Système solaire. */
export function proprietesCorps(cible, date, lieu) {
  const c = CORPS[cible.corps];
  if (!c) return null;
  const pos = positionApparente(cible, date, lieu);
  const diam = diametreApparent(c.rayon, pos.distUA);
  let magnitude = null;
  let fraction = null;
  if (c.body === A.Body.Sun) magnitude = -26.74;
  else {
    const ill = A.Illumination(c.body, date);
    magnitude = ill.mag;
    fraction = ill.phase_fraction;
  }
  return { magnitude, diametreArcsec: diam, taille_apparente_arcmin: [diam / 60, diam / 60], fraction };
}

/**
 * Lever, culmination, coucher autour de `date` (fenêtre de -12 h à +24 h), et état
 * circumpolaire / jamais visible selon la latitude.
 */
export function visibilite(cible, date, lieu) {
  const body = corpsPour(cible);
  const obs = observer(lieu);
  const pos = A.Equator(body, date, obs, true, true);
  const debut = new Date(date.getTime() - 12 * 3600e3);
  const lat = lieu.lat;
  // Seuils géométriques (sans réfraction) pour l'information « circumpolaire / jamais visible ».
  const circumpolaire = lat >= 0 ? pos.dec > 90 - lat : pos.dec < -90 - lat;
  const jamaisVisible = lat >= 0 ? pos.dec < lat - 90 : pos.dec > 90 + lat;
  // Prochain coucher, puis le lever qui le précède : cible levée → lever passé et coucher à venir ;
  // cible couchée → prochain lever et coucher suivant.
  const sansLever = jamaisVisible || circumpolaire;
  const coucher = sansLever ? null : A.SearchRiseSet(body, obs, -1, date, 2);
  const lever = sansLever ? null : A.SearchRiseSet(body, obs, +1, coucher ? new Date(coucher.date.getTime() - 24.9 * 3600e3) : debut, 2);
  const culm = A.SearchHourAngle(body, obs, 0, debut, +1);
  return {
    circumpolaire,
    jamaisVisible,
    lever: lever ? lever.date : null,
    coucher: coucher ? coucher.date : null,
    culmination: culm.time.date,
    altitudeCulmination: culm.hor.altitude,
  };
}

/** Phase lunaire : angle (0 = nouvelle, 180 = pleine), fraction éclairée, position et séparation avec une cible. */
export function lune(date, lieu, cible) {
  const obs = observer(lieu);
  const eqL = A.Equator(A.Body.Moon, date, obs, true, true);
  const horL = A.Horizon(date, obs, eqL.ra, eqL.dec, 'normal');
  const ill = A.Illumination(A.Body.Moon, date);
  const phase = A.MoonPhase(date);
  let separation = null;
  if (cible) {
    const body = corpsPour(cible);
    const eqC = A.Equator(body, date, obs, true, true);
    separation = A.AngleBetween(eqL.vec, eqC.vec);
  }
  return { phaseAngle: phase, fraction: ill.phase_fraction, alt: horL.altitude, az: horL.azimuth, separation };
}

/** Altitude du Soleil (°) et heures de crépuscule astronomique (Soleil à −18°) autour de la date. */
export function soleil(date, lieu) {
  const obs = observer(lieu);
  const eq = A.Equator(A.Body.Sun, date, obs, true, true);
  const hor = A.Horizon(date, obs, eq.ra, eq.dec, 'normal');
  return { alt: hor.altitude };
}

/** Début et fin de la nuit astronomique encadrant `date` (ou la nuit suivante si c'est le jour). */
export function nuitAstronomique(date, lieu) {
  const obs = observer(lieu);
  const debutRecherche = new Date(date.getTime() - 18 * 3600e3);
  let debut = A.SearchAltitude(A.Body.Sun, obs, -1, debutRecherche, 1.5, -18);
  let fin = debut ? A.SearchAltitude(A.Body.Sun, obs, +1, debut.date, 1.5, -18) : null;
  // Nuit déjà terminée (on est en journée) : c'est la nuit suivante qui est demandée.
  if (fin && fin.date < date) {
    debut = A.SearchAltitude(A.Body.Sun, obs, -1, date, 1.5, -18);
    fin = debut ? A.SearchAltitude(A.Body.Sun, obs, +1, debut.date, 1.5, -18) : null;
  }
  return { debut: debut ? debut.date : null, fin: fin ? fin.date : null };
}

/** Courbe d'altitude de la cible et de la Lune sur une fenêtre (pas en minutes). */
export function courbeAltitude(cible, lieu, debut, fin, pasMin = 15) {
  const points = [];
  for (let t = debut.getTime(); t <= fin.getTime(); t += pasMin * 60e3) {
    const d = new Date(t);
    points.push({ t: d, cible: altAz(cible, d, lieu).alt, lune: lune(d, lieu).alt, soleil: soleil(d, lieu).alt });
  }
  return points;
}

// ---------------------------------------------------------------------------
// Fuseaux horaires : conversion heure locale du lieu ↔ UTC via Intl (navigateur et Node).
// ---------------------------------------------------------------------------

function decalageMinutes(dateUtc, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = Object.fromEntries(fmt.formatToParts(dateUtc).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return (local - dateUtc.getTime()) / 60e3;
}

/** Convertit une date/heure civile (« 2026-08-15 », « 23:00 ») d'un fuseau IANA en Date UTC. */
export function heureLocaleVersUtc(dateStr, heureStr, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = heureStr.split(':').map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  let off = decalageMinutes(new Date(naive), timeZone);
  let utc = naive - off * 60e3;
  const off2 = decalageMinutes(new Date(utc), timeZone);
  if (off2 !== off) utc = naive - off2 * 60e3;
  return new Date(utc);
}

/** Formate une Date en heure locale du fuseau (HH:MM). */
export function formatHeure(date, timeZone, locale = 'fr-FR') {
  if (!date) return '—';
  return new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}
