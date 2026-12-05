import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/calc/astro.js';
import { cible, proche, LYON } from './helpers.mjs';

test('heure locale → UTC (été, hiver, autre fuseau)', () => {
  assert.equal(S.heureLocaleVersUtc('2026-08-15', '23:00', 'Europe/Paris').toISOString(), '2026-08-15T21:00:00.000Z');
  assert.equal(S.heureLocaleVersUtc('2026-01-15', '23:00', 'Europe/Paris').toISOString(), '2026-01-15T22:00:00.000Z');
  assert.equal(S.heureLocaleVersUtc('2026-03-01', '21:30', 'America/Santiago').toISOString(), '2026-03-02T00:30:00.000Z');
});

test('Véga à Lyon : culmination à 90° − φ + δ ≈ 83,0°', () => {
  const v = S.visibilite(cible('vega'), new Date('2026-08-15T21:00:00Z'), LYON);
  // 90 − 45,764 + 38,78 (+ précession ~0,03°, réfraction ~0,01°)
  proche(assert, v.altitudeCulmination, 83.05, 0.1);
  assert.equal(v.circumpolaire, false);
  assert.equal(v.jamaisVisible, false);
  // Culmination le 15 août vers 20 h 41 UTC
  proche(assert, v.culmination.getTime(), Date.parse('2026-08-15T20:41:00Z'), 5 * 60e3);
});

test('étoile polaire circumpolaire, Canopus jamais visible depuis Lyon', () => {
  const d = new Date('2026-08-15T21:00:00Z');
  assert.equal(S.visibilite(cible('polaris'), d, LYON).circumpolaire, true);
  const can = S.visibilite(cible('canopus'), d, LYON);
  assert.equal(can.jamaisVisible, true);
  assert.equal(can.lever, null);
});

test('altitude cohérente avec la formule sphérique (cible de coordonnées fixes)', () => {
  // Contrôle indépendant : h = asin(sin φ sin δ + cos φ cos δ cos H), au moment de la culmination H = 0
  const vega = cible('vega');
  const v = S.visibilite(vega, new Date('2026-08-15T21:00:00Z'), LYON);
  const a = S.altAz(vega, v.culmination, LYON);
  proche(assert, a.alt, v.altitudeCulmination, 0.01);
  proche(assert, a.az, 180, 0.5);
});

test('phase lunaire : pleine Lune du 23 avril 2024, nouvelle Lune du 8 avril 2024', () => {
  const pleine = S.lune(new Date('2024-04-23T23:49:00Z'), LYON);
  assert.ok(pleine.fraction > 0.99, `fraction ${pleine.fraction}`);
  proche(assert, pleine.phaseAngle, 180, 1);
  const nouvelle = S.lune(new Date('2024-04-08T18:21:00Z'), LYON);
  assert.ok(nouvelle.fraction < 0.01, `fraction ${nouvelle.fraction}`);
});

test('Soleil à Lyon au solstice : hauteur maximale ≈ 90 − 45,76 + 23,44 = 67,7°', () => {
  let max = -90;
  for (let m = 0; m < 120; m += 2) {
    const d = new Date(Date.parse('2026-06-21T10:45:00Z') + m * 60e3);
    max = Math.max(max, S.soleil(d, LYON).alt);
  }
  proche(assert, max, 67.69, 0.1);
});

test('nuit astronomique encadrant une soirée d\'août à Lyon', () => {
  const n = S.nuitAstronomique(new Date('2026-08-15T21:00:00Z'), LYON);
  assert.ok(n.debut < new Date('2026-08-15T21:00:00Z') && n.fin > new Date('2026-08-15T21:00:00Z'));
  proche(assert, (n.fin - n.debut) / 3600e3, 6, 0.5);
});

test('planètes : magnitude et diamètre de Jupiter plausibles', () => {
  const p = S.proprietesCorps({ corps: 'jupiter' }, new Date('2026-08-15T21:00:00Z'), LYON);
  assert.ok(p.magnitude < -1.5 && p.magnitude > -3, `mag ${p.magnitude}`);
  assert.ok(p.diametreArcsec > 29 && p.diametreArcsec < 51, `diam ${p.diametreArcsec}`);
});
