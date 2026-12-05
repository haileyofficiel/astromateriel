// Cohérence des fichiers de l'application : service worker, traductions, météo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { racine } from './helpers.mjs';
import { FR, EN } from '../js/i18n-vues.js';
import { heuresNuit, resumeMeteo, urlMeteo } from '../js/ui/meteo.js';

function fichiers(dir) {
  return fs.readdirSync(path.join(racine, dir), { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? fichiers(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
}

test('le service worker pré-cache tous les fichiers servis, et seulement des fichiers existants', () => {
  const sw = fs.readFileSync(path.join(racine, 'sw.js'), 'utf8');
  const liste = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  for (const f of liste) assert.ok(fs.existsSync(path.join(racine, f)), `absent : ${f}`);
  const attendus = [...fichiers('js'), ...fichiers('data'), ...fichiers('icons'), ...fichiers('fonts').filter((f) => f.endsWith('.woff2')), 'css/style.css', 'index.html', 'manifest.webmanifest'];
  for (const f of attendus) assert.ok(liste.includes(f), `non pré-caché : ${f} (ajoutez-le à sw.js et changez VERSION)`);
});

test('traductions des vues : mêmes clés en français et en anglais', () => {
  assert.deepEqual(Object.keys(FR).sort(), Object.keys(EN).sort());
});

test('météo : URL arrondie à 0,01° et extraction des heures de la nuit', () => {
  const u = new URL(urlMeteo(45.76412, 4.83571));
  assert.equal(u.searchParams.get('latitude'), '45.76');
  assert.equal(u.searchParams.get('longitude'), '4.84');
  const t0 = Date.UTC(2026, 8, 10, 18) / 1000;
  const n = 18;
  const serie = (f) => Array.from({ length: n }, (_, i) => f(i));
  const json = { hourly: { time: serie((i) => t0 + i * 3600), cloud_cover: serie((i) => (i < 9 ? 0 : 100)), cloud_cover_low: serie(() => 0), cloud_cover_mid: serie(() => 0),
    cloud_cover_high: serie(() => 0), relative_humidity_2m: serie(() => 90), dew_point_2m: serie(() => 9), temperature_2m: serie((i) => (i === 4 ? 10 : 15)), wind_speed_10m: serie(() => 5), wind_gusts_10m: serie(() => 10) } };
  const h = heuresNuit(json, new Date((t0 + 2 * 3600) * 1000), new Date((t0 + 11 * 3600) * 1000));
  assert.equal(h.length, 10);
  assert.ok(h.find((x) => x.temp === 10).risqueBuee);
  const r = resumeMeteo(h);
  assert.equal(r.degagees, 7);
  assert.equal(r.qualite, 'partiel');
  assert.ok(r.buee);
});
