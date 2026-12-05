// Saison des cibles : cache des nuits de l'année pour le lieu, nom des mois, graphique des 12 mois.
import { t, n, locale } from '../i18n.js';
import { nuitsAnnee, heuresParMois, resumeSaison } from '../calc/saison.js';
import { h } from './core.js';
import { s } from './faisabilite.js';

let cacheAnnee = null;

/** Nom du mois (0–11) dans la langue courante. */
export function nomMois(m, format = 'long') {
  return new Date(2001, m, 15).toLocaleDateString(locale(), { month: format });
}

/** Heures utiles par mois et résumé de saison d'une cible (nuits de l'année mises en cache par lieu). */
export function saisonCible(cible, lieu, annee, mois) {
  const cle = JSON.stringify([lieu.lat, lieu.lon, lieu.fuseau, annee]);
  if (!cacheAnnee || cacheAnnee.cle !== cle) cacheAnnee = { cle, annee: nuitsAnnee(lieu, annee), parCible: new Map() };
  const cleCible = `${cible.id || `${cible.ascension_droite_h},${cible.declinaison_deg}`}|${JSON.stringify(lieu.horizon)}`;
  if (!cacheAnnee.parCible.has(cleCible)) cacheAnnee.parCible.set(cleCible, heuresParMois(cible, cacheAnnee.annee, { horizon: lieu.horizon }));
  const heures = cacheAnnee.parCible.get(cleCible);
  return { heures, resume: heures ? resumeSaison(heures, mois) : null };
}

/** Graphique en barres : heures de nuit noire où la cible est à plus de 30° (Lune ignorée), mois par mois. */
export function graphiqueSaison(cible, lieu, annee, mois) {
  const { heures, resume } = saisonCible(cible, lieu, annee, mois);
  if (!heures) return null;
  const W = 640; const H = 170; const g = 34; const bas = 140; const haut = 18;
  const max = Math.max(8, Math.ceil(Math.max(...heures)));
  const lb = (W - g - 8) / 12;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('saison_titre') });
  for (let v = 0; v <= max; v += max > 8 ? 4 : 2) {
    const y = bas - ((bas - haut) * v) / max;
    svg.append(s('line', { x1: g, x2: W - 8, y1: y, y2: y, class: 'axis' }), s('text', { x: g - 6, y: y + 3, 'text-anchor': 'end' }, `${v} h`));
  }
  heures.forEach((hr, i) => {
    const x = g + i * lb + 4;
    const hauteur = ((bas - haut) * hr) / max;
    const cls = i === mois ? 'barre courant' : resume.favorables.includes(i) ? 'barre favorable' : 'barre';
    const r = s('rect', { x, y: bas - hauteur, width: lb - 8, height: Math.max(0, hauteur), rx: 3, class: cls });
    r.append(s('title', {}, `${nomMois(i)} : ${n(hr, 1)} h`));
    svg.append(r, s('text', { x: x + (lb - 8) / 2, y: bas + 16, 'text-anchor': 'middle', class: i === mois ? 'mois-courant' : '' }, nomMois(i, 'short')));
  });
  return h('figure', { class: 'chart panel saison-chart' },
    h('figcaption', {}, h('strong', {}, t('saison_titre')),
      h('p', { class: 'muted' }, resume.meilleur != null
        ? t('saison_resume', { m: nomMois(resume.meilleur), h: n(resume.max, 1), fav: resume.favorables.map((i) => nomMois(i, 'short')).join(', ') })
        : t('saison_jamais'))),
    svg);
}
