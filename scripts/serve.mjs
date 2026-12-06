#!/usr/bin/env node
// Petit serveur statique pour le développement local : npm start puis http://localhost:8080
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// RACINE permet de servir une copie du site (essais du service worker, par exemple).
const racine = path.resolve(process.env.RACINE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const port = Number(process.env.PORT) || 8080;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end('400'); return; }
  const fichier = path.normalize(path.join(racine, url === '/' ? 'index.html' : url));
  if (!fichier.startsWith(racine + path.sep) || fichier.includes(`${path.sep}node_modules${path.sep}`)) { res.writeHead(403).end(); return; }
  fs.readFile(fichier, (e, contenu) => {
    if (e) { res.writeHead(404).end('404'); return; }
    // « no-cache » : en développement, le navigateur revalide chaque fichier et sert toujours la version du disque.
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(fichier)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(contenu);
  });
}).listen(port, () => console.log(`AstroMatériel : http://localhost:${port}`));
