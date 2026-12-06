// Simulation du rendu d'une prise de vue : à partir d'une image du ciel (relevé réel ou ciel synthétique),
// on reproduit ce que donnerait l'appareil : échantillonnage du capteur, turbulence, diffraction, traînée,
// fond de ciel, bruit photonique, bruit de lecture, courant d'obscurité, saturation, filtre, empilement,
// puis un étirement automatique comparable à celui des logiciels de traitement.
// Fonctions pures (testables sous Node) ; le dessin dans un <canvas> est fait par js/ui/simulation.js.
import { optiqueEffective } from './compat.js';
import { HYPOTHESES_EXPO, PUITS_SUPPOSE_E, fluxSurfaciqueParPixel, poseOptimale, rsb } from './exposure.js';
import * as O from './optics.js';

const RAD = Math.PI / 180;

/** Filtres simulés : bande passante (nm), canaux d'origine, part du fond de ciel conservée. */
export const FILTRES_SIM = {
  aucun: { nm: 300, bande: 'large', ciel: 1 },
  uv_ir: { nm: 260, bande: 'large', ciel: 1 },
  pollution: { nm: 260, bande: 'large', ciel: 0.55 },
  ha: { nm: 7, bande: 'ha', ciel: 1 },
  oiii: { nm: 7, bande: 'oiii', ciel: 1 },
  sii: { nm: 7, bande: 'ha', ciel: 1 },
  dual: { nm: 14, bande: 'dual', ciel: 1 },
};

/** Valeurs de repli quand aucune configuration n'est choisie (lunette 80 mm f/6 + capteur APS-C refroidi). */
export const SIM_DEFAUTS = {
  focale: 480, ouverture: 80, obstruction: 0,
  largeur: 23.5, hauteur: 15.7, pixel: 3.76, couleur: true, rn: 1.5, puits: 50000, qe: 60, dark: 0.002, binning: 1,
  poseS: 120, nbPoses: 30, garde: 10, filtre: 'aucun', suivi: 'guide', rms: 1, ep: 25, periode: 600,
  seeing: 3, sqm: 20.1,
};

/** Liste ordonnée des paramètres modifiables (clé, type) : sert au formulaire et à la validation. */
export const CHAMPS_SIM = {
  optique: [['focale', 1, 20000], ['ouverture', 5, 2000], ['obstruction', 0, 60]],
  capteur: [['largeur', 1, 100], ['hauteur', 1, 100], ['pixel', 0.8, 30], ['rn', 0, 50], ['puits', 1000, 500000], ['qe', 5, 100], ['dark', 0, 5], ['binning', 1, 4]],
  acquisition: [['poseS', 0.0001, 3600], ['nbPoses', 1, 100000], ['garde', 1, 100], ['rms', 0.1, 10], ['ep', 0, 100], ['periode', 30, 2000]],
  ciel: [['seeing', 0.5, 10], ['sqm', 16, 22.5]],
};

/** Filtre simulé correspondant aux filtres de la configuration. */
function filtreDepuisConfig(filtres = []) {
  for (const f of filtres) {
    const s = f.specs;
    if (s.type_filtre === 'dual_band') return 'dual';
    if (s.type_filtre === 'bande_etroite') {
      const nom = ((s.bandes[0] && s.bandes[0].nom) || '').toLowerCase();
      return nom.includes('oiii') ? 'oiii' : nom.includes('sii') ? 'sii' : 'ha';
    }
  }
  if (filtres.some((f) => f.specs.type_filtre === 'pollution_lumineuse')) return 'pollution';
  if (filtres.some((f) => f.specs.type_filtre === 'uv_ir')) return 'uv_ir';
  return 'aucun';
}

/**
 * Paramètres de prise de vue déduits de la configuration (valeurs non documentées remplacées par des
 * hypothèses, listées dans `supposes`). `contexte` : { sqm, seeing, poseS, suivi }.
 */
export function parametresDepuisConfig(objs, contexte = {}) {
  const p = { ...SIM_DEFAUTS };
  const supposes = [];
  const opt = optiqueEffective(objs);
  if (opt) Object.assign(p, { focale: arrondi(opt.focale, 1), ouverture: arrondi(opt.ouverture, 1), obstruction: opt.obstructionPct || 0 });
  else supposes.push('optique');
  const cam = objs.camera;
  if (cam) {
    const s = cam.specs;
    Object.assign(p, { largeur: s.capteur.largeur_mm, hauteur: s.capteur.hauteur_mm, pixel: s.pixel_um, couleur: Boolean(s.couleur) });
    if (s.bruit_lecture_e != null) p.rn = s.bruit_lecture_e; else { p.rn = HYPOTHESES_EXPO.bruitLectureDefaut; supposes.push('rn'); }
    if (s.capacite_puits_e != null) p.puits = s.capacite_puits_e; else { p.puits = PUITS_SUPPOSE_E; supposes.push('puits'); }
    if (s.courant_obscurite_e_s != null) p.dark = s.courant_obscurite_e_s;
    else { p.dark = s.refroidie ? HYPOTHESES_EXPO.courantObscuriteRefroidi : HYPOTHESES_EXPO.courantObscuriteChaud; supposes.push('dark'); }
    p.qe = Math.round(HYPOTHESES_EXPO.qe * 100);
    supposes.push('qe');
  } else supposes.push('camera');
  p.filtre = filtreDepuisConfig(objs.filtres || []);
  const m = objs.monture;
  // Sans monture dans une configuration existante : trépied fixe ; sans configuration du tout : monture guidée générique.
  // Mêmes règles que la faisabilité (modeSuivi) : pas d'autoguidage sans port ni sur une monture alt-azimutale.
  if (m) p.suivi = m.specs.suivi === false ? 'fixe' : objs.guidage && m.specs.port_autoguidage !== false && m.specs.type_monture !== 'altaz' ? 'guide' : 'suivi';
  else if (cam || opt) p.suivi = 'fixe';
  if (m && m.specs.erreur_periodique_arcsec != null) p.ep = m.specs.erreur_periodique_arcsec;
  if (m && m.specs.periode_vis_s != null) p.periode = m.specs.periode_vis_s;
  for (const k of ['sqm', 'seeing', 'poseS', 'suivi']) if (contexte[k] != null) p[k] = contexte[k];
  return { params: p, supposes };
}

