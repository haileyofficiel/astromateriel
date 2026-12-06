// Fiche de session partageable : cible, date, lieu, configuration, cadrage et réglages de prise de vue
// encodés dans un lien (#/session?d=…). Rien n'est envoyé à un serveur : tout tient dans l'adresse.
import { t, n } from '../i18n.js';
import { h, remplir, state, enregistrer, CONFIG_VIDE, configObjets, nomComplet, stat, toast, icone, indexerEquipements } from './core.js';
import { lieuCourant } from './lieu.js';
import { parametresCadrage } from './simulation.js';
import { geometrie, posesEmpilees } from '../calc/simulation.js';
import { formatRA, formatDec } from '../calc/export.js';
import { ajouterCibleEnLigne } from './enligne.js';

export const VERSION_SESSION = 1;

/** Encodage base64url d'un objet JSON (UTF-8). */
export function encoderSession(obj) {
  const octets = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const o of octets) bin += String.fromCharCode(o);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Décodage (lève une erreur si le lien est invalide). */
export function decoderSession(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const obj = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  if (!obj || obj.v !== VERSION_SESSION || typeof obj.cible !== 'string') throw new Error('session invalide');
  return obj;
}

const IDS_CONFIG = ['cameraId', 'optiqueId', 'reducteurId', 'montureId', 'trepiedId', 'teteId', 'guidageId', 'cameraGuidageId'];

/** Session à partir de l'état courant. `precisionLieu` : décimales des coordonnées (2 ≈ 1 km, 4 ≈ 10 m). */
export function creerSession({ titre = '', note = '', precisionLieu = 2 } = {}) {
  const L = lieuCourant();
  const f = 10 ** precisionLieu;
  const c = state.config;
  // Matériel personnel utilisé : embarqué pour être lisible ailleurs
  const ids = [...IDS_CONFIG.map((k) => c[k]), ...(c.filtreIds || [])].filter(Boolean);
  const perso = state.materielPerso.filter((e) => ids.includes(e.id));
  const cd = state.cadrage;
  return {
    v: VERSION_SESSION, titre: titre.slice(0, 120), note: note.slice(0, 1000),
    cible: state.cadrage.cibleId || state.faisa.cibleId,
    cibleObjet: (() => { const id = state.cadrage.cibleId || state.faisa.cibleId; const o = state.data.cibles.find((x) => x.id === id); return o && o.enLigne ? o : undefined; })(),
    date: state.faisa.date, heure: state.faisa.heure,
    lieu: { nom: L.nom, lat: Math.round(L.lat * f) / f, lon: Math.round(L.lon * f) / f, altitude_m: Math.round(L.altitude_m), fuseau: L.fuseau, bortle: L.bortle, horizon: L.horizon },
    config: c, perso,
    cadrage: { rotation: +cd.rotation || 0, cols: +cd.cols || 1, rows: +cd.rows || 1, recouvrement: +cd.recouvrement || 0, fond: cd.fond, sim: cd.sim || {}, simMode: cd.simMode },
    faisa: { poseS: state.faisa.poseS, seeing: state.faisa.seeing, guidageActif: state.faisa.guidageActif },
  };
}

export function lienSession(session) {
  return `${location.origin}${location.pathname}#/session?d=${encoderSession(session)}`;
}

/** Importe la session dans l'espace de l'utilisateur. */
export function importerSession(s) {
  if (s.cibleObjet && s.cibleObjet.id === s.cible && /^en-ligne-/.test(s.cible)) ajouterCibleEnLigne({ ...s.cibleObjet, enLigne: true });
  for (const e of s.perso || []) if (!state.materielPerso.some((x) => x.id === e.id)) state.materielPerso.push(e);
  indexerEquipements();
  state.config = { ...CONFIG_VIDE, ...s.config };
  state.faisa = { ...state.faisa, ...s.faisa, cibleId: s.cible, mode: 'catalogue', date: s.date || state.faisa.date, heure: s.heure || state.faisa.heure };
  const cibleNom = state.data.cibles.find((x) => x.id === s.cible)?.nom;
  if (cibleNom) state.faisa.requete = cibleNom;
  state.cadrage = { ...state.cadrage, ...s.cadrage, cibleId: s.cible };
  if (s.lieu) state.lieu = { ...state.lieu, mode: 'gps', nom: s.lieu.nom, lat: s.lieu.lat, lon: s.lieu.lon, altitude_m: s.lieu.altitude_m, fuseau: s.lieu.fuseau, bortle: s.lieu.bortle, horizon: s.lieu.horizon || [0, 0, 0, 0, 0, 0, 0, 0] };
  enregistrer();
}

