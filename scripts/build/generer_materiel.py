"""Catalogue de matériel élargi.

- Caméras astro : générées à partir d'une table des capteurs (dimensions, pixels, puits, bruit de lecture,
  CAN) et de la liste des modèles qui les utilisent (ZWO, QHYCCD, Player One, SVBONY, ToupTek, Altair,
  Atik, Moravian, SBIG).
- Boîtiers photo (reflex et hybrides), télescopes et montures : tables saisies depuis les fiches techniques.
- Objectifs : base Lensfun (CC-BY-SA 3.0), focale, ouverture et monture extraites du nom du modèle.

Toutes les fiches sont au statut « a_verifier ». Les identifiants déjà présents dans data/equipment ne sont
pas régénérés.

Usage : python3 -I scripts/build/generer_materiel.py <dossier_lensfun_xml>
"""
import glob, json, os, re, sys, unicodedata
import xml.etree.ElementTree as ET

racine = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
dossier = os.path.join(racine, 'data', 'equipment')
DATE = '2026-12-06'
GENERES = ('cameras-catalogue.json', 'telescopes-catalogue.json', 'montures-catalogue.json', 'objectifs-lensfun.json')

existants = {}
for f in sorted(os.listdir(dossier)):
    if f.endswith('.json') and f not in GENERES:
        for e in json.load(open(os.path.join(dossier, f)))['equipements']:
            existants[e['id']] = e
ids = set(existants)

def translitterer(s):
    """« Voigtländer » → « Voigtlander », « Görlitz » → « Gorlitz » : les identifiants restent lisibles."""
    s = s.replace('ß', 'ss').replace('×', 'x').replace('–', '-')
    return ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))

def slug(*parts):
    s = translitterer(' '.join(parts)).lower()
    s = s.replace('+', 'plus').replace('/', '-').replace('.', '')
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s

SITES = {
    'ZWO': 'https://www.zwoastro.com', 'QHYCCD': 'https://www.qhyccd.com', 'Player One': 'https://player-one-astronomy.com',
    'SVBONY': 'https://www.svbony.com', 'ToupTek': 'https://www.touptekastro.com', 'Altair': 'https://www.altairastro.com',
    'Atik': 'https://www.atik-cameras.com', 'Moravian': 'https://www.gxccd.com', 'SBIG': 'https://diffractionlimited.com',
    'Canon': 'https://www.canon.fr', 'Nikon': 'https://www.nikon.fr', 'Sony': 'https://www.sony.fr', 'Fujifilm': 'https://www.fujifilm-x.com',
    'Panasonic': 'https://www.panasonic.com', 'OM System': 'https://explore.omsystem.com', 'Olympus': 'https://explore.omsystem.com',
    'Sky-Watcher': 'https://www.skywatcher.com', 'Celestron': 'https://www.celestron.com', 'William Optics': 'https://williamoptics.com',
    'Askar': 'https://www.askarlens.com', 'Takahashi': 'https://www.takahashi-europe.com', 'Explore Scientific': 'https://explorescientific.com',
    'Stellarvue': 'https://www.stellarvue.com', 'TS-Optics': 'https://www.teleskop-express.de', 'GSO': 'https://www.gs-telescope.com',
    'Vixen': 'https://www.vixenoptics.co.jp', 'Meade': 'https://www.meade.com', 'PlaneWave': 'https://planewave.com',
    'iOptron': 'https://www.ioptron.com', 'Rainbow Astro': 'https://rainbowastro.com', 'Losmandy': 'https://www.losmandy.com',
    '10Micron': 'https://www.10micron.eu', 'Software Bisque': 'https://www.bisque.com', 'Pegasus Astro': 'https://pegasusastro.com',
    'Sigma': 'https://www.sigma-global.com', 'Tamron': 'https://www.tamron.com', 'Samyang': 'https://www.samyanglens.com',
    'Tokina': 'https://www.tokinalens.com', 'Zeiss': 'https://www.zeiss.com', 'Leica': 'https://leica-camera.com', 'Pentax': 'https://www.ricoh-imaging.com',
}

def fiche(type_, marque, modele, annee, gamme, specs, statut_ref, usage=None, site=None):
    i = slug(marque, modele)
    if i in ids:
        return None
    ids.add(i)
    e = {'id': i, 'type': type_, 'marque': marque, 'modele': modele, 'annee': annee, 'gamme_prix': gamme, 'specs': specs,
         'liens': {'constructeur': site or SITES.get(marque, 'https://lensfun.github.io/')},
         'source_donnees': {'statut': 'a_verifier', 'reference': statut_ref,
                            'note': 'Fiche générée en lot depuis les caractéristiques publiées ; à revérifier avant usage critique.'},
         'date_verification': DATE}
    if usage:
        e['usage'] = usage
    return e

# --------------------------------------------------------------------------------------------
# Capteurs : largeur, hauteur (mm), résolution, puits (e⁻), bruit de lecture (e⁻, gain usuel), CAN, format
CAPTEURS = {
    'IMX571': (23.5, 15.7, 6248, 4176, 50000, 1.0, 16, 'aps-c'),
    'IMX455': (36.0, 24.0, 9576, 6388, 51400, 1.2, 16, 'plein_format'),
    'IMX461': (43.9, 32.9, 11664, 8750, 50000, 1.0, 16, 'moyen_format'),
    'IMX411': (53.4, 40.0, 14208, 10656, 50000, 1.0, 16, 'moyen_format'),
    'IMX410': (36.0, 24.0, 6072, 4042, 100000, 1.1, 14, 'plein_format'),
    'IMX128': (35.8, 23.9, 6036, 4028, 51000, 2.0, 14, 'plein_format'),
    'IMX071': (23.6, 15.6, 4944, 3284, 46000, 2.3, 14, 'aps-c'),
    'IMX533': (11.31, 11.31, 3008, 3008, 50000, 1.0, 14, '1"'),
    'IMX294': (19.1, 13.0, 4144, 2822, 63700, 1.2, 14, '4/3"'),
    # IMX492 : mode par défaut des caméras (binning 2 × 2 matériel, 4144 × 2822, 14 bits)
    'IMX492': (19.2, 13.0, 4144, 2822, 66000, 1.2, 14, '4/3"'),
    'IMX269': (17.4, 13.0, 5280, 3956, 21000, 1.5, 12, '4/3"'),
    'MN34230': (17.7, 13.4, 4656, 3520, 20000, 1.2, 12, '4/3"'),
    'IMX183': (13.2, 8.8, 5496, 3672, 15000, 1.6, 12, '1"'),
    'IMX585': (11.13, 6.26, 3840, 2160, 47000, 0.8, 12, '1/1.2"'),
    'IMX485': (11.13, 6.26, 3840, 2160, 12000, 0.7, 12, '1/1.2"'),
    'IMX482': (11.13, 6.26, 1920, 1080, 51000, 0.9, 12, '1/1.2"'),
    'IMX174': (11.3, 7.1, 1936, 1216, 32000, 3.5, 12, '1/1.2"'),
    'IMX432': (14.5, 9.9, 1608, 1104, 97000, 2.4, 12, '1.1"'),
    'IMX678': (7.7, 4.3, 3840, 2160, 11000, 0.6, 12, '1/1.8"'),
    'IMX676': (7.1, 7.1, 3552, 3552, 13000, 0.7, 12, '1/1.6"'),
    'IMX664': (7.86, 4.46, 2712, 1538, 38000, 0.8, 12, '1/1.8"'),
    'IMX464': (7.86, 4.46, 2712, 1538, 12000, 0.7, 12, '1/1.8"'),
    'IMX178': (7.4, 5.0, 3096, 2080, 15000, 1.4, 14, '1/1.8"'),
    'IMX568': (6.8, 5.7, 2472, 2064, 10000, 1.0, 12, '1/1.8"'),
    'IMX662': (5.6, 3.2, 1920, 1080, 38000, 0.7, 12, '1/2.8"'),
    'IMX462': (5.6, 3.2, 1920, 1080, 12000, 0.5, 12, '1/2.8"'),
    'IMX290': (5.6, 3.2, 1920, 1080, 14600, 1.0, 12, '1/2.8"'),
    'IMX715': (5.57, 3.13, 3840, 2160, 5700, 0.8, 12, '1/2.8"'),
    'IMX224': (4.9, 3.7, 1304, 976, 19200, 0.8, 12, '1/3"'),
    'AR0130': (4.8, 3.6, 1280, 960, 13000, 4.0, 12, '1/3"'),
    'IMX225': (4.8, 3.6, 1280, 960, None, None, 12, '1/3"'),
    'MT9M034': (4.8, 3.6, 1280, 960, None, None, 12, '1/3"'),
    'KAF-8300': (17.96, 13.52, 3326, 2504, 25500, 8.0, 16, '4/3"'),
    'ICX694': (12.5, 10.0, 2750, 2200, 18000, 5.0, 16, '1"'),
}
CCD = {'KAF-8300', 'ICX694'}
OBSCURITE = {'IMX571': 0.002, 'IMX455': 0.002, 'IMX461': 0.002, 'IMX411': 0.002, 'IMX533': 0.0001, 'IMX410': 0.004, 'KAF-8300': 0.002, 'ICX694': 0.001}

