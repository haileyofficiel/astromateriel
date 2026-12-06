// Recherche en ligne d'un objet quelconque (SIMBAD, CDS Strasbourg) : coordonnées, type, magnitude et
// dimensions. Seul le nom saisi est envoyé. Les objets trouvés sont gardés localement (cibles « en ligne »)
// et utilisables partout comme les cibles du catalogue.
import { t, n } from '../i18n.js';
import { h, remplir, state, stockage, toast } from './core.js';
import { normaliser } from '../data.js';

const TAP = 'https://simbad.cds.unistra.fr/simbad/sim-tap/sync';
const SESAME = 'https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?';
const CLE = 'cibles_en_ligne';

const GALAXIES = new Set(['G', 'GiG', 'GiP', 'GiC', 'BiC', 'SBG', 'H2G', 'EmG', 'AGN', 'SyG', 'Sy1', 'Sy2', 'LIN', 'QSO', 'Bla', 'BLL', 'rG', 'LSB', 'IG', 'PaG', 'GrG', 'CGG', 'ClG', 'SCG', 'PoG', 'Gx', 'AG?', 'G?']);
const NEBULEUSES = {
  PN: 'planetaire', 'PN?': 'planetaire', HII: 'emission', EmO: 'emission', SNR: 'remanent_supernova', 'SR?': 'remanent_supernova',
  RNe: 'reflexion', DNe: 'sombre', MoC: 'sombre', Cld: 'sombre', glb: 'sombre', GNe: null, ISM: null, bub: null, SFR: null, Neb: null, cor: 'sombre',
};

/** Type et sous-type de l'application à partir d'un type d'objet SIMBAD. */
export function typeDepuisSimbad(otype) {
  const o = String(otype || '').trim();
  if (GALAXIES.has(o)) return { type: 'galaxie', sous_type: o === 'PaG' || o === 'IG' ? 'paire' : ['GrG', 'CGG'].includes(o) ? 'groupe' : o === 'ClG' ? 'amas_galaxies' : null };
  if (o === 'GlC' || o === 'GlCl') return { type: 'amas_globulaire', sous_type: null };
  if (['OpC', 'Cl*', 'OCl', 'MGr'].includes(o)) return { type: 'amas_ouvert', sous_type: null };
  if (['As*', 'St*'].includes(o)) return { type: 'amas_ouvert', sous_type: 'association' };
  if (o in NEBULEUSES) return { type: 'nebuleuse', sous_type: NEBULEUSES[o] };
  if (o.includes('*')) return { type: 'etoile', sous_type: o === '**' ? 'double' : null };
  return { type: 'nebuleuse', sous_type: null };
}

const nombre = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v) ? null : +v);

/** Construit une cible à partir d'une réponse SIMBAD (champs : nom, ra/dec en degrés, otype, dimensions, V, B). */
export function cibleDepuisSimbad({ nom, ra, dec, otype, majAx, minAx, angle, V, B }, requete = '') {
  const propre = String(nom).replace(/^NAME\s+/, '').replace(/\s+/g, ' ').trim();
  const { type, sous_type } = typeDepuisSimbad(otype);
  const mag = nombre(V) ?? nombre(B);
  const maj = nombre(majAx);
  const id = `en-ligne-${normaliser(propre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'objet'}`;
  return {
    id, nom: propre, noms_communs: [], alias: requete && normaliser(requete) !== normaliser(propre) ? [requete.trim()] : [],
    type, sous_type, ascension_droite_h: Math.round((((+ra % 360) + 360) % 360) / 15 * 1e6) / 1e6, declinaison_deg: Math.round(+dec * 1e5) / 1e5,
    magnitude: mag, bande_magnitude: nombre(V) !== null ? 'V' : nombre(B) !== null ? 'B' : null,
    taille_apparente_arcmin: maj ? [maj, nombre(minAx) || maj] : null, angle_position_deg: nombre(angle),
    brillance_surface: null, constellation: null, source: 'SIMBAD (CDS, Strasbourg)', enLigne: true, otype: otype || null,
  };
}

