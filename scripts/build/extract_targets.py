"""Extraction des cibles du ciel profond depuis la base OpenNGC (via pyongc)
et des étoiles brillantes depuis le catalogue PyEphem (Hipparcos + IAU-CSN).

Usage : python3 -I scripts/build/extract_targets.py <ongc.db> <ephem/stars.py> <dossier_sortie>

Les fichiers générés sont versionnés ; ce script n'est nécessaire que pour
les régénérer. Licence des données OpenNGC : CC-BY-SA-4.0.
"""
import json, math, re, sqlite3, sys

db_path, stars_path, out_dir = sys.argv[1:4]

EXTRA = ["NGC7000", "IC5070", "NGC6960", "NGC6992", "NGC2237", "NGC2244", "IC1805",
         "IC1848", "IC0434", "NGC2024", "IC1396", "NGC7635", "NGC0281", "NGC0869",
         "NGC0884", "NGC0253", "NGC0891", "NGC4565", "NGC2403", "NGC7293", "NGC6543",
         "NGC6888", "IC2118", "NGC1499", "IC0405", "IC0410", "NGC6946", "NGC4631",
         "NGC5907", "NGC7331", "NGC1977", "NGC6826", "NGC2392", "NGC0457", "NGC0752",
         "NGC7789", "IC0443", "NGC2264", "NGC5128", "NGC3628", "IC0342", "NGC2359",
         "NGC0663", "NGC1333", "NGC6914", "IC4592", "NGC3372", "NGC0055", "NGC0300",
         "NGC0104", "NGC5139", "IC2602", "NGC7023", "NGC6188"]

TYPES = {
    "G": ("galaxie", None), "GPair": ("galaxie", "paire"), "GTrpl": ("galaxie", "triplet"),
    "GGroup": ("galaxie", "groupe"), "OCl": ("amas_ouvert", None), "GCl": ("amas_globulaire", None),
    "PN": ("nebuleuse", "planetaire"), "HII": ("nebuleuse", "emission"), "EmN": ("nebuleuse", "emission"),
    "RfN": ("nebuleuse", "reflexion"), "Neb": ("nebuleuse", None), "SNR": ("nebuleuse", "remanent_supernova"),
    "Cl+N": ("nebuleuse", "amas_et_nebuleuse"), "*Ass": ("amas_ouvert", "association"),
    "DrkN": ("nebuleuse", "sombre"), "**": ("etoile", "double"), "*": ("etoile", None),
    "Other": ("amas_ouvert", "asterisme"), "Dup": (None, None),
}

