// Lecture des fichiers FITS (images brutes des caméras astro) : en-tête et données, sans dépendance.
// Gère BITPIX 8, 16, 32, −32, −64, BZERO/BSCALE, et les cubes RVB (NAXIS3 = 3, moyennés en luminance).

const BLOC = 2880;

function valeurCarte(brut) {
  const v = brut.trim();
  if (v.startsWith("'")) {
    // La chaîne se termine à la première apostrophe non doublée (« '' » est une apostrophe littérale).
    const m = v.match(/^'((?:[^']|'')*)'/);
    return (m ? m[1] : v.slice(1)).replace(/''/g, "'").trim();
  }
  const sansCommentaire = v.split('/')[0].trim();
  if (sansCommentaire === 'T') return true;
  if (sansCommentaire === 'F') return false;
  const x = Number(sansCommentaire.replace(/D/i, 'E'));
  return Number.isFinite(x) && sansCommentaire !== '' ? x : sansCommentaire;
}

/** Lit l'en-tête (mots-clés → valeurs) et renvoie aussi la position des données. */
export function lireEntete(octets) {
  const entete = {};
  let pos = 0;
  for (;;) {
    if (pos + 80 > octets.length) throw new Error('FITS : en-tête sans END');
    let carte = '';
    for (let i = 0; i < 80; i++) carte += String.fromCharCode(octets[pos + i]);
    pos += 80;
    const cle = carte.slice(0, 8).trim();
    if (cle === 'END') break;
    if (pos === 80 && cle !== 'SIMPLE') throw new Error('Fichier non FITS (SIMPLE absent)');
    if (carte[8] === '=' && cle && !(cle in entete)) entete[cle] = valeurCarte(carte.slice(10));
  }
  return { entete, debutDonnees: Math.ceil(pos / BLOC) * BLOC };
}

/**
 * Lit une image FITS. Retourne { entete, largeur, hauteur, plans, donnees (Float32Array de luminance), entiers }.
 * `entiers` indique des données entières (pour détecter l'échelle des CAN 12/14 bits).
 */
export function lireFITS(buffer) {
  const octets = new Uint8Array(buffer);
  const { entete, debutDonnees } = lireEntete(octets);
  const bitpix = entete.BITPIX;
  const naxis = entete.NAXIS;
  if (!naxis || naxis < 2) throw new Error('FITS : pas d\'image dans le HDU principal');
  const w = entete.NAXIS1; const hgt = entete.NAXIS2;
  const plans = naxis >= 3 ? entete.NAXIS3 || 1 : 1;
  const nbPlans = plans === 3 ? 3 : 1;
  const taille = Math.abs(bitpix) / 8;
  const n = w * hgt;
  if (debutDonnees + n * nbPlans * taille > octets.length) throw new Error('FITS : données tronquées');
  const vue = new DataView(buffer, debutDonnees);
  const bz = entete.BZERO ?? 0; const bs = entete.BSCALE ?? 1;
  const lire = {
    8: (o) => vue.getUint8(o), 16: (o) => vue.getInt16(o), 32: (o) => vue.getInt32(o),
    '-32': (o) => vue.getFloat32(o), '-64': (o) => vue.getFloat64(o),
  }[bitpix];
  if (!lire) throw new Error(`FITS : BITPIX ${bitpix} non pris en charge`);
  const donnees = new Float32Array(n);
  for (let p = 0; p < nbPlans; p++) {
    const base = p * n * taille;
    for (let i = 0; i < n; i++) donnees[i] += (bz + bs * lire(base + i * taille)) / nbPlans;
  }
  return { entete, largeur: w, hauteur: hgt, plans, donnees, entiers: bitpix > 0 && bs === 1 && Number.isInteger(bz), bitpix };
}

/** Fabrique un fichier FITS 16 bits (tests et exemples) à partir de valeurs 0–65535. */
export function ecrireFITS16(valeurs, w, hgt, motsCles = {}) {
  const cartes = [['SIMPLE', true], ['BITPIX', 16], ['NAXIS', 2], ['NAXIS1', w], ['NAXIS2', hgt], ['BZERO', 32768], ['BSCALE', 1], ...Object.entries(motsCles)];
  let txt = '';
  for (const [k, v] of cartes) {
    const val = typeof v === 'string' ? `'${v.padEnd(8)}'` : typeof v === 'boolean' ? (v ? 'T' : 'F') : String(v);
    txt += `${k.padEnd(8)}= ${val.padStart(20)}`.padEnd(80);
  }
  txt += 'END'.padEnd(80);
  const tailleEntete = Math.ceil(txt.length / BLOC) * BLOC;
  const tailleDonnees = Math.ceil((w * hgt * 2) / BLOC) * BLOC;
  const buf = new ArrayBuffer(tailleEntete + tailleDonnees);
  const o = new Uint8Array(buf);
  o.fill(32, 0, tailleEntete);
  for (let i = 0; i < txt.length; i++) o[i] = txt.charCodeAt(i);
  const vue = new DataView(buf, tailleEntete);
  for (let i = 0; i < w * hgt; i++) vue.setInt16(i * 2, Math.max(0, Math.min(65535, Math.round(valeurs[i]))) - 32768);
  return buf;
}
