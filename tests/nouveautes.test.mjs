// Saison, export du cadrage, planètes, fiche de session, lecture FITS et calibration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cible, lieux } from './helpers.mjs';
import { nuitsAnnee, heuresParMois, resumeSaison } from '../js/calc/saison.js';
import { formatRA, formatDec, csvMosaique, scriptStellarium, texteCoordonnees, anglePosition } from '../js/calc/export.js';
import { centresPanneaux, coinsPanneaux } from '../js/ui/ciel.js';
import * as S from '../js/calc/simulation.js';
import { lireFITS, ecrireFITS16 } from '../js/calc/fits.js';
import { mesurerImage, interpreter, facteurCAN, bortleDepuisSqm } from '../js/calc/mesure.js';
import { encoderSession, decoderSession } from '../js/ui/session.js';

const lyon = { lat: 45.764, lon: 4.8357, altitude_m: 170, fuseau: 'Europe/Paris' };

test('saison : Orion en hiver, M13 en été, ordre de grandeur des heures', () => {
  const an = nuitsAnnee(lyon, 2026);
  const m42 = heuresParMois(cible('m42'), an);
  const m13 = heuresParMois(cible('m13'), an);
  const r42 = resumeSaison(m42, 0);
  const r13 = resumeSaison(m13, 6);
  assert.ok([11, 0, 1].includes(r42.meilleur), `M42 meilleur mois ${r42.meilleur}`);
  assert.ok([3, 4, 5, 6, 7].includes(r13.meilleur), `M13 meilleur mois ${r13.meilleur}`);
  assert.ok(r42.deSaison && r13.deSaison);
  assert.ok(m42[6] < 0.5, 'M42 invisible de nuit en juillet');
  assert.ok(Math.max(...m13) <= 12);
  assert.equal(heuresParMois({ corps: 'jupiter' }, an), null);
});

test('saison : une cible australe ne monte jamais depuis Lyon', () => {
  const an = nuitsAnnee(lyon, 2026);
  const r = resumeSaison(heuresParMois({ id: 'x', ascension_droite_h: 12, declinaison_deg: -70 }, an), 3);
  assert.equal(r.meilleur, null);
  assert.ok(lieux.length > 0);
});

test('export : formats sexagésimaux, arrondis et angle de position', () => {
  assert.equal(formatRA(5.588), '05h 35m 16.80s');
  assert.equal(formatRA(23.99999999), '00h 00m 00.00s');
  assert.equal(formatDec(-5.391), "-05° 23' 27.6\"");
  assert.equal(formatDec(41.2688, 0), "+41° 16' 08\"");
  assert.equal(anglePosition(-30), 330);
});

test('export : centres des panneaux au centre des coins, CSV et script', () => {
  const fov = { l: 1, h: 0.7 };
  const args = { fov, cols: 2, rows: 2, recouvrement: 0.1, rotation: 20, ra0H: 0.712, dec0Deg: 41.27 };
  const centres = centresPanneaux(args);
  const coins = coinsPanneaux(args);
  assert.equal(centres.length, 4);
  // le centre de chaque panneau est au milieu de ses coins (petits champs : moyenne suffisante)
  const parNum = (c) => coins[(c.colonne - 1) * 2 + (c.ligne - 1)];
  for (const c of centres) {
    const k = parNum(c);
    const ra = k.reduce((s, p) => s + p.ra, 0) / 4; const dec = k.reduce((s, p) => s + p.dec, 0) / 4;
    assert.ok(Math.abs((ra - c.ra) * 15 * Math.cos(dec * Math.PI / 180)) < 0.01 && Math.abs(dec - c.dec) < 0.01, `panneau ${c.num}`);
  }
  assert.ok(centres[0].dec > centres[2].dec, 'le panneau 1 est en haut (nord)');
  const csv = csvMosaique({ panneaux: centres, fov, rotation: 20, recouvrement: 0.1 });
  const lignes = csv.trim().split('\r\n');
  assert.equal(lignes.length, 5);
  assert.match(lignes[0], /^Pane,RA,DEC,Position Angle \(East\)/);
  assert.match(lignes[1], /^Panel 1,00h \d\dm/);
  const ssc = scriptStellarium({ nom: 'M31 "test"', ra: 0.712, dec: 41.27, panneaux: centres, fovDeg: 2, lieu: { ...lyon, nom: 'Lyon "x"' }, dateUtc: new Date('2026-12-05T22:00:00Z') });
  assert.match(ssc, /core\.moveToRaDecJ2000\("00h42m43\.2s", "\+41d16m12s", 2\);/);
  assert.match(ssc, /setDate\("2026-12-05T22:00:00", "utc"\)/);
  assert.equal((ssc.match(/MarkerMgr/g) || []).length, 4);
  assert.ok(!ssc.includes('"x"'), 'guillemets du nom de lieu retirés');
  assert.match(texteCoordonnees({ nom: 'M31', ra: 0.712, dec: 41.27, rotation: 20, fov, panneaux: centres }), /Panel 4/);
});

