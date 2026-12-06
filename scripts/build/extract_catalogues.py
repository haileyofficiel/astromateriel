"""Catalogue étendu : tous les objets OpenNGC (NGC, IC, addendum), les catalogues de nébuleuses
et d'amas repris du catalogue d'objets du ciel profond de Stellarium (Sharpless, Barnard, LBN,
LDN, van den Bergh, RCW, Cederblad, Collinder, Melotte, Trumpler, Stock, Ruprecht, DWB, Arp,
HCG, nébuleuses planétaires PK) et les étoiles jusqu'à la magnitude 6 (Hipparcos, via d3-celestial).

Usage :
  python3 -I scripts/build/extract_catalogues.py <dossier_sources> <dossier_sortie>

Sources attendues dans <dossier_sources> :
  NGC.csv, addendum.csv            https://github.com/mattiaverga/OpenNGC (database_files/)
  st_catalog.txt, st_names.dat     https://github.com/Stellarium/stellarium (nebulae/default/catalog.txt, names.dat)
  stars.6.json, starnames.json     https://github.com/ofrohn/d3-celestial (data/)

Les objets déjà présents dans la sélection (deep-sky.json, stars.json) sont exclus.
Les fichiers produits sont compacts (« champs » + « lignes ») et développés par js/data.js.
"""
import csv, json, math, os, re, sys

src, out = sys.argv[1:3]
racine = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')

def norm(s):
    return re.sub(r'[\s\-_.]', '', str(s).lower())

selection = json.load(open(os.path.join(racine, 'data/targets/deep-sky.json')))['cibles']
etoiles_sel = json.load(open(os.path.join(racine, 'data/targets/stars.json')))['cibles']
deja = set()
for c in selection:
    deja.add(norm(c['nom']))
    for a in c['alias']:
        deja.add(norm(a))
ids = {c['id'] for c in selection} | {c['id'] for c in etoiles_sel} | {'soleil', 'lune', 'mercure', 'venus', 'mars', 'jupiter', 'saturne', 'uranus', 'neptune'}

CHAMPS = ['id', 'nom', 'type', 'sous_type', 'ra', 'dec', 'mag', 'bande', 'maj', 'min', 'pa', 'sb', 'const', 'alias', 'communs']

def ident(nom):
    i = re.sub(r'[^a-z0-9]+', '-', nom.lower()).strip('-')
    base, k = i, 2
    while i in ids:
        i = f'{base}-{k}'; k += 1
    ids.add(i)
    return i

def r(x, d):
    return None if x is None else round(x, d)

# --- Noms communs de Stellarium (en anglais) -------------------------------------------------
noms_st = {}
for ligne in open(os.path.join(src, 'st_names.dat'), encoding='utf-8'):
    m = re.match(r'^(\S+)\s+(\S+)\s+_\("(.+?)"\)', ligne)
    if m:
        noms_st.setdefault((m.group(1).upper(), m.group(2).upper()), []).append(m.group(3))

# --- OpenNGC ---------------------------------------------------------------------------------
TYPES_ONGC = {
    'G': ('galaxie', None), 'GPair': ('galaxie', 'paire'), 'GTrpl': ('galaxie', 'triplet'),
    'GGroup': ('galaxie', 'groupe'), 'OCl': ('amas_ouvert', None), 'GCl': ('amas_globulaire', None),
    'PN': ('nebuleuse', 'planetaire'), 'HII': ('nebuleuse', 'emission'), 'EmN': ('nebuleuse', 'emission'),
    'RfN': ('nebuleuse', 'reflexion'), 'Neb': ('nebuleuse', None), 'SNR': ('nebuleuse', 'remanent_supernova'),
    'Cl+N': ('nebuleuse', 'amas_et_nebuleuse'), '*Ass': ('amas_ouvert', 'association'),
    'DrkN': ('nebuleuse', 'sombre'), '**': ('etoile', 'double'), '*': ('etoile', None),
    'Other': ('amas_ouvert', 'asterisme'), 'Nova': ('etoile', 'nova'),
}
# OpenNGC découpe le Serpent en deux moitiés (Se1 : tête, Se2 : queue) ; l'abréviation de l'UAI est « Ser ».
CONSTELLATIONS = {'Se1': 'Ser', 'Se2': 'Ser'}