function arrondi(x, d) { const f = 10 ** d; return Math.round(x * f) / f; }

/** Paramètres effectifs : base issue de la configuration, surchargée par les modifications de l'utilisateur. */
export function fusionnerParametres(base, modifs = {}) {
  const p = { ...base };
  const bornes = Object.fromEntries(Object.values(CHAMPS_SIM).flat().map(([k, min, max]) => [k, [min, max]]));
  for (const [k, v] of Object.entries(modifs)) {
    if (!(k in SIM_DEFAUTS) || v === '' || v == null) continue;
    if (bornes[k]) {
      const x = Number(v);
      if (Number.isFinite(x)) p[k] = Math.min(bornes[k][1], Math.max(bornes[k][0], x));
    } else if (k === 'couleur') p[k] = v === true || v === 'true';
    else p[k] = v;
  }
  p.binning = Math.round(p.binning);
  p.nbPoses = Math.round(p.nbPoses);
  return p;
}

/** Géométrie : champ (°), échantillonnage (″/px, binning compris), nombre de pixels, rapport f/. */
export function geometrie(p) {
  const pixelEff = p.pixel * p.binning;
  return {
    l: O.fovDeg(p.largeur, p.focale), h: O.fovDeg(p.hauteur, p.focale), focale: p.focale,
    ech: O.echantillonnage(pixelEff, p.focale),
    pxL: Math.max(1, Math.round((p.largeur * 1000) / pixelEff)), pxH: Math.max(1, Math.round((p.hauteur * 1000) / pixelEff)),
    N: p.focale / p.ouverture,
  };
}

/** Poses courtes (≤ 0,1 s) : imagerie planétaire « chanceuse » (vidéo, sélection des meilleures images). */
export function estPlanetaire(p) {
  return p.poseS <= 0.1;
}

/**
 * Turbulence effective (″). En imagerie chanceuse, ne garder qu'une fraction des images réduit le flou :
 * modèle empirique seeing × (0,35 + 0,65 √(fraction gardée)), soit ≈ 0,56 × seeing en gardant 10 %.
 */
export function seeingEffectif(p) {
  return estPlanetaire(p) ? p.seeing * (0.35 + 0.65 * Math.sqrt(p.garde / 100)) : p.seeing;
}

/** FWHM (″) des étoiles : turbulence, diffraction (1,03 λ/D à 550 nm) et erreur de guidage, en quadrature. */
export function fwhmArcsec(p) {
  const diffraction = 116.9 / p.ouverture;
  const guidage = p.suivi === 'guide' && !estPlanetaire(p) ? 2.355 * p.rms : 0;
  return Math.sqrt(seeingEffectif(p) ** 2 + diffraction ** 2 + guidage ** 2);
}

/** Nombre d'images réellement empilées (en planétaire, seule la fraction gardée). */
export function posesEmpilees(p) {
  return estPlanetaire(p) ? Math.max(1, Math.round((p.nbPoses * p.garde) / 100)) : p.nbPoses;
}

/** Traînée (″) pendant une pose : rotation de la Terre sur trépied fixe, erreur périodique sans guidage. */
export function traineeArcsec(p, decDeg) {
  if (p.suivi === 'fixe') return O.vitesseFixe(decDeg) * p.poseS;
  if (p.suivi === 'suivi') return Math.min(O.vitesseSuivi(p.ep, p.periode) * p.poseS, 2 * p.ep);
  return 0;
}

/** Facteur appliqué au signal d'une cible en bande étroite (raies d'émission concentrées dans le filtre). */
export function gainEmission(p, typeCible, sousType) {
  return FILTRES_SIM[p.filtre].bande !== 'large' && O.estNebuleuseEmission(typeCible, sousType) ? 8 : 1;
}

function hyp(p) { return { ...HYPOTHESES_EXPO, qe: p.qe / 100 }; }

