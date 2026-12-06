// Estimation d'exposition : flux du fond de ciel par pixel, pose unitaire optimale (limitée par le
// fond de ciel plutôt que par le bruit de lecture), rapport signal/bruit et intégration totale nécessaire.
// Modèle simple et documenté (voir docs/formules.md) : à calibrer sur des sessions réelles.
import { optiqueEffective } from './compat.js';
import * as O from './optics.js';

/** Capacité de puits supposée (e⁻) quand la fiche de la caméra ne la donne pas. */
export const PUITS_SUPPOSE_E = 40000;

export const HYPOTHESES_EXPO = {
  fluxZeroParNm: 1.005e8,   // photons/s/m²/nm pour une source de magnitude 0 (bande V), spectre supposé plat
  largeurLargeBande: 300,   // nm (400–700 nm) sans filtre ou avec un filtre UV/IR
  qe: 0.6,                  // rendement quantique moyen supposé
  transmission: 0.85,       // transmission optique (verres, miroirs) hors obstruction
  facteurBayer: 1 / 3,      // capteur couleur : chaque pixel ne reçoit qu'environ un tiers de la bande
  bruitLectureDefaut: 3,    // e⁻, si non documenté (APN à ISO 800–1600)
  courantObscuriteChaud: 0.1,     // e⁻/s/px, capteur non refroidi si non documenté
  courantObscuriteRefroidi: 0.002, // e⁻/s/px, capteur refroidi (−10 °C) si non documenté
  facteurGlover: 10,        // pose telle que le fond de ciel ≥ 10 × RN² : le bruit de lecture n'ajoute que ~5 %
  snrCible: 5,              // RSB visé par pixel à la brillance de surface moyenne de l'objet
  octetsParPixel: 2,        // fichiers 16 bits
};

/** Largeur de bande (nm) effectivement reçue selon les filtres de la configuration. */
export function largeurBande(filtres = [], h = HYPOTHESES_EXPO) {
  const etroits = filtres.filter((f) => ['bande_etroite', 'dual_band'].includes(f.specs.type_filtre));
  if (etroits.length) return { nm: Math.min(...etroits.map((f) => f.specs.bandes.reduce((s, b) => s + b.largeur_nm, 0))), bandeEtroite: true };
  const lp = filtres.find((f) => f.specs.bande_passante_nm);
  if (lp) return { nm: lp.specs.bande_passante_nm[1] - lp.specs.bande_passante_nm[0], bandeEtroite: false };
  return { nm: h.largeurLargeBande, bandeEtroite: false };
}

/**
 * Électrons/s par pixel reçus d'une surface de brillance `mag` (mag/arcsec²) :
 * Φ₀ × Δλ × 10^(−0,4 mag) × A × τ × QE × f_Bayer × É²
 */
export function fluxSurfaciqueParPixel({ mag, nm, D_mm, obstructionPct = 0, ech, couleur }, h = HYPOTHESES_EXPO) {
  const r = D_mm / 2000;
  const A = Math.PI * r * r * (1 - (obstructionPct / 100) ** 2);
  return h.fluxZeroParNm * nm * 10 ** (-0.4 * mag) * A * h.transmission * h.qe * (couleur ? h.facteurBayer : 1) * ech * ech;
}

/** Pose unitaire (s) à partir de laquelle le bruit de lecture devient négligeable : t = k × RN² / fond. */
export function poseOptimale(bruitLecture, fondParS, k = HYPOTHESES_EXPO.facteurGlover) {
  return (k * bruitLecture * bruitLecture) / fondParS;
}

/** RSB par pixel pour une intégration totale T découpée en poses de t secondes. */
export function rsb({ S, B, D, RN, T, t }) {
  const N = T / t;
  return (S * T) / Math.sqrt((S + B + D) * T + N * RN * RN);
}

/** Intégration totale (s) pour atteindre un RSB donné : T = RSB² (S + B + D + RN²/t) / S². */
export function integrationNecessaire({ S, B, D, RN, t, snr }) {
  return (snr * snr * (S + B + D + (RN * RN) / t)) / (S * S);
}

/**
 * Estimation complète pour une configuration et une cible étendue.
 * Retourne aussi les hypothèses utilisées (valeurs supposées signalées).
 */
export function estimerExposition({ config, cible, sqm, options = {} }, h = HYPOTHESES_EXPO) {
  const opt = optiqueEffective(config);
  const cam = config.camera;
  if (!opt || !cam) return null;
  const s = cam.specs;
  const ech = O.echantillonnage(s.pixel_um, opt.focale);
  const bande = largeurBande(config.filtres || [], h);
  const hyp = [];
  const RN = s.bruit_lecture_e ?? h.bruitLectureDefaut;
  if (s.bruit_lecture_e == null) hyp.push({ code: 'rn_suppose', params: { rn: RN } });
  let D = s.courant_obscurite_e_s;
  if (D == null) {
    D = s.refroidie ? h.courantObscuriteRefroidi : h.courantObscuriteChaud;
    hyp.push({ code: 'dark_suppose', params: { d: D } });
  }
  const commun = { nm: bande.nm, D_mm: opt.ouverture, obstructionPct: opt.obstructionPct, ech, couleur: s.couleur };
  const B = fluxSurfaciqueParPixel({ ...commun, mag: sqm }, h);
  const tOpt = poseOptimale(RN, B, h.facteurGlover);
  const tPlafond = options.tMax ?? null;
  // Au moins 1 s, sauf si le suivi impose moins : la pose conseillée ne dépasse jamais le plafond.
  const tConseille = tPlafond ? Math.min(Math.max(1, tOpt), tPlafond) : Math.max(1, tOpt);

  // Pose réellement utilisée pour le plan d'acquisition : celle de l'utilisateur, sinon la pose conseillée.
  const tPose = options.poseS ?? tConseille;
  let bs = cible.brillance_surface ?? null;
  const taille = cible.taille_apparente_arcmin;
  if (bs === null && cible.magnitude != null && taille && taille[0]) bs = O.brillanceSurface(cible.magnitude, taille[0], taille[1] || taille[0]);
  let S = null;
  let T = null;
  const snr = options.snrCible ?? h.snrCible;
  if (bs !== null && !bande.bandeEtroite) {
    S = fluxSurfaciqueParPixel({ ...commun, mag: bs }, h);
    T = integrationNecessaire({ S, B, D, RN, t: tPose, snr });
  }
  const nbPoses = T ? Math.ceil(T / tPose) : null;
  const pixels = s.resolution_px[0] * s.resolution_px[1];
  return {
    ech, bande, RN, D, B, S, bs, snr,
    tOpt: Math.round(tOpt * 10) / 10,
    tConseille, tPlafond, tPose,
    T, heures: T ? T / 3600 : null, nbPoses,
    stockageGo: nbPoses ? (nbPoses * pixels * h.octetsParPixel) / 1e9 : null,
    hypotheses: hyp,
  };
}