# Compléments saisis à la main : OpenNGC ne donne pas toujours le nom d'usage, et ses dimensions sont
# parfois celles de l'amas central et non de la nébuleuse que l'on photographie. « noms » passe en tête
# des noms usuels, « fr » alimente noms_fr, « taille » et « sous_type » remplacent la valeur d'OpenNGC.
EM, AN, RF = "emission", "amas_et_nebuleuse", "reflexion"
COMPLEMENTS = {
    "m1": {"fr": ["Nébuleuse du Crabe"]},
    "m8": {"fr": ["Nébuleuse de la Lagune"], "sous_type": EM},
    "m11": {"fr": ["Amas du Canard sauvage"]},
    "m13": {"fr": ["Grand amas d'Hercule"]},
    "m15": {"noms": ["Great Pegasus Cluster"]},
    "m16": {"fr": ["Nébuleuse de l'Aigle"], "taille": [35.0, 28.0], "sous_type": AN},
    "m17": {"noms": ["Omega Nebula", "Swan Nebula"], "fr": ["Nébuleuse Oméga"], "sous_type": EM},
    "m20": {"fr": ["Nébuleuse Trifide"], "sous_type": EM},
    "m22": {"noms": ["Sagittarius Cluster"]},
    "m27": {"fr": ["Nébuleuse de l'Haltère"]},
    "m31": {"fr": ["Galaxie d'Andromède"]},
    "m33": {"fr": ["Galaxie du Triangle"]},
    "m42": {"noms": ["Orion Nebula"], "fr": ["Grande nébuleuse d'Orion"]},
    "m44": {"noms": ["Beehive Cluster"], "fr": ["Amas de la Crèche"]},
    "m45": {"fr": ["Pléiades"]},
    "m51": {"fr": ["Galaxie du Tourbillon"]},
    "m57": {"fr": ["Nébuleuse de l'Anneau"]},
    "m63": {"fr": ["Galaxie du Tournesol"]},
    "m64": {"fr": ["Galaxie de l'Œil noir"]},
    "m65": {"noms": ["Leo Triplet"], "fr": ["Triplet du Lion"]},
    "m66": {"noms": ["Leo Triplet"], "fr": ["Triplet du Lion"]},
    "m74": {"noms": ["Phantom Galaxy"], "fr": ["Galaxie du Fantôme"]},
    "m77": {"noms": ["Cetus A"]},
    "m81": {"fr": ["Galaxie de Bode"]},
    "m82": {"fr": ["Galaxie du Cigare"]},
    "m83": {"fr": ["Galaxie du Moulinet austral"]},
    "m84": {"noms": ["Markarian's Chain"], "fr": ["Chaîne de Markarian"]},
    "m86": {"noms": ["Markarian's Chain"], "fr": ["Chaîne de Markarian"]},
    "m87": {"noms": ["Virgo A"]},
    "m97": {"fr": ["Nébuleuse du Hibou"]},
    "m101": {"noms": ["Pinwheel Galaxy"], "fr": ["Galaxie du Moulinet"]},
    "m104": {"fr": ["Galaxie du Sombrero"]},
    "ic1396": {"noms": ["Elephant's Trunk Nebula"], "fr": ["Nébuleuse de la Trompe d'éléphant"], "taille": [170.0, 140.0]},
    "ic1805": {"noms": ["Heart Nebula"], "fr": ["Nébuleuse du Cœur"], "taille": [150.0, 150.0]},
    "ic1848": {"noms": ["Soul Nebula"], "fr": ["Nébuleuse de l'Âme"], "taille": [150.0, 75.0]},
    "ic405": {"fr": ["Nébuleuse de l'Étoile flamboyante"], "sous_type": EM},
    "ic410": {"noms": ["Tadpoles Nebula"], "fr": ["Nébuleuse des Têtards"], "sous_type": EM},
    # IC 434 est le rideau d'hydrogène sur lequel se découpe la Tête de Cheval (Barnard 33) ; la Flamme est NGC 2024.
    "ic434": {"remplace": ["Horsehead Nebula", "Orion B"], "fr": ["Nébuleuse de la Tête de Cheval"]},
    "ic443": {"noms": ["Jellyfish Nebula"], "fr": ["Nébuleuse de la Méduse"]},
    "ic4592": {"noms": ["Blue Horsehead Nebula"]},
    "ic5070": {"fr": ["Nébuleuse du Pélican"]},
    "ngc104": {"noms": ["47 Tucanae"]},
    "ngc253": {"noms": ["Sculptor Galaxy"], "fr": ["Galaxie du Sculpteur"]},
    "ngc281": {"noms": ["Pacman Nebula"]},
    "ngc869": {"noms": ["Double Cluster"], "fr": ["Double amas de Persée"]},
    "ngc884": {"noms": ["Double Cluster"], "fr": ["Double amas de Persée"]},
    "ngc1499": {"fr": ["Nébuleuse Californie"], "sous_type": EM},
    "ngc1909": {"fr": ["Nébuleuse de la Tête de Sorcière"]},
    "ngc2024": {"noms": ["Flame Nebula"], "fr": ["Nébuleuse de la Flamme"], "sous_type": EM},
    "ngc2237": {"noms": ["Rosette Nebula"], "fr": ["Nébuleuse de la Rosette"], "sous_type": EM},
    "ngc2239": {"noms": ["Rosette Cluster"]},
    "ngc2264": {"noms": ["Cone Nebula"], "fr": ["Nébuleuse du Cône"]},
    "ngc2359": {"noms": ["Thor's Helmet"], "fr": ["Casque de Thor"]},
    "ngc3372": {"fr": ["Nébuleuse de la Carène"]},
    "ngc3628": {"noms": ["Hamburger Galaxy", "Leo Triplet"], "fr": ["Triplet du Lion"]},
    "ngc4565": {"fr": ["Galaxie de l'Aiguille"]},
    "ngc4631": {"fr": ["Galaxie de la Baleine"]},
    "ngc5907": {"noms": ["Splinter Galaxy"]},
    "ngc6188": {"sous_type": EM},
    "ngc6543": {"fr": ["Nébuleuse de l'Œil de Chat"]},
    "ngc6888": {"fr": ["Nébuleuse du Croissant"]},
    "ngc6946": {"fr": ["Galaxie du Feu d'artifice"]},
    # NGC 6960 est le seul filament ouest (le « Balai de sorcière ») ; 210′ × 160′ est la taille de toute la Boucle du Cygne.
    "ngc6960": {"noms": ["Western Veil", "Witch's Broom"], "fr": ["Dentelles du Cygne (ouest)"], "taille": [70.0, 6.0]},
    "ngc6992": {"fr": ["Dentelles du Cygne (est)"]},
    "ngc7000": {"fr": ["Nébuleuse de l'Amérique du Nord"], "taille": [120.0, 100.0]},
    "ngc7023": {"fr": ["Nébuleuse de l'Iris"], "sous_type": RF},
    "ngc7293": {"fr": ["Nébuleuse de l'Hélice"]},
    "ngc7635": {"fr": ["Nébuleuse de la Bulle"]},
    "ngc7789": {"noms": ["Caroline's Rose"]},
}
# OpenNGC découpe le Serpent en deux moitiés (Se1 : tête, Se2 : queue) ; l'abréviation de l'UAI est « Ser ».
CONSTELLATIONS = {"Se1": "Ser", "Se2": "Ser"}

