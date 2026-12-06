// Vues Catalogue, Comparer et Configuration.
import { t, locale, n, libelleEnum, libelleSpec, SENS_MEILLEUR } from '../i18n.js';
import { normaliser } from '../data.js';
import { verifierConfiguration, optiqueEffective, chargeUtileKg } from '../calc/compat.js';
import { fovDeg, echantillonnage, ouvertureObjectif } from '../calc/optics.js';
import { h, $, remplir, toast, state, eq, configObjets, enregistrer, TYPES, configPropre, poidsKg, ouvertureMm, resumeEquipement,
  badgeStatut, nomComplet, formatValeur, specsPlates, ouvrirFiche, utiliserDansConfig, formaterNombres, stat,
  tousEquipements, estPossede, basculerPossede, stockage, icone } from './core.js';
// ---------------------------------------------------------------------------
// Vue Catalogue
// ---------------------------------------------------------------------------
function filtrerCatalogue() {
  const f = state.filtres;
  const q = normaliser(f.q);
  const ordre = (e) => TYPES.indexOf(e.type);
  return tousEquipements().filter((e) => {
    if (f.possede && !estPossede(e.id)) return false;
    if (f.type && e.type !== f.type) return false;
    if (f.marque && e.marque !== f.marque) return false;
    if (f.gamme && e.gamme_prix !== f.gamme) return false;
    if (f.format && !(e.type === 'camera' && e.specs.format === f.format)) return false;
    const D = ouvertureMm(e);
    if (f.dMin !== '' && !(D !== null && D >= +f.dMin)) return false;
    if (f.dMax !== '' && !(D !== null && D <= +f.dMax)) return false;
    const p = poidsKg(e);
    if (f.poidsMax !== '' && !(p !== null && p <= +f.poidsMax)) return false;
    if (q) {
      const texte = normaliser([e.marque, e.modele, e.type, resumeEquipement(e), e.specs.capteur?.nom || ''].join(' '));
      if (!texte.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => ordre(a) - ordre(b) || a.marque.localeCompare(b.marque) || a.modele.localeCompare(b.modele, undefined, { numeric: true }));
}

function basculerComparaison(id, coche) {
  const l = state.comparaison;
  if (coche && !l.includes(id)) {
    if (l.length >= 4) { toast(t('max_comparaison')); return false; }
    l.push(id);
  } else if (!coche) state.comparaison = l.filter((x) => x !== id);
  enregistrer();
  majCompteur();
  return true;
}

export function majCompteur() {
  $('#nav-count').textContent = state.comparaison.length ? String(state.comparaison.length) : '';
}

export function vueCatalogue(main) {
  const d = state.data;
  const marques = [...new Set(d.equipements.map((e) => e.marque))].sort();
  const formats = [...new Set(d.equipements.filter((e) => e.type === 'camera').map((e) => e.specs.format))];
  const f = state.filtres;
  const resultats = h('div', { 'aria-live': 'polite' });
  const barre = h('div', { class: 'compare-bar' });

  let limite = 100;
  const rendreResultats = () => {
    const tous = filtrerCatalogue();
    const liste = tous.slice(0, limite);
    remplir(resultats, 
      h('p', { class: 'muted' }, t('resultats', { n: tous.length })),
      liste.length === 0 ? h('p', {}, t('aucun_resultat')) : h('div', { class: 'table-wrap' }, h('table', { class: 'cartes catalogue' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('filtre_type')), h('th', { scope: 'col' }, t('modele')), h('th', { scope: 'col' }, t('caracteristique')),
          h('th', { scope: 'col' }, t('statut_donnees')), h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Actions')))),
        h('tbody', {}, liste.map((e) => h('tr', {},
          h('td', { class: 'type' }, t(`type_${e.type}`)),
          h('th', { scope: 'row', class: 'cible' }, h('strong', {}, e.marque), ' ', e.modele),
          h('td', { class: 'large' }, resumeEquipement(e)),
          h('td', { class: 'large' }, badgeStatut(e)),
          h('td', { class: 'actions' },
            h('div', { class: 'row' },
              h('button', { type: 'button', onclick: () => ouvrirFiche(e) }, t('fiche')),
              h('label', { class: 'row', style: 'gap:.3rem;align-items:center' },
                h('input', { type: 'checkbox', checked: state.comparaison.includes(e.id),
                  onchange: (ev) => { if (!basculerComparaison(e.id, ev.target.checked)) ev.target.checked = false; rendreBarre(); } }),
                t('comparer')),
              h('button', { type: 'button', class: 'link', onclick: () => utiliserDansConfig(e) }, t('ajouter_config')),
              e.id.startsWith('perso-') ? null : h('button', { type: 'button', class: `link possede${estPossede(e.id) ? ' on' : ''}`, 'aria-pressed': String(estPossede(e.id)),
                title: t(estPossede(e.id) ? 'retirer_inventaire' : 'ajouter_inventaire'),
                onclick: (ev) => { basculerPossede(e.id); const on = estPossede(e.id); ev.currentTarget.classList.toggle('on', on); ev.currentTarget.setAttribute('aria-pressed', String(on)); ev.currentTarget.title = t(on ? 'retirer_inventaire' : 'ajouter_inventaire'); } }, icone('etoile'), t('je_possede'))))))))),
      tous.length > liste.length ? h('p', {}, h('button', { type: 'button', onclick: () => { limite += 100; rendreResultats(); } }, t('afficher_plus', { n: tous.length - liste.length }))) : null,
    );
  };
  const rendreBarre = () => {
    barre.hidden = state.comparaison.length === 0;
    remplir(barre, 
      h('span', {}, t('selection_comparaison', { n: state.comparaison.length })),
      h('a', { href: '#/comparer' }, t('voir_comparaison')),
      h('button', { type: 'button', class: 'link', onclick: () => { state.comparaison = []; enregistrer(); majCompteur(); rendreBarre(); rendreResultats(); } }, t('vider')),
    );
  };

  const champ = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const maj = (cle) => (ev) => { f[cle] = ev.target.value; limite = 100; rendreResultats(); };
  const select = (cle, options) => h('select', { onchange: maj(cle) }, options.map(([v, l]) => h('option', { value: v, selected: f[cle] === v }, l)));

  remplir(main, 
    h('h1', {}, t('nav_catalogue')),
    h('form', { class: 'panel filters', role: 'search', onsubmit: (ev) => ev.preventDefault() },
      champ(t('recherche'), h('input', { type: 'search', value: f.q, placeholder: t('recherche_ph'), oninput: maj('q') })),
      champ(t('filtre_type'), select('type', [['', t('tous')], ...TYPES.map((x) => [x, t(`type_${x}`)])])),
      champ(t('filtre_marque'), select('marque', [['', t('tous')], ...marques.map((m) => [m, m])])),
      champ(t('filtre_format'), select('format', [['', t('tous')], ...formats.map((x) => [x, libelleEnum(x)])])),
      champ(`${t('filtre_diametre')} ${t('min')}`, h('input', { type: 'number', min: 0, inputmode: 'numeric', value: f.dMin, oninput: maj('dMin') })),
      champ(`${t('filtre_diametre')} ${t('max')}`, h('input', { type: 'number', min: 0, inputmode: 'numeric', value: f.dMax, oninput: maj('dMax') })),
      champ(t('filtre_poids'), h('input', { type: 'number', min: 0, step: 0.1, inputmode: 'decimal', value: f.poidsMax, oninput: maj('poidsMax') })),
      champ(t('filtre_budget'), select('gamme', [['', t('tous')], ...['entree', 'moyen', 'avance', 'haut'].map((g) => [g, t(`gamme_${g}`)])])),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(f.possede), onchange: (ev) => { f.possede = ev.target.checked; rendreResultats(); } }), ` ${t('mon_materiel_seul')}`),
    ),
    resultats,
    barre,
  );
  rendreResultats();
  rendreBarre();
}

