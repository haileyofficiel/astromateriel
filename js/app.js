// Interface utilisateur : catalogue, comparateur, constructeur de configuration, faisabilité.
// Tout le DOM issu des données est construit avec h() (textContent), jamais en innerHTML.
import { chargerDonnees, rechercherCible, normaliser } from './data.js';
import { t, setLangue, getLangue, locale, n, libelleEnum, libelleSpec, SENS_MEILLEUR } from './i18n.js';
import { verifierConfiguration, optiqueEffective, chargeUtileKg } from './calc/compat.js';
import { evaluerFaisabilite } from './calc/feasibility.js';
import { fovDeg, echantillonnage, BORTLE_SQM, FORMULES, CALIBRATION_MAG, PHOTOMETRIE } from './calc/optics.js';
import * as Astro from './calc/astro.js';
import { renderApropos } from './apropos.js';

// ---------------------------------------------------------------------------
// Utilitaires DOM
// ---------------------------------------------------------------------------
function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'checked' || k === 'selected' || k === 'value') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of enfants.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = (sel, root = document) => root.querySelector(sel);

/** Remplace le contenu d'un élément (tableaux aplatis, valeurs nulles ignorées). */
function remplir(el, ...enfants) {
  el.replaceChildren(...enfants.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2500);
}

const stockage = {
  lire(cle, defaut) {
    try { const v = localStorage.getItem(`astromateriel.${cle}`); return v ? JSON.parse(v) : defaut; } catch { return defaut; }
  },
  ecrire(cle, v) {
    try { localStorage.setItem(`astromateriel.${cle}`, JSON.stringify(v)); } catch { /* stockage indisponible */ }
  },
};

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------
const TYPES = ['camera', 'telescope', 'reducteur', 'objectif', 'monture', 'trepied', 'tete', 'guidage', 'filtre'];
const CONFIG_VIDE = { cameraId: '', optiqueId: '', focaleZoom: null, ouvertureObjectif: null, reducteurId: '', montureId: '', trepiedId: '', teteId: '', guidageId: '', cameraGuidageId: '', filtreIds: [] };

