// Vue « Mon matériel » : inventaire (matériel possédé), équipements personnels saisis par l'utilisateur,
// import / export de toutes les données locales (configurations, sites, matériel).
import { t, libelleEnum, libelleSpec } from '../i18n.js';
import { h, remplir, toast, state, enregistrer, nomComplet, resumeEquipement, badgeStatut, ouvrirFiche, utiliserDansConfig,
  indexerEquipements, tousEquipements, estPossede, basculerPossede, dateLocaleISO, stockage, icone, configPropre } from './core.js';
import { sitePropre } from './lieu.js';

const BAIONNETTES = ['EF', 'EF-M', 'RF', 'F', 'Z', 'E', 'A', 'K', 'MFT', 'L', 'X'];
const CONNEXIONS = [...BAIONNETTES, 'M42', 'M48', 'M54', 'SCT', '2"', '1.25"'];

// Définition des formulaires : [clé (chemin dans specs), type, options]
const FORMULAIRES = {
  camera: [
    ['categorie', 'enum', { valeurs: ['astro_cmos', 'reflex', 'hybride', 'astro_ccd'] }],
    ['capteur.largeur_mm', 'nombre', { requis: true, min: 1, max: 60 }],
    ['capteur.hauteur_mm', 'nombre', { requis: true, min: 1, max: 60 }],
    ['pixel_um', 'nombre', { requis: true, min: 0.5, max: 30 }],
    ['couleur', 'bool', { defaut: true }],
    ['refroidie', 'bool', { defaut: false }],
    ['bruit_lecture_e', 'nombre', { min: 0, max: 30 }],
    ['capacite_puits_e', 'nombre', { min: 1000, max: 500000 }],
    ['connexion', 'enum', { valeurs: CONNEXIONS, defaut: 'M42' }],
    ['tirage_capteur_mm', 'nombre', { min: 0, max: 80 }],
    ['poids_g', 'nombre', { min: 1, max: 5000 }],
  ],
  telescope: [
    ['type_optique', 'enum', { valeurs: ['refracteur', 'newtonien', 'schmidt_cassegrain', 'ritchey_chretien', 'dall_kirkham', 'maksutov_cassegrain', 'rasa'] }],
    ['ouverture_mm', 'nombre', { requis: true, min: 20, max: 1000 }],
    ['focale_mm', 'nombre', { requis: true, min: 50, max: 10000 }],
    ['correction_champ', 'enum', { valeurs: ['aucune', 'integre', 'necessite_correcteur'] }],
    ['cercle_image_mm', 'nombre', { min: 5, max: 100 }],
    ['backfocus_mm', 'nombre', { min: 0, max: 300 }],
    ['obstruction_pct', 'nombre', { min: 0, max: 60 }],
    ['connexion_sortie', 'enum', { valeurs: CONNEXIONS, defaut: 'M48' }],
    ['poids_kg', 'nombre', { min: 0.1, max: 100 }],
  ],
  objectif: [
    ['focale_min_mm', 'nombre', { requis: true, min: 5, max: 2000 }],
    ['focale_max_mm', 'nombre', { requis: true, min: 5, max: 2000 }],
    ['ouverture_max', 'nombre', { requis: true, min: 0.95, max: 16 }],
    ['ouverture_max_tele', 'nombre', { min: 0.95, max: 32 }],
    ['couverture', 'enum', { valeurs: ['plein_format', 'aps-c', 'm43'] }],
    ['montures_disponibles', 'multi', { valeurs: BAIONNETTES }],
    ['poids_g', 'nombre', { min: 1, max: 10000 }],
    ['filetage_filtre_mm', 'nombre', { min: 20, max: 150 }],
  ],
  monture: [
    ['type_monture', 'enum', { valeurs: ['equatoriale', 'equatoriale_tracker', 'altaz'] }],
    ['charge_max_kg', 'nombre', { requis: true, min: 0.5, max: 200 }],
    ['suivi', 'bool', { defaut: true }],
    ['goto', 'bool', { defaut: true }],
    ['port_autoguidage', 'bool', { defaut: true }],
    ['erreur_periodique_arcsec', 'nombre', { min: 0, max: 200 }],
    ['periode_vis_s', 'nombre', { min: 10, max: 2000 }],
    ['poids_kg', 'nombre', { min: 0.1, max: 200 }],
  ],
};