/** Fiche lisible (aperçu avant partage ou session reçue). */
function fiche(s, { recue }) {
  const cible = state.data.cibles.find((x) => x.id === s.cible);
  const index = new Map(state.index);
  for (const e of s.perso || []) index.set(e.id, e);
  const eqp = (id) => (id ? index.get(id) : null);
  const c = s.config || {};
  const materiel = [['camera', c.cameraId], ['optique', c.optiqueId], ['reducteur', c.reducteurId], ['monture', c.montureId], ['guidage', c.guidageId]]
    .map(([k, id]) => [k, eqp(id)]).filter(([, e]) => e);
  const filtres = (c.filtreIds || []).map(eqp).filter(Boolean);
  // Réglages effectifs de prise de vue (configuration de la session + modifications du simulateur)
  const sauve = { config: state.config, cadrage: state.cadrage, index: state.index };
  state.config = { ...CONFIG_VIDE, ...c }; state.cadrage = { ...state.cadrage, ...s.cadrage }; state.index = index;
  let p; let g;
  try { ({ p } = parametresCadrage(cible)); g = geometrie(p); } finally { Object.assign(state, sauve); }
  const cd = s.cadrage || {};
  return h('article', { class: 'fiche-session' },
    h('header', { class: 'fiche-entete' },
      h('p', { class: 'fiche-sur' }, recue ? t('session_recue') : t('session_apercu')),
      h('h3', {}, s.titre || (cible ? cible.nom : s.cible)),
      cible ? h('p', { class: 'muted' }, [cible.nom, cible.noms_communs?.[0], t(`cible_type_${cible.type}`),
        cible.ascension_droite_h != null ? `RA ${formatRA(cible.ascension_droite_h, 0)} · Dec ${formatDec(cible.declinaison_deg, 0)}` : null].filter(Boolean).join(' · ')) : null,
      s.note ? h('p', { class: 'fiche-note' }, s.note) : null),
    h('div', { class: 'stats' },
      stat(t('session_quand'), `${s.date || '—'} ${s.heure || ''}`, s.lieu?.fuseau),
      s.lieu ? stat(t('session_ou'), s.lieu.nom || '—', `${n(s.lieu.lat, 2)}, ${n(s.lieu.lon, 2)} · Bortle ${s.lieu.bortle}`) : null,
      stat(t('champ'), `${n(g.l, 2)}° × ${n(g.h, 2)}°`, `${n(g.ech, 2)} ″/px · f/${n(g.N, 1)}`),
      stat(t('session_cadrage'), `${n(cd.rotation || 0, 0)}°`, (cd.cols || 1) * (cd.rows || 1) > 1 ? t('session_mosaique', { c: cd.cols, r: cd.rows, o: cd.recouvrement }) : t('session_un_champ')),
      stat(t('session_plan'), p.poseS < 1 ? `${p.nbPoses} × ${n(p.poseS * 1000, 1)} ms` : `${p.nbPoses} × ${n(p.poseS, 0)} s`,
        p.poseS < 1 ? `${posesEmpilees(p)} ${t('session_gardees')}` : `${n((p.nbPoses * p.poseS) / 3600, 1)} h · ${t(`sim_filtre_${p.filtre}`)}`)),
    h('h4', {}, t('session_materiel')),
    materiel.length || filtres.length
      ? h('ul', { class: 'checks' }, materiel.map(([k, e]) => h('li', {}, h('span', { class: 'muted' }, t(`role_${k}`)), h('span', {}, nomComplet(e)))),
        filtres.length ? h('li', {}, h('span', { class: 'muted' }, t('role_filtres')), h('span', {}, filtres.map(nomComplet).join(', '))) : null)
      : h('p', { class: 'muted' }, t('sim_appareil_generique')),
    Object.keys(cd.sim || {}).length ? h('p', { class: 'muted' }, t('session_modifs', { l: Object.entries(cd.sim).map(([k, v]) => `${t(`sim_${k}`)} = ${v}`).join(' · ') })) : null);
}

