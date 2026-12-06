// Vue Faisabilité : « ce matériel peut-il photographier cet objet depuis mon lieu et à cette date ? »
import { t, locale, n, nomUsuel, nomsUsuels } from '../i18n.js';
import { rechercherCible, normaliser } from '../data.js';
import { rechercheEnLigne } from './enligne.js';
import { evaluerFaisabilite } from '../calc/feasibility.js';
import { preparerNuit } from '../calc/planning.js';
import { hauteurHorizon } from '../calc/geo.js';
import * as Astro from '../calc/astro.js';
import { h, remplir, state, dateValide, heureValide, configObjets, enregistrer, configPropre, nomComplet, utilsHeure, stat, toast, icone } from './core.js';
import { panneauLieu, lieuCourant } from './lieu.js';
import { panneauMeteo } from './meteo.js';
import { urlImageCiel, RELEVES } from './ciel.js';
import { champConfig } from './cadrage.js';
import { graphiqueSaison } from './saison.js';

/** Date (AAAA-MM-JJ) du soir de la nuit qui contient la date/heure locale donnée : avant midi, c'est la veille. */
export function dateDuSoir(dateStr, heureStr) {
  if (heureStr >= '12:00') return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d - 1));
  return x.toISOString().slice(0, 10);
}

/** Heure locale (HH:MM) d'une Date dans un fuseau. */
export function heureLocale(date, fuseau) {
  return Astro.formatHeure(date, fuseau, 'fr-FR');
}

/** Date locale (AAAA-MM-JJ) d'une Date dans un fuseau. */
export function dateLocale(date, fuseau) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function cibleCourante() {
  const f = state.faisa;
  if (f.mode === 'coord') {
    const ra = parseFloat(String(f.ra).replace(',', '.'));
    const dec = parseFloat(String(f.dec).replace(',', '.'));
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || ra < 0 || ra >= 24 || dec < -90 || dec > 90) return null;
    const mag = parseFloat(String(f.mag).replace(',', '.'));
    return { id: 'coord', nom: `α ${ra} h, δ ${dec}°`, type: f.typeCoord, ascension_droite_h: ra, declinaison_deg: dec, magnitude: Number.isFinite(mag) ? mag : null, taille_apparente_arcmin: null };
  }
  return state.data.cibles.find((c) => c.id === f.cibleId) || null;
}

// ---------------------------------------------------------------------------
// Graphique d'altitude : nuit, fenêtre utile, horizon local, Lune
// ---------------------------------------------------------------------------
const svgNS = 'http://www.w3.org/2000/svg';
export const s = (tag, attrs, txt) => {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (txt !== undefined) el.textContent = txt;
  return el;
};

