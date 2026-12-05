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

## Verdict

« Non recommandé » si un critère est bloquant ou si au moins deux échouent ; « Faisable avec précautions » si un échoue ou est limite ; sinon « Faisable ». Pose maximale et trainée forment un seul groupe (même cause).

## Pistes de calibration

Comparer, sur des sessions réelles, la magnitude des étoiles les plus faibles détectées à SNR 5 dans une pose unitaire avec m_lim prédite, et ajuster `CALIBRATION_MAG` ; mesurer la pose de saturation d'étoiles de magnitude connue pour ajuster `PHOTOMETRIE.eta`.