def magnitude(typ, vmag, bmag):
    """Magnitude retenue et bande. Pour quelques galaxies, la magnitude V d'OpenNGC est plus faible que B de
    plusieurs magnitudes (NGC 253 : V 11,1 pour B 7,9), ce qui est physiquement impossible : on prend alors B."""
    if vmag is not None and bmag is not None and typ == 'galaxie' and vmag - bmag > 1.5:
        return bmag, 'B'
    if vmag is not None:
        return vmag, 'V'
    return (bmag, 'B') if bmag is not None else (None, None)
PREFIXES = [('NGC', 'NGC'), ('IC', 'IC'), ('B', 'Barnard'), ('Cl', 'Collinder'), ('ESO', 'ESO'), ('HCG', 'HCG'),
            ('H', 'Harvard'), ('Mel', 'Melotte'), ('MWSC', 'MWSC'), ('PGC', 'PGC'), ('UGC', 'UGC'), ('C', 'Caldwell'), ('M', 'M')]

def nom_ongc(n):
    for p, lib in PREFIXES:
        m = re.match(rf'^{p}0*(\d+)(.*)$', n)
        if m and (p != 'C' or not n.startswith('Cl')):
            sep = '' if lib == 'M' else ' '
            suite = m.group(2)
            return f'{lib}{sep}{m.group(1)}{suite}' if lib != 'ESO' else f'ESO {n[3:]}'
    return n

def hms(s, heures):
    if not s:
        return None
    signe = -1 if s.startswith('-') else 1
    p = [float(x) for x in s.lstrip('+-').split(':')]
    v = p[0] + p[1] / 60 + p[2] / 3600
    return signe * v

def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None

lignes_ongc = []
vus = set()
for fichier in ('NGC.csv', 'addendum.csv'):
    with open(os.path.join(src, fichier), encoding='utf-8') as f:
        for row in csv.DictReader(f, delimiter=';'):
            t = row['Type']
            if t in ('Dup', 'NonEx') or t not in TYPES_ONGC or not row['RA']:
                continue
            # « Other » : positions nominales sans objet (« Nothing here »), fragments de galaxies… On ne garde
            # que les astérismes réels, c'est-à-dire les groupes d'étoiles dont OpenNGC donne une taille ou un éclat.
            if t == 'Other' and not ('stars' in (row['OpenNGC notes'] + row['NED notes']).lower() and (row['MajAx'] or row['V-Mag'] or row['B-Mag'])):
                continue
            nom = nom_ongc(row['Name'])
            alias = []
            if row['M']:
                alias.append(f"M{int(row['M'])}")
            for x in (row['NGC'] or '').split(','):
                if x: alias.append('NGC ' + x.lstrip('0'))
            for x in (row['IC'] or '').split(','):
                if x: alias.append('IC ' + x.lstrip('0'))
            for ident_ in (row['Identifiers'] or '').split(','):
                ident_ = ident_.strip()
                if re.match(r'^C \d+$', ident_):
                    alias.append('Caldwell ' + ident_[2:].lstrip('0'))
                elif re.match(r'^(SH 2-|LBN |LDN |Barnard |UGC |PGC |Arp |HCG |Mrk |Abell |PK |vdB )', ident_):
                    alias.append(ident_.replace('SH 2-', 'Sh2-'))
            if norm(nom) in deja or any(norm(a) in deja for a in alias) or norm(nom) in vus:
                continue
            vus.add(norm(nom))
            typ, sous = TYPES_ONGC[t]
            communs = [re.sub(r'^the ', '', c.strip()) for c in (row['Common names'] or '').split(',') if c.strip()]
            m = re.match(r'^(NGC|IC) (\d+)$', nom)
            if m:
                for c in noms_st.get((m.group(1), m.group(2)), []):
                    if c not in communs: communs.append(c)
            vmag, bmag = num(row['V-Mag']), num(row['B-Mag'])
            maj, mn = num(row['MajAx']), num(row['MinAx'])
            mag, bande = magnitude(typ, vmag, bmag)
            lignes_ongc.append([ident(nom), nom, typ, sous, r(hms(row['RA'], True), 5), r(hms(row['Dec'], False), 4),
                                mag, bande,
                                maj, mn if mn is not None else maj, num(row['PosAng']), num(row['SurfBr']),
                                CONSTELLATIONS.get(row['Const'], row['Const']) or None,
                                sorted(set(a for a in alias if a != nom)), communs])
            for a in alias: vus.add(norm(a))

