// Vérification de faisabilité d'une cible (§5.3 du cahier des charges).
// Entrée : configuration (objets équipement), cible, lieu, date UTC, options.
// Sortie : verdict + liste de critères chiffrés, chacun avec sa formule et ses hypothèses.
// Le module ne produit pas de texte : l'interface traduit les codes (js/i18n.js).
import * as O from './optics.js';
import * as S from './astro.js';
import { optiqueEffective } from './compat.js';
import { fenetreObservation } from './planning.js';
import { estimerExposition, PUITS_SUPPOSE_E } from './exposure.js';
import { hauteurHorizon } from './geo.js';

const PANNEAUX_MAX_CONSEIL = 36;  // au-delà, une mosaïque n'est plus un conseil réaliste
const FOCALE_MAX_CONSEIL = 4000;  // focale la plus longue qu'on ose conseiller (mm)

export const OPTIONS_DEFAUT = {
  poseS: 120,           // pose unitaire souhaitée
  seeing: 3.0,          // turbulence (FWHM, ″)
  bortle: 5,            // pollution lumineuse
  guidageActif: null,   // null = déduit de la configuration
  epArcsec: 25,         // erreur périodique supposée si non documentée (± ″)
  periodeS: 600,        // période de la vis sans fin supposée si non documentée (s)
  rmsGuidage: 1.0,      // erreur de guidage RMS supposée (″)
  snrCible: 5,          // RSB visé pour l'estimation d'intégration
};

/** Seuils utilisés par les critères (exportés pour l'affichage et les tests). */
export const SEUILS = {
  altitudeOk: 30, altitudeMin: 20,
  traineeOk: 1, traineeMax: 2,
  luneSeparation: 30, luneSeparationPleine: 60,
  soleilNuit: -18, soleilNautique: -12, soleilCivil: -6,
  margeMagnitude: 1,
  bsOk: 3, bsMax: 5.5, gainBandeEtroite: 2,
  cadrageMax: 0.9, cadrageMin: 0.1, remplissageCible: 0.5,
  disquePlanetaireMinPx: 30,
  fenetreOk: 2,
};

const TYPES_ETENDUS = ['galaxie', 'nebuleuse', 'amas_ouvert', 'amas_globulaire'];
const TYPES_BRILLANTS = ['lune', 'planete', 'soleil'];

/** Mode de suivi déduit de la configuration. */
export function modeSuivi(config, guidageActif) {
  const m = config.monture;
  if (!m || m.specs.suivi === false) return 'fixe';
  const guide = guidageActif ?? Boolean(config.guidage);
  if (guide && m.specs.port_autoguidage !== false && m.specs.type_monture !== 'altaz') return 'guide';
  if (m.specs.type_monture === 'altaz') return 'altaz';
  return 'suivi';
}