function dateLocaleISO(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const state = {
  data: null,
  index: new Map(),
  comparaison: stockage.lire('comparaison', []),
  config: { ...CONFIG_VIDE, ...stockage.lire('config', {}) },
  configsSauvees: stockage.lire('configs', []),
  filtres: { q: '', type: '', marque: '', format: '', dMin: '', dMax: '', poidsMax: '', gamme: '' },
  diffSeules: false,
  faisa: {
    requete: 'Vega', cibleId: 'vega', mode: 'catalogue', ra: '', dec: '', mag: '', typeCoord: 'etoile',
    lieuId: 'lyon', lat: 45.764, lon: 4.8357, fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
    date: dateLocaleISO(), heure: '23:00', poseS: 120, seeing: 3, bortle: null, guidageActif: 'auto', ep: 25, periode: 600,
    ...stockage.lire('faisa', {}),
  },
};

const eq = (id) => (id ? state.index.get(id) || null : null);

function configObjets(c = state.config) {
  return {
    camera: eq(c.cameraId), optique: eq(c.optiqueId), focaleZoom: c.focaleZoom, ouvertureObjectif: c.ouvertureObjectif,
    reducteur: eq(c.reducteurId), monture: eq(c.montureId), trepied: eq(c.trepiedId), tete: eq(c.teteId),
    guidage: eq(c.guidageId), cameraGuidage: eq(c.cameraGuidageId), filtres: (c.filtreIds || []).map(eq).filter(Boolean),
  };
}

function enregistrer() {
  stockage.ecrire('comparaison', state.comparaison);
  stockage.ecrire('config', state.config);
  stockage.ecrire('configs', state.configsSauvees);
  stockage.ecrire('faisa', state.faisa);
}

// ---------------------------------------------------------------------------
// Présentation des équipements
// ---------------------------------------------------------------------------
function poidsKg(e) {
  const s = e.specs;
  if (s.poids_kg != null) return s.poids_kg;
  if (s.poids_g != null) return s.poids_g / 1000;
  return null;
}

function ouvertureMm(e) {
  if (e.type === 'telescope') return e.specs.ouverture_mm;
  if (e.type === 'objectif') return e.specs.focale_max_mm / e.specs.ouverture_max;
  return null;
}

function resumeEquipement(e) {
  const s = e.specs;
  switch (e.type) {
    case 'camera': return `${n(s.capteur.largeur_mm, 1)} × ${n(s.capteur.hauteur_mm, 1)} mm · ${n(s.pixel_um, 2)} µm · ${libelleEnum(s.format)} · ${s.couleur ? 'RVB' : 'mono'}`;
    case 'telescope': return `${s.ouverture_mm} mm · ${s.focale_mm} mm · f/${n(s.rapport_f, 1)} · ${libelleEnum(s.type_optique)}`;
    case 'reducteur': return `×${n(s.facteur, 2)} · ${libelleEnum(s.role)} · ${s.backfocus_mm} mm`;
    case 'objectif': return `${s.focale_min_mm === s.focale_max_mm ? s.focale_max_mm : `${s.focale_min_mm}-${s.focale_max_mm}`} mm · f/${n(s.ouverture_max, 1)} · ${libelleEnum(s.couverture)}`;
    case 'monture': return `${libelleEnum(s.type_monture)} · ${n(s.charge_max_kg, 1)} kg${s.goto ? ' · GoTo' : ''}`;
    case 'trepied': return `${n(s.charge_max_kg, 1)} kg · ${s.hauteur_min_cm}-${s.hauteur_max_cm} cm · ${libelleEnum(s.materiau)}`;
    case 'tete': return `${libelleEnum(s.type_tete)} · ${n(s.charge_max_kg, 1)} kg`;
    case 'guidage': return `${libelleEnum(s.type_guidage)}${s.focale_mm ? ` · ${s.focale_mm} mm` : ''}`;
    case 'filtre': return `${libelleEnum(s.type_filtre)}${s.bandes.length ? ` · ${s.bandes.map((b) => `${b.nom} ${b.largeur_nm} nm`).join(' + ')}` : ''}`;
    default: return '';
  }
}

function badgeStatut(e) {
  const st = e.source_donnees.statut;
  return h('span', { class: `badge ${st}`, title: e.source_donnees.note || '' }, t(`statut_${st}`));
}

function nomComplet(e) { return `${e.marque} ${e.modele}`; }

function formatValeur(v, cle) {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'boolean') return t(v ? 'oui' : 'non');
  if (cle === 'resolution_px' && Array.isArray(v)) return `${v[0]} × ${v[1]}`;
  if (cle === 'bandes') return v.length ? v.map((b) => `${b.nom} ${b.centre_nm} nm / ${b.largeur_nm} nm`).join(', ') : '—';
  if (cle === 'bande_passante_nm' && Array.isArray(v)) return `${v[0]}-${v[1]} nm`;
  if (cle === 'telescopes_compatibles') return v.map((id) => (eq(id) ? nomComplet(eq(id)) : id)).join(', ');
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'number') return Math.abs(v) > 0 && Math.abs(v) < 0.1 ? n(Number(v.toPrecision(2)), 6) : n(v, 2);
  return libelleEnum(v);
}

/** Aplatit les specs (capteur.largeur_mm…) pour l'affichage tabulaire. */
function specsPlates(e) {
  const out = [];
  for (const [k, v] of Object.entries(e.specs)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) out.push([`${k}.${k2}`, v2]);
    else out.push([k, v]);
  }
  return out;
}

function sourceBloc(e) {
  const sd = e.source_donnees;
  return h('p', { class: 'muted' },
    `${t('source')} : ${sd.reference} — `, badgeStatut(e), ' — ',
    `${sd.statut === 'a_verifier' ? t('saisi_le') : t('verifie_le')} ${new Date(e.date_verification).toLocaleDateString(locale())}`,
    sd.note ? h('br') : null, sd.note ? sd.note : null);
}

function ouvrirFiche(e) {
  const dlg = $('#fiche');
  remplir(dlg, 
    h('h2', { id: 'fiche-titre' }, nomComplet(e)),
    h('p', { class: 'muted' }, `${t(`type_${e.type}`)} · ${t('annee')} ${e.annee ?? '—'} · ${t(`gamme_${e.gamme_prix}`)}`),
    h('div', { class: 'table-wrap' }, h('table', {},
      h('tbody', {}, specsPlates(e).map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, libelleSpec(k)), h('td', {}, formatValeur(v, k.split('.').pop()))))))),
    sourceBloc(e),
    h('p', {}, h('a', { href: e.liens.constructeur, target: '_blank', rel: 'noopener noreferrer' }, `${t('site_constructeur')} ↗`)),
    h('div', { class: 'actions' },
      h('button', { type: 'button', onclick: () => { utiliserDansConfig(e); dlg.close(); } }, t('ajouter_config')),
      h('button', { type: 'button', class: 'primary', onclick: () => dlg.close() }, t('fermer'))),
  );
  dlg.showModal();
}