/** Flux (e⁻/s) reçu par une surface `ech`² ″² de brillance `mag` (mag/″²), avec le filtre et la caméra de `p`. */
export function fluxSurface(p, mag, ech) {
  const f = FILTRES_SIM[p.filtre];
  return fluxSurfaciqueParPixel({ mag, nm: f.nm, D_mm: p.ouverture, obstructionPct: p.obstruction, ech, couleur: p.couleur }, hyp(p));
}

/**
 * Bilan photométrique par pixel du capteur : fond de ciel, signal de la cible (brillance moyenne),
 * RSB par pose et après empilement, pose optimale, saturation, FWHM et traînée en pixels.
 */
export function bilanSimulation(p, cible = {}, decDeg = 0) {
  const g = geometrie(p);
  const f = FILTRES_SIM[p.filtre];
  const B = fluxSurface(p, p.sqm, g.ech) * f.ciel;
  const D = p.dark * p.binning ** 2;
  const RN = p.rn;
  let bs = cible.brillance_surface ?? null;
  const taille = cible.taille_apparente_arcmin;
  if (bs == null && cible.magnitude != null && taille && taille[0]) bs = O.brillanceSurface(cible.magnitude, taille[0], taille[1] || taille[0]);
  const S = bs != null ? fluxSurface(p, bs, g.ech) * gainEmission(p, cible.type, cible.sous_type) : null;
  const T = p.poseS * posesEmpilees(p);
  const fwhm = fwhmArcsec(p);
  const fPx = fwhm / g.ech;
  const magSat = f.bande === 'large'
    ? O.magnitudeSaturation({ puitsE: p.puits * p.binning ** 2, D_mm: p.ouverture, obstructionPct: p.obstruction, poseS: p.poseS, fwhmPx: Math.max(fPx, 0.5) }) + 2.5 * Math.log10(p.qe / 100 / 0.6)
    : null;
  return {
    ...g, B, D, RN, S, bs, T,
    fondParPose: B * p.poseS, fractionPuits: (B * p.poseS) / (p.puits * p.binning ** 2),
    tOpt: poseOptimale(RN, B), snrPose: S ? rsb({ S, B, D, RN, T: p.poseS, t: p.poseS }) : null,
    snrTotal: S ? rsb({ S, B, D, RN, T, t: p.poseS }) : null,
    fwhm, fwhmPx: fPx, trainee: traineeArcsec(p, decDeg), traineePx: traineeArcsec(p, decDeg) / g.ech, magSat,
    sousEchantillonne: fPx < 1.5, surEchantillonne: fPx > 4,
  };
}

/** Plan de rendu : facteur d'affichage k (pixels capteur par pixel affiché), taille de sortie et de la source carrée. */
export function planRendu(p, { maxPx = 900, loupe = false, loupeL = 640, loupeH = 420, recadrageArcsec = null } = {}) {
  const g = geometrie(p);
  if (recadrageArcsec && !loupe) {
    // Recadrage sur un petit objet (planète) : pixels du capteur, agrandis à l'affichage
    const wpx = Math.min(g.pxL, Math.ceil(recadrageArcsec / g.ech)); const hpx = Math.min(g.pxH, Math.ceil(recadrageArcsec / g.ech));
    const k = Math.max(1, Math.max(wpx, hpx) / maxPx);
    const w = Math.max(8, Math.round(wpx / k)); const hh = Math.max(8, Math.round(hpx / k));
    const cote = Math.ceil(Math.hypot(w, hh)) + 4;
    return { k, P: g.ech * k, w, h: hh, cote, fovSource: (cote * g.ech * k) / 3600, ech: g.ech, recadre: true };
  }
  if (loupe) {
    const w = Math.min(g.pxL, loupeL); const hh = Math.min(g.pxH, loupeH);
    const cote = Math.ceil(Math.hypot(w, hh)) + 4;
    return { k: 1, P: g.ech, w, h: hh, cote, fovSource: (cote * g.ech) / 3600, ech: g.ech };
  }
  const k = Math.max(1, Math.max(g.pxL, g.pxH) / maxPx);
  const w = Math.max(1, Math.round(g.pxL / k)); const hh = Math.max(1, Math.round(g.pxH / k));
  const cote = Math.ceil(Math.hypot(w, hh)) + 4;
  const P = g.ech * k;
  return { k, P, w, h: hh, cote, fovSource: (cote * P) / 3600, ech: g.ech };
}

// ---------------------------------------------------------------------------
// Traitement d'image (tableaux Float32 de largeur w, hauteur h)
// ---------------------------------------------------------------------------

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function aleatoire(graine = 1) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tirage gaussien centré réduit (Box-Muller). */
export function gaussien(rnd) {
  let u = 0;
  while (u === 0) u = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
}

/** Flou gaussien séparable (écart type sigma en pixels). */
export function flouGaussien(plan, w, h, sigma) {
  if (!(sigma > 0.3)) return plan;
  const s = Math.min(sigma, 60);
  const r = Math.ceil(3 * s);
  const k = new Float32Array(2 * r + 1);
  let somme = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * s * s)); somme += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= somme;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; acc += plan[o + xx] * k[i + r]; }
      tmp[o + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) { const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i; acc += tmp[yy * w + x] * k[i + r]; }
      out[y * w + x] = acc;
    }
  }
  return out;
}

