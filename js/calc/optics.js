// Calculs optiques et photométriques. Fonctions pures, sans dépendance au DOM,
// testées dans tests/optics.test.mjs. Chaque fonction documente sa formule ;
// la même formule (texte) est exposée dans FORMULES pour l'affichage.

export const RAD = Math.PI / 180;
/** Constante de conversion : 206 265 ″/rad, avec pixel en µm et focale en mm → 206,265. */
export const K_ECHANTILLONNAGE = 206.265;
/** Vitesse de rotation sidérale apparente du ciel à l'équateur céleste (″/s). */
export const VITESSE_SIDERALE = 15.041;

export const FORMULES = {
  fov: 'FOV = 2 × atan(d / (2 × F))',
  echantillonnage: 'É = 206,265 × p / F',
  rapportF: 'N = F / D',
  npf: 't = (35 × N + 30 × p) / (F × cos δ)',
  trainee: 'trainée = v × t / É',
  vitesseFixe: 'v = 15,04 ″/s × cos δ',
  vitesseSuivi: 'v = 2π × EP / P',
  rotationChamp: 'ω = Ω⊕ × cos φ × cos Az / cos h',
  magLimite: 'm_lim = m_ref + 2,5 × log10(D² × t / (D_ref² × t_ref)) + 0,5 × (SQM − SQM_ref)',
  saturation: 'm_sat = −2,5 × log10(Puits / (F₀ × A × η × t × f_pic))',
  brillanceSurface: 'BS = m + 2,5 × log10(π/4 × a × b)',
  echantillonnagePlanetaire: 'N_opt ≈ 3,5 à 5 × p',
};

/** Champ angulaire (degrés) couvert par une dimension de capteur `dimMm` avec une focale `focalMm`. */
export function fovDeg(dimMm, focalMm) {
  return (2 * Math.atan(dimMm / (2 * focalMm))) / RAD;
}

/** Échantillonnage (″/px) : 206,265 × taille de pixel (µm) / focale (mm). */
export function echantillonnage(pixelUm, focalMm) {
  return (K_ECHANTILLONNAGE * pixelUm) / focalMm;
}

export function diagonale(largeur, hauteur) {
  return Math.hypot(largeur, hauteur);
}

/**
 * Règle NPF (Frédéric Michaud, Société d'astronomie populaire) : pose maximale (s)
 * sur trépied fixe avant que la trainée ne devienne visible au pixel près.
 * t = (35 N + 30 p) / (F cos δ). cos δ est borné à cos 89° pour éviter la division par zéro au pôle.
 */
export function poseMaxNPF({ N, pixelUm, focalMm, decDeg }) {
  const cosd = Math.max(Math.cos(decDeg * RAD), Math.cos(89 * RAD));
  return (35 * N + 30 * pixelUm) / (focalMm * cosd);
}

/** Vitesse apparente d'une étoile sur un trépied fixe (″/s) : 15,04 × cos δ. */
export function vitesseFixe(decDeg) {
  return VITESSE_SIDERALE * Math.abs(Math.cos(decDeg * RAD));
}

/**
 * Dérive résiduelle maximale d'une monture à suivi non guidée (″/s), modélisée par
 * une erreur périodique sinusoïdale d'amplitude ±EP (″) et de période P (s) :
 * la pente maximale de EP·sin(2πt/P) vaut 2π·EP/P.
 */
export function vitesseSuivi(erreurPeriodiqueArcsec, periodeS) {
  return (2 * Math.PI * erreurPeriodiqueArcsec) / periodeS;
}

/**
 * Vitesse de rotation de champ (rad/s) d'une monture alt-azimutale :
 * ω = Ω⊕ cos(φ) cos(Az) / cos(h), Az compté depuis le nord.
 */
export function rotationChamp({ latDeg, azDeg, altDeg }) {
  const OMEGA = 7.2921159e-5; // rad/s
  const cosh = Math.max(Math.cos(altDeg * RAD), Math.cos(89 * RAD));
  return Math.abs((OMEGA * Math.cos(latDeg * RAD) * Math.cos(azDeg * RAD)) / cosh);
}

/** Trainée (px) pour une vitesse (″/s), une pose (s) et un échantillonnage (″/px). */
export function traineePx(vitesseArcsecS, poseS, echantillonnageArcsecPx) {
  return (vitesseArcsecS * poseS) / echantillonnageArcsecPx;
}

/** Pose maximale (s) pour ne pas dépasser `maxPx` pixels de trainée. */
export function poseMaxPourTrainee(vitesseArcsecS, echantillonnageArcsecPx, maxPx = 1) {
  if (vitesseArcsecS <= 0) return Infinity;
  return (maxPx * echantillonnageArcsecPx) / vitesseArcsecS;
}

// ---------------------------------------------------------------------------
// Photométrie simplifiée (estimations à calibrer : voir docs/formules.md)
// ---------------------------------------------------------------------------

/** Paramètres de référence du modèle de magnitude limite (à calibrer sur des sessions réelles). */
export const CALIBRATION_MAG = {
  m_ref: 16.0,      // magnitude stellaire limite mesurée pour la référence ci-dessous
  D_ref_mm: 80,     // lunette de 80 mm
  t_ref_s: 60,      // pose unitaire de 60 s
  sqm_ref: 21.0,    // ciel de référence (mag/arcsec²), Bortle ~4
};

/**
 * Magnitude stellaire limite estimée d'une pose unitaire.
 * m_lim = m_ref + 2,5 log10(D² t / (D_ref² t_ref)) + 0,5 (SQM − SQM_ref)
 * Le dernier terme traduit le régime limité par le fond de ciel (bruit ∝ √fond).
 */