function utiliserDansConfig(e) {
  const c = state.config;
  const champ = { camera: 'cameraId', telescope: 'optiqueId', objectif: 'optiqueId', reducteur: 'reducteurId', monture: 'montureId', trepied: 'trepiedId', tete: 'teteId', guidage: 'guidageId' }[e.type];
  if (e.type === 'filtre') { if (!c.filtreIds.includes(e.id)) c.filtreIds.push(e.id); } else c[champ] = e.id;
  if (champ === 'optiqueId') { c.reducteurId = ''; c.focaleZoom = null; c.ouvertureObjectif = null; }
  enregistrer();
  toast(`${nomComplet(e)} → ${t('nav_config')}`);
}

// ---------------------------------------------------------------------------
// Vue Catalogue
// ---------------------------------------------------------------------------
function filtrerCatalogue() {
  const f = state.filtres;
  const q = normaliser(f.q);
  return state.data.equipements.filter((e) => {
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
  });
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

function majCompteur() {
  $('#nav-count').textContent = state.comparaison.length ? String(state.comparaison.length) : '';
}

function vueCatalogue(main) {
  const d = state.data;
  const marques = [...new Set(d.equipements.map((e) => e.marque))].sort();
  const formats = [...new Set(d.equipements.filter((e) => e.type === 'camera').map((e) => e.specs.format))];
  const f = state.filtres;
  const resultats = h('div', { 'aria-live': 'polite' });
  const barre = h('div', { class: 'compare-bar' });

  const rendreResultats = () => {
    const liste = filtrerCatalogue();
    remplir(resultats, 
      h('p', { class: 'muted' }, t('resultats', { n: liste.length })),
      liste.length === 0 ? h('p', {}, t('aucun_resultat')) : h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('filtre_type')), h('th', { scope: 'col' }, t('modele')), h('th', { scope: 'col' }, t('caracteristique')),
          h('th', { scope: 'col' }, t('statut_donnees')), h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Actions')))),
        h('tbody', {}, liste.map((e) => h('tr', {},
          h('td', {}, t(`type_${e.type}`)),
          h('td', {}, h('strong', {}, e.marque), ' ', e.modele),
          h('td', {}, resumeEquipement(e)),
          h('td', {}, badgeStatut(e)),
          h('td', {},
            h('div', { class: 'row' },
              h('button', { type: 'button', onclick: () => ouvrirFiche(e) }, t('fiche')),
              h('label', { class: 'row', style: 'gap:.3rem;align-items:center' },
                h('input', { type: 'checkbox', checked: state.comparaison.includes(e.id),
                  onchange: (ev) => { if (!basculerComparaison(e.id, ev.target.checked)) ev.target.checked = false; rendreBarre(); } }),
                t('comparer')),
              h('button', { type: 'button', class: 'link', onclick: () => utiliserDansConfig(e) }, t('ajouter_config'))))))))),
    );
  };
  const rendreBarre = () => {
    remplir(barre, 
      h('span', {}, t('selection_comparaison', { n: state.comparaison.length })),
      h('a', { href: '#/comparer' }, t('voir_comparaison')),
      h('button', { type: 'button', class: 'link', onclick: () => { state.comparaison = []; enregistrer(); majCompteur(); rendreBarre(); rendreResultats(); } }, t('vider')),
    );
  };

  const champ = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const maj = (cle) => (ev) => { f[cle] = ev.target.value; rendreResultats(); };
  const select = (cle, options) => h('select', { onchange: maj(cle) }, options.map(([v, l]) => h('option', { value: v, selected: f[cle] === v }, l)));

  remplir(main, 
    h('h2', {}, t('nav_catalogue')),
    h('form', { class: 'panel filters', role: 'search', onsubmit: (ev) => ev.preventDefault() },
      champ(t('recherche'), h('input', { type: 'search', value: f.q, placeholder: t('recherche_ph'), oninput: maj('q') })),
      champ(t('filtre_type'), select('type', [['', t('tous')], ...TYPES.map((x) => [x, t(`type_${x}`)])])),
      champ(t('filtre_marque'), select('marque', [['', t('tous')], ...marques.map((m) => [m, m])])),
      champ(t('filtre_format'), select('format', [['', t('tous')], ...formats.map((x) => [x, libelleEnum(x)])])),
      champ(`${t('filtre_diametre')} ${t('min')}`, h('input', { type: 'number', min: 0, inputmode: 'numeric', value: f.dMin, oninput: maj('dMin') })),
      champ(`${t('filtre_diametre')} ${t('max')}`, h('input', { type: 'number', min: 0, inputmode: 'numeric', value: f.dMax, oninput: maj('dMax') })),
      champ(t('filtre_poids'), h('input', { type: 'number', min: 0, step: 0.1, inputmode: 'decimal', value: f.poidsMax, oninput: maj('poidsMax') })),
      champ(t('filtre_budget'), select('gamme', [['', t('tous')], ...['entree', 'moyen', 'avance', 'haut'].map((g) => [g, t(`gamme_${g}`)])])),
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
function vueComparer(main) {
  const items = state.comparaison.map(eq).filter(Boolean);
  if (items.length < 2) {
    remplir(main, h('h2', {}, t('comparer_titre')), h('p', {}, t('comparer_vide')),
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
    h('h2', {}, t('comparer_titre')),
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
function resumeConfig(objs) {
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
  if (charge.kg > 0) {
    const cap = objs.monture ? objs.monture.specs.charge_max_kg : null;
    const pct = cap ? charge.kg / cap : null;
    blocs.push(h('div', { class: 'stat' }, h('div', { class: 'label' }, t('charge_utile')),
      h('div', { class: 'value' }, `${n(charge.kg, 2)} kg${cap ? ` / ${n(cap, 1)} kg` : ''}`),
      pct !== null ? h('div', { class: `meter ${pct > 1 ? 'fail' : pct > 0.5 ? 'warn' : ''}`, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct * 100), 'aria-label': t('charge_utile') },
        h('span', { style: `width:${Math.min(100, pct * 100)}%` })) : null,
      h('div', { class: 'label' }, t('hors_poids'))));
  }
  return h('div', { class: 'summary-grid' }, blocs);
}

function formaterNombres(params) {
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'number' ? n(v, 2) : v]));
}

function stat(label, valeur) {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, valeur));
}

