#!/usr/bin/env node
// Régénère la liste de pré-cache du service worker (sw.js) et sa VERSION, empreinte du contenu pré-caché :
// dès qu'un fichier servi change, la version change et les navigateurs installent la mise à jour.
// Usage : node scripts/build/maj-sw.mjs          (réécrit sw.js)
//         node scripts/build/maj-sw.mjs --verifier   (échoue si sw.js n'est pas à jour, sans rien écrire)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fichiers = (dir) => fs.readdirSync(path.join(racine, dir), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? fichiers(`${dir}/${d.name}`) : [`${dir}/${d.name}`])).sort();

/** Contenu attendu de sw.js pour l'état actuel du dépôt. */
export function swAJour() {
  const liste = ['', 'index.html', 'manifest.webmanifest', 'css/style.css', ...fichiers('fonts').filter((f) => f.endsWith('.woff2')),
    ...fichiers('icons'), ...fichiers('js'), ...fichiers('data')];
  let sw = fs.readFileSync(path.join(racine, 'sw.js'), 'utf8');
  sw = sw.replace(/const FICHIERS = \[[\s\S]*?\];/, `const FICHIERS = [\n${liste.map((f) => `  './${f}',`).join('\n')}\n];`);
  // L'empreinte couvre les fichiers pré-cachés et le code du service worker lui-même (hors ligne VERSION).
  const h = crypto.createHash('sha256');
  for (const f of liste.filter(Boolean)) { h.update(f); h.update('\0'); h.update(fs.readFileSync(path.join(racine, f))); h.update('\0'); }
  h.update(sw.replace(/const VERSION = '[^']*';/, ''));
  const version = `astromateriel-${h.digest('hex').slice(0, 12)}`;
  return { contenu: sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`), version, nb: liste.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { contenu, version, nb } = swAJour();
  const p = path.join(racine, 'sw.js');
  const actuel = fs.readFileSync(p, 'utf8');
  if (process.argv.includes('--verifier')) {
    if (actuel !== contenu) { console.error('sw.js n\'est pas à jour : lancez « node scripts/build/maj-sw.mjs ».'); process.exit(1); }
    console.log(`sw.js à jour (${version}).`);
  } else {
    if (actuel !== contenu) fs.writeFileSync(p, contenu);
    console.log(`sw.js : ${nb} fichiers, ${version}${actuel === contenu ? ' (inchangé)' : ''}`);
  }
}