/** Flou de bougé horizontal (traînée le long de l'ascension droite) de longueur `longueur` pixels. */
export function flouTrainee(plan, w, h, longueur) {
  if (!(longueur > 1)) return plan;
  const L = Math.min(Math.round(longueur), w);
  const out = new Float32Array(w * h);
  const demi = Math.floor(L / 2);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    // somme glissante sur [x − demi, x − demi + L − 1]
    let acc = 0;
    for (let i = 0; i < L; i++) acc += plan[o + Math.min(w - 1, Math.max(0, i - demi))];
    for (let x = 0; x < w; x++) {
      out[o + x] = acc / L;
      const sort = Math.min(w - 1, Math.max(0, x - demi));
      const entre = Math.min(w - 1, Math.max(0, x - demi + L));
      acc += plan[o + entre] - plan[o + sort];
    }
  }
  return out;
}

/**
 * Rééchantillonne (bilinéaire) le carré source `cote`×`cote`, centré, dans une sortie w×h tournée de `rotationDeg`
 * (même convention que le dessin SVG du cadrage) ; `facteur` = pixels source par pixel de sortie.
 */
export function reechantillonner(plan, cote, w, h, rotationDeg = 0, facteur = 1) {
  const out = new Float32Array(w * h);
  const r = rotationDeg * RAD;
  const c = Math.cos(r) * facteur; const s = Math.sin(r) * facteur;
  const cx = cote / 2; const cxo = w / 2; const cyo = h / 2;
  for (let y = 0; y < h; y++) {
    const v = y + 0.5 - cyo;
    for (let x = 0; x < w; x++) {
      const u = x + 0.5 - cxo;
      const sx = cx + u * c + v * s - 0.5;
      const sy = cx - u * s + v * c - 0.5;
      const x0 = Math.floor(sx); const y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 >= cote - 1 || y0 >= cote - 1) { out[y * w + x] = 0; continue; }
      const fx = sx - x0; const fy = sy - y0;
      const i = y0 * cote + x0;
      out[y * w + x] = (plan[i] * (1 - fx) + plan[i + 1] * fx) * (1 - fy) + (plan[i + cote] * (1 - fx) + plan[i + cote + 1] * fx) * fy;
    }
  }
  return out;
}

/** Fonction de transfert des tons moyens (Midtones Transfer Function). */
export function mtf(m, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return ((m - 1) * x) / ((2 * m - 1) * x - m);
}

/** Médiane et écart absolu médian (normalisé, ≈ σ) d'un échantillon de valeurs. */
export function statistiques(valeurs) {
  const pas = Math.max(1, Math.floor(valeurs.length / 40000));
  const ech = [];
  for (let i = 0; i < valeurs.length; i += pas) ech.push(valeurs[i]);
  ech.sort((a, b) => a - b);
  const med = ech[Math.floor(ech.length / 2)];
  const dev = ech.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  return { med, mad: 1.4826 * dev[Math.floor(dev.length / 2)] };
}

/** Accentuation (masque flou) : v + a × (v − flou(v)), comme les ondelettes du traitement planétaire. */
export function accentuer(plan, w, h, sigma, a) {
  if (!(sigma > 0.3) || !(a > 0)) return plan;
  const f = flouGaussien(plan, w, h, sigma);
  const out = new Float32Array(plan.length);
  for (let i = 0; i < plan.length; i++) out[i] = plan[i] + a * (plan[i] - f[i]);
  return out;
}

/** Étirement linéaire pour les objets brillants (planètes) : noir au fond, blanc au 99,95e centile, gamma doux. */
export function etirementLineaire(lum) {
  const ech = [];
  const pas = Math.max(1, Math.floor(lum.length / 60000));
  for (let i = 0; i < lum.length; i += pas) ech.push(lum[i]);
  ech.sort((a, b) => a - b);
  const noir = ech[Math.floor(ech.length * 0.5)];
  const blanc = Math.max(noir + 1e-6, ech[Math.min(ech.length - 1, Math.floor(ech.length * 0.9995))] * 1.03);
  return (v) => Math.min(1, Math.max(0, (v - noir) / (blanc - noir))) ** (1 / 1.5);
}

/**
 * Étirement automatique « à la PixInsight » : point noir à médiane − 2,8 σ (ou 0 si `brut`), blanc à la saturation,
 * puis tons moyens réglés pour placer le fond à `fond`.
 */
export function etirement(lum, blanc, { brut = false, fond = 0.25 } = {}) {
  const { med, mad } = statistiques(lum);
  const c0 = brut ? 0 : med - 2.8 * Math.max(mad, 1e-9);
  const c1 = Math.max(blanc, c0 + 1e-6);
  const xm = (med - c0) / (c1 - c0);
  const m = xm > 0 && xm < 1 ? mtf(fond, xm) : 0.5;
  return (v) => mtf(m, (v - c0) / (c1 - c0));
}

