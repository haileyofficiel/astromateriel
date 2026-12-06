// Vue « Ce soir » : classement de toutes les cibles du catalogue pour une nuit, un lieu et une configuration.
import { t, n, nomUsuel } from '../i18n.js';
import { saisonCible, nomMois } from './saison.js';
import { normaliser, ciblesCatalogue } from '../data.js';
import { preparerNuit, planifierNuit } from '../calc/planning.js';
import { h, remplir, state, configObjets, enregistrer, configPropre, nomComplet, utilsHeure, stat, dateLocaleISO, dateValide } from './core.js';
import { panneauLieu, lieuCourant } from './lieu.js';
import { panneauMeteo } from './meteo.js';
import { dateLocale, heureLocale, phaseNom } from './faisabilite.js';

const TYPES_PLANIF = ['galaxie', 'nebuleuse', 'amas_ouvert', 'amas_globulaire', 'planete', 'lune', 'etoile'];
const TRIS = ['score', 'fenetre', 'altitude', 'culmination', 'nom'];

/** Durée d'intégration lisible : minutes sous l'heure. */
export function dureeHeures(hh) {
  return hh < 1 ? `${Math.max(1, Math.round(hh * 60))} min` : `${n(hh, 1)} h`;
}

let cache = null;
export function vueCeSoir(main) {
  const p = state.planif;
  if (!p.date) p.date = dateLocaleISO();
  const resultat = h('div', { 'aria-live': 'polite' });

  const calculer = () => {
    const lieu = lieuCourant();
    const objs = configObjets();
    const cle = JSON.stringify([p.catalogue || 'selection', p.date, lieu.lat, lieu.lon, lieu.fuseau, lieu.bortle, lieu.horizon, state.config]);
    const t0 = performance.now();
    if (!cache || cache.cle !== cle) {
      const nuit = preparerNuit(lieu, p.date);
      // Pré-filtre : objets qui ne dépassent jamais 10° de hauteur à cette latitude
      const cibles = ciblesCatalogue(state.data.cibles, p.catalogue || 'selection').filter((c) => c.corps || 90 - Math.abs(lieu.lat - c.declinaison_deg) >= 10);
      const liste = planifierNuit({ cibles, config: objs, nuit, options: { bortle: lieu.bortle, horizon: lieu.horizon } });
      cache = { cle, nuit, liste };
    }
    const ms = Math.round(performance.now() - t0);
    const { nuit, liste } = cache;
    const u = utilsHeure(lieu.fuseau);
    const q = normaliser(p.q || '');
    const [an, moisStr] = p.date.split('-');
    const mois = +moisStr - 1;
    const saison = (x) => saisonCible(x.cible, lieu, +an, mois);
    let lignes = liste.filter((x) => p.types.includes(x.typeCible)
      && (!p.saison || x.cible.corps || saison(x).resume?.deSaison)
      && x.fenetre.heures >= (+p.heuresMin || 0)
      && (!p.champSeul || x.remplissage === null || x.remplissage <= 1)
      && (!q || [x.cible.nom, ...(x.cible.alias || []), ...(x.cible.noms_communs || []), ...(x.cible.noms_fr || [])].some((s) => normaliser(s).includes(q))));
    const tri = p.tri || 'score';
    const cmp = {
      score: () => 0,
      fenetre: (a, b) => b.fenetre.heuresSansLune - a.fenetre.heuresSansLune,
      altitude: (a, b) => b.fenetre.altMax - a.fenetre.altMax,
      culmination: (a, b) => (a.fenetre.meilleurInstant?.getTime() ?? Infinity) - (b.fenetre.meilleurInstant?.getTime() ?? Infinity),
      nom: (a, b) => a.cible.nom.localeCompare(b.cible.nom, undefined, { numeric: true }),
    }[tri];
    if (tri !== 'score') lignes = [...lignes].sort(cmp);
    const total = lignes.length;
    lignes = lignes.slice(0, +p.limite || 40);

    // Échelle de temps de la frise : du coucher au lever du Soleil (crépuscule civil)
    const sombres = nuit.echantillons.filter((e) => e.soleil < -6);
    const t0f = (sombres[0] || nuit.echantillons[0]).t.getTime();
    const t1f = (sombres[sombres.length - 1] || nuit.echantillons[nuit.echantillons.length - 1]).t.getTime();
    const pct = (d) => Math.max(0, Math.min(100, ((d.getTime() - t0f) / (t1f - t0f)) * 100));
    const frise = (f) => h('div', { class: 'tl', 'aria-hidden': 'true' },
      nuit.nuitSombre ? h('span', { class: 'tl-nuit', style: `left:${pct(nuit.nuitSombre.debut)}%;width:${pct(nuit.nuitSombre.fin) - pct(nuit.nuitSombre.debut)}%` }) : null,
      f.intervalles.map((i) => h('span', { class: 'tl-utile', style: `left:${pct(i.debut)}%;width:${Math.max(0.8, pct(i.fin) - pct(i.debut))}%` })),
      f.intervallesSansLune.map((i) => h('span', { class: 'tl-sombre', style: `left:${pct(i.debut)}%;width:${Math.max(0.8, pct(i.fin) - pct(i.debut))}%` })),
      f.meilleurInstant ? h('span', { class: 'tl-best', style: `left:${pct(f.meilleurInstant)}%` }) : null);

    const lienFaisa = (x) => {
      const d = x.fenetre.meilleurInstant || nuit.milieu;
      return `#/faisabilite?cible=${encodeURIComponent(x.cible.id)}&date=${dateLocale(d, lieu.fuseau)}&heure=${heureLocale(d, lieu.fuseau)}`;
    };
    const objsComplets = objs.camera && objs.optique;

    remplir(resultat,
      h('section', { class: 'panel' },
        h('div', { class: 'stats' },
          stat(t(nuit.nuitAstro || !nuit.nuitSombre ? 'nuit_astro' : 'nuit_nautique'), nuit.nuitSombre ? `${u.h(nuit.nuitSombre.debut)} → ${u.h(nuit.nuitSombre.fin)}` : t('pas_de_nuit'),
            nuit.nuitSombre ? `${n(nuit.nuitSombre.heures, 1)} h${nuit.nuitAstro ? '' : ` · ${t('nuit_nautique_note')}`}` : null),
          stat(t('lune'), `${n(nuit.luneFraction * 100, 0)} %`, t(`phase_${phaseNom(nuit.lunePhase)}`)),
          stat(t('fond_ciel'), `Bortle ${lieu.bortle}`, lieu.nom),
          stat(t('cibles_accessibles'), String(total), t('temps_calcul', { ms })))),
      !objsComplets ? h('p', { class: 'panel' }, t('planif_sans_config'), ' ', h('a', { href: '#/config' }, t('nav_config'))) : null,
      lignes.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'planif cartes' },
        h('caption', { class: 'muted' }, t('planif_legende')),
        h('thead', {}, h('tr', {}, ['#', t('cible'), t('score'), t('fenetre_utile'), t('frise'), t('meilleur_moment'), t('remplissage'), t('integration_conseillee')].map((x) => h('th', { scope: 'col' }, x)),
          h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Actions')))),
        h('tbody', {}, lignes.map((x, i) => {
          const f = x.fenetre;
          const premier = f.intervallesSansLune[0] || f.intervalles[0];
          const c = x.composantes;
          const r = saison(x).resume;
          const meta = [t(`cible_type_${x.typeCible}`), x.magnitude != null ? `mag ${n(x.magnitude, 1)}` : null, x.cible.constellation].filter(Boolean).join(' · ');
          return h('tr', {},
            h('td', { class: 'rang' }, String(i + 1)),
            h('th', { scope: 'row', class: 'cible' }, h('a', { href: lienFaisa(x) }, x.cible.nom),
              nomUsuel(x.cible) ? h('span', { class: 'muted commun' }, nomUsuel(x.cible)) : null,
              h('div', { class: 'muted' }, meta),
              r && r.meilleur != null ? h('div', { class: `muted saison${r.deSaison ? ' de-saison' : ''}` }, t('meilleur_mois', { m: nomMois(r.meilleur) })) : null),
            h('td', { class: 'score-cell', 'data-label': t('score'), title: t('score_detail', { d: n(c.duree, 0), c: n(c.cadrage, 0), a: n(c.acces, 0) }) },
              h('div', { class: 'score' }, h('span', { style: `width:${x.score}%` })), ` ${x.score}`),
            h('td', { 'data-label': t('fenetre_utile') }, `${n(f.heuresSansLune, 1)} h`, f.heures > f.heuresSansLune + 0.05 ? h('div', { class: 'muted' }, `(${n(f.heures, 1)} h ${t('avec_lune')})`) : null,
              premier ? h('div', { class: 'muted' }, `${u.h(premier.debut)} → ${u.h(premier.fin)}`) : null),
            h('td', { class: 'frise' }, frise(f)),
            h('td', { 'data-label': t('meilleur_moment') }, f.meilleurInstant ? `${u.h(f.meilleurInstant)} · ${n(f.altMax, 0)}°` : `— (${n(f.altMax, 0)}°)`),
            h('td', { 'data-label': t('remplissage') }, x.remplissage != null ? `${n(x.remplissage * 100, 0)} %` : '—', x.remplissage > 1 ? h('div', { class: 's-limite' }, t('mosaique')) : null),
            h('td', { 'data-label': t('integration_conseillee') }, x.expo && x.expo.heures ? [dureeHeures(x.expo.heures), h('div', { class: 'muted' }, `${n(x.expo.tConseille, x.expo.tConseille < 10 ? 1 : 0)} s ${t('sim_par_pose')}${f.heuresSansLune > 0 && x.expo.heures > f.heuresSansLune ? ` · ${Math.ceil(x.expo.heures / f.heuresSansLune)} ${t('nuits')}` : ''}`)] : '—'),
            h('td', { class: 'actions' },
              h('a', { class: 'button', href: lienFaisa(x) }, t('verifier')),
              h('a', { class: 'button', href: `#/cadrage?cible=${encodeURIComponent(x.cible.id)}` }, t('cadrer'))));
        })))) : h('p', { class: 'panel' }, t('planif_aucune')),
      total > lignes.length ? h('p', {}, h('button', { type: 'button', onclick: () => { p.limite = (+p.limite || 40) + 40; enregistrer(); calculer(); } }, t('afficher_plus', { n: total - lignes.length }))) : null,
      panneauMeteo(lieu, nuit),
    );
  };

  const majP = (cle, conv = (v) => v) => (ev) => { p[cle] = conv(ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value); p.limite = 40; enregistrer(); calculer(); };
  const champ = (label, el, attrs = {}) => h('label', { class: 'field', ...attrs }, h('span', {}, label), el);
  const objs = configObjets();
  const descConfig = [objs.camera, objs.optique, objs.reducteur, objs.monture, ...objs.filtres].filter(Boolean).map(nomComplet).join(' + ') || t('config_incomplete_court');

  remplir(main,
    h('h1', {}, t('cesoir_titre')),
    h('p', { class: 'muted' }, t('cesoir_intro')),
    h('div', { class: 'layout-2 planif-haut' },
        h('form', { class: 'panel', onsubmit: (ev) => ev.preventDefault() },
          h('div', { class: 'row' },
            champ(t('date_soir'), h('input', { type: 'date', value: p.date, required: true, onchange: (ev) => { if (dateValide(ev.target.value)) majP('date')(ev); else ev.target.value = p.date; } })),
            h('button', { type: 'button', onclick: () => { p.date = dateLocaleISO(); enregistrer(); vueCeSoir(main); } }, t('ce_soir'))),
          h('p', {}, h('strong', {}, `${t('configuration')} : `), descConfig, ' — ', h('a', { href: '#/config' }, t('modifier'))),
          state.configsSauvees.length ? champ(t('configs_sauvees'), h('select', { onchange: (ev) => {
            const sv = state.configsSauvees[+ev.target.value];
            if (sv) { state.config = configPropre(sv.config); enregistrer(); vueCeSoir(main); }
          } }, h('option', { value: '' }, t('config_courante')), state.configsSauvees.map((sv, i) => h('option', { value: i }, sv.nom)))) : null,
          h('fieldset', { class: 'field' }, h('legend', {}, t('types_cibles')),
            h('div', { class: 'filtres-list' }, TYPES_PLANIF.map((ty) => h('label', {},
              h('input', { type: 'checkbox', checked: p.types.includes(ty), onchange: (ev) => {
                p.types = ev.target.checked ? [...p.types, ty] : p.types.filter((x) => x !== ty);
                p.limite = 40; enregistrer(); calculer();
              } }), ` ${t(`cible_type_${ty}`)}`)))),
          champ(t('catalogue_classe'), h('select', { onchange: majP('catalogue') }, ['selection', 'notables', 'tout'].map((x) =>
            h('option', { value: x, selected: (p.catalogue || 'selection') === x }, t(`catalogue_${x}`, { n: ciblesCatalogue(state.data.cibles, x).length.toLocaleString() }))))),
          h('div', { class: 'row' },
            champ(t('heures_min'), h('input', { type: 'number', min: 0, max: 12, step: 0.5, value: p.heuresMin, inputmode: 'decimal', onchange: majP('heuresMin', Number) })),
            champ(t('trier_par'), h('select', { onchange: majP('tri') }, TRIS.map((x) => h('option', { value: x, selected: (p.tri || 'score') === x }, t(`tri_${x}`))))),
            champ(t('recherche'), h('input', { type: 'search', value: p.q, placeholder: 'M31, Orion…', oninput: majP('q') }))),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.champSeul, onchange: majP('champSeul') }), ` ${t('tient_champ')}`),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(p.saison), onchange: majP('saison') }), ` ${t('de_saison_seul')}`)),
        panneauLieu(() => calculer())),
    h('section', { 'aria-label': t('cesoir_titre') }, resultat),
  );
  calculer();
}
