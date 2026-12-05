import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCoordonnees, formatDMS, fuseauApproximatif, hauteurHorizon, distanceKm, fuseauValide } from '../js/calc/geo.js';
import { proche } from './helpers.mjs';

const LYON = { lat: 45.764, lon: 4.8357 };
const cas = [
  ['45.764, 4.8357', LYON],
  ['45,764 4,8357', LYON],
  ['45,764 ; 4,8357', LYON],
  ['-33.8568 151.2153', { lat: -33.8568, lon: 151.2153 }],
  ['45°45\'50.4"N 4°50\'8.5"E', { lat: 45.764, lon: 4.83569 }],
  ['N 45° 45.840\' E 004° 50.142\'', { lat: 45.764, lon: 4.8357 }],
  ['45 45 50.4 N, 4 50 8.5 W', { lat: 45.764, lon: -4.83569 }],
  ['33°51′24″S 151°12′55″E', { lat: -33.85667, lon: 151.21528 }],
  ['44°06\'00"N 5°54\'00"O', { lat: 44.1, lon: -5.9 }],
  ['https://www.google.com/maps/@45.764,4.8357,15z', LYON],
  ['https://maps.google.com/?q=45.764,4.8357', LYON],
  ['https://www.google.com/maps/place/X/data=!3d45.764!4d4.8357', LYON],
  ['https://www.openstreetmap.org/#map=15/45.764/4.8357', LYON],
  ['https://www.openstreetmap.org/?mlat=45.764&mlon=4.8357', LYON],
  ['geo:45.764,4.8357', LYON],
];

test('parseCoordonnees : formats décimaux, DMS, liens de cartes', () => {
  for (const [saisie, attendu] of cas) {
    const r = parseCoordonnees(saisie);
    assert.ok(r, `non reconnu : ${saisie}`);
    proche(assert, r.lat, attendu.lat, 1e-4, `${saisie} lat`);
    proche(assert, r.lon, attendu.lon, 1e-4, `${saisie} lon`);
  }
});

test('parseCoordonnees : refuse les saisies invalides', () => {
  for (const s of ['', 'Lyon', '95, 10', '45, 200', '45°70\'N 4°E', '1 2 3']) assert.equal(parseCoordonnees(s), null, s);
});

test('formatDMS et fuseau approximatif', () => {
  assert.equal(formatDMS(45.764, 'lat'), '45°45′50,4″ N');
  assert.equal(formatDMS(-4.8357, 'lon'), '4°50′08,5″ W');
  assert.equal(formatDMS(10.999999, 'lat'), '11°00′00,0″ N');
  assert.equal(fuseauApproximatif(4.8), 'Etc/UTC');
  assert.equal(fuseauApproximatif(151), 'Etc/GMT-10');
  assert.equal(fuseauApproximatif(-74), 'Etc/GMT+5');
  assert.ok(fuseauValide('Europe/Paris'));
  assert.ok(!fuseauValide('Mars/Olympus'));
});

test('horizon local : interpolation circulaire entre les 8 directions', () => {
  const p = [10, 0, 0, 0, 40, 0, 0, 20];
  assert.equal(hauteurHorizon(p, 0), 10);
  assert.equal(hauteurHorizon(p, 180), 40);
  assert.equal(hauteurHorizon(p, 157.5), 20);
  assert.equal(hauteurHorizon(p, 337.5), 15); // entre NO (20) et N (10)
  assert.equal(hauteurHorizon(p, 360 + 180), 40);
  assert.equal(hauteurHorizon(null, 100), 0);
});

test('distance orthodromique Lyon – Paris ≈ 392 km', () => {
  proche(assert, distanceKm(LYON, { lat: 48.8566, lon: 2.3522 }), 392, 3);
});
