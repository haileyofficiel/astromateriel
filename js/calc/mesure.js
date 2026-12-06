// Mesures sur une pose réelle (calibration du modèle) : fond de ciel, bruit, étoiles (FWHM, élongation),
// puis interprétation physique : fond en e⁻/s/px → SQM équivalent, turbulence, bruit de lecture apparent.
import { fluxSurface, fwhmArcsec } from './simulation.js';
import * as O from './optics.js';

/** Médiane et σ robuste (MAD) sur la zone centrale (80 %) de l'image, échantillonnée. */
export function statsFond(d, w, h) {
  const x0 = Math.floor(w * 0.1); const x1 = Math.ceil(w * 0.9); const y0 = Math.floor(h * 0.1); const y1 = Math.ceil(h * 0.9);
  const pas = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 250000)));
  const v = [];
  // Les pixels non finis (NaN des images flottantes recadrées ou alignées) sont ignorés.
  for (let y = y0; y < y1; y += pas) for (let x = x0; x < x1; x += pas) { const z = d[y * w + x]; if (Number.isFinite(z)) v.push(z); }
  if (!v.length) return { med: 0, sigma: 0, min: 0, max: 0, vide: true };
  v.sort((a, b) => a - b);
  const med = v[Math.floor(v.length / 2)];
  const dev = v.map((x) => Math.abs(x - med)).sort((a, b) => a - b);
  return { med, sigma: 1.4826 * dev[Math.floor(dev.length / 2)], min: v[0], max: v[v.length - 1] };
}

/** Échelle des données (CAN 12/14 bits enregistrés sur 16 bits : valeurs multiples de 16 ou de 4). */
export function facteurCAN(d, entiers = true) {
  if (!entiers) return 1;
  const pas = Math.max(1, Math.floor(d.length / 4000));
  for (const f of [16, 4]) {
    let ok = true; let nonNul = 0;
    for (let i = 0; i < d.length; i += pas) { const v = Math.round(d[i]); if (v) nonNul++; if (v % f) { ok = false; break; } }
    if (ok && nonNul > 100) return f;
  }
  return 1;
}

/** Regroupement 2 × 2 (super-pixel) pour mesurer les étoiles d'un capteur couleur brut (matrice de Bayer). */
export function superpixel(d, w, h) {
  const w2 = Math.floor(w / 2); const h2 = Math.floor(h / 2);
  const out = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i = 2 * y * w + 2 * x;
    out[y * w2 + x] = (d[i] + d[i + 1] + d[i + w] + d[i + w + 1]) / 4;
  }
  return { d: out, w: w2, h: h2 };
}

/**
 * Détecte les étoiles isolées et non saturées et mesure leur FWHM (aire au-dessus de la mi-hauteur,
 * FWHM = 2 √(A/π)) et leur élongation (rapport des axes des moments d'ordre 2).
 */