export function magnitudeLimite({ D_mm, poseS, sqm }, cal = CALIBRATION_MAG) {
  return (
    cal.m_ref +
    2.5 * Math.log10((D_mm * D_mm * poseS) / (cal.D_ref_mm * cal.D_ref_mm * cal.t_ref_s)) +
    0.5 * (sqm - cal.sqm_ref)
  );
}

/** Constantes photométriques de l'estimation de saturation. */
export const PHOTOMETRIE = {
  F0: 8.8e9,  // photons/s/m² pour une étoile de magnitude V = 0 (bande V, ~88 nm)
  eta: 0.4,   // rendement global supposé (QE × transmission × matrice de Bayer)
};

function erf(x) {
  // Abramowitz & Stegun 7.1.26, précision ~1e-7
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

/** Fraction du flux d'une étoile (PSF gaussienne centrée) tombant dans le pixel central. */
export function fractionPixelCentral(fwhmPx) {
  const sigma = fwhmPx / 2.3548;
  const e = erf(0.5 / (sigma * Math.SQRT2));
  return e * e;
}

/** FWHM (px) d'une étoile : seeing / échantillonnage, avec un plancher de 1,5 px (diffraction, optique). */
export function fwhmPx(seeingArcsec, echantillonnageArcsecPx) {
  return Math.max(seeingArcsec / echantillonnageArcsecPx, 1.5);
}

function surfaceCollectrice(D_mm, obstructionPct = 0) {
  const r = D_mm / 2000;
  return Math.PI * r * r * (1 - Math.pow((obstructionPct || 0) / 100, 2));
}

/** Électrons/s reçus dans le pixel central pour une étoile de magnitude m. */
export function fluxPixelCentral({ magnitude, D_mm, obstructionPct, fwhmPx: fwhm }, ph = PHOTOMETRIE) {
  return ph.F0 * Math.pow(10, -0.4 * magnitude) * surfaceCollectrice(D_mm, obstructionPct) * ph.eta * fractionPixelCentral(fwhm);
}

/** Magnitude en dessous de laquelle (plus brillante que) une étoile sature le pixel central en `poseS`. */
export function magnitudeSaturation({ puitsE, D_mm, obstructionPct, poseS, fwhmPx: fwhm }, ph = PHOTOMETRIE) {
  const f = fractionPixelCentral(fwhm);
  return -2.5 * Math.log10(puitsE / (ph.F0 * surfaceCollectrice(D_mm, obstructionPct) * ph.eta * poseS * f));
}

/** Pose (s) au-delà de laquelle une étoile de magnitude m sature le pixel central. */
export function poseSaturation({ puitsE, magnitude, D_mm, obstructionPct, fwhmPx: fwhm }, ph = PHOTOMETRIE) {
  return puitsE / fluxPixelCentral({ magnitude, D_mm, obstructionPct, fwhmPx: fwhm }, ph);
}

/**
 * Brillance de surface moyenne (mag/arcsec²) d'un objet étendu de magnitude intégrée m
 * et d'axes a × b (arcmin), assimilé à une ellipse.
 */
export function brillanceSurface(magnitude, aArcmin, bArcmin) {
  const aireArcsec2 = (Math.PI / 4) * aArcmin * 60 * bArcmin * 60;
  return magnitude + 2.5 * Math.log10(aireArcsec2);
}

/** Échelle de Bortle → brillance du fond de ciel au zénith (mag/arcsec², valeurs typiques). */
export const BORTLE_SQM = { 1: 21.9, 2: 21.6, 3: 21.4, 4: 20.9, 5: 20.1, 6: 19.3, 7: 18.8, 8: 18.3, 9: 17.8 };

/** Diamètre apparent (″) d'un corps de rayon `rayonKm` à `distanceUA`. */
export function diametreApparent(rayonKm, distanceUA) {
  const KM_PAR_UA = 1.495978707e8;
  return (2 * Math.atan(rayonKm / (distanceUA * KM_PAR_UA))) / RAD * 3600;
}

/** Sous-types de nébuleuses dont la lumière vient surtout de raies d'émission (Hα, OIII, SII). */
/**
 * Ouverture maximale (nombre f/) d'un objectif à une focale donnée. Pour un zoom à ouverture glissante
 * (« f/3.5-5.6 »), l'ouverture se ferme à mesure que la focale s'allonge ; faute de courbe constructeur, on
 * interpole linéairement en log(focale) entre les deux extrémités.
 */
export function ouvertureObjectif(specs, focaleMm) {
  const large = specs.ouverture_max;
  const tele = specs.ouverture_max_tele;
  if (!(tele > large) || !(specs.focale_max_mm > specs.focale_min_mm)) return large;
  const F = Math.min(specs.focale_max_mm, Math.max(specs.focale_min_mm, focaleMm ?? specs.focale_max_mm));
  const x = Math.log(F / specs.focale_min_mm) / Math.log(specs.focale_max_mm / specs.focale_min_mm);
  return Math.round((large + (tele - large) * x) * 10) / 10;
}

export const SOUS_TYPES_EMISSION = ['emission', 'remanent_supernova', 'planetaire', 'amas_et_nebuleuse'];

/** La cible émet-elle en raies (et profite donc d'un filtre à bande étroite) ? */
export function estNebuleuseEmission(type, sousType) {
  return type === 'nebuleuse' && SOUS_TYPES_EMISSION.includes(sousType);
}
