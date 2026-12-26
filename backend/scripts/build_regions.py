# /// script
# requires-python = ">=3.13"
# dependencies = ["babel==2.18.0", "shapely==2.2.0"]
# ///
"""Build app/regions.csv.gz: the countries and regions a photo can be in, with their shapes (plan 0011 §3).

    uv run --script scripts/build_regions.py        # downloads about 41 MB from GitHub

The shapes are Natural Earth's 1:10m states and provinces (public domain), joined and renamed to the regions eBird
divides a country into, so that the codes are eBird's: "PT" and "PT-11", as in ebird.org/region/PT-11. Country names
are the Unicode CLDR's. Run it by hand to update the data, and commit the result with a migration that loads it.
"""

import csv
import gzip
import io
import json
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import shapely
from babel import Locale
from shapely.geometry import MultiPolygon, shape

VERSION = "v5.1.2"
URL = (
    f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{VERSION}/geojson/"
    "ne_10m_admin_1_states_provinces.geojson"
)
OUTPUT = Path(__file__).parents[1] / "app" / "regions.csv.gz"
TOLERANCE = 0.003  # degrees; about 300 m, well inside the error of a 1:10 000 000 map
DECIMALS = 3  # of the stored coordinates; about 100 m

# Countries eBird doesn't divide, or whose division this app doesn't follow: only the country is kept.
UNDIVIDED = set(
    "AI AQ AS AW BL BM BV CC CK CP CW CX EH FK FO GG GI GL GS GU HK HM IM IO JE KI KY MC MF MH MO MS MT MV NC NF "
    "NR NU PM PN PR PS SG SJ SX TC TF TK TV VA VG WF XK GF GP MQ RE YT".split()
)
# Shapes left out: an unnamed scrap, or a place several countries claim that eBird keeps apart. A photo there gets
# the nearest region, when one is close enough.
SKIPPED = {
    "-99-X06~", "-99-X08~", "AE-X01~", "AE-X02~", "CN-X01~", "CO-X01~", "MX-X01~", "RU-X01~", "SY-X01~", "VE-X01~",
    "TJ-X01~",
}  # fmt: skip

# Natural Earth's code (or its `region_cod`) → the code used here.
RENAMED = {
    # Places Natural Earth files on their own or under another code
    "-99-X02~": "CP", "-99-X03~": "AU", "-99-X04~": "CY", "-99-X05~": "KZ-KZY", "-99-X11~": "SO", "-99-X13~": "CU-14",
    "-99-X14~": "CX", "-99-X15~": "CC", "-99-X16~": "CY", "-99-X17~": "CY", "AU-X02~": "AU-NSW", "AU-X03~": "AU-TAS",
    "AU-X04~": "AU", "NL-BQ1": "BQ-BO", "NL-BQ2": "BQ-SA", "NL-BQ3": "BQ-SE", "NO-21": "SJ", "NO-X01~": "BV",
    "AZ-X01~": "AZ-SUS", "US-PR": "PR", "NL-SX": "SX", "SC-X02~": "SC",
    # Codes eBird writes differently
    "AF-URU": "AF-ORU", "BI-BL": "BI-BJ", "BI-BM": "BI-BJ", "GR-A1": "GR-I", "IN-TG": "IN-TS", "IN-UT": "IN-UL",
    "TT-ETO": "TT-TOB", "TT-WTO": "TT-TOB",
    "AZ-LA": "AZ-LAN", "AZ-SA": "AZ-SAK",  # the district; the city in it has a code of its own
    "LR-X1~": "LR-GP", "LR-X2~": "LR-RG", "NZ-CIT": "NZ-CI", "PG-NSB": "PG-NSA", "PH-MNL": "PH-00", "PK-KP": "PK-NW",
    "SH-HL": "SH-SH", "BS-X01~": "BS-NP", "VN-CT": "VN-48", "VN-DN": "VN-60", "VN-HN": "VN-64", "VN-HP": "VN-62",
    "VN-SG": "VN-65", "MP-X01~": "MP-RO", "MP-X02~": "MP-TI", "MP-X03~": "MP-SA", "MP-X04~": "MP-NI",
    "PF-X01~": "PF-WI", "PF-X02~": "PF-LI", "PF-X03~": "PF-TG", "PF-X04~": "PF-TI", "PF-X05~": "PF-MI",
    "VI-X01~": "VI-SC", "VI-X02~": "VI-ST", "VI-X03~": "VI-SJ", "NZ-X01~": "NZ", "NZ-X03~": "NZ-NTL",
    "NZ-X04~": "NZ", "NZ-X05~": "NZ", "NZ-X06~": "NZ", "NZ-X07~": "NZ",
    # Hungary's cities with county rights, in the county around them
    "HU-BC": "HU-BE", "HU-DE": "HU-HB", "HU-DU": "HU-FE", "HU-ED": "HU-PE", "HU-EG": "HU-HE", "HU-GY": "HU-GS",
    "HU-HV": "HU-CS", "HU-KM": "HU-BK", "HU-KV": "HU-SO", "HU-MI": "HU-BZ", "HU-NK": "HU-ZA", "HU-NY": "HU-SZ",
    "HU-PS": "HU-BA", "HU-SD": "HU-CS", "HU-SF": "HU-FE", "HU-SH": "HU-VA", "HU-SK": "HU-JN", "HU-SN": "HU-GS",
    "HU-SS": "HU-TO", "HU-ST": "HU-NO", "HU-TB": "HU-KE", "HU-VM": "HU-VE", "HU-ZE": "HU-ZA",
    # Spain's provinces' `region_cod`, where it differs from the ISO code
    "ES-NA": "ES-NC", "ES-PM": "ES-IB", "ES-LO": "ES-RI", "ES-MU": "ES-MC",
    # France's overseas departments are countries of their own in eBird
    "FR-GUA": "GP", "FR-GUF": "GF", "FR-MTQ": "MQ", "FR-MAY": "YT", "FR-LRE": "RE",
}  # fmt: skip

