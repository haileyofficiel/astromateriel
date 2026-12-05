import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = (p) => JSON.parse(fs.readFileSync(path.join(racine, p), 'utf8'));

export const equipements = fs.readdirSync(path.join(racine, 'data/equipment')).filter((f) => f.endsWith('.json'))
  .flatMap((f) => lire(`data/equipment/${f}`).equipements);
export const cibles = ['solar-system', 'stars', 'deep-sky'].flatMap((f) => lire(`data/targets/${f}.json`).cibles);
export const lieux = lire('data/locations.json').lieux;

export function eq(id) {
  const e = equipements.find((x) => x.id === id);
  if (!e) throw new Error(`équipement inconnu : ${id}`);
  return e;
}
export function cible(id) {
  const c = cibles.find((x) => x.id === id);
  if (!c) throw new Error(`cible inconnue : ${id}`);
  return c;
}
export const LYON = { lat: 45.764, lon: 4.8357, altitude_m: 170 };

/** Égalité numérique à une tolérance absolue près, avec message lisible. */
export function proche(assert, obtenu, attendu, tol, msg = '') {
  assert.ok(Math.abs(obtenu - attendu) <= tol, `${msg} attendu ${attendu} ± ${tol}, obtenu ${obtenu}`);
}
