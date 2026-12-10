"""Gera o mapa de Kanto do site e os encontros de cada área.

Uso: python scripts/build_site_map.py <caminho/para/pokefirered>

O tilemap do mapa da região (graphics/region_map/kanto.bin) e o layout das seções
(src/data/region_map/) só existem no decomp; o resto vem de db/. Nada em db/ é alterado.

Saída:
  src/assets/map/kanto.png   mapa da região (sem a moldura e o botão de troca de mapa)
  src/data/kanto_map.json    grade clicável: seção de cada célula nas camadas mapa/dungeon
  src/data/encounters.json   por seção: áreas (mapas/andares) com Pokémon por método + especiais,
                             de FR/LG (decomp) e de Red/Blue/Yellow (PokeAPI, em scripts/cache/)
  src/data/leaders.json      por seção: líderes de ginásio, Elite Four e campeão, com tipo e time
  src/assets/badges/N.png    as 8 insígnias de Kanto (do cartão de treinador)
"""
import glob, json, os, re, struct, sys
from collections import defaultdict

from pngtools import crop, read_png, write_png

DECOMP = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DB = os.path.join(ROOT, "db")
SRC = os.path.join(ROOT, "src")

TILESET = os.path.join(DB, "raw", "game", "ui", "region_map", "region_map.png")
GRID_W, GRID_H, CELL = 22, 15, 8
GRID_ORIGIN = (32, 32)           # canto da célula (0,0) na tela do GBA (cursor em 8*x + 36)
CROP = (24, 16, 192, 144)        # área útil do mapa dentro da moldura (x, y, largura, altura)
SWITCH_BUTTON_TILES = [(tx, ty) for tx in (24, 25, 26) for ty in (16, 17, 18)]  # botão Kanto/Sevii
START = "MAPSEC_PALLET_TOWN"

# células de Pokémon Center na rota contam como a própria rota
ALIASES = {"MAPSEC_ROUTE_4_POKECENTER": "MAPSEC_ROUTE_4", "MAPSEC_ROUTE_10_POKECENTER": "MAPSEC_ROUTE_10"}

FIELDS = {"land_mons": "grass", "water_mons": "surf", "rock_smash_mons": "rock_smash", "fishing_mons": "fishing"}

# Pokémon que não são selvagens mas são obtidos num lugar fixo (PokeAPI: location-area -> seção)
SPECIAL_AREAS = {
    "pallet-town-area": "MAPSEC_PALLET_TOWN",
    "cerulean-city-area": "MAPSEC_CERULEAN_CITY",
    "vermilion-city-area": "MAPSEC_VERMILION_CITY",
    "celadon-city-celadon-mansion": "MAPSEC_CELADON_CITY",
    "celadon-city-prize-corner": "MAPSEC_CELADON_CITY",
    "saffron-city-fighting-dojo": "MAPSEC_SAFFRON_CITY",
    "cinnabar-island-cinnabar-lab": "MAPSEC_CINNABAR_ISLAND",
    "kanto-route-2-north-towards-pewter-city": "MAPSEC_ROUTE_2",
    "kanto-route-12-area": "MAPSEC_ROUTE_12",
    "kanto-route-16-area": "MAPSEC_ROUTE_16",
    "kanto-route-18-area": "MAPSEC_ROUTE_18",
    "kanto-power-plant-area": "MAPSEC_POWER_PLANT",
    "seafoam-islands-b4f": "MAPSEC_SEAFOAM_ISLANDS",
    "cerulean-cave-b1f": "MAPSEC_CERULEAN_CAVE",
}
SPECIAL_METHODS = {"gift", "npc-trade", "static", "pokeflute"}
LEAGUE = "MAPSEC_INDIGO_PLATEAU"
# especialidade de cada líder (contar os tipos do time erra: o time da Agatha tem mais Veneno que Fantasma)
SPECIALTY = {
    "leader_brock": "rock", "leader_misty": "water", "leader_lt_surge": "electric", "leader_erika": "grass",
    "leader_koga": "poison", "leader_sabrina": "psychic", "leader_blaine": "fire", "leader_giovanni": "ground",
    "elite_four_lorelei": "ice", "elite_four_bruno": "fighting", "elite_four_agatha": "ghost", "elite_four_lance": "dragon",
}
BADGE_SHEET = os.path.join(DB, "raw", "game", "ui", "trainer_card", "badges.png")  # 8 x 16x16
BADGES = ["Boulder", "Cascade", "Thunder", "Rainbow", "Soul", "Marsh", "Volcano", "Earth"]
VERSIONS = ("firered", "leafgreen")


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save(rel, d):
    path = os.path.join(SRC, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)