# --- Stellarium : catalogues de nébuleuses et d'amas ----------------------------------------
TYPES_ST = {
    'OC': ('amas_ouvert', None), 'CL': ('amas_ouvert', None), 'Cl': ('amas_ouvert', None), 'OpC': ('amas_ouvert', None),
    'SA': ('amas_ouvert', 'association'), 'SC': ('amas_ouvert', 'nuage_stellaire'), 'GC': ('amas_globulaire', None),
    'PN': ('nebuleuse', 'planetaire'), 'PN?': ('nebuleuse', 'planetaire'), 'PNB': ('nebuleuse', 'planetaire'),
    'HII': ('nebuleuse', 'emission'), 'EN': ('nebuleuse', 'emission'), 'HA': ('nebuleuse', 'emission'), 'EmO': ('nebuleuse', 'emission'),
    'RN': ('nebuleuse', 'reflexion'), 'RNe': ('nebuleuse', 'reflexion'), 'BN': ('nebuleuse', 'reflexion'),
    'DN': ('nebuleuse', 'sombre'), 'DNe': ('nebuleuse', 'sombre'), 'MoC': ('nebuleuse', 'sombre'),
    'SNR': ('nebuleuse', 'remanent_supernova'), 'SR?': ('nebuleuse', 'remanent_supernova'), 'SNRG': ('nebuleuse', 'remanent_supernova'),
    'C+N': ('nebuleuse', 'amas_et_nebuleuse'), 'NB': ('nebuleuse', None), 'ISM': ('nebuleuse', None), 'GNe': ('nebuleuse', None),
    'G': ('galaxie', None), 'Gx': ('galaxie', None), 'AGx': ('galaxie', None), 'rG': ('galaxie', None), 'IG': ('galaxie', 'paire'),
    'IG2': ('galaxie', 'paire'), 'IG3': ('galaxie', 'triplet'), 'CGG': ('galaxie', 'groupe'), 'GiG': ('galaxie', None),
}
# (colonne 1-based, clé names.dat, libellé, séparateur)
CATS = [(22, 'SH2', 'Sh2', '-'), (21, 'B', 'Barnard', ' '), (23, 'VDB', 'vdB', ' '), (24, 'RCW', 'RCW', ' '),
        (26, 'LBN', 'LBN', ' '), (25, 'LDN', 'LDN', ' '), (31, 'CED', 'Ced', ' '), (27, 'CR', 'Collinder', ' '),
        (28, 'MEL', 'Melotte', ' '), (42, 'TR', 'Trumpler', ' '), (43, 'ST', 'Stock', ' '), (44, 'RU', 'Ruprecht', ' '),
        (41, 'DWB', 'DWB', ' '), (32, 'ARP', 'Arp', ' '), (38, 'HCG', 'HCG', ' '), (40, 'VDBH', 'vdBH', ' '),
        (45, 'VDBHA', 'vdB-Ha', ' '), (34, 'PK', 'PK', ' ')]

