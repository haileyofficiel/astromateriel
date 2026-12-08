// Vérifications de compatibilité d'une configuration (constructeur, §5.2 du cahier des charges).
// Fonctions pures : elles reçoivent les objets équipement (pas des identifiants).
import { diagonale, echantillonnage, ouvertureObjectif } from './optics.js';

/** Tirage mécanique (mm) des montures d'appareils photo à baïonnette. */
export const TIRAGES_BAIONNETTE = { EF: 44.0, 'EF-M': 18.0, F: 46.5, E: 18.0, A: 44.5, K: 45.46, Z: 16.0, RF: 20.0, MFT: 19.25, L: 20.0, X: 17.7 };

/** Pas de vis « astro » (filetages) ; T2 = M42×0,75. */
const FILETAGES = ['M42', 'M48', 'M54', 'SCT', '2"', '1.25"'];

/**
 * Adaptateurs courants entre filetages (sortie optique → entrée suivante) avec leur
 * longueur optique typique (mm). Liste volontairement courte et documentée.
 */
export const ADAPTATEURS_FILETAGE = [
  { de: 'M48', vers: 'M42', longueur: 0, nom: 'Réduction M48 → M42 (T2)' },
  { de: 'M54', vers: 'M48', longueur: 0, nom: 'Réduction M54 → M48' },
  { de: 'M54', vers: 'M42', longueur: 0, nom: 'Réduction M54 → M42 (T2)' },
  { de: 'SCT', vers: 'M42', longueur: 0, nom: 'Adaptateur SCT → T2' },
  { de: 'SCT', vers: 'M48', longueur: 0, nom: 'Adaptateur SCT → M48' },
  { de: '2"', vers: 'M42', longueur: 0, nom: 'Coulant 2" → T2' },
  { de: '2"', vers: 'M48', longueur: 0, nom: 'Coulant 2" → M48' },
  { de: '1.25"', vers: 'M42', longueur: 0, nom: 'Coulant 1,25" → T2' },
  { de: 'M42', vers: '1.25"', longueur: 0, nom: 'Coulant 1,25" (nez de caméra)' },
];

/** Diamètre du cercle image typique selon la couverture déclarée d'un objectif photo. */
export const COUVERTURE_OBJECTIF_MM = { plein_format: 43.3, 'aps-c': 28.4, m43: 21.6 };

/** Diamètre du passage utile d'un filetage : au-delà, vignetage probable. */
export const PASSAGE_UTILE_MM = { 'M42': 36, '1.25"': 27, 'M48': 44, '2"': 46, 'SCT': 38, 'M54': 50 };

/** Diagonale (mm) au-delà de laquelle un champ non corrigé déforme visiblement les étoiles en bord. */
export const DIAGONALE_CHAMP_NON_CORRIGE_MM = 22;

/** Marge recommandée : charge photo ≤ 50 % de la charge maximale annoncée. */
export const MARGE_CHARGE = 0.5;

/** Rapport maximal recommandé entre échantillonnage du guidage et de l'imagerie (règle empirique). */
export const RAPPORT_GUIDAGE_MAX = 5;

/** Optique principale effective : focale, ouverture, rapport f/, cercle image, sortie mécanique. */
export function optiqueEffective(config) {
  const { optique, reducteur } = config;
  if (!optique) return null;
  if (optique.type === 'objectif') {
    const s = optique.specs;
    const F = config.focaleZoom && config.focaleZoom >= s.focale_min_mm && config.focaleZoom <= s.focale_max_mm
      ? config.focaleZoom : s.focale_max_mm;
    const Nmin = ouvertureObjectif(s, F);
    const N = config.ouvertureObjectif && config.ouvertureObjectif >= Nmin ? config.ouvertureObjectif : Nmin;
    return {
      focale: F, ouverture: F / N, N, obstructionPct: 0,
      cercleImage: COUVERTURE_OBJECTIF_MM[s.couverture] ?? null,
      sortie: null, backfocus: null, nature: 'objectif',
    };
  }
  const s = optique.specs;
  const facteur = reducteur ? reducteur.specs.facteur : 1;
  const F = s.focale_mm * facteur;
  return {
    focale: F,
    ouverture: s.ouverture_mm,
    N: F / s.ouverture_mm,
    obstructionPct: s.obstruction_pct || 0,
    cercleImage: reducteur ? reducteur.specs.cercle_image_mm : s.cercle_image_mm,
    sortie: reducteur ? reducteur.specs.connexion_sortie : s.connexion_sortie,
    backfocus: reducteur ? reducteur.specs.backfocus_mm : s.backfocus_mm,
    corrige: Boolean(reducteur) || s.correction_champ === 'integre',
    nature: 'telescope',
  };
}