def pretty(name):
    """'POKéMON TOWER' -> 'Pokémon Tower', "DIGLETT'S CAVE" -> "Diglett's Cave"."""
    return " ".join(w[0] + w[1:].lower() for w in name.split())


# --- imagem do mapa --------------------------------------------------------------------

def build_image():
    tw_px, th_px, tiles = read_png(TILESET)
    per_row = tw_px // 8
    data = open(os.path.join(DECOMP, "graphics", "region_map", "kanto.bin"), "rb").read()
    tilemap = list(struct.unpack(f"<{len(data) // 2}H", data))
    cols = 30
    # o botão de trocar de mapa (Kanto/Sevii) vira mar: copia o tile vizinho à esquerda
    for tx, ty in SWITCH_BUTTON_TILES:
        tilemap[ty * cols + tx] = tilemap[ty * cols + SWITCH_BUTTON_TILES[0][0] - 1]
    rows = len(tilemap) // cols
    screen = [[(0, 0, 0, 0)] * (cols * 8) for _ in range(rows * 8)]
    for ty in range(rows):
        for tx in range(cols):
            e = tilemap[ty * cols + tx]
            t, hflip, vflip = e & 0x3FF, e >> 10 & 1, e >> 11 & 1
            sx, sy = (t % per_row) * 8, (t // per_row) * 8
            if sy >= th_px:
                continue
            for y in range(8):
                for x in range(8):
                    screen[ty * 8 + y][tx * 8 + x] = tiles[sy + (7 - y if vflip else y)][sx + (7 - x if hflip else x)]
    x, y, w, h = CROP
    out = os.path.join(SRC, "assets", "map")
    os.makedirs(out, exist_ok=True)
    write_png(os.path.join(out, "kanto.png"), crop(screen, x, y, w, h))


# --- grade e encontros -----------------------------------------------------------------

def read_layout():
    text = open(os.path.join(DECOMP, "src", "data", "region_map", "region_map_layout_kanto.h")).read()
    map_part, dungeon_part = text.split("[LAYER_MAP] =", 1)[1].split("[LAYER_DUNGEON] =", 1)
    layers = {}
    for layer, body in (("LAYER_MAP", map_part), ("LAYER_DUNGEON", dungeon_part)):
        rows = re.findall(r"\{([^{}]*)\}", body)
        layers[layer] = [[ALIASES.get(s, s) for s in re.findall(r"MAPSEC_\w+", r)] for r in rows if "MAPSEC_" in r]
        assert len(layers[layer]) == GRID_H and all(len(r) == GRID_W for r in layers[layer]), layer
    return layers


def species_index(dex):
    idx = {"SPECIES_" + re.sub(r"[^A-Z0-9]", "_", p["name"].upper()): p["id"] for p in dex}
    idx.update({"SPECIES_NIDORAN_F": 29, "SPECIES_NIDORAN_M": 32, "SPECIES_MR_MIME": 122})
    return idx


def sub_area(map_name):
    """'MtMoon_B1F' -> 'B1F', 'SafariZone_Center' -> 'Center', 'Route1' -> None."""
    return map_name.split("_", 1)[1].replace("_", " ") if "_" in map_name else None


# --- Red/Blue/Yellow: encontros do PokeAPI, para completar os de FR/LG ----------------
# O fetch_pokeapi.py só guardou locais de FR/LG; aqui baixamos tudo uma vez e guardamos
# só R/B/Y num cache compacto (versionado junto com os scripts).
RBY = ("red", "blue", "yellow")
ALL_VERSIONS = VERSIONS + RBY
RBY_CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", "rby_encounters.json")
RBY_WILD = {"walk": "grass", "surf": "surf", "old-rod": "old_rod", "good-rod": "good_rod", "super-rod": "super_rod"}
# local do PokeAPI -> (seção, mapa de FR/LG onde entra); mapa None = só encontros especiais
RBY_PLACES = {
    "kanto-route-2-north-towards-pewter-city": ("MAPSEC_ROUTE_2", "Route2"),
    "kanto-route-2-south-towards-viridian-city": ("MAPSEC_ROUTE_2", "Route2"),
    "kanto-route-3-pokemon-center": ("MAPSEC_ROUTE_4", None),
    "kanto-route-4-pokemon-center": ("MAPSEC_ROUTE_4", None),
    "kanto-sea-route-21-area": ("MAPSEC_ROUTE_21", "Route21_North"),
    "kanto-underground-path-area": ("MAPSEC_ROUTE_5", None),
    "kanto-safari-zone-middle": ("MAPSEC_KANTO_SAFARI_ZONE", "SafariZone_Center"),
    "kanto-safari-zone-area-1-east": ("MAPSEC_KANTO_SAFARI_ZONE", "SafariZone_East"),
    "kanto-safari-zone-area-2-north": ("MAPSEC_KANTO_SAFARI_ZONE", "SafariZone_North"),
    "kanto-safari-zone-area-3-west": ("MAPSEC_KANTO_SAFARI_ZONE", "SafariZone_West"),
    "kanto-power-plant-area": ("MAPSEC_POWER_PLANT", "PowerPlant"),
    "digletts-cave-area": ("MAPSEC_DIGLETTS_CAVE", "DiglettsCave_B1F"),
    "viridian-forest-area": ("MAPSEC_VIRIDIAN_FOREST", "ViridianForest"),
    "rock-tunnel-b1f": ("MAPSEC_ROCK_TUNNEL", "RockTunnel_1F"),   # o PokeAPI chama os andares de B1F/B2F
    "rock-tunnel-b2f": ("MAPSEC_ROCK_TUNNEL", "RockTunnel_B1F"),
    "celadon-city-celadon-mansion": ("MAPSEC_CELADON_CITY", None),
    "celadon-city-prize-corner": ("MAPSEC_CELADON_CITY", None),
    "cinnabar-island-cinnabar-lab": ("MAPSEC_CINNABAR_ISLAND", None),
    "saffron-city-fighting-dojo": ("MAPSEC_SAFFRON_CITY", None),
    "saffron-city-silph-co-7f": ("MAPSEC_SAFFRON_CITY", None),
    "vermilion-city-ss-anne-dock": ("MAPSEC_VERMILION_CITY", None),
}
RBY_PATTERNS = [  # padrões regulares: (regex, seção, mapa)
    (r"kanto-(?:sea-)?route-(\d+)-area", "MAPSEC_ROUTE_{0}", "Route{0}"),
    (r"kanto-victory-road-2-(\w+)", "MAPSEC_KANTO_VICTORY_ROAD", "VictoryRoad_{U0}"),
    (r"mt-moon-(\w+)", "MAPSEC_MT_MOON", "MtMoon_{U0}"),
    (r"pokemon-mansion-(\w+)", "MAPSEC_POKEMON_MANSION", "PokemonMansion_{U0}"),
    (r"pokemon-tower-(\w+)", "MAPSEC_POKEMON_TOWER", "PokemonTower_{U0}"),
    (r"seafoam-islands-(\w+)", "MAPSEC_SEAFOAM_ISLANDS", "SeafoamIslands_{U0}"),
    (r"cerulean-cave-(\w+)", "MAPSEC_CERULEAN_CAVE", "CeruleanCave_{U0}"),
    (r"([a-z]+)-(city|town|island)-area", "MAPSEC_{U0}_{U1}", "{T0}{T1}"),
]
# Mew: só por evento; fica junto do Mewtwo
EXTRA_SPECIALS = [("MAPSEC_CERULEAN_CAVE", 151, "event", 30)]


def rby_place(area):
    if area in RBY_PLACES:
        return RBY_PLACES[area]
    for pattern, sec, name in RBY_PATTERNS:
        m = re.fullmatch(pattern, area)
        if m:
            g = m.groups()
            fmt = {**{str(i): v for i, v in enumerate(g)}, **{f"U{i}": v.upper() for i, v in enumerate(g)},
                   **{f"T{i}": v.capitalize() for i, v in enumerate(g)}}
            pick = lambda t: re.sub(r"\{(\w+)\}", lambda k: fmt[k.group(1)], t)
            return pick(sec), pick(name)
    raise KeyError(f"local de R/B/Y sem seção: {area}")


def rby_encounters(dex):
    """{id: [{area, version, method, chance, min, max}]} de R/B/Y, com cache local."""
    if not os.path.exists(RBY_CACHE):
        import urllib.request
        out = {}
        for p in dex:
            req = urllib.request.Request(f"https://pokeapi.co/api/v2/pokemon/{p['id']}/encounters",
                                         headers={"User-Agent": "pokepoke-build"})
            rows = []
            for a in json.load(urllib.request.urlopen(req, timeout=30)):
                for v in a["version_details"]:
                    if v["version"]["name"] in RBY:
                        rows += [{"area": a["location_area"]["name"], "version": v["version"]["name"],
                                  "method": d["method"]["name"], "chance": d["chance"],
                                  "min": d["min_level"], "max": d["max_level"]} for d in v["encounter_details"]]
            if rows:
                out[str(p["id"])] = rows
        os.makedirs(os.path.dirname(RBY_CACHE), exist_ok=True)
        with open(RBY_CACHE, "w", encoding="utf-8") as f:
            json.dump(out, f, separators=(",", ":"))
    return {int(k): v for k, v in load(RBY_CACHE).items()}


def tag_versions(versions):
    """None quando aparece em todas as versões; senão a lista em ordem fixa."""
    return None if set(versions) >= set(ALL_VERSIONS) else [v for v in ALL_VERSIONS if v in versions]


def build_encounters(sections_used):
    dex = load(os.path.join(DB, "data", "pokedex.json"))
    sp = species_index(dex)
    maps = {m["id"]: m for m in map(load, glob.glob(os.path.join(DB, "data", "maps", "*.json")))}
    map_id = {m["name"]: m["id"] for m in maps.values()}
    group = load(os.path.join(DB, "data", "wild_encounters.json"))["wild_encounter_groups"][0]
    field_info = {f["type"]: f for f in group["fields"]}

    # área = um mapa (ou andar) dentro da seção
    areas = defaultdict(dict)
    new_area = lambda sec, name: areas[sec].setdefault(
        name, {"map": map_id.get(name), "name": sub_area(name), "rates": {}, "mons": {}})

    def add(area, method, pid, lo, hi, version, chance):
        e = area["mons"].setdefault(method, {}).setdefault(pid, {"id": pid, "min": lo, "max": hi, "chance": {}})
        e["min"], e["max"] = min(e["min"], lo), max(e["max"], hi)
        e["chance"][version] = e["chance"].get(version, 0) + chance

    # FR/LG (decomp): soma a chance dos slots de cada espécie
    for enc in group["encounters"]:
        m = maps[enc["map"]]
        sec = ALIASES.get(m["region_map_section"], m["region_map_section"])
        if sec not in sections_used:
            continue
        label = enc["base_label"]
        versions = [v for v in VERSIONS if label.lower().endswith(v)] or list(VERSIONS)
        area = new_area(sec, m["name"])
        for key, method in FIELDS.items():
            if key not in enc:
                continue
            slot_rates = field_info[key]["encounter_rates"]
            area["rates"][method] = enc[key]["encounter_rate"]
            groups = field_info[key].get("groups") or {method: list(range(len(slot_rates)))}
            for sub, slots in groups.items():
                for slot in slots:
                    mon = enc[key]["mons"][slot]
                    pid = sp.get(mon["species"])
                    if pid is not None:
                        for v in versions:
                            add(area, sub, pid, mon["min_level"], mon["max_level"], v, slot_rates[slot])

    # especiais: (seção, id, método) -> nível e versões
    specials = {}

    def add_special(sec, pid, method, level, versions):
        if sec not in sections_used:
            return
        s = specials.setdefault((sec, pid, method), {"id": pid, "method": method, "level": level, "versions": set()})
        s["level"] = min(s["level"], level)
        s["versions"] |= set(versions)

    for p in dex:
        for e in p["encounters_frlg"]:
            sec = SPECIAL_AREAS.get(e["location_area"])
            methods = {d["method"] for v in e["versions"].values() for d in v["details"]} & SPECIAL_METHODS
            if sec and methods:
                levels = [d["min_level"] for v in e["versions"].values() for d in v["details"] if d["method"] in methods]
                add_special(sec, p["id"], sorted(methods)[0], min(levels), [v for v in e["versions"] if v in VERSIONS])

    # R/B/Y (PokeAPI): selvagens entram nas mesmas áreas; o resto vira especial
    for pid, rows in rby_encounters(dex).items():
        for r in rows:
            sec, name = rby_place(r["area"])
            if sec not in sections_used:
                continue
            if r["method"] in RBY_WILD and name:
                add(new_area(sec, name), RBY_WILD[r["method"]], pid, r["min"], r["max"], r["version"], r["chance"])
            elif r["method"] in SPECIAL_METHODS:
                add_special(sec, pid, r["method"], r["min"], [r["version"]])

    for sec, pid, method, level in EXTRA_SPECIALS:
        add_special(sec, pid, method, level, ALL_VERSIONS)

    out = {}
    for sec in sorted(sections_used):
        lst = []
        for name in sorted(areas[sec]):
            a = areas[sec][name]
            methods = {}
            for sub, bucket in a["mons"].items():
                mons = sorted(bucket.values(), key=lambda e: (-max(e["chance"].values()), e["id"]))
                for e in mons:
                    e["versions"] = tag_versions(e["chance"])
                methods[sub] = mons
            lst.append({"map": a["map"], "name": a["name"], "encounter_rate": a["rates"], "methods": methods})
        special = sorted((s for (k, _, _), s in specials.items() if k == sec), key=lambda s: (s["id"], s["method"]))
        for s in special:
            s["versions"] = tag_versions(s["versions"])
        out[sec] = {"areas": lst, "special": special}
    return out, dex


def build_leaders(dex, sections_used):
    """Líderes de ginásio, Elite Four e campeão, por seção do mapa. Times da 1ª vez (as revanches têm Pokémon da 2ª geração). O time do campeão
    (rival) depende do inicial que ele escolheu: chave = Pokémon inicial do rival."""
    sp = species_index(dex)
    maps = {m["name"]: m for m in map(load, glob.glob(os.path.join(DB, "data", "maps", "*.json")))}

    def entry(d, role, order, **extra):
        trainer = d["trainerPic"].removeprefix("TRAINER_PIC_").lower()  # id em trainers.json
        return {"role": role, "order": order, "trainer": trainer,
                "name": " ".join(w.capitalize() for w in d["trainerName"].split()),
                "type": SPECIALTY.get(trainer),
                "team": [{"id": sp[m["species"]], "level": m["lvl"]} for m in d["party"]], **extra}

    out = defaultdict(list)
    for g in load(os.path.join(DB, "data", "gym_leaders.json")):
        sec = maps[g["map"]]["region_map_section"]
        number = int(re.search(r"BADGE0?(\d+)", g["badge_flag"]).group(1))
        out[sec].append(entry(g["leader_data"], "gym", number, badge=f"{BADGES[number - 1]} Badge",
                              badge_icon=f"assets/badges/{number}.png"))

    league = load(os.path.join(DB, "data", "elite_four_and_champion.json"))
    for order, t in enumerate((t for t in league if t["id"].startswith("TRAINER_ELITE_FOUR_")
                               and not t["id"].endswith("_2")), start=1):
        out[LEAGUE].append(entry(t, "elite_four", order))  # salões da Liga ficam no Indigo Plateau
    champions = [t for t in league if t["id"].startswith("TRAINER_CHAMPION_FIRST_")]
    champ = entry(champions[0], "champion", 5, name="Blue")
    champ["trainer"] = "rival_late"  # o retrato/overworld do rival no site
    champ.pop("team")
    champ["teams"] = {sp["SPECIES_" + t["id"].removeprefix("TRAINER_CHAMPION_FIRST_")]:
                      [{"id": sp[m["species"]], "level": m["lvl"]} for m in t["party"]] for t in champions}
    champ.pop("type")  # time misto, sem especialidade
    out[LEAGUE].append(champ)

    return {sec: sorted(v, key=lambda e: e["order"]) for sec, v in sorted(out.items()) if sec in sections_used}


def build_badges():
    w, h, rows = read_png(BADGE_SHEET)
    bg = rows[0][0]  # cor 0 da paleta = fundo
    out = os.path.join(SRC, "assets", "badges")
    os.makedirs(out, exist_ok=True)
    for n in range(len(BADGES)):
        icon = [[(0, 0, 0, 0) if px == bg else px for px in row] for row in crop(rows, n * h, 0, h, h)]
        write_png(os.path.join(out, f"{n + 1}.png"), icon)


def main():
    if not DECOMP:
        sys.exit("uso: python scripts/build_site_map.py <caminho/para/pokefirered>")
    sections = {s["map_section"]: s for s in load(os.path.join(DECOMP, "src", "data", "region_map", "region_map_sections.json"))["map_sections"]}
    layout = read_layout()
    used = {s for layer in layout.values() for row in layer for s in row} - {"MAPSEC_NONE"}

    build_image()
    build_badges()
    encounters, dex = build_encounters(used)

    def first_cell(sec):
        for layer in ("LAYER_MAP", "LAYER_DUNGEON"):
            for y, row in enumerate(layout[layer]):
                if sec in row:
                    return [row.index(sec), y]

    def kind(sec):
        if any(sec in row for row in layout["LAYER_DUNGEON"]):
            return "dungeon"
        return "route" if sec.startswith("MAPSEC_ROUTE_") else "town"

    save("data/kanto_map.json", {
        "image": "assets/map/kanto.png",
        "size": [CROP[2], CROP[3]],
        "grid": {"cols": GRID_W, "rows": GRID_H, "cell": CELL,
                 "x": GRID_ORIGIN[0] - CROP[0], "y": GRID_ORIGIN[1] - CROP[1]},
        "start": START,
        "layers": {"map": layout["LAYER_MAP"], "dungeon": layout["LAYER_DUNGEON"]},
        "sections": {s: {"name": pretty(sections[s]["name"]), "kind": kind(s), "cell": first_cell(s)} for s in sorted(used)},
    })
    save("data/encounters.json", encounters)
    save("data/leaders.json", build_leaders(dex, used))

    wild = {e["id"] for sec in encounters.values() for a in sec["areas"] for ms in a["methods"].values() for e in ms}
    special = {s["id"] for sec in encounters.values() for s in sec["special"]}
    missing = [p["display_name"] for p in dex if p["id"] not in wild | special]
    print(f"{len(used)} seções; {len(wild)} selvagens + {len(special - wild)} especiais = {len(wild | special)}/151")
    print("fora do mapa:", ", ".join(missing))


if __name__ == "__main__":
    main()
