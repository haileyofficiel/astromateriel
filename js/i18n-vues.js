// Traductions des vues « Ce soir », « Cadrage », « Mon matériel », du panneau Lieu (GPS), de la météo
// et des nouveaux critères (fenêtre d'observation, exposition). Fusionnées dans js/i18n.js.

const plage = (i, u) => `${u.h(i.debut)} → ${u.h(i.fin)}`;

export const FR = {
  nav_principale: 'Navigation principale', nav_cesoir: 'Ce soir', nav_cadrage: 'Cadrage', nav_materiel: 'Mon matériel',
  erreur_vue: 'Erreur d\'affichage de cette vue.',
  modifier: 'modifier', ajouter: 'Ajouter', enregistrer: 'Enregistrer', annuler: 'Annuler', utiliser: 'Utiliser', appliquer: 'Appliquer',
  statut_utilisateur: 'Saisi par vous', saisi_par_vous: 'Équipement saisi par vous (non vérifié).',
  ajouter_inventaire: 'J\'ai cet équipement', retirer_inventaire: 'Retirer de mon matériel', je_possede: 'J\'ai',
  mon_materiel_seul: 'Mon matériel uniquement', config_incomplete_court: 'aucune caméra ni optique choisie',

  // Lieu
  lieu_observation: 'Lieu d\'observation', ma_position: 'Ma position', position_perso: 'Position personnalisée',
  mes_sites: 'Mes sites', villes_observatoires: 'Villes et sites connus', coord_gps: 'Coordonnées GPS ou lien de carte',
  coord_ph: '45.764, 4.8357 · 45°45′50″N 4°50′08″E · lien Google Maps / OSM',
  coord_non_reconnues: 'coordonnées non reconnues', voir_carte: 'Voir sur la carte', carte_pollution: 'Pollution lumineuse',
  proche_de: (p) => `à ${p.km} km de ${p.nom}`, altitude_m: 'Altitude (m)', fuseau_appareil: 'Fuseau de l\'appareil',
  fuseau_invalide: 'Fuseau horaire inconnu (ex. Europe/Paris).',
  fuseau_a_verifier: (p) => `Le fuseau ${p.tz} semble éloigné de la longitude (≈ ${p.approx}) : vérifiez-le, les heures affichées en dépendent.`,
  horizon_local: 'Horizon local', horizon_actif: 'actif',
  horizon_aide: 'Hauteur des obstacles (arbres, bâtiments, relief) dans chaque direction, en degrés. Les cibles masquées sont exclues de la fenêtre d\'observation.',
  horizon_reinit: 'Horizon dégagé', dir_N: 'Nord', dir_NE: 'Nord-est', dir_E: 'Est', dir_SE: 'Sud-est', dir_S: 'Sud', dir_SO: 'Sud-ouest', dir_O: 'Ouest', dir_NO: 'Nord-ouest',
  nom_site: 'Nom du site', site: 'Site', enregistrer_site: 'Enregistrer ce site', supprimer_site: 'Supprimer ce site', site_enregistre: 'Site enregistré.',
  gps_indisponible: 'Position indisponible sur cet appareil.', gps_https: 'La géolocalisation exige une page en HTTPS.',
  gps_en_cours: 'Localisation…', gps_refuse: 'Autorisation de localisation refusée.', gps_delai: 'Délai de localisation dépassé.',
  gps_ok: (p) => `Position obtenue (précision ± ${p.precision} m).`,
  bortle_1: 'ciel parfait', bortle_2: 'excellent', bortle_3: 'rural', bortle_4: 'rural/périurbain', bortle_5: 'périurbain',
  bortle_6: 'banlieue claire', bortle_7: 'banlieue/ville', bortle_8: 'ville', bortle_9: 'centre-ville',

  // Faisabilité (compléments)
  maintenant: 'Maintenant', snr_cible: 'RSB visé (par pixel)', synthese_nuit: 'La nuit en bref',
  nuit_astro: 'Nuit astronomique', pas_de_nuit: 'pas de nuit noire', lune: 'Lune',
  phase_nouvelle: 'nouvelle lune', phase_premier_croissant: 'premier croissant', phase_premier_quartier: 'premier quartier', phase_gibbeuse_croissante: 'gibbeuse croissante',
  phase_pleine: 'pleine lune', phase_gibbeuse_decroissante: 'gibbeuse décroissante', phase_dernier_quartier: 'dernier quartier', phase_dernier_croissant: 'dernier croissant',
  fenetre_utile: 'Fenêtre utile', dont_sans_lune: 'dont sans Lune gênante', meilleur_moment: 'Meilleur moment',
  integration_conseillee: 'Intégration conseillée', pose_optimale: 'Pose unitaire optimale', plafonnee_suivi: 'plafonnée par le suivi',
  aller_meilleur_moment: (p) => `Aller au meilleur moment (${p.h})`, utiliser_pose: (p) => `Utiliser une pose de ${p.t} s`, voir_cadrage: 'Voir le cadrage',
  courbe_crepuscule: 'Crépuscule', courbe_fenetre: 'Fenêtre utile (vert foncé : sans Lune)',

  crit_fenetre: 'Fenêtre d\'observation', crit_exposition: 'Exposition et intégration',
  val_fenetre: (p, u) => (p.heures > 0
    ? `${u.n(p.heures, 1)} h utiles cette nuit (${p.intervalles.map((i) => plage(i, u)).join(', ')}), dont ${u.n(p.heuresSansLune, 1)} h sans Lune gênante ; hauteur max ${u.n(p.altMax, 0)}°`
    : `aucune période utile cette nuit (hauteur max ${u.n(p.altMax, 0)}°)`),
  lim_fenetre: (p) => `≥ ${p.ok} h conseillées ; cible au-dessus de ${p.altMin}°${p.horizon ? ' et de l\'horizon local' : ''}, ciel noir`,
  val_exposition: (p, u) => {
    const base = `pose optimale ≈ ${u.n(p.tOpt, 0)} s (fond de ciel ${u.n(p.B, 1)} e⁻/s/px, bruit de lecture ${u.n(p.RN, 1)} e⁻)${p.tPlafond && p.tPlafond < p.tOpt ? `, plafonnée à ${u.n(p.tConseille, 0)} s par le suivi` : ''}`;
    if (p.bande && p.bande.bandeEtroite) return `${base} ; intégration non estimée en bande étroite (${u.n(p.bande.nm, 0)} nm)`;
    if (!p.heures) return `${base} ; intégration non estimable (brillance de surface inconnue)`;
    return `${base} ; RSB ${p.snr} → ${u.n(p.heures, 1)} h en ${p.nbPoses} poses de ${u.n(p.tPose, 0)} s (≈ ${u.n(p.stockageGo, 1)} Go)${p.nuits ? ` ; ${p.nuits} nuit${p.nuits > 1 ? 's' : ''} au rythme de ${u.n(p.heuresDispo, 1)} h/nuit` : ''}`;
  },
  lim_exposition: () => 'estimation : à affiner avec vos propres brutes (bruit réel, transparence, gain)',
  sug_masque_horizon: (p, u) => `La cible est cachée par votre horizon local (obstacle à ${u.n(p.hauteur, 0)}°) : attendez qu'elle passe au-dessus ou changez de site.`,
  sug_meilleure_fenetre: (p, u) => `Meilleure fenêtre : ${u.h(p.debut)} → ${u.h(p.fin)}, culmination à ${u.h(p.culmination)}.`,
  sug_pose_trop_courte: (p, u) => `Pose courte : le bruit de lecture pèse. Visez ≈ ${u.n(p.t, 0)} s par pose si le suivi le permet.`,
  sug_plusieurs_nuits: (p) => `Prévoyez environ ${p.nuits} nuits pour atteindre le RSB visé.`,
  hyp_fenetre_conditions: (p) => `fenêtre = ciel noir et cible au-dessus de ${p.altMin}° (et de l'horizon local), échantillonnage toutes les 5 min`,
  hyp_modele_expo: (p) => `RSB ${p.snr} par pixel à la brillance de surface moyenne ; QE 0,6, transmission 0,85, ⅓ de la bande pour un capteur couleur, spectre plat`,
  hyp_rn_suppose: (p, u) => `bruit de lecture non documenté : ${u.n(p.rn, 1)} e⁻ supposés`,
  hyp_dark_suppose: (p, u) => `courant d'obscurité non documenté : ${u.n(p.d, 3)} e⁻/s/px supposés`,

  // Ce soir
  cesoir_titre: 'Que photographier cette nuit ?',
  cesoir_intro: 'Toutes les cibles du catalogue classées pour votre lieu, votre date et votre configuration : durée observable sans Lune, cadrage, accessibilité sous votre ciel.',
  date_soir: 'Nuit du', ce_soir: 'Ce soir', types_cibles: 'Types de cibles', heures_min: 'Fenêtre minimale (h)', trier_par: 'Trier par',
  tri_score: 'Score', tri_fenetre: 'Durée sans Lune', tri_altitude: 'Hauteur maximale', tri_culmination: 'Heure du meilleur moment', tri_nom: 'Nom',
  tient_champ: 'Tient dans le champ (sans mosaïque)', fond_ciel: 'Fond de ciel', cibles_accessibles: 'Cibles retenues',
  planif_sans_config: 'Sans caméra ni optique, le classement ignore le cadrage et l\'intégration.',
  planif_legende: 'Score sur 100 : durée sans Lune (50) + cadrage (25) + accessibilité sous votre ciel (25). Survolez le score pour le détail.',
  score: 'Score', frise: 'Nuit (crépuscule → aube)', remplissage: 'Remplissage', avec_lune: 'avec Lune', nuits: 'nuits', cadrer: 'Cadrer',
  score_detail: (p) => `durée ${p.d}/50 · cadrage ${p.c}/25 · accessibilité ${p.a}/25`,
  planif_aucune: 'Aucune cible ne correspond aux filtres cette nuit.', afficher_plus: (p) => `Afficher plus (${p.n} restantes)`,
  mosaique: 'Mosaïque',

  // Cadrage
  cadrage_titre: 'Simulateur de cadrage',
  cadrage_intro: 'Le champ de votre capteur dessiné sur le ciel (nord en haut, est à gauche), avec les objets voisins du catalogue. Tournez la caméra, composez une mosaïque, comparez deux configurations.',
  rotation: 'Rotation de la caméra', colonnes: 'Colonnes', rangees: 'Rangées', recouvrement: 'Recouvrement (%)', zoom: 'Zoom',
  comparer_config: 'Comparer avec', lune_echelle: 'Afficher la Lune (31′) pour l\'échelle', telecharger_svg: 'Télécharger (SVG)', svg_telecharge: 'Image SVG téléchargée.',
  panneaux_n: (p) => `${p.n} panneaux`, depasse_champ: 'dépasse le champ', pointilles: 'pointillés verts',
  cadrage_aide: (p) => `${p.n} objet(s) du catalogue dans la zone. Les dimensions et orientations viennent d'OpenNGC ; les étoiles proviennent du catalogue Hipparcos (brillantes uniquement).`,
  mosaique_auto: 'Calculer la mosaïque nécessaire',

  // Mon matériel
  materiel_titre: 'Mon matériel',
  materiel_intro: 'Votre inventaire, vos équipements absents du catalogue et la sauvegarde de toutes vos données locales.',
  inventaire: 'Inventaire', inventaire_vide: 'Aucun équipement : cochez « J\'ai » dans le catalogue ou ajoutez un équipement personnel.',
  ajouter_perso: 'Ajouter un équipement personnel',
  ajouter_perso_aide: 'Pour un appareil absent du catalogue. Il reste sur cet appareil (non publié) et peut être utilisé dans toutes les vues.',
  perso: 'Personnel', perso_aide: '* champs obligatoires. Les champs vides seront remplacés par des valeurs supposées (signalées dans les calculs).',
  perso_monture_requise: 'Choisissez au moins une monture d\'objectif.',
  materiel_enregistre: (p) => `${p.nom} enregistré.`, confirmer_suppression: (p) => `Supprimer ${p.nom} ?`,
  sauvegarde: 'Sauvegarde et transfert',
  sauvegarde_aide: (p) => `Exporte dans un fichier JSON : ${p.c} configuration(s), ${p.s} site(s), ${p.m} équipement(s) personnel(s), ${p.p} équipement(s) possédé(s). L'import fusionne sans écraser.`,
  exporter: 'Exporter mes données', importer: 'Importer', import_format: 'Ce fichier n\'est pas une sauvegarde AstroMatériel.',
  import_ok: (p) => `Import : ${p.configs} configuration(s), ${p.sites} site(s), ${p.materiel} équipement(s), ${p.possedes} possédé(s) ajoutés.`,
  import_erreur: 'Import impossible :', effacer_tout: 'Effacer toutes mes données locales',
  effacer_aide: 'Supprime configurations, sites, matériel personnel et préférences de ce navigateur. Exportez d\'abord si besoin.',
  effacer_confirmer: 'Effacer définitivement toutes les données locales d\'AstroMatériel ?',

  // Météo
  meteo_titre: 'Météo de la nuit', meteo_charger: 'Charger les prévisions', meteo_chargement: 'Chargement des prévisions…',
  meteo_vie_privee: 'Prévisions Open-Meteo à la demande : vos coordonnées arrondies (≈ 1 km) ne sont envoyées qu\'au clic.',
  meteo_hors_portee: 'Prévisions disponibles seulement pour les 7 prochains jours.',
  meteo_aucune: 'Aucune prévision pour cette nuit.', meteo_erreur: 'Prévisions indisponibles (réseau ou service).',
  meteo_degage: 'Ciel dégagé', meteo_partiel: 'Partiellement nuageux', meteo_nuageux: 'Nuageux', meteo_couvert: 'Couvert',
  meteo_resume: (p) => `couverture moyenne ${p.moy} % ; ${p.deg} heure(s) dégagée(s) sur ${p.total}`,
  meteo_buee: 'risque de buée (prévoir une résistance chauffante)', meteo_vent: (p) => `rafales jusqu'à ${p.v} km/h`,
  meteo_nuages: 'Nuages', meteo_bas: 'bas', meteo_moyens: 'moyens', meteo_hauts: 'hauts', meteo_temp: 'Temp.', meteo_rosee: 'Point de rosée',
  meteo_humidite: 'Humidité', meteo_vent_col: 'Vent (rafales)',
  meteo_source: 'Source : Open-Meteo.com (CC-BY 4.0), modèles météo nationaux. Les nuages hauts (voiles) gênent moins le visuel que la photo.',
};

