// Catalogue étendu (OpenNGC complet, Stellarium, Hipparcos), recherche en ligne SIMBAD et matériel élargi.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { racine, equipements } from './helpers.mjs';
import { developperCibles, FICHIERS_CIBLES, rechercherCible, ciblesCatalogue } from '../js/data.js';
import { typeDepuisSimbad, requeteAdql, lireReponseTap, lireReponseSesame, cibleDepuisSimbad, cibleEnLigneValide } from '../js/ui/enligne.js';

const lire = (f) => JSON.parse(fs.readFileSync(path.join(racine, `data/targets/${f}.json`), 'utf8'));
const toutes = FICHIERS_CIBLES.flatMap((f) => developperCibles(lire(f)));

test('catalogue étendu : des milliers d\'objets, identifiants uniques, pas de doublon de la sélection', () => {
  assert.ok(toutes.length > 20000, `${toutes.length} cibles`);
  const ids = new Set(toutes.map((c) => c.id));
  assert.equal(ids.size, toutes.length);
  assert.equal(toutes.filter((c) => c.nom === 'M31' || (c.alias || []).includes('M31')).length, 1);
  for (const c of toutes.filter((x) => !x.corps)) {
    assert.ok(c.ascension_droite_h >= 0 && c.ascension_droite_h < 24 && Math.abs(c.declinaison_deg) <= 90, c.id);
  }
});

test('catalogue étendu : recherche de désignations hors Messier/NGC', () => {
  for (const [q, attendu] of [['Sh2-129', 'Sh2-129'], ['LDN 1235', 'LDN 1235'], ['vdB 142', 'vdB 142'], ['NGC 6334', 'NGC 6334'], ['IC 2177', 'IC 2177'], ['Barnard 150', 'Barnard 150']]) {
    const r = rechercherCible(toutes, q, 1)[0];
    assert.ok(r && (r.nom === attendu || r.alias.includes(attendu)), `${q} → ${r && r.nom}`);
  }
  const sh2 = rechercherCible(toutes, 'Sh2-129', 1)[0];
  assert.equal(sh2.type, 'nebuleuse');
  assert.ok(sh2.taille_apparente_arcmin[0] > 30);
  const sel = ciblesCatalogue(toutes, 'selection').length;
  const not = ciblesCatalogue(toutes, 'notables').length;
  assert.ok(sel < 400 && not > 2000 && not < toutes.length);
});

test('SIMBAD : types, requête ADQL et lecture des réponses', () => {
  assert.equal(typeDepuisSimbad('G').type, 'galaxie');
  assert.equal(typeDepuisSimbad('HII').sous_type, 'emission');
  assert.equal(typeDepuisSimbad('GlC').type, 'amas_globulaire');
  assert.equal(typeDepuisSimbad('OpC').type, 'amas_ouvert');
  assert.equal(typeDepuisSimbad('V*').type, 'etoile');
  assert.match(requeteAdql("Barnard's Loop"), /i\.id = 'Barnard''s Loop'$/);
  const tap = { metadata: ['main_id', 'ra', 'dec', 'otype', 'galdim_majaxis', 'galdim_minaxis', 'galdim_angle', 'V', 'B'].map((name) => ({ name })),
    data: [['NAME Sh 2-155', 344.3208, 62.6167, 'HII', null, null, null, null, 7.7], ['UGC 5470', 152.117, 12.306, 'G', 11.5, 9.8, 50, 9.3, 10.1]] };
  const [a, b] = lireReponseTap(tap, 'cave');
  assert.equal(a.nom, 'Sh 2-155');
  assert.equal(a.id, 'en-ligne-sh2155');
  assert.ok(Math.abs(a.ascension_droite_h - 22.95472) < 1e-4);
  assert.equal(a.magnitude, 7.7); assert.equal(a.bande_magnitude, 'B');
  assert.deepEqual(a.alias, ['cave']);
  assert.equal(b.type, 'galaxie');
  assert.deepEqual(b.taille_apparente_arcmin, [11.5, 9.8]);
  const xml = '<?xml version="1.0"?><Sesame><Target><Resolver name="S=Simbad"><otype>PN</otype><jpos>21:29:59 +12:10:26</jpos><jradeg>322.4958</jradeg><jdedeg>12.1739</jdedeg><mag band="V"><v>13.9</v></mag><oname>NAME Jones-Emberson 1</oname></Resolver></Target></Sesame>';
  const [s] = lireReponseSesame(xml, 'PK 164+31.1');
  assert.equal(s.nom, 'Jones-Emberson 1');
  assert.equal(s.sous_type, 'planetaire');
  assert.equal(s.magnitude, 13.9);
  assert.deepEqual(lireReponseSesame('<Sesame><Target><INFO>nothing found</INFO></Target></Sesame>', 'x'), []);
  assert.equal(cibleDepuisSimbad({ nom: 'X', ra: -10, dec: 0 }).ascension_droite_h, 23.333333);
});

test('matériel élargi : plus d\'un millier de fiches cohérentes', () => {
  assert.ok(equipements.length > 1000, `${equipements.length}`);
  const cams = equipements.filter((e) => e.type === 'camera');
  assert.ok(cams.length > 150);
  for (const c of cams) assert.ok(Math.abs(c.specs.capteur.largeur_mm * 1000 / c.specs.resolution_px[0] - c.specs.pixel_um) / c.specs.pixel_um < 0.05, c.id);
  const obj = equipements.filter((e) => e.type === 'objectif');
  assert.ok(obj.length > 500);
  for (const o of obj) assert.ok(o.specs.focale_min_mm <= o.specs.focale_max_mm && o.specs.ouverture_max >= 0.7 && o.specs.montures_disponibles.length, o.id);
  assert.ok(equipements.some((e) => e.id === 'qhyccd-qhy268c') && equipements.some((e) => e.id === 'askar-fra500'));
});

test('cibles en ligne : une cible issue de SIMBAD est valide, les objets malformés sont refusés', () => {
  const c = cibleDepuisSimbad({ nom: 'NAME Sombrero Galaxy', ra: 189.9976, dec: -11.6231, otype: 'G', majAx: 8.7, minAx: 3.5, angle: 90, V: 8 }, 'sombrero');
  assert.deepEqual(cibleEnLigneValide(c), c);
  assert.deepEqual(cibleEnLigneValide(JSON.parse(JSON.stringify(c))), c);
  for (const mauvais of [null, 'x', [], { id: 'm31', nom: 'M31', ascension_droite_h: 0, declinaison_deg: 0 }, { ...c, nom: '' }, { ...c, ascension_droite_h: '12' },
    { ...c, declinaison_deg: 120 }, { ...c, ascension_droite_h: NaN }, { ...c, id: 'en-ligne-<img>' }]) assert.equal(cibleEnLigneValide(mauvais), null);
  const nettoyee = cibleEnLigneValide({ ...c, type: 'inconnu', magnitude: 'brillant', taille_apparente_arcmin: [5], noms_communs: 'x', alias: [1, 'a'] });
  assert.equal(nettoyee.type, 'nebuleuse');
  assert.equal(nettoyee.magnitude, null);
  assert.equal(nettoyee.taille_apparente_arcmin, null);
  assert.deepEqual(nettoyee.noms_communs, []);
  assert.deepEqual(nettoyee.alias, ['a']);
});
