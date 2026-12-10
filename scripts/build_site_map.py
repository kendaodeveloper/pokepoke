"""Gera o mapa de Kanto do site e os encontros de cada área.

Uso: python scripts/build_site_map.py <caminho/para/pokefirered>

O tilemap do mapa da região (graphics/region_map/kanto.bin) e o layout das seções
(src/data/region_map/) só existem no decomp; o resto vem de db/. Nada em db/ é alterado.

Saída:
  src/assets/map/kanto.png   mapa da região (sem a moldura e o botão de troca de mapa)
  src/data/kanto_map.json    grade clicável: seção de cada célula nas camadas mapa/dungeon
  src/data/encounters.json   por seção: áreas (mapas/andares) com Pokémon por método + especiais
  src/data/leaders.json      por seção: líderes de ginásio, Elite Four e campeão, com tipo e time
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


def build_encounters(sections_used):
    dex = load(os.path.join(DB, "data", "pokedex.json"))
    sp = species_index(dex)
    maps = {m["id"]: m for m in map(load, glob.glob(os.path.join(DB, "data", "maps", "*.json")))}
    group = load(os.path.join(DB, "data", "wild_encounters.json"))["wild_encounter_groups"][0]
    field_info = {f["type"]: f for f in group["fields"]}

    # área = um mapa (ou andar) dentro da seção
    areas = defaultdict(dict)
    for enc in group["encounters"]:
        m = maps[enc["map"]]
        sec = ALIASES.get(m["region_map_section"], m["region_map_section"])
        if sec not in sections_used:
            continue
        label = enc["base_label"]
        versions = [v for v in VERSIONS if label.lower().endswith(v)] or list(VERSIONS)
        area = areas[sec].setdefault(m["name"], {"map": m["id"], "name": sub_area(m["name"]), "rates": {}, "mons": {}})
        for key, method in FIELDS.items():
            if key not in enc:
                continue
            slot_rates = field_info[key]["encounter_rates"]
            area["rates"][method] = enc[key]["encounter_rate"]
            groups = field_info[key].get("groups") or {method: list(range(len(slot_rates)))}
            for sub, slots in groups.items():
                bucket = area["mons"].setdefault(sub, {})
                for slot in slots:
                    mon = enc[key]["mons"][slot]
                    pid = sp.get(mon["species"])
                    if pid is None:
                        continue
                    e = bucket.setdefault(pid, {"id": pid, "min": mon["min_level"], "max": mon["max_level"], "chance": {}})
                    e["min"] = min(e["min"], mon["min_level"])
                    e["max"] = max(e["max"], mon["max_level"])
                    for v in versions:
                        e["chance"][v] = e["chance"].get(v, 0) + slot_rates[slot]

    out = {}
    for sec in sorted(sections_used):
        lst = []
        for name in sorted(areas[sec]):
            a = areas[sec][name]
            methods = {}
            for sub, bucket in a["mons"].items():
                mons = sorted(bucket.values(), key=lambda e: (-max(e["chance"].values()), e["id"]))
                for e in mons:
                    e["versions"] = sorted(e["chance"]) if len(e["chance"]) < len(VERSIONS) else None
                methods[sub] = mons
            lst.append({"map": a["map"], "name": a["name"], "encounter_rate": a["rates"], "methods": methods})
        out[sec] = {"areas": lst, "special": []}

    for p in dex:
        for e in p["encounters_frlg"]:
            sec = SPECIAL_AREAS.get(e["location_area"])
            methods = {d["method"] for v in e["versions"].values() for d in v["details"]} & SPECIAL_METHODS
            if not sec or not methods or sec not in out:
                continue
            levels = [d["min_level"] for v in e["versions"].values() for d in v["details"] if d["method"] in methods]
            versions = sorted(v for v in e["versions"] if v in VERSIONS)
            out[sec]["special"].append({"id": p["id"], "method": sorted(methods)[0], "level": min(levels),
                                        "versions": versions if len(versions) < len(VERSIONS) else None})
    for sec in out.values():
        sec["special"].sort(key=lambda s: s["id"])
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
        out[sec].append(entry(g["leader_data"], "gym", number, badge=f"{BADGES[number - 1]} Badge"))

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


def main():
    if not DECOMP:
        sys.exit("uso: python scripts/build_site_map.py <caminho/para/pokefirered>")
    sections = {s["map_section"]: s for s in load(os.path.join(DECOMP, "src", "data", "region_map", "region_map_sections.json"))["map_sections"]}
    layout = read_layout()
    used = {s for layer in layout.values() for row in layer for s in row} - {"MAPSEC_NONE"}

    build_image()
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
