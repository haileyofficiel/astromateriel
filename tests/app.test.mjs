// Cohérence des fichiers de l'application : service worker, traductions, météo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { racine } from './helpers.mjs';
import { FR, EN } from '../js/i18n-vues.js';
import { heuresNuit, resumeMeteo, urlMeteo } from '../js/ui/meteo.js';
import { swAJour } from '../scripts/build/maj-sw.mjs';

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

test('le service worker est à jour : liste et empreinte de version (sinon : npm run sw)', () => {
  const sw = fs.readFileSync(path.join(racine, 'sw.js'), 'utf8');
  const { contenu, version } = swAJour();
  assert.match(version, /^astromateriel-[0-9a-f]{12}$/);
  assert.equal(sw, contenu, 'sw.js n\'est pas à jour : lancez « npm run sw » après toute modification d\'un fichier servi');
  // Garde-fous de comportement : pas de purge des caches d'autres sites du même domaine, repli hors ligne réservé aux navigations.
  assert.match(sw, /k\.startsWith\(PREFIXE\) && k !== VERSION/);
  assert.match(sw, /req\.mode === 'navigate'/);
  assert.doesNotMatch(sw, /install[\s\S]{0,400}skipWaiting/);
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

/** Clés d'objets littéraux écrites deux fois dans un même objet (la seconde écrase la première sans erreur). */
function clesEnDouble(src) {
  const doubles = [];
  const pile = [];
  let prec = '';
  let i = 0;
  const sauterChaine = (q) => { i += 1; while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1; i += 1; };
  const sauterGabarit = () => {
    i += 1;
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') i += 2;
      else if (src[i] === '$' && src[i + 1] === '{') { i += 2; let p = 1; while (i < src.length && p > 0) { const c = src[i]; if (c === '`') sauterGabarit(); else if (c === "'" || c === '"') sauterChaine(c); else { if (c === '{') p += 1; if (c === '}') p -= 1; i += 1; } } }
      else i += 1;
    }
    i += 1;
  };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    if (c === '`') { sauterGabarit(); prec = 'v'; continue; }
    if (c === "'" || c === '"' || /[A-Za-z_$]/.test(c)) {
      const debut = i;
      let cle;
      if (c === "'" || c === '"') { sauterChaine(c); cle = src.slice(debut + 1, i - 1); } else { while (/[\w$]/.test(src[i] || '')) i += 1; cle = src.slice(debut, i); }
      let j = i; while (/\s/.test(src[j] || '')) j += 1;
      if ((prec === '{' || prec === ',') && src[j] === ':' && pile.length) {
        const vues = pile[pile.length - 1];
        if (vues.has(cle)) doubles.push(cle); else vues.add(cle);
      }
      prec = 'v'; continue;
    }
    if (c === '{') pile.push(new Set());
    if (c === '}') pile.pop();
    prec = c; i += 1;
  }
  return doubles;
}

test('traductions : aucune clé écrite deux fois dans un même dictionnaire', () => {
  assert.deepEqual(clesEnDouble("const a = { x: 1, y: `a ${b ? 'c' : `d`} e`, x: 2, z: { x: 3 } };"), ['x']);
  for (const f of ['js/i18n.js', 'js/i18n-vues.js']) {
    assert.deepEqual(clesEnDouble(fs.readFileSync(path.join(racine, f), 'utf8')), [], `clés en double dans ${f}`);
  }
});

test('traductions : toutes les clés littérales passées à t() existent en français et en anglais', async () => {
  const { cleExiste } = await import('../js/i18n.js');
  const cles = new Set();
  for (const f of fichiers('js').filter((x) => x.endsWith('.js') && !x.includes('/vendor/'))) {
    const src = fs.readFileSync(path.join(racine, f), 'utf8');
    for (const m of src.matchAll(/(?<![\w.$])t\('([a-z0-9_.-]+)'/g)) cles.add(m[1]);
  }
  assert.ok(cles.size > 200, `seulement ${cles.size} clés trouvées`);
  for (const l of ['fr', 'en']) assert.deepEqual([...cles].filter((k) => !cleExiste(k, l)), [], `clés absentes (${l})`);
});

test('configuration : toute entrée est ramenée à une configuration bien formée, sans tableau partagé', async () => {
  const { configPropre, CONFIG_VIDE } = await import('../js/ui/core.js');
  assert.deepEqual(configPropre(), CONFIG_VIDE);
  for (const mauvais of [null, 'texte', 42, [1, 2], { filtreIds: 'x', cameraId: 7, focaleZoom: '200' }]) assert.deepEqual(configPropre(mauvais), CONFIG_VIDE);
  const source = { cameraId: 'a', filtreIds: ['f1', 'f1', 3, 'f2'], focaleZoom: 200, inconnu: true };
  const c = configPropre(source);
  assert.deepEqual(c, { ...CONFIG_VIDE, cameraId: 'a', filtreIds: ['f1', 'f2'], focaleZoom: 200 });
  c.filtreIds.push('f3');
  assert.equal(source.filtreIds.length, 4, 'la liste de filtres est copiée, pas partagée');
});

test('sauvegarde importée : seuls les éléments valides sont repris', async () => {
  const { state } = await import('../js/ui/core.js');
  const { importerDonnees, equipementPersoValide } = await import('../js/ui/materiel.js');
  state.data = { equipements: [], cibles: [], lieux: [] };
  state.configsSauvees = []; state.sites = []; state.materielPerso = []; state.possedes = [];
  assert.throws(() => importerDonnees({ format: 'autre' }));
  const r = importerDonnees({
    format: 'astromateriel-sauvegarde', configs: { length: 3 }, possedes: ['a', 5, 'a'],
    sites: [{ id: 's1', nom: 'Col', lat: 45, lon: 6, altitude_m: 2000, fuseau: 'Europe/Paris', bortle: 3, horizon: [0, 0, 10, 0, 0, 0, 0, 0] }, { id: 's2', lat: 'x', lon: 1 }, { id: 's3', lat: 10, lon: 20, fuseau: 'Nulle/Part', horizon: 'x' }],
    materielPerso: [{ id: 'perso-telescope-1', type: 'telescope', marque: 'M', modele: 'T', specs: { ouverture_mm: 80, focale_mm: 480, poids_kg: 'lourd' } }, { id: 'perso-x', type: 'constructor', specs: {} }, { id: 'perso-monture-1', type: 'monture', specs: {} }],
  });
  assert.deepEqual(r, { configs: 0, sites: 2, materiel: 1, possedes: 1 });
  assert.equal(state.sites[1].fuseau, 'Etc/GMT-1');
  assert.deepEqual(state.sites[1].horizon, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(state.materielPerso[0].specs.rapport_f, 6);
  assert.equal(state.materielPerso[0].specs.poids_kg, null);
  assert.equal(equipementPersoValide({ id: 'perso-a', type: 'toString', specs: {} }), null);
});
