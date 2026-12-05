import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { equipements, cibles, racine } from './helpers.mjs';
import { rechercherCible } from '../js/data.js';

test('le script de validation des données réussit', () => {
  execFileSync(process.execPath, [path.join(racine, 'scripts/validate-data.mjs')], { stdio: 'pipe' });
});

// Champs indispensables aux calculs, par type : ils doivent être renseignés (non nuls).
const CHAMPS_ESSENTIELS = {
  camera: ['capteur', 'pixel_um', 'resolution_px', 'connexion', 'poids_g'],
  telescope: ['ouverture_mm', 'focale_mm', 'connexion_sortie', 'poids_kg'],
  objectif: ['focale_min_mm', 'focale_max_mm', 'ouverture_max', 'couverture', 'montures_disponibles', 'poids_g'],
  monture: ['type_monture', 'charge_max_kg', 'poids_kg'],
  trepied: ['charge_max_kg', 'poids_kg', 'hauteur_max_cm'],
  tete: ['type_tete', 'charge_max_kg', 'poids_kg'],
  guidage: ['type_guidage', 'poids_g'],
  filtre: ['type_filtre', 'formats'],
  reducteur: ['facteur', 'telescopes_compatibles', 'poids_g'],
};

test('critère V1 : au moins 50 entrées complètes réparties sur au moins 4 types', () => {
  const completes = equipements.filter((e) => CHAMPS_ESSENTIELS[e.type].every((k) => e.specs[k] !== null && e.specs[k] !== undefined));
  assert.ok(completes.length >= 50, `${completes.length} entrées complètes`);
  assert.ok(new Set(completes.map((e) => e.type)).size >= 4);
});

test('chaque équipement affiche une source et une date de vérification', () => {
  for (const e of equipements) {
    assert.ok(e.source_donnees.reference, e.id);
    assert.match(e.date_verification, /^\d{4}-\d{2}-\d{2}$/, e.id);
  }
});

test('recherche de cibles par nom, numéro de catalogue ou nom commun', () => {
  assert.equal(rechercherCible(cibles, 'Vega')[0].id, 'vega');
  assert.equal(rechercherCible(cibles, 'véga')[0].id, 'vega');
  assert.equal(rechercherCible(cibles, 'M31')[0].nom, 'M31');
  assert.equal(rechercherCible(cibles, 'NGC 224')[0].nom, 'M31');
  assert.equal(rechercherCible(cibles, 'NGC 7000')[0].id, 'ngc7000');
  assert.equal(rechercherCible(cibles, 'ngc7000')[0].id, 'ngc7000');
  assert.equal(rechercherCible(cibles, 'Andromeda Galaxy')[0].nom, 'M31');
  assert.equal(rechercherCible(cibles, 'Jupiter')[0].corps, 'jupiter');
});

test('les 110 objets de Messier sont présents (M102 exclu car doublon controversé de M101)', () => {
  const messier = cibles.filter((c) => /^M\d+$/.test(c.nom));
  assert.equal(messier.length, 109);
});