def magnitude(typ, vmag, bmag):
    """Magnitude retenue et bande. Pour quelques galaxies, la magnitude V d'OpenNGC est plus faible que B de
    plusieurs magnitudes (NGC 253 : V 11,1 pour B 7,9), ce qui est physiquement impossible : on prend alors B."""
    if vmag is not None and bmag is not None and typ == "galaxie" and vmag - bmag > 1.5:
        return bmag, "B"
    if vmag is not None:
        return vmag, "V"
    return (bmag, "B") if bmag is not None else (None, None)

def display_name(name):
    m = re.match(r"^(NGC|IC)0*(\d+)(.*)$", name)
    return f"{m.group(1)} {m.group(2)}{m.group(3)}" if m else name

con = sqlite3.connect(db_path)
con.row_factory = sqlite3.Row
cols = "name,type,ra,dec,const,majax,minax,pa,bmag,vmag,sbrightn,messier,ngc,ic,commonnames,identifiers"
rows = list(con.execute(f"SELECT {cols} FROM objects WHERE messier IS NOT NULL AND messier != ''"))
for n in EXTRA:
    r = con.execute(f"SELECT {cols} FROM objects WHERE name = ?", (n,)).fetchone()
    if r is None:
        print("absent:", n, file=sys.stderr)
    else:
        rows.append(r)

def resolve_dup(r):
    """Les entrées « Dup » d'OpenNGC renvoient vers l'objet principal."""
    if r["type"] != "Dup":
        return r
    for prefix, field in (("NGC", "ngc"), ("IC", "ic")):
        if r[field]:
            target = f"{prefix}{r[field].split(',')[0].zfill(4)}"
            return con.execute(f"SELECT {cols} FROM objects WHERE name = ?", (target,)).fetchone()
    return None  # ex. M102 : identification controversée, doublon de M101

rows = [x for x in (resolve_dup(r) for r in rows) if x is not None]

