// Simulateur de rendu (onglet Cadrage) : tous les paramètres de l'appareil et de la prise de vue sont modifiables
// et l'image simulée (une pose brute ou l'empilement traité) est recalculée à chaque changement.
import { t, n } from '../i18n.js';
import { h, remplir, state, configObjets, enregistrer, nomComplet, stat, icone } from './core.js';
import { lieuCourant } from './lieu.js';
import { BORTLE_SQM, ouvertureObjectif } from '../calc/optics.js';
import * as Sim from '../calc/simulation.js';
import { urlImageCiel, releveAdapte, RELEVES } from './ciel.js';

const cacheSources = new Map();
let jeton = 0;
let minuterieSim = null;

/** Paramètres de base (configuration + lieu + préférences de faisabilité) et paramètres effectifs. */
export function parametresCadrage(cible = null) {
  const objs = configObjets();
  const lieu = lieuCourant();
  const brillant = cible && cible.corps && cible.corps !== 'soleil';
  const { params, supposes } = Sim.parametresDepuisConfig(objs, {
    sqm: BORTLE_SQM[lieu.bortle] ?? 20.1, seeing: +state.faisa.seeing || 3, poseS: +state.faisa.poseS || 120,
  });
  // Planètes et Lune : vidéo de poses très courtes (imagerie chanceuse) plutôt que des poses longues
  if (brillant) Object.assign(params, cible.corps === 'lune' ? { poseS: 0.002, nbPoses: 500, garde: 20 } : { poseS: 0.01, nbPoses: 3000, garde: 10 });
  const modifs = state.cadrage.sim || {};
  return { base: params, supposes, p: Sim.fusionnerParametres(params, modifs), modifs, objs, sansConfig: !objs.camera || !objs.optique };
}

/** Charge une image (avec CORS pour pouvoir lire ses pixels). */
function chargerImage(url, delaiMs = 25000) {
  return new Promise((resoudre, rejeter) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const minut = setTimeout(() => { img.src = ''; rejeter(new Error('timeout')); }, delaiMs);
    img.onload = () => { clearTimeout(minut); resoudre(img); };
    img.onerror = () => { clearTimeout(minut); rejeter(new Error('image')); };
    img.src = url;
  });
}

/** Source de la simulation : relevé réel (calibré) ou, à défaut, ciel synthétique. */
async function source({ pos, plan, fond, cible, objets }) {
  const fovDeg = plan.fovSource;
  const hips = fond ? releveAdapte(fond, fovDeg) : null;
  const cle = `${hips}|${pos.ra.toFixed(5)}|${pos.dec.toFixed(4)}|${plan.cote}|${plan.P.toFixed(5)}`;
  if (cacheSources.has(cle) && !cible.corps) return cacheSources.get(cle);
  const synth = () => ({
    ...Sim.cielSynthetique({ cote: plan.cote, P: plan.P, ra0: pos.ra, dec0: pos.dec, objets, graine: Math.round(pos.ra * 1000 + pos.dec * 10) }),
    origine: 'synthetique',
  });
  let src;
  if (hips && plan.cote <= 2400 && !cible.corps) {
    try {
      const img = await chargerImage(urlImageCiel({ raH: pos.ra, decDeg: pos.dec, fovDeg, taillePx: plan.cote, hips }));
      const cv = document.createElement('canvas');
      cv.width = plan.cote; cv.height = plan.cote;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, plan.cote, plan.cote);
      const px = ctx.getImageData(0, 0, plan.cote, plan.cote).data;
      src = { ...Sim.plansDepuisRelevé(px, plan.cote, plan.P, cible), psf: Sim.PSF_RELEVES[hips] ?? 3, origine: 'releve', releve: (RELEVES.find((r) => r.id === hips) || { nom: hips }).nom };
    } catch {
      src = { ...synth(), echecReleve: true };
    }
  } else src = synth();
  if (cacheSources.size > 6) cacheSources.delete(cacheSources.keys().next().value);
  cacheSources.set(cle, src);
  return src;
}

