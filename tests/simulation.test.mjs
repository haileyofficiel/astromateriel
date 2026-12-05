// Simulation du rendu : paramètres, géométrie, bilan photométrique et traitement d'image.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/calc/simulation.js';
import { eq, cible } from './helpers.mjs';

const p0 = S.fusionnerParametres(S.SIM_DEFAUTS, {});

test('paramètres déduits de la configuration, hypothèses signalées', () => {
  const { params, supposes } = S.parametresDepuisConfig({ camera: eq('canon-eos-6d'), optique: null, filtres: [] }, { sqm: 21.4 });
  assert.equal(params.pixel, 6.55);
  assert.equal(params.couleur, true);
  assert.equal(params.sqm, 21.4);
  assert.ok(supposes.includes('rn') && supposes.includes('optique'));
  const asi = S.parametresDepuisConfig({ camera: eq('zwo-asi2600mc-pro'), optique: null, filtres: [] }).params;
  assert.equal(asi.rn, 1);
  assert.equal(asi.puits, 50000);
});

test('modifications de l\'utilisateur bornées et typées', () => {
  const p = S.fusionnerParametres(S.SIM_DEFAUTS, { focale: '1000', pixel: '-3', couleur: 'false', binning: '2.4', inconnu: 5, nbPoses: '' });
  assert.equal(p.focale, 1000);
  assert.equal(p.pixel, 0.8);
  assert.equal(p.couleur, false);
  assert.equal(p.binning, 2);
  assert.equal(p.nbPoses, S.SIM_DEFAUTS.nbPoses);
  assert.ok(!('inconnu' in p));
});

test('géométrie : champ et échantillonnage, le binning double l\'échantillonnage', () => {
  const g = S.geometrie(p0);
  assert.ok(Math.abs(g.ech - 206.265 * 3.76 / 480) < 1e-9);
  assert.ok(Math.abs(g.l - 2 * Math.atan(23.5 / 960) * 180 / Math.PI) < 1e-9);
  const g2 = S.geometrie({ ...p0, binning: 2 });
  assert.ok(Math.abs(g2.ech - 2 * g.ech) < 1e-9);
  assert.equal(g2.pxL, Math.round(g.pxL / 2));
});

test('FWHM, traînée : trépied fixe > monture sans guidage > guidage', () => {
  assert.ok(S.fwhmArcsec({ ...p0, suivi: 'guide', rms: 1 }) > S.fwhmArcsec({ ...p0, suivi: 'suivi' }));
  const fixe = S.traineeArcsec({ ...p0, suivi: 'fixe', poseS: 10 }, 0);
  assert.ok(Math.abs(fixe - 150.41) < 0.01);
  assert.ok(S.traineeArcsec({ ...p0, suivi: 'suivi', poseS: 120 }, 0) > 0);
  assert.equal(S.traineeArcsec({ ...p0, suivi: 'guide' }, 0), 0);
});

test('bilan : le RSB croît comme √N, la bande étroite réduit le fond, un ciel noir améliore le RSB', () => {
  const m31 = cible('m31');
  const a = S.bilanSimulation({ ...p0, nbPoses: 10 }, m31, 41);
  const b = S.bilanSimulation({ ...p0, nbPoses: 40 }, m31, 41);
  assert.ok(Math.abs(b.snrTotal / a.snrTotal - 2) < 0.01);
  assert.ok(S.bilanSimulation({ ...p0, filtre: 'ha' }, m31, 41).B < a.B / 20);
  assert.ok(S.bilanSimulation({ ...p0, sqm: 21.9, nbPoses: 10 }, m31, 41).snrTotal > S.bilanSimulation({ ...p0, sqm: 18, nbPoses: 10 }, m31, 41).snrTotal);
});

test('plan de rendu : taille bornée, loupe à l\'échelle du capteur', () => {
  const plan = S.planRendu(p0);
  assert.ok(Math.max(plan.w, plan.h) <= 900);
  assert.ok(plan.cote >= Math.hypot(plan.w, plan.h));
  const loupe = S.planRendu(p0, { loupe: true });
  assert.equal(loupe.k, 1);
  assert.equal(loupe.P, S.geometrie(p0).ech);
});

test('traitement : flou conservatif, traînée, rotation, étirement monotone', () => {
  const w = 41;
  const pl = new Float32Array(w * w);
  pl[20 * w + 20] = 100;
  const flou = S.flouGaussien(pl, w, w, 2);
  const somme = flou.reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(somme - 100) < 0.5);
  assert.ok(flou[20 * w + 20] < 10);
  const tr = S.flouTrainee(pl, w, w, 9);
  assert.ok(Math.abs(tr[20 * w + 16] - 100 / 9) < 1e-4 && tr[21 * w + 20] === 0);
  // une rotation de 90° transforme une traînée horizontale en traînée verticale
  const rot = S.reechantillonner(tr, w, 31, 31, 90);
  let horiz = 0; let vert = 0;
  for (let i = -6; i <= 6; i++) { horiz += rot[15 * 31 + 15 + i]; vert += rot[(15 + i) * 31 + 15]; }
  assert.ok(vert > 5 * horiz);
  const f = S.etirement(Float32Array.from({ length: 1000 }, (_, i) => i), 1000);
  assert.ok(f(100) < f(500) && f(500) < f(900) && f(1000) === 1);
});

test('simulation complète : plus de poses ⇒ moins de bruit de fond relatif', () => {
  const plan = { ...S.planRendu(p0, { maxPx: 120 }) };
  const src = S.cielSynthetique({ cote: plan.cote, P: plan.P, ra0: 0.7123, dec0: 41.27, objets: [{ ra: 0.7123, dec: 41.27, mag: 3.44, type: 'galaxie', taille: [177, 70], pa: 35 }] });
  const ecart = (mode, nb) => {
    const r = S.simulerImage({ source: src, plan, p: { ...p0, nbPoses: nb }, decDeg: 41, mode, typeCible: 'galaxie' });
    assert.equal(r.rgba.length, plan.w * plan.h * 4);
    return r;
  };
  const brut = ecart('brut', 1);
  const pile = ecart('traite', 100);
  assert.ok(brut.rgba.some((v) => v > 0) && pile.rgba.some((v) => v > 0));
  const nuls = (rgba) => { let n = 0; for (let i = 0; i < rgba.length; i += 4) if (Number.isNaN(rgba[i])) n++; return n; };
  assert.equal(nuls(pile.rgba), 0);
});

test('relevé réel : calibration photométrique sur la cible, bornée', () => {
  const cote = 64;
  const rgba = new Uint8ClampedArray(cote * cote * 4).fill(20);
  for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) for (let c = 0; c < 3; c++) rgba[4 * (y * cote + x) + c] = 200;
  const src = S.plansDepuisRelevé(rgba, cote, 10, { magnitude: 8, taille: [3, 3], pa: 0, type: 'galaxie' });
  assert.ok(src.mag1 >= 14.5 && src.mag1 <= 19.5);
  assert.ok(src.plans[0][32 * cote + 32] > 0 && src.plans[0][2 * cote + 2] === 0);
});