# marque, modèle, capteur, mono, refroidie, gamme, année, connexion, tirage (mm), poids (g), usage
CAMERAS_ASTRO = [
    ('ZWO', 'ASI2600MC Duo', 'IMX571', False, True, 'avance', 2023, 'M42', 17.5, 750, None),
    ('ZWO', 'ASI6200MC Pro', 'IMX455', False, True, 'haut', 2019, 'M54', 17.5, 700, None),
    ('ZWO', 'ASI461MM Pro', 'IMX461', True, True, 'haut', 2023, 'M54', 17.5, 1000, None),
    ('ZWO', 'ASI2400MC Pro', 'IMX410', False, True, 'haut', 2020, 'M54', 17.5, 700, None),
    ('ZWO', 'ASI071MC Pro', 'IMX071', False, True, 'moyen', 2017, 'M42', 17.5, 700, None),
    ('ZWO', 'ASI533MM Pro', 'IMX533', True, True, 'moyen', 2022, 'M42', 17.5, 470, None),
    ('ZWO', 'ASI294MM Pro', 'IMX492', True, True, 'moyen', 2020, 'M42', 17.5, 410, None),
    ('ZWO', 'ASI1600MM Pro', 'MN34230', True, True, 'moyen', 2016, 'M42', 6.5, 410, None),
    ('ZWO', 'ASI183MC Pro', 'IMX183', False, True, 'moyen', 2017, 'M42', 17.5, 410, None),
    ('ZWO', 'ASI183MC', 'IMX183', False, False, 'entree', 2017, 'M42', 12.5, 120, None),
    ('ZWO', 'ASI183MM', 'IMX183', True, False, 'entree', 2017, 'M42', 12.5, 120, None),
    ('ZWO', 'ASI585MC Pro', 'IMX585', False, True, 'moyen', 2023, 'M42', 17.5, 410, None),
    ('ZWO', 'ASI585MM Pro', 'IMX585', True, True, 'moyen', 2024, 'M42', 17.5, 410, None),
    ('ZWO', 'ASI485MC', 'IMX485', False, False, 'entree', 2021, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI482MC', 'IMX482', False, False, 'entree', 2021, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI678MC', 'IMX678', False, False, 'entree', 2022, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI678MM', 'IMX678', True, False, 'entree', 2023, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI676MC', 'IMX676', False, False, 'entree', 2023, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI664MC', 'IMX664', False, False, 'entree', 2023, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI662MC', 'IMX662', False, False, 'entree', 2022, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI462MC', 'IMX462', False, False, 'entree', 2020, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI290MM Mini', 'IMX290', True, False, 'entree', 2017, '1.25"', None, 60, 'guidage'),
    ('ZWO', 'ASI290MC', 'IMX290', False, False, 'entree', 2016, 'M42', 12.5, 120, None),
    ('ZWO', 'ASI715MC', 'IMX715', False, False, 'entree', 2023, 'M42', 12.5, 126, None),
    ('ZWO', 'ASI174MM', 'IMX174', True, False, 'moyen', 2015, 'M42', 12.5, 140, None),
    ('ZWO', 'ASI174MM Mini', 'IMX174', True, False, 'entree', 2018, '1.25"', None, 60, 'guidage'),
    ('ZWO', 'ASI178MM', 'IMX178', True, False, 'entree', 2016, 'M42', 12.5, 120, None),
    ('ZWO', 'ASI178MC', 'IMX178', False, False, 'entree', 2016, 'M42', 12.5, 120, None),
    ('ZWO', 'ASI432MM', 'IMX432', True, False, 'moyen', 2020, 'M42', 12.5, 140, None),
    ('ZWO', 'ASI120MC-S', 'AR0130', False, False, 'entree', 2016, '1.25"', None, 100, None),
    ('QHYCCD', 'QHY268C', 'IMX571', False, True, 'avance', 2020, 'M54', 17.5, 900, None),
    ('QHYCCD', 'QHY268M', 'IMX571', True, True, 'avance', 2020, 'M54', 17.5, 900, None),
    ('QHYCCD', 'QHY600M', 'IMX455', True, True, 'haut', 2019, 'M54', 17.5, 1200, None),
    ('QHYCCD', 'QHY600C', 'IMX455', False, True, 'haut', 2020, 'M54', 17.5, 1200, None),
    ('QHYCCD', 'QHY461M', 'IMX461', True, True, 'haut', 2021, 'M54', 17.5, 1500, None),
    ('QHYCCD', 'QHY411M', 'IMX411', True, True, 'haut', 2021, 'M54', 17.5, 2000, None),
    ('QHYCCD', 'QHY410C', 'IMX410', False, True, 'haut', 2020, 'M54', 17.5, 900, None),
    ('QHYCCD', 'QHY128C', 'IMX128', False, True, 'avance', 2017, 'M54', 17.5, 900, None),
    ('QHYCCD', 'QHY168C', 'IMX071', False, True, 'moyen', 2016, 'M54', 17.5, 800, None),
    ('QHYCCD', 'QHY533C', 'IMX533', False, True, 'moyen', 2020, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY533M', 'IMX533', True, True, 'moyen', 2021, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY294C Pro', 'IMX294', False, True, 'moyen', 2019, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY294M Pro', 'IMX492', True, True, 'moyen', 2019, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY183M', 'IMX183', True, True, 'moyen', 2017, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY183C', 'IMX183', False, True, 'moyen', 2017, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY163M', 'MN34230', True, True, 'moyen', 2016, 'M54', 17.5, 600, None),
    ('QHYCCD', 'QHY5III585C', 'IMX585', False, False, 'entree', 2022, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III678C', 'IMX678', False, False, 'entree', 2022, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III715C', 'IMX715', False, False, 'entree', 2023, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III462C', 'IMX462', False, False, 'entree', 2020, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III224C', 'IMX224', False, False, 'entree', 2019, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III178M', 'IMX178', True, False, 'entree', 2019, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III174M', 'IMX174', True, False, 'moyen', 2019, 'M42', 12.5, 150, None),
    ('QHYCCD', 'QHY5III290M', 'IMX290', True, False, 'entree', 2019, '1.25"', None, 110, 'guidage'),
    ('QHYCCD', 'QHY5L-II-M', 'MT9M034', True, False, 'entree', 2014, '1.25"', None, 70, 'guidage'),
    ('Player One', 'Poseidon-C Pro', 'IMX571', False, True, 'avance', 2022, 'M42', 17.5, 800, None),
    ('Player One', 'Poseidon-M Pro', 'IMX571', True, True, 'avance', 2022, 'M42', 17.5, 800, None),
    ('Player One', 'Zeus 455M Pro', 'IMX455', True, True, 'haut', 2023, 'M54', 17.5, 1100, None),
    ('Player One', 'Zeus 455C Pro', 'IMX455', False, True, 'haut', 2023, 'M54', 17.5, 1100, None),
    ('Player One', 'Ares-C Pro', 'IMX533', False, True, 'moyen', 2022, 'M42', 17.5, 650, None),
    ('Player One', 'Ares-M Pro', 'IMX533', True, True, 'moyen', 2022, 'M42', 17.5, 650, None),
    ('Player One', 'Uranus-C', 'IMX585', False, False, 'entree', 2022, 'M42', 12.5, 140, None),
    ('Player One', 'Uranus-C Pro', 'IMX585', False, True, 'moyen', 2023, 'M42', 17.5, 450, None),
    ('Player One', 'Neptune-C II', 'IMX464', False, False, 'entree', 2021, 'M42', 12.5, 140, None),
    ('Player One', 'Mars-C II', 'IMX662', False, False, 'entree', 2022, 'M42', 12.5, 140, None),
    ('Player One', 'Mars-M', 'IMX290', True, False, 'entree', 2021, 'M42', 12.5, 140, None),
    ('Player One', 'Apollo-M MAX', 'IMX432', True, False, 'moyen', 2022, 'M42', 12.5, 200, None),
    ('SVBONY', 'SV605CC', 'IMX533', False, True, 'moyen', 2021, 'M42', 17.5, 630, None),
    ('SVBONY', 'SV605MC', 'IMX533', True, True, 'moyen', 2022, 'M42', 17.5, 630, None),
    ('SVBONY', 'SV405CC', 'IMX294', False, True, 'moyen', 2021, 'M42', 17.5, 630, None),
    ('SVBONY', 'SV705C', 'IMX585', False, False, 'entree', 2022, 'M42', 12.5, 140, None),
    ('SVBONY', 'SV905C', 'IMX225', False, False, 'entree', 2021, 'M42', 12.5, 100, None),
    ('SVBONY', 'SV305 Pro', 'IMX290', False, False, 'entree', 2020, '1.25"', None, 100, None),
    ('ToupTek', 'ATR2600C', 'IMX571', False, True, 'avance', 2021, 'M42', 17.5, 900, None),
    ('ToupTek', 'ATR2600M', 'IMX571', True, True, 'avance', 2021, 'M42', 17.5, 900, None),
    ('ToupTek', 'ATR533C', 'IMX533', False, True, 'moyen', 2021, 'M42', 17.5, 700, None),
    ('Altair', 'Hypercam 26C', 'IMX571', False, True, 'avance', 2021, 'M42', 17.5, 900, None),
    ('Altair', 'Hypercam 533C', 'IMX533', False, True, 'moyen', 2021, 'M42', 17.5, 700, None),
    ('Atik', 'Apx26', 'IMX571', True, True, 'haut', 2022, 'M54', 17.5, 1200, None),
    ('Atik', 'Apx60', 'IMX455', True, True, 'haut', 2022, 'M54', 17.5, 1400, None),
    ('Atik', 'Horizon II', 'MN34230', True, True, 'moyen', 2019, 'M42', 13, 650, None),
    ('Atik', '383L+', 'KAF-8300', True, True, 'avance', 2011, 'M42', 17.5, 1000, None),
    ('Atik', '460EX', 'ICX694', True, True, 'avance', 2012, 'M42', 13, 600, None),
    ('Moravian', 'C3-26000', 'IMX571', True, True, 'haut', 2021, 'M54', 17.5, 1500, None),
    ('Moravian', 'C3-61000', 'IMX455', True, True, 'haut', 2021, 'M54', 17.5, 1600, None),
    ('SBIG', 'STF-8300M', 'KAF-8300', True, True, 'avance', 2011, 'M42', 17.5, 800, None),
]

