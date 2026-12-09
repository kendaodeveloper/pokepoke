"""Enxuga os JSONs da PokeAPI para FireRed/LeafGreen + #1-151 e gera db/pokedex.json (visão consolidada).

Rodar depois de fetch_pokeapi.py e extract_decomp.py.
"""
import glob, json, os

DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db")
API = os.path.join(DB, "raw", "pokeapi")
DATA = os.path.join(DB, "data")
VG = "firered-leafgreen"
VERSIONS = {"firered", "leafgreen"}
MAX_DEX = 151


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save(p, d):
    with open(p, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)


def id_of(url):
    return int(url.rstrip("/").split("/")[-1])


def kanto(ref):
    return id_of(ref["url"]) <= MAX_DEX


def frlg_text(entries, key="version_group"):
    return [e for e in entries if (e.get(key) or {}).get("name") in ({VG} if key == "version_group" else VERSIONS)]


def each(kind):
    for p in glob.glob(os.path.join(API, kind, "*.json")):
        yield p, load(p)


def trim():
    for p, d in each("pokemon"):
        moves = []
        for m in d["moves"]:
            det = [v for v in m["version_group_details"] if v["version_group"]["name"] == VG]
            if det:
                moves.append({**m, "version_group_details": det})
        d["moves"] = moves
        save(p, d)
    for p, d in each("pokemon-species"):
        d["flavor_text_entries"] = frlg_text(d["flavor_text_entries"], "version")
        save(p, d)
    for p, d in each("move"):
        d["learned_by_pokemon"] = [x for x in d["learned_by_pokemon"] if kanto(x)]
        d["flavor_text_entries"] = frlg_text(d["flavor_text_entries"])
        save(p, d)
    for p, d in each("ability"):
        d["pokemon"] = [x for x in d["pokemon"] if kanto(x["pokemon"])]
        d["flavor_text_entries"] = frlg_text(d["flavor_text_entries"])
        save(p, d)
    for p, d in each("type"):
        d["pokemon"] = [x for x in d["pokemon"] if kanto(x["pokemon"])]
        d["moves"] = [x for x in d["moves"] if id_of(x["url"]) <= 354]
        save(p, d)
    for p, d in each("item"):
        d["flavor_text_entries"] = frlg_text(d["flavor_text_entries"])
        d["held_by_pokemon"] = [x for x in d["held_by_pokemon"] if kanto(x["pokemon"])]
        d["machines"] = [x for x in d["machines"] if x["version_group"]["name"] == VG]
        save(p, d)
    for p, d in each("location-area"):
        encs = []
        for e in d["pokemon_encounters"]:
            det = [v for v in e["version_details"] if v["version"]["name"] in VERSIONS]
            if det:
                encs.append({**e, "version_details": det})
        d["pokemon_encounters"] = encs
        d["encounter_method_rates"] = [
            {**r, "version_details": [v for v in r["version_details"] if v["version"]["name"] in VERSIONS]}
            for r in d["encounter_method_rates"]
        ]
        save(p, d)


def en(names):
    return next((n["name"] for n in names if n["language"]["name"] == "en"), None)


# nomes da PokeAPI que diferem do nome do arquivo de ícone no decomp
ITEM_IMAGE_ALIASES = {
    "x-defense": "x_defend", "x-sp-atk": "x_special", "parcel": "oaks_parcel", "dowsing-machine": "itemfinder",
    "rm-1-key": "room_1_key", "rm-2-key": "room_2_key", "rm-4-key": "room_4_key", "rm-6-key": "room_6_key",
    "mysticticket": "mystic_ticket", "auroraticket": "aurora_ticket",
}


