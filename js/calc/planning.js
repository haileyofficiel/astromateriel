// Planification d'une nuit : échantillonnage rapide (pas de 5 min) du Soleil, de la Lune et des cibles,
// fenêtres d'observation, et classement de toutes les cibles du catalogue pour une configuration.
import * as A from '../vendor/astronomy.js';
import { positionApparente, heureLocaleVersUtc, CORPS, altAz, proprietesCorps } from './astro.js';
import { hauteurHorizon } from './geo.js';
import { optiqueEffective } from './compat.js';
import * as O from './optics.js';
import { estimerExposition } from './exposure.js';

const RAD = Math.PI / 180;

export const OPTIONS_NUIT = {
  pasMin: 5,
  altitudeMin: 30,       // hauteur minimale utile (°)
  soleilMax: -18,        // nuit astronomique pour le ciel profond
  soleilMaxBrillant: -6, // planètes et Lune : crépuscule civil suffit
  horizon: null,         // profil d'horizon local (8 valeurs, °)
};

export const SOLEIL_NUIT = -18;     // nuit astronomique
export const SOLEIL_NAUTIQUE = -12; // repli quand le Soleil ne descend pas sous −18°
export const ALTITUDE_MIN_BRILLANT = 20;

/** Réfraction atmosphérique (°) pour une hauteur vraie h (°), formule de Sæmundsson. */
export function refraction(hDeg) {
  if (hDeg < -1.5) return 0;
  return 1.02 / Math.tan((hDeg + 10.3 / (hDeg + 5.11)) * RAD) / 60;
}

/** Hauteur et azimut (°) à partir de l'angle horaire H, de la déclinaison et de la latitude (° partout). */
export function hauteurAzimut(Hdeg, decDeg, latDeg) {
  const H = Hdeg * RAD; const d = decDeg * RAD; const p = latDeg * RAD;
  const sinh = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
  const h = Math.asin(Math.max(-1, Math.min(1, sinh))) / RAD;
  const az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.cos(H) * Math.sin(p)) / RAD;
  return { alt: h + refraction(h), az: (az + 360) % 360 };
}

/** Séparation angulaire (°) entre deux positions (RA en heures, Dec en degrés). */
export function separation(ra1, dec1, ra2, dec2) {
  const c = Math.sin(dec1 * RAD) * Math.sin(dec2 * RAD) + Math.cos(dec1 * RAD) * Math.cos(dec2 * RAD) * Math.cos((ra1 - ra2) * 15 * RAD);
  return Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
}

/**
 * Prépare la nuit « du date au lendemain » : de midi à midi (heure locale du lieu), échantillonnée tous les `pasMin`.
 * Chaque échantillon contient l'heure sidérale locale, la hauteur du Soleil et la position de la Lune.
 */
export function preparerNuit(lieu, dateStr, opts = {}) {
  const o = { ...OPTIONS_NUIT, ...opts };
  const debut = heureLocaleVersUtc(dateStr, '12:00', lieu.fuseau);
  const fin = new Date(debut.getTime() + 24 * 3600e3);
  const obs = new A.Observer(lieu.lat, lieu.lon, lieu.altitude_m || 0);
  const echantillons = [];
  for (let t = debut.getTime(); t <= fin.getTime(); t += o.pasMin * 60e3) {
    const d = new Date(t);
    const time = A.MakeTime(d);
    const lst = (A.SiderealTime(time) + lieu.lon / 15 + 48) % 24;
    const eqS = A.Equator(A.Body.Sun, time, obs, true, true);
    const soleil = A.Horizon(time, obs, eqS.ra, eqS.dec, 'normal').altitude;
    const eqL = A.Equator(A.Body.Moon, time, obs, true, true);
    const lune = A.Horizon(time, obs, eqL.ra, eqL.dec, 'normal').altitude;
    echantillons.push({ t: d, lst, soleil, lune: { alt: lune, ra: eqL.ra, dec: eqL.dec } });
  }
  const milieu = new Date((debut.getTime() + fin.getTime()) / 2);
  const ill = A.Illumination(A.Body.Moon, milieu);
  // Nuit astronomique : premier et dernier échantillon sous −18°. Aux hautes latitudes en été, le Soleil ne descend
  // pas aussi bas : on retient alors le crépuscule nautique (−12°), ciel imparfait mais exploitable.
  const periode = (seuil) => {
    const sombres = echantillons.filter((e) => e.soleil < seuil);
    return sombres.length ? { debut: sombres[0].t, fin: sombres[sombres.length - 1].t, heures: (sombres.length * o.pasMin) / 60, seuil } : null;
  };
  const nuitAstro = periode(SOLEIL_NUIT);
  const nuitSombre = nuitAstro || periode(SOLEIL_NAUTIQUE);
  return {
    lieu, dateStr, debut, fin, milieu, pasMin: o.pasMin, echantillons,
    luneFraction: ill.phase_fraction, lunePhase: A.MoonPhase(milieu),
    nuitAstro, nuitSombre, seuilSoleil: nuitSombre ? nuitSombre.seuil : SOLEIL_NUIT,
  };
}