def camera_astro(marque, modele, cap, mono, froid, gamme, annee, cnx, tirage, poids, usage):
    w, hh, rx, ry, puits, rn, adc, fmt = CAPTEURS[cap]
    marque_capt = 'Kodak/ON Semi' if cap.startswith('KAF') else 'Panasonic' if cap.startswith('MN') else 'Aptina' if cap.startswith(('AR', 'MT')) else 'Sony'
    return fiche('camera', marque, modele, annee, gamme, {
        'categorie': 'astro_ccd' if cap in CCD else 'astro_cmos',
        'capteur': {'nom': f'{marque_capt} {cap}{" (mono)" if mono else ""}', 'largeur_mm': w, 'hauteur_mm': hh},
        'pixel_um': round(w * 1000 / rx, 2), 'resolution_px': [rx, ry],
        'format': 'm43' if fmt == '4/3"' else fmt, 'couleur': not mono, 'refroidie': froid,
        'bruit_lecture_e': rn, 'capacite_puits_e': puits, 'courant_obscurite_e_s': OBSCURITE.get(cap) if froid else None,
        'adc_bits': adc, 'connexion': cnx, 'tirage_capteur_mm': tirage, 'poids_g': poids,
    }, f'Caractéristiques publiées du capteur {cap} et du modèle, saisies en lot et non revérifiées une à une', usage)

