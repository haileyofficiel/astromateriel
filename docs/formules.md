# Formules, hypothèses et cas de référence

Toutes les formules sont implémentées dans `js/calc/` et vérifiées par les tests de `tests/`. Les résultats sont des **estimations**.

## Optique

| Grandeur | Formule | Cas de référence (calcul à la main) |
|---|---|---|
| Champ | FOV = 2 × atan(d / 2F) | APS-C 23,5 mm à 250 mm : 2 × atan(0,047) = **5,382°** |
| Échantillonnage | É = 206,265 × p / F (p en µm, F en mm) | 3,76 µm à 250 mm : **3,102 ″/px** ; 6,55 µm à 2032 mm : **0,665 ″/px** |
| Rapport f/D | N = F / D | Evostar 80ED + réducteur 0,85× : 510 mm, **f/6,375** |

Échantillonnage recommandé (indicatif) : entre seeing/3 et seeing/1,5, soit 1 à 2 ″/px pour un seeing de 3″. Le sur-échantillonnage est signalé ; le sous-échantillonnage est normal en grand champ et n'abaisse pas le verdict.

## Pose et trainée

| Mode | Vitesse de dérive v | Pose maximale |
|---|---|---|
| Trépied fixe | 15,04 ″/s × cos δ | règle NPF : t = (35 N + 30 p) / (F cos δ) |
| Monture à suivi non guidée | 2π × EP / P (pente max d'une erreur périodique sinusoïdale ±EP de période P) | t = É / v (1 px) |
| Alt-azimutale | idem + rotation de champ ω = Ω⊕ cos φ cos Az / cos h | min(t suivi, 1 / (ω × demi-diagonale en px)) |
| Guidée | — | non limitée ; flou ≈ RMS de guidage / É |

Trainée = v × t / É ; alerte au-delà de 1 px, échec au-delà de 2 px. Si l'erreur périodique de la monture n'est pas documentée : ±25″ sur 600 s supposés (modifiable dans l'interface).

- **Trépied fixe** : le statut suit la règle NPF, pas le seuil de 1 px. Une pose qui respecte NPF est acceptée même si la dérive calculée dépasse 1 px (la règle tolère un léger allongement, invisible à l'échelle de l'image) ; la valeur affichée le précise.
- **Suivi non guidé** : l'erreur périodique est bornée, la dérive ne dépasse jamais son amplitude crête à crête 2 × EP. La trainée est donc min(v × t, 2 EP) / É, et la pose n'est plus limitée dès que 2 EP tient dans la tolérance (courtes focales).
- **Zoom à ouverture glissante** (« f/3,5-5,6 ») : l'ouverture maximale à la focale réglée est interpolée linéairement en log(focale) entre les deux extrémités, faute de courbe constructeur.

**Cas de référence** (exemple du cahier des charges) : Sony A7 III (5,93 µm) + 135 mm f/2, Star Adventurer 2i, Véga (δ ≈ 38,8°), Lyon, 15 août 2026 à 23 h :
- É = 206,265 × 5,93 / 135 = **9,06 ″/px**, champ **15,02° × 10,07°** ;
- NPF sur trépied fixe : (35 × 2 + 30 × 5,93) / (135 × cos 38,8°) = **2,36 s** ;
- suivi non guidé : v = 2π × 25 / 600 = 0,262 ″/s → pose max **34,6 s** pour 1 px ; à 30 s la trainée est de 0,87 px → verdict **Faisable** ;
- Véga culmine à 83° à 22 h 41, Lune couchée ; saturation dès ~0,01 s (note, n'abaisse pas le verdict).

## Photométrie (modèles simples, à calibrer)

- **Magnitude limite stellaire** : m_lim = m_ref + 2,5 log10(D² t / (D_ref² t_ref)) + 0,5 (SQM − SQM_ref), avec m_ref = 16,0 pour D_ref = 80 mm, t_ref = 60 s, SQM_ref = 21,0. Le terme en SQM traduit le régime limité par le fond de ciel. Le gain / l'ISO ne sont pas modélisés. Marge < 1 mag : limite ; marge < 0 : hors de portée (bloquant).
- **Saturation** : électrons/s dans le pixel central = F₀ × 10^(−0,4 m) × A × η × f_pic, avec F₀ = 8,8·10⁹ photons/s/m² (V = 0), η = 0,4, A = surface collectrice moins l'obstruction, f_pic = fraction d'une PSF gaussienne (FWHM = max(seeing / É, 1,5 px)) dans le pixel central. Capacité de puits inconnue (APN) : 40 000 e⁻ supposés.
- **Brillance de surface** (objets étendus) : BS = m + 2,5 log10(π/4 × a × b) (″²), ou valeur OpenNGC si disponible. Écart BS − SQM ≤ 3 : facile ; ≤ 5,5 : intégration longue ; au-delà : échec. Un filtre bande étroite sur une nébuleuse en émission retranche 2 magnitudes à l'écart.
- **Échelle de Bortle → SQM** : 1 : 21,9 · 2 : 21,6 · 3 : 21,4 · 4 : 20,9 · 5 : 20,1 · 6 : 19,3 · 7 : 18,8 · 8 : 18,3 · 9 : 17,8 mag/″².

## Visibilité et Lune

Positions apparentes, lever/coucher, culmination, phase et éclairement lunaires : astronomy-engine (réfraction standard). Seuils : altitude ≥ 30° conseillée, 20–30° limite, < 20° échec, sous l'horizon ou jamais visible = bloquant. Ciel profond : Soleil sous −18° (OK), −12° à −18° (limite), au-dessus de −12° (échec). Lune levée à moins de 30° : échec si éclairée à plus de 25 % ; Lune éclairée à plus de 50 % : limite (sauf filtre bande étroite).

## Fenêtre d'observation et planification

La nuit « du soir au lendemain » est échantillonnée toutes les 5 minutes de midi à midi (heure locale du lieu). Pour chaque échantillon : heure sidérale locale, hauteur du Soleil et position de la Lune (astronomy-engine). Les objets fixes utilisent leur position apparente au milieu de la nuit et l'angle horaire H = TSL − α : h = asin(sin φ sin δ + cos φ cos δ cos H), réfraction de Sæmundsson ajoutée (écart < 0,2° avec astronomy-engine, testé).

- Instant **utile** : Soleil < −18° (−6° pour la Lune et les planètes) et h ≥ max(30°, horizon local(Az)). L'horizon local est interpolé linéairement entre 8 directions.
- **Nuits sans nuit astronomique** (été aux latitudes élevées) : si le Soleil ne descend pas sous −18°, le seuil retenu est le crépuscule nautique (−12°) et l'hypothèse est affichée ; sans cela, aucune cible ne serait proposée de mai à juillet au nord de 49°.
- **Lune et planètes** : hauteur minimale ramenée à 20° (elles restent basses sous nos latitudes et se photographient en poses très courtes).
- Le conseil « attendre la culmination » n'est donné que si la culmination a lieu de nuit ; sinon, c'est le meilleur moment de la fenêtre nocturne qui est proposé.
- **Lune gênante** : levée et (séparation < 30° avec éclairement > 25 %, ou éclairement > 50 % sans filtre bande étroite).
- Critère **Fenêtre** : ≥ 2 h utiles = OK, 0 < durée < 2 h = limite, aucune = échec (groupé avec « Altitude » pour le verdict).
- **Score « Ce soir »** : durée sans Lune min(1, h/4) × 50 + cadrage (25 si 15–80 % du champ, dégressif sinon ; 12,5 si inconnu) + accessibilité (objets étendus : 25 si BS − SQM ≤ 3, 0 au-delà de 5,5, linéaire entre ; étoiles : 25).

## Exposition

- Flux par pixel d'une surface de brillance m (mag/″²) : Φ = Φ₀ × Δλ × 10^(−0,4 m) × A × τ × QE × f_Bayer × É², avec Φ₀ = 1,005·10⁸ ph/s/m²/nm (V = 0, spectre supposé plat), Δλ = 300 nm sans filtre (bande passante du filtre antipollution sinon), τ = 0,85, QE = 0,6, f_Bayer = 1/3 (capteur couleur), A = π(D/2)²(1 − obstruction²).
- **Pose unitaire optimale** (critère de Glover) : t_opt = 10 × RN² / fond — le bruit de lecture n'ajoute alors que ~5 % de bruit. Plafonnée par la pose maximale permise par le suivi.
- **Intégration** : T = RSB² × (S + fond + D + RN²/t) / S², RSB visé 5 par pixel à la brillance de surface moyenne (réglable). Non estimée en bande étroite.
- Valeurs supposées si non documentées : RN = 3 e⁻, courant d'obscurité 0,1 e⁻/s/px (non refroidi) ou 0,002 (refroidi). Elles sont signalées dans les hypothèses.
- Cas de référence (tests) : D = 100 mm, É = 2 ″/px, mono, 300 nm, m = 21 → Φ = 1,005e8 × 300 × 10^−8,4 × π·0,05² × 0,85 × 0,6 × 4 ≈ 1,92 e⁻/s/px.

## Simulation du rendu (onglet Cadrage)

Source : image du relevé choisi (hips2fits, CDS) à l'échelle d'affichage *P* = échantillonnage × *k* (*k* ≥ 1 pixels du capteur par pixel affiché ; *k* = 1 en loupe 100 %), ou ciel synthétique hors ligne (objets du catalogue, champ d'étoiles aléatoire suivant log₁₀ N(<m) ≈ 0,42 m − 3,3 par degré²).

- Linéarisation du relevé : *L* = (v/255)^2,2, fond (médiane) soustrait. Calibration : le flux total de l'ellipse de la cible est égalé à sa magnitude intégrée, *m₁* = m + 2,5 log₁₀(P² ΣL), borné entre 14,5 et 19,5 (1 ≙ *m₁* mag/″²).
- FWHM = √(seeing² + (116,9/D)² + (2,355 × RMS guidage)²) en ″ ; le flou propre au relevé (≈ 3″ DSS2, 1,3″ Pan-STARRS) est retranché en quadrature.
- Traînée par pose : 15,04 cos δ × t (trépied fixe), min(2π EP/P × t, 2 EP) (monture non guidée), 0 (guidage).
- Par pixel affiché et par pose : e = min((S + B + D) t, puits), avec S et B donnés par le flux surfacique de la section Exposition (filtre : largeur de bande, ×0,55 sur le fond pour un filtre anti-pollution, gain forfaitaire ×8 sur les nébuleuses en bande étroite), D le courant d'obscurité ; bruit σ = √(e + k² RN²) / √N.
- Pose brute : fond conservé (teinte orangée sous un ciel pollué). Empilement : fond et obscurité soustraits.
- Étirement automatique (lié entre canaux) : point noir = médiane − 2,8 σ_MAD, blanc = saturation, tons moyens réglés pour placer le fond à 0,25 (fonction MTF).

### Planètes et Lune (imagerie chanceuse)

Mode actif dès que la pose unitaire est ≤ 0,1 s. Turbulence effective après sélection : seeing × (0,35 + 0,65 √(gardé/100)) ; poses empilées = nombre × gardé %. Rendu recadré sur le disque, accentuation par masque flou, étirement linéaire. Disque synthétique : bandes et taches schématiques (bruit fractal), terminateur pour la fraction éclairée *f* (x < (1 − 2f) √(1 − y²)), anneaux de Saturne à l'ouverture calculée pour la date. Orientation du pôle ignorée.

## Saison

Soleil échantillonné toutes les 15 min la nuit du 15 de chaque mois (astronomy-engine) ; nuit noire = Soleil sous −18° (−12° les mois où il ne descend pas aussi bas, signalé dans le tableau). Pour chaque mois, heures où la cible est au-dessus de max(30°, horizon local). Mois favorables : heures ≥ max(1 h, 0,6 × maximum) ; « de saison » si le mois courant est favorable.

## Export du cadrage

Centres des panneaux de la mosaïque par projection gnomonique inverse (numérotés de gauche à droite et de haut en bas, nord en haut). Angle de position (est du nord) = rotation ramenée à [0, 360[. CSV au format Telescopius (Pane, RA, DEC, Position Angle (East), Pane width/height (arcmins), Overlap) ; script Stellarium : `core.moveToRaDecJ2000`, `StelMovementMgr.zoomTo`, `MarkerMgr.markerEquatorial`.

## Calibration sur vos photos

- Fond : médiane de la zone centrale (80 %), bruit σ = 1,4826 × MAD. Données 12/14 bits enregistrées sur 16 bits détectées (valeurs multiples de 16 ou 4) et gain ramené à l'échelle du fichier.
- Étoiles : maxima locaux > fond + 12 σ, isolés (14 px), non saturés ; FWHM = 2 √(A/π), A = aire au-dessus de la mi-hauteur ; élongation = √(λ₁/λ₂) des moments d'ordre 2 pondérés (pixels ≥ max(15 % du pic, 3 σ)). Capteur couleur : super-pixels 2 × 2. Médiane sur les étoiles.
- Fond en e⁻/s/px : F = (médiane − biais) × gain / t ; SQM = −2,5 log₁₀(F / Φ₀), Φ₀ étant le flux surfacique d'un ciel de magnitude 0 (section Exposition : rendement quantique 60 %, bande 300 nm, transmission 85 % si non renseignés).
- Turbulence = √(FWHM″² − (116,9/D)²) (inclut mise au point et suivi). Bruit de lecture apparent = √(σₑ² − F t − D t).
- Vérification sur image simulée : FWHM 3,57 px mesurée pour 3,50 ; élongation 1,04 / 1,19 / 1,50 pour 1,0 / 1,2 / 1,5.

## Verdict

« Non recommandé » si un critère est bloquant ou si au moins deux échouent ; « Faisable avec précautions » si un échoue ou est limite ; sinon « Faisable ». Pose maximale et trainée forment un seul groupe (même cause).

## Pistes de calibration

Comparer, sur des sessions réelles, la magnitude des étoiles les plus faibles détectées à SNR 5 dans une pose unitaire avec m_lim prédite, et ajuster `CALIBRATION_MAG` ; mesurer la pose de saturation d'étoiles de magnitude connue pour ajuster `PHOTOMETRIE.eta`.