test('planètes : textures (disque, anneaux, phase) et imagerie chanceuse', () => {
  assert.ok(S.texturePlanete('jupiter', 0, 0));
  assert.equal(S.texturePlanete('jupiter', 1.2, 0), null);
  assert.ok(S.texturePlanete('saturne', 1.8, 0), 'anneau B');
  assert.equal(S.texturePlanete('saturne', 1.99, 0)?.[0] < 0.1, true, 'division de Cassini sombre');
  const croissant = S.texturePlanete('venus', -0.5, 0, { fraction: 0.2 });
  assert.ok(croissant[0] < 0.01, 'côté non éclairé');
  assert.ok(S.texturePlanete('venus', 0.9, 0, { fraction: 0.2 })[0] > 0.1);
  const p = S.fusionnerParametres(S.SIM_DEFAUTS, { poseS: 0.01, nbPoses: 2000, garde: 10, seeing: 3 });
  assert.ok(S.estPlanetaire(p));
  assert.ok(S.seeingEffectif(p) < 2 && S.seeingEffectif(p) > 1.5);
  assert.equal(S.posesEmpilees(p), 200);
  assert.ok(Math.abs(Math.abs(S.ouvertureAnneaux(new Date('2025-03-23'))) - 0) < 1.5);
  const plan = S.planRendu({ ...p, focale: 4000, pixel: 2.9 }, { recadrageArcsec: 90 });
  assert.ok(plan.recadre && plan.k === 1 && plan.w === Math.ceil(90 / S.geometrie({ ...p, focale: 4000, pixel: 2.9 }).ech));
});

test('session : aller-retour du lien (texte accentué), refus des liens invalides', () => {
  const s = { v: 1, cible: 'm42', titre: 'Nébuleuse d’Orion — essai', config: { cameraId: 'x' }, lieu: { lat: 45.76, lon: 4.84 } };
  const code = encoderSession(s);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const r = decoderSession(code);
  assert.equal(r.titre, s.titre);
  assert.equal(r.cible, 'm42');
  assert.equal(r.config.cameraId, 'x');
  assert.deepEqual(r.config.filtreIds, []);
  assert.equal(r.lieu.lat, 45.76);
  assert.deepEqual(decoderSession(encoderSession(r)), r, 'une session nettoyée est stable');
  assert.throws(() => decoderSession('nimportequoi'));
  assert.throws(() => decoderSession(encoderSession({ v: 99, cible: 'm42' })));
  assert.throws(() => decoderSession(encoderSession({ v: 1, cible: 7 })));
});

test('session reçue : les champs malformés sont écartés ou bornés', () => {
  const r = decoderSession(encoderSession({
    v: 1, cible: 'en-ligne-x', titre: 9, note: 'n'.repeat(5000), date: '2026-13-45', heure: '25:00',
    cibleObjet: { id: 'en-ligne-autre', nom: 'X', ascension_droite_h: 1, declinaison_deg: 2 },
    lieu: { lat: 'abc', lon: 4 }, config: { cameraId: 5, filtreIds: 'x', focaleZoom: '200' },
    perso: [null, { id: 'zwo-asi2600mc-pro', type: 'camera', specs: {} }, { id: 'perso-camera-1', type: 'camera', specs: { capteur: { largeur_mm: 'grand' } } },
      { id: 'perso-camera-2', type: 'camera', marque: 'M', modele: 'C', specs: { capteur: { largeur_mm: 23.5, hauteur_mm: 15.7 }, pixel_um: 3.76, bruit_lecture_e: 'x' } }],
    cadrage: { rotation: 'z', cols: 500, rows: -3, recouvrement: 900, sim: { focale: 500, '__proto__x': 1, 'a b': 2, pixel: {} }, simMode: 'autre' },
    faisa: { poseS: -1, seeing: '2.5', guidageActif: {} },
  }));
  assert.equal(r.titre, '');
  assert.equal(r.note.length, 1000);
  assert.equal(r.date, '');
  assert.equal(r.heure, '');
  assert.equal(r.cibleObjet, undefined, "l'objet joint doit correspondre à la cible");
  assert.equal(r.lieu, null);
  assert.deepEqual(r.config, { cameraId: '', optiqueId: '', focaleZoom: null, ouvertureObjectif: null, reducteurId: '', montureId: '', trepiedId: '', teteId: '', guidageId: '', cameraGuidageId: '', filtreIds: [] });
  assert.deepEqual(r.perso.map((e) => e.id), ['perso-camera-2']);
  assert.equal(r.perso[0].specs.bruit_lecture_e, null);
  assert.deepEqual(r.perso[0].specs.resolution_px, [6250, 4176]);
  assert.deepEqual(r.cadrage, { rotation: 0, cols: 8, rows: 1, recouvrement: 50, fond: undefined, sim: { focale: 500 }, simMode: undefined });
  assert.deepEqual(r.faisa, { seeing: 2.5 });
});