const lire = (obj, chemin) => chemin.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function ecrire(obj, chemin, v) {
  const k = chemin.split('.');
  let o = obj;
  for (const x of k.slice(0, -1)) o = o[x] ??= {};
  o[k[k.length - 1]] = v;
}

/** Construit un équipement personnel complet (specs complétées avec des valeurs nulles pour les champs facultatifs). */
export function construireEquipement(type, marque, modele, specs, id = null) {
  const sp = structuredClone(specs);
  if (type === 'camera') {
    sp.capteur.nom = sp.capteur.nom || '—';
    sp.resolution_px = [Math.round((sp.capteur.largeur_mm * 1000) / sp.pixel_um), Math.round((sp.capteur.hauteur_mm * 1000) / sp.pixel_um)];
    const diag = Math.hypot(sp.capteur.largeur_mm, sp.capteur.hauteur_mm);
    sp.format = diag > 50 ? 'moyen_format' : diag > 40 ? 'plein_format' : diag > 25 ? 'aps-c' : diag > 19 ? 'm43' : 'petit';
    sp.courant_obscurite_e_s ??= null;
    sp.adc_bits ??= null;
  }
  if (type === 'telescope') {
    sp.rapport_f = Math.round((sp.focale_mm / sp.ouverture_mm) * 10) / 10;
    sp.course_mise_au_point_mm ??= null;
    sp.longueur_mm ??= null;
  }
  if (type === 'objectif' && sp.focale_max_mm < sp.focale_min_mm) [sp.focale_min_mm, sp.focale_max_mm] = [sp.focale_max_mm, sp.focale_min_mm];
  if (type === 'monture') {
    sp.charge_max_sans_contrepoids_kg ??= null;
    sp.alimentation ??= null;
  }
  return {
    id: id || `perso-${type}-${Date.now().toString(36)}`, type, marque: marque || t('perso'), modele: modele || '—', annee: null, gamme_prix: 'moyen',
    specs: sp, liens: {}, source_donnees: { statut: 'utilisateur', reference: t('saisi_par_vous'), note: null }, date_verification: dateLocaleISO(),
  };
}

/**
 * Équipement personnel venant de l'extérieur (sauvegarde importée, lien de session) : reconstruit champ par champ
 * d'après le formulaire de son type. Renvoie null si l'identifiant, le type ou un champ obligatoire est invalide.
 */
export function equipementPersoValide(e) {
  if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !/^perso-[\w-]{1,60}$/.test(e.id)) return null;
  const def = Object.hasOwn(FORMULAIRES, e.type) ? FORMULAIRES[e.type] : null;
  if (!def || !e.specs || typeof e.specs !== 'object') return null;
  const specs = {};
  for (const [cle, genre, o] of def) {
    const v = lire(e.specs, cle);
    if (genre === 'nombre') {
      const ok = typeof v === 'number' && Number.isFinite(v) && v >= (o.min ?? -Infinity) && v <= (o.max ?? Infinity);
      if (!ok && o.requis) return null;
      ecrire(specs, cle, ok ? v : null);
    } else if (genre === 'bool') ecrire(specs, cle, typeof v === 'boolean' ? v : Boolean(o.defaut));
    else if (genre === 'enum') ecrire(specs, cle, o.valeurs.includes(v) ? v : (o.defaut ?? o.valeurs[0]));
    else ecrire(specs, cle, Array.isArray(v) ? o.valeurs.filter((x) => v.includes(x)) : []);
  }
  const texte = (v, defaut, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : defaut);
  return construireEquipement(e.type, texte(e.marque, t('perso'), 60), texte(e.modele, '—', 80), specs, e.id);
}

/** Export de toutes les données locales de l'utilisateur. */
export function exporterDonnees() {
  return {
    format: 'astromateriel-sauvegarde', version: 1, date: new Date().toISOString(),
    config: state.config, configs: state.configsSauvees, lieu: state.lieu, sites: state.sites,
    materielPerso: state.materielPerso, possedes: state.possedes,
  };
}