# Boîtiers : marque, modèle, catégorie, largeur, hauteur, résolution, monture, poids (g), année, gamme, capteur
TIRAGE = {'EF': 44.0, 'RF': 20.0, 'F': 46.5, 'Z': 16.0, 'E': 18.0, 'MFT': 19.25, 'X': 17.7, 'L': 20.0}
FF, APSC_C, APSC, M43 = (36.0, 24.0), (22.3, 14.9), (23.5, 15.6), (17.3, 13.0)
BOITIERS = [
    ('Canon', 'EOS 5D Mark II', 'reflex', FF, (5616, 3744), 'EF', 810, 2008, 'moyen', 'CMOS 21,1 Mpx'),
    ('Canon', 'EOS 5D Mark III', 'reflex', FF, (5760, 3840), 'EF', 950, 2012, 'moyen', 'CMOS 22,3 Mpx'),
    ('Canon', 'EOS 5D Mark IV', 'reflex', FF, (6720, 4480), 'EF', 890, 2016, 'avance', 'CMOS 30,4 Mpx'),
    ('Canon', 'EOS 6D Mark II', 'reflex', FF, (6240, 4160), 'EF', 765, 2017, 'moyen', 'CMOS 26,2 Mpx'),
    ('Canon', 'EOS R', 'hybride', FF, (6720, 4480), 'RF', 660, 2018, 'moyen', 'CMOS 30,3 Mpx'),
    ('Canon', 'EOS RP', 'hybride', FF, (6240, 4160), 'RF', 485, 2019, 'entree', 'CMOS 26,2 Mpx'),
    ('Canon', 'EOS R5', 'hybride', FF, (8192, 5464), 'RF', 738, 2020, 'haut', 'CMOS 45 Mpx'),
    ('Canon', 'EOS R6', 'hybride', FF, (5472, 3648), 'RF', 680, 2020, 'avance', 'CMOS 20,1 Mpx'),
    ('Canon', 'EOS R6 Mark II', 'hybride', FF, (6000, 4000), 'RF', 670, 2022, 'avance', 'CMOS 24,2 Mpx'),
    ('Canon', 'EOS R8', 'hybride', FF, (6000, 4000), 'RF', 461, 2023, 'moyen', 'CMOS 24,2 Mpx'),
    ('Canon', 'EOS R7', 'hybride', APSC_C, (6960, 4640), 'RF', 612, 2022, 'moyen', 'CMOS APS-C 32,5 Mpx'),
    ('Canon', 'EOS R10', 'hybride', APSC_C, (6000, 4000), 'RF', 429, 2022, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Canon', 'EOS R50', 'hybride', APSC_C, (6000, 4000), 'RF', 375, 2023, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Canon', 'EOS 7D Mark II', 'reflex', APSC_C, (5472, 3648), 'EF', 910, 2014, 'moyen', 'CMOS APS-C 20,2 Mpx'),
    ('Canon', 'EOS 90D', 'reflex', APSC_C, (6960, 4640), 'EF', 701, 2019, 'moyen', 'CMOS APS-C 32,5 Mpx'),
    ('Canon', 'EOS 80D', 'reflex', APSC_C, (6000, 4000), 'EF', 730, 2016, 'moyen', 'CMOS APS-C 24,2 Mpx'),
    ('Canon', 'EOS 77D', 'reflex', APSC_C, (6000, 4000), 'EF', 540, 2017, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Canon', 'EOS 60D', 'reflex', APSC_C, (5184, 3456), 'EF', 755, 2010, 'entree', 'CMOS APS-C 18 Mpx'),
    ('Canon', 'EOS 60Da', 'reflex', APSC_C, (5184, 3456), 'EF', 755, 2012, 'moyen', 'CMOS APS-C 18 Mpx (filtre IR modifié Hα)'),
    ('Canon', 'EOS 600D', 'reflex', APSC_C, (5184, 3456), 'EF', 570, 2011, 'entree', 'CMOS APS-C 18 Mpx'),
    ('Canon', 'EOS 700D', 'reflex', APSC_C, (5184, 3456), 'EF', 580, 2013, 'entree', 'CMOS APS-C 18 Mpx'),
    ('Canon', 'EOS 750D', 'reflex', APSC_C, (6000, 4000), 'EF', 555, 2015, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Canon', 'EOS 800D', 'reflex', APSC_C, (6000, 4000), 'EF', 532, 2017, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Canon', 'EOS 850D', 'reflex', APSC_C, (6000, 4000), 'EF', 515, 2020, 'entree', 'CMOS APS-C 24,1 Mpx'),
    ('Canon', 'EOS 250D', 'reflex', APSC_C, (6000, 4000), 'EF', 449, 2019, 'entree', 'CMOS APS-C 24,1 Mpx'),
    ('Canon', 'EOS 1200D', 'reflex', APSC_C, (5184, 3456), 'EF', 480, 2014, 'entree', 'CMOS APS-C 18 Mpx'),
    ('Canon', 'EOS 1300D', 'reflex', APSC_C, (5184, 3456), 'EF', 485, 2016, 'entree', 'CMOS APS-C 18 Mpx'),
    ('Canon', 'EOS 4000D', 'reflex', APSC_C, (5184, 3456), 'EF', 436, 2018, 'entree', 'CMOS APS-C 18 Mpx'),
    ('Nikon', 'D600', 'reflex', (35.9, 24.0), (6016, 4016), 'F', 850, 2012, 'moyen', 'CMOS 24,3 Mpx'),
    ('Nikon', 'D610', 'reflex', (35.9, 24.0), (6016, 4016), 'F', 850, 2013, 'moyen', 'CMOS 24,3 Mpx'),
    ('Nikon', 'D750', 'reflex', (35.9, 24.0), (6016, 4016), 'F', 840, 2014, 'moyen', 'CMOS 24,3 Mpx'),
    ('Nikon', 'D780', 'reflex', (35.9, 23.9), (6048, 4024), 'F', 840, 2020, 'avance', 'CMOS BSI 24,5 Mpx'),
    ('Nikon', 'D810', 'reflex', (35.9, 24.0), (7360, 4912), 'F', 980, 2014, 'avance', 'CMOS 36,3 Mpx'),
    ('Nikon', 'D850', 'reflex', (35.9, 23.9), (8256, 5504), 'F', 1005, 2017, 'haut', 'CMOS BSI 45,7 Mpx'),
    ('Nikon', 'D7500', 'reflex', (23.5, 15.7), (5568, 3712), 'F', 720, 2017, 'moyen', 'CMOS APS-C 20,9 Mpx'),
    ('Nikon', 'D7200', 'reflex', (23.5, 15.6), (6000, 4000), 'F', 765, 2015, 'moyen', 'CMOS APS-C 24,2 Mpx'),
    ('Nikon', 'D5600', 'reflex', (23.5, 15.6), (6000, 4000), 'F', 465, 2016, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Nikon', 'D5300', 'reflex', (23.5, 15.6), (6000, 4000), 'F', 480, 2013, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Nikon', 'D3500', 'reflex', (23.5, 15.6), (6000, 4000), 'F', 415, 2018, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Nikon', 'Z5', 'hybride', (35.9, 24.0), (6016, 4016), 'Z', 675, 2020, 'moyen', 'CMOS 24,3 Mpx'),
    ('Nikon', 'Z6', 'hybride', (35.9, 23.9), (6048, 4024), 'Z', 675, 2018, 'moyen', 'CMOS BSI 24,5 Mpx'),
    ('Nikon', 'Z6III', 'hybride', (35.9, 23.9), (6048, 4032), 'Z', 760, 2024, 'avance', 'CMOS partiellement empilé 24,5 Mpx'),
    ('Nikon', 'Z7', 'hybride', (35.9, 23.9), (8256, 5504), 'Z', 675, 2018, 'avance', 'CMOS BSI 45,7 Mpx'),
    ('Nikon', 'Z7 II', 'hybride', (35.9, 23.9), (8256, 5504), 'Z', 705, 2020, 'avance', 'CMOS BSI 45,7 Mpx'),
    ('Nikon', 'Z8', 'hybride', (35.9, 23.9), (8256, 5504), 'Z', 910, 2023, 'haut', 'CMOS empilé 45,7 Mpx'),
    ('Nikon', 'Zf', 'hybride', (35.9, 23.9), (6048, 4032), 'Z', 710, 2023, 'avance', 'CMOS BSI 24,5 Mpx'),
    ('Nikon', 'Z50', 'hybride', (23.5, 15.7), (5568, 3712), 'Z', 450, 2019, 'entree', 'CMOS APS-C 20,9 Mpx'),
    ('Nikon', 'Z fc', 'hybride', (23.5, 15.7), (5568, 3712), 'Z', 445, 2021, 'entree', 'CMOS APS-C 20,9 Mpx'),
    ('Sony', 'Alpha 7 II', 'hybride', (35.8, 23.9), (6000, 4000), 'E', 599, 2014, 'entree', 'CMOS 24,3 Mpx'),
    ('Sony', 'Alpha 7 IV', 'hybride', (35.9, 23.9), (7008, 4672), 'E', 658, 2021, 'avance', 'CMOS BSI 33 Mpx'),
    ('Sony', 'Alpha 7C', 'hybride', (35.6, 23.8), (6000, 4000), 'E', 509, 2020, 'moyen', 'CMOS BSI 24,2 Mpx'),
    ('Sony', 'Alpha 7C II', 'hybride', (35.9, 23.9), (7008, 4672), 'E', 514, 2023, 'avance', 'CMOS BSI 33 Mpx'),
    ('Sony', 'Alpha 7R II', 'hybride', (35.9, 24.0), (7952, 5304), 'E', 625, 2015, 'moyen', 'CMOS BSI 42,4 Mpx'),
    ('Sony', 'Alpha 7R III', 'hybride', (35.9, 24.0), (7952, 5304), 'E', 657, 2017, 'avance', 'CMOS BSI 42,4 Mpx'),
    ('Sony', 'Alpha 7R IV', 'hybride', (35.7, 23.8), (9504, 6336), 'E', 665, 2019, 'haut', 'CMOS BSI 61 Mpx'),
    ('Sony', 'Alpha 7R V', 'hybride', (35.7, 23.8), (9504, 6336), 'E', 723, 2022, 'haut', 'CMOS BSI 61 Mpx'),
    ('Sony', 'Alpha 7S II', 'hybride', (35.6, 23.8), (4240, 2832), 'E', 627, 2015, 'avance', 'CMOS 12,2 Mpx'),
    ('Sony', 'Alpha 9', 'hybride', (35.6, 23.8), (6000, 4000), 'E', 673, 2017, 'haut', 'CMOS empilé 24,2 Mpx'),
    ('Sony', 'Alpha 1', 'hybride', (35.9, 24.0), (8640, 5760), 'E', 737, 2021, 'haut', 'CMOS empilé 50,1 Mpx'),
    ('Sony', 'Alpha 6000', 'hybride', (23.5, 15.6), (6000, 4000), 'E', 344, 2014, 'entree', 'CMOS APS-C 24,3 Mpx'),
    ('Sony', 'Alpha 6400', 'hybride', (23.5, 15.6), (6000, 4000), 'E', 403, 2019, 'entree', 'CMOS APS-C 24,2 Mpx'),
    ('Sony', 'Alpha 6600', 'hybride', (23.5, 15.6), (6000, 4000), 'E', 503, 2019, 'moyen', 'CMOS APS-C 24,2 Mpx'),
    ('Sony', 'Alpha 6700', 'hybride', (23.3, 15.5), (6192, 4128), 'E', 493, 2023, 'moyen', 'CMOS BSI APS-C 26 Mpx'),
    ('Fujifilm', 'X-T2', 'hybride', (23.5, 15.6), (6000, 4000), 'X', 507, 2016, 'moyen', 'X-Trans CMOS III 24,3 Mpx'),
    ('Fujifilm', 'X-T3', 'hybride', (23.5, 15.6), (6240, 4160), 'X', 539, 2018, 'moyen', 'X-Trans CMOS 4 26,1 Mpx'),
    ('Fujifilm', 'X-T4', 'hybride', (23.5, 15.6), (6240, 4160), 'X', 607, 2020, 'avance', 'X-Trans CMOS 4 26,1 Mpx'),
    ('Fujifilm', 'X-T30 II', 'hybride', (23.5, 15.6), (6240, 4160), 'X', 378, 2021, 'entree', 'X-Trans CMOS 4 26,1 Mpx'),
    ('Fujifilm', 'X-S10', 'hybride', (23.5, 15.6), (6240, 4160), 'X', 465, 2020, 'moyen', 'X-Trans CMOS 4 26,1 Mpx'),
    ('Fujifilm', 'X-S20', 'hybride', (23.5, 15.6), (6240, 4160), 'X', 491, 2023, 'moyen', 'X-Trans CMOS 4 26,1 Mpx'),
    ('Fujifilm', 'X-T5', 'hybride', (23.5, 15.6), (7728, 5152), 'X', 557, 2022, 'avance', 'X-Trans CMOS 5 HR 40,2 Mpx'),
    ('Fujifilm', 'X-H2', 'hybride', (23.5, 15.6), (7728, 5152), 'X', 660, 2022, 'avance', 'X-Trans CMOS 5 HR 40,2 Mpx'),
    ('Panasonic', 'Lumix S5', 'hybride', (35.6, 23.8), (6000, 4000), 'L', 714, 2020, 'moyen', 'CMOS 24,2 Mpx'),
    ('Panasonic', 'Lumix S5 II', 'hybride', (35.6, 23.8), (6000, 4000), 'L', 740, 2023, 'avance', 'CMOS 24,2 Mpx'),
    ('Panasonic', 'Lumix S1R', 'hybride', (36.0, 24.0), (8368, 5584), 'L', 1020, 2019, 'haut', 'CMOS 47,3 Mpx'),
    ('Panasonic', 'Lumix GH5', 'hybride', M43, (5184, 3888), 'MFT', 725, 2017, 'moyen', 'Live MOS 20,3 Mpx'),
    ('Panasonic', 'Lumix GH6', 'hybride', M43, (5776, 4336), 'MFT', 823, 2022, 'avance', 'Live MOS 25,2 Mpx'),
    ('Panasonic', 'Lumix G9', 'hybride', M43, (5184, 3888), 'MFT', 658, 2017, 'moyen', 'Live MOS 20,3 Mpx'),
    ('Panasonic', 'Lumix G80', 'hybride', M43, (4592, 3448), 'MFT', 505, 2016, 'entree', 'Live MOS 16 Mpx'),
    ('OM System', 'OM-1', 'hybride', M43, (5184, 3888), 'MFT', 599, 2022, 'avance', 'Live MOS empilé 20,4 Mpx'),
    ('OM System', 'OM-5', 'hybride', M43, (5184, 3888), 'MFT', 414, 2022, 'moyen', 'Live MOS 20,4 Mpx'),
    ('Olympus', 'OM-D E-M1 Mark III', 'hybride', M43, (5184, 3888), 'MFT', 580, 2020, 'avance', 'Live MOS 20,4 Mpx'),
    ('Olympus', 'OM-D E-M5 Mark III', 'hybride', M43, (5184, 3888), 'MFT', 414, 2019, 'moyen', 'Live MOS 20,4 Mpx'),
    ('Olympus', 'OM-D E-M10 Mark IV', 'hybride', M43, (5184, 3888), 'MFT', 383, 2020, 'entree', 'Live MOS 20,3 Mpx'),
    ('Olympus', 'OM-D E-M10 Mark II', 'hybride', M43, (4608, 3456), 'MFT', 390, 2015, 'entree', 'Live MOS 16,1 Mpx'),
]

RAW_12_BITS = {'D3500', 'Alpha 6000'}   # boîtiers d'entrée de gamme sans RAW 14 bits

def boitier(marque, modele, cat, dim, res, mt, poids, annee, gamme, nom):
    w, hh = dim
    fmt = 'plein_format' if w > 30 else 'm43' if w < 20 else 'aps-c'
    return fiche('camera', marque, modele, annee, gamme, {
        'categorie': cat, 'capteur': {'nom': nom, 'largeur_mm': w, 'hauteur_mm': hh},
        'pixel_um': round(w * 1000 / res[0], 2), 'resolution_px': list(res), 'format': fmt, 'couleur': True, 'refroidie': False,
        'bruit_lecture_e': None, 'capacite_puits_e': None, 'courant_obscurite_e_s': None, 'adc_bits': 12 if mt == 'MFT' or modele in RAW_12_BITS else 14,
        'connexion': mt, 'tirage_capteur_mm': TIRAGE[mt], 'poids_g': poids,
    }, 'Caractéristiques publiées par le constructeur, saisies en lot et non revérifiées une à une')

# Télescopes : marque, modèle, type, D, F, correction, cercle image, obstruction %, sortie, poids (kg), gamme, année
R, N, SC, RC, MC, RA = 'refracteur', 'newtonien', 'schmidt_cassegrain', 'ritchey_chretien', 'maksutov_cassegrain', 'rasa'
DK = 'dall_kirkham'
NC, IN, AU = 'necessite_correcteur', 'integre', 'aucune'
TELESCOPES = [
    ('Sky-Watcher', 'Evostar 100ED', R, 100, 900, NC, None, None, '2"', 4.2, 'moyen', 2008),
    ('Sky-Watcher', 'Evostar 120ED', R, 120, 900, NC, None, None, '2"', 7.3, 'avance', 2010),
    ('Sky-Watcher', 'Evostar 150ED', R, 150, 1200, NC, None, None, '2"', 11.5, 'haut', 2013),
    ('Sky-Watcher', 'Evolux 62ED', R, 62, 400, NC, None, None, '2"', 2.2, 'entree', 2023),
    ('Sky-Watcher', 'Evolux 82ED', R, 82, 530, NC, None, None, '2"', 3.2, 'moyen', 2023),
    ('Sky-Watcher', 'Esprit 80ED', R, 80, 400, IN, 44, None, 'M48', 3.6, 'avance', 2014),
    ('Sky-Watcher', 'Esprit 120ED', R, 120, 840, IN, 44, None, 'M48', 7.6, 'haut', 2014),
    ('Sky-Watcher', 'Esprit 150ED', R, 150, 1050, IN, 44, None, 'M48', 12.5, 'haut', 2014),
    ('Sky-Watcher', 'Startravel 80', R, 80, 400, AU, None, None, '1.25"', 1.6, 'entree', 2005),
    ('Sky-Watcher', 'Startravel 102', R, 102, 500, AU, None, None, '2"', 2.6, 'entree', 2005),
    ('Sky-Watcher', '130PDS', N, 130, 650, NC, None, 36, '2"', 4.0, 'entree', 2013),
    ('Sky-Watcher', '250PDS', N, 254, 1200, NC, None, 27, '2"', 11.0, 'moyen', 2013),
    ('Sky-Watcher', 'Quattro 150P', N, 150, 600, NC, None, 36, '2"', 5.5, 'moyen', 2013),
    ('Sky-Watcher', 'Quattro 200P', N, 200, 800, NC, None, 35, '2"', 8.5, 'moyen', 2013),
    ('Sky-Watcher', 'Quattro 250P', N, 254, 1000, NC, None, 33, '2"', 12.0, 'avance', 2013),
    ('Sky-Watcher', 'Quattro 300P', N, 305, 1200, NC, None, 32, '2"', 17.0, 'avance', 2013),
    ('Sky-Watcher', 'Skymax 90', MC, 90, 1250, AU, None, None, '1.25"', 1.6, 'entree', 2006),
    ('Sky-Watcher', 'Skymax 102', MC, 102, 1300, AU, None, None, '1.25"', 1.9, 'entree', 2006),
    ('Sky-Watcher', 'Skymax 150 Pro', MC, 150, 1800, AU, None, None, '2"', 5.6, 'moyen', 2012),
    ('Sky-Watcher', 'Skymax 180 Pro', MC, 180, 2700, AU, None, None, '2"', 7.0, 'moyen', 2012),
    ('Celestron', 'C5', SC, 127, 1250, AU, None, 31, 'SCT', 2.7, 'entree', 2005),
    ('Celestron', 'C6', SC, 150, 1500, AU, None, 33, 'SCT', 4.5, 'entree', 2006),
    ('Celestron', 'C9.25', SC, 235, 2350, AU, None, 36, 'SCT', 9.5, 'moyen', 2002),
    ('Celestron', 'C11', SC, 279, 2800, AU, None, 34, 'SCT', 12.5, 'avance', 2002),
    ('Celestron', 'C14', SC, 356, 3910, AU, None, 32, 'SCT', 20.9, 'haut', 2002),
    ('Celestron', 'EdgeHD 9.25', SC, 235, 2350, IN, 42, 36, 'SCT', 9.5, 'avance', 2010),
    ('Celestron', 'EdgeHD 11', SC, 279, 2800, IN, 42, 34, 'SCT', 12.7, 'haut', 2010),
    ('Celestron', 'EdgeHD 14', SC, 356, 3910, IN, 52, 32, 'SCT', 20.6, 'haut', 2010),
    ('Celestron', 'RASA 11 V2', RA, 279, 620, IN, 43, 41, 'M48', 19.0, 'haut', 2018),
    ('Celestron', 'RASA 36', RA, 356, 790, IN, 52, 41, 'M54', 34.0, 'haut', 2021),
    ('Celestron', 'Omni XLT 102', R, 102, 1000, AU, None, None, '1.25"', 3.0, 'entree', 2008),
    ('Celestron', 'Omni XLT 120', R, 120, 1000, AU, None, None, '2"', 4.5, 'entree', 2008),
    ('William Optics', 'RedCat 61', R, 61, 300, IN, 44, None, 'M48', 2.1, 'moyen', 2022),
    ('William Optics', 'RedCat 71', R, 71, 350, IN, 44, None, 'M48', 2.4, 'moyen', 2021),
    ('William Optics', 'Pleiades 68', R, 68, 260, IN, 44, None, 'M48', 3.3, 'avance', 2022),
    ('William Optics', 'Zenithstar 73 III', R, 73, 430, NC, None, None, '2"', 2.2, 'moyen', 2019),
    ('William Optics', 'Zenithstar 81', R, 81, 559, NC, None, None, '2"', 2.6, 'moyen', 2021),
    ('William Optics', 'GT81 IV', R, 81, 478, NC, None, None, '2"', 3.2, 'avance', 2019),
    ('William Optics', 'GT102', R, 102, 703, NC, None, None, '2"', 4.8, 'avance', 2019),
    ('William Optics', 'FLT 91', R, 91, 540, NC, None, None, '2"', 4.2, 'avance', 2016),
    ('William Optics', 'FLT 120', R, 120, 780, NC, None, None, '2"', 7.0, 'haut', 2016),
    ('William Optics', 'FLT 132', R, 132, 925, NC, None, None, '2"', 8.0, 'haut', 2016),
    ('Askar', 'FMA180 Pro', R, 40, 180, IN, 30, None, 'M48', 0.7, 'entree', 2021),
    ('Askar', 'FMA230', R, 50, 230, IN, 30, None, 'M48', 0.9, 'entree', 2022),
    ('Askar', 'FRA300 Pro', R, 60, 300, IN, 44, None, 'M48', 2.2, 'moyen', 2021),
    ('Askar', 'FRA500', R, 90, 500, IN, 44, None, 'M48', 4.3, 'avance', 2021),
    ('Askar', 'FRA600', R, 108, 600, IN, 44, None, 'M48', 5.9, 'avance', 2020),
    ('Askar', 'SQA55', R, 55, 264, IN, 44, None, 'M48', 1.9, 'moyen', 2023),
    ('Askar', '103APO', R, 103, 700, NC, None, None, '2"', 4.2, 'avance', 2022),
    ('Askar', '120APO', R, 120, 840, NC, None, None, '2"', 6.5, 'avance', 2022),
    ('Askar', '140APO', R, 140, 980, NC, None, None, '2"', 9.5, 'haut', 2022),
    ('Askar', '130PHQ', R, 130, 1000, IN, 44, None, 'M48', 7.5, 'haut', 2022),
    ('Askar', '151PHQ', R, 151, 1057, IN, 44, None, 'M48', 10.5, 'haut', 2022),
    ('Takahashi', 'FSQ-85EDP', R, 85, 450, IN, 44, None, 'M48', 3.8, 'haut', 2016),
    ('Takahashi', 'FSQ-106EDX4', R, 106, 530, IN, 88, None, 'M48', 6.6, 'haut', 2012),
    ('Takahashi', 'FSQ-130ED', R, 130, 650, IN, 88, None, 'M54', 12.0, 'haut', 2022),
    ('Takahashi', 'FOA-60', R, 60, 530, NC, None, None, '2"', 2.0, 'avance', 2017),
    ('Takahashi', 'FC-76DCU', R, 76, 570, NC, None, None, '2"', 2.5, 'avance', 2017),
    ('Takahashi', 'FC-100DZ', R, 100, 800, NC, None, None, '2"', 4.1, 'haut', 2018),
    ('Takahashi', 'TOA-130NFB', R, 130, 1000, NC, None, None, '2"', 9.5, 'haut', 2003),
    ('Takahashi', 'Epsilon-130D', N, 130, 430, IN, 44, 49, 'M48', 5.1, 'haut', 2014),
    ('Takahashi', 'Epsilon-160ED', N, 160, 530, IN, 44, 41, 'M48', 6.4, 'haut', 2018),
    ('Explore Scientific', 'ED80 FCD100', R, 80, 480, NC, None, None, '2"', 3.0, 'moyen', 2018),
    ('Explore Scientific', 'ED102 FCD100', R, 102, 714, NC, None, None, '2"', 4.4, 'moyen', 2018),
    ('Explore Scientific', 'ED127 FCD100', R, 127, 952, NC, None, None, '2"', 7.5, 'avance', 2018),
    ('Explore Scientific', 'ED152 FCD100', R, 152, 1216, NC, None, None, '2"', 12.0, 'haut', 2018),
    ('Stellarvue', 'SVX80T', R, 80, 480, NC, None, None, '2"', 3.4, 'avance', 2016),
    ('Stellarvue', 'SVX102T', R, 102, 714, NC, None, None, '2"', 5.0, 'haut', 2016),
    ('Stellarvue', 'SVX130T', R, 130, 910, NC, None, None, '2"', 7.7, 'haut', 2016),
    ('Stellarvue', 'SVX152T', R, 152, 1200, NC, None, None, '2"', 11.3, 'haut', 2016),
    ('TS-Optics', 'Photoline 80/480', R, 80, 480, NC, None, None, '2"', 3.0, 'moyen', 2014),
    ('TS-Optics', 'Photoline 102/714', R, 102, 714, NC, None, None, '2"', 4.6, 'moyen', 2014),
    ('TS-Optics', 'Photoline 115/800', R, 115, 800, NC, None, None, '2"', 5.5, 'avance', 2014),
    ('TS-Optics', 'Photoline 130/910', R, 130, 910, NC, None, None, '2"', 7.3, 'avance', 2014),
    ('TS-Optics', 'ONTC 8" f/4', N, 203, 800, NC, None, 33, '2"', 9.0, 'avance', 2015),
    ('GSO', 'RC10', RC, 254, 2000, NC, None, 47, '2"', 13.6, 'avance', 2010),
    ('GSO', 'RC12', RC, 305, 2432, NC, None, 44, '2"', 20.0, 'haut', 2010),
    ('GSO', 'Newton 6" f/4', N, 152, 608, NC, None, 38, '2"', 5.0, 'entree', 2012),
    ('GSO', 'Newton 8" f/4', N, 203, 800, NC, None, 35, '2"', 8.0, 'moyen', 2012),
    ('GSO', 'Newton 10" f/4', N, 254, 1000, NC, None, 32, '2"', 12.0, 'moyen', 2012),
    ('SVBONY', 'SV503 70ED', R, 70, 420, NC, None, None, '2"', 2.0, 'entree', 2020),
    ('SVBONY', 'SV503 80ED', R, 80, 560, NC, None, None, '2"', 2.8, 'entree', 2020),
    ('SVBONY', 'SV503 102ED', R, 102, 714, NC, None, None, '2"', 4.4, 'moyen', 2020),
    ('Vixen', 'VSD100 F3.8', R, 100, 380, IN, 44, None, 'M48', 4.5, 'haut', 2014),
    ('Vixen', 'ED81SII', R, 81, 625, NC, None, None, '2"', 2.5, 'moyen', 2016),
    ('Vixen', 'SD103S', R, 103, 795, NC, None, None, '2"', 3.8, 'avance', 2015),
    ('Vixen', 'R200SS', N, 200, 800, NC, None, 37, '2"', 6.5, 'moyen', 2005),
    ('Meade', 'Série 6000 ED 80', R, 80, 480, NC, None, None, '2"', 3.2, 'moyen', 2014),
    ('Meade', 'Série 6000 ED 115', R, 115, 805, NC, None, None, '2"', 5.4, 'avance', 2014),
    ('Meade', 'Série 6000 ED 130', R, 130, 910, NC, None, None, '2"', 7.6, 'avance', 2014),
    ('Meade', 'ACF 8"', SC, 203, 2000, AU, None, 34, 'SCT', 6.4, 'moyen', 2005),
    ('Meade', 'ACF 10"', SC, 254, 2500, AU, None, 33, 'SCT', 9.5, 'avance', 2005),
    ('Meade', 'ACF 12"', SC, 305, 3048, AU, None, 32, 'SCT', 15.0, 'haut', 2005),
    ('PlaneWave', 'CDK12.5', DK, 318, 2541, IN, 52, 37, '2"', 21.0, 'haut', 2008),
    ('PlaneWave', 'CDK14', DK, 356, 2563, IN, 70, 49, '2"', 25.0, 'haut', 2012),
]

def telescope(marque, modele, typ, D, F, corr, cercle, obst, sortie, poids, gamme, annee):
    return fiche('telescope', marque, modele, annee, gamme, {
        'type_optique': typ, 'ouverture_mm': D, 'focale_mm': F, 'rapport_f': round(F / D, 1), 'correction_champ': corr,
        'cercle_image_mm': cercle, 'backfocus_mm': None, 'course_mise_au_point_mm': None, 'obstruction_pct': obst,
        'connexion_sortie': sortie, 'poids_kg': poids, 'longueur_mm': None,
    }, 'Caractéristiques publiées par le constructeur, saisies en lot et non revérifiées une à une')

# Montures : marque, modèle, type, goto, charge (kg), charge sans contrepoids, poids (kg), EP (″), période (s), alimentation, gamme, année
EQ, TR, AZ = 'equatoriale', 'equatoriale_tracker', 'altaz'
MONTURES = [
    ('Sky-Watcher', 'EQ8-R Pro', EQ, True, 50, None, 25.0, None, 198, '12 V', 'haut', 2017),
    ('Sky-Watcher', 'CQ350 Pro', EQ, True, 35, None, 16.0, None, None, '12 V', 'avance', 2022),
    ('Sky-Watcher', 'AZ-EQ6 GT', EQ, True, 20, None, 15.0, None, 479, '12 V', 'avance', 2012),
    ('Sky-Watcher', 'AZ-EQ5 GT', EQ, True, 15, None, 8.6, None, None, '12 V', 'moyen', 2016),
    ('Sky-Watcher', 'EQ5 Pro', EQ, True, 9, None, 6.5, None, None, '12 V', 'entree', 2008),
    ('Sky-Watcher', 'Wave 100i', EQ, True, 15, 10, 4.5, None, None, '12 V', 'avance', 2023),
    ('Sky-Watcher', 'Wave 150i', EQ, True, 25, 15, 6.2, None, None, '12 V', 'avance', 2023),
    ('Sky-Watcher', 'Star Adventurer Mini', TR, False, 3, None, 0.65, None, None, 'Piles AA / USB', 'entree', 2015),
    ('iOptron', 'GEM28', EQ, True, 12.7, None, 4.7, None, None, '12 V', 'moyen', 2020),
    ('iOptron', 'GEM45', EQ, True, 20, None, 6.8, None, None, '12 V', 'avance', 2018),
    ('iOptron', 'CEM26', EQ, True, 12.2, None, 4.5, None, None, '12 V', 'moyen', 2019),
    ('iOptron', 'CEM70', EQ, True, 31.8, None, 13.6, None, None, '12 V', 'avance', 2019),
    ('iOptron', 'CEM120', EQ, True, 52, None, 23.6, None, None, '12 V', 'haut', 2017),
    ('iOptron', 'HEM27', EQ, True, 20, 13.5, 4.4, None, None, '12 V', 'avance', 2022),
    ('iOptron', 'HAE29', EQ, True, 18, 13.5, 4.1, None, None, '12 V', 'avance', 2022),
    ('iOptron', 'SkyTracker Pro', TR, False, 3, None, 1.2, None, None, 'Batterie interne', 'entree', 2016),
    ('ZWO', 'AM3', EQ, True, 13, 8, 3.9, None, None, '12 V', 'moyen', 2023),
    ('ZWO', 'AM5N', EQ, True, 20, 15, 5.5, None, None, '12 V', 'avance', 2024),
    ('Celestron', 'CGX', EQ, True, 25, None, 20.0, None, None, '12 V', 'avance', 2016),
    ('Celestron', 'CGX-L', EQ, True, 34, None, 24.0, None, None, '12 V', 'haut', 2016),
    ('Celestron', 'CGEM II', EQ, True, 18, None, 14.0, None, None, '12 V', 'moyen', 2015),
    ('Rainbow Astro', 'RST-135', EQ, True, 13.5, 13.5, 3.4, None, None, '12 V', 'avance', 2020),
    ('Losmandy', 'G11', EQ, True, 27, None, 16.0, None, 240, '12 V', 'avance', 2000),
    ('10Micron', 'GM1000 HPS', EQ, True, 25, None, 19.5, 1, None, '24 V', 'haut', 2012),
    ('10Micron', 'GM2000 HPS II', EQ, True, 50, None, 30.0, 1, None, '24 V', 'haut', 2014),
    ('Software Bisque', 'Paramount MyT', EQ, True, 22.7, None, 13.6, 5, None, '24 V', 'haut', 2013),
    ('Pegasus Astro', 'NYX-101', EQ, True, 30, 20, 6.4, None, None, '12 V', 'avance', 2023),
    ('Vixen', 'SXP2', EQ, True, 17, None, 13.3, None, None, '12 V', 'haut', 2019),
    ('Vixen', 'Polarie U', TR, False, 2.5, None, 0.74, None, None, 'Batterie interne / USB', 'entree', 2019),
]

def monture(marque, modele, typ, goto, charge, sanscp, poids, ep, periode, alim, gamme, annee):
    return fiche('monture', marque, modele, annee, gamme, {
        'type_monture': typ, 'goto': goto, 'suivi': True, 'charge_max_kg': charge, 'charge_max_sans_contrepoids_kg': sanscp,
        'poids_kg': poids, 'erreur_periodique_arcsec': ep, 'periode_vis_s': periode, 'alimentation': alim, 'port_autoguidage': True,
    }, 'Caractéristiques publiées par le constructeur, saisies en lot et non revérifiées une à une')

# --------------------------------------------------------------------------------------------
# Objectifs Lensfun
MONTURES_LF = {
    'Canon EF': 'EF', 'Canon EF-S': 'EF', 'Canon RF': 'RF', 'Canon RF-S': 'RF', 'Nikon F': 'F', 'Nikon F AF': 'F', 'Nikon F AI': 'F',
    'Nikon F AI-S': 'F', 'Nikon Z': 'Z', 'Sony E': 'E', 'Micro 4/3 System': 'MFT', 'Micro 4/3': 'MFT', 'Fujifilm X': 'X', 'Leica L': 'L',
    'L-Mount': 'L', 'M42': 'M42',
}
# Marques : libellé unique par constructeur (Lensfun mélange raisons sociales et noms commerciaux).
MARQUES_LF = {'Meke': 'Meike', 'Venus': 'Laowa', 'Leica Camera AG': 'Leica', 'Carl Zeiss': 'Zeiss'}

# Couverture. Le « cropfactor » de Lensfun est celui du boîtier qui a servi à l'étalonnage, pas celui de
# l'objectif : un 50 mm plein format étalonné sur un boîtier APS-C y porte 1,5. On se fie donc d'abord à la
# désignation commerciale, puis au plus petit facteur relevé pour le modèle, et en dernier lieu à la monture.
NOM_APSC = re.compile(r'(?<![A-Za-z])(EF-S|EF-M|RF-S|DX|Di[ -]?II(?!I)|Di III-A|APS-C|XF|XC|CS|DT|Touit|CF|B061|B011)(?![A-Za-z])')
NOM_PLEIN = re.compile(r'(?<![A-Za-z])(FE|DG|FX|FF|Di(?! ?II)|Batis|Loxia|Milvus|Otus|Lumix S)(?![A-Za-z-])')
COUVERTURE_FORCEE = {  # désignations ambiguës, vérifiées une à une
    'Tamron 70-180mm F/2.8 Di III VC VXD G2': 'plein_format', 'Tamron E 24mm F2.8': 'plein_format',
    'Samyang 50mm f/1.4 AS UMC': 'plein_format', 'Samyang 35mm f/1.4 AS UMC': 'plein_format',
}

def couverture_lensfun(maker, model, bruts, mts, crop):
    nom = model if model.lower().startswith(maker.lower().split(' ')[0]) else f'{maker} {model}'
    if nom in COUVERTURE_FORCEE:
        return COUVERTURE_FORCEE[nom]
    if mts == ['MFT']:
        return 'm43'
    if mts == ['X'] or NOM_APSC.search(nom):
        return 'aps-c'
    if maker == 'Sigma' and re.search(r'(?<![A-Za-z])DC(?![A-Za-z])', nom):
        return 'aps-c'
    if maker == 'Canon':
        return 'aps-c' if bruts & {'Canon EF-S', 'Canon RF-S'} and not bruts & {'Canon EF', 'Canon RF'} else 'plein_format'
    if maker == 'Nikon' or crop < 1.2 or NOM_PLEIN.search(nom):
        return 'plein_format'   # Nikkor F et Z : tout ce qui n'est pas « DX » couvre le 24 × 36
    if set(mts) <= {'EF', 'F', 'M42'}:
        return 'plein_format'   # montures reflex sans marquage APS-C : optiques conçues pour le 24 × 36
    return 'aps-c' if crop < 1.8 else 'm43'

# « 70-300mm f/4-5.6 », « 28–200mm f/4–7.1 », « 1:2.8/18 », « 24mm F2.8 »
RE_FOCALE = re.compile(r'(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*mm.*?(?:[fF]\s*/?|1:)\s*(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?')
RE_LEICA = re.compile(r'1:(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?/(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?')
# Combinaisons objectif + multiplicateur ou complément optique : ce ne sont pas des objectifs.
RE_COMBINAISON = re.compile(r'\+|converter|extender|\bext\.|\bconv\.|\bTC\b', re.I)

def lire_focale(model):
    m = RE_FOCALE.search(model)
    if m:
        return float(m.group(1)), float(m.group(2) or m.group(1)), float(m.group(3)), float(m.group(4) or m.group(3))
    m = RE_LEICA.search(model)
    if m:
        return float(m.group(3)), float(m.group(4) or m.group(3)), float(m.group(1)), float(m.group(2) or m.group(1))
    return None

def objectifs_lensfun(dossier_lf):
    # Première passe : un même modèle figure souvent plusieurs fois (un étalonnage par boîtier).
    modeles = {}
    for f in sorted(glob.glob(os.path.join(dossier_lf, '*.xml'))):
        for lens in ET.parse(f).getroot().findall('lens'):
            maker = (lens.findtext('maker') or '').strip()
            en = [m.text for m in lens.findall('model') if m.get('lang') == 'en' and m.text]
            model = (en[0] if en else lens.findtext('model') or '').strip()
            if not maker or not model:
                continue
            g = modeles.setdefault((maker, model), {'bruts': set(), 'crops': []})
            g['bruts'] |= {m.text.strip() for m in lens.findall('mount') if m.text}
            g['crops'].append(float(lens.findtext('cropfactor') or 1))
    out = []
    vus = set()
    deja = {(e['marque'].lower(), e['specs']['focale_min_mm'], e['specs']['focale_max_mm'], e['specs']['ouverture_max'])
            for e in existants.values() if e['type'] == 'objectif'}
    for (maker, model), g in modeles.items():
        mts = sorted({MONTURES_LF[m] for m in g['bruts'] if m in MONTURES_LF})
        if not mts or RE_COMBINAISON.search(model):
            continue
        lu = lire_focale(model)
        if not lu:
            continue
        fmin, fmax, N, Ntele = lu
        if not (4 <= fmin <= fmax <= 2000) or not (0.7 <= N <= Ntele <= 64):
            continue
        marque = maker.split(' ')[0] if maker.lower().startswith(('sigma', 'tamron', 'samyang', 'tokina')) else maker
        marque = MARQUES_LF.get(marque, marque)
        modele = re.sub(rf'^{re.escape(maker)}\s+', '', model).strip()
        modele = re.sub(rf'^{re.escape(marque)}\s+', '', modele, flags=re.I)   # « Laowa 15mm » sous la marque Laowa
        modele = re.sub(r'\s*\|\s*', ' ', modele)
        modele = ' '.join(modele.split())
        cle = (marque.lower(), fmin, fmax, N)
        if cle in deja:
            continue
        # Doublons d'écriture (« f/2.8 » et « F2.8 », espaces, casse) : une seule fiche par modèle.
        k = (marque.lower(), re.sub(r'[^a-z0-9]+', '', translitterer(modele).lower().replace('f/', 'f')))
        if k in vus:
            continue
        vus.add(k)
        entier = lambda x: int(x) if float(x).is_integer() else x
        specs = {'focale_min_mm': entier(fmin), 'focale_max_mm': entier(fmax), 'ouverture_max': N}
        if Ntele > N and fmax > fmin:
            specs['ouverture_max_tele'] = Ntele
        specs.update({'couverture': couverture_lensfun(maker, model, g['bruts'], mts, min(g['crops'])),
                      'montures_disponibles': mts, 'poids_g': None, 'filetage_filtre_mm': None})
        e = fiche('objectif', marque, modele, None, None, specs,
                  'Base Lensfun (lensfun.github.io, CC-BY-SA 3.0) : focale, ouverture, monture et couverture déduites du nom du modèle ; poids et filetage non renseignés')
        if e:
            out.append(e)
    return out

def ecrire(nom, liste, extra=None):
    liste = [e for e in liste if e]
    d = {'schema': '../../schemas/equipement.schema.json'}
    if extra:
        d.update(extra)
    d['equipements'] = liste
    with open(os.path.join(dossier, nom), 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(nom, len(liste), file=sys.stderr)

ecrire('cameras-catalogue.json', [camera_astro(*c) for c in CAMERAS_ASTRO] + [boitier(*b) for b in BOITIERS])
ecrire('telescopes-catalogue.json', [telescope(*t) for t in TELESCOPES])
ecrire('montures-catalogue.json', [monture(*m) for m in MONTURES])
ecrire('objectifs-lensfun.json', objectifs_lensfun(sys.argv[1]), {
    'source': 'Lensfun (https://lensfun.github.io), base de données des objectifs', 'licence': 'CC-BY-SA-3.0',
    'attribution': 'Projet Lensfun et contributeurs'})