function imageTest({ w = 200, h = 160, fond = 1000, sigmaBruit = 8, fwhm = 3, etoiles = 25, echelle = 1, graine = 3 }) {
  const rnd = S.aleatoire(graine);
  const v = new Float64Array(w * h);
  for (let i = 0; i < v.length; i++) v[i] = fond + sigmaBruit * S.gaussien(rnd);
  const s = fwhm / 2.3548;
  for (let k = 0; k < etoiles; k++) {
    const x0 = 20 + rnd() * (w - 40); const y0 = 20 + rnd() * (h - 40); const A = 2000 + rnd() * 8000;
    for (let y = Math.floor(y0 - 10); y <= y0 + 10; y++) for (let x = Math.floor(x0 - 10); x <= x0 + 10; x++) v[y * w + x] += A * Math.exp(-((x - x0) ** 2 + (y - y0) ** 2) / (2 * s * s));
  }
  return Array.from(v, (x) => Math.round(x / echelle) * echelle);
}

test('FITS : écriture puis lecture, en-tête et données', () => {
  const vals = imageTest({});
  const buf = ecrireFITS16(vals, 200, 160, { EXPTIME: 60, EGAIN: 0.8, OBJECT: 'Test', XPIXSZ: 3.76 });
  const img = lireFITS(buf);
  assert.equal(img.largeur, 200);
  assert.equal(img.entete.EXPTIME, 60);
  assert.equal(img.entete.OBJECT, 'Test');
  assert.equal(img.donnees[123], vals[123]);
  assert.throws(() => lireFITS(new ArrayBuffer(2880)));
});

test('calibration : fond, bruit, FWHM et élongation retrouvés sur une image simulée', () => {
  const img = lireFITS(ecrireFITS16(imageTest({ fwhm: 3.2, etoiles: 30 }), 200, 160));
  const m = mesurerImage(img);
  assert.ok(Math.abs(m.med - 1000) < 3, `fond ${m.med}`);
  assert.ok(Math.abs(m.sigma - 8) < 1, `bruit ${m.sigma}`);
  assert.ok(m.etoiles.length >= 15, `étoiles ${m.etoiles.length}`);
  assert.ok(Math.abs(m.fwhmPx - 3.2) < 0.6, `FWHM ${m.fwhmPx}`);
  assert.ok(m.elongation < 1.2);
  assert.equal(m.can, 1);
  assert.equal(facteurCAN(Float32Array.from(imageTest({ echelle: 16 })), true), 16);
});

test('calibration : le SQM retrouvé est celui qui a produit le fond', () => {
  const p = S.fusionnerParametres(S.SIM_DEFAUTS, { couleur: 'false' });
  const ech = S.geometrie(p).ech;
  const sqm = 19.4;
  const fondE = S.fluxSurface(p, sqm, ech) * 120;
  const gain = 0.5;
  const r = interpreter({ med: 300 + fondE / gain, sigma: Math.sqrt(fondE + p.rn ** 2) / gain, fwhmPx: 3 }, { p, gain, biais: 300, poseS: 120 });
  assert.ok(Math.abs(r.sqm - sqm) < 1e-6);
  assert.ok(r.rnApparent > 0 && Math.abs(r.rnApparent - p.rn) < 0.2);
  assert.equal(bortleDepuisSqm(21.95), 1);
  assert.equal(bortleDepuisSqm(18.3), 8);
});