/** Import (fusion) : retourne le nombre d'éléments ajoutés par catégorie. */
export function importerDonnees(json) {
  if (!json || json.format !== 'astromateriel-sauvegarde') throw new Error(t('import_format'));
  const ajoutes = { configs: 0, sites: 0, materiel: 0, possedes: 0 };
  const liste = (v) => (Array.isArray(v) ? v : []);
  for (const c of liste(json.configs)) {
    if (c && typeof c.nom === 'string' && c.nom.trim() && c.config && typeof c.config === 'object' && !state.configsSauvees.some((x) => x.nom === c.nom)) {
      state.configsSauvees.push({ nom: c.nom.slice(0, 80), config: configPropre(c.config) }); ajoutes.configs++;
    }
  }
  for (const s of liste(json.sites)) {
    const site = sitePropre(s);
    if (site && !state.sites.some((x) => x.id === site.id)) { state.sites.push(site); ajoutes.sites++; }
  }
  for (const brut of liste(json.materielPerso)) {
    const e = equipementPersoValide(brut);
    if (e && !state.materielPerso.some((x) => x.id === e.id)) { state.materielPerso.push(e); ajoutes.materiel++; }
  }
  for (const id of liste(json.possedes)) {
    if (typeof id === 'string' && id.length <= 120 && !state.possedes.includes(id)) { state.possedes.push(id); ajoutes.possedes++; }
  }
  indexerEquipements();
  enregistrer();
  return ajoutes;
}

function formulaire(type, existant, surFin) {
  const def = FORMULAIRES[type];
  const marque = h('input', { type: 'text', required: true, value: existant ? existant.marque : '', maxlength: 60 });
  const modele = h('input', { type: 'text', required: true, value: existant ? existant.modele : '', maxlength: 80 });
  const champs = def.map(([cle, genre, o]) => {
    const v = existant ? lire(existant.specs, cle) : o.defaut;
    const label = h('span', {}, `${libelleSpec(cle)}${o.requis ? ' *' : ''}`);
    let el;
    if (genre === 'nombre') el = h('input', { type: 'number', step: 'any', min: o.min, max: o.max, required: o.requis || null, value: v ?? '', inputmode: 'decimal', name: cle });
    else if (genre === 'bool') el = h('input', { type: 'checkbox', checked: Boolean(v), name: cle });
    else if (genre === 'enum') el = h('select', { name: cle }, o.valeurs.map((x) => h('option', { value: x, selected: (v ?? o.valeurs[0]) === x }, libelleEnum(x))));
    else el = h('div', { class: 'filtres-list', 'data-multi': cle }, o.valeurs.map((x) => h('label', {}, h('input', { type: 'checkbox', value: x, checked: (v || []).includes(x) }), ` ${x}`)));
    return h('label', { class: genre === 'bool' ? 'check' : 'field' }, genre === 'bool' ? [el, ' ', label] : [label, el]);
  });
  const form = h('form', { class: 'panel materiel-form' },
    h('h2', {}, `${existant ? t('modifier') : t('ajouter')} : ${t(`type_${type}`)}`),
    h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, `${t('marque')} *`), marque), h('label', { class: 'field' }, h('span', {}, `${t('modele')} *`), modele)),
    h('div', { class: 'grid-form' }, champs),
    h('p', { class: 'muted' }, t('perso_aide')),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, t('enregistrer')), h('button', { type: 'button', onclick: () => surFin(null) }, t('annuler'))));
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    const specs = {};
    for (const [cle, genre, o] of def) {
      let v;
      if (genre === 'nombre') { const x = parseFloat(form.querySelector(`[name="${cle}"]`).value); v = Number.isFinite(x) ? x : null; }
      else if (genre === 'bool') v = form.querySelector(`[name="${cle}"]`).checked;
      else if (genre === 'enum') v = form.querySelector(`[name="${cle}"]`).value;
      else v = [...form.querySelectorAll(`[data-multi="${cle}"] input:checked`)].map((x) => x.value);
      if (o.requis && v === null) return;
      ecrire(specs, cle, v);
    }
    if (type === 'objectif' && !specs.montures_disponibles.length) { toast(t('perso_monture_requise')); return; }
    surFin(construireEquipement(type, marque.value.trim(), modele.value.trim(), specs, existant ? existant.id : null));
  });
  return form;
}

