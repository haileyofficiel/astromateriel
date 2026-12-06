#!/usr/bin/env node
// Régénère la liste de pré-cache du service worker (sw.js) et incrémente sa VERSION.
// Usage : node scripts/build/maj-sw.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fichiers = (dir) => fs.readdirSync(path.join(racine, dir), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? fichiers(`${dir}/${d.name}`) : [`${dir}/${d.name}`])).sort();
const liste = ['', 'index.html', 'manifest.webmanifest', 'css/style.css', ...fichiers('fonts').filter((f) => f.endsWith('.woff2')),
  ...fichiers('icons'), ...fichiers('js'), ...fichiers('data')];
const p = path.join(racine, 'sw.js');
let sw = fs.readFileSync(p, 'utf8');
sw = sw.replace(/const FICHIERS = \[[\s\S]*?\];/, `const FICHIERS = [\n${liste.map((f) => `  './${f}',`).join('\n')}\n];`);
sw = sw.replace(/astromateriel-v(\d+)/, (_, v) => `astromateriel-v${+v + 1}`);
fs.writeFileSync(p, sw);
console.log(`sw.js : ${liste.length} fichiers, ${sw.match(/astromateriel-v\d+/)[0]}`);