export const EN = {
  nav_principale: 'Main navigation', nav_cesoir: 'Tonight', nav_cadrage: 'Framing', nav_materiel: 'My gear',
  erreur_vue: 'This view could not be displayed.',
  modifier: 'edit', ajouter: 'Add', enregistrer: 'Save', annuler: 'Cancel', utiliser: 'Use', appliquer: 'Apply',
  statut_utilisateur: 'Entered by you', saisi_par_vous: 'Equipment entered by you (not verified).',
  ajouter_inventaire: 'I own this', retirer_inventaire: 'Remove from my gear', je_possede: 'Own',
  mon_materiel_seul: 'My gear only', config_incomplete_court: 'no camera or optics selected',

  lieu_observation: 'Observing site', ma_position: 'My location', position_perso: 'Custom position',
  mes_sites: 'My sites', villes_observatoires: 'Known cities and sites', coord_gps: 'GPS coordinates or map link',
  coord_ph: '45.764, 4.8357 · 45°45′50″N 4°50′08″E · Google Maps / OSM link',
  coord_non_reconnues: 'coordinates not recognised', voir_carte: 'View on map', carte_pollution: 'Light pollution',
  proche_de: (p) => `${p.km} km from ${p.nom}`, altitude_m: 'Elevation (m)', fuseau_appareil: 'Device time zone',
  fuseau_invalide: 'Unknown time zone (e.g. Europe/London).',
  fuseau_a_verifier: (p) => `Time zone ${p.tz} looks far from the longitude (≈ ${p.approx}): check it, displayed times depend on it.`,
  horizon_local: 'Local horizon', horizon_actif: 'active',
  horizon_aide: 'Height of obstacles (trees, buildings, terrain) in each direction, in degrees. Hidden targets are excluded from the observing window.',
  horizon_reinit: 'Clear horizon', dir_N: 'North', dir_NE: 'North-east', dir_E: 'East', dir_SE: 'South-east', dir_S: 'South', dir_SO: 'South-west', dir_O: 'West', dir_NO: 'North-west',
  nom_site: 'Site name', site: 'Site', enregistrer_site: 'Save this site', supprimer_site: 'Delete this site', site_enregistre: 'Site saved.',
  gps_indisponible: 'Location unavailable on this device.', gps_https: 'Geolocation requires an HTTPS page.',
  gps_en_cours: 'Locating…', gps_refuse: 'Location permission denied.', gps_delai: 'Location timed out.',
  gps_ok: (p) => `Location found (accuracy ± ${p.precision} m).`,
  bortle_1: 'pristine', bortle_2: 'excellent', bortle_3: 'rural', bortle_4: 'rural/suburban', bortle_5: 'suburban',
  bortle_6: 'bright suburban', bortle_7: 'suburban/urban', bortle_8: 'city', bortle_9: 'inner city',

  maintenant: 'Now', snr_cible: 'Target SNR (per pixel)', synthese_nuit: 'The night at a glance',
  nuit_astro: 'Astronomical night', pas_de_nuit: 'no full darkness', lune: 'Moon',
  phase_nouvelle: 'new moon', phase_premier_croissant: 'waxing crescent', phase_premier_quartier: 'first quarter', phase_gibbeuse_croissante: 'waxing gibbous',
  phase_pleine: 'full moon', phase_gibbeuse_decroissante: 'waning gibbous', phase_dernier_quartier: 'last quarter', phase_dernier_croissant: 'waning crescent',
  fenetre_utile: 'Usable window', dont_sans_lune: 'of which Moon-free', meilleur_moment: 'Best time',
  integration_conseillee: 'Suggested integration', pose_optimale: 'Optimal sub-exposure', plafonnee_suivi: 'capped by tracking',
  aller_meilleur_moment: (p) => `Go to best time (${p.h})`, utiliser_pose: (p) => `Use ${p.t} s exposures`, voir_cadrage: 'View framing',
  courbe_crepuscule: 'Twilight', courbe_fenetre: 'Usable window (dark green: Moon-free)',

  crit_fenetre: 'Observing window', crit_exposition: 'Exposure and integration',
  val_fenetre: (p, u) => (p.heures > 0
    ? `${u.n(p.heures, 1)} h usable tonight (${p.intervalles.map((i) => plage(i, u)).join(', ')}), of which ${u.n(p.heuresSansLune, 1)} h Moon-free; max altitude ${u.n(p.altMax, 0)}°`
    : `no usable period tonight (max altitude ${u.n(p.altMax, 0)}°)`),
  lim_fenetre: (p) => `≥ ${p.ok} h advised; target above ${p.altMin}°${p.horizon ? ' and the local horizon' : ''}, dark sky`,
  val_exposition: (p, u) => {
    const base = `optimal sub ≈ ${u.n(p.tOpt, 0)} s (sky ${u.n(p.B, 1)} e⁻/s/px, read noise ${u.n(p.RN, 1)} e⁻)${p.tPlafond && p.tPlafond < p.tOpt ? `, capped at ${u.n(p.tConseille, 0)} s by tracking` : ''}`;
    if (p.bande && p.bande.bandeEtroite) return `${base}; integration not estimated for narrowband (${u.n(p.bande.nm, 0)} nm)`;
    if (!p.heures) return `${base}; integration not estimable (unknown surface brightness)`;
    return `${base}; SNR ${p.snr} → ${u.n(p.heures, 1)} h in ${p.nbPoses} × ${u.n(p.tPose, 0)} s (≈ ${u.n(p.stockageGo, 1)} GB)${p.nuits ? `; ${p.nuits} night${p.nuits > 1 ? 's' : ''} at ${u.n(p.heuresDispo, 1)} h/night` : ''}`;
  },
  lim_exposition: () => 'estimate: refine with your own frames (real noise, transparency, gain)',
  sug_masque_horizon: (p, u) => `The target is hidden by your local horizon (obstacle at ${u.n(p.hauteur, 0)}°): wait until it clears or change site.`,
  sug_meilleure_fenetre: (p, u) => `Best window: ${u.h(p.debut)} → ${u.h(p.fin)}, transit at ${u.h(p.culmination)}.`,
  sug_pose_trop_courte: (p, u) => `Short exposures: read noise matters. Aim for ≈ ${u.n(p.t, 0)} s per sub if tracking allows.`,
  sug_plusieurs_nuits: (p) => `Plan about ${p.nuits} nights to reach the target SNR.`,
  hyp_fenetre_conditions: (p) => `window = dark sky and target above ${p.altMin}° (and the local horizon), sampled every 5 min`,
  hyp_modele_expo: (p) => `SNR ${p.snr} per pixel at mean surface brightness; QE 0.6, transmission 0.85, ⅓ of the band for a colour sensor, flat spectrum`,
  hyp_rn_suppose: (p, u) => `read noise not documented: ${u.n(p.rn, 1)} e⁻ assumed`,
  hyp_dark_suppose: (p, u) => `dark current not documented: ${u.n(p.d, 3)} e⁻/s/px assumed`,

  cesoir_titre: 'What to shoot tonight?',
  cesoir_intro: 'Every catalogue target ranked for your site, date and configuration: Moon-free observable time, framing, accessibility under your sky.',
  date_soir: 'Night of', ce_soir: 'Tonight', types_cibles: 'Target types', heures_min: 'Minimum window (h)', trier_par: 'Sort by',
  tri_score: 'Score', tri_fenetre: 'Moon-free time', tri_altitude: 'Max altitude', tri_culmination: 'Best time', tri_nom: 'Name',
  tient_champ: 'Fits in the field (no mosaic)', fond_ciel: 'Sky background', cibles_accessibles: 'Targets kept',
  planif_sans_config: 'Without a camera and optics, the ranking ignores framing and integration.',
  planif_legende: 'Score out of 100: Moon-free time (50) + framing (25) + accessibility under your sky (25). Hover the score for details.',
  score: 'Score', frise: 'Night (dusk → dawn)', remplissage: 'Field filling', avec_lune: 'with Moon', nuits: 'nights', cadrer: 'Frame',
  score_detail: (p) => `time ${p.d}/50 · framing ${p.c}/25 · accessibility ${p.a}/25`,
  planif_aucune: 'No target matches the filters tonight.', afficher_plus: (p) => `Show more (${p.n} left)`,
  mosaique: 'Mosaic',

  cadrage_titre: 'Framing simulator',
  cadrage_intro: 'Your sensor\'s field drawn on the sky (north up, east left), with neighbouring catalogue objects. Rotate the camera, build a mosaic, compare two configurations.',
  rotation: 'Camera rotation', colonnes: 'Columns', rangees: 'Rows', recouvrement: 'Overlap (%)', zoom: 'Zoom',
  comparer_config: 'Compare with', lune_echelle: 'Show the Moon (31′) for scale', telecharger_svg: 'Download (SVG)', svg_telecharge: 'SVG image downloaded.',
  panneaux_n: (p) => `${p.n} panels`, depasse_champ: 'exceeds the field', pointilles: 'green dashes',
  cadrage_aide: (p) => `${p.n} catalogue object(s) in view. Sizes and orientations come from OpenNGC; stars are from Hipparcos (bright ones only).`,
  mosaique_auto: 'Compute the required mosaic',

  materiel_titre: 'My gear',
  materiel_intro: 'Your inventory, equipment missing from the catalogue and a backup of all your local data.',
  inventaire: 'Inventory', inventaire_vide: 'No equipment yet: tick "Own" in the catalogue or add a custom item.',
  ajouter_perso: 'Add custom equipment',
  ajouter_perso_aide: 'For a device missing from the catalogue. It stays on this device (not published) and can be used in every view.',
  perso: 'Custom', perso_aide: '* required fields. Empty fields are replaced by assumed values (flagged in the calculations).',
  perso_monture_requise: 'Pick at least one lens mount.',
  materiel_enregistre: (p) => `${p.nom} saved.`, confirmer_suppression: (p) => `Delete ${p.nom}?`,
  sauvegarde: 'Backup and transfer',
  sauvegarde_aide: (p) => `Exports to a JSON file: ${p.c} configuration(s), ${p.s} site(s), ${p.m} custom item(s), ${p.p} owned item(s). Import merges without overwriting.`,
  exporter: 'Export my data', importer: 'Import', import_format: 'This file is not an AstroMatériel backup.',
  import_ok: (p) => `Imported: ${p.configs} configuration(s), ${p.sites} site(s), ${p.materiel} item(s), ${p.possedes} owned.`,
  import_erreur: 'Import failed:', effacer_tout: 'Erase all my local data',
  effacer_aide: 'Removes configurations, sites, custom gear and preferences from this browser. Export first if needed.',
  effacer_confirmer: 'Permanently erase all AstroMatériel local data?',

  meteo_titre: 'Weather for the night', meteo_charger: 'Load forecast', meteo_chargement: 'Loading forecast…',
  meteo_vie_privee: 'Open-Meteo forecast on demand: your rounded coordinates (≈ 1 km) are only sent when you click.',
  meteo_hors_portee: 'Forecasts are only available for the next 7 days.',
  meteo_aucune: 'No forecast for this night.', meteo_erreur: 'Forecast unavailable (network or service).',
  meteo_degage: 'Clear sky', meteo_partiel: 'Partly cloudy', meteo_nuageux: 'Cloudy', meteo_couvert: 'Overcast',
  meteo_resume: (p) => `mean cloud cover ${p.moy} %; ${p.deg} clear hour(s) out of ${p.total}`,
  meteo_buee: 'dew risk (bring a dew heater)', meteo_vent: (p) => `gusts up to ${p.v} km/h`,
  meteo_nuages: 'Clouds', meteo_bas: 'low', meteo_moyens: 'mid', meteo_hauts: 'high', meteo_temp: 'Temp.', meteo_rosee: 'Dew point',
  meteo_humidite: 'Humidity', meteo_vent_col: 'Wind (gusts)',
  meteo_source: 'Source: Open-Meteo.com (CC-BY 4.0), national weather models. High clouds (thin veils) hurt photography more than visual observing.',
};