/** Requête ADQL : l'identifiant est comparé tel que SIMBAD le normalise (casse et espaces). */
export function requeteAdql(nom) {
  const q = String(nom).trim().replace(/'/g, "''");
  return 'SELECT TOP 5 b.main_id, b.ra, b.dec, b.otype, b.galdim_majaxis, b.galdim_minaxis, b.galdim_angle, f.V, f.B '
    + 'FROM basic AS b JOIN ident AS i ON i.oidref = b.oid LEFT JOIN allfluxes AS f ON f.oidref = b.oid '
    + `WHERE i.id = '${q}'`;
}

/** Lit la réponse JSON du service TAP (metadata + data). */
export function lireReponseTap(json, requete) {
  const cols = (json.metadata || []).map((m) => String(m.name).toLowerCase());
  const k = (nom) => cols.indexOf(nom);
  return (json.data || []).filter((l) => l[k('ra')] != null && l[k('dec')] != null).map((l) => cibleDepuisSimbad({
    nom: l[k('main_id')], ra: l[k('ra')], dec: l[k('dec')], otype: l[k('otype')],
    majAx: l[k('galdim_majaxis')], minAx: l[k('galdim_minaxis')], angle: l[k('galdim_angle')], V: l[k('v')], B: l[k('b')],
  }, requete));
}

/** Lit la réponse XML de Sesame (sans DOMParser, pour rester testable hors navigateur). */
export function lireReponseSesame(xml, requete) {
  const res = String(xml).split(/<Resolver\b/).slice(1);
  for (const r of res) {
    const tag = (nom) => { const m = r.match(new RegExp(`<${nom}[^>]*>([^<]*)</${nom}>`)); return m ? m[1].trim() : null; };
    const ra = tag('jradeg'); const dec = tag('jdedeg');
    if (ra === null || dec === null) continue;
    const magV = r.match(/<mag band="V">\s*<v>([^<]+)<\/v>/);
    const magB = r.match(/<mag band="B">\s*<v>([^<]+)<\/v>/);
    return [cibleDepuisSimbad({ nom: tag('oname') || requete, ra, dec, otype: tag('otype'), V: magV ? magV[1] : null, B: magB ? magB[1] : null }, requete)];
  }
  return [];
}

async function avecDelai(url, opts = {}, ms = 12000) {
  const ctrl = new AbortController();
  const minuterie = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal, referrerPolicy: 'no-referrer' }); } finally { clearTimeout(minuterie); }
}

/** Cherche un objet par son nom : SIMBAD TAP, puis Sesame en secours. Renvoie une liste (vide si rien). */
export async function rechercherEnLigne(nom) {
  const q = String(nom || '').trim();
  if (!q) return [];
  let erreur = null;
  try {
    const corps = new URLSearchParams({ REQUEST: 'doQuery', LANG: 'ADQL', FORMAT: 'json', QUERY: requeteAdql(q) });
    const r = await avecDelai(TAP, { method: 'POST', body: corps });
    if (!r.ok) throw new Error(`SIMBAD HTTP ${r.status}`);
    const liste = lireReponseTap(await r.json(), q);
    if (liste.length) return liste;
  } catch (e) { erreur = e; }
  try {
    const r = await avecDelai(SESAME + encodeURIComponent(q));
    if (!r.ok) throw new Error(`Sesame HTTP ${r.status}`);
    return lireReponseSesame(await r.text(), q);
  } catch (e) {
    throw erreur || e;
  }
}

const TYPES_CIBLE = ['galaxie', 'nebuleuse', 'amas_ouvert', 'amas_globulaire', 'etoile'];

/**
 * Remet au propre une cible « en ligne » lue dans le stockage local ou dans un lien de session (données non sûres) :
 * renvoie une cible bien formée, ou null si l'essentiel (identifiant, nom, coordonnées) manque.
 */
