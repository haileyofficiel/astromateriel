// Simulateur de cadrage : champ du capteur dessiné sur la cible (projection gnomonique, nord en haut, est à gauche),
// rotation de la caméra, mosaïque, objets voisins du catalogue, comparaison avec une seconde configuration.
import { t, n, nomsUsuels } from '../i18n.js';
import { rechercherCible, normaliser } from '../data.js';
import { rechercheEnLigne } from './enligne.js';
import { optiqueEffective } from '../calc/compat.js';
import { fovDeg, echantillonnage } from '../calc/optics.js';
import * as Astro from '../calc/astro.js';
import { h, remplir, state, configObjets, enregistrer, nomComplet, stat, toast, icone } from './core.js';
import { lieuCourant } from './lieu.js';
import { s } from './faisabilite.js';
import { RELEVES, urlImageCiel, releveAdapte, coinsPanneaux, centresPanneaux, lienAladin, ouvrirAladin } from './ciel.js';
import { csvMosaique, scriptStellarium, texteCoordonnees } from '../calc/export.js';
import { parametresCadrage, panneauSimulation } from './simulation.js';
import { geometrie, ouvertureAnneaux } from '../calc/simulation.js';

const RAD = Math.PI / 180;
const FOND_DEFAUT = RELEVES[0].id;
let derniereUrl = null; // dernière image du ciel affichée (évite de recharger pendant une rotation)
let minuterie = null;

/** Projection gnomonique (degrés) autour de (ra0 h, dec0 °) ; x positif vers l'ouest (est à gauche), y vers le nord. */
export function projeter(raH, decDeg, ra0H, dec0Deg) {
  const da = (raH - ra0H) * 15 * RAD;
  const d = decDeg * RAD; const d0 = dec0Deg * RAD;
  const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(da);
  if (cosc <= 0) return null;
  const xi = (Math.cos(d) * Math.sin(da)) / cosc;
  const eta = (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(da)) / cosc;
  return { x: -xi / RAD, y: eta / RAD };
}

/** Champ (°) d'une configuration, ou null. */
export function champConfig(objs) {
  const opt = optiqueEffective(objs);
  if (!opt || !objs.camera) return null;
  const c = objs.camera.specs;
  return { l: fovDeg(c.capteur.largeur_mm, opt.focale), h: fovDeg(c.capteur.hauteur_mm, opt.focale), focale: opt.focale, ech: echantillonnage(c.pixel_um, opt.focale) };
}

/** Dimensions totales (°) d'une mosaïque cols × rows avec un recouvrement (fraction). */
export function tailleMosaique(fov, cols, rows, recouvrement) {
  return { l: fov.l * (cols - (cols - 1) * recouvrement), h: fov.h * (rows - (rows - 1) * recouvrement) };
}

/** Position et taille de la cible (les corps du Système solaire sont calculés pour maintenant). */
function positionCible(c) {
  if (!c.corps) return { ra: c.ascension_droite_h, dec: c.declinaison_deg, taille: c.taille_apparente_arcmin, pa: c.angle_position_deg, mag: c.magnitude };
  const lieu = lieuCourant();
  const d = new Date();
  const p = Astro.positionApparente(c, d, lieu);
  const pr = Astro.proprietesCorps(c, d, lieu);
  return { ra: p.ra, dec: p.dec, taille: pr.taille_apparente_arcmin, pa: null, mag: pr.magnitude, fraction: pr.fraction ?? 1 };
}