/** Canaux de la caméra simulée : origine (R, G, B ou combinaison) et couleur d'affichage. */
export function canaux(p) {
  const b = FILTRES_SIM[p.filtre].bande;
  if (!p.couleur) {
    const src = b === 'ha' ? [1, 0, 0] : b === 'oiii' ? [0, 0.5, 0.5] : b === 'dual' ? [0.5, 0.25, 0.25] : [1 / 3, 1 / 3, 1 / 3];
    return [{ src, affichage: [1, 1, 1] }];
  }
  if (b === 'ha') return [{ src: [1, 0, 0], affichage: [1, 0, 0] }];
  if (b === 'oiii') return [{ src: [0, 0.5, 0.5], affichage: [0, 1, 1] }];
  if (b === 'dual') return [{ src: [1, 0, 0], affichage: [1, 0, 0] }, { src: [0, 0.5, 0.5], affichage: [0, 1, 1] }];
  return [{ src: [1, 0, 0], affichage: [1, 0, 0] }, { src: [0, 1, 0], affichage: [0, 1, 0] }, { src: [0, 0, 1], affichage: [0, 0, 1] }];
}

/** Teinte du fond de ciel (pollution lumineuse orangée en ville, neutre sous un ciel noir). */
export function teinteCiel(sqm) {
  const x = Math.min(1, Math.max(0, (20.5 - sqm) / 2.5));
  const t = [1 + 0.12 * x, 1, 1 - 0.3 * x];
  const moy = (t[0] + t[1] + t[2]) / 3;
  return t.map((v) => v / moy);
}

/**
 * Simulation complète. `source` : { cote, plans: [R, G, B] (Float32, unités relatives où 1 ≙ brillance `mag1`
 * mag/″² sur un pixel de P″), psf (″), mag1 }. Retourne { rgba, w, h }.
 */
export function simulerImage({ source, plan, p, decDeg = 0, rotationDeg = 0, mode = 'traite', typeCible = null, sousType = null, graine = 7, brillant = false }) {
  const { w, h, P, k } = plan;
  const cote = source.cote;
  const facteur = P / source.P;
  const sigma = Math.sqrt(Math.max(0, fwhmArcsec(p) ** 2 - (source.psf || 0) ** 2)) / 2.3548 / source.P;
  const trainee = traineeArcsec(p, decDeg) / source.P;
  const k2 = k * k;
  const puits = p.puits * p.binning ** 2 * k2;
  const dark = p.dark * p.binning ** 2 * k2 * p.poseS;
  const rn2 = p.rn * p.rn * k2;
  const t = p.poseS;
  const N = mode === 'brut' ? 1 : posesEmpilees(p);
  const f = FILTRES_SIM[p.filtre];
  const fluxUnite = fluxSurface(p, source.mag1, P) * gainEmission(p, typeCible, sousType);
  const fondBase = fluxSurface(p, p.sqm, P) * f.ciel;
  const teinte = teinteCiel(p.sqm);
  const rnd = aleatoire(graine);
  const sorties = canaux(p).map((cn) => {
    // Plan source du canal : combinaison des couleurs du relevé
    const src = new Float32Array(cote * cote);
    for (let c = 0; c < 3; c++) if (cn.src[c]) { const pl = source.plans[c]; for (let i = 0; i < src.length; i++) src[i] += pl[i] * cn.src[c]; }
    let pl = flouGaussien(src, cote, cote, sigma);
    pl = flouTrainee(pl, cote, cote, trainee);
    const ech = reechantillonner(pl, cote, w, h, rotationDeg, facteur);
    const tint = f.bande === 'large' && p.couleur ? cn.affichage[0] * teinte[0] + cn.affichage[1] * teinte[1] + cn.affichage[2] * teinte[2] : 1;
    const fond = fondBase * tint * t;
    const out = new Float32Array(w * h);
    for (let i = 0; i < out.length; i++) {
      const e = Math.min(ech[i] * fluxUnite * t + fond + dark, puits);
      const sigmaB = Math.sqrt(e + rn2) / Math.sqrt(N);
      let v = e + sigmaB * gaussien(rnd);
      if (mode !== 'brut') v -= fond + dark;
      out[i] = Math.min(v, puits);
    }
    // Traitement planétaire : accentuation proportionnelle au flou (ondelettes)
    const final = brillant && mode !== 'brut' ? accentuer(out, w, h, Math.max(0.6, fwhmArcsec(p) / P / 2.3548), 1.6) : out;
    return { out: final, affichage: cn.affichage };
  });
  // Étirement lié (mêmes paramètres pour tous les canaux) sur la luminance
  const lum = new Float32Array(w * h);
  for (const s of sorties) for (let i = 0; i < lum.length; i++) lum[i] += s.out[i] / sorties.length;
  const etirer = brillant ? etirementLineaire(lum) : etirement(lum, puits, { brut: mode === 'brut' });
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let r = 0; let g = 0; let b = 0;
    for (const s of sorties) {
      const v = etirer(s.out[i]) * 255;
      r += v * s.affichage[0]; g += v * s.affichage[1]; b += v * s.affichage[2];
    }
    rgba[4 * i] = r; rgba[4 * i + 1] = g; rgba[4 * i + 2] = b; rgba[4 * i + 3] = 255;
  }
  return { rgba, w, h };
}

// ---------------------------------------------------------------------------
// Sources d'image
// ---------------------------------------------------------------------------