const enGrammes = (kg) => (kg == null ? null : kg * 1000);

/** Masse (kg) de la charge utile portée par la monture ; `inconnus` liste les éléments dont le poids manque. */
export function chargeUtileKg(config) {
  let g = 0;
  const parts = [];
  const inconnus = [];
  // Un poids absent de la fiche (null) n'est pas un poids nul : l'élément est signalé comme non compté.
  const add = (label, grams) => { if (grams) { g += grams; parts.push({ label, kg: grams / 1000 }); } else if (grams == null || Number.isNaN(grams)) inconnus.push(label); };
  if (config.camera) add(config.camera.modele, config.camera.specs.poids_g);
  if (config.optique) add(config.optique.modele, config.optique.type === 'objectif' ? config.optique.specs.poids_g : enGrammes(config.optique.specs.poids_kg));
  if (config.reducteur) add(config.reducteur.modele, config.reducteur.specs.poids_g);
  if (config.guidage) add(config.guidage.modele, config.guidage.specs.poids_g);
  if (config.cameraGuidage) add(config.cameraGuidage.modele, config.cameraGuidage.specs.poids_g);
  if (config.tete && config.monture && config.monture.specs.type_monture === 'equatoriale_tracker' && config.tete.specs.type_tete === 'photo_rotule') {
    add(config.tete.modele, enGrammes(config.tete.specs.poids_kg));
  }
  return { kg: g / 1000, detail: parts, inconnus };
}

/**
 * Chemin mécanique entre une sortie de filetage et l'entrée de la caméra.
 * Retourne { ok, adaptateurs:[noms], tirageMin (mm) } ou { ok:false }.
 */
export function cheminConnexion(sortie, camera) {
  const entree = camera.specs.connexion;
  const tirageCam = camera.specs.tirage_capteur_mm;
  if (TIRAGES_BAIONNETTE[entree] !== undefined) {
    // Appareil photo : bague T (M42 ou M48 → baïonnette) qui ramène le capteur à 55 mm du filetage.
    const direct = sortie === 'M48' || sortie === 'M42';
    const via = direct ? null : ADAPTATEURS_FILETAGE.find((a) => a.de === sortie && (a.vers === 'M48' || a.vers === 'M42'));
    if (!direct && !via) return { ok: false };
    // La bague T se visse sur le filetage réellement présenté : celui de la sortie, ou celui de l'adaptateur.
    const filetageBague = direct ? sortie : via.vers;
    return { ok: true, adaptateurs: [...(via ? [via.nom] : []), `Bague T ${filetageBague} → ${entree}`], tirageMin: 55 };
  }
  if (sortie === entree) return { ok: true, adaptateurs: [], tirageMin: tirageCam ?? 0 };
  const direct = ADAPTATEURS_FILETAGE.find((a) => a.de === sortie && a.vers === entree);
  if (direct) return { ok: true, adaptateurs: [direct.nom], tirageMin: (tirageCam ?? 0) + direct.longueur };
  // Caméra à filetage plus grand que la sortie (ex. M54 sur M48) : adaptateur d'agrandissement.
  if (FILETAGES.includes(sortie) && FILETAGES.includes(entree)) {
    return { ok: true, adaptateurs: [`Adaptateur ${sortie} → ${entree}`], tirageMin: tirageCam ?? 0 };
  }
  return { ok: false };
}

/** Écart de tirage en deçà duquel aucune bague sans lentille n'est réalisable (Nikon F → Pentax K : 1,04 mm, n'existe pas ; Pentax K → Canon EF : 1,46 mm, existe). */
const EPAISSEUR_BAGUE_MIN_MM = 1.2;

