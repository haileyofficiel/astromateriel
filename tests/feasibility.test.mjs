import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluerFaisabilite, verdict, modeSuivi } from '../js/calc/feasibility.js';
import { heureLocaleVersUtc } from '../js/calc/astro.js';
import { eq, cible, LYON, proche } from './helpers.mjs';

const SOIREE = heureLocaleVersUtc('2026-08-15', '23:00', 'Europe/Paris');
const kitVega = () => ({
  camera: eq('sony-a7-iii'), optique: eq('samyang-135mm-f2'),
  monture: eq('skywatcher-star-adventurer-2i'), tete: eq('skywatcher-sa-wedge'), trepied: eq('manfrotto-mt055xpro3'),
});
const crit = (r, id) => r.criteres.find((c) => c.id === id);

test('exemple du cahier des charges : Véga, plein format + 135 mm, Star Adventurer, Lyon, 15 août 23 h', () => {
  const r = evaluerFaisabilite({ config: kitVega(), cible: cible('vega'), lieu: LYON, date: SOIREE, options: { poseS: 30, bortle: 5 } });
  // Tous les critères demandés par §9 sont présents
  for (const id of ['champ', 'echantillonnage', 'altitude', 'lune', 'pose', 'trainee']) assert.ok(crit(r, id), `critère ${id}`);
  assert.equal(r.verdict, 'faisable');
  assert.ok(crit(r, 'altitude').valeurs.alt > 80, 'Véga culmine haut');
  assert.ok(crit(r, 'lune').valeurs.alt < 0, 'Lune couchée');
  // Échantillonnage = 206,265 × 5,93 / 135 = 9,060 ″/px ; champ 15,02° × 10,07°
  proche(assert, crit(r, 'echantillonnage').valeurs.ech, 9.0604, 1e-3);
  proche(assert, crit(r, 'champ').valeurs.fovL, 15.022, 1e-3);
  // Suivi non guidé, EP supposée ±25″ / 600 s → 0,2618 ″/s → pose max = 9,06 / 0,2618 = 34,6 s
  proche(assert, crit(r, 'pose').valeurs.tMax, 34.61, 0.05);
  proche(assert, crit(r, 'trainee').valeurs.trainee, 30 * 0.261799 / 9.0604, 1e-3);
  // Note de saturation (n'abaisse pas le verdict)
  const sat = crit(r, 'saturation');
  assert.equal(sat.statut, 'info');
  assert.equal(sat.alerte, true);
  assert.ok(sat.valeurs.tSat < 1);
  // Chaque critère chiffré expose sa formule
  for (const id of ['champ', 'echantillonnage', 'pose', 'trainee', 'detection', 'saturation']) assert.ok(crit(r, id).formule, `formule ${id}`);
});

test('pose trop longue en suivi non guidé : recommandation d\'autoguidage', () => {
  const r = evaluerFaisabilite({ config: kitVega(), cible: cible('vega'), lieu: LYON, date: SOIREE, options: { poseS: 180 } });
  assert.equal(crit(r, 'pose').statut, 'echec');
  assert.equal(crit(r, 'pose').suggestion.code, 'ajouter_guidage');
  // Pose et trainée comptent une seule fois : un seul échec → précautions
  assert.equal(r.verdict, 'precautions');
});

test('trépied fixe : règle NPF et suggestion de monture à suivi', () => {
  const cfg = { camera: eq('sony-a7-iii'), optique: eq('samyang-135mm-f2') };
  const r = evaluerFaisabilite({ config: cfg, cible: cible('vega'), lieu: LYON, date: SOIREE, options: { poseS: 30 } });
  const p = crit(r, 'pose');
  assert.equal(p.valeurs.mode, 'fixe');
  // (35 × 2 + 30 × 5,93) / (135 × cos 38,8°)
  proche(assert, p.valeurs.tMax, 247.9 / (135 * Math.cos(p.valeurs.dec * Math.PI / 180)), 1e-6);
  assert.equal(p.statut, 'echec');
  assert.equal(p.suggestion.code, 'monture_suivi');
  // Trainée = 15,04 × cos δ × 30 / 9,06
  proche(assert, crit(r, 'trainee').valeurs.trainee, 15.041 * Math.cos(p.valeurs.dec * Math.PI / 180) * 30 / 9.0604, 1e-3);
});