export function vueMateriel(main) {
  const zoneForm = h('div');
  const rendreListe = () => {
    const possedes = tousEquipements().filter((e) => estPossede(e.id));
    const ligne = (e) => h('li', {},
      h('div', {}, h('strong', {}, nomComplet(e)), ' ', badgeStatut(e), h('div', { class: 'muted' }, `${t(`type_${e.type}`)} · ${resumeEquipement(e)}`)),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => ouvrirFiche(e) }, t('fiche')),
        h('button', { type: 'button', onclick: () => utiliserDansConfig(e) }, t('utiliser')),
        e.id.startsWith('perso-') ? [
          h('button', { type: 'button', onclick: () => ouvrirFormulaire(e.type, e) }, t('modifier')),
          h('button', { type: 'button', onclick: () => {
            if (!confirm(t('confirmer_suppression', { nom: nomComplet(e) }))) return;
            state.materielPerso = state.materielPerso.filter((x) => x.id !== e.id);
            indexerEquipements(); enregistrer(); rendreListe();
          } }, t('supprimer'))]
          : h('button', { type: 'button', onclick: () => { basculerPossede(e.id); rendreListe(); } }, t('retirer_inventaire'))));
    remplir(liste, possedes.length ? h('ul', { class: 'checks inventaire' }, possedes.sort((a, b) => a.type.localeCompare(b.type)).map(ligne))
      : h('p', { class: 'muted' }, t('inventaire_vide'), ' ', h('a', { href: '#/catalogue' }, t('nav_catalogue'))));
  };
  const ouvrirFormulaire = (type, existant = null) => {
    remplir(zoneForm, formulaire(type, existant, (e) => {
      remplir(zoneForm);
      if (!e) return;
      const i = state.materielPerso.findIndex((x) => x.id === e.id);
      if (i >= 0) state.materielPerso[i] = e; else state.materielPerso.push(e);
      indexerEquipements(); enregistrer(); rendreListe();
      toast(t('materiel_enregistre', { nom: nomComplet(e) }));
    }));
    zoneForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const liste = h('div');

  const exporter = () => {
    const blob = new Blob([JSON.stringify(exporterDonnees(), null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `astromateriel-${dateLocaleISO()}.json` });
    document.body.append(a); a.click(); a.remove();
  };
  const fichier = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    try {
      const r = importerDonnees(JSON.parse(await f.text()));
      toast(t('import_ok', r));
      vueMateriel(main);
    } catch (err) {
      toast(`${t('import_erreur')} ${err.message || err}`);
    }
    ev.target.value = '';
  } });

  remplir(main,
    h('h1', {}, t('materiel_titre')),
    h('p', { class: 'muted' }, t('materiel_intro')),
    h('div', { class: 'layout-2' },
      h('section', { class: 'panel' }, h('h2', {}, t('inventaire')), liste),
      h('div', {},
        h('section', { class: 'panel' }, h('h2', {}, t('ajouter_perso')),
          h('p', { class: 'muted' }, t('ajouter_perso_aide')),
          h('div', { class: 'row' }, Object.keys(FORMULAIRES).map((ty) => h('button', { type: 'button', onclick: () => ouvrirFormulaire(ty) }, `+ ${t(`type_${ty}`)}`)))),
        zoneForm,
        h('section', { class: 'panel' }, h('h2', {}, t('sauvegarde')),
          h('p', { class: 'muted' }, t('sauvegarde_aide', { c: state.configsSauvees.length, s: state.sites.length, m: state.materielPerso.length, p: state.possedes.length })),
          h('div', { class: 'row' },
            h('button', { type: 'button', class: 'primary', onclick: exporter }, icone('telecharger'), t('exporter')),
            h('button', { type: 'button', onclick: () => fichier.click() }, icone('televerser'), t('importer')), fichier),
          h('details', {}, h('summary', {}, t('effacer_tout')),
            h('p', { class: 'muted' }, t('effacer_aide')),
            h('button', { type: 'button', onclick: () => {
              if (!confirm(t('effacer_confirmer'))) return;
              Object.keys(localStorage).filter((k) => k.startsWith('astromateriel.')).forEach((k) => localStorage.removeItem(k));
              stockage.ecrire('theme', document.documentElement.dataset.theme);
              location.reload();
            } }, t('effacer_tout'))))),
    ),
  );
  rendreListe();
}