/** Résolution (FWHM, ″) des relevés : le flou déjà présent dans l'image n'est pas ajouté une seconde fois. */
export const PSF_RELEVES = {
  'CDS/P/DSS2/color': 3, 'CDS/P/DSS2/red': 3, 'CDS/P/PanSTARRS/DR1/color-z-zg-g': 1.3, 'CDS/P/SDSS9/color': 1.4,
  'CDS/P/2MASS/color': 2.8, 'CDS/P/Mellinger/color': 180,
};

/**
 * Convertit les pixels RGBA d'un relevé (JPEG étiré) en plans linéaires calibrés.
 * Linéarisation approximative (gamma 2,2), soustraction du fond, puis calibration photométrique :
 * le flux total mesuré dans l'ellipse de la cible est égalé à sa magnitude intégrée (à défaut, 1 ≙ 17 mag/″²).
 */
export function plansDepuisRelevé(rgba, cote, P, cible = null) {
  const plans = [0, 1, 2].map(() => new Float32Array(cote * cote));
  for (let i = 0; i < cote * cote; i++) for (let c = 0; c < 3; c++) plans[c][i] = (rgba[4 * i + c] / 255) ** 2.2;
  for (const pl of plans) {
    const { med } = statistiques(pl);
    for (let i = 0; i < pl.length; i++) pl[i] = Math.max(0, pl[i] - med);
  }
  let mag1 = 17;
  if (cible && cible.magnitude != null && cible.taille && cible.taille[0] && cible.type !== 'etoile') {
    const a = (cible.taille[0] * 60) / P / 2; const b = ((cible.taille[1] || cible.taille[0]) * 60) / P / 2;
    const pa = (cible.pa || 0) * RAD; const c = Math.cos(pa); const s = Math.sin(pa);
    let somme = 0;
    const R = Math.ceil(Math.max(a, b));
    for (let y = -R; y <= R; y++) {
      for (let x = -R; x <= R; x++) {
        const qx = x * c - y * s; const qy = x * s + y * c;
        if ((qx / b) ** 2 + (qy / a) ** 2 > 1) continue;
        const xx = Math.round(cote / 2 + x); const yy = Math.round(cote / 2 + y);
        if (xx < 0 || yy < 0 || xx >= cote || yy >= cote) continue;
        const i = yy * cote + xx;
        somme += (plans[0][i] + plans[1][i] + plans[2][i]) / 3;
      }
    }
    if (somme > 0) mag1 = Math.min(19.5, Math.max(14.5, cible.magnitude + 2.5 * Math.log10(P * P * somme)));
  }
  return { cote, P, plans, mag1 };
}

/** Projection gnomonique (″ → pixels) : x vers l'ouest (à droite), y vers le nord. */
function projeterDeg(raH, decDeg, ra0H, dec0Deg) {
  const da = (raH - ra0H) * 15 * RAD;
  const d = decDeg * RAD; const d0 = dec0Deg * RAD;
  const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(da);
  if (cosc <= 0) return null;
  return { x: -(Math.cos(d) * Math.sin(da)) / cosc / RAD, y: (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(da)) / cosc / RAD };
}