export function vueCadrage(main, params = new URLSearchParams()) {
  const cd = state.cadrage;
  if (params.has('cible')) {
    const c = state.data.cibles.find((x) => x.id === params.get('cible'));
    if (c) cd.cibleId = c.id;
    else if (params.get('cible')) toast(t('lien_cible_inconnue', { id: params.get('cible').slice(0, 40) }));
    enregistrer();
    history.replaceState(null, '', '#/cadrage');
  }
  if (!cd.cibleId) cd.cibleId = state.faisa.cibleId || 'm31';
  const cible = state.data.cibles.find((x) => x.id === cd.cibleId) || state.data.cibles.find((x) => x.id === 'm31');
  const dessin = h('div', { class: 'cadrage-svg' });
  const infos = h('div', { 'aria-live': 'polite' });
  const etatImage = h('p', { class: 'muted credit-ciel', 'aria-live': 'polite' });
  const zoneAladin = h('div', { class: 'aladin', hidden: true });
  if (cd.fond === undefined) cd.fond = FOND_DEFAUT;
  if (cd.objets === undefined) cd.objets = true;
  let dernierRendu = null;

  let simulation = null;
  const rendre = () => {
    const parametres = parametresCadrage(cible);
    const g = geometrie(parametres.p);
    const fov = { l: g.l, h: g.h, focale: g.focale, ech: g.ech };
    const pos = positionCible(cible);
    const ov = Math.max(0, Math.min(0.5, (+cd.recouvrement || 0) / 100));
    const cols = Math.max(1, Math.min(8, +cd.cols || 1));
    const rows = Math.max(1, Math.min(8, +cd.rows || 1));
    const mos = fov ? tailleMosaique(fov, cols, rows, ov) : null;
    const comp = cd.comparerId !== '' && state.configsSauvees[+cd.comparerId] ? state.configsSauvees[+cd.comparerId] : null;
    const fov2 = comp ? champConfig(configObjets(comp.config)) : null;
    const tailleCible = pos.taille && pos.taille[0] ? pos.taille[0] / 60 : 0.1;
    const etendue = Math.max(mos ? Math.hypot(mos.l, mos.h) : 0, fov2 ? Math.hypot(fov2.l, fov2.h) : 0, tailleCible * 1.4, cd.lune ? 0.6 : 0, 0.05) * (+cd.zoom || 1.25);
    const W = 640; const H = 480;
    const echelle = Math.min(W, H) / etendue; // px par degré
    const X = (x) => W / 2 + x * echelle;
    const Y = (y) => H / 2 - y * echelle;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('cadrage_titre'), class: 'cadrage', xmlns: 'http://www.w3.org/2000/svg' });
    svg.append(s('rect', { x: 0, y: 0, width: W, height: H, class: 'ciel' }));

    // Image réelle du ciel (relevé HiPS via hips2fits) : carré de côté W centré, même projection gnomonique
    const fovImage = W / echelle;
    const hips = cd.fond ? releveAdapte(cd.fond, fovImage) : null;
    if (hips) {
      svg.classList.add('avec-image');
      const url = urlImageCiel({ raH: pos.ra, decDeg: pos.dec, fovDeg: fovImage, taillePx: 1024, hips });
      const img = s('image', { x: 0, y: (H - W) / 2, width: W, height: W, preserveAspectRatio: 'none', class: 'fond-ciel' });
      const nomReleve = (RELEVES.find((r) => r.id === hips) || { nom: hips }).nom;
      img.addEventListener('load', () => { derniereUrl = url; etatImage.textContent = t('image_credit', { releve: nomReleve }); });
      img.addEventListener('error', () => { etatImage.textContent = t('image_indisponible'); });
      const charger = () => { img.setAttribute('href', url); etatImage.textContent = url === derniereUrl ? t('image_credit', { releve: nomReleve }) : t('image_chargement', { releve: nomReleve }); };
      clearTimeout(minuterie);
      if (url === derniereUrl) charger(); else minuterie = setTimeout(charger, 350);
      svg.append(img);
    } else {
      etatImage.textContent = '';
    }

    // Objets du catalogue dans le champ dessiné (étoiles et ciel profond)
    const rayon = (etendue / 2) * Math.SQRT2;
    const voisins = [];
    for (const c of state.data.cibles) {
      if (c.corps) continue;
      const p = projeter(c.ascension_droite_h, c.declinaison_deg, pos.ra, pos.dec);
      if (!p || Math.abs(p.x) > rayon || Math.abs(p.y) > rayon) continue;
      voisins.push({ c, p });
    }
    // Catalogue étendu : sélection toujours affichée ; objets étendus limités aux plus visibles (éclat, taille
    // utile à l'échelle du champ), 25 au plus, pour garder un schéma lisible.
    const champArcmin = etendue * 60;
    const utile = (c) => {
      if (!c.etendu || c.id === cible.id) return true;
      if (c.type === 'etoile') return (c.magnitude ?? 9) <= 5.5;
      const taille = c.taille_apparente_arcmin ? c.taille_apparente_arcmin[0] : 0;
      return (c.magnitude != null && c.magnitude <= 12) || (c.sous_type !== 'sombre' && taille >= champArcmin * 0.03 && taille <= champArcmin * 0.8);
    };
    const rang = (c) => (c.magnitude != null ? c.magnitude : 14) - Math.min(4, (c.taille_apparente_arcmin ? c.taille_apparente_arcmin[0] : 0) / Math.max(1, champArcmin) * 8);
    const base = voisins.filter((v) => !v.c.etendu || v.c.id === cible.id);
    const etendus = voisins.filter((v) => v.c.etendu && v.c.id !== cible.id && utile(v.c)).sort((a, b) => rang(a.c) - rang(b.c)).slice(0, 25);
    voisins.length = 0; voisins.push(...base, ...etendus);
    for (const { c, p } of (cd.objets || !hips ? voisins : voisins.filter((v) => v.c.id === cible.id))) {
      if (c.type === 'etoile') {
        const r = Math.max(1.5, 6 - (c.magnitude ?? 5));
        svg.append(s('circle', { cx: X(p.x), cy: Y(p.y), r, class: 'etoile' }));
        if (c.id !== cible.id && !/^HIP /.test(c.nom)) svg.append(s('text', { x: X(p.x) + r + 2, y: Y(p.y) + 4, class: 'label' }, c.nom));
      } else {
        const a = (c.taille_apparente_arcmin && c.taille_apparente_arcmin[0] ? c.taille_apparente_arcmin[0] : 2) / 60;
        const b = (c.taille_apparente_arcmin && c.taille_apparente_arcmin[1] ? c.taille_apparente_arcmin[1] : a * 60) / 60;
        const el = s('ellipse', { cx: 0, cy: 0, rx: Math.max(2, (b / 2) * echelle), ry: Math.max(2, (a / 2) * echelle), class: c.id === cible.id ? 'cible' : `dso t-${c.type}`,
          transform: `translate(${X(p.x)} ${Y(p.y)}) rotate(${-(c.angle_position_deg || 0)})` });
        svg.append(el);
        // Étiquette au-dessus du sommet réel de l'ellipse (qui dépend de son orientation)
        const th = ((c.angle_position_deg || 0) * Math.PI) / 180;
        const demiHaut = Math.hypot((a / 2) * echelle * Math.cos(th), (b / 2) * echelle * Math.sin(th));
        svg.append(s('text', { x: X(p.x) + 4, y: Y(p.y) - Math.max(4, demiHaut) - 4, class: c.id === cible.id ? 'label cible-label' : 'label' }, c.nom));
      }
    }
    if (cible.corps) {
      svg.append(s('circle', { cx: W / 2, cy: H / 2, r: Math.max(2, (tailleCible / 2) * echelle), class: 'cible' }));
      svg.append(s('text', { x: W / 2 + 6, y: H / 2 - Math.max(4, (tailleCible / 2) * echelle) - 3, class: 'label cible-label' }, cible.nom));
    }
    if (cd.lune) svg.append(s('circle', { cx: W / 2, cy: H / 2, r: (0.5175 / 2) * echelle, class: 'lune-echelle' }));

    // Capteur(s)
    const rot = +cd.rotation || 0;
    if (fov) {
      const g = s('g', { transform: `translate(${W / 2} ${H / 2}) rotate(${-rot})` });
      const pasX = fov.l * (1 - ov); const pasY = fov.h * (1 - ov);
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const cx = (i - (cols - 1) / 2) * pasX; const cy = (j - (rows - 1) / 2) * pasY;
          g.append(s('rect', { x: (cx - fov.l / 2) * echelle, y: (cy - fov.h / 2) * echelle, width: fov.l * echelle, height: fov.h * echelle, class: 'capteur' }));
          if (cols * rows > 1) g.append(s('text', { x: cx * echelle - 6, y: cy * echelle + 4, class: 'label panneau' }, String(j * cols + i + 1)));
        }
      }
      // repère du « haut » du capteur
      g.append(s('path', { d: `M ${-6} ${(-mos.h / 2) * echelle - 2} L 0 ${(-mos.h / 2) * echelle - 10} L 6 ${(-mos.h / 2) * echelle - 2} Z`, class: 'repere' }));
      svg.append(g);
    }
    if (fov2) {
      svg.append(s('rect', { x: W / 2 - (fov2.l / 2) * echelle, y: H / 2 - (fov2.h / 2) * echelle, width: fov2.l * echelle, height: fov2.h * echelle, class: 'capteur2',
        transform: `rotate(${-rot} ${W / 2} ${H / 2})` }));
    }
    // Boussole et échelle
    svg.append(s('text', { x: 24, y: 22, class: 'label boussole' }, 'N ↑'));
    svg.append(s('text', { x: 8, y: 40, class: 'label boussole' }, '← E'));
    const pasEchelle = [1 / 60, 5 / 60, 10 / 60, 15 / 60, 30 / 60, 1, 2, 5, 10, 20].find((v) => v * echelle >= 60) || 20;
    svg.append(s('line', { x1: W - 20 - pasEchelle * echelle, x2: W - 20, y1: H - 18, y2: H - 18, class: 'echelle' }));
    svg.append(s('text', { x: W - 20 - pasEchelle * echelle, y: H - 24, class: 'label' }, pasEchelle >= 1 ? `${pasEchelle}°` : `${Math.round(pasEchelle * 60)}′`));
    remplir(dessin, svg);
    dernierRendu = { pos, fov, cols, rows, ov, rot, fov2, etendue, hips: hips || FOND_DEFAUT };

    // Informations
    const remplissage = fov && pos.taille && pos.taille[0] ? Math.max(pos.taille[0] / 60 / mos.l, (pos.taille[1] || pos.taille[0]) / 60 / mos.h) : null;
    remplir(infos,
      fov ? h('div', { class: 'stats' },
        stat(t('champ'), `${n(fov.l, 2)}° × ${n(fov.h, 2)}°`, `${n(fov.l * 60, 0)}′ × ${n(fov.h * 60, 0)}′`),
        cols * rows > 1 ? stat(t('mosaique'), `${n(mos.l, 2)}° × ${n(mos.h, 2)}°`, t('panneaux_n', { n: cols * rows })) : null,
        stat(t('echantillonnage'), `${n(fov.ech, 2)} ″/px`),
        remplissage != null ? stat(t('remplissage'), `${n(remplissage * 100, 0)} %`, remplissage > 1 ? t('depasse_champ') : null) : null,
        fov2 ? stat(comp.nom, `${n(fov2.l, 2)}° × ${n(fov2.h, 2)}°`, t('pointilles')) : null)
        : null,
      parametres.sansConfig && !Object.keys(parametres.modifs).length ? h('p', { class: 'muted' }, icone('info'), ' ', t('sim_generique_court')) : null,
      h('p', { class: 'muted' }, t('cadrage_aide', { n: voisins.length })),
      fov && remplissage > 0.9 ? h('p', {}, h('button', { type: 'button', onclick: () => {
        // n panneaux couvrent f × (n − (n − 1) × ov) : on cherche le plus petit n couvrant la cible + 10 %
        const besoin = (cibleDeg, f) => Math.max(1, Math.ceil((cibleDeg * 1.1 - f * ov) / (f * (1 - ov))));
        cd.cols = Math.min(8, besoin(pos.taille[0] / 60, fov.l)); cd.rows = Math.min(8, besoin((pos.taille[1] || pos.taille[0]) / 60, fov.h));
        enregistrer(); vueCadrage(main);
      } }, t('mosaique_auto'))) : null);
    if (simulation) simulation.rafraichir();
    if (badgeModif) badgeModif.hidden = !Object.keys(parametres.modifs).length;
  };

  const champ = (label, el, attrs = {}) => h('label', { class: 'field', ...attrs }, h('span', {}, label), el);
  const maj = (cle, rerender = false) => (ev) => { cd[cle] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value; enregistrer(); if (rerender) vueCadrage(main); else { if (cle === 'rotation') sortieRot.textContent = `${cd.rotation}°`; rendre(); } };
  const sortieRot = h('output', {}, `${cd.rotation || 0}°`);

  const liste = h('datalist', { id: 'cadrage-suggestions' });
  const inputCible = h('input', { type: 'text', list: 'cadrage-suggestions', value: cible.nom, autocomplete: 'off', id: 'cadrage-cible',
    oninput: (ev) => remplir(liste, rechercherCible(state.data.cibles, ev.target.value, 15).map((c) => h('option', { value: c.nom }, [c.nom, ...nomsUsuels(c)].join(' — ')))),
    onchange: (ev) => {
      const q = ev.target.value.trim();
      const tr = rechercherCible(state.data.cibles, q, 1)[0];
      if (!tr) { if (q) toast(t('cible_inconnue', { q, nom: cible.nom })); ev.target.value = cible.nom; return; }
      if (tr.id === cible.id) { ev.target.value = cible.nom; return; }
      cd.cibleId = tr.id; enregistrer();
      // Après que le focus s'est posé sur le champ suivant (voir remplir) : la vue est reconstruite sans le perdre.
      setTimeout(() => vueCadrage(main), 0);
    } });

  const telecharger = () => {
    const svg = dessin.querySelector('svg');
    if (!svg) return;
    const clone = svg.cloneNode(true);
    // Couleurs figées pour un fichier autonome
    const css = `.ciel{fill:#05070f}.etoile{fill:#fff}.label{fill:#cfd6ea;font:11px sans-serif}.cible{fill:none;stroke:#ffd479;stroke-width:2}.dso{fill:none;stroke:#7aa2ff}.capteur{fill:rgba(255,80,80,.06);stroke:#ff6b6b;stroke-width:2}.capteur2{fill:none;stroke:#62d2a2;stroke-width:2;stroke-dasharray:6 4}.lune-echelle{fill:none;stroke:#aaa;stroke-dasharray:3 3}.echelle{stroke:#cfd6ea;stroke-width:2}.repere{fill:#ff6b6b}`;
    clone.insertBefore(s('style', {}, css), clone.firstChild);
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `cadrage-${normaliser(cible.nom)}.svg` });
    document.body.append(a); a.click(); a.remove();
    toast(t('svg_telecharge'));
  };

  const fichier = (contenu, nom, type) => {
    const a = h('a', { href: URL.createObjectURL(new Blob([contenu], { type })), download: nom });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const donneesExport = () => {
    const r = dernierRendu;
    if (!r || !r.fov) return null;
    const panneaux = centresPanneaux({ fov: r.fov, cols: r.cols, rows: r.rows, recouvrement: r.ov, rotation: r.rot, ra0H: r.pos.ra, dec0Deg: r.pos.dec });
    return { nom: cible.nom, ra: r.pos.ra, dec: r.pos.dec, rotation: r.rot, fov: r.fov, recouvrement: r.ov, panneaux, fovDeg: Math.max(r.fov.l, r.fov.h) * Math.max(r.cols, r.rows) };
  };
  const exporterCsv = () => {
    const d = donneesExport(); if (!d) return;
    fichier(csvMosaique(d), `mosaique-${normaliser(cible.nom)}.csv`, 'text/csv'); toast(t('export_fait'));
  };
  const exporterStellarium = () => {
    const d = donneesExport(); if (!d) return;
    const lieu = lieuCourant();
    let dateUtc = null;
    try { dateUtc = Astro.heureLocaleVersUtc(state.faisa.date, state.faisa.heure, lieu.fuseau); } catch { /* date invalide */ }
    fichier(scriptStellarium({ ...d, lieu, dateUtc: dateUtc && !Number.isNaN(dateUtc.getTime()) ? dateUtc : null }), `cadrage-${normaliser(cible.nom)}.ssc`, 'text/plain');
    toast(t('export_fait'));
  };
  const copierCoordonnees = async () => {
    const d = donneesExport(); if (!d) return;
    try { await navigator.clipboard.writeText(texteCoordonnees(d)); toast(t('coord_copiees')); } catch { fichier(texteCoordonnees(d), `coordonnees-${normaliser(cible.nom)}.txt`, 'text/plain'); }
  };

  const explorer = async (btn) => {
    if (!dernierRendu) return;
    const r = dernierRendu;
    btn.disabled = true;
    zoneAladin.hidden = false;
    remplir(zoneAladin, h('p', { class: 'muted' }, t('aladin_chargement')));
    const div = h('div', { class: 'aladin-vue' });
    try {
      const champs = [];
      if (r.fov) champs.push({ couleur: '#ff6b6b', coins: coinsPanneaux({ fov: r.fov, cols: r.cols, rows: r.rows, recouvrement: r.ov, rotation: r.rot, ra0H: r.pos.ra, dec0Deg: r.pos.dec }) });
      if (r.fov2) champs.push({ couleur: '#62d2a2', coins: coinsPanneaux({ fov: r.fov2, rotation: r.rot, ra0H: r.pos.ra, dec0Deg: r.pos.dec }) });
      remplir(zoneAladin, div, h('p', { class: 'muted' }, t('aladin_credit')));
      await ouvrirAladin(div, { raH: r.pos.ra, decDeg: r.pos.dec, fovDeg: Math.min(180, r.etendue), hips: r.hips, champs });
      div.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      remplir(zoneAladin, h('p', { class: 's-echec' }, `${t('aladin_erreur')} ${err.message || err}`));
    } finally {
      btn.disabled = false;
    }
  };

  const objs = configObjets();
  const badgeModif = h('span', { class: 'badge utilisateur', hidden: true }, t('sim_modifiee'));
  simulation = panneauSimulation({
    cible,
    pos: () => positionCible(cible),
    objets: () => {
      const pos = positionCible(cible);
      const liste = state.data.cibles.filter((c) => !c.corps).map((c) => ({ ra: c.ascension_droite_h, dec: c.declinaison_deg, mag: c.magnitude, type: c.type, taille: c.taille_apparente_arcmin, pa: c.angle_position_deg }));
      if (cible.corps) liste.push({ ra: pos.ra, dec: pos.dec, mag: pos.mag, type: cible.type, taille: pos.taille, pa: 0, corps: cible.corps, fraction: pos.fraction, anneauxDeg: ouvertureAnneaux() });
      return liste;
    },
    onChange: () => rendre(),
  });
  remplir(main,
    h('h1', {}, t('cadrage_titre')),
    h('p', { class: 'muted' }, t('cadrage_intro')),
    h('div', { class: 'layout-2' },
      h('form', { class: 'panel', onsubmit: (ev) => ev.preventDefault() },
        champ(t('cible'), inputCible), liste,
        rechercheEnLigne(() => inputCible.value, (c) => { cd.cibleId = c.id; enregistrer(); vueCadrage(main); }),
        h('p', {}, h('strong', {}, `${t('configuration')} : `), [objs.camera, objs.optique, objs.reducteur].filter(Boolean).map(nomComplet).join(' + ') || t('sim_appareil_generique'),
          ' ', badgeModif, ' — ', h('button', { type: 'button', class: 'link', onclick: () => document.getElementById('sim-parametres')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, t('sim_reglages'))),
        champ(`${t('rotation')} `, h('div', { class: 'row' }, h('input', { type: 'range', min: -90, max: 90, step: 1, value: cd.rotation || 0, oninput: maj('rotation') }), sortieRot)),
        h('div', { class: 'row' },
          champ(t('colonnes'), h('input', { type: 'number', min: 1, max: 8, value: cd.cols, inputmode: 'numeric', onchange: maj('cols') })),
          champ(t('rangees'), h('input', { type: 'number', min: 1, max: 8, value: cd.rows, inputmode: 'numeric', onchange: maj('rows') })),
          champ(t('recouvrement'), h('input', { type: 'number', min: 0, max: 50, value: cd.recouvrement, inputmode: 'numeric', onchange: maj('recouvrement') }))),
        champ(t('zoom'), h('input', { type: 'range', min: 0.6, max: 4, step: 0.05, value: cd.zoom || 1.25, oninput: maj('zoom') })),
        state.configsSauvees.length ? champ(t('comparer_config'), h('select', { onchange: maj('comparerId') }, h('option', { value: '' }, t('aucun')),
          state.configsSauvees.map((sv, i) => h('option', { value: i, selected: String(cd.comparerId) === String(i) }, sv.nom)))) : null,
        champ(t('fond_ciel_image'), h('select', { onchange: maj('fond') }, h('option', { value: '', selected: !cd.fond }, t('fond_schema')),
          RELEVES.map((r) => h('option', { value: r.id, selected: cd.fond === r.id }, `${r.nom} — ${r.note}`)))),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cd.objets, onchange: maj('objets') }), ` ${t('afficher_objets')}`),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cd.lune, onchange: maj('lune') }), ` ${t('lune_echelle')}`),
        h('div', { class: 'row' },
          h('button', { type: 'button', onclick: () => { Object.assign(cd, { rotation: 0, cols: 1, rows: 1, zoom: 1.25 }); enregistrer(); vueCadrage(main); } }, t('reinitialiser')),
          h('button', { type: 'button', onclick: telecharger }, t('telecharger_svg')),
          h('a', { class: 'button', href: `#/faisabilite?cible=${encodeURIComponent(cible.id)}` }, t('nav_faisabilite')))),
      h('section', { class: 'panel' }, dessin, etatImage,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'primary', onclick: (ev) => explorer(ev.currentTarget) }, icone('telescope'), t('explorer_aladin')),
          h('a', { class: 'button', target: '_blank', rel: 'noopener noreferrer', href: lienAladin({ raH: positionCible(cible).ra, decDeg: positionCible(cible).dec, fovDeg: 2, hips: cd.fond || FOND_DEFAUT }) }, t('ouvrir_aladin'), icone('externe'))),
        h('div', { class: 'export-cadrage' },
          h('span', { class: 'muted' }, t('exporter_vers')),
          h('button', { type: 'button', onclick: exporterCsv, title: t('export_csv_aide') }, icone('telecharger'), t('export_csv')),
          h('button', { type: 'button', onclick: exporterStellarium, title: t('export_ssc_aide') }, icone('telecharger'), t('export_ssc')),
          h('button', { type: 'button', onclick: copierCoordonnees }, t('copier_coord')),
          h('a', { class: 'button', href: '#/session' }, icone('partage'), t('partager_session'))),
        zoneAladin, infos)),
    simulation.element,
  );
  rendre();
}