function graphiqueAltitude({ cible, lieu, nuit, fenetre, dateSession }) {
  const W = 720; const H = 240; const g = 32; const d = 8; const dr = 24; const bas = 30;
  const debut = nuit.debut.getTime(); const fin = nuit.fin.getTime();
  const x = (tt) => g + ((tt - debut) / (fin - debut)) * (W - g - dr);
  const y = (alt) => d + ((90 - Math.max(-10, Math.min(90, alt))) / 100) * (H - bas - d);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('courbe_titre') });
  const zone = (cls, t0, t1, y0 = d, y1 = H - bas) => svg.append(s('rect', { class: cls, x: x(t0), y: y0, width: Math.max(1, x(t1) - x(t0)), height: y1 - y0 }));

  // Nuit astronomique et crépuscules
  const ech = nuit.echantillons;
  const bandes = (pred, cls) => {
    let deb = null;
    ech.forEach((e, i) => {
      if (pred(e) && deb === null) deb = e.t.getTime();
      if ((!pred(e) || i === ech.length - 1) && deb !== null) { zone(cls, deb, e.t.getTime()); deb = null; }
    });
  };
  bandes((e) => e.soleil < -6 && e.soleil >= -18, 'twilight');
  bandes((e) => e.soleil < -18, 'night');
  // Fenêtre utile (bande verte sous l'axe)
  for (const i of fenetre.intervalles) zone('window', i.debut.getTime(), i.fin.getTime(), H - bas + 2, H - bas + 8);
  for (const i of fenetre.intervallesSansLune) zone('window-dark', i.debut.getTime(), i.fin.getTime(), H - bas + 2, H - bas + 8);

  for (const alt of [0, 30, 60, 90]) {
    svg.append(s('line', { class: alt === 30 ? 'limit' : 'axis', x1: g, x2: W - dr, y1: y(alt), y2: y(alt) }));
    svg.append(s('text', { x: 2, y: y(alt) + 4 }, `${alt}°`));
  }
  for (let k = 0; k <= 24; k += 3) {
    const tt = debut + k * 3600e3;
    svg.append(s('text', { x: x(tt) - 14, y: H - 6 }, Astro.formatHeure(new Date(tt), lieu.fuseau, locale())));
  }
  const chemin = (pts, val) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t.getTime()).toFixed(1)},${y(val(p)).toFixed(1)}`).join(' ');
  // Horizon local vu dans la direction de la cible
  if (lieu.horizon && lieu.horizon.some((v) => v > 0)) {
    svg.append(s('path', { class: 'horizon-line', d: chemin(fenetre.points, (p) => hauteurHorizon(lieu.horizon, p.az)) }));
  }
  svg.append(s('path', { class: 'moon', d: chemin(ech, (e) => e.lune.alt) }));
  svg.append(s('path', { class: 'target', d: chemin(fenetre.points, (p) => p.alt) }));
  if (dateSession.getTime() >= debut && dateSession.getTime() <= fin) {
    svg.append(s('line', { class: 'now', x1: x(dateSession.getTime()), x2: x(dateSession.getTime()), y1: d, y2: H - bas }));
  }
  return h('figure', { class: 'chart panel' }, h('figcaption', {}, h('strong', {}, t('courbe_titre'))), svg,
    h('div', { class: 'legend' },
      h('span', { class: 'l-target' }, `${t('courbe_cible')} (${cible.nom})`), h('span', { class: 'l-moon' }, t('courbe_lune')),
      h('span', { class: 'l-night' }, t('courbe_nuit')), h('span', { class: 'l-twilight' }, t('courbe_crepuscule')),
      h('span', { class: 'l-window' }, t('courbe_fenetre')),
      lieu.horizon && lieu.horizon.some((v) => v > 0) ? h('span', { class: 'l-horizon' }, t('horizon_local')) : null,
      h('span', {}, t('courbe_session'))));
}

export function rendreCritere(c, u) {
  const valeurs = c.valeurs || {};
  const cleLim = `lim_${c.id}`;
  const lim = t(cleLim, valeurs, u);
  const statutAffiche = c.alerte && c.statut === 'info' ? 'limite' : c.statut;
  const details = [
    lim !== cleLim && lim ? [h('dt', {}, t('limite_lbl')), h('dd', {}, lim)] : null,
    c.formule ? [h('dt', {}, t('formule')), h('dd', {}, h('code', {}, c.formule))] : null,
    c.hypotheses && c.hypotheses.length ? [h('dt', {}, t('hypotheses')), h('dd', {}, c.hypotheses.map((x) => t(`hyp_${x.code}`, x.params || {}, u)).join(' ; '))] : null,
  ].filter(Boolean);
  return h('article', { class: `critere s-${statutAffiche}` },
    h('header', {}, h('span', { class: 'puce', 'aria-hidden': 'true' }), h('h3', {}, t(`crit_${c.id}`)), h('span', { class: `badge s-${c.statut}` }, t(`statut_${c.statut}`))),
    h('p', { class: 'critere-valeur' }, t(`val_${c.id}`, valeurs, u)),
    c.suggestion ? h('p', { class: 'sugg' }, icone('fleche'), h('span', {}, t(`sug_${c.suggestion.code}`, c.suggestion.params || {}, u))) : null,
    details.length ? h('details', { class: 'critere-details' }, h('summary', {}, t('details')), h('dl', {}, details)) : null);
}

// ---------------------------------------------------------------------------
// Vue
// ---------------------------------------------------------------------------
export function vueFaisabilite(main, params = new URLSearchParams()) {
  const f = state.faisa;
  // Paramètres d'URL (liens depuis « Ce soir » ou partage) : #/faisabilite?cible=m31&date=2026-12-05&heure=22:30
  if (params.get('cible')) {
    const c = state.data.cibles.find((x) => x.id === params.get('cible'));
    if (c) { f.cibleId = c.id; f.requete = c.nom; f.mode = 'catalogue'; }
    else toast(t('lien_cible_inconnue', { id: params.get('cible').slice(0, 40) }));
  }
  if (dateValide(params.get('date'))) f.date = params.get('date');
  if (heureValide(params.get('heure'))) f.heure = params.get('heure');
  if (params.toString()) { enregistrer(); history.replaceState(null, '', '#/faisabilite'); }

  const resultat = h('div', { 'aria-live': 'polite' });
  let nuitCache = null;

  const calculer = () => {
    const cible = cibleCourante();
    const lieu = lieuCourant();
    if (!cible) { remplir(resultat, h('p', { class: 'verdict non_recommande' }, t('cible_introuvable'))); return; }
    let date;
    try { date = Astro.heureLocaleVersUtc(f.date, f.heure, lieu.fuseau); } catch { return; }
    if (Number.isNaN(date.getTime())) return;
    const objs = configObjets();
    const t0 = performance.now();
    const soir = dateDuSoir(f.date, f.heure);
    const cleNuit = `${soir}|${lieu.lat}|${lieu.lon}|${lieu.fuseau}`;
    if (!nuitCache || nuitCache.cle !== cleNuit) nuitCache = { cle: cleNuit, nuit: preparerNuit(lieu, soir) };
    const nuit = nuitCache.nuit;
    const r = evaluerFaisabilite({
      config: objs, cible, lieu, date, nuit,
      options: { poseS: +f.poseS || 1, seeing: +f.seeing || 3, bortle: lieu.bortle, guidageActif: f.guidageActif === 'auto' ? null : f.guidageActif === 'oui',
        epArcsec: +f.ep || 25, periodeS: +f.periode || 600, snrCible: +f.snr || 5 },
    });
    const ms = Math.round(performance.now() - t0);
    const u = utilsHeure(lieu.fuseau);
    const nbPb = r.criteres.filter((c) => ['limite', 'echec', 'bloquant'].includes(c.statut));
    const typeLabel = t(`cible_type_${r.contexte.typeCible}`);
    const fen = r.contexte.fenetre;
    const expo = r.contexte.expo;
    const meilleur = fen && fen.meilleurInstant;

    const allerA = (d) => {
      f.date = dateLocale(d, lieu.fuseau); f.heure = heureLocale(d, lieu.fuseau);
      enregistrer(); vueFaisabilite(main);
    };

    remplir(resultat,
      h('div', { class: `verdict ${r.verdict}`, role: 'status' },
        h('strong', {}, t(`verdict_${r.verdict}`)),
        h('p', {}, `${cible.nom}${nomUsuel(cible) ? ` (${nomUsuel(cible)})` : ''} · ${typeLabel}${r.contexte.magnitude != null ? ` · mag ${n(r.contexte.magnitude, 2)}` : ''} · ${lieu.nom} · ${f.date} ${f.heure} (${lieu.fuseau})`),
        nbPb.length ? h('p', {}, nbPb.map((c) => `${t(`crit_${c.id}`)} : ${t(`statut_${c.statut}`)}`).join(' · ')) : null,
        h('p', { class: 'muted' }, `${t('estimation')} — ${t('temps_calcul', { ms })}`)),
      !objs.camera || !objs.optique ? h('p', { class: 'panel' }, t('config_incomplete'), ' ', h('a', { href: '#/config' }, t('nav_config'))) : null,
      // Synthèse de la nuit
      h('section', { class: 'panel' },
        h('h2', {}, t('synthese_nuit')),
        h('div', { class: 'stats' },
          stat(t(nuit.nuitAstro || !nuit.nuitSombre ? 'nuit_astro' : 'nuit_nautique'), nuit.nuitSombre ? `${u.h(nuit.nuitSombre.debut)} → ${u.h(nuit.nuitSombre.fin)}` : t('pas_de_nuit'),
            nuit.nuitSombre ? `${n(nuit.nuitSombre.heures, 1)} h${nuit.nuitAstro ? '' : ` · ${t('nuit_nautique_note')}`}` : null),
          stat(t('lune'), `${n(nuit.luneFraction * 100, 0)} %`, t(`phase_${phaseNom(nuit.lunePhase)}`)),
          fen ? stat(t('fenetre_utile'), `${n(fen.heures, 1)} h`, `${t('dont_sans_lune')} ${n(fen.heuresSansLune, 1)} h`) : null,
          meilleur ? stat(t('meilleur_moment'), u.h(meilleur), `${n(fen.altMax, 0)}°`) : null,
          expo && expo.heures ? stat(t('integration_conseillee'), `${n(expo.heures, 1)} h`, `${expo.nbPoses} × ${n(expo.tPose, 0)} s`) : null,
          expo ? stat(t('pose_optimale'), `${n(expo.tConseille, 0)} s`, expo.tPlafond && expo.tPlafond < expo.tOpt ? t('plafonnee_suivi') : null) : null),
        apercuReel(cible, objs),
        h('div', { class: 'row' },
          meilleur ? h('button', { type: 'button', onclick: () => allerA(meilleur) }, icone('horloge'), t('aller_meilleur_moment', { h: u.h(meilleur) })) : null,
          expo && Math.abs((+f.poseS || 0) - Math.round(expo.tConseille)) > 1 ? h('button', { type: 'button', onclick: () => { f.poseS = Math.round(expo.tConseille); enregistrer(); vueFaisabilite(main); } },
            t('utiliser_pose', { t: n(expo.tConseille, 0) })) : null,
          f.mode !== 'coord' ? h('a', { class: 'button', href: `#/cadrage?cible=${encodeURIComponent(cible.id)}` }, icone('cadre'), t('voir_cadrage')) : null)),
      r.criteres.map((c) => rendreCritere(c, u)),
      fen ? graphiqueAltitude({ cible, lieu, nuit, fenetre: fen, dateSession: date }) : null,
      graphiqueSaison(cible, lieu, +soir.slice(0, 4), +soir.slice(5, 7) - 1),
      panneauMeteo(lieu, nuit),
    );
  };

  const maj = (cle, recalc = true) => (ev) => {
    f[cle] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
    enregistrer();
    if (recalc) calculer();
  };
  const champ = (label, el, attrs = {}) => h('label', { class: 'field', ...attrs }, h('span', {}, label), el);

  // Recherche de cible avec propositions (datalist)
  const liste = h('datalist', { id: 'cibles-suggestions' });
  const remplirSuggestions = (q) => {
    remplir(liste, rechercherCible(state.data.cibles, q, 15).map((c) => h('option', { value: c.nom },
      [c.nom, ...nomsUsuels(c)].join(' — '))));
  };
  const inputCible = h('input', { type: 'text', list: 'cibles-suggestions', value: f.requete, placeholder: t('cible_ph'), autocomplete: 'off', id: 'faisa-cible',
    oninput: (ev) => {
      f.requete = ev.target.value;
      remplirSuggestions(f.requete);
      const trouve = rechercherCible(state.data.cibles, f.requete, 1)[0];
      if (trouve && [trouve.nom, ...(trouve.alias || []), ...(trouve.noms_communs || []), ...(trouve.noms_fr || [])].some((x) => normaliser(x) === normaliser(f.requete))) {
        f.cibleId = trouve.id; f.mode = 'catalogue'; enregistrer(); calculer();
      }
    },
    onchange: (ev) => {
      const q = ev.target.value.trim();
      const trouve = rechercherCible(state.data.cibles, q, 1)[0];
      if (trouve) { f.cibleId = trouve.id; f.mode = 'catalogue'; enregistrer(); }
      // Nom inconnu : on le dit, plutôt que de laisser croire que le résultat affiché répond à la saisie.
      const actuelle = cibleCourante();
      avisCible.textContent = q && !trouve ? t('cible_inconnue', { q, nom: actuelle ? actuelle.nom : '—' }) : '';
      avisCible.hidden = !avisCible.textContent;
      calculer();
    } });
  const avisCible = h('p', { class: 'avis-champ', role: 'status', hidden: true });
  remplirSuggestions(f.requete);

  const coord = h('fieldset', { hidden: f.mode !== 'coord' },
    h('legend', {}, t('ou_coordonnees')),
    h('div', { class: 'row' },
      champ(t('ad'), h('input', { type: 'number', step: 0.0001, min: 0, max: 23.9999, value: f.ra, inputmode: 'decimal', onchange: maj('ra') })),
      champ(t('dec'), h('input', { type: 'number', step: 0.0001, min: -90, max: 90, value: f.dec, inputmode: 'decimal', onchange: maj('dec') })),
      champ(t('mag'), h('input', { type: 'number', step: 0.1, value: f.mag, inputmode: 'decimal', onchange: maj('mag') })),
      champ(t('filtre_type'), h('select', { onchange: maj('typeCoord') }, ['etoile', 'galaxie', 'nebuleuse', 'amas_ouvert', 'amas_globulaire'].map((x) =>
        h('option', { value: x, selected: f.typeCoord === x }, t(`cible_type_${x}`)))))));

  const objs = configObjets();
  const descConfig = [objs.camera, objs.optique, objs.reducteur, objs.monture, objs.guidage, ...objs.filtres].filter(Boolean).map(nomComplet).join(' + ') || t('config_incomplete');

  const maintenant = () => {
    const lieu = lieuCourant();
    const d = new Date();
    f.date = dateLocale(d, lieu.fuseau); f.heure = heureLocale(d, lieu.fuseau);
    enregistrer(); vueFaisabilite(main);
  };

  remplir(main,
    h('h1', {}, t('faisa_titre')),
    h('div', { class: 'layout-2' },
      h('div', {},
        h('form', { class: 'panel', onsubmit: (ev) => { ev.preventDefault(); calculer(); } },
          h('div', { class: 'row' },
            champ(t('cible'), inputCible, { style: 'flex:2 1 14rem' }), liste, avisCible,
            h('label', { class: 'check' },
              h('input', { type: 'checkbox', checked: f.mode === 'coord', onchange: (ev) => { f.mode = ev.target.checked ? 'coord' : 'catalogue'; coord.hidden = !ev.target.checked; enregistrer(); calculer(); } }),
              ` ${t('cible_coord')}`)),
          rechercheEnLigne(() => inputCible.value, (c) => { f.cibleId = c.id; f.requete = c.nom; f.mode = 'catalogue'; enregistrer(); vueFaisabilite(main); }),
          coord,
          h('div', { class: 'row' },
            champ(t('date'), h('input', { type: 'date', value: f.date, required: true, onchange: (ev) => { if (dateValide(ev.target.value)) maj('date')(ev); else ev.target.value = f.date; } })),
            champ(t('heure'), h('input', { type: 'time', value: f.heure, required: true, onchange: (ev) => { if (heureValide(ev.target.value)) maj('heure')(ev); else ev.target.value = f.heure; } })),
            h('button', { type: 'button', onclick: maintenant }, t('maintenant'))),
          h('h2', {}, t('configuration')),
          h('p', {}, descConfig, ' — ', h('a', { href: '#/config' }, t('nav_config'))),
          state.configsSauvees.length ? champ(t('configs_sauvees'), h('select', { onchange: (ev) => {
            const sv = state.configsSauvees[+ev.target.value];
            if (sv) { state.config = configPropre(sv.config); enregistrer(); vueFaisabilite(main); }
          } }, h('option', { value: '' }, t('config_courante')), state.configsSauvees.map((sv, i) => h('option', { value: i }, sv.nom)))) : null,
          h('details', { class: 'options' },
            h('summary', {}, t('options')),
            h('div', { class: 'row' },
              champ(t('pose'), h('input', { type: 'number', min: 0.001, step: 'any', value: f.poseS, inputmode: 'decimal', onchange: maj('poseS') })),
              champ(t('seeing'), h('input', { type: 'number', min: 0.5, max: 10, step: 0.1, value: f.seeing, inputmode: 'decimal', onchange: maj('seeing') })),
              champ(t('snr_cible'), h('input', { type: 'number', min: 1, max: 100, step: 1, value: f.snr ?? 5, inputmode: 'numeric', onchange: maj('snr') })),
              champ(t('guidage_actif'), h('select', { onchange: maj('guidageActif') }, [['auto', 'auto'], ['oui', t('oui')], ['non', t('non')]].map(([v, l]) =>
                h('option', { value: v, selected: f.guidageActif === v }, l)))),
              champ(t('ep'), h('input', { type: 'number', min: 1, step: 1, value: f.ep, inputmode: 'numeric', onchange: maj('ep') })),
              champ(t('periode'), h('input', { type: 'number', min: 60, step: 1, value: f.periode, inputmode: 'numeric', onchange: maj('periode') })))),
          h('p', {}, h('button', { type: 'submit', class: 'primary' }, t('verifier')))),
        panneauLieu(() => { nuitCache = null; calculer(); })),
      h('section', { 'aria-label': t('verifier') }, resultat)),
  );
  calculer();
}