export function cibleEnLigneValide(c) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^en-ligne-[a-z0-9-]{1,80}$/.test(c.id)) return null;
  if (typeof c.nom !== 'string' || !c.nom.trim()) return null;
  const ra = c.ascension_droite_h; const dec = c.declinaison_deg;
  if (typeof ra !== 'number' || typeof dec !== 'number' || !(ra >= 0 && ra < 24) || !(dec >= -90 && dec <= 90)) return null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const texte = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null);
  const taille = Array.isArray(c.taille_apparente_arcmin) && c.taille_apparente_arcmin.length === 2 && c.taille_apparente_arcmin.every((x) => typeof x === 'number' && x > 0 && x < 1e5)
    ? [c.taille_apparente_arcmin[0], c.taille_apparente_arcmin[1]] : null;
  const liste = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 10).map((x) => x.slice(0, 80)) : []);
  return {
    id: c.id, nom: c.nom.trim().slice(0, 80), noms_communs: liste(c.noms_communs), alias: liste(c.alias),
    type: TYPES_CIBLE.includes(c.type) ? c.type : 'nebuleuse', sous_type: texte(c.sous_type, 40),
    ascension_droite_h: ra, declinaison_deg: dec, magnitude: num(c.magnitude), bande_magnitude: texte(c.bande_magnitude, 4),
    taille_apparente_arcmin: taille, angle_position_deg: num(c.angle_position_deg), brillance_surface: num(c.brillance_surface),
    constellation: texte(c.constellation, 20), source: 'SIMBAD (CDS, Strasbourg)', enLigne: true, otype: texte(c.otype, 12),
  };
}

const lireCibles = () => stockage.lire(CLE, []).map(cibleEnLigneValide).filter(Boolean);

/** Ajoute (ou met à jour) une cible trouvée en ligne : mémorisée localement et intégrée au catalogue. */
export function ajouterCibleEnLigne(brute) {
  const c = cibleEnLigneValide(brute);
  if (!c) return null;
  const liste = lireCibles().filter((x) => x.id !== c.id);
  liste.unshift(c);
  stockage.ecrire(CLE, liste.slice(0, 200));
  const i = state.data.cibles.findIndex((x) => x.id === c.id);
  if (i >= 0) state.data.cibles[i] = c; else state.data.cibles.push(c);
  return c;
}

/** Intègre au catalogue les cibles trouvées lors des visites précédentes. */
export function chargerCiblesEnLigne() {
  const ids = new Set(state.data.cibles.map((c) => c.id));
  for (const c of lireCibles()) if (!ids.has(c.id)) { ids.add(c.id); state.data.cibles.push(c); }
}

/**
 * Bloc « Chercher en ligne » : `requete()` donne le texte saisi, `onChoisir(cible)` reçoit l'objet retenu.
 */
export function rechercheEnLigne(requete, onChoisir) {
  const sortie = h('div', { class: 'enligne-resultats', 'aria-live': 'polite' });
  const bouton = h('button', { type: 'button', class: 'link' }, t('enligne_chercher'));
  bouton.onclick = async () => {
    const q = requete();
    if (!q || !q.trim()) { remplir(sortie, h('p', { class: 'muted' }, t('enligne_vide'))); return; }
    bouton.disabled = true;
    remplir(sortie, h('p', { class: 'muted' }, t('enligne_en_cours', { q })));
    try {
      const res = await rechercherEnLigne(q);
      if (!res.length) { remplir(sortie, h('p', { class: 's-limite' }, t('enligne_aucun', { q }))); return; }
      remplir(sortie, h('ul', { class: 'enligne-liste' }, res.map((c) => h('li', {},
        h('button', { type: 'button', onclick: () => { const ajoutee = ajouterCibleEnLigne(c); if (!ajoutee) return; toast(t('enligne_ajoute', { nom: ajoutee.nom })); remplir(sortie); onChoisir(ajoutee); } }, c.nom),
        h('span', { class: 'muted' }, ` ${t(`cible_type_${c.type}`)}${c.otype ? ` (${c.otype})` : ''}${c.magnitude != null ? ` · mag ${n(c.magnitude, 1)}` : ''}${c.taille_apparente_arcmin ? ` · ${n(c.taille_apparente_arcmin[0], 1)}′` : ''} · α ${n(c.ascension_droite_h, 3)} h, δ ${n(c.declinaison_deg, 2)}°`)))));
    } catch (e) {
      remplir(sortie, h('p', { class: 's-echec' }, t('enligne_erreur'), ' ', h('span', { class: 'muted' }, String(e.message || e))));
    } finally { bouton.disabled = false; }
  };
  return h('div', { class: 'enligne' }, h('p', { class: 'muted enligne-aide' }, t('enligne_aide'), ' ', bouton), sortie);
}