function listeVerifications(objs) {
  const constats = verifierConfiguration(objs);
  if (!constats.length) return h('p', { class: 'muted' }, '—');
  const ordre = { erreur: 0, avertissement: 1, info: 2, ok: 3 };
  return h('ul', { class: 'checks' }, constats.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]).map((c) =>
    h('li', {}, h('span', { class: `badge s-${c.niveau}` }, t(`niveau_${c.niveau}`)), h('span', {}, t(`cmp_${c.code}`, formaterNombres(c.params))))));
}

function encoderConfig(c) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(c))));
}
function decoderConfig(s) {
  return JSON.parse(decodeURIComponent(escape(atob(s))));
}

function vueConfig(main) {
  const c = state.config;
  const parType = (type) => state.data.equipements.filter((e) => e.type === type);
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
  const choix = (label, cle, liste, rerender = false, vide = t('aucun')) => h('label', { class: 'field' }, h('span', {}, label),
    h('select', { onchange: changer(cle, rerender) }, h('option', { value: '' }, vide),
      liste.map((e) => h('option', { value: e.id, selected: c[cle] === e.id }, `${nomComplet(e)} — ${resumeEquipement(e)}`))));

  const etapes = [
    choix(t('etape_camera'), 'cameraId', parType('camera').filter((e) => e.usage !== 'guidage'), false, t('choisir')),
    h('label', { class: 'field' }, h('span', {}, t('etape_optique')),
      h('select', { onchange: changer('optiqueId', true) }, h('option', { value: '' }, t('choisir')),
        h('optgroup', { label: t('type_telescope') }, parType('telescope').map((e) => h('option', { value: e.id, selected: c.optiqueId === e.id }, `${nomComplet(e)} — ${resumeEquipement(e)}`))),
        h('optgroup', { label: t('type_objectif') }, parType('objectif').map((e) => h('option', { value: e.id, selected: c.optiqueId === e.id }, `${nomComplet(e)} — ${resumeEquipement(e)}`))))),
  ];
  if (optique && optique.type === 'objectif') {
    const s = optique.specs;
    if (s.focale_min_mm !== s.focale_max_mm) {
      etapes.push(h('label', { class: 'field' }, h('span', {}, `${t('etape_focale_zoom')} (${s.focale_min_mm}-${s.focale_max_mm} mm)`),
        h('input', { type: 'number', min: s.focale_min_mm, max: s.focale_max_mm, value: c.focaleZoom ?? s.focale_max_mm, inputmode: 'numeric',
          onchange: (ev) => { c.focaleZoom = Math.min(s.focale_max_mm, Math.max(s.focale_min_mm, +ev.target.value)); enregistrer(); majPanneaux(); } })));
    }
    etapes.push(h('label', { class: 'field' }, h('span', {}, `${t('etape_ouverture')} (≥ f/${s.ouverture_max})`),
      h('input', { type: 'number', min: s.ouverture_max, max: 22, step: 0.1, value: c.ouvertureObjectif ?? s.ouverture_max, inputmode: 'decimal',
        onchange: (ev) => { c.ouvertureObjectif = Math.max(s.ouverture_max, +ev.target.value); enregistrer(); majPanneaux(); } })));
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
        h('button', { type: 'button', onclick: () => { state.config = { ...CONFIG_VIDE, ...s.config }; enregistrer(); vueConfig(main); } }, t('charger')),
        h('button', { type: 'button', onclick: () => { state.configsSauvees.splice(i, 1); enregistrer(); rendreSauvees(); } }, t('supprimer')))))) : h('p', { class: 'muted' }, '—'));
  };

  remplir(main, 
    h('h2', {}, t('config_titre')),
    h('p', { class: 'muted' }, t('config_intro')),
    h('div', { class: 'layout-2' },
      h('form', { class: 'panel steps', onsubmit: (ev) => ev.preventDefault() }, etapes),
      h('div', {},
        h('section', { class: 'panel', 'aria-labelledby': 'resume-titre' }, h('h3', { id: 'resume-titre' }, t('resume')), resume),
        h('section', { class: 'panel', 'aria-labelledby': 'verif-titre' }, h('h3', { id: 'verif-titre' }, t('verifications')), verifs),
        h('section', { class: 'panel' },
          h('div', { class: 'row' }, nomInput,
            h('button', { type: 'button', onclick: () => {
              const nom = nomInput.value.trim() || `Configuration ${state.configsSauvees.length + 1}`;
              state.configsSauvees.push({ nom, config: { ...state.config } });
              enregistrer(); rendreSauvees(); toast(t('config_sauvee'));
            } }, t('sauvegarder')),
            h('button', { type: 'button', onclick: async () => {
              const url = `${location.origin}${location.pathname}#/config?c=${encoderConfig(state.config)}`;
              try { await navigator.clipboard.writeText(url); toast(t('lien_copie')); } catch { prompt(t('partager'), url); }
            } }, t('partager')),
            h('button', { type: 'button', onclick: () => { state.config = { ...CONFIG_VIDE, filtreIds: [] }; enregistrer(); vueConfig(main); } }, t('reinitialiser'))),
          h('p', {}, h('a', { href: '#/faisabilite' }, `${t('tester_faisabilite')} →`)),
          h('h3', {}, t('configs_sauvees')), sauvees))),
  );
  majPanneaux();
  rendreSauvees();
}