test('cible jamais visible : non recommandé', () => {
  const r = evaluerFaisabilite({ config: kitVega(), cible: cible('canopus'), lieu: LYON, date: SOIREE });
  assert.equal(crit(r, 'altitude').statut, 'bloquant');
  assert.equal(r.verdict, 'non_recommande');
});

test('ciel profond en plein jour : obscurité en échec', () => {
  const r = evaluerFaisabilite({ config: kitVega(), cible: cible('m31'), lieu: LYON, date: heureLocaleVersUtc('2026-08-15', '14:00', 'Europe/Paris') });
  assert.equal(crit(r, 'obscurite').statut, 'echec');
  assert.notEqual(r.verdict, 'faisable');
});

test('Soleil : bloquant sans filtre solaire pleine ouverture, accepté avec', () => {
  const midi = heureLocaleVersUtc('2026-08-15', '13:30', 'Europe/Paris');
  const base = { camera: eq('canon-eos-6d'), optique: eq('skywatcher-evostar-80ed'), monture: eq('skywatcher-heq5-pro') };
  const sans = evaluerFaisabilite({ config: base, cible: cible('soleil'), lieu: LYON, date: midi });
  assert.equal(crit(sans, 'securite_solaire').statut, 'bloquant');
  assert.equal(sans.verdict, 'non_recommande');
  const avec = evaluerFaisabilite({ config: { ...base, filtres: [eq('baader-astrosolar-od5')] }, cible: cible('soleil'), lieu: LYON, date: midi });
  assert.equal(crit(avec, 'securite_solaire').statut, 'ok');
});

test('planète : échantillonnage planétaire et suggestion de Barlow', () => {
  const cfg = { camera: eq('zwo-asi224mc'), optique: eq('skywatcher-evostar-72ed'), monture: eq('skywatcher-heq5-pro') };
  const r = evaluerFaisabilite({ config: cfg, cible: cible('saturne'), lieu: LYON, date: SOIREE });
  const c = crit(r, 'echantillonnage_planetaire');
  assert.ok(c);
  assert.equal(c.statut, 'limite');
  assert.equal(c.suggestion.code, 'barlow');
});

test('grande nébuleuse dans un champ étroit : mosaïque suggérée', () => {
  const cfg = { camera: eq('zwo-asi533mc-pro'), optique: eq('celestron-c8'), monture: eq('skywatcher-eq6-r-pro') };
  const r = evaluerFaisabilite({ config: cfg, cible: cible('m42'), lieu: LYON, date: SOIREE });
  assert.equal(crit(r, 'cadrage').suggestion.code, 'mosaique_ou_focale_courte');
});

test('filtre bande étroite : bonus de contraste sur une nébuleuse en émission', () => {
  const cfg = { camera: eq('zwo-asi2600mc-pro'), optique: eq('william-optics-redcat-51'), monture: eq('skywatcher-heq5-pro'), guidage: eq('zwo-mini-guide-30mm') };
  const sans = crit(evaluerFaisabilite({ config: cfg, cible: cible('ngc7000'), lieu: LYON, date: SOIREE, options: { bortle: 8 } }), 'brillance');
  const avec = crit(evaluerFaisabilite({ config: { ...cfg, filtres: [eq('optolong-l-extreme')] }, cible: cible('ngc7000'), lieu: LYON, date: SOIREE, options: { bortle: 8 } }), 'brillance');
  proche(assert, sans.valeurs.ecart - avec.valeurs.ecart, 2, 1e-9);
});

test('mode de suivi déduit de la configuration', () => {
  assert.equal(modeSuivi({}), 'fixe');
  assert.equal(modeSuivi({ monture: eq('skywatcher-heq5-pro') }), 'suivi');
  assert.equal(modeSuivi({ monture: eq('skywatcher-heq5-pro'), guidage: eq('zwo-oag') }), 'guide');
  assert.equal(modeSuivi({ monture: eq('skywatcher-heq5-pro'), guidage: eq('zwo-oag') }, false), 'suivi');
  assert.equal(modeSuivi({ monture: eq('skywatcher-az-gti') }), 'altaz');
});