/** Aperçu photographique de la cible (relevé DSS2), avec le champ du capteur si la configuration est complète. */
function apercuReel(cible, objs) {
  if (cible.corps || cible.ascension_droite_h == null) return null;
  const taille = cible.taille_apparente_arcmin && cible.taille_apparente_arcmin[0] ? cible.taille_apparente_arcmin[0] / 60 : 0;
  const fovCapteur = champConfig(objs);
  const fovDeg = Math.min(30, Math.max(taille * 1.8, fovCapteur ? Math.hypot(fovCapteur.l, fovCapteur.h) * 1.15 : 0, 0.25));
  const releve = state.cadrage.fond || RELEVES[0].id;
  const img = h('img', { src: urlImageCiel({ raH: cible.ascension_droite_h, decDeg: cible.declinaison_deg, fovDeg, taillePx: 600, hips: releve }),
    alt: `${t('apercu_reel')} : ${cible.nom}`, loading: 'lazy', width: 360, height: 360, referrerpolicy: 'no-referrer' });
  const fig = h('figure', { class: 'apercu-reel' });
  const cadre = h('div', { style: 'position:relative;max-width:360px' }, img);
  if (fovCapteur) {
    const pctL = (fovCapteur.l / fovDeg) * 100; const pctH = (fovCapteur.h / fovDeg) * 100;
    cadre.append(h('span', { class: 'apercu-capteur', style: `width:${pctL}%;height:${pctH}%;left:${50 - pctL / 2}%;top:${50 - pctH / 2}%` }));
  }
  img.addEventListener('error', () => fig.remove());
  remplir(fig, h('a', { href: `#/cadrage?cible=${encodeURIComponent(cible.id)}`, title: t('voir_cadrage') }, cadre),
    h('figcaption', {}, `${t('apercu_reel')} — ${(RELEVES.find((r) => r.id === releve) || RELEVES[0]).nom} (CDS) · ${n(fovDeg, 2)}°${fovCapteur ? ` · ${t('cadre_rouge')}` : ''}`));
  return fig;
}

export function phaseNom(angle) {
  const a = ((angle % 360) + 360) % 360;
  if (a < 22.5 || a >= 337.5) return 'nouvelle';
  if (a < 67.5) return 'premier_croissant';
  if (a < 112.5) return 'premier_quartier';
  if (a < 157.5) return 'gibbeuse_croissante';
  if (a < 202.5) return 'pleine';
  if (a < 247.5) return 'gibbeuse_decroissante';
  if (a < 292.5) return 'dernier_quartier';
  return 'dernier_croissant';
}
