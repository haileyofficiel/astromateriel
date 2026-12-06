#!/usr/bin/env node
// Validation des fichiers de données : schémas JSON + règles de cohérence.
// Usage : npm run validate
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { developperCibles } from '../js/data.js';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = (p) => JSON.parse(fs.readFileSync(path.join(racine, p), 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validerEquip = ajv.compile(lire('schemas/equipement.schema.json'));
const validerCibles = ajv.compile(lire('schemas/cibles.schema.json'));

const erreurs = [];
const err = (fichier, msg) => erreurs.push(`${fichier} : ${msg}`);

const equipements = [];
for (const f of fs.readdirSync(path.join(racine, 'data/equipment')).filter((x) => x.endsWith('.json')).sort()) {
  const p = `data/equipment/${f}`;
  const d = lire(p);
  if (!validerEquip(d)) for (const e of validerEquip.errors) err(p, `${e.instancePath} ${e.message} ${e.params ? JSON.stringify(e.params) : ''}`);
  for (const e of d.equipements || []) equipements.push({ ...e, _fichier: p });
}

// Règles de cohérence au-delà du schéma
/** Caractères invisibles (espaces fines, de largeur nulle, de contrôle) ou résidus de génération dans un libellé. */
const texteDouteux = (v) => typeof v === 'string' && (/[\u0000-\u001f\u007f-\u009f\u2000-\u200f\u2028-\u202e\u2060\ufeff]/.test(v) || /undefined|\bnull\b|\bNaN\b/.test(v) || v !== v.trim() || / {2}/.test(v));
const ids = new Map();
for (const e of equipements) {
  if (ids.has(e.id)) err(e._fichier, `identifiant en double « ${e.id} » (aussi dans ${ids.get(e.id)})`);
  ids.set(e.id, e._fichier);
  const s = e.specs;
  if (new Date(e.date_verification) > new Date(Date.now() + 864e5)) err(e._fichier, `${e.id} : date_verification dans le futur`);
  if (e.type === 'telescope' && Math.abs(s.focale_mm / s.ouverture_mm - s.rapport_f) > 0.1) err(e._fichier, `${e.id} : rapport_f (${s.rapport_f}) incohérent avec focale/ouverture (${(s.focale_mm / s.ouverture_mm).toFixed(2)})`);
  if (e.type === 'camera') {
    const pxL = (s.capteur.largeur_mm * 1000) / s.resolution_px[0];
    if (Math.abs(pxL - s.pixel_um) / s.pixel_um > 0.05) err(e._fichier, `${e.id} : pixel_um (${s.pixel_um}) incohérent avec largeur/résolution (${pxL.toFixed(2)} µm)`);
  }
  if (e.type === 'objectif' && s.focale_min_mm > s.focale_max_mm) err(e._fichier, `${e.id} : focale_min > focale_max`);
  if (e.type === 'objectif' && s.ouverture_max_tele != null) {
    if (!(s.focale_max_mm > s.focale_min_mm)) err(e._fichier, `${e.id} : ouverture_max_tele sur une focale fixe`);
    if (!(s.ouverture_max_tele > s.ouverture_max)) err(e._fichier, `${e.id} : ouverture_max_tele (${s.ouverture_max_tele}) doit dépasser ouverture_max (${s.ouverture_max})`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.id)) err(e._fichier, `${e.id} : identifiant hors du format « minuscules-chiffres-tirets »`);
  for (const [champ, v] of [['marque', e.marque], ['modele', e.modele]]) if (texteDouteux(v)) err(e._fichier, `${e.id} : ${champ} contient un caractère invisible ou un texte parasite`);
  if (e.type === 'trepied' && s.hauteur_min_cm > s.hauteur_max_cm) err(e._fichier, `${e.id} : hauteur_min > hauteur_max`);
}
for (const e of equipements.filter((x) => x.type === 'reducteur')) {
  for (const id of e.specs.telescopes_compatibles) if (!ids.has(id)) err(e._fichier, `${e.id} : télescope compatible inconnu « ${id} »`);
}

let nbCibles = 0;
const idsCibles = new Set();
for (const f of fs.readdirSync(path.join(racine, 'data/targets')).filter((x) => x.endsWith('.json')).sort()) {
  const p = `data/targets/${f}`;
  const brut = lire(p);
  const d = { ...brut, cibles: developperCibles(brut).map(({ etendu, ...c }) => c) };
  delete d.champs; delete d.lignes;
  if (!validerCibles(d)) for (const e of validerCibles.errors.slice(0, 20)) err(p, `${e.instancePath} ${e.message}`);
  for (const c of d.cibles) {
    if (idsCibles.has(c.id)) err(p, `identifiant de cible en double « ${c.id} »`);
    idsCibles.add(c.id);
    for (const nom of [c.nom, ...(c.noms_communs || []), ...(c.noms_fr || [])]) if (texteDouteux(nom)) err(p, `${c.id} : nom « ${nom} » contient un caractère invisible ou un texte parasite`);
    if (c.ra_deg < 0 || c.ra_deg >= 360 || c.dec_deg < -90 || c.dec_deg > 90) err(p, `${c.id} : coordonnées hors limites`);
    nbCibles += 1;
  }
}

const parType = equipements.reduce((acc, e) => ({ ...acc, [e.type]: (acc[e.type] || 0) + 1 }), {});
console.log(`Équipements : ${equipements.length} (${Object.entries(parType).map(([k, v]) => `${k} ${v}`).join(', ')})`);
console.log(`Cibles : ${nbCibles}`);
const aVerifier = equipements.filter((e) => e.source_donnees.statut === 'a_verifier').length;
if (aVerifier) console.log(`ℹ ${aVerifier} équipement(s) au statut « a_verifier ».`);
if (erreurs.length) {
  console.error(`\n✗ ${erreurs.length} erreur(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('✓ Données valides.');