export function evaluerFaisabilite({ config, cible, lieu, date, options = {}, nuit = null }) {
  const o = { ...OPTIONS_DEFAUT };
  for (const [k, v] of Object.entries(options)) if (v !== undefined) o[k] = v; // une option absente ne remplace pas le défaut
  o.bortle = Math.min(9, Math.max(1, Math.round(+o.bortle) || OPTIONS_DEFAUT.bortle));
  if (!(o.poseS > 0)) o.poseS = OPTIONS_DEFAUT.poseS;
  if (!(o.seeing > 0)) o.seeing = OPTIONS_DEFAUT.seeing;
  const sqm = o.sqm ?? O.BORTLE_SQM[o.bortle];
  const criteres = [];
  const add = (c) => { criteres.push(c); return c; };
  const opt = optiqueEffective(config);
  const cam = config.camera;
  const filtres = config.filtres || [];
  const typeCible = cible.corps ? S.CORPS[cible.corps].type : cible.type;
  const brillant = TYPES_BRILLANTS.includes(typeCible);
  const etendu = TYPES_ETENDUS.includes(typeCible);
  const bandeEtroite = filtres.some((f) => ['bande_etroite', 'dual_band'].includes(f.specs.type_filtre));

  // Propriétés de la cible à la date (corps du Système solaire calculés)
  let magnitude = cible.magnitude ?? null;
  let taille = cible.taille_apparente_arcmin ?? null;
  if (cible.corps) {
    const p = S.proprietesCorps(cible, date, lieu);
    magnitude = p.magnitude;
    taille = p.taille_apparente_arcmin;
  }
  const pos = S.altAz(cible, date, lieu);
  const dec = pos.dec;

  // Sécurité : Soleil sans filtre solaire pleine ouverture → bloquant, avant tout le reste.
  if (typeCible === 'soleil') {
    const ok = filtres.some((f) => f.specs.securite_solaire);
    add({ id: 'securite_solaire', statut: ok ? 'ok' : 'bloquant', valeurs: { ok }, formule: null,
      suggestion: ok ? null : { code: 'ajouter_filtre_solaire' } });
  }

  // 1. Champ et échantillonnage
  let ech = null;
  let fov = null;
  if (opt && cam) {
    const { largeur_mm: w, hauteur_mm: h } = cam.specs.capteur;
    ech = O.echantillonnage(cam.specs.pixel_um, opt.focale);
    fov = { l: O.fovDeg(w, opt.focale), h: O.fovDeg(h, opt.focale), d: O.fovDeg(O.diagonale(w, h), opt.focale) };
    add({ id: 'champ', statut: 'info', valeurs: { fovL: fov.l, fovH: fov.h, fovD: fov.d, focale: opt.focale, capteurL: w, capteurH: h },
      formule: O.FORMULES.fov });

    if (typeCible === 'planete') {
      const nOpt = [3.5 * cam.specs.pixel_um, 5 * cam.specs.pixel_um];
      const diamPx = (taille[0] * 60) / ech;
      const statut = diamPx >= SEUILS.disquePlanetaireMinPx ? 'ok' : 'limite';
      const barlow = Math.max(1, (nOpt[1] / opt.N));
      add({ id: 'echantillonnage_planetaire', statut, valeurs: { ech, diamPx, N: opt.N, nOptMin: nOpt[0], nOptMax: nOpt[1], diamArcsec: taille[0] * 60 },
        formule: `${O.FORMULES.echantillonnage} ; ${O.FORMULES.echantillonnagePlanetaire}`,
        suggestion: statut === 'ok' ? null : { code: 'barlow', params: { facteur: Math.round(barlow * 10) / 10, N: Math.round(nOpt[1] * 10) / 10 } } });
    } else {
      const min = o.seeing / 3;
      const max = o.seeing / 1.5;
      let statut = 'ok';
      let etat = 'adapte';
      let suggestion = null;
      if (ech < min) { statut = 'limite'; etat = 'sur'; suggestion = { code: 'binning_ou_reducteur', params: { bin: Math.ceil(min / ech) } }; }
      else if (ech > max) { etat = 'sous'; }
      add({ id: 'echantillonnage', statut, valeurs: { ech, min, max, seeing: o.seeing, etat, pixel: cam.specs.pixel_um, focale: opt.focale },
        formule: O.FORMULES.echantillonnage, hypotheses: [{ code: 'seeing', params: { seeing: o.seeing } }], suggestion });
    }

    // Cadrage : la cible tient-elle dans le champ ?
    if (taille && taille[0] && typeCible !== 'planete' && typeCible !== 'etoile') {
      const a = taille[0] / 60;
      const b = (taille[1] || taille[0]) / 60;
      const remplissage = Math.max(a / fov.l, b / fov.h);
      let statut = 'ok';
      let suggestion = null;
      if (remplissage > SEUILS.cadrageMax) {
        statut = 'limite';
        const panneaux = Math.ceil(a / (fov.l * 0.8)) * Math.ceil(b / (fov.h * 0.8));
        const focaleConseil = opt.focale * SEUILS.cadrageMax / remplissage;
        // Au-delà d'une mosaïque raisonnable, on ne chiffre plus les panneaux : la cible réclame une tout autre focale.
        suggestion = panneaux > PANNEAUX_MAX_CONSEIL
          ? { code: 'cible_tres_etendue', params: { focale: Math.max(5, focaleConseil < 100 ? Math.round(focaleConseil) : Math.round(focaleConseil / 10) * 10) } }
          : { code: 'mosaique_ou_focale_courte', params: { panneaux, focale: Math.max(10, Math.round(focaleConseil / 10) * 10) } };
      } else if (remplissage < SEUILS.cadrageMin && etendu) {
        statut = 'limite';
        const focaleConseil = Math.round(opt.focale * SEUILS.remplissageCible / remplissage / 50) * 50;
        suggestion = focaleConseil > FOCALE_MAX_CONSEIL ? { code: 'cible_tres_petite', params: { focale: FOCALE_MAX_CONSEIL } } : { code: 'focale_plus_longue', params: { focale: focaleConseil } };
      }
      add({ id: 'cadrage', statut, valeurs: { tailleA: taille[0], tailleB: taille[1] || taille[0], remplissage, fovL: fov.l, fovH: fov.h }, formule: null, suggestion });
    }
  }

  // 2. Visibilité
  const vis = S.visibilite(cible, date, lieu);
  // Fenêtre d'observation de la nuit (si la nuit a été préparée par l'appelant)
  const fenetre = nuit ? fenetreObservation(cible, nuit, { horizon: lieu.horizon, altitudeMin: SEUILS.altitudeOk, bandeEtroite }) : null;
  // Conseil quand la cible est trop basse : attendre la culmination n'a de sens que si elle a lieu de nuit.
  const conseilHauteur = () => {
    const params = { culmination: vis.culmination, altitude: vis.altitudeCulmination };
    if (brillant || !vis.culmination || S.soleil(vis.culmination, lieu).alt <= SEUILS.soleilNautique) return { code: 'attendre_culmination', params };
    if (fenetre && fenetre.meilleurInstant) return { code: 'meilleur_moment_nuit', params: { instant: fenetre.meilleurInstant, altitude: fenetre.altMax } };
    return { code: 'culmination_de_jour', params };
  };
  {
    let statut = 'ok';
    let suggestion = null;
    let masque = null;
    if (vis.jamaisVisible || pos.alt < 0) {
      statut = 'bloquant';
      suggestion = vis.jamaisVisible ? { code: cible.corps ? 'non_leve_a_cette_date' : 'jamais_visible' } : conseilHauteur();
    } else if (lieu.horizon && pos.alt < hauteurHorizon(lieu.horizon, pos.az)) {
      statut = 'echec';
      masque = hauteurHorizon(lieu.horizon, pos.az);
      suggestion = { code: 'masque_horizon', params: { hauteur: masque } };
    } else if (pos.alt < SEUILS.altitudeMin) {
      statut = 'echec';
      suggestion = conseilHauteur();
    } else if (pos.alt < SEUILS.altitudeOk) {
      statut = 'limite';
      if (vis.altitudeCulmination > pos.alt + 5) {
        const conseil = conseilHauteur();
        // Ne proposer un autre moment de la nuit que s'il est nettement meilleur que l'instant choisi.
        if (conseil.code !== 'meilleur_moment_nuit' || conseil.params.altitude > pos.alt + 5) suggestion = conseil;
      }
    }
    add({ id: 'altitude', groupe: 'visibilite', statut, valeurs: { masque, alt: pos.alt, az: pos.az, lever: vis.lever, coucher: vis.coucher, culmination: vis.culmination,
      altCulmination: vis.altitudeCulmination, circumpolaire: vis.circumpolaire, jamaisVisible: vis.jamaisVisible, mobile: Boolean(cible.corps), min: SEUILS.altitudeMin, okDes: SEUILS.altitudeOk },
    formule: 'h = asin(sin φ sin δ + cos φ cos δ cos H)', hypotheses: [{ code: 'refraction' }], suggestion });
  }

  if (fenetre) {
    let statut = 'ok';
    if (fenetre.heures === 0) statut = 'echec';
    else if (fenetre.heures < SEUILS.fenetreOk) statut = 'limite';
    const dedans = fenetre.intervalles.some((i) => date >= i.debut && date <= i.fin);
    let suggestion = null;
    if (fenetre.heures > 0 && !dedans) {
      const meilleur = fenetre.intervallesSansLune[0] || fenetre.intervalles[0];
      suggestion = { code: 'meilleure_fenetre', params: { debut: meilleur.debut, fin: meilleur.fin, culmination: fenetre.meilleurInstant } };
    }
    add({ id: 'fenetre', groupe: 'visibilite', statut, valeurs: { heures: fenetre.heures, heuresSansLune: fenetre.heuresSansLune,
      intervalles: fenetre.intervalles, intervallesSansLune: fenetre.intervallesSansLune, altMax: fenetre.altMax, ok: SEUILS.fenetreOk,
      altMin: fenetre.altitudeMin, horizon: Boolean(lieu.horizon && lieu.horizon.some((x) => +x > 0)) },
    formule: null, hypotheses: [{ code: 'fenetre_conditions', params: { altMin: fenetre.altitudeMin } },
      ...(nuit.nuitSombre && !nuit.nuitAstro && !brillant ? [{ code: 'nuit_nautique' }] : [])], suggestion });
  }

  // Obscurité du ciel (hauteur du Soleil)
  const sol = S.soleil(date, lieu);
  if (typeCible !== 'soleil') {
    let statut = 'ok';
    if (brillant) statut = sol.alt > 0 ? 'limite' : 'ok';
    else if (sol.alt > SEUILS.soleilNautique) statut = 'echec';
    else if (sol.alt > SEUILS.soleilNuit) statut = 'limite';
    const nuit = S.nuitAstronomique(date, lieu);
    add({ id: 'obscurite', statut, valeurs: { altSoleil: sol.alt, debutNuit: nuit.debut, finNuit: nuit.fin },
      formule: null, suggestion: statut === 'ok' ? null : { code: 'attendre_nuit', params: { debut: nuit.debut } } });
  } else {
    add({ id: 'soleil_leve', statut: sol.alt > 0 ? 'ok' : 'bloquant', valeurs: { altSoleil: sol.alt }, formule: null });
  }

  // 3. Lune
  if (typeCible !== 'lune') {
    const L = S.lune(date, lieu, cible);
    let statut = 'ok';
    let suggestion = null;
    if (brillant || (typeCible === 'etoile' && magnitude !== null && magnitude < 2)) statut = 'info';
    else if (L.alt > 0) {
      if (L.separation < SEUILS.luneSeparation) statut = L.fraction > 0.25 ? 'echec' : 'limite';
      else if (L.fraction > 0.75 && L.separation < SEUILS.luneSeparationPleine) statut = 'limite';
      else if (L.fraction > 0.5) statut = 'limite';
      if (statut !== 'ok' && bandeEtroite && statut === 'limite') statut = 'ok';
      if (statut !== 'ok') suggestion = bandeEtroite ? { code: 'autre_nuit' } : { code: 'filtre_bande_etroite_ou_autre_nuit' };
    }
    add({ id: 'lune', statut, valeurs: { fraction: L.fraction, phaseAngle: L.phaseAngle, alt: L.alt, separation: L.separation,
      seuil: SEUILS.luneSeparation, bandeEtroite }, formule: null, suggestion });
  }

  // 4 & 5. Pose maximale et trainée
  if (opt && cam && ech) {
    const mode = modeSuivi(config, o.guidageActif);
    const t = o.poseS;
    const npf = O.poseMaxNPF({ N: opt.N, pixelUm: cam.specs.pixel_um, focalMm: opt.focale, decDeg: dec });
    let vitesse;
    let tMax;
    let tMaxLimite = null;
    let amplitude = Infinity;
    let formule;
    const hypotheses = [];
    if (brillant) {
      add({ id: 'pose', statut: 'info', valeurs: { mode, npf, poseS: t, planetaire: true }, formule: O.FORMULES.npf });
    } else {
      if (mode === 'fixe') {
        vitesse = O.vitesseFixe(dec);
        tMax = npf;
        formule = `${O.FORMULES.npf} ; ${O.FORMULES.vitesseFixe}`;
      } else if (mode === 'suivi' || mode === 'altaz') {
        const ep = config.monture.specs.erreur_periodique_arcsec ?? o.epArcsec;
        const per = config.monture.specs.periode_vis_s ?? o.periodeS;
        if (config.monture.specs.erreur_periodique_arcsec == null) hypotheses.push({ code: 'ep_supposee', params: { ep, periode: per } });
        else if (config.monture.specs.periode_vis_s == null) hypotheses.push({ code: 'periode_supposee', params: { periode: per } });
        hypotheses.push({ code: 'mise_en_station_parfaite' });
        vitesse = O.vitesseSuivi(ep, per);
        // L'erreur périodique est bornée : la dérive ne dépasse jamais son amplitude crête à crête (2 × EP).
        amplitude = 2 * ep;
        tMax = amplitude <= SEUILS.traineeOk * ech ? Infinity : O.poseMaxPourTrainee(vitesse, ech, SEUILS.traineeOk);
        tMaxLimite = amplitude <= SEUILS.traineeMax * ech ? Infinity : O.poseMaxPourTrainee(vitesse, ech, SEUILS.traineeMax);
        formule = O.FORMULES.vitesseSuivi;
        if (mode === 'altaz') {
          const w = O.rotationChamp({ latDeg: lieu.lat, azDeg: pos.az, altDeg: pos.alt });
          const rayonPx = Math.hypot(cam.specs.resolution_px[0], cam.specs.resolution_px[1]) / 2;
          const tRot = 1 / (w * rayonPx);
          if (tRot < tMax) tMax = tRot;
          tMaxLimite = Math.min(tMaxLimite, tRot * (SEUILS.traineeMax / SEUILS.traineeOk));
          formule += ` ; ${O.FORMULES.rotationChamp}`;
          hypotheses.push({ code: 'rotation_champ', params: { tRot } });
        }
      } else {
        vitesse = 0;
        tMax = Infinity;
        formule = null;
        hypotheses.push({ code: 'guidage_rms', params: { rms: o.rmsGuidage } });
      }
      const traineeRaw = mode === 'guide' ? o.rmsGuidage / ech : Math.min(O.traineePx(vitesse, t, ech), amplitude / ech);
      if (tMaxLimite === null) tMaxLimite = mode === 'guide' ? Infinity : tMax * (SEUILS.traineeMax / SEUILS.traineeOk);
      let statutPose = t <= tMax ? 'ok' : (t <= tMaxLimite ? 'limite' : 'echec');
      let suggestionPose = null;
      if (statutPose !== 'ok') {
        suggestionPose = mode === 'fixe' ? { code: 'monture_suivi', params: { tMax } } : { code: 'ajouter_guidage', params: { tMax } };
      }
      add({ id: 'pose', groupe: 'suivi', statut: statutPose, valeurs: { mode, poseS: t, tMax, tMaxLimite, npf, N: opt.N, pixel: cam.specs.pixel_um, focale: opt.focale, dec },
        formule: mode === 'fixe' ? O.FORMULES.npf : formule, hypotheses, suggestion: suggestionPose });

      let statutTr = 'ok';
      if (traineeRaw > SEUILS.traineeMax) statutTr = 'echec';
      else if (traineeRaw > SEUILS.traineeOk) statutTr = 'limite';
      // Sur trépied fixe, la règle NPF fait foi : elle tolère une trainée de quelques pixels, jugée invisible
      // à l'échelle de l'image. Le statut de la trainée suit donc celui de la pose, pour ne pas la contredire.
      if (mode === 'fixe') statutTr = statutPose;
      add({ id: 'trainee', groupe: 'suivi', statut: mode === 'guide' && statutTr === 'echec' ? 'limite' : statutTr,
        valeurs: { mode, trainee: traineeRaw, vitesse, poseS: t, ech, ok: SEUILS.traineeOk, max: SEUILS.traineeMax, admiseNpf: mode === 'fixe' && statutPose === 'ok' && traineeRaw > SEUILS.traineeOk },
        formule: mode === 'guide' ? 'flou ≈ RMS / É' : `${O.FORMULES.trainee} ; ${mode === 'fixe' ? O.FORMULES.vitesseFixe : O.FORMULES.vitesseSuivi}`,
        suggestion: statutTr === 'ok' ? null : (mode === 'guide' ? { code: 'ameliorer_guidage' } : { code: 'pose_plus_courte', params: { tMax: mode === 'fixe' ? npf : Math.min(tMax, O.poseMaxPourTrainee(vitesse, ech, SEUILS.traineeOk)) } }) });
    }

    // 6. Détection / saturation
    const fwhm = O.fwhmPx(o.seeing, ech);
    const puits = cam.specs.capacite_puits_e;
    const puitsSuppose = puits == null;
    const puitsE = puits ?? PUITS_SUPPOSE_E;
    if (typeCible === 'etoile' || (!etendu && !brillant && magnitude !== null)) {
      const mLim = O.magnitudeLimite({ D_mm: opt.ouverture, poseS: t, sqm });
      const marge = magnitude === null ? null : mLim - magnitude;
      let statut = 'ok';
      if (magnitude === null) statut = 'info';
      else if (marge < 0) statut = 'bloquant';
      else if (marge < SEUILS.margeMagnitude) statut = 'limite';
      add({ id: 'detection', statut, valeurs: { magnitude, mLim, marge, D: opt.ouverture, poseS: t, sqm },
        formule: O.FORMULES.magLimite, hypotheses: [{ code: 'calibration_mag', params: O.CALIBRATION_MAG }, { code: 'gain_non_modelise' }],
        suggestion: statut === 'ok' || statut === 'info' ? null : { code: 'pose_ou_ouverture' } });
      if (magnitude !== null) {
        const mSat = O.magnitudeSaturation({ puitsE, D_mm: opt.ouverture, obstructionPct: opt.obstructionPct, poseS: t, fwhmPx: fwhm });
        const tSat = O.poseSaturation({ puitsE, magnitude, D_mm: opt.ouverture, obstructionPct: opt.obstructionPct, fwhmPx: fwhm });
        const sature = magnitude < mSat;
        // La saturation est une note (cf. exemple du cahier des charges) : elle n'abaisse pas le verdict.
        add({ id: 'saturation', statut: sature ? 'info' : 'ok', alerte: sature, valeurs: { magnitude, mSat, tSat, puitsE, fwhmPx: fwhm },
          formule: O.FORMULES.saturation,
          hypotheses: [{ code: 'photometrie', params: O.PHOTOMETRIE }, ...(puitsSuppose ? [{ code: 'puits_suppose', params: { puits: puitsE } }] : [])],
          suggestion: sature ? { code: 'poses_courtes_hdr', params: { tSat } } : null });
      }
    } else if (etendu) {
      let bs = cible.brillance_surface ?? null;
      if (bs === null && magnitude !== null && taille && taille[0]) bs = O.brillanceSurface(magnitude, taille[0], taille[1] || taille[0]);
      if (bs === null) {
        add({ id: 'brillance', statut: 'info', valeurs: { bs: null, sqm }, formule: O.FORMULES.brillanceSurface });
      } else {
        const emission = O.estNebuleuseEmission(typeCible, cible.sous_type);
        const gain = bandeEtroite && emission ? SEUILS.gainBandeEtroite : 0;
        const ecart = bs - sqm - gain;
        let statut = 'ok';
        let suggestion = null;
        if (ecart > SEUILS.bsMax) { statut = 'echec'; suggestion = { code: emission && !bandeEtroite ? 'filtre_bande_etroite' : 'ciel_plus_sombre' }; }
        else if (ecart > SEUILS.bsOk) { statut = 'limite'; suggestion = { code: emission && !bandeEtroite ? 'filtre_bande_etroite' : 'integration_longue' }; }
        add({ id: 'brillance', statut, valeurs: { bs, sqm, ecart, gain, ok: SEUILS.bsOk, max: SEUILS.bsMax, bortle: o.bortle },
          formule: `${O.FORMULES.brillanceSurface} ; écart = BS − SQM${gain ? ' − 2 (bande étroite)' : ''}`,
          hypotheses: [{ code: 'bortle_sqm', params: { bortle: o.bortle, sqm } }], suggestion });
      }
    }
  }

  // 7. Exposition : pose unitaire optimale et intégration totale (objets étendus)
  let expo = null;
  if (opt && cam && etendu) {
    expo = estimerExposition({ config, cible: { ...cible, magnitude, taille_apparente_arcmin: taille }, sqm, options: { tMax: tMaxSuiviGlobal(criteres), snrCible: o.snrCible, poseS: o.poseS } });
    if (expo) {
      const nuits = expo.heures && fenetre && fenetre.heuresSansLune > 0 ? Math.ceil(expo.heures / fenetre.heuresSansLune) : null;
      let suggestion = null;
      if (o.poseS < expo.tConseille / 3) suggestion = { code: 'pose_trop_courte', params: { t: expo.tConseille } };
      else if (nuits && nuits > 1) suggestion = { code: 'plusieurs_nuits', params: { nuits } };
      add({ id: 'exposition', statut: 'info', alerte: Boolean(suggestion), valeurs: { ...expo, nuits, poseS: o.poseS, heuresDispo: fenetre ? fenetre.heuresSansLune : null },
        formule: `${FORMULE_POSE_OPT} ; ${FORMULE_INTEGRATION}`,
        hypotheses: [...expo.hypotheses, { code: 'modele_expo', params: { snr: expo.snr } }], suggestion });
    }
  }

  return { verdict: verdict(criteres), criteres, contexte: { fenetre, expo, opt, ech, fov, pos, dec, sqm, options: o, typeCible, magnitude, taille } };
}