export function mesurerEtoiles(d, w, h, { med, sigma }, { saturation = Infinity, seuil = 12, max = 250 } = {}) {
  const lim = med + seuil * Math.max(sigma, 1e-6);
  const cand = [];
  const plateaux = [];
  const bord = 12;
  for (let y = bord; y < h - bord; y++) {
    const o = y * w;
    for (let x = bord; x < w - bord; x++) {
      const v = d[o + x];
      if (!(v >= lim)) continue; // sous le seuil, ou pixel non fini
      let maxLocal = true;
      for (let dy = -2; dy <= 2 && maxLocal; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && d[o + dy * w + x + dx] > v) { maxLocal = false; break; }
      if (!maxLocal) continue;
      if (v >= saturation) {
        // Une étoile saturée forme un plateau de plusieurs pixels : elle n'est comptée qu'une fois.
        if (!plateaux.some((s) => Math.abs(s.x - x) < 14 && Math.abs(s.y - y) < 14)) plateaux.push({ x, y });
        continue;
      }
      cand.push({ x, y, pic: v });
    }
  }
  cand.sort((a, b) => b.pic - a.pic);
  const retenues = [];
  for (const c of cand) {
    if (retenues.length >= max) break;
    if (retenues.some((r) => Math.abs(r.x - c.x) < 14 && Math.abs(r.y - c.y) < 14)) continue;
    if (plateaux.some((s) => Math.abs(s.x - c.x) < 14 && Math.abs(s.y - c.y) < 14)) continue; // halo d'une étoile saturée
    // FWHM : aire au-dessus de la mi-hauteur ; forme : moments pondérés au-dessus de 15 % du pic (plus de pixels, moins biaisé)
    const moitie = med + (c.pic - med) / 2;
    const bas = med + Math.max(0.15 * (c.pic - med), 3 * sigma);
    let A = 0; let sx = 0; let sy = 0; let sxx = 0; let syy = 0; let sxy = 0; let poids = 0;
    for (let dy = -10; dy <= 10; dy++) {
      for (let dx = -10; dx <= 10; dx++) {
        const v = d[(c.y + dy) * w + c.x + dx];
        if (v >= moitie) A++;
        if (v >= bas) {
          const p = v - med;
          poids += p; sx += p * dx; sy += p * dy; sxx += p * dx * dx; syy += p * dy * dy; sxy += p * dx * dy;
        }
      }
    }
    if (A < 2 || A > 300) continue;
    const mx = sx / poids; const my = sy / poids;
    const a = sxx / poids - mx * mx; const b = syy / poids - my * my; const cxy = sxy / poids - mx * my;
    const tr = (a + b) / 2; const det = Math.sqrt(Math.max(0, ((a - b) / 2) ** 2 + cxy * cxy));
    const l1 = tr + det; const l2 = Math.max(1e-6, tr - det);
    retenues.push({ x: c.x + mx, y: c.y + my, pic: c.pic, fwhm: 2 * Math.sqrt(A / Math.PI), elongation: Math.sqrt(l1 / l2), angle: (Math.atan2(2 * cxy, a - b) / 2) * 180 / Math.PI });
  }
  const mediane = (arr) => { if (!arr.length) return null; const s = [...arr].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  return { etoiles: retenues, saturees: plateaux.length, fwhmPx: mediane(retenues.map((e) => e.fwhm)), elongation: mediane(retenues.map((e) => e.elongation)) };
}

/** Mesure complète d'une image lue par lireFITS. */
export function mesurerImage(img, { bayer = false } = {}) {
  const { donnees: d, largeur: w, hauteur: h } = img;
  const fond = statsFond(d, w, h);
  const can = facteurCAN(d, img.entiers);
  // Images flottantes ou 32 bits : pas de niveau de saturation connu (le maximum mesuré est celui de l'étoile la plus brillante).
  const saturation = img.bitpix === 16 ? 0.97 * 65535 : img.bitpix === 8 ? 250 : Infinity;
  let etoiles;
  if (bayer) {
    const sp = superpixel(d, w, h);
    const f2 = statsFond(sp.d, sp.w, sp.h);
    const m = mesurerEtoiles(sp.d, sp.w, sp.h, f2, { saturation });
    etoiles = { ...m, fwhmPx: m.fwhmPx != null ? m.fwhmPx * 2 : null, etoiles: m.etoiles.map((e) => ({ ...e, x: e.x * 2 + 0.5, y: e.y * 2 + 0.5, fwhm: e.fwhm * 2 })) };
  } else etoiles = mesurerEtoiles(d, w, h, fond, { saturation });
  return { ...fond, can, saturation, ...etoiles, largeur: w, hauteur: h };
}

/**
 * Interprétation physique. `p` : paramètres du simulateur (optique, QE, filtre, couleur…).
 * gain en e⁻/ADU natif, `can` : facteur d'échelle des données, biais en ADU (dans l'échelle du fichier).
 */
export function interpreter(m, { p, gain, biais = 0, poseS, can = 1 }) {
  const g = gain / can; // e⁻ par ADU du fichier
  const ech = O.echantillonnage(p.pixel * p.binning, p.focale);
  if (!(poseS > 0) || !(gain > 0)) throw new RangeError('pose et gain doivent être positifs');
  const fondE = Math.max(0, (m.med - biais) * g) / poseS; // e⁻/s/px
  const ref = fluxSurface(p, 0, ech);
  const sqm = fondE > 0 ? -2.5 * Math.log10(fondE / ref) : null;
  const bruitE = m.sigma * g;
  const dark = p.dark * p.binning ** 2 * poseS;
  const attendu = Math.sqrt(fondE * poseS + dark + p.rn ** 2);
  const rnApparent = Math.sqrt(Math.max(0, bruitE ** 2 - fondE * poseS - dark));
  const fwhm = m.fwhmPx != null ? m.fwhmPx * ech : null;
  const diffraction = 116.9 / p.ouverture;
  const seeing = fwhm != null ? Math.sqrt(Math.max(0, fwhm ** 2 - diffraction ** 2)) : null;
  return {
    ech, fondE, fondParPose: fondE * poseS, sqm, bortle: sqm != null ? bortleDepuisSqm(sqm) : null,
    bruitE, bruitAttendu: attendu, rnApparent, fwhm, seeing, fwhmModele: fwhmArcsec({ ...p, suivi: 'suivi' }),
    fractionPuits: (m.med * g) / (p.puits * p.binning ** 2),
  };
}

/** Classe de Bortle la plus proche d'une valeur SQM. */
export function bortleDepuisSqm(sqm) {
  let best = 1; let ecart = Infinity;
  for (const [b, v] of Object.entries(O.BORTLE_SQM)) if (Math.abs(v - sqm) < ecart) { ecart = Math.abs(v - sqm); best = +b; }
  return best;
}