def lire_int(v):
    v = v.strip()
    if not v or v == '0':
        return None
    try:
        return str(int(float(v)))
    except ValueError:
        return v

lignes_st = []
nb_brut = 0
for ligne in open(os.path.join(src, 'st_catalog.txt'), encoding='utf-8'):
    if ligne.startswith('#') or not ligne.strip():
        continue
    c = ligne.rstrip('\n').split('\t')
    c += [''] * (45 - len(c))
    if any(lire_int(c[i]) for i in (16, 17, 18)):  # NGC, IC, Messier : déjà dans OpenNGC
        continue
    typ = TYPES_ST.get(c[5].strip())
    if not typ:
        continue
    desig = [(cle, lib, sep, lire_int(c[col - 1])) for col, cle, lib, sep in CATS if lire_int(c[col - 1])]
    if not desig:
        continue
    nb_brut += 1
    maj = num(c[7]) or None
    mn = num(c[8]) or None
    vmag, bmag = num(c[4]), num(c[3])
    vmag = None if vmag is None or vmag >= 99 or vmag == 0 else vmag   # 0 et 99 : « non renseigné »
    bmag = None if bmag is None or bmag >= 99 or bmag == 0 else bmag
    # Nébuleuses obscures : la « magnitude » de Stellarium est une classe d'opacité. Nébuleuses par réflexion ou
    # diffuses (van den Bergh, Cederblad, Sharpless…) : c'est celle de l'étoile qui les éclaire, pas celle de la
    # nébuleuse. Seules les nébuleuses planétaires ont une magnitude intégrée exploitable.
    if typ[0] == 'nebuleuse' and typ[1] != 'planetaire':
        vmag = bmag = None
    # nébuleuses planétaires connues seulement par leur numéro PK : on garde les grandes (≥ 1′)
    if desig[0][0] == 'PK' and (maj or 0) < 1:
        continue
    if desig[0][0] in ('ARP', 'HCG', 'VDBH', 'VDBHA') and typ[0] == 'galaxie' and (maj or 0) < 1 and vmag is None and bmag is None:
        continue
    noms = [f'{lib}{sep}{v}' for _, lib, sep, v in desig]
    if any(norm(x) in deja or norm(x) in vus for x in noms):
        continue
    for x in noms: vus.add(norm(x))
    communs = []
    for cle, _, _, v in desig:
        for nc in noms_st.get((cle, v.upper()), []):
            if nc not in communs: communs.append(nc)
    ra = num(c[1]) / 15
    dec = num(c[2])
    mag, bande = magnitude(typ[0], vmag, bmag)
    lignes_st.append([ident(noms[0]), noms[0], typ[0], typ[1], r(ra, 5), r(dec, 4),
                      mag, bande,
                      maj, mn if mn else maj, num(c[9]) or None, None, None, noms[1:], communs])

# --- Étoiles jusqu'à la magnitude 6 -----------------------------------------------------------
GREC = 'αβγδεζηθικλμνξοπρστυφχψω'
stars = json.load(open(os.path.join(src, 'stars.6.json')))['features']
noms_et = json.load(open(os.path.join(src, 'starnames.json')))
sel_pos = [(s['ascension_droite_h'] * 15, s['declinaison_deg']) for s in etoiles_sel]
def proche(ra, dec):
    for a, d in sel_pos:
        if abs(d - dec) < 0.05 and abs(((a - ra + 180) % 360) - 180) * math.cos(math.radians(dec)) < 0.05:
            return True
    return False
# Noms propres. Le fichier de noms attribue parfois le même nom à plusieurs étoiles (« Tarazed » à γ et à η de
# l'Aigle) : on ne le garde que pour l'étoile de la sélection qui le porte déjà, sinon pour la plus brillante.
NOMS_FAUX = {"Becklin's Star"}   # donné à θ1 Ori, qui n'est pas l'objet de Becklin-Neugebauer
noms_sel = {s['nom'] for s in etoiles_sel} | {a for s in etoiles_sel for a in s['alias']}
mag_hip = {str(f['id']): f['properties']['mag'] for f in stars}
porteur = {}
for hip, n in noms_et.items():
    nom = n.get('name')
    if nom and hip in mag_hip and (nom not in porteur or mag_hip[hip] < mag_hip[porteur[nom]]):
        porteur[nom] = hip