export const FORMULE_POSE_OPT = 't_opt = 10 × RN² / fond';
export const FORMULE_INTEGRATION = 'T = RSB² × (S + fond + D + RN²/t) / S²';

/** Pose maximale (1 px) retenue par le critère « pose », pour plafonner la pose conseillée. */
function tMaxSuiviGlobal(criteres) {
  const c = criteres.find((x) => x.id === 'pose');
  return c && Number.isFinite(c.valeurs.tMax) ? c.valeurs.tMax : null;
}

/**
 * Verdict global : « non recommandé » si un critère est bloquant ou si au moins deux échouent ;
 * « faisable avec précautions » si un critère échoue ou est limite ; sinon « faisable ».
 */
export function verdict(criteres) {
  // Les critères d'un même groupe (ex. pose maximale et trainée, qui mesurent la même cause)
  // ne comptent qu'une fois, avec leur statut le plus défavorable.
  const RANG = { ok: 0, info: 0, limite: 1, echec: 2, bloquant: 3 };
  const pires = new Map();
  criteres.forEach((c, i) => {
    const cle = c.groupe || `#${i}`;
    const actuel = pires.get(cle);
    if (!actuel || RANG[c.statut] > RANG[actuel]) pires.set(cle, c.statut);
  });
  const statuts = [...pires.values()];
  const n = (s) => statuts.filter((x) => x === s).length;
  if (n('bloquant') > 0 || n('echec') >= 2) return 'non_recommande';
  if (n('echec') === 1 || n('limite') > 0) return 'precautions';
  return 'faisable';
}
