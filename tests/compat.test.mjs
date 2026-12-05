import test from 'node:test';
import assert from 'node:assert/strict';
import { verifierConfiguration, optiqueEffective, chargeUtileKg, cheminConnexion } from '../js/calc/compat.js';
import { eq } from './helpers.mjs';

const codes = (cfg, niveau) => verifierConfiguration(cfg).filter((c) => !niveau || c.niveau === niveau).map((c) => c.code);

test('hybride Sony + Samyang 135 mm en monture E : montage direct, cercle image suffisant', () => {
  const cfg = { camera: eq('sony-a7-iii'), optique: eq('samyang-135mm-f2') };
  assert.deepEqual(codes(cfg, 'erreur'), []);
  assert.ok(codes(cfg).includes('monture_objectif_ok'));
  assert.ok(codes(cfg).includes('cercle_image_ok'));
});

test('objectif EF sur boîtier Sony E : bague d\'adaptation (44 − 18 = 26 mm)', () => {
  const c = verifierConfiguration({ camera: eq('sony-a7-iii'), optique: eq('canon-ef-200mm-f28l-ii') });
  const a = c.find((x) => x.code === 'adaptateurs_requis');
  assert.ok(a && a.params.liste.includes('EF → E (26.0 mm)'));
});

test('objectif Sony E sur reflex Canon EF : incompatible (tirage trop court)', () => {
  assert.ok(codes({ camera: eq('canon-eos-6d'), optique: eq('sony-fe-135mm-f18-gm') }, 'erreur').includes('monture_objectif_incompatible'));
});

test('objectif Micro 4/3 sur plein format : cercle image insuffisant', () => {
  assert.ok(codes({ camera: eq('sony-a7-iii'), optique: eq('olympus-mzuiko-17mm-f18') }, 'erreur').includes('cercle_image_insuffisant'));
});

test('RASA 8 + reflex plein format : tirage insuffisant (29 mm < 55 mm) et cercle image trop petit', () => {
  const e = codes({ camera: eq('canon-eos-6d'), optique: eq('celestron-rasa-8') }, 'erreur');
  assert.ok(e.includes('tirage_insuffisant'));
  assert.ok(e.includes('cercle_image_insuffisant'));
});

test('RedCat 51 + ASI2600MC : réduction M48 → M42 et 37,5 mm d\'entretoises', () => {
  const c = verifierConfiguration({ camera: eq('zwo-asi2600mc-pro'), optique: eq('william-optics-redcat-51') });
  assert.deepEqual(c.filter((x) => x.niveau === 'erreur'), []);
  assert.equal(c.find((x) => x.code === 'entretoises').params.mm, 37.5);
});

test('diviseur hors axe consommant le tirage : ajouté à la chaîne mécanique', () => {
  const c = verifierConfiguration({ camera: eq('zwo-asi2600mc-pro'), optique: eq('william-optics-redcat-51'), guidage: eq('zwo-oag') });
  assert.equal(c.find((x) => x.code === 'entretoises').params.mm, 21);
});

test('réducteur : focale effective et compatibilité', () => {
  const opt = optiqueEffective({ optique: eq('skywatcher-evostar-80ed'), reducteur: eq('skywatcher-reducteur-085-80ed') });
  assert.equal(opt.focale, 510);
  assert.ok(Math.abs(opt.N - 6.375) < 1e-9);
  assert.ok(codes({ optique: eq('skywatcher-esprit-100ed'), reducteur: eq('celestron-reducteur-f63') }, 'erreur').includes('reducteur_incompatible'));
});

test('charge : C8 + ASI2600 sur Star Adventurer (5 kg) dépasse la capacité', () => {
  const cfg = { camera: eq('zwo-asi2600mc-pro'), optique: eq('celestron-c8'), monture: eq('skywatcher-star-adventurer-2i') };
  assert.equal(chargeUtileKg(cfg).kg, 6.4);
  assert.ok(codes(cfg, 'erreur').includes('charge_depassee'));
});

test('charge : EdgeHD 8 + ASI2600 sur HEQ5 (11 kg) = 65 % > 50 % recommandé', () => {
  const c = verifierConfiguration({ camera: eq('zwo-asi2600mc-pro'), optique: eq('celestron-edgehd-8'), monture: eq('skywatcher-heq5-pro') });
  const w = c.find((x) => x.code === 'charge_marge');
  assert.equal(w.niveau, 'avertissement');
  assert.equal(w.params.pct, 65);
});

test('trépied photo surchargé par une monture HEQ5', () => {
  const cfg = { camera: eq('zwo-asi2600mc-pro'), optique: eq('skywatcher-evostar-80ed'), monture: eq('skywatcher-heq5-pro'), trepied: eq('manfrotto-mt055xpro3') };
  assert.ok(codes(cfg, 'erreur').includes('trepied_surcharge'));
});

test('guidage : lunette-guide de 120 mm insuffisante pour 2032 mm', () => {
  const cfg = { camera: eq('zwo-asi2600mc-pro'), optique: eq('celestron-c8'), guidage: eq('zwo-mini-guide-30mm'), cameraGuidage: eq('zwo-asi120mm-mini') };
  assert.ok(codes(cfg, 'avertissement').includes('guidage_trop_court'));
});

test('connexions : SCT vers baïonnette via T2, filetage inconnu refusé', () => {
  const c = cheminConnexion('SCT', eq('canon-eos-6d'));
  assert.ok(c.ok);
  assert.equal(c.tirageMin, 55);
  assert.equal(cheminConnexion('XYZ', eq('zwo-asi2600mc-pro')).ok, false);
});

test('tracker sans base équatoriale : avertissement', () => {
  assert.ok(codes({ camera: eq('sony-a7-iii'), optique: eq('samyang-135mm-f2'), monture: eq('ioptron-skyguider-pro') }).includes('base_equatoriale_requise'));
});