CHINA = {
    "BJ": 11, "TJ": 12, "HE": 13, "SX": 14, "NM": 15, "LN": 21, "JL": 22, "HL": 23, "SH": 31, "JS": 32, "ZJ": 33,
    "AH": 34, "FJ": 35, "JX": 36, "SD": 37, "HA": 41, "HB": 42, "HN": 43, "GD": 44, "GX": 45, "HI": 46, "CQ": 50,
    "SC": 51, "GZ": 52, "YN": 53, "XZ": 54, "SN": 61, "GS": 62, "QH": 63, "NX": 64, "XJ": 65,
}  # fmt: skip
RENAMED |= {f"CN-{letters}": f"CN-{number}" for letters, number in CHINA.items()}


def _groups(country: str, **regions: str) -> dict[str, str]:
    """`_groups("ID", JW="BT JB")` → {"ID-BT": "ID-JW", "ID-JB": "ID-JW"}."""
    return {f"{country}-{part}": f"{country}-{code}" for code, parts in regions.items() for part in parts.split()}


# Countries eBird divides into larger regions than Natural Earth, listed by code.
RENAMED |= _groups("BD", **{"1": "A", "2": "B", "3": "C", "4": "D", "5": "E F", "6": "G"})
RENAMED |= _groups("GQ", C="CS KN LI WN", I="AN BN BS")
RENAMED |= _groups(
    "ID", JW="BT JB JI JK JT YO", KA="KB KI KS KT", MA="MA MU", NU="BA NB NT", IJ="PA PB", SL="GO SA SG SN SR ST",
    SM="AC BB BE JA KR LA RI SB SS SU",
)  # fmt: skip
RENAMED |= _groups("IE", C="G LM MO RN SO", L="CW D KE KK LD LH LS MH OY WH WW WX", M="CE CO KY LK TA WD", U="CN DL MN")
RENAMED |= _groups("KN", K="01 02 03 06 08 09 11 13 14", N="04 05 07 10 12")
RENAMED |= _groups("MW", C="DE DO KS LI MC NI NK NU SA", N="CT LK MZ NB RU", S="BA BL CK CR MG MH MU MW NE NS PH TH ZO")
RENAMED |= _groups("NP", **{"1": "BA JA NA", "2": "BH KA RA", "3": "DH GA LU", "4": "KO ME SA", "5": "MA SE"})
RENAMED |= _groups("SD", DW="DE")
RENAMED |= _groups("TD", BET="BO TI X01~")
RENAMED |= _groups("RS", VO="01 02 03 04 05 06 07")
RENAMED |= {f"AX-X{number:02}~": "FI-01" for number in range(1, 17)}  # Åland
RENAMED |= _groups("BA", SRP="X01~ X02~ X03~ X04~ X05~ X06~ X07~")