/** Connexion objectif photo → boîtier : identique, ou bague d'adaptation si le tirage du boîtier est plus court. */
export function connexionObjectif(objectif, camera) {
  const montures = objectif.specs.montures_disponibles;
  const entree = camera.specs.connexion;
  if (montures.includes(entree)) return { ok: true, monture: entree, adaptateurs: [] };
  const tirageCam = TIRAGES_BAIONNETTE[entree] ?? camera.specs.tirage_capteur_mm;
  const candidates = montures
    .filter((m) => TIRAGES_BAIONNETTE[m] !== undefined && tirageCam !== null && TIRAGES_BAIONNETTE[m] - tirageCam >= EPAISSEUR_BAGUE_MIN_MM)
    .sort((a, b) => TIRAGES_BAIONNETTE[b] - TIRAGES_BAIONNETTE[a]);
  if (candidates.length) {
    const m = candidates[0];
    return { ok: true, monture: m, adaptateurs: [`Bague d'adaptation ${m} → ${entree} (${(TIRAGES_BAIONNETTE[m] - tirageCam).toFixed(1)} mm)`] };
  }
  return { ok: false, montures, entree };
}

/**
 * Vérifie une configuration et retourne une liste de constats
 * { niveau: 'erreur'|'avertissement'|'info'|'ok', code, params }.
 */
