// Cas de référence calculés à la main (voir docs/formules.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../js/calc/optics.js';
import { proche } from './helpers.mjs';

test('échantillonnage : ASI2600MC (3,76 µm) sur 250 mm = 3,102 ″/px', () => {
  // 206,265 × 3,76 / 250 = 3,10222
  proche(assert, O.echantillonnage(3.76, 250), 3.10222, 1e-4);
});

test('échantillonnage : Canon 6D (6,55 µm) sur 2032 mm = 0,665 ″/px', () => {
  // 206,265 × 6,55 / 2032 = 0,66488
  proche(assert, O.echantillonnage(6.55, 2032), 0.66488, 1e-4);
});

test('champ : capteur APS-C 23,5 × 15,7 mm à 250 mm = 5,382° × 3,597°', () => {
  // 2 × atan(23,5 / 500) = 2 × 2,69089° ; 2 × atan(15,7 / 500) = 2 × 1,79853°
  proche(assert, O.fovDeg(23.5, 250), 5.38178, 1e-4);
  proche(assert, O.fovDeg(15.7, 250), 3.59706, 1e-4);
});

test('champ : plein format 36 mm à 14 mm ≈ 104,25° (grand angle, formule exacte et non approchée)', () => {
  proche(assert, O.fovDeg(36, 14), 104.25, 0.01);
});

test('NPF : f/2, 5,93 µm, 135 mm, δ = 0° → 1,836 s ; δ = 60° → double', () => {
  // (35 × 2 + 30 × 5,93) / 135 = 247,9 / 135 = 1,83630
  proche(assert, O.poseMaxNPF({ N: 2, pixelUm: 5.93, focalMm: 135, decDeg: 0 }), 1.83630, 1e-4);
  proche(assert, O.poseMaxNPF({ N: 2, pixelUm: 5.93, focalMm: 135, decDeg: 60 }), 3.67259, 1e-4);
});

test('NPF : borné près du pôle (pas de division par zéro)', () => {
  const t = O.poseMaxNPF({ N: 2.8, pixelUm: 4, focalMm: 14, decDeg: 90 });
  assert.ok(Number.isFinite(t) && t > 0);
});

test('trainée : 15,04 ″/s × cos δ × t / É', () => {
  // δ = 0, t = 10 s, É = 9,06 ″/px → 150,41 / 9,06 = 16,60 px
  proche(assert, O.traineePx(O.vitesseFixe(0), 10, 9.06), 16.6015, 1e-3);
  proche(assert, O.vitesseFixe(60), 7.5205, 1e-4);
  // Pose max pour 1 px = É / v
  proche(assert, O.poseMaxPourTrainee(O.vitesseFixe(0), 9.06, 1), 0.60235, 1e-4);
});

test('suivi non guidé : 2π × 25″ / 600 s = 0,2618 ″/s', () => {
  proche(assert, O.vitesseSuivi(25, 600), 0.261799, 1e-6);
});

test('rotation de champ nulle plein est/ouest, maximale au méridien', () => {
  assert.ok(O.rotationChamp({ latDeg: 45, azDeg: 90, altDeg: 30 }) < 1e-12);
  // Au méridien sud, h = 45°, φ = 45° : Ω cos45 / cos45 = Ω
  proche(assert, O.rotationChamp({ latDeg: 45, azDeg: 180, altDeg: 45 }), 7.2921159e-5, 1e-10);
});

test('magnitude limite : référence, ouverture ×2, pose ×4, ciel plus clair', () => {
  proche(assert, O.magnitudeLimite({ D_mm: 80, poseS: 60, sqm: 21 }), 16.0, 1e-9);
  proche(assert, O.magnitudeLimite({ D_mm: 160, poseS: 60, sqm: 21 }), 16 + 2.5 * Math.log10(4), 1e-9);
  proche(assert, O.magnitudeLimite({ D_mm: 80, poseS: 240, sqm: 21 }), 16 + 2.5 * Math.log10(4), 1e-9);
  proche(assert, O.magnitudeLimite({ D_mm: 80, poseS: 60, sqm: 19 }), 15.0, 1e-9);
});

test('brillance de surface : m = 10 sur 1′ × 1′ → 18,61 mag/″²', () => {
  // aire = π/4 × 60 × 60 = 2827,43 ″² → 10 + 2,5 log10(2827,43) = 18,6283
  proche(assert, O.brillanceSurface(10, 1, 1), 18.6283, 1e-3);
});

test('saturation : cohérence entre magnitude de saturation et pose de saturation', () => {
  const p = { puitsE: 50000, D_mm: 72, obstructionPct: 0, fwhmPx: 2.5 };
  const tSat = O.poseSaturation({ ...p, magnitude: 6 });
  proche(assert, O.magnitudeSaturation({ ...p, poseS: tSat }), 6, 1e-9);
  // Une étoile 5 magnitudes plus faible sature 100 fois plus tard
  proche(assert, O.poseSaturation({ ...p, magnitude: 11 }) / tSat, 100, 1e-6);
});

test('fraction du flux dans le pixel central', () => {
  assert.ok(O.fractionPixelCentral(0.3) > 0.99);
  const fwhm = 10;
  const sigma = fwhm / 2.3548;
  proche(assert, O.fractionPixelCentral(fwhm), 1 / (2 * Math.PI * sigma * sigma), 2e-4);
});

test('diamètre apparent de la Lune à 384 400 km ≈ 31,1′', () => {
  proche(assert, O.diametreApparent(1737.4, 384400 / 1.495978707e8) / 60, 31.07, 0.02);
});