def nom_propre(hip, n):
    nom = n.get('name')
    if not nom or nom in NOMS_FAUX or nom in noms_sel or porteur.get(nom) != str(hip):
        return None
    return nom

def propre(s):
    """Espaces fines et marques d'écriture invisibles → texte simple ; « undefined3 » est υ3 (défaut de la source)."""
    return re.sub(r'[\u2000-\u200f\u00a0]+', ' ', s or '').replace('undefined', 'υ').strip()

lignes_et = []
for f in stars:
    hip = f['id']
    lon, lat = f['geometry']['coordinates']
    ra = (lon % 360) / 15
    if proche(lon % 360, lat):
        continue
    n = {k: propre(v) if isinstance(v, str) else v for k, v in noms_et.get(str(hip), {}).items()}
    desig = None
    if n.get('bayer'):
        desig = f"{n['bayer']} {n['c']}"
    elif n.get('flam'):
        desig = f"{n['flam']} {n['c']}"
    alias = []
    nom = nom_propre(hip, n) or desig or f'HIP {hip}'
    if desig and desig != nom: alias.append(desig)
    if n.get('flam') and n.get('bayer'): alias.append(f"{n['flam']} {n['c']}")
    alias.append(f'HIP {hip}')
    if n.get('hd'): alias.append(n['hd'])
    if n.get('var') and n['var'] not in (n.get('bayer'), n.get('flam')) and not n['var'][0] in GREC: alias.append(f"{n['var']} {n['c']}")
    lignes_et.append([ident(f'hip-{hip}'), nom, 'etoile', None, r(ra, 6), r(lat, 5), f['properties']['mag'], 'V',
                      None, None, None, None, n.get('c') or None, [a for a in dict.fromkeys(alias) if a != nom], []])

def ecrire(nom, meta, lignes):
    with open(os.path.join(out, nom), 'w', encoding='utf-8') as f:
        json.dump({**meta, 'epoque': 'J2000', 'champs': CHAMPS, 'lignes': lignes}, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    print(nom, len(lignes), file=sys.stderr)

ecrire('openngc.json', {
    'source': 'OpenNGC (https://github.com/mattiaverga/OpenNGC) : NGC, IC et addendum',
    'licence': 'GPL-3.0-or-later pour le fichier combiné : données OpenNGC (CC-BY-SA-4.0, compatible à sens unique avec la GPLv3) et noms usuels complémentaires repris de Stellarium (GPL-2.0-or-later)',
    'attribution': 'OpenNGC — Mattia Verga et contributeurs ; projet Stellarium pour une partie des noms usuels'}, lignes_ongc)
ecrire('nebuleuses-amas.json', {
    'source': 'Catalogue d\'objets du ciel profond de Stellarium 3.23 (Sharpless, Barnard, LBN, LDN, van den Bergh, RCW, Cederblad, Collinder, Melotte, Trumpler, Stock, Ruprecht, DWB, Arp, HCG, PK)',
    'licence': 'GPL-2.0-or-later', 'attribution': 'Projet Stellarium (Alexander Wolf et contributeurs), d\'après les catalogues d\'origine'}, lignes_st)
ecrire('etoiles-hipparcos.json', {
    'source': 'Hipparcos (ESA 1997) jusqu\'à la magnitude 6, désignations Bayer / Flamsteed / HD, via d3-celestial',
    'licence': 'BSD-3-Clause (d3-celestial) ; données Hipparcos de l\'ESA', 'attribution': 'Olaf Frohn (d3-celestial), ESA'}, lignes_et)