/** Bruit de valeur 2D lissé et somme fractale (textures procédurales reproductibles). */
function hash2(x, y, g) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(g, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function bruit(x, y, g) {
  const xi = Math.floor(x); const yi = Math.floor(y);
  const fx = x - xi; const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, g); const b = hash2(xi + 1, yi, g); const c = hash2(xi, yi + 1, g); const d = hash2(xi + 1, yi + 1, g);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
export function fbm(x, y, g = 1, octaves = 5) {
  let v = 0; let amp = 0.5; let f = 1;
  for (let o = 0; o < octaves; o++) { v += amp * bruit(x * f, y * f, g + o); f *= 2; amp *= 0.5; }
  return v;
}
const melange = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Ouverture des anneaux de Saturne vue de la Terre (°), approximation sinusoïdale (passages par la tranche 2009 et 2025). */
export function ouvertureAnneaux(date = new Date()) {
  const an = 1970 + date.getTime() / (365.25 * 86400e3);
  return -26.7 * Math.sin((2 * Math.PI * (an - 2025.2)) / 29.457);
}

/** Rayon extérieur relatif (en rayons équatoriaux) de la zone à dessiner autour d'un corps. */
export const ETENDUE_CORPS = { saturne: 2.35 };

/**
 * Couleur relative (0–1+) d'un point (x, y) d'un corps vu de face, en rayons équatoriaux (y vers le nord),
 * ou null hors du corps. Rendu schématique : bandes, taches, anneaux, calottes, mers et phase.
 */
export function texturePlanete(corps, x, y, { fraction = 1, anneauxDeg = 10 } = {}) {
  const ell = { jupiter: 0.935, saturne: 0.902 }[corps] || 1;
  const yy = y / ell;
  const r2 = x * x + yy * yy;
  let c = null;
  if (r2 <= 1) {
    const mu = Math.sqrt(1 - r2);
    const limbe = corps === 'lune' || corps === 'mercure' ? 0.75 + 0.25 * mu : 0.25 + 0.75 * mu ** 0.6;
    const n = fbm(x * 3 + 7, yy * 3 + 3, 11);
    if (corps === 'jupiter') {
      const t = 0.5 + 0.5 * Math.sin(yy * Math.PI * 4.3 + 0.9 * (fbm(x * 2, yy * 14, 3) - 0.5) + 0.6);
      c = melange([1.0, 0.94, 0.82], [0.72, 0.52, 0.38], t ** 2);
      if (Math.abs(yy) < 0.1) c = melange(c, [1, 0.97, 0.9], 0.6);
      if (((x - 0.32) / 0.17) ** 2 + ((yy + 0.38) / 0.085) ** 2 < 1) c = [0.92, 0.55, 0.42];
      if (Math.abs(yy) > 0.75) c = melange(c, [0.7, 0.66, 0.62], 0.7);
    } else if (corps === 'saturne') {
      const t = 0.5 + 0.5 * Math.sin(yy * Math.PI * 3.2 + 0.4);
      c = melange([1.0, 0.92, 0.72], [0.82, 0.7, 0.5], t * 0.6);
      if (Math.abs(yy) > 0.8) c = melange(c, [0.7, 0.75, 0.78], 0.5);
    } else if (corps === 'mars') {
      c = n > 0.56 ? [0.55, 0.3, 0.2] : [0.92, 0.5, 0.28];
      if (yy > 0.83 || yy < -0.9) c = [1, 0.98, 0.96];
    } else if (corps === 'venus') c = [1, 0.97, 0.88];
    else if (corps === 'mercure') c = melange([0.78, 0.7, 0.62], [0.55, 0.5, 0.45], n);
    else if (corps === 'uranus') c = [0.66, 0.88, 0.9];
    else if (corps === 'neptune') c = [0.45, 0.6, 0.98];
    else if (corps === 'lune') {
      const mers = fbm(x * 1.6 + 2, yy * 1.6 + 5, 21, 4);
      c = mers > 0.55 ? [0.42, 0.42, 0.44] : [0.8, 0.79, 0.77];
      const cr = fbm(x * 18, yy * 18, 31, 2);
      c = c.map((v) => v * (0.82 + 0.35 * cr));
    } else c = [1, 1, 1];
    c = c.map((v) => v * limbe);
    // Phase : éclairé du côté ouest (droite), terminateur elliptique
    if (fraction < 0.995 && x < (1 - 2 * fraction) * Math.sqrt(Math.max(0, 1 - yy * yy))) c = c.map((v) => v * 0.004);
  }
  if (corps === 'saturne') {
    const sinB = Math.max(0.03, Math.abs(Math.sin(anneauxDeg * Math.PI / 180)));
    const ry = y / sinB;
    const r = Math.sqrt(x * x + ry * ry);
    let b = 0;
    if (r >= 1.24 && r < 1.53) b = 0.18; else if (r >= 1.53 && r < 1.95) b = 0.95; else if (r >= 1.95 && r < 2.03) b = 0.03; else if (r >= 2.03 && r < 2.27) b = 0.62;
    if (r >= 2.13 && r < 2.15) b = 0.1; // division d'Encke
    if (b > 0) {
      const anneau = [0.95 * b, 0.9 * b, 0.78 * b];
      const devant = anneauxDeg >= 0 ? y < 0 : y > 0;
      if (!c) c = anneau;
      else if (devant) c = melange(c, anneau, Math.min(1, b * 1.1));
    }
  }
  return c;
}

const COULEURS = {
  galaxie: [1.05, 0.98, 0.85], nebuleuse: [1.25, 0.55, 0.7], amas_globulaire: [1.05, 1, 0.9], amas_ouvert: [0.95, 1, 1.1],
  planete: [1.05, 1, 0.9], lune: [1, 1, 1], soleil: [1, 1, 1],
};

/**
 * Ciel synthétique (repli hors ligne) : objets du catalogue avec leur magnitude, leur taille et leur orientation,
 * plus un champ d'étoiles aléatoire dont la densité suit les comptages moyens log10 N(<m) ≈ 0,42 m − 3,3 par degré².
 * `objets` : [{ ra, dec, mag, type, taille: [a, b] (′), pa }]. Unités : 1 ≙ 17 mag/″² sur un pixel de P″.
 */
export function cielSynthetique({ cote, P, ra0, dec0, objets = [], graine = 1 }) {
  const plans = [0, 1, 2].map(() => new Float32Array(cote * cote));
  const rnd = aleatoire(graine);
  const total = (m) => 10 ** (-0.4 * (m - 17)) / (P * P);
  const deposer = (x, y, v, coul) => {
    const xi = Math.floor(x); const yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= cote - 1 || yi >= cote - 1) return;
    const fx = x - xi; const fy = y - yi;
    const poids = [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]];
    for (const [dx, dy, wgt] of poids) for (let c = 0; c < 3; c++) plans[c][(yi + dy) * cote + xi + dx] += v * wgt * coul[c];
  };
  const couleurEtoile = () => { const bv = rnd() * 1.6 - 0.2; return [0.85 + 0.25 * bv, 1, 1.15 - 0.3 * bv]; };
  // Champ d'étoiles aléatoire
  const aire = ((cote * P) / 3600) ** 2;
  let mMax = 19;
  while (mMax > 8 && 10 ** (0.42 * mMax - 3.3) * aire > 60000) mMax -= 0.5;
  for (let m = 4; m < mMax; m += 0.25) {
    const n = (10 ** (0.42 * (m + 0.25) - 3.3) - 10 ** (0.42 * m - 3.3)) * aire;
    let nb = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
    while (nb-- > 0) deposer(rnd() * cote, rnd() * cote, total(m + rnd() * 0.25), couleurEtoile());
  }
  const centre = cote / 2;
  for (const o of objets) {
    const pr = projeterDeg(o.ra, o.dec, ra0, dec0);
    if (!pr || o.mag == null) continue;
    const x0 = centre + (pr.x * 3600) / P; const y0 = centre - (pr.y * 3600) / P;
    const T = total(o.mag);
    if (o.corps && o.taille && o.taille[0]) {
      // Corps du Système solaire : disque texturé, flux total égal à sa magnitude (phase comprise)
      const R = Math.max(0.6, (o.taille[0] * 60) / P / 2);
      const E = R * (ETENDUE_CORPS[o.corps] || 1) + 1;
      const opts = { fraction: o.fraction ?? 1, anneauxDeg: o.anneauxDeg ?? 10 };
      const ss = R < 40 ? 3 : 1;
      const valeurs = [];
      let somme = 0;
      for (let y = Math.max(0, Math.floor(y0 - E)); y <= Math.min(cote - 1, Math.ceil(y0 + E)); y++) {
        for (let x = Math.max(0, Math.floor(x0 - E)); x <= Math.min(cote - 1, Math.ceil(x0 + E)); x++) {
          const acc = [0, 0, 0];
          for (let a = 0; a < ss; a++) {
            for (let b = 0; b < ss; b++) {
              const c = texturePlanete(o.corps, (x + (a + 0.5) / ss - 0.5 - x0) / R, -(y + (b + 0.5) / ss - 0.5 - y0) / R, opts);
              if (c) for (let k = 0; k < 3; k++) acc[k] += c[k] / (ss * ss);
            }
          }
          const v = acc[0] + acc[1] + acc[2];
          if (v > 0) { valeurs.push([y * cote + x, acc]); somme += v / 3; }
        }
      }
      if (!somme) { deposer(x0, y0, T, [1, 1, 1]); continue; }
      for (const [i, acc] of valeurs) for (let k = 0; k < 3; k++) plans[k][i] += (T * acc[k]) / somme;
      continue;
    }
    if (o.type === 'etoile' || !o.taille || !o.taille[0]) { deposer(x0, y0, T, couleurEtoile()); continue; }
    const a = (o.taille[0] * 60) / P / 2; const b = ((o.taille[1] || o.taille[0]) * 60) / P / 2;
    if (x0 + a < 0 || y0 + a < 0 || x0 - a > cote || y0 - a > cote) continue;
    const coul = COULEURS[o.type] || [1, 1, 1];
    if (o.type === 'amas_ouvert') {
      const n = Math.min(400, Math.max(20, Math.round(a * b / 4)));
      for (let i = 0; i < n; i++) {
        const r = Math.sqrt(rnd()); const th = rnd() * 2 * Math.PI;
        deposer(x0 + r * b * Math.cos(th), y0 + r * a * Math.sin(th), (T / n) * (0.2 + 3 * rnd() ** 4), couleurEtoile());
      }
      continue;
    }
    const pa = (o.pa || 0) * RAD; const c = Math.cos(pa); const s = Math.sin(pa);
    const profil = (rho) => {
      if (o.type === 'galaxie') return Math.exp(-3.5 * rho) + 3 * Math.exp(-14 * rho);
      if (o.type === 'amas_globulaire') return 1 / (1 + (rho / 0.06) ** 2) ** 1.5;
      if (o.type === 'planete' || o.type === 'lune' || o.type === 'soleil') return rho <= 1 ? 1 : 0;
      return Math.exp(-2.2 * rho * rho) * (0.55 + 0.45 * Math.sin(7 * rho + 3 * Math.sin(5 * rnd())) ** 2);
    };
    const R = Math.ceil(Math.max(a, b) * 1.6) + 1;
    const ys = Math.max(0, Math.floor(y0 - R)); const ye = Math.min(cote - 1, Math.ceil(y0 + R));
    const xs = Math.max(0, Math.floor(x0 - R)); const xe = Math.min(cote - 1, Math.ceil(x0 + R));
    const valeurs = [];
    let somme = 0;
    for (let y = ys; y <= ye; y++) {
      for (let x = xs; x <= xe; x++) {
        const dx = x - x0; const dy = y - y0;
        const qx = dx * c - dy * s; const qy = dx * s + dy * c;
        const rho = Math.sqrt((qx / Math.max(b, 0.5)) ** 2 + (qy / Math.max(a, 0.5)) ** 2);
        if (rho > 1.6) continue;
        const v = profil(rho);
        if (v > 0) { valeurs.push([y * cote + x, v]); somme += v; }
      }
    }
    if (!somme) { deposer(x0, y0, T, coul); continue; }
    for (const [i, v] of valeurs) for (let k = 0; k < 3; k++) plans[k][i] += (T * v * coul[k]) / somme;
  }
  return { cote, P, plans, mag1: 17, psf: 0, synthetique: true };
}