/** Durée de pose lisible : millisecondes sous la seconde. */
function duree(s) {
  return s < 1 ? `${n(s * 1000, s < 0.01 ? 1 : 0)} ms` : `${n(s, s < 10 ? 1 : 0)} s`;
}

const UNITES = { focale: 'mm', ouverture: 'mm', obstruction: '%', largeur: 'mm', hauteur: 'mm', pixel: 'µm', rn: 'e⁻', puits: 'e⁻', qe: '%', dark: 'e⁻/s',
  binning: '×', poseS: 's', nbPoses: '', garde: '%', rms: '″', ep: '±″', periode: 's', seeing: '″', sqm: 'mag/″²' };
const PAS = { garde: 1, focale: 1, ouverture: 1, obstruction: 1, largeur: 0.1, hauteur: 0.1, pixel: 0.01, rn: 0.1, puits: 1000, qe: 1, dark: 0.001, binning: 1, poseS: 'any', nbPoses: 1, rms: 0.1, ep: 1, periode: 10, seeing: 0.1, sqm: 0.1 };

/**
 * Panneau complet : formulaire des paramètres + rendu simulé.
 * `ctx` : { cible, pos () → { ra, dec, taille, pa }, objets () → objets pour le ciel synthétique, onChange () }.
 */
export function panneauSimulation(ctx) {
  const cd = state.cadrage;
  if (!cd.sim) cd.sim = {};
  if (!cd.simMode) cd.simMode = 'traite';
  const canvas = h('canvas', { class: 'sim-canvas', width: 900, height: 600, role: 'img', 'aria-label': t('sim_titre') });
  const etat = h('p', { class: 'muted credit-ciel', 'aria-live': 'polite' });
  const bilanEl = h('div', {});
  const formEl = h('form', { class: 'panel sim-params', id: 'sim-parametres', onsubmit: (ev) => ev.preventDefault() });

  const majParam = (cle, valeur, complet = false) => {
    const { base } = parametresCadrage(ctx.cible);
    if (valeur === '' || valeur == null || String(valeur) === String(base[cle])) delete cd.sim[cle];
    else cd.sim[cle] = valeur;
    enregistrer();
    // « change » est émis pendant que le focus quitte le champ (Tab, clic sur le champ suivant) : reconstruire le
    // formulaire à cet instant détruirait le champ qui va le recevoir et la saisie au clavier serait perdue. On
    // attend donc que le focus soit posé ; s'il est resté dans le formulaire, la mise à jour est légère.
    setTimeout(() => construireFormulaire(complet), 0);
    ctx.onChange();
  };

  const champNum = (cle, base, p) => {
    const modifie = cle in cd.sim;
    const inp = h('input', { type: 'number', step: PAS[cle], value: p[cle], placeholder: String(base[cle]), inputmode: 'decimal', id: `sim-${cle}`,
      onchange: (ev) => majParam(cle, ev.target.value) });
    return h('label', { class: `field${modifie ? ' modifie' : ''}` },
      h('span', {}, t(`sim_${cle}`), UNITES[cle] ? h('small', {}, ` (${UNITES[cle]})`) : null),
      inp);
  };
  const champSelect = (cle, options, p) => h('label', { class: `field${cle in cd.sim ? ' modifie' : ''}` }, h('span', {}, t(`sim_${cle}`)),
    h('select', { id: `sim-${cle}`, onchange: (ev) => majParam(cle, ev.target.value, true) },
      options.map(([v, lib]) => h('option', { value: v, selected: String(p[cle]) === String(v) }, lib))));

  const chargerCamera = (id) => {
    const c = state.index.get(id);
    if (!c) return;
    const s = c.specs;
    Object.assign(cd.sim, { largeur: s.capteur.largeur_mm, hauteur: s.capteur.hauteur_mm, pixel: s.pixel_um, couleur: String(Boolean(s.couleur)) });
    for (const [k, v] of [['rn', s.bruit_lecture_e], ['puits', s.capacite_puits_e], ['dark', s.courant_obscurite_e_s]]) if (v != null) cd.sim[k] = v;
    enregistrer(); construireFormulaire(true); ctx.onChange();
  };
  const chargerOptique = (id) => {
    const o = state.index.get(id);
    if (!o) return;
    const s = o.specs;
    if (o.type === 'objectif') Object.assign(cd.sim, { focale: s.focale_max_mm, ouverture: Math.round((s.focale_max_mm / ouvertureObjectif(s, s.focale_max_mm)) * 10) / 10, obstruction: 0 });
    else Object.assign(cd.sim, { focale: s.focale_mm, ouverture: s.ouverture_mm, obstruction: s.obstruction_pct || 0 });
    enregistrer(); construireFormulaire(true); ctx.onChange();
  };

  /** « n valeurs modifiées · Revenir à la configuration », tenu à jour même quand le formulaire n'est pas reconstruit. */
  function noteModifs() {
    const nb = Object.keys(cd.sim).length;
    if (!nb) return [];
    return [t('sim_n_modifs', { n: nb }), ' ', h('button', { type: 'button', class: 'link', onclick: () => { cd.sim = {}; enregistrer(); construireFormulaire(true); ctx.onChange(); } }, t('sim_revenir'))];
  }

  function construireFormulaire(complet = true) {
    const { base, p, objs, supposes, sansConfig } = parametresCadrage(ctx.cible);
    const g = Sim.geometrie(p);
    const actif = document.activeElement && formEl.contains(document.activeElement) ? document.activeElement.id : null;
    if (!complet && actif) {
      // Mise à jour légère : marquer les champs modifiés sans reconstruire (préserve la saisie en cours)
      formEl.querySelectorAll('[id^="sim-"]').forEach((el) => el.closest('.field')?.classList.toggle('modifie', el.id.slice(4) in cd.sim));
      const fr = formEl.querySelector('.sim-ratio');
      if (fr) fr.textContent = `f/${n(g.N, 1)} · ${n(g.pxL, 0)} × ${n(g.pxH, 0)} px · ${n(g.ech, 2)} ″/px`;
      const modifs = formEl.querySelector('.sim-modifs');
      if (modifs) remplir(modifs, noteModifs());
      return;
    }
    const tous = [...state.index.values()];
    const listeCam = tous.filter((e) => e.type === 'camera');
    const listeOpt = tous.filter((e) => e.type === 'telescope' || e.type === 'objectif');
    remplir(formEl,
      h('div', { class: 'sim-entete' },
        h('h2', {}, t('sim_parametres')),
        h('p', { class: 'muted' }, sansConfig ? t('sim_generique') : [t('sim_depuis_config'), ' ', h('strong', {}, [objs.camera, objs.optique, objs.reducteur].filter(Boolean).map(nomComplet).join(' + ')), '.'],
          ' ', h('span', { class: 'sim-modifs' }, noteModifs()))),
      h('div', { class: 'row' },
        h('label', { class: 'field' }, h('span', {}, t('sim_charger_camera')),
          h('select', { onchange: (ev) => chargerCamera(ev.target.value) }, h('option', { value: '' }, '—'), listeCam.map((c) => h('option', { value: c.id }, nomComplet(c))))),
        h('label', { class: 'field' }, h('span', {}, t('sim_charger_optique')),
          h('select', { onchange: (ev) => chargerOptique(ev.target.value) }, h('option', { value: '' }, '—'), listeOpt.map((c) => h('option', { value: c.id }, nomComplet(c)))))),
      h('fieldset', {}, h('legend', {}, t('sim_g_optique')),
        h('div', { class: 'grid-form' }, Sim.CHAMPS_SIM.optique.map(([k]) => champNum(k, base, p))),
        h('p', { class: 'muted sim-ratio' }, `f/${n(g.N, 1)} · ${n(g.pxL, 0)} × ${n(g.pxH, 0)} px · ${n(g.ech, 2)} ″/px`)),
      h('fieldset', {}, h('legend', {}, t('sim_g_capteur')),
        h('div', { class: 'grid-form' },
          champSelect('couleur', [['true', t('sim_couleur_oui')], ['false', t('sim_couleur_non')]], p),
          Sim.CHAMPS_SIM.capteur.map(([k]) => champNum(k, base, p)))),
      h('fieldset', {}, h('legend', {}, t('sim_g_acquisition')),
        h('div', { class: 'grid-form' },
          champNum('poseS', base, p), champNum('nbPoses', base, p),
          Sim.estPlanetaire(p) ? champNum('garde', base, p) : null,
          champSelect('filtre', Object.keys(Sim.FILTRES_SIM).map((k) => [k, t(`sim_filtre_${k}`)]), p),
          champSelect('suivi', [['fixe', t('sim_suivi_fixe')], ['suivi', t('sim_suivi_suivi')], ['guide', t('sim_suivi_guide')]], p),
          p.suivi === 'guide' ? champNum('rms', base, p) : null,
          p.suivi === 'suivi' ? [champNum('ep', base, p), champNum('periode', base, p)] : null)),
      h('fieldset', {}, h('legend', {}, t('sim_g_ciel')),
        h('div', { class: 'grid-form' }, champNum('seeing', base, p), champNum('sqm', base, p)),
        h('p', { class: 'muted' }, t('sim_sqm_aide'))),
      supposes.filter((s) => ['rn', 'puits', 'dark', 'qe'].includes(s)).length && !sansConfig
        ? h('p', { class: 'muted' }, t('sim_supposes', { l: supposes.filter((s) => ['rn', 'puits', 'dark', 'qe'].includes(s)).map((s) => t(`sim_${s}`)).join(', ') })) : null);
    if (actif) document.getElementById(actif)?.focus();
  }

  const boutonsMode = h('div', { class: 'segmente', role: 'group', 'aria-label': t('sim_mode') },
    ['brut', 'traite'].map((m) => h('button', { type: 'button', 'aria-pressed': String(cd.simMode === m), onclick: (ev) => {
      cd.simMode = m; enregistrer();
      ev.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
      planifier(0);
    } }, t(`sim_mode_${m}`))));
  const caseLoupe = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(cd.loupe), onchange: (ev) => { cd.loupe = ev.target.checked; enregistrer(); planifier(0); } }), ` ${t('sim_loupe')}`);

  async function rendreSimulation() {
    const mon = ++jeton;
    const { p } = parametresCadrage(ctx.cible);
    const pos = ctx.pos();
    const cible = ctx.cible;
    if (cible.corps === 'soleil') { remplir(bilanEl); etat.textContent = t('sim_soleil'); canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); return; }
    const planete = cible.corps && cible.corps !== 'lune' && cible.corps !== 'soleil';
    const brillant = Boolean(cible.corps);
    const diam = pos.taille && pos.taille[0] ? pos.taille[0] * 60 : 0;
    const plan = Sim.planRendu(p, { loupe: Boolean(cd.loupe), recadrageArcsec: planete && diam ? diam * (cible.corps === 'saturne' ? 2.8 : 1.9) : null });
    const bilan = Sim.bilanSimulation(p, { ...cible, taille_apparente_arcmin: pos.taille || cible.taille_apparente_arcmin }, pos.dec);
    afficherBilan(bilan, p);
    canvas.classList.add('calcul');
    etat.textContent = t('sim_calcul');
    try {
      const src = await source({ pos, plan, fond: cd.fond, cible: { magnitude: cible.magnitude ?? pos.mag, taille: pos.taille, pa: pos.pa, type: cible.type, corps: cible.corps }, objets: ctx.objets() });
      if (mon !== jeton) return;
      await new Promise((r) => requestAnimationFrame(r));
      const res = Sim.simulerImage({ source: src, plan, p, decDeg: pos.dec, rotationDeg: +cd.rotation || 0, mode: cd.simMode, typeCible: cible.type, sousType: cible.sous_type, brillant });
      if (mon !== jeton) return;
      canvas.width = res.w; canvas.height = res.h;
      canvas.getContext('2d').putImageData(new ImageData(res.rgba, res.w, res.h), 0, 0);
      canvas.classList.toggle('pixelise', Boolean(cd.loupe) || plan.k <= 1.01);
      const quoi = cd.simMode === 'brut' ? t('sim_legende_brut', { t: duree(p.poseS) })
        : Sim.estPlanetaire(p) ? t('sim_legende_planetaire', { n: p.nbPoses, t: duree(p.poseS), g: p.garde, k: Sim.posesEmpilees(p) })
          : t('sim_legende_traite', { n: p.nbPoses, t: duree(p.poseS), T: n((p.nbPoses * p.poseS) / 3600, 1) });
      const echelle = cd.loupe ? t('sim_echelle_loupe') : plan.recadre ? t('sim_echelle_recadre', { k: n(plan.k, 1) }) : t('sim_echelle', { k: n(plan.k, 1) });
      const origine = cible.corps ? t('sim_source_planete') : src.origine === 'releve' ? t('sim_source_releve', { releve: src.releve }) : src.echecReleve ? t('sim_source_echec') : t('sim_source_synth');
      etat.textContent = `${quoi} · ${echelle}. ${origine}`;
    } catch (err) {
      if (mon === jeton) etat.textContent = `${t('sim_erreur')} ${err.message || err}`;
    } finally {
      if (mon === jeton) canvas.classList.remove('calcul');
    }
  }

  function afficherBilan(b, p) {
    const snr = (x) => (x == null ? '—' : n(x, 1));
    const fwhmEtat = b.sousEchantillonne ? t('sim_sous_ech') : b.surEchantillonne ? t('sim_sur_ech') : t('sim_ech_ok');
    remplir(bilanEl, h('div', { class: 'stats' },
      stat(t('sim_b_fwhm'), `${n(b.fwhm, 1)}″`, `${n(b.fwhmPx, 1)} px · ${fwhmEtat}`),
      stat(t('sim_b_trainee'), b.trainee > 0 ? `${n(b.traineePx, 1)} px` : '0', b.trainee > 0 ? `${n(b.trainee, 1)}″ ${t('sim_par_pose')}` : t(`sim_suivi_${p.suivi}`)),
      stat(t('sim_b_fond'), `${n(b.fondParPose, 0)} e⁻`, t('sim_b_fond_note', { pct: n(b.fractionPuits * 100, 1), tOpt: n(b.tOpt, 0) })),
      stat(t('sim_b_rsb'), snr(b.snrTotal), b.snrPose != null ? t('sim_b_rsb_note', { r: snr(b.snrPose) }) : t('sim_b_rsb_na')),
      b.magSat != null ? stat(t('sim_b_sat'), `mag ${n(b.magSat, 1)}`, t('sim_b_sat_note')) : null));
  }

  function planifier(delai = 300) {
    clearTimeout(minuterieSim);
    minuterieSim = setTimeout(rendreSimulation, delai);
  }

  construireFormulaire(true);
  const element = h('section', { class: 'simulation' },
    h('div', { class: 'sim-titre' }, h('h2', {}, t('sim_titre')), h('p', { class: 'muted' }, t('sim_intro'))),
    h('div', { class: 'layout-2 sim-layout' },
      formEl,
      h('div', {},
        h('figure', { class: 'panel sim-rendu' },
          h('div', { class: 'sim-barre' }, boutonsMode, caseLoupe),
          h('div', { class: 'sim-cadre' }, canvas),
          h('figcaption', {}, etat)),
        h('section', { class: 'panel' }, h('h2', {}, t('sim_bilan')), bilanEl, h('p', { class: 'muted' }, icone('info'), ' ', t('sim_avertissement'))))));
  return { element, rafraichir: () => planifier(), formulaire: () => construireFormulaire(true) };
}