# Shapes with the code of another region, told apart by Natural Earth's own identifier (`adm1_code`).
BY_SHAPE = {
    # Two regions with one code
    "COL-1399": "CO-DC", "HRV-1604": "HR-11", "LAO-3283": "LA-VT", "SLB-3507": "SB-WE",
    # Codes that changed places: Paktia and Paktika, Sala and Salacgrīva, the city of Moscow and the region around it
    "AFG-1759": "AF-PKA", "AFG-3413": "AF-PIA", "LVA-5727": "LV-085", "LVA-5774": "LV-086", "RUS-2364": "RU-MOS",
    "RUS-2365": "RU-MOW",
    # Codes and names that did (the names are below). The shapes are right by `gn_name`, and by where Wikidata has them
    "ECU-1289": "EC-T", "ECU-1290": "EC-N", "ERI-1561": "ER-MA", "ERI-1562": "ER-SK", "ERI-1563": "ER-AN",
    "ERI-1564": "ER-DU", "GUY-671": "GY-EB", "GUY-673": "GY-UD", "GUY-674": "GY-UT", "GUY-676": "GY-CU",
    "GUY-677": "GY-DE", "GUY-678": "GY-ES", "GUY-679": "GY-MA", "GUY-680": "GY-PM", "SVN-213": "SI-092",
    "SVN-255": "SI-149",
    "AZE-1735": "AZ-LAC",  # Lachin, not Lankaran
    "MNG-3330": "MN-1",  # Baganuur, a district of Ulaanbaatar. The real Govisümber isn't drawn: it is part of Dornogovi
}  # fmt: skip

# Countries grouped by one of Natural Earth's own attributes: country → (attribute, value → code).
BY_ATTRIBUTE = {
    "BE": ("region", {"Capital Region": "BRU", "Flemish": "VLG", "Walloon": "WAL"}),
    "CV": ("region_cod", None),
    "ES": ("region_cod", None),
    "FR": ("region_cod", None),
    "GB": ("geonunit", {"England": "ENG", "Northern Ireland": "NIR", "Scotland": "SCT", "Wales": "WLS"}),
    "GN": ("region_cod", None),
    "GW": ("region", {"Bissau": "BS", "Leste": "L", "Norte": "N", "Sul": "S"}),
    "IT": ("region_cod", None),
    "LK": ("region_cod", None),
    "UG": ("region", {"Central": "C", "Eastern": "E", "Northern": "N", "Western": "W"}),
}