/** La Lune gêne-t-elle à cet instant ? (mêmes règles que le critère « Lune » de la faisabilité) */
export function luneGenante(e, sep, fraction, bandeEtroite) {
  if (e.lune.alt <= 0) return false;
  if (sep < 30 && fraction > 0.25) return true;
  return fraction > 0.5 && !bandeEtroite;
}

/**
 * Fenêtre d'observation d'une cible pendant la nuit préparée :
 * instants où le ciel est assez sombre ET la cible au-dessus de max(altitudeMin, horizon local).
 */
export function fenetreObservation(cible, nuit, opts = {}) {
  const o = { ...OPTIONS_NUIT, ...opts };
  const lieu = nuit.lieu;
  const typeCible = cible.corps ? CORPS[cible.corps].type : cible.type;
  const brillant = ['planete', 'lune', 'soleil'].includes(typeCible);
  // Planètes, Lune et Soleil restent bas sur l'écliptique : on accepte 20° pour eux (poses courtes, peu sensibles au fond de ciel).
  const altitudeMin = brillant ? Math.min(o.altitudeMin, ALTITUDE_MIN_BRILLANT) : o.altitudeMin;
  const soleilMax = typeCible === 'soleil' ? 90 : brillant ? o.soleilMaxBrillant : Math.max(o.soleilMax, nuit.seuilSoleil ?? o.soleilMax);
  let pos = null;
  if (!cible.corps) pos = positionApparente(cible, nuit.milieu, lieu);
  const points = [];
  for (const e of nuit.echantillons) {
    let alt; let az; let ra; let dec;
    if (pos) {
      ({ alt, az } = hauteurAzimut((e.lst - pos.ra) * 15, pos.dec, lieu.lat));
      ra = pos.ra; dec = pos.dec;
    } else {
      ({ alt, az, ra, dec } = altAz(cible, e.t, lieu));
    }
    const sep = separation(ra, dec, e.lune.ra, e.lune.dec);
    const horizon = Math.max(altitudeMin, hauteurHorizon(o.horizon, az));
    const sombre = typeCible === 'soleil' ? alt > 0 : e.soleil < soleilMax;
    const utile = sombre && alt >= horizon;
    const lune = !brillant && luneGenante(e, sep, nuit.luneFraction, o.bandeEtroite);
    points.push({ t: e.t, alt, az, sep, utile, sansLune: utile && !lune, masque: alt > 0 && alt < hauteurHorizon(o.horizon, az) });
  }
  const intervalles = (cle) => {
    const out = [];
    let d = null;
    points.forEach((p, i) => {
      if (p[cle] && d === null) d = p.t;
      if ((!p[cle] || i === points.length - 1) && d !== null) {
        out.push({ debut: d, fin: p[cle] ? p.t : points[i - 1].t });
        d = null;
      }
    });
    return out;
  };
  const utiles = points.filter((p) => p.utile);
  const meilleur = utiles.reduce((m, p) => (!m || p.alt > m.alt ? p : m), null);
  return {
    points,
    intervalles: intervalles('utile'),
    intervallesSansLune: intervalles('sansLune'),
    heures: (utiles.length * nuit.pasMin) / 60,
    heuresSansLune: (points.filter((p) => p.sansLune).length * nuit.pasMin) / 60,
    altMax: meilleur ? meilleur.alt : Math.max(...points.map((p) => p.alt)),
    meilleurInstant: meilleur ? meilleur.t : null,
    sepLuneMin: utiles.length ? Math.min(...utiles.map((p) => p.sep)) : null,
    altitudeMin, seuilSoleil: soleilMax,
  };
}

const TYPES_ETENDUS = ['galaxie', 'nebuleuse', 'amas_ouvert', 'amas_globulaire'];