export function vueSession(main, params = new URLSearchParams()) {
  const d = params.get('d');
  if (d) {
    let s;
    try { s = decoderSession(d); } catch {
      remplir(main, h('h2', {}, t('session_titre')), h('p', { class: 'verdict non_recommande' }, t('session_invalide')));
      return;
    }
    remplir(main,
      h('h2', {}, t('session_titre')),
      h('p', { class: 'muted' }, t('session_intro_recue')),
      h('section', { class: 'panel' }, fiche(s, { recue: true }),
        h('div', { class: 'row actions-session' },
          h('button', { type: 'button', class: 'primary', onclick: () => { importerSession(s); toast(t('session_importee')); location.hash = '#/cadrage'; } }, icone('televerser'), t('session_importer')),
          h('button', { type: 'button', onclick: () => window.print() }, t('imprimer')))));
    return;
  }
  const opts = { titre: '', note: '', precisionLieu: 2 };
  const apercu = h('div', {});
  const lienEl = h('input', { type: 'text', readonly: true, class: 'lien-session', 'aria-label': t('session_lien'), onfocus: (ev) => ev.target.select() });
  const maj = () => {
    const s = creerSession(opts);
    lienEl.value = lienSession(s);
    remplir(apercu, fiche(s, { recue: false }));
  };
  const objs = configObjets();
  remplir(main,
    h('h2', {}, t('session_titre')),
    h('p', { class: 'muted' }, t('session_intro')),
    h('div', { class: 'layout-2' },
      h('form', { class: 'panel', onsubmit: (ev) => ev.preventDefault() },
        h('label', { class: 'field' }, h('span', {}, t('session_titre_champ')), h('input', { type: 'text', maxlength: 120, placeholder: t('session_titre_ph'), oninput: (ev) => { opts.titre = ev.target.value; maj(); } })),
        h('label', { class: 'field' }, h('span', {}, t('session_note')), h('textarea', { rows: 4, maxlength: 1000, placeholder: t('session_note_ph'), oninput: (ev) => { opts.note = ev.target.value; maj(); } })),
        h('label', { class: 'field' }, h('span', {}, t('session_precision')),
          h('select', { onchange: (ev) => { opts.precisionLieu = +ev.target.value; maj(); } },
            [[1, t('session_prec_10km')], [2, t('session_prec_1km')], [4, t('session_prec_exact')]].map(([v, l]) => h('option', { value: v, selected: v === 2 }, l)))),
        h('p', { class: 'muted' }, t('session_contenu'), ' ', !objs.camera ? t('session_sans_config') : ''),
        h('label', { class: 'field' }, h('span', {}, t('session_lien')), lienEl),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'primary', onclick: async () => {
            try { await navigator.clipboard.writeText(lienEl.value); toast(t('lien_copie')); } catch { lienEl.focus(); lienEl.select(); }
          } }, t('copier_lien')),
          navigator.share ? h('button', { type: 'button', onclick: () => navigator.share({ title: 'AstroMatériel', url: lienEl.value }).catch(() => {}) }, t('partager_app')) : null,
          h('a', { class: 'button', href: '#/cadrage' }, icone('cadre'), t('nav_cadrage')))),
      h('section', { class: 'panel' }, apercu)));
  maj();
}