# Names of the regions made above, and of those whose name in Natural Earth isn't the usual one.
NAMES = {
    "BA-BIH": "Federacija Bosna i Hercegovina", "BA-SRP": "Republika Srpska", "BD-1": "Barisal", "BD-2": "Chittagong",
    "BD-3": "Dhaka", "BD-4": "Khulna", "BD-5": "Rajshahi", "BD-6": "Sylhet", "BE-BRU": "Brussels", "BE-VLG": "Flanders",
    "BE-WAL": "Wallonia", "BI-BJ": "Bujumbura", "CO-CUN": "Cundinamarca", "CO-DC": "Bogotá", "CV-B": "Barlavento",
    "CV-S": "Sotavento", "ES-AN": "Andalucía", "ES-AR": "Aragón", "ES-AS": "Asturias", "ES-CB": "Cantabria",
    "ES-CE": "Ceuta", "ES-CL": "Castilla y León", "ES-CM": "Castilla-La Mancha", "ES-CN": "Canarias",
    "ES-CT": "Catalunya", "ES-EX": "Extremadura", "ES-GA": "Galicia", "ES-IB": "Illes Balears", "ES-MC": "Murcia",
    "ES-MD": "Madrid", "ES-ML": "Melilla", "ES-NC": "Navarra", "ES-PV": "País Vasco", "ES-RI": "La Rioja",
    "ES-VC": "Valencia", "FI-01": "Åland", "FR-ARA": "Auvergne-Rhône-Alpes", "FR-BFC": "Bourgogne-Franche-Comté",
    "FR-BRE": "Bretagne", "FR-COR": "Corse", "FR-CVL": "Centre-Val de Loire", "FR-GES": "Grand Est",
    "FR-HDF": "Hauts-de-France", "FR-IDF": "Île-de-France", "FR-NAQ": "Nouvelle-Aquitaine", "FR-NOR": "Normandie",
    "FR-OCC": "Occitanie", "FR-PAC": "Provence-Alpes-Côte d'Azur", "FR-PDL": "Pays de la Loire", "GB-ENG": "England",
    "GB-NIR": "Northern Ireland", "GB-SCT": "Scotland", "GB-WLS": "Wales", "GN-B": "Boké", "GN-C": "Conakry",
    "GN-D": "Kindia", "GN-F": "Faranah", "GN-K": "Kankan", "GN-L": "Labé", "GN-M": "Mamou", "GN-N": "Nzérékoré",
    "GQ-C": "Región Continental", "GQ-I": "Región Insular", "GW-BS": "Bissau", "GW-L": "Leste", "GW-N": "Norte",
    "GW-S": "Sul", "HR-11": "Požeško-Slavonska", "ID-IJ": "Papua", "ID-JW": "Jawa", "ID-KA": "Kalimantan",
    "ID-MA": "Maluku", "ID-NU": "Nusa Tenggara", "ID-SL": "Sulawesi", "ID-SM": "Sumatera", "IE-C": "Connacht",
    "IE-L": "Leinster", "IE-M": "Munster", "IE-U": "Ulster", "IT-21": "Piemonte", "IT-23": "Valle d'Aosta",
    "IT-25": "Lombardia", "IT-32": "Trentino-Alto Adige", "IT-34": "Veneto", "IT-36": "Friuli-Venezia Giulia",
    "IT-42": "Liguria", "IT-45": "Emilia-Romagna", "IT-52": "Toscana", "IT-55": "Umbria", "IT-57": "Marche",
    "IT-62": "Lazio", "IT-65": "Abruzzo", "IT-67": "Molise", "IT-72": "Campania", "IT-75": "Puglia",
    "IT-77": "Basilicata", "IT-78": "Calabria", "IT-82": "Sicilia", "IT-88": "Sardegna", "KN-K": "Saint Kitts",
    "KN-N": "Nevis", "LA-VT": "Vientiane (city)", "LK-1": "Western", "LK-2": "Central", "LK-3": "Southern",
    "LK-4": "Northern", "LK-5": "Eastern", "LK-6": "North Western", "LK-7": "North Central", "LK-8": "Uva",
    "LK-9": "Sabaragamuwa", "LR-GP": "Gbarpolu", "MG-A": "Toamasina", "MG-D": "Antsiranana", "MG-F": "Fianarantsoa",
    "MG-M": "Mahajanga", "MG-T": "Antananarivo", "MG-U": "Toliara", "MW-C": "Central", "MW-N": "Northern",
    "MW-S": "Southern", "NP-1": "Central", "NP-2": "Mid-Western", "NP-3": "Western", "NP-4": "Eastern",
    "NP-5": "Far-Western", "PH-00": "Metro Manila", "PK-NW": "Khyber Pakhtunkhwa", "PT-20": "Açores",
    "RS-VO": "Vojvodina", "RU-MAG": "Magadan", "SB-CH": "Choiseul", "SH-SH": "Saint Helena",
    "TD-BET": "Borkou-Ennedi-Tibesti", "TT-TOB": "Tobago", "UG-C": "Central", "UG-E": "Eastern", "UG-N": "Northern",
    "UG-W": "Western",
    # Of shapes that have another region's name on the map, or that of something larger
    "AZ-LAC": "Laçın", "EC-N": "Napo", "EC-T": "Tungurahua", "ER-AN": "Anseba", "ER-DU": "Debub", "ER-MA": "Maekel",
    "ER-SK": "Semenawi Keyih Bahri", "GY-CU": "Cuyuni-Mazaruni", "GY-DE": "Demerara-Mahaica",
    "GY-EB": "East Berbice-Corentyne", "GY-ES": "Essequibo Islands-West Demerara", "GY-MA": "Mahaica-Berbice",
    "GY-PM": "Pomeroon-Supenaam", "GY-UD": "Upper Demerara-Berbice", "GY-UT": "Upper Takutu-Upper Essequibo",
    "RS-19": "Rasinski", "SD-DW": "Western Darfur", "SI-092": "Podčetrtek", "SI-149": "Bistrica ob Sotli",
    "UZ-TK": "Tashkent (city)", "VN-53": "Bắc Kạn", "VN-66": "Hưng Yên",
}  # fmt: skip
COUNTRY_NAMES = {"CP": "Clipperton Island"}  # not in the CLDR's list, or not under the name wanted

AFRICA = (
    "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW IO KE KM LR LS LY MA MG ML MR MU MW MZ NA "
    "NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW"
)
ASIA = (
    "AE AF AM AZ BD BH BN BT CC CN CX CY GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM "
    "PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE"
)
EUROPE = (
    "AD AL AT AX BA BE BG BY CH CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT "
    "NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK"
)
NORTH_AMERICA = (
    "AG AI AW BB BL BM BQ BS BZ CA CP CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC "
    "TT US VC VG VI"
)
OCEANIA = "AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS"
CONTINENTS = {
    code: name
    for name, codes in {
        "Africa": AFRICA,
        "Antarctica": "AQ BV GS HM TF",
        "Asia": ASIA,
        "Europe": EUROPE,
        "North America": NORTH_AMERICA,
        "Oceania": OCEANIA,
        "South America": "AR BO BR CL CO EC FK GF GY PE PY SR UY VE",
    }.items()
    for code in codes.split()
}