seen, out = set(), []
for r in rows:
    if r["name"] in seen:
        continue
    seen.add(r["name"])
    typ, sous = TYPES.get(r["type"], ("nebuleuse", None))
    if r["ra"] is None:
        print("sans coordonnées:", r["name"], file=sys.stderr)
        continue
    aliases = [display_name(r["name"])]
    nom = display_name(r["name"])
    if r["messier"]:
        nom = f"M{int(r['messier'])}"
        aliases.append(nom)
    for extra in (r["ngc"] or "").split(","):
        if extra:
            aliases.append("NGC " + extra.lstrip("0"))
    for extra in (r["ic"] or "").split(","):
        if extra:
            aliases.append("IC " + extra.lstrip("0"))
    communs = [re.sub(r"^the ", "", c) for c in (r["commonnames"] or "").split(",") if c]
    for ident in (r["identifiers"] or "").split(","):
        if re.match(r"^C \d+$", ident):  # catalogue Caldwell
            aliases.append("Caldwell " + ident[2:].lstrip("0"))
    mag, bande = magnitude(typ, r["vmag"], r["bmag"])
    aliases = [a for a in aliases if not re.match(r"^M0\d", a)]
    ident = nom.replace(" ", "").lower()
    plus = COMPLEMENTS.get(ident, {})
    communs = list(dict.fromkeys(plus.get("remplace") or (plus.get("noms", []) + communs)))
    taille = [r["majax"], r["minax"] if r["minax"] is not None else r["majax"]] if r["majax"] else None
    out.append({
        "id": ident,
        "nom": nom,
        "noms_communs": communs,
        "noms_fr": plus.get("fr", []),
        "alias": sorted(set(a for a in aliases if a != nom)),
        "type": typ, "sous_type": plus.get("sous_type", sous),
        "ascension_droite_h": round(math.degrees(r["ra"]) / 15, 5),
        "declinaison_deg": round(math.degrees(r["dec"]), 4),
        "magnitude": mag,
        "bande_magnitude": bande,
        "taille_apparente_arcmin": plus.get("taille", taille),
        # l'angle de position et la brillance de surface d'OpenNGC ne valent plus pour une taille corrigée
        "angle_position_deg": None if "taille" in plus else r["pa"],
        "brillance_surface": None if "taille" in plus else r["sbrightn"],
        "constellation": CONSTELLATIONS.get(r["const"], r["const"]),
        "source": "OpenNGC" + (" ; noms usuels et dimensions complétés à la main" if plus else ""),
    })
absents = set(COMPLEMENTS) - {c["id"] for c in out}
assert not absents, f"compléments sans cible : {absents}"

def key(t):
    m = re.match(r"^M(\d+)$", t["nom"])
    return (0, int(m.group(1)), "") if m else (1, 0, t["nom"])
out.sort(key=key)
with open(f"{out_dir}/deep-sky.json", "w") as f:
    json.dump({
        "source": "OpenNGC (https://github.com/mattiaverga/OpenNGC), extrait via pyongc 1.2.2 ; noms français, noms d'usage manquants et dimensions de quelques grandes nébuleuses complétés à la main",
        "licence": "CC-BY-SA-4.0",
        "attribution": "OpenNGC — Mattia Verga et contributeurs",
        "epoque": "J2000",
        "cibles": out}, f, ensure_ascii=False, indent=1)
print("ciel profond:", len(out), file=sys.stderr)

# Étoiles brillantes
src = open(stars_path).read()
db = src.split('db = """\\\n', 1)[1].split('"""', 1)[0]
stars, coords = [], {}
for line in db.strip().splitlines():
    name, rest = line.split(",", 1)
    parts = rest.split(",")
    ra_h = float(parts[1].split("|")[0]); dec = float(parts[2].split("|")[0]); mag = float(parts[3])
    spectral = parts[0].split("|")[2]
    k = (round(ra_h, 6), round(dec, 5))
    if k in coords:  # variantes orthographiques
        coords[k]["alias"].append(name)
        continue
    s = {"id": name.lower().replace(" ", "-"), "nom": name, "noms_communs": [], "noms_fr": [], "alias": [], "type": "etoile",
         "sous_type": None, "type_spectral": spectral, "ascension_droite_h": round(ra_h, 6),
         "declinaison_deg": round(dec, 5), "magnitude": mag, "bande_magnitude": "V",
         "taille_apparente_arcmin": None, "angle_position_deg": None, "brillance_surface": None, "constellation": None, "source": "Hipparcos"}
    coords[k] = s
    stars.append(s)
FR = {"Vega": "Véga", "Betelgeuse": "Bételgeuse", "Polaris": "Étoile polaire", "Sirius": "Sirius",
      "Arcturus": "Arcturus", "Deneb": "Deneb", "Altair": "Altaïr", "Antares": "Antarès",
      "Aldebaran": "Aldébaran", "Spica": "Épi (Spica)", "Regulus": "Régulus", "Procyon": "Procyon"}
for s in stars:
    if s["nom"] in FR and FR[s["nom"]] != s["nom"]:
        s["noms_fr"].append(FR[s["nom"]])
with open(f"{out_dir}/stars.json", "w") as f:
    json.dump({
        "source": "Catalogue Hipparcos (ESA 1997, CDS I/239) ramené à J2000, noms IAU-CSN ; compilation PyEphem 4.2.1",
        "licence": "Données factuelles du catalogue Hipparcos (ESA), diffusion libre via le CDS",
        "epoque": "J2000",
        "cibles": stars}, f, ensure_ascii=False, indent=1)
print("étoiles:", len(stars), file=sys.stderr)