// ---------------------------------------------------------------------------
// Vue Comparer
// ---------------------------------------------------------------------------
export function vueComparer(main) {
  const items = state.comparaison.map(eq).filter(Boolean);
  if (items.length < 2) {
    remplir(main, h('h1', {}, t('comparer_titre')), h('p', {}, t('comparer_vide')),
      items.length ? h('p', {}, items.map(nomComplet).join(', ')) : null, h('a', { href: '#/catalogue' }, t('nav_catalogue')));
    return;
  }
  const cles = [];
  for (const e of items) for (const [k] of specsPlates(e)) if (!cles.includes(k)) cles.push(k);
  const valeurs = (e) => Object.fromEntries(specsPlates(e));
  const lignesGen = [
    ['type', (e) => t(`type_${e.type}`)], ['marque', (e) => e.marque], ['annee', (e) => e.annee ?? '—'],
    ['gamme_prix', (e) => t(`gamme_${e.gamme_prix}`)],
  ];
  const tbody = h('tbody');
  const rendre = () => {
    const lignes = [];
    for (const [cle, f] of lignesGen) {
      const vals = items.map(f);
      const diff = new Set(vals.map(String)).size > 1;
      if (state.diffSeules && !diff) continue;
      lignes.push(h('tr', { class: diff ? 'diff' : '' }, h('th', { scope: 'row' }, t(cle) === cle ? libelleSpec(cle) : t(cle)), vals.map((v) => h('td', {}, v))));
    }
    for (const cle of cles) {
      const brut = items.map((e) => valeurs(e)[cle]);
      const aff = brut.map((v) => formatValeur(v, cle.split('.').pop()));
      const diff = new Set(aff).size > 1;
      if (state.diffSeules && !diff) continue;
      const sens = SENS_MEILLEUR[cle];
      let meilleur = null;
      const nums = brut.filter((v) => typeof v === 'number');
      if (sens && diff && nums.length >= 2) meilleur = sens > 0 ? Math.max(...nums) : Math.min(...nums);
      lignes.push(h('tr', { class: diff ? 'diff' : '' }, h('th', { scope: 'row' }, libelleSpec(cle)),
        aff.map((v, i) => h('td', { class: meilleur !== null && brut[i] === meilleur ? 'meilleur' : '', title: meilleur !== null && brut[i] === meilleur ? t('comparer_meilleur') : null }, v))));
    }
    lignes.push(h('tr', {}, h('th', { scope: 'row' }, t('statut_donnees')), items.map((e) => h('td', {}, badgeStatut(e), h('br'), new Date(e.date_verification).toLocaleDateString(locale())))));
    remplir(tbody, ...lignes);
  };
  remplir(main, 
    h('h1', {}, t('comparer_titre')),
    h('label', { class: 'row', style: 'align-items:center;margin-bottom:.75rem' },
      h('input', { type: 'checkbox', checked: state.diffSeules, onchange: (ev) => { state.diffSeules = ev.target.checked; rendre(); } }), t('differences_seules')),
    h('div', { class: 'table-wrap panel' }, h('table', {},
      h('caption', { class: 'visually-hidden' }, t('comparer_titre')),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('caracteristique')), items.map((e) => h('th', { scope: 'col' }, nomComplet(e), h('br'),
        h('button', { type: 'button', class: 'link', onclick: () => { basculerComparaison(e.id, false); vueComparer(main); } }, t('retirer')))))),
      tbody)),
    h('p', { class: 'muted' }, `★ ${t('comparer_meilleur')}`),
  );
  rendre();
}

