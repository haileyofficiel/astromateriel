import test from 'node:test';
import assert from 'node:assert/strict';
import { deprojeter, coinsPanneaux, urlImageCiel, releveAdapte, lienAladin } from '../js/ui/ciel.js';
import { projeter, champConfig } from '../js/ui/cadrage.js';
import { separation } from '../js/calc/planning.js';
import { proche } from './helpers.mjs';

test('projection gnomonique : aller-retour exact, y compris près du pôle et du méridien 0 h', () => {
  for (const [ra0, dec0] of [[0.712, 41.27], [23.98, -5], [5.6, 89], [12, -60]]) {
    for (const [dx, dy] of [[0, 0], [1.5, -0.7], [-3, 2], [0.01, 0.02]]) {
      const p = deprojeter(dx, dy, ra0, dec0);
      const q = projeter(p.ra, p.dec, ra0, dec0);
      proche(assert, q.x, dx, 1e-9, `x (${ra0}, ${dec0})`);
      proche(assert, q.y, dy, 1e-9, `y (${ra0}, ${dec0})`);
    }
  }
});

test('orientation : x positif = ouest (RA décroissante), y positif = nord', () => {
  const ouest = deprojeter(1, 0, 6, 0);
  assert.ok(ouest.ra < 6);
  const nord = deprojeter(0, 1, 6, 0);
  assert.ok(nord.dec > 0);
});

test('coins d\'un champ : dimensions angulaires conservées, rotation de 90° qui échange largeur et hauteur', () => {
  const fov = { l: 3, h: 2 };
  const [c] = coinsPanneaux({ fov, ra0H: 0.712, dec0Deg: 41.27 });
  const larg = separation(c[0].ra, c[0].dec, c[1].ra, c[1].dec);
  const haut = separation(c[1].ra, c[1].dec, c[2].ra, c[2].dec);
  proche(assert, larg, 3, 0.02, 'largeur');
  proche(assert, haut, 2, 0.02, 'hauteur');
  // Coin 0 = haut-gauche : au nord et à l'est (RA plus grande) du centre
  assert.ok(c[0].dec > 41.27 && c[0].ra > 0.712);
  const [r] = coinsPanneaux({ fov, rotation: 90, ra0H: 0.712, dec0Deg: 41.27 });
  proche(assert, separation(r[0].ra, r[0].dec, r[1].ra, r[1].dec), 3, 0.02);
  // après 90°, le bord de 3° est orienté nord-sud
  assert.ok(Math.abs(r[0].dec - r[1].dec) > 2.5);
  assert.equal(coinsPanneaux({ fov, cols: 3, rows: 2, recouvrement: 0.15, ra0H: 1, dec0Deg: 0 }).length, 6);
});

test('URL hips2fits : image carrée, TAN, ICRS, RA en degrés, relevé grand champ au-delà de 20°', () => {
  const u = new URL(urlImageCiel({ raH: 0.712, decDeg: 41.269, fovDeg: 3.2, taillePx: 800 }));
  assert.equal(u.origin + u.pathname, 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits');
  const q = Object.fromEntries(u.searchParams);
  assert.equal(q.width, '800'); assert.equal(q.height, '800');
  assert.equal(q.projection, 'TAN'); assert.equal(q.coordsys, 'icrs'); assert.equal(q.format, 'jpg');
  proche(assert, +q.ra, 10.68, 1e-6); proche(assert, +q.dec, 41.269, 1e-6); proche(assert, +q.fov, 3.2, 1e-6);
  assert.equal(q.hips, 'CDS/P/DSS2/color');
  assert.equal(releveAdapte('CDS/P/DSS2/color', 40), 'CDS/P/Mellinger/color');
  assert.equal(releveAdapte('CDS/P/DSS2/color', 5), 'CDS/P/DSS2/color');
  assert.match(lienAladin({ raH: 0.712, decDeg: 41.27, fovDeg: 2 }), /^https:\/\/aladin\.cds\.unistra\.fr\/AladinLite\/\?target=10\.68000\+%2B41\.27000/);
});

test('champ d\'une configuration', () => {
  assert.equal(champConfig({ camera: null }), null);
});