/**
 * Classe les cibles pour une configuration et une nuit. Le score (0–100) est la somme de :
 *  - durée utile sans Lune gênante (50 pts pour ≥ 4 h, proportionnel en dessous),
 *  - cadrage (25 pts si la cible occupe 15–80 % du champ, dégressif au-delà),
 *  - accessibilité (25 pts selon l'écart brillance de surface − fond de ciel, ou la marge en magnitude).
 * Les composantes sont renvoyées pour être affichées.
 */
export function planifierNuit({ cibles, config, nuit, options = {} }) {
  const opt = config && config.camera ? optiqueEffective(config) : null;
  const cam = config ? config.camera : null;
  const sqm = options.sqm ?? O.BORTLE_SQM[Math.min(9, Math.max(1, Math.round(+options.bortle) || 5))];
  const filtres = (config && config.filtres) || [];
  const bandeEtroite = filtres.some((f) => ['bande_etroite', 'dual_band'].includes(f.specs.type_filtre));
  let fov = null;
  if (opt && cam) fov = { l: O.fovDeg(cam.specs.capteur.largeur_mm, opt.focale), h: O.fovDeg(cam.specs.capteur.hauteur_mm, opt.focale) };
  const out = [];
  for (const c of cibles) {
    if (c.corps === 'soleil') continue;
    const typeCible = c.corps ? CORPS[c.corps].type : c.type;
    const f = fenetreObservation(c, nuit, { ...options, bandeEtroite });
    let taille = c.taille_apparente_arcmin;
    let magnitude = c.magnitude;
    if (c.corps) {
      const p = proprietesCorps(c, f.meilleurInstant || nuit.milieu, nuit.lieu);
      taille = p.taille_apparente_arcmin; magnitude = p.magnitude;
    }
    // Durée
    const sDuree = Math.min(1, f.heuresSansLune / 4) * 50;
    // Cadrage
    let remplissage = null;
    let sCadrage = 12.5;
    if (fov && taille && taille[0]) {
      remplissage = Math.max(taille[0] / 60 / fov.l, (taille[1] || taille[0]) / 60 / fov.h);
      if (typeCible === 'planete' || typeCible === 'lune') sCadrage = 12.5;
      else if (remplissage >= 0.15 && remplissage <= 0.8) sCadrage = 25;
      else if (remplissage > 0.8) sCadrage = Math.max(0, 25 - (remplissage - 0.8) * 25);
      else sCadrage = Math.max(0, 25 * (remplissage / 0.15));
    }
    // Accessibilité
    let ecart = null;
    let sAcces = 12.5;
    if (TYPES_ETENDUS.includes(typeCible)) {
      let bs = c.brillance_surface ?? null;
      if (bs === null && magnitude != null && taille && taille[0]) bs = O.brillanceSurface(magnitude, taille[0], taille[1] || taille[0]);
      if (bs !== null) {
        const emission = typeCible === 'nebuleuse' && ['emission', 'remanent_supernova', 'planetaire', 'amas_et_nebuleuse'].includes(c.sous_type);
        ecart = bs - sqm - (bandeEtroite && emission ? 2 : 0);
        sAcces = ecart <= 3 ? 25 : ecart >= 5.5 ? 0 : 25 * (5.5 - ecart) / 2.5;
      }
    } else if (magnitude != null) {
      sAcces = 25;
    }
    // Intégration conseillée (objets étendus, configuration complète)
    let expo = null;
    if (opt && cam && TYPES_ETENDUS.includes(typeCible)) {
      expo = estimerExposition({ config, cible: { ...c, magnitude, taille_apparente_arcmin: taille }, sqm, options });
    }
    out.push({
      cible: c, typeCible, fenetre: f, remplissage, ecart, magnitude, expo,
      score: Math.round(sDuree + sCadrage + sAcces),
      composantes: { duree: sDuree, cadrage: sCadrage, acces: sAcces },
    });
  }
  // À score égal : la sélection d'abord, puis les objets les plus brillants, puis la durée
  const mag = (x) => (x.magnitude != null ? x.magnitude : 15);
  return out.sort((a, b) => b.score - a.score || (a.cible.etendu ? 1 : 0) - (b.cible.etendu ? 1 : 0) || mag(a) - mag(b) || b.fenetre.heuresSansLune - a.fenetre.heuresSansLune);
}
