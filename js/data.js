// Chargement des données versionnées (catalogue de matériel, cibles, lieux).
export const FICHIERS_EQUIPEMENT = ['cameras', 'telescopes', 'reducteurs', 'objectifs', 'montures', 'trepieds', 'tetes', 'guidage', 'filtres',
  'cameras-catalogue', 'telescopes-catalogue', 'montures-catalogue', 'objectifs-lensfun'];
export const FICHIERS_CIBLES = ['solar-system', 'stars', 'deep-sky', 'openngc', 'nebuleuses-amas', 'etoiles-hipparcos'];
/** Fichiers de la sélection (cibles choisies, classées par défaut dans « Ce soir ») ; les autres forment le catalogue étendu. */
export const FICHIERS_SELECTION = ['solar-system', 'stars', 'deep-sky'];

/** Développe un fichier compact ({ champs, lignes }) en objets au format des cibles. */
export function developperCibles(f) {
  if (!f.lignes) return f.cibles;
  const i = Object.fromEntries(f.champs.map((c, k) => [c, k]));
  return f.lignes.map((l) => ({
    id: l[i.id], nom: l[i.nom], noms_communs: l[i.communs] || [], alias: l[i.alias] || [],
    type: l[i.type], sous_type: l[i.sous_type], ascension_droite_h: l[i.ra], declinaison_deg: l[i.dec],
    magnitude: l[i.mag], bande_magnitude: l[i.bande],
    taille_apparente_arcmin: l[i.maj] ? [l[i.maj], l[i.min] || l[i.maj]] : null,
    angle_position_deg: l[i.pa], brillance_surface: l[i.sb], constellation: l[i.const], source: f.source, etendu: true,
  }));
}

async function lireJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`);
  return r.json();
}

export async function chargerDonnees(base = './data') {
  const [equip, cibles, lieux] = await Promise.all([
    Promise.all(FICHIERS_EQUIPEMENT.map((f) => lireJson(`${base}/equipment/${f}.json`))),
    Promise.all(FICHIERS_CIBLES.map((f) => lireJson(`${base}/targets/${f}.json`))),
    lireJson(`${base}/locations.json`),
  ]);
  return {
    equipements: equip.flatMap((f) => f.equipements),
    cibles: cibles.flatMap((f) => { const cat = { source: f.source, licence: f.licence }; return developperCibles(f).map((c) => ({ ...c, _catalogue: cat })); }),
    catalogues: cibles.map((f, i) => ({ fichier: FICHIERS_CIBLES[i], source: f.source, licence: f.licence, attribution: f.attribution })),
    lieux: lieux.lieux,
  };
}

/** Objet du catalogue étendu assez brillant ou étendu pour un classement « objets notables ». */
export function estNotable(c) {
  if (!c.etendu) return true;
  if (c.type === 'etoile') return false;
  const taille = c.taille_apparente_arcmin ? c.taille_apparente_arcmin[0] : 0;
  return (c.magnitude != null && c.magnitude <= 12) || taille >= 6;
}

/** Cibles à classer selon le catalogue choisi : « selection », « notables » ou « tout ». */
export function ciblesCatalogue(cibles, mode = 'selection') {
  if (mode === 'tout') return cibles;
  if (mode === 'notables') return cibles.filter(estNotable);
  return cibles.filter((c) => !c.etendu);
}

/** Normalise un nom pour la recherche (minuscules, sans accents ni espaces). */
export function normaliser(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s\-_.]/g, '');
}

const nomsNormalises = new WeakMap();

/** Recherche une cible par nom, alias ou nom commun (« Vega », « M31 », « NGC 7000 », « Andromède »…). */
export function rechercherCible(cibles, requete, limite = 12) {
  const q = normaliser(requete);
  if (!q) return [];
  const scores = [];
  for (const c of cibles) {
    let noms = nomsNormalises.get(c);
    if (!noms) { noms = [c.nom, ...(c.alias || []), ...(c.noms_communs || []), ...(c.noms_fr || [])].map(normaliser); nomsNormalises.set(c, noms); }
    let score = -1;
    if (noms.some((n) => n === q)) score = 3;
    else if (noms.some((n) => n.startsWith(q))) score = 2;
    else if (noms.some((n) => n.includes(q))) score = 1;
    if (score >= 0) scores.push({ c, score });
  }
  return scores.sort((a, b) => b.score - a.score || a.c.nom.length - b.c.nom.length).slice(0, limite).map((x) => x.c);
}