// ---------------------------------------------------------------------------
// Vue Configuration
// ---------------------------------------------------------------------------
export function resumeConfig(objs) {
  const opt = optiqueEffective(objs);
  const cam = objs.camera;
  const blocs = [];
  if (opt && cam) {
    const { largeur_mm: w, hauteur_mm: hh } = cam.specs.capteur;
    blocs.push(
      stat(t('focale_effective'), `${n(opt.focale, 0)} mm`),
      stat(t('rapport_f'), `f/${n(opt.N, 1)}`),
      stat(t('champ'), `${n(fovDeg(w, opt.focale), 2)}° × ${n(fovDeg(hh, opt.focale), 2)}°`),
      stat(t('echantillonnage'), `${n(echantillonnage(cam.specs.pixel_um, opt.focale), 2)} ″/px`),
    );
  }
  const charge = chargeUtileKg(objs);
  if (charge.kg > 0 || charge.inconnus.length) {
    const cap = objs.monture ? objs.monture.specs.charge_max_kg : null;
    const pct = cap ? charge.kg / cap : null;
    blocs.push(h('div', { class: 'stat' }, h('div', { class: 'label' }, t('charge_utile')),
      h('div', { class: 'value' }, `${charge.inconnus.length ? '≥ ' : ''}${n(charge.kg, 2)} kg${cap ? ` / ${n(cap, 1)} kg` : ''}`),
      pct !== null ? h('div', { class: `meter ${pct > 1 ? 'fail' : pct > 0.5 ? 'warn' : ''}`, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct * 100), 'aria-label': t('charge_utile') },
        h('span', { style: `width:${Math.min(100, pct * 100)}%` })) : null,
      h('div', { class: 'note' }, t('hors_poids')),
      charge.inconnus.length ? h('div', { class: 'note s-limite' }, t('poids_inconnu', { elements: charge.inconnus.join(', ') })) : null));
  }
  return h('div', { class: 'summary-grid' }, blocs);
}


