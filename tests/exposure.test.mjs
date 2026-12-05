import test from 'node:test';
import assert from 'node:assert/strict';
import { fluxSurfaciqueParPixel, poseOptimale, rsb, integrationNecessaire, largeurBande, estimerExposition } from '../js/calc/exposure.js';
import { eq, cible, proche } from './helpers.mjs';

test('flux par pixel : calcul à la main', () => {
  // D = 100 mm, É = 2 ″/px, mono, 300 nm, mag 21 : 1,005e8 × 300 × 10^-8,4 × π·0,05² × 0,85 × 0,6 × 4
  const attendu = 1.005e8 * 300 * 10 ** -8.4 * Math.PI * 0.0025 * 0.85 * 0.6 * 4;
  proche(assert, fluxSurfaciqueParPixel({ mag: 21, nm: 300, D_mm: 100, ech: 2, couleur: false }), attendu, 1e-9);
  // obstruction 30 % : surface × (1 − 0,09) ; capteur couleur : ÷ 3
  proche(assert, fluxSurfaciqueParPixel({ mag: 21, nm: 300, D_mm: 100, ech: 2, couleur: true, obstructionPct: 30 }), attendu * 0.91 / 3, 1e-9);
});

test('pose optimale et intégration : cohérence entre RSB et T', () => {
  assert.equal(poseOptimale(2, 4), 10); // 10 × 4 / 4
  const p = { S: 0.5, B: 3, D: 0.01, RN: 1.5, t: 60 };
  const T = integrationNecessaire({ ...p, snr: 10 });
  proche(assert, rsb({ ...p, T }), 10, 1e-9);
});

test('largeur de bande : sans filtre, bande étroite, antipollution', () => {
  assert.deepEqual(largeurBande([]), { nm: 300, bandeEtroite: false });
  const etroit = { specs: { type_filtre: 'dual_band', bandes: [{ largeur_nm: 7 }, { largeur_nm: 7 }] } };
  assert.deepEqual(largeurBande([etroit]), { nm: 14, bandeEtroite: true });
});

test('estimation complète : M31, RedCat 51 + ASI2600MC, ciel Bortle 4', () => {
  const config = { camera: eq('zwo-asi2600mc-pro'), optique: eq('william-optics-redcat-51') };
  const e = estimerExposition({ config, cible: cible('m31'), sqm: 20.9 });
  assert.ok(e.tOpt > 5 && e.tOpt < 600, `t_opt ${e.tOpt}`);
  assert.ok(e.heures > 0 && e.heures < 20, `${e.heures} h`);
  assert.equal(e.nbPoses, Math.ceil(e.T / e.tPose));
  // Un ciel plus sombre allonge la pose optimale
  const sombre = estimerExposition({ config, cible: cible('m31'), sqm: 21.9 });
  assert.ok(sombre.tOpt > e.tOpt);
  // Plafond de suivi respecté
  const plafonne = estimerExposition({ config, cible: cible('m31'), sqm: 21.9, options: { tMax: 5 } });
  assert.equal(plafonne.tConseille, 5);
});
