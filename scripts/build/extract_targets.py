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
    "Other": ("amas_ouvert", "nuage_stellaire"), "Dup": (None, None),
}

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
    mag = r["vmag"] if r["vmag"] is not None else r["bmag"]
    aliases = [a for a in aliases if not re.match(r"^M0\d", a)]
    out.append({
        "id": nom.replace(" ", "").lower(),
        "nom": nom,
        "noms_communs": communs,
        "alias": sorted(set(a for a in aliases if a != nom)),
        "type": typ, "sous_type": sous,
        "ascension_droite_h": round(math.degrees(r["ra"]) / 15, 5),
        "declinaison_deg": round(math.degrees(r["dec"]), 4),
        "magnitude": mag,
        "bande_magnitude": "V" if r["vmag"] is not None else ("B" if r["bmag"] is not None else None),
        "taille_apparente_arcmin": [r["majax"], r["minax"] if r["minax"] is not None else r["majax"]] if r["majax"] else None,
        "angle_position_deg": r["pa"],
        "brillance_surface": r["sbrightn"],
        "constellation": r["const"],
        "source": "OpenNGC",
    })

def key(t):
    m = re.match(r"^M(\d+)$", t["nom"])
    return (0, int(m.group(1)), "") if m else (1, 0, t["nom"])
out.sort(key=key)
with open(f"{out_dir}/deep-sky.json", "w") as f:
    json.dump({
        "source": "OpenNGC (https://github.com/mattiaverga/OpenNGC), extrait via pyongc 1.2.2",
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
    s = {"id": name.lower().replace(" ", "-"), "nom": name, "noms_communs": [], "alias": [], "type": "etoile",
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
        s["noms_communs"].append(FR[s["nom"]])
with open(f"{out_dir}/stars.json", "w") as f:
    json.dump({
        "source": "Catalogue Hipparcos (ESA 1997, CDS I/239) ramené à J2000, noms IAU-CSN ; compilation PyEphem 4.2.1",
        "licence": "Données factuelles du catalogue Hipparcos (ESA), diffusion libre via le CDS",
        "epoque": "J2000",
        "cibles": stars}, f, ensure_ascii=False, indent=1)
print("étoiles:", len(stars), file=sys.stderr)