export function listeVerifications(objs) {
  const constats = verifierConfiguration(objs);
  if (!constats.length) return h('p', { class: 'muted' }, '—');
  const ordre = { erreur: 0, avertissement: 1, info: 2, ok: 3 };
  return h('ul', { class: 'checks' }, constats.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]).map((c) =>
    h('li', {}, h('span', { class: `badge s-${c.niveau}` }, t(`niveau_${c.niveau}`)), h('span', {}, t(`cmp_${c.code}`, formaterNombres(c.params))))));
}

export function encoderConfig(c) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(c))));
}
export function decoderConfig(s) {
  return JSON.parse(decodeURIComponent(escape(atob(s))));
}

export function vueConfig(main) {
  const c = state.config;
  const mesSeuls = stockage.lire('mes-seuls', false) && (state.possedes.length + state.materielPerso.length) > 0;
  // « Mon matériel uniquement » : on garde toujours l'élément déjà choisi pour ne pas le perdre.
  const choisis = new Set([c.cameraId, c.optiqueId, c.reducteurId, c.montureId, c.trepiedId, c.teteId, c.guidageId, c.cameraGuidageId, ...c.filtreIds]);
  const parType = (type) => tousEquipements().filter((e) => e.type === type && (!mesSeuls || estPossede(e.id) || choisis.has(e.id)));
  const optique = eq(c.optiqueId);
  const verifs = h('div', { 'aria-live': 'polite' });
  const resume = h('div');
  const majPanneaux = () => {
    const objs = configObjets();
    remplir(resume, resumeConfig(objs));
    remplir(verifs, listeVerifications(objs));
  };
  const changer = (cle, rerender = false) => (ev) => {
    c[cle] = ev.target.value;
    if (cle === 'optiqueId') { c.reducteurId = ''; c.focaleZoom = null; c.ouvertureObjectif = null; }
    enregistrer();
    if (rerender) vueConfig(main); else majPanneaux();
  };
  // Options regroupées par marque (catalogue de plus d'un millier d'éléments)
  const groupes = (liste, cle, prefixe = '') => {
    const parMarque = new Map();
    for (const e of [...liste].sort((a, b) => a.marque.localeCompare(b.marque) || a.modele.localeCompare(b.modele, undefined, { numeric: true }))) {
      if (!parMarque.has(e.marque)) parMarque.set(e.marque, []);
      parMarque.get(e.marque).push(e);
    }
    return [...parMarque].map(([m, l]) => h('optgroup', { label: `${prefixe}${m}` },
      l.map((e) => h('option', { value: e.id, selected: c[cle] === e.id }, `${e.modele} — ${resumeEquipement(e)}`))));
  };
  const choix = (label, cle, liste, rerender = false, vide = t('aucun')) => h('label', { class: 'field' }, h('span', {}, label),
    h('select', { onchange: changer(cle, rerender) }, h('option', { value: '' }, vide), groupes(liste, cle)));

  const etapes = [
    state.possedes.length + state.materielPerso.length ? h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: mesSeuls, onchange: (ev) => { stockage.ecrire('mes-seuls', ev.target.checked); vueConfig(main); } }),
      ` ${t('mon_materiel_seul')}`) : null,
    choix(t('etape_camera'), 'cameraId', parType('camera').filter((e) => e.usage !== 'guidage'), false, t('choisir')),
    h('label', { class: 'field' }, h('span', {}, t('etape_optique')),
      h('select', { onchange: changer('optiqueId', true) }, h('option', { value: '' }, t('choisir')),
        groupes(parType('telescope'), 'optiqueId', `${t('type_telescope')} · `),
        groupes(parType('objectif'), 'optiqueId', `${t('type_objectif')} · `))),
  ];
  if (optique && optique.type === 'objectif') {
    const s = optique.specs;
    if (s.focale_min_mm !== s.focale_max_mm) {
      etapes.push(h('label', { class: 'field' }, h('span', {}, `${t('etape_focale_zoom')} (${s.focale_min_mm}-${s.focale_max_mm} mm)`),
        h('input', { type: 'number', min: s.focale_min_mm, max: s.focale_max_mm, value: c.focaleZoom ?? s.focale_max_mm, inputmode: 'numeric',
          onchange: (ev) => { c.focaleZoom = Math.min(s.focale_max_mm, Math.max(s.focale_min_mm, +ev.target.value)); enregistrer(); majPanneaux(); } })));
    }
    // Zoom à ouverture glissante : l'ouverture maximale dépend de la focale réglée.
    const nMin = ouvertureObjectif(s, c.focaleZoom ?? s.focale_max_mm);
    etapes.push(h('label', { class: 'field' }, h('span', {}, `${t('etape_ouverture')} (≥ f/${nMin})`),
      h('input', { type: 'number', min: nMin, max: 22, step: 0.1, value: Math.max(nMin, c.ouvertureObjectif ?? nMin), inputmode: 'decimal',
        onchange: (ev) => { c.ouvertureObjectif = Math.min(22, Math.max(nMin, +ev.target.value || nMin)); enregistrer(); majPanneaux(); } })));
  }
  if (optique && optique.type === 'telescope') {
    const compatibles = parType('reducteur').filter((r) => r.specs.telescopes_compatibles.includes(optique.id));
    etapes.push(choix(t('etape_reducteur'), 'reducteurId', compatibles));
  }
  etapes.push(
    choix(t('etape_monture'), 'montureId', parType('monture')),
    choix(t('etape_trepied'), 'trepiedId', parType('trepied')),
    choix(t('etape_tete'), 'teteId', parType('tete')),
    choix(t('etape_guidage'), 'guidageId', parType('guidage'), true),
  );
  if (c.guidageId) etapes.push(choix(t('etape_camera_guidage'), 'cameraGuidageId', parType('camera').filter((e) => e.usage === 'guidage' || (!e.specs.refroidie && e.specs.categorie === 'astro_cmos'))));
  etapes.push(h('fieldset', { class: 'field' }, h('legend', {}, t('etape_filtres')),
    h('div', { class: 'filtres-list' }, parType('filtre').map((f) => h('label', {},
      h('input', { type: 'checkbox', checked: c.filtreIds.includes(f.id), onchange: (ev) => {
        c.filtreIds = ev.target.checked ? [...c.filtreIds, f.id] : c.filtreIds.filter((x) => x !== f.id);
        enregistrer(); majPanneaux();
      } }), `${nomComplet(f)}`)))));

  const nomInput = h('input', { type: 'text', placeholder: t('config_nom'), 'aria-label': t('config_nom') });
  const sauvees = h('div');
  const rendreSauvees = () => {
    remplir(sauvees, state.configsSauvees.length ? h('ul', { class: 'checks' }, state.configsSauvees.map((s, i) => h('li', {},
      h('strong', {}, s.nom),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => { state.config = configPropre(s.config); enregistrer(); vueConfig(main); } }, t('charger')),
        h('button', { type: 'button', onclick: () => { state.configsSauvees.splice(i, 1); enregistrer(); rendreSauvees(); } }, t('supprimer')))))) : h('p', { class: 'muted' }, '—'));
  };

  remplir(main, 
    h('h1', {}, t('config_titre')),
    h('p', { class: 'muted' }, t('config_intro')),
    h('div', { class: 'layout-2' },
      h('form', { class: 'panel steps', onsubmit: (ev) => ev.preventDefault() }, etapes),
      h('div', {},
        h('section', { class: 'panel', 'aria-labelledby': 'resume-titre' }, h('h2', { id: 'resume-titre' }, t('resume')), resume),
        h('section', { class: 'panel', 'aria-labelledby': 'verif-titre' }, h('h2', { id: 'verif-titre' }, t('verifications')), verifs),
        h('section', { class: 'panel' },
          h('div', { class: 'row' }, nomInput,
            h('button', { type: 'button', onclick: () => {
              const nom = nomInput.value.trim() || `Configuration ${state.configsSauvees.length + 1}`;
              state.configsSauvees.push({ nom, config: configPropre(state.config) });
              enregistrer(); rendreSauvees(); toast(t('config_sauvee'));
            } }, t('sauvegarder')),
            h('button', { type: 'button', onclick: async () => {
              const url = `${location.origin}${location.pathname}#/config?c=${encoderConfig(state.config)}`;
              try { await navigator.clipboard.writeText(url); toast(t('lien_copie')); } catch { prompt(t('partager'), url); }
            } }, t('partager')),
            h('button', { type: 'button', onclick: () => { state.config = configPropre(); enregistrer(); vueConfig(main); } }, t('reinitialiser'))),
          h('p', {}, h('a', { href: '#/faisabilite' }, `${t('tester_faisabilite')} →`)),
          h('h2', {}, t('configs_sauvees')), sauvees))),
  );
  majPanneaux();
  rendreSauvees();
}