def region_code(properties: dict) -> str:
    """The code this shape's photos get: a region's, or the country's where that is all there is."""
    code = BY_SHAPE.get(properties["adm1_code"]) or properties["iso_3166_2"]
    country = code.split("-")[0] if not code.startswith("-") else None
    if country in BY_ATTRIBUTE:
        attribute, codes = BY_ATTRIBUTE[country]
        value = properties[attribute].strip()
        # Natural Earth gives Melilla its neighbour's region code.
        if codes is None:
            code = "ES-ML" if code == "ES-ML" else value.replace(".", "-")
        else:
            code = f"{country}-{codes[value]}"
    code = RENAMED.get(code, code)
    country = code.split("-")[0]
    if country in UNDIVIDED:
        return country
    if "~" in code:
        raise SystemExit(f"{code} ({properties['name']}, {properties['admin']}) has no region: add it to a table above")
    return code


def polygons(geometry) -> MultiPolygon:
    parts = [p for p in shapely.get_parts(geometry) if p.geom_type == "Polygon" and not p.is_empty]
    return MultiPolygon(parts)


def main() -> None:
    with urllib.request.urlopen(URL, timeout=300) as response:
        features = json.load(response)["features"]
    features = [f for f in features if f["properties"]["iso_3166_2"] not in SKIPPED]
    codes = [region_code(f["properties"]) for f in features]

    # Simplified together, so that neighbours keep sharing one border instead of gaining gaps and overlaps.
    shapes = shapely.make_valid([shape(f["geometry"]) for f in features])
    simple = shapely.coverage_simplify(shapes, TOLERANCE)

    parts, names, sizes = defaultdict(list), {}, Counter()
    for feature, code, whole, reduced in zip(features, codes, shapes, simple, strict=True):
        # A small island may vanish when simplified; it stays as it is then.
        parts[code].append(whole if reduced.is_empty else reduced)
        if whole.area > sizes[code]:  # a region made of several shapes is named after the largest
            sizes[code], names[code] = whole.area, feature["properties"]["name"]

    english = Locale("en", "GB").territories
    rows = []
    for country in sorted({code.split("-")[0] for code in codes}):
        name = COUNTRY_NAMES.get(country) or english[country]
        rows.append([country, name, CONTINENTS[country], parts.get(country)])
    for code in sorted(code for code in parts if "-" in code):
        rows.append([code, NAMES.get(code) or names[code], "", parts[code]])

    text = io.StringIO()
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow(["code", "name", "continent", "shape"])
    for *fields, pieces in rows:
        joined = polygons(shapely.make_valid(shapely.union_all(pieces))) if pieces else None
        if joined is not None:
            rounded = polygons(shapely.set_precision(joined, 10**-DECIMALS))
            joined = joined if rounded.is_empty else rounded
        writer.writerow([*fields, encode(joined) if joined else ""])
    # mtime=0: the same data gives the same file.
    OUTPUT.write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    print(f"{len(rows)} countries and regions, {OUTPUT.stat().st_size / 1e6:.1f} MB")


def encode(geometry: MultiPolygon) -> str:
    """The shape as TWKB in hex, PostGIS's compact format, which `ST_GeomFromTWKB` reads: every coordinate is the
    whole number of thousandths of a degree since the one before it. https://github.com/TWKB/Specification"""
    out = bytearray()
    last = [0, 0]

    def varint(number: int) -> None:
        while number > 0x7F:
            out.append(number & 0x7F | 0x80)
            number >>= 7
        out.append(number)

    out.append(DECIMALS * 2 << 4 | 6)  # precision (zigzag), multipolygon
    out.append(0)  # no bounding box, sizes, ids or extra dimensions
    varint(len(geometry.geoms))
    for polygon in geometry.geoms:
        rings = [polygon.exterior, *polygon.interiors]
        varint(len(rings))
        for ring in rings:
            varint(len(ring.coords))
            for point in ring.coords:
                for axis in (0, 1):
                    value = round(point[axis] * 10**DECIMALS)
                    delta, last[axis] = value - last[axis], value
                    varint(delta << 1 if delta >= 0 else (-delta << 1) - 1)
    return out.hex()


if __name__ == "__main__":
    main()