test('règle du verdict', () => {
  const c = (statut, groupe) => ({ statut, groupe });
  assert.equal(verdict([c('ok'), c('info')]), 'faisable');
  assert.equal(verdict([c('ok'), c('limite')]), 'precautions');
  assert.equal(verdict([c('echec'), c('ok')]), 'precautions');
  assert.equal(verdict([c('echec'), c('echec')]), 'non_recommande');
  assert.equal(verdict([c('bloquant')]), 'non_recommande');
  assert.equal(verdict([c('echec', 'suivi'), c('echec', 'suivi')]), 'precautions');
});

test('performance : un calcul de faisabilité complet en moins de 300 ms', () => {
  const cfg = { camera: eq('zwo-asi2600mc-pro'), optique: eq('askar-fra400'), monture: eq('zwo-am5'), filtres: [eq('optolong-l-extreme')] };
  evaluerFaisabilite({ config: cfg, cible: cible('m31'), lieu: LYON, date: SOIREE });
  const t0 = performance.now();
  for (let i = 0; i < 10; i += 1) evaluerFaisabilite({ config: cfg, cible: cible('m31'), lieu: LYON, date: SOIREE });
  const ms = (performance.now() - t0) / 10;
  assert.ok(ms < 300, `${ms} ms`);
});

test('fenêtre et exposition avec une nuit préparée ; horizon local qui masque la cible', async () => {
  const { preparerNuit } = await import('../js/calc/planning.js');
  const lieu = { ...LYON, fuseau: 'Europe/Paris' };
  const config = { camera: eq('zwo-asi2600mc-pro'), optique: eq('william-optics-redcat-51'), monture: eq('skywatcher-heq5-pro') };
  const nuit = preparerNuit(lieu, '2026-09-10');
  const date = heureLocaleVersUtc('2026-09-10', '23:30', 'Europe/Paris');
  const r = evaluerFaisabilite({ config, cible: cible('m31'), lieu, date, nuit, options: { poseS: 120, bortle: 4 } });
  assert.equal(crit(r, 'fenetre').statut, 'ok');
  const ex = crit(r, 'exposition');
  assert.equal(ex.statut, 'info');
  assert.ok(ex.valeurs.heures > 0);
  // Horizon de 70° vers l'est : M31 (az ≈ 70° à 23 h 30) est masquée
  const masque = { ...lieu, horizon: [70, 70, 70, 70, 0, 0, 0, 70] };
  const r2 = evaluerFaisabilite({ config, cible: cible('m31'), lieu: masque, date, nuit, options: { poseS: 120, bortle: 4 } });
  assert.equal(crit(r2, 'altitude').statut, 'echec');
  assert.equal(crit(r2, 'altitude').suggestion.code, 'masque_horizon');
});

test('cible basse : on ne conseille pas d\'attendre une culmination qui a lieu de jour', async () => {
  const { preparerNuit } = await import('../js/calc/planning.js');
  const lieu = { ...LYON, fuseau: 'Europe/Paris', horizon: [0, 0, 0, 0, 0, 0, 0, 0] };
  // Véga début décembre : culmination vers 14 h locales, cible basse au nord-ouest à 23 h.
  const hiver = heureLocaleVersUtc('2026-12-06', '23:00', 'Europe/Paris');
  const nuit = preparerNuit(lieu, '2026-12-06');
  const r = evaluerFaisabilite({ config: kitVega(), cible: cible('vega'), lieu, date: hiver, nuit, options: { poseS: 30, bortle: 5 } });
  const alt = crit(r, 'altitude');
  assert.equal(alt.statut, 'echec');
  assert.equal(alt.suggestion.code, 'meilleur_moment_nuit');
  assert.ok(alt.suggestion.params.altitude > 30, 'Véga est encore haute en début de nuit');
  assert.ok(alt.suggestion.params.instant < hiver);
  // Sans nuit préparée, le conseil signale la culmination diurne.
  const r2 = evaluerFaisabilite({ config: kitVega(), cible: cible('vega'), lieu, date: hiver, options: { poseS: 30, bortle: 5 } });
  assert.equal(crit(r2, 'altitude').suggestion.code, 'culmination_de_jour');
  // En été (culmination nocturne), le conseil d'origine est conservé.
  const ete = heureLocaleVersUtc('2026-08-15', '18:30', 'Europe/Paris');
  const r3 = evaluerFaisabilite({ config: kitVega(), cible: cible('m31'), lieu, date: ete, options: { poseS: 30, bortle: 5 } });
  assert.equal(crit(r3, 'altitude').suggestion.code, 'attendre_culmination');
});