// ---------------------------------------------------------------------------
// Vue Faisabilité
// ---------------------------------------------------------------------------
function lieuCourant() {
  const f = state.faisa;
  const l = state.data.lieux.find((x) => x.id === f.lieuId);
  if (l) return { lat: l.lat, lon: l.lon, altitude_m: l.altitude_m, fuseau: l.fuseau, bortle: l.bortle_defaut, nom: l.nom };
  return { lat: +f.lat, lon: +f.lon, altitude_m: 0, fuseau: f.fuseau, bortle: 5, nom: t('lieu_perso') };
}

function cibleCourante() {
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

function utilsHeure(fuseau) {
  return { n, h: (d) => Astro.formatHeure(d ? new Date(d) : null, fuseau, locale()) };
}

function graphiqueAltitude(cible, lieu, dateSession, fuseau) {
  // Fenêtre de 12 h à 12 h (heure locale) contenant l'heure choisie.
  const midi = Astro.heureLocaleVersUtc(state.faisa.date, '12:00', fuseau);
  let debut = midi;
  if (dateSession < midi) debut = new Date(midi.getTime() - 24 * 3600e3);
  const fin = new Date(debut.getTime() + 24 * 3600e3);
  const pts = Astro.courbeAltitude(cible, lieu, debut, fin, 20);
  const W = 720; const H = 220; const g = 32; const d = 8; const dr = 24;
  const x = (tt) => g + ((tt - debut.getTime()) / (fin - debut)) * (W - g - dr);
  const y = (alt) => d + ((90 - Math.max(-10, Math.min(90, alt))) / 100) * (H - g - d);
  const ligne = (cle) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t.getTime()).toFixed(1)},${y(p[cle]).toFixed(1)}`).join(' ');
  const svgNS = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs, txt) => { const el = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); if (txt) el.textContent = txt; return el; };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('courbe_titre') });
  // Zones de nuit astronomique
  let enNuit = null;
  pts.forEach((p, i) => {
    const nuit = p.soleil < -18;
    if (nuit && enNuit === null) enNuit = p.t.getTime();
    if ((!nuit || i === pts.length - 1) && enNuit !== null) {
      svg.append(s('rect', { class: 'night', x: x(enNuit), y: d, width: x(p.t.getTime()) - x(enNuit), height: H - g - d }));
      enNuit = null;
    }
  });
  for (const alt of [0, 30, 60, 90]) {
    svg.append(s('line', { class: alt === 30 ? 'limit' : 'axis', x1: g, x2: W - dr, y1: y(alt), y2: y(alt) }));
    svg.append(s('text', { x: 2, y: y(alt) + 4 }, `${alt}°`));
  }
  for (let k = 0; k <= 24; k += 3) {
    const tt = new Date(debut.getTime() + k * 3600e3);
    svg.append(s('text', { x: x(tt.getTime()) - 14, y: H - 10 }, Astro.formatHeure(tt, fuseau, locale())));
  }
  svg.append(s('path', { class: 'moon', d: ligne('lune') }));
  svg.append(s('path', { class: 'target', d: ligne('cible') }));
  svg.append(s('line', { class: 'now', x1: x(dateSession.getTime()), x2: x(dateSession.getTime()), y1: d, y2: H - g }));
  return h('figure', { class: 'chart panel' }, h('figcaption', {}, h('strong', {}, t('courbe_titre'))), svg,
    h('div', { class: 'legend' }, h('span', { class: 'l-target' }, `${t('courbe_cible')} (${cible.nom})`), h('span', { class: 'l-moon' }, t('courbe_lune')),
      h('span', { class: 'l-night' }, t('courbe_nuit')), h('span', {}, `┆ ${t('courbe_session')}`)));
}

function rendreCritere(c, u) {
  const valeurs = c.valeurs || {};
  const cleLim = `lim_${c.id}`;
  const lim = t(cleLim, valeurs, u);
  return h('article', { class: `critere s-${c.statut}` },
    h('header', {}, h('h4', {}, t(`crit_${c.id}`)), h('span', { class: `badge s-${c.statut}` }, t(`statut_${c.statut}`))),
    h('dl', {},
      h('dt', {}, t('valeur')), h('dd', {}, t(`val_${c.id}`, valeurs, u)),
      lim !== cleLim && lim ? [h('dt', {}, t('limite_lbl')), h('dd', {}, lim)] : null,
      c.formule ? [h('dt', {}, t('formule')), h('dd', {}, h('code', {}, c.formule))] : null,
      c.hypotheses && c.hypotheses.length ? [h('dt', {}, t('hypotheses')), h('dd', {}, c.hypotheses.map((x) => t(`hyp_${x.code}`, x.params || {}, u)).join(' ; '))] : null,
      c.suggestion ? [h('dt', {}, t('suggestion')), h('dd', { class: 'sugg' }, t(`sug_${c.suggestion.code}`, c.suggestion.params || {}, u))] : null,
    ));
}

function vueFaisabilite(main) {
  const f = state.faisa;
  const resultat = h('div', { 'aria-live': 'polite' });
  const lieuxOptions = state.data.lieux;

  const calculer = () => {
    const cible = cibleCourante();
    const lieu = lieuCourant();
    if (!cible) { remplir(resultat, h('p', { class: 'verdict non_recommande' }, t('cible_introuvable'))); return; }
    let date;
    try { date = Astro.heureLocaleVersUtc(f.date, f.heure, lieu.fuseau); } catch { return; }
    if (Number.isNaN(date.getTime())) return;
    const objs = configObjets();
    const bortle = f.bortle ?? lieu.bortle;
    const t0 = performance.now();
    const r = evaluerFaisabilite({
      config: objs, cible, lieu, date,
      options: { poseS: +f.poseS || 1, seeing: +f.seeing || 3, bortle: +bortle, guidageActif: f.guidageActif === 'auto' ? null : f.guidageActif === 'oui', epArcsec: +f.ep || 25, periodeS: +f.periode || 600 },
    });
    const ms = Math.round(performance.now() - t0);
    const u = utilsHeure(lieu.fuseau);
    const nbPb = r.criteres.filter((c) => ['limite', 'echec', 'bloquant'].includes(c.statut));
    const typeLabel = t(`cible_type_${r.contexte.typeCible}`);
    remplir(resultat, 
      h('div', { class: `verdict ${r.verdict}`, role: 'status' },
        h('strong', {}, t(`verdict_${r.verdict}`)),
        h('p', {}, `${cible.nom}${cible.noms_communs && cible.noms_communs.length ? ` (${cible.noms_communs[0]})` : ''} · ${typeLabel}${r.contexte.magnitude != null ? ` · mag ${n(r.contexte.magnitude, 2)}` : ''} · ${lieu.nom} · ${f.date} ${f.heure} (${lieu.fuseau})`),
        nbPb.length ? h('p', {}, nbPb.map((c) => `${t(`crit_${c.id}`)} : ${t(`statut_${c.statut}`)}`).join(' · ')) : null,
        h('p', { class: 'muted' }, `${t('estimation')} — ${t('temps_calcul', { ms })}`)),
      !objs.camera || !objs.optique ? h('p', { class: 'panel' }, t('config_incomplete'), ' ', h('a', { href: '#/config' }, t('nav_config'))) : null,
      r.criteres.map((c) => rendreCritere(c, u)),
      graphiqueAltitude(cible, lieu, date, lieu.fuseau),
    );
  };

  const maj = (cle, recalc = true) => (ev) => {
    f[cle] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
    enregistrer();
    if (recalc) calculer();
  };
  const champ = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);

  // Recherche de cible avec propositions (datalist)
  const liste = h('datalist', { id: 'cibles-suggestions' });
  const remplirSuggestions = (q) => {
    remplir(liste, ...rechercherCible(state.data.cibles, q, 15).map((c) => h('option', { value: c.nom },
      [c.nom, ...(c.noms_communs || [])].join(' — '))));
  };
  const inputCible = h('input', { type: 'text', list: 'cibles-suggestions', value: f.requete, placeholder: t('cible_ph'), autocomplete: 'off',
    oninput: (ev) => {
      f.requete = ev.target.value;
      remplirSuggestions(f.requete);
      const trouve = rechercherCible(state.data.cibles, f.requete, 1)[0];
      if (trouve && [trouve.nom, ...(trouve.alias || []), ...(trouve.noms_communs || [])].some((x) => normaliser(x) === normaliser(f.requete))) {
        f.cibleId = trouve.id; f.mode = 'catalogue'; enregistrer(); calculer();
      }
    },
    onchange: (ev) => {
      const trouve = rechercherCible(state.data.cibles, ev.target.value, 1)[0];
      if (trouve) { f.cibleId = trouve.id; f.mode = 'catalogue'; enregistrer(); }
      calculer();
    } });
  remplirSuggestions(f.requete);

  const lieuPerso = h('div', { class: 'row', hidden: f.lieuId !== 'perso' },
    champ(t('latitude'), h('input', { type: 'number', step: 0.0001, min: -90, max: 90, value: f.lat, inputmode: 'decimal', onchange: maj('lat') })),
    champ(t('longitude'), h('input', { type: 'number', step: 0.0001, min: -180, max: 180, value: f.lon, inputmode: 'decimal', onchange: maj('lon') })),
    champ(t('fuseau'), h('input', { type: 'text', value: f.fuseau, onchange: maj('fuseau') })));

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

  const lieu = lieuCourant();
  remplir(main, 
    h('h2', {}, t('faisa_titre')),
    h('div', { class: 'layout-2' },
      h('form', { class: 'panel', onsubmit: (ev) => { ev.preventDefault(); calculer(); } },
        h('div', { class: 'row' },
          champ(t('cible'), inputCible), liste,
          h('label', { class: 'row', style: 'align-items:center;flex:0 0 auto' },
            h('input', { type: 'checkbox', checked: f.mode === 'coord', onchange: (ev) => { f.mode = ev.target.checked ? 'coord' : 'catalogue'; coord.hidden = !ev.target.checked; enregistrer(); calculer(); } }),
            t('cible_coord'))),
        coord,
        h('div', { class: 'row' },
          champ(t('lieu'), h('select', { onchange: (ev) => { f.lieuId = ev.target.value; lieuPerso.hidden = f.lieuId !== 'perso'; f.bortle = null; enregistrer(); vueFaisabilite(main); } },
            lieuxOptions.map((l) => h('option', { value: l.id, selected: f.lieuId === l.id }, l.nom)),
            h('option', { value: 'perso', selected: f.lieuId === 'perso' }, t('lieu_perso')))),
          champ(t('date'), h('input', { type: 'date', value: f.date, onchange: maj('date') })),
          champ(t('heure'), h('input', { type: 'time', value: f.heure, onchange: maj('heure') }))),
        lieuPerso,
        h('h3', {}, t('configuration')),
        h('p', {}, descConfig, ' — ', h('a', { href: '#/config' }, t('nav_config'))),
        state.configsSauvees.length ? champ(t('configs_sauvees'), h('select', { onchange: (ev) => {
          const s = state.configsSauvees[+ev.target.value];
          if (s) { state.config = { ...CONFIG_VIDE, ...s.config }; enregistrer(); vueFaisabilite(main); }
        } }, h('option', { value: '' }, t('config_courante')), state.configsSauvees.map((s, i) => h('option', { value: i }, s.nom)))) : null,
        h('h3', {}, t('options')),
        h('div', { class: 'row' },
          champ(t('pose'), h('input', { type: 'number', min: 0.001, step: 'any', value: f.poseS, inputmode: 'decimal', onchange: maj('poseS') })),
          champ(t('seeing'), h('input', { type: 'number', min: 0.5, max: 10, step: 0.1, value: f.seeing, inputmode: 'decimal', onchange: maj('seeing') })),
          champ(t('bortle'), h('select', { onchange: maj('bortle') }, Object.entries(BORTLE_SQM).map(([b, sqm]) =>
            h('option', { value: b, selected: String(f.bortle ?? lieu.bortle) === b }, `${b} (SQM ${n(sqm, 1)})`)))),
          champ(t('guidage_actif'), h('select', { onchange: maj('guidageActif') }, [['auto', 'auto'], ['oui', t('oui')], ['non', t('non')]].map(([v, l]) =>
            h('option', { value: v, selected: f.guidageActif === v }, l)))),
          champ(t('ep'), h('input', { type: 'number', min: 1, step: 1, value: f.ep, inputmode: 'numeric', onchange: maj('ep') })),
          champ(t('periode'), h('input', { type: 'number', min: 60, step: 1, value: f.periode, inputmode: 'numeric', onchange: maj('periode') }))),
        h('p', {}, h('button', { type: 'submit', class: 'primary' }, t('verifier')))),
      h('section', { 'aria-label': t('verifier') }, resultat)),
  );
  calculer();
}

// ---------------------------------------------------------------------------
// Routage, préférences, initialisation
// ---------------------------------------------------------------------------
const VUES = { catalogue: vueCatalogue, comparer: vueComparer, config: vueConfig, faisabilite: vueFaisabilite, apropos: (m) => renderApropos(m, { h, t, getLangue, data: state.data, FORMULES, CALIBRATION_MAG, PHOTOMETRIE }) };

function route() {
  const [chemin, query] = location.hash.replace(/^#\/?/, '').split('?');
  const nom = VUES[chemin] ? chemin : 'catalogue';
  if (query && nom === 'config') {
    const c = new URLSearchParams(query).get('c');
    if (c) {
      try { state.config = { ...CONFIG_VIDE, ...decoderConfig(c) }; enregistrer(); } catch { /* lien invalide */ }
      history.replaceState(null, '', '#/config');
    }
  }
  document.querySelectorAll('.tabs a').forEach((a) => { if (a.dataset.route === nom) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const main = $('#main');
  VUES[nom](main);
  document.title = `${t(`nav_${nom}`)} — AstroMatériel`;
}

function traduireStatique() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
}

function appliquerPreferences() {
  const theme = stockage.lire('theme', 'sombre');
  document.documentElement.dataset.theme = theme;
  $('#pref-theme').value = theme;
  const navLangue = (navigator.language || 'fr').startsWith('fr') ? 'fr' : 'en';
  const langue = stockage.lire('langue', navLangue);
  setLangue(langue);
  $('#pref-langue').value = langue;
  traduireStatique();
}

async function init() {
  appliquerPreferences();
  $('#pref-theme').addEventListener('change', (ev) => { stockage.ecrire('theme', ev.target.value); document.documentElement.dataset.theme = ev.target.value; });
  $('#pref-langue').addEventListener('change', (ev) => { stockage.ecrire('langue', ev.target.value); setLangue(ev.target.value); traduireStatique(); route(); });
  try {
    state.data = await chargerDonnees();
  } catch (err) {
    remplir($('#main'), h('p', { class: 'verdict non_recommande' }, t('erreur_chargement'), h('br'), String(err.message || err)));
    return;
  }
  for (const e of state.data.equipements) state.index.set(e.id, e);
  state.comparaison = state.comparaison.filter((id) => state.index.has(id));
  majCompteur();
  window.addEventListener('hashchange', route);
  route();
}

init();