def build_pokedex():
    moves = {d["name"]: d for _, d in each("move")}
    chains = {d["id"]: d for _, d in each("evolution-chain")}
    machines = {d["id"]: d for _, d in each("machine")}
    tm_of_move = {m["move"]["name"]: m["item"]["name"] for m in machines.values()}

    def flatten_chain(node, out, prev=None):
        out.append({
            "species": node["species"]["name"],
            "id": id_of(node["species"]["url"]),
            "evolves_from": prev,
            "details": node["evolution_details"],
        })
        for n in node["evolves_to"]:
            flatten_chain(n, out, node["species"]["name"])
        return out

    dex = []
    for i in range(1, MAX_DEX + 1):
        p = load(os.path.join(API, "pokemon", f"{i}.json"))
        s = load(os.path.join(API, "pokemon-species", f"{i}.json"))
        enc = load(os.path.join(API, "pokemon-encounters", f"{i}.json"))
        learn = {"level-up": [], "machine": [], "egg": [], "tutor": []}
        for m in p["moves"]:
            for v in m["version_group_details"]:
                method = v["move_learn_method"]["name"]
                entry = {"move": m["move"]["name"]}
                if method == "level-up":
                    entry["level"] = v["level_learned_at"]
                if method == "machine":
                    entry["machine"] = tm_of_move.get(m["move"]["name"])
                learn.setdefault(method, []).append(entry)
        learn["level-up"].sort(key=lambda e: (e["level"], e["move"]))
        learn["machine"].sort(key=lambda e: e.get("machine") or "zz")
        nid = f"{i:03d}"
        dex.append({
            "id": i,
            "name": p["name"],
            "display_name": en(s["names"]),
            "genus": next((g["genus"] for g in s["genera"] if g["language"]["name"] == "en"), None),
            "types": [t["type"]["name"] for t in p["types"]],
            "base_stats": {st["stat"]["name"]: st["base_stat"] for st in p["stats"]},
            "ev_yield": {st["stat"]["name"]: st["effort"] for st in p["stats"] if st["effort"]},
            "abilities": [{"name": a["ability"]["name"], "hidden": a["is_hidden"]} for a in p["abilities"] if not a["is_hidden"]],
            "height_dm": p["height"],
            "weight_hg": p["weight"],
            "base_experience": p["base_experience"],
            "capture_rate": s["capture_rate"],
            "base_happiness": s["base_happiness"],
            "gender_rate": s["gender_rate"],
            "hatch_counter": s["hatch_counter"],
            "growth_rate": s["growth_rate"]["name"],
            "egg_groups": [e["name"] for e in s["egg_groups"]],
            "color": s["color"]["name"],
            "habitat": (s.get("habitat") or {}).get("name"),
            "is_legendary": s["is_legendary"],
            "is_mythical": s["is_mythical"],
            "pokedex_entries": {
                e["version"]["name"]: e["flavor_text"].replace("\n", " ").replace("\f", " ")
                for e in s["flavor_text_entries"] if e["language"]["name"] == "en"
            },
            "evolution_chain": flatten_chain(chains[id_of(s["evolution_chain"]["url"])]["chain"], []),
            "learnset_frlg": learn,
            "encounters_frlg": [
                {
                    "location_area": a["location_area"]["name"],
                    "versions": {
                        v["version"]["name"]: {
                            "max_chance": v["max_chance"],
                            "details": [
                                {"method": d["method"]["name"], "min_level": d["min_level"], "max_level": d["max_level"], "chance": d["chance"]}
                                for d in v["encounter_details"]
                            ],
                        }
                        for v in a["version_details"] if v["version"]["name"] in VERSIONS
                    },
                }
                for a in enc
            ],
            "images": {
                "front": f"assets/images/pokemon/front/{nid}.png",
                "back": f"assets/images/pokemon/back/{nid}.png",
                "shiny_front": f"assets/images/pokemon/shiny/front/{nid}.png",
                "shiny_back": f"assets/images/pokemon/shiny/back/{nid}.png",
                "icon": f"assets/images/pokemon/icon/{nid}.png",
                "footprint": f"assets/images/pokemon/footprint/{nid}.png",
            },
            "cry": f"assets/audio/cries/{nid}.ogg",
        })
    save(os.path.join(DATA, "pokedex.json"), dex)

    # tabela de moves resumida (Gen I-III)
    save(os.path.join(DATA, "moves.json"), [
        {
            "id": m["id"], "name": m["name"], "display_name": en(m["names"]), "type": m["type"]["name"],
            "damage_class": m["damage_class"]["name"], "power": m["power"], "accuracy": m["accuracy"], "pp": m["pp"],
            "priority": m["priority"], "target": m["target"]["name"], "effect_chance": m["effect_chance"],
            "effect": next((e["short_effect"] for e in m["effect_entries"] if e["language"]["name"] == "en"), None),
            "description": next((e["flavor_text"] for e in m["flavor_text_entries"] if e["language"]["name"] == "en"), None),
            "tm": tm_of_move.get(m["name"]),
        }
        for m in sorted(moves.values(), key=lambda m: m["id"])
    ])

    # tabela de itens resumida (itens da Gen III)
    decomp = {i["itemId"]: i for i in load(os.path.join(DB, "raw", "game", "items.json"))["items"]}
    items = []
    for _, it in sorted(each("item"), key=lambda x: x[1]["id"]):
        img = f"assets/images/items/{ITEM_IMAGE_ALIASES.get(it['name'], it['name'].replace('-', '_'))}.png"
        const = "ITEM_" + os.path.basename(img)[:-4].upper()
        items.append({
            "id": it["id"], "name": it["name"], "display_name": en(it["names"]),
            "game_id": const if const in decomp else None,
            "price": decomp[const]["price"] if const in decomp else None,
            "pocket": decomp[const]["pocket"] if const in decomp else None,
            "category": it["category"]["name"],
            "effect": next((e["short_effect"] for e in it["effect_entries"] if e["language"]["name"] == "en"), None),
            "description": next((e["text"] for e in it["flavor_text_entries"] if e["language"]["name"] == "en"), None),
            "image": img if os.path.exists(os.path.join(DB, img)) else None,
        })
    save(os.path.join(DATA, "items.json"), items)
    print("pokedex", len(dex), "moves", len(moves), "items", len(items), "sem imagem:", sum(i["image"] is None for i in items))


if __name__ == "__main__":
    trim()
    build_pokedex()
