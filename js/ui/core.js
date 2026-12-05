// Noyau de l'interface : utilitaires DOM, stockage local, état partagé, présentation des équipements.
// Tout le DOM issu des données est construit avec h() (textContent), jamais en innerHTML.
import { t, locale, n, libelleEnum, libelleSpec } from '../i18n.js';
import * as Astro from '../calc/astro.js';
// ---------------------------------------------------------------------------
// Utilitaires DOM
// ---------------------------------------------------------------------------
export function h(tag, attrs = {}, ...enfants) {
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
export const $ = (sel, root = document) => root.querySelector(sel);

/** Remplace le contenu d'un élément (tableaux aplatis, valeurs nulles ignorées). */
export function remplir(el, ...enfants) {
  el.replaceChildren(...enfants.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
}

export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2500);
}

export const stockage = {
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
export const TYPES = ['camera', 'telescope', 'reducteur', 'objectif', 'monture', 'trepied', 'tete', 'guidage', 'filtre'];
export const CONFIG_VIDE = { cameraId: '', optiqueId: '', focaleZoom: null, ouvertureObjectif: null, reducteurId: '', montureId: '', trepiedId: '', teteId: '', guidageId: '', cameraGuidageId: '', filtreIds: [] };

export function dateLocaleISO(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const state = {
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
  // Lieu d'observation partagé par toutes les vues (liste, GPS ou saisie libre).
  lieu: {
    mode: 'liste', id: 'lyon', nom: 'Lyon', lat: 45.764, lon: 4.8357, altitude_m: 170, fuseau: 'Europe/Paris', bortle: null,
    horizon: [0, 0, 0, 0, 0, 0, 0, 0], precision_m: null,
    ...stockage.lire('lieu', {}),
  },
  sites: stockage.lire('sites', []),
  materielPerso: stockage.lire('materiel-perso', []),
  possedes: stockage.lire('possedes', []),
  planif: { types: ['galaxie', 'nebuleuse', 'amas_ouvert', 'amas_globulaire'], heuresMin: 1, champSeul: false, q: '', limite: 40, ...stockage.lire('planif', {}) },
  cadrage: { rotation: 0, cols: 1, rows: 1, recouvrement: 15, comparerId: '', lune: false, ...stockage.lire('cadrage', {}) },
};

// Migration : l'ancien lieu était stocké dans state.faisa
if (!stockage.lire('lieu', null) && state.faisa.lieuId && state.faisa.lieuId !== 'perso') state.lieu.id = state.faisa.lieuId;

export const eq = (id) => (id ? state.index.get(id) || null : null);

export function configObjets(c = state.config) {
  return {
    camera: eq(c.cameraId), optique: eq(c.optiqueId), focaleZoom: c.focaleZoom, ouvertureObjectif: c.ouvertureObjectif,
    reducteur: eq(c.reducteurId), monture: eq(c.montureId), trepied: eq(c.trepiedId), tete: eq(c.teteId),
    guidage: eq(c.guidageId), cameraGuidage: eq(c.cameraGuidageId), filtres: (c.filtreIds || []).map(eq).filter(Boolean),
  };
}

export function enregistrer() {
  stockage.ecrire('comparaison', state.comparaison);
  stockage.ecrire('config', state.config);
  stockage.ecrire('configs', state.configsSauvees);
  stockage.ecrire('faisa', state.faisa);
  stockage.ecrire('lieu', state.lieu);
  stockage.ecrire('sites', state.sites);
  stockage.ecrire('materiel-perso', state.materielPerso);
  stockage.ecrire('possedes', state.possedes);
  stockage.ecrire('planif', state.planif);
  stockage.ecrire('cadrage', state.cadrage);
}

/** Ajoute le matériel personnel à l'index global (appelé au chargement et après chaque modification). */
export function indexerEquipements() {
  state.index = new Map();
  for (const e of state.data.equipements) state.index.set(e.id, e);
  for (const e of state.materielPerso) state.index.set(e.id, e);
}

/** Tous les équipements : catalogue + matériel personnel. */
export function tousEquipements() {
  return [...state.data.equipements, ...state.materielPerso];
}

export function estPossede(id) {
  return state.possedes.includes(id) || id.startsWith('perso-');
}

export function basculerPossede(id) {
  state.possedes = state.possedes.includes(id) ? state.possedes.filter((x) => x !== id) : [...state.possedes, id];
  enregistrer();
}

// ---------------------------------------------------------------------------
// Présentation des équipements
// ---------------------------------------------------------------------------
export function poidsKg(e) {
  const s = e.specs;
  if (s.poids_kg != null) return s.poids_kg;
  if (s.poids_g != null) return s.poids_g / 1000;
  return null;
}

export function ouvertureMm(e) {
  if (e.type === 'telescope') return e.specs.ouverture_mm;
  if (e.type === 'objectif') return e.specs.focale_max_mm / e.specs.ouverture_max;
  return null;
}

export function resumeEquipement(e) {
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

export function badgeStatut(e) {
  const st = e.source_donnees.statut;
  return h('span', { class: `badge ${st}`, title: e.source_donnees.note || '' }, t(`statut_${st}`));
}

export function nomComplet(e) { return `${e.marque} ${e.modele}`; }

export function formatValeur(v, cle) {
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
export function specsPlates(e) {
  const out = [];
  for (const [k, v] of Object.entries(e.specs)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) out.push([`${k}.${k2}`, v2]);
    else out.push([k, v]);
  }
  return out;
}

export function sourceBloc(e) {
  const sd = e.source_donnees;
  if (sd.statut === 'utilisateur') return h('p', { class: 'muted' }, badgeStatut(e), ' ', t('saisi_par_vous'));
  return h('p', { class: 'muted' },
    `${t('source')} : ${sd.reference} — `, badgeStatut(e), ' — ',
    `${sd.statut === 'a_verifier' ? t('saisi_le') : t('verifie_le')} ${new Date(e.date_verification).toLocaleDateString(locale())}`,
    sd.note ? h('br') : null, sd.note ? sd.note : null);
}

export function ouvrirFiche(e) {
  const dlg = $('#fiche');
  remplir(dlg, 
    h('h2', { id: 'fiche-titre' }, nomComplet(e)),
    h('p', { class: 'muted' }, `${t(`type_${e.type}`)} · ${t('annee')} ${e.annee ?? '—'} · ${t(`gamme_${e.gamme_prix}`)}`),
    h('div', { class: 'table-wrap' }, h('table', {},
      h('tbody', {}, specsPlates(e).map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, libelleSpec(k)), h('td', {}, formatValeur(v, k.split('.').pop()))))))),
    sourceBloc(e),
    e.liens && e.liens.constructeur ? h('p', {}, h('a', { href: e.liens.constructeur, target: '_blank', rel: 'noopener noreferrer' }, `${t('site_constructeur')} ↗`)) : null,
    h('div', { class: 'actions' },
      e.id.startsWith('perso-') ? null : h('button', { type: 'button', onclick: (ev) => { basculerPossede(e.id); ev.target.textContent = estPossede(e.id) ? t('retirer_inventaire') : t('ajouter_inventaire'); } },
        estPossede(e.id) ? t('retirer_inventaire') : t('ajouter_inventaire')),
      h('button', { type: 'button', onclick: () => { utiliserDansConfig(e); dlg.close(); } }, t('ajouter_config')),
      h('button', { type: 'button', class: 'primary', onclick: () => dlg.close() }, t('fermer'))),
  );
  dlg.showModal();
}

export function utiliserDansConfig(e) {
  const c = state.config;
  const champ = { camera: 'cameraId', telescope: 'optiqueId', objectif: 'optiqueId', reducteur: 'reducteurId', monture: 'montureId', trepied: 'trepiedId', tete: 'teteId', guidage: 'guidageId' }[e.type];
  if (e.type === 'filtre') { if (!c.filtreIds.includes(e.id)) c.filtreIds.push(e.id); } else c[champ] = e.id;
  if (champ === 'optiqueId') { c.reducteurId = ''; c.focaleZoom = null; c.ouvertureObjectif = null; }
  enregistrer();
  toast(`${nomComplet(e)} → ${t('nav_config')}`);
}


export function formaterNombres(params) {
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'number' ? n(v, 2) : v]));
}

export function stat(label, valeur, note) {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, valeur), note ? h('div', { class: 'label' }, note) : null);
}

export function utilsHeure(fuseau) {
  return { n, h: (d) => Astro.formatHeure(d ? new Date(d) : null, fuseau, locale()) };
}
