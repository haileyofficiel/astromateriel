// Chargement des données versionnées (catalogue de matériel, cibles, lieux).
export const FICHIERS_EQUIPEMENT = ['cameras', 'telescopes', 'reducteurs', 'objectifs', 'montures', 'trepieds', 'tetes', 'guidage', 'filtres'];
export const FICHIERS_CIBLES = ['solar-system', 'stars', 'deep-sky'];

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
    cibles: cibles.flatMap((f) => f.cibles.map((c) => ({ ...c, _catalogue: { source: f.source, licence: f.licence } }))),
    catalogues: cibles.map((f, i) => ({ fichier: FICHIERS_CIBLES[i], source: f.source, licence: f.licence, attribution: f.attribution })),
    lieux: lieux.lieux,
  };
}

/** Normalise un nom pour la recherche (minuscules, sans accents ni espaces). */
export function normaliser(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s\-_.]/g, '');
}

/** Recherche une cible par nom, alias ou nom commun (« Vega », « M31 », « NGC 7000 », « Andromède »…). */
export function rechercherCible(cibles, requete, limite = 12) {
  const q = normaliser(requete);
  if (!q) return [];
  const scores = [];
  for (const c of cibles) {
    const noms = [c.nom, ...(c.alias || []), ...(c.noms_communs || [])].map(normaliser);
    let score = -1;
    if (noms.some((n) => n === q)) score = 3;
    else if (noms.some((n) => n.startsWith(q))) score = 2;
    else if (noms.some((n) => n.includes(q))) score = 1;
    if (score >= 0) scores.push({ c, score });
  }
  return scores.sort((a, b) => b.score - a.score || a.c.nom.length - b.c.nom.length).slice(0, limite).map((x) => x.c);
}