export function verifierConfiguration(config) {
  const out = [];
  const push = (niveau, code, params = {}) => out.push({ niveau, code, params });
  const { camera, optique, reducteur, monture, trepied, tete, guidage, cameraGuidage, filtres = [] } = config;
  const opt = optiqueEffective(config);

  // 1. Connexion mécanique (filetage, baïonnette)
  if (camera && optique) {
    if (optique.type === 'objectif') {
      const c = connexionObjectif(optique, camera);
      if (!c.ok) push('erreur', 'monture_objectif_incompatible', { montures: c.montures.join(', '), entree: c.entree });
      else if (c.adaptateurs.length) push('info', 'adaptateurs_requis', { liste: c.adaptateurs.join(' + ') });
      else push('ok', 'monture_objectif_ok', { monture: c.monture });
    } else {
      const c = cheminConnexion(opt.sortie, camera);
      if (!c.ok) push('erreur', 'filetage_incompatible', { sortie: opt.sortie, entree: camera.specs.connexion });
      else {
        if (c.adaptateurs.length) push('info', 'adaptateurs_requis', { liste: c.adaptateurs.join(' + ') });
        else push('ok', 'filetage_ok', { filetage: opt.sortie });
        // 4. Tirage (backfocus) exigé par le réducteur/correcteur ou le télescope
        if (opt.backfocus) {
          const oag = guidage && guidage.specs.type_guidage === 'diviseur_hors_axe' ? guidage.specs.epaisseur_optique_mm || 0 : 0;
          const minimum = c.tirageMin + oag;
          const ecart = opt.backfocus - minimum;
          if (ecart < -1) push('erreur', 'tirage_insuffisant', { requis: opt.backfocus, minimum: round1(minimum), source: reducteur ? reducteur.modele : optique.modele });
          else if (ecart > 0.5) push('info', 'entretoises', { mm: round1(ecart), requis: opt.backfocus });
          else push('ok', 'tirage_ok', { requis: opt.backfocus });
        }
      }
      const passage = PASSAGE_UTILE_MM[opt.sortie];
      const diag = diagonale(camera.specs.capteur.largeur_mm, camera.specs.capteur.hauteur_mm);
      if (passage && diag > passage) push('avertissement', 'vignetage_filetage', { filetage: opt.sortie, passage, diag: round1(diag) });
    }
  }

  // Réducteur : compatibilité avec le télescope
  if (reducteur) {
    if (!optique || optique.type !== 'telescope') push('erreur', 'reducteur_sans_telescope');
    else if (!reducteur.specs.telescopes_compatibles.includes(optique.id)) push('erreur', 'reducteur_incompatible', { reducteur: reducteur.modele, telescope: optique.modele });
  }

  // 2. Cercle image vs diagonale du capteur
  if (camera && opt) {
    const diag = diagonale(camera.specs.capteur.largeur_mm, camera.specs.capteur.hauteur_mm);
    if (opt.cercleImage) {
      if (opt.cercleImage < diag - 0.5) push('erreur', 'cercle_image_insuffisant', { cercle: opt.cercleImage, diag: round1(diag) });
      else push('ok', 'cercle_image_ok', { cercle: opt.cercleImage, diag: round1(diag) });
    } else if (opt.nature === 'telescope' && !opt.corrige && diag > DIAGONALE_CHAMP_NON_CORRIGE_MM) {
      push('avertissement', 'champ_non_corrige', { diag: round1(diag), seuil: DIAGONALE_CHAMP_NON_CORRIGE_MM });
    }
  }

  // 3. Charge utile vs capacité de la monture et du trépied
  const charge = chargeUtileKg(config);
  if (monture) {
    const cap = monture.specs.charge_max_kg;
    const ratio = charge.kg / cap;
    const params = { charge: round1(charge.kg), capacite: cap, pct: Math.round(ratio * 100), recommande: round1(cap * MARGE_CHARGE) };
    if (ratio > 1) push('erreur', 'charge_depassee', params);
    else if (ratio > MARGE_CHARGE) push('avertissement', 'charge_marge', params);
    else if (charge.inconnus.length) push('avertissement', 'charge_incomplete', { ...params, elements: charge.inconnus.join(', ') });
    else push('ok', 'charge_ok', params);
    if (monture.specs.type_monture === 'equatoriale_tracker' && !(tete && tete.specs.type_tete === 'equatoriale')) {
      push('avertissement', 'base_equatoriale_requise');
    }
    if (monture.specs.type_monture === 'altaz') push('info', 'rotation_champ_altaz');
  }
  if (trepied) {
    const total = charge.kg + (monture ? monture.specs.poids_kg : 0) + (tete ? tete.specs.poids_kg : 0);
    if (total > trepied.specs.charge_max_kg) push('erreur', 'trepied_surcharge', { total: round1(total), capacite: trepied.specs.charge_max_kg });
    else if (!charge.inconnus.length) push('ok', 'trepied_ok', { total: round1(total), capacite: trepied.specs.charge_max_kg });
  }
  if (tete && tete.specs.charge_max_kg && charge.kg > tete.specs.charge_max_kg) {
    push('erreur', 'tete_surcharge', { charge: round1(charge.kg), capacite: tete.specs.charge_max_kg });
  }

  // Guidage : échantillonnage relatif
  if (guidage) {
    if (monture && !monture.specs.port_autoguidage) push('avertissement', 'monture_sans_autoguidage');
    if (guidage.specs.type_guidage === 'lunette_guide' && cameraGuidage && camera && opt) {
      const eGuide = echantillonnage(cameraGuidage.specs.pixel_um, guidage.specs.focale_mm);
      const eImg = echantillonnage(camera.specs.pixel_um, opt.focale);
      const r = eGuide / eImg;
      if (r > RAPPORT_GUIDAGE_MAX) push('avertissement', 'guidage_trop_court', { rapport: round1(r), max: RAPPORT_GUIDAGE_MAX });
      else push('ok', 'guidage_ok', { rapport: round1(r) });
    }
    if (!cameraGuidage) push('info', 'camera_guidage_manquante');
  }

  // Filtres
  for (const f of filtres) {
    if (f.specs.type_filtre === 'solaire') push('info', 'filtre_solaire', { filtre: f.modele });
    if (optique && optique.type === 'objectif' && f.specs.formats && !f.specs.formats.includes('clip') && optique.specs.filetage_filtre_mm === 0 && f.specs.type_filtre !== 'solaire') {
      push('avertissement', 'filtre_objectif_sans_filetage', { filtre: f.modele });
    }
    if (f.specs.epaisseur_mm && optique && optique.type === 'telescope' && f.specs.type_filtre !== 'solaire') {
      push('info', 'filtre_decalage_map', { filtre: f.modele, mm: round1(f.specs.epaisseur_mm / 3) });
    }
  }
  return out;
}

function round1(x) {
  return Math.round(x * 10) / 10;
}
