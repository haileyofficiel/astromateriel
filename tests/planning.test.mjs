import test from 'node:test';
import assert from 'node:assert/strict';
import { preparerNuit, fenetreObservation, planifierNuit, hauteurAzimut, separation } from '../js/calc/planning.js';
import { altAz } from '../js/calc/astro.js';
import { eq, cible, cibles, proche } from './helpers.mjs';

const LYON = { lat: 45.764, lon: 4.8357, altitude_m: 170, fuseau: 'Europe/Paris' };
const nuit = preparerNuit(LYON, '2026-09-10');
const config = { camera: eq('zwo-asi2600mc-pro'), optique: eq('william-optics-redcat-51'), monture: eq('skywatcher-heq5-pro') };

test('préparation de la nuit : midi → midi, nuit astronomique plausible à Lyon en septembre', () => {
  assert.equal(nuit.echantillons.length, 24 * 12 + 1);
  assert.ok(nuit.nuitAstro, 'nuit noire attendue');
  proche(assert, nuit.nuitAstro.heures, 7.6, 0.6, 'durée de nuit noire');
  assert.ok(nuit.luneFraction >= 0 && nuit.luneFraction <= 1);
});

test('hauteur rapide (angle horaire) cohérente avec astronomy-engine à < 0,2°', () => {
  const m31 = cible('m31');
  const f = fenetreObservation(m31, nuit);
  for (const k of [60, 120, 180, 240]) {
    const p = f.points[k];
    const ref = altAz(m31, p.t, LYON);
    proche(assert, p.alt, ref.alt, 0.2, `alt à ${p.t.toISOString()}`);
    if (ref.alt > 5 && ref.alt < 85) proche(assert, p.az, ref.az, 0.3, 'azimut');
  }
});

test('fenêtre : M31 longuement observable, horizon local qui masque le sud', () => {
  const f = fenetreObservation(cible('m31'), nuit);
  assert.ok(f.heures > 6, `M31 ${f.heures} h`);
  assert.ok(f.intervalles.length >= 1);
  assert.ok(f.altMax > 80);
  // Fomalhaut (δ ≈ −30°) culmine au sud à ~14° depuis Lyon : jamais au-dessus de 30°
  const fo = fenetreObservation(cible('fomalhaut'), nuit);
  assert.equal(fo.heures, 0);
  // Un horizon de 50° au sud réduit la fenêtre d'une cible culminant au sud
  const m15 = cible('m15');
  const libre = fenetreObservation(m15, nuit);
  const masque = fenetreObservation(m15, nuit, { horizon: [0, 0, 0, 50, 50, 50, 0, 0] });
  assert.ok(masque.heures < libre.heures, `${masque.heures} < ${libre.heures}`);
});

test('géométrie : hauteur au méridien = 90 − |φ − δ| (+ réfraction) et séparation', () => {
  const { alt, az } = hauteurAzimut(0, 20, 45);
  proche(assert, alt, 65, 0.02);
  proche(assert, az, 180, 1e-6);
  proche(assert, separation(0, 0, 6, 0), 90, 1e-9);
  proche(assert, separation(5, 89.9, 17, 89.9), 0.2, 1e-6);
});

test('planification : classement complet en moins d\'une seconde, scores bornés et triés', () => {
  const t0 = performance.now();
  const r = planifierNuit({ cibles, config, nuit, options: { bortle: 4 } });
  const ms = performance.now() - t0;
  assert.ok(ms < 1000, `${ms} ms`);
  assert.equal(r.length, cibles.length - 1); // tout sauf le Soleil
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].score >= r[i].score);
  for (const x of r) assert.ok(x.score >= 0 && x.score <= 100);
  const m31 = r.find((x) => x.cible.id === 'm31');
  assert.ok(m31.score > 60, `M31 ${m31.score}`);
  assert.ok(m31.expo && m31.expo.heures > 0);
});
