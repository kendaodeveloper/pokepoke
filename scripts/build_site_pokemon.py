"""Gera os dados enxutos dos 151 para o site (src/data/) e copia os assets que eles usam.

Saída:
  src/data/pokemon.json       151 espécies (tipos, stats, learnset FRLG, evolução, drops, imagens, cry)
  src/data/moves.json         golpes que os 151 aprendem (por nível ou MT/MO; tutor e ovo não existem no jogo)
  src/data/items.json         drops, itens de evolução, Poké Balls e remédios
  src/data/abilities.json     habilidades usadas pelos 151 (texto de FRLG)
  src/data/types.json         17 tipos da 3ª geração, ícone e tabela de efetividade
  src/data/natures.json       25 naturezas
  src/data/growth_rates.json  exp. total por nível (1-100)
  src/assets/pokemon/{front,shiny,back,shiny_back,icon}/NNN.png, src/assets/cries/NNN.wav
  src/assets/items/<nome>.png, src/assets/types/<tipo>.png

Rodar depois de build_pokedex.py. Só lê de db/ — nada em db/ é alterado.
"""
import glob, json, os, shutil

from pngtools import crop, read_png, write_png

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DB = os.path.join(ROOT, "db")
API = os.path.join(DB, "raw", "pokeapi")
DATA = os.path.join(DB, "data")
SRC = os.path.join(ROOT, "src")
OUT_DATA = os.path.join(SRC, "data")
OUT_ASSETS = os.path.join(SRC, "assets")

VERSIONS = {"firered", "leafgreen"}
GEN3_TYPES = ["normal", "fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel",
              "fire", "water", "grass", "electric", "psychic", "ice", "dragon", "dark"]
GENERATIONS = ["generation-i", "generation-ii", "generation-iii", "generation-iv", "generation-v",
               "generation-vi", "generation-vii", "generation-viii", "generation-ix"]
EVO_ITEMS = {"fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone"}
ITEM_CATEGORIES = {"healing", "status-cures", "revival"}  # sem PP (Ether, Elixir): o PP não acaba no jogo
RODS = {"old-rod", "good-rod", "super-rod"}  # presentes (GIFTS); liberam a pesca
# efeito das pedras só com os 151 (o da PokéAPI cita Skitty, Munna, Pansear…)
STONE_EFFECTS = {
    "moon-stone": "Evolves a Clefairy into Clefable, a Jigglypuff into Wigglytuff, a Nidorina into Nidoqueen, or a Nidorino into Nidoking.",
    "fire-stone": "Evolves an Eevee into Flareon, a Growlithe into Arcanine, or a Vulpix into Ninetales.",
    "thunder-stone": "Evolves an Eevee into Jolteon or a Pikachu into Raichu.",
    "water-stone": "Evolves an Eevee into Vaporeon, a Poliwhirl into Poliwrath, a Shellder into Cloyster, or a Staryu into Starmie.",
    "leaf-stone": "Evolves an Exeggcute into Exeggutor, a Gloom into Vileplume, or a Weepinbell into Victreebel.",
}
EXTRA_ITEMS = {"rare-candy", "cheri-berry", "pecha-berry", "lum-berry", "bicycle"}  # mochila, drops e a Bicicleta (loja)
OTHER_EFFECTS = {"bicycle": "Travel across the map faster.", "safari-ball": "Tries to catch a wild Pokémon. Success rate is 1.75×."}
# frutas: só caem dos selvagens e se usam pela mochila (ninguém segura item)
BERRY_EFFECTS = {
    "oran-berry": "Restores 10 HP.", "sitrus-berry": "Restores 30 HP.", "cheri-berry": "Cures paralysis.",
    "chesto-berry": "Cures sleep.", "pecha-berry": "Cures poison.", "rawst-berry": "Cures a burn.",
    "aspear-berry": "Cures freezing.", "lum-berry": "Cures any status ailment.",
}
BERRY_DESCRIPTION = "A fruit dropped by wild Pokémon. It can only be used from the Bag."
STAT_KEYS = {"hp": "hp", "attack": "atk", "defense": "def",
             "special-attack": "spa", "special-defense": "spd", "speed": "spe"}

# ícones de tipo em raw/game/ui/interface/menu_info.png: 32x12, coordenada (x, y) de cada um
TYPE_ICON_SHEET = os.path.join(DB, "raw", "game", "ui", "interface", "menu_info.png")
TYPE_ICON_POS = {
    "normal": (0, 16), "fire": (32, 16), "water": (64, 16), "grass": (96, 16),
    "electric": (0, 32), "rock": (32, 32), "ground": (64, 32), "ice": (96, 32),
    "flying": (0, 48), "fighting": (32, 48), "ghost": (64, 48), "bug": (96, 48),
    "poison": (0, 64), "psychic": (32, 64), "steel": (64, 64), "dark": (96, 64),
    "dragon": (0, 80),
}
TYPE_ICON_SIZE = (32, 12)


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save(name, d):
    with open(os.path.join(OUT_DATA, name), "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)


def bottom_pad(rel):
    """Linhas transparentes na base do sprite (para alinhar os pés na plataforma da batalha)."""
    _, h, rows = read_png(os.path.join(DB, rel))
    return next((h - 1 - y for y in range(h - 1, -1, -1) if any(px[3] for px in rows[y])), h)


def copy(src_rel, dst_rel):
    dst = os.path.join(SRC, dst_rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(os.path.join(DB, src_rel), dst)
    return dst_rel


def text(s):
    return " ".join(s.split()) if s else s


def en(entries, key, vg=None):
    for e in entries:
        if e["language"]["name"] == "en" and (vg is None or e["version_group"]["name"] == vg):
            return text(e[key])


# O PokeAPI traz os valores atuais; os `past_*` dizem o que valia ATÉ cada geração (ou grupo de
# versões). Para FRLG, desfazemos as mudanças da mais nova para a mais velha, parando na 3ª
def since_gen3(past, key=lambda x: GENERATIONS.index(x["generation"]["name"]), floor=GENERATIONS.index("generation-iii")):
    return sorted((x for x in past if key(x) >= floor), key=lambda x: -key(x))


def gen3_pokemon(pid):
    """Tipos, base stats e habilidades (não ocultas) da espécie em FRLG: Clefairy era Normal (Fada
    veio na 6ª), Pikachu tinha Def 30 (mudou na 6ª), Pidgey ganhou Tangled Feet na 4ª, Gengar
    trocou Levitate por Cursed Body na 7ª."""
    raw = load(os.path.join(API, "pokemon", f"{pid}.json"))
    types = [t["type"]["name"] for t in sorted(raw["types"], key=lambda t: t["slot"])]
    for past in since_gen3(raw.get("past_types", [])):
        types = [t["type"]["name"] for t in sorted(past["types"], key=lambda t: t["slot"])]
    stats = {s["stat"]["name"]: s["base_stat"] for s in raw["stats"]}
    for past in since_gen3(raw.get("past_stats", [])):
        stats.update({s["stat"]["name"]: s["base_stat"] for s in past["stats"]})
    slots = {a["slot"]: a["ability"]["name"] for a in raw["abilities"] if not a["is_hidden"]}
    for past in since_gen3(raw.get("past_abilities", [])):
        for a in past["abilities"]:
            if a["is_hidden"]:
                continue
            if a["ability"]:
                slots[a["slot"]] = a["ability"]["name"]
            else:
                slots.pop(a["slot"], None)
    return {"types": types, "stats": {STAT_KEYS[k]: stats[k] for k in STAT_KEYS}, "abilities": [slots[k] for k in sorted(slots)]}


FRLG_VG = 7  # id do grupo de versões firered-leafgreen no PokeAPI (os ids seguem a ordem de lançamento)
# o que o PokeAPI guarda para a 3ª geração mas o jogo não sabe tratar: Hidden Power tem poder
# variável (fica o 60 atual) e Curse era do tipo "???" (fica Fantasma, como hoje)
GEN3_MOVE_KEEP = {"hidden-power": ("power",), "curse": ("type",)}


def gen3_moves():
    """Poder, precisão, PP e tipo de cada golpe em FRLG (`past_values` por grupo de versões):
    Thunderbolt tinha 95 (90 desde X/Y), Charm era Normal (Fada desde X/Y)."""
    out = {}
    vg = lambda x: int(x["version_group"]["url"].rstrip("/").split("/")[-1])
    for f in glob.glob(os.path.join(API, "move", "*.json")):
        raw = load(f)
        m = {"power": raw["power"], "accuracy": raw["accuracy"], "pp": raw["pp"], "type": raw["type"]["name"]}
        for past in since_gen3(raw.get("past_values", []), key=vg, floor=FRLG_VG):
            m.update({k: past[k] for k in ("power", "accuracy", "pp") if past[k] is not None})
            if past["type"]:
                m["type"] = past["type"]["name"]
        for k in GEN3_MOVE_KEEP.get(raw["name"], ()):
            m[k] = raw[k]["name"] if k == "type" else raw[k]
        m["effects"] = move_effects(raw)
        out[raw["name"]] = m
    return out


MOVE_STATS = dict(STAT_KEYS, accuracy="acc", evasion="eva")


def move_effects(raw):
    """O que o golpe faz além do dano (meta do PokeAPI), só com os campos que têm valor:
    status (`ailment`, chance 0 = sempre), mudança de atributos (`stats`: [atributo, estágios];
    `self`: no próprio usuário), dreno/recuo (% do dano), cura (% do PS), vários acertos,
    crítico alto e duração (turnos) de sono/confusão/preso."""
    meta = raw.get("meta") or {}
    cat = (meta.get("category") or {}).get("name")
    out = {}
    ailment = (meta.get("ailment") or {}).get("name")
    if ailment not in (None, "none"):
        out["ailment"] = ailment
        out["ailment_chance"] = meta.get("ailment_chance") or 0
    if raw["stat_changes"]:
        out["stats"] = [[MOVE_STATS[s["stat"]["name"]], s["change"]] for s in raw["stat_changes"]]
        out["stat_chance"] = meta.get("stat_chance") or 0
        out["self"] = raw["target"]["name"] == "user" or cat == "damage-raise"
    for key in ("drain", "healing", "min_hits", "max_hits", "min_turns", "max_turns", "crit_rate"):
        if meta.get(key):
            out[key] = meta[key]
    return out


def build_type_icons():
    _, _, rows = read_png(TYPE_ICON_SHEET)
    bg = rows[0][127]  # canto vazio da folha = cor de fundo
    out = os.path.join(OUT_ASSETS, "types")
    os.makedirs(out, exist_ok=True)
    w, h = TYPE_ICON_SIZE
    for name, (x0, y0) in TYPE_ICON_POS.items():
        icon = [[(0, 0, 0, 0) if px == bg else px for px in row] for row in crop(rows, x0, y0, w, h)]
        write_png(os.path.join(out, f"{name}.png"), icon)


# --- dados -----------------------------------------------------------------------------

def build_types():
    by_name = {t["name"]: t for t in map(load, glob.glob(os.path.join(API, "type", "*.json")))}
    gen3 = GENERATIONS.index("generation-iii")
    chart = {}
    for name in GEN3_TYPES:
        t = by_name[name]
        rel = t["damage_relations"]
        # past_damage_relations vale até a geração indicada; pega a mais antiga que cobre a 3ª
        past = [p for p in t["past_damage_relations"] if GENERATIONS.index(p["generation"]["name"]) >= gen3]
        if past:
            rel = min(past, key=lambda p: GENERATIONS.index(p["generation"]["name"]))["damage_relations"]
        mult = {}
        for key, m in (("no_damage_to", 0), ("half_damage_to", 0.5), ("double_damage_to", 2)):
            for target in rel[key]:
                if target["name"] in GEN3_TYPES:
                    mult[target["name"]] = m
        chart[name] = mult
    return [{"name": n, "display_name": n.capitalize(), "icon": f"assets/types/{n}.png",
             "damage_class": "physical" if GEN3_TYPES.index(n) < GEN3_TYPES.index("fire") else "special",
             "attack": chart[n]} for n in GEN3_TYPES]


def evolution(p, ids):
    """Só as evoluções dentro dos 151, com a regra de Red/Blue."""
    def rule(entry):
        details = [d for d in entry["details"] if d["version_group"]["name"] == "red-blue"] or entry["details"]
        d = details[0]
        r = {"trigger": d["trigger"]["name"]}
        if d.get("min_level"): r["level"] = d["min_level"]
        if d.get("item"): r["item"] = d["item"]["name"]
        return r

    chain = [e for e in p["evolution_chain"] if e["id"] in ids]
    by_species = {e["species"]: e for e in chain}
    prev = by_species.get(p["name"], {}).get("evolves_from")
    return {
        "from": by_species[prev]["id"] if prev in by_species else None,
        "to": [{"id": e["id"], **rule(e)} for e in chain if e["evolves_from"] == p["name"]],
    }


def held_items(pid):
    x = load(os.path.join(API, "pokemon", f"{pid}.json"))
    out = []
    for h in x.get("held_items", []):
        rarity = {v["rarity"] for v in h["version_details"] if v["version"]["name"] in VERSIONS}
        if rarity:
            out.append({"item": h["item"]["name"], "rarity": max(rarity)})
    return out


def main():
    for d in (OUT_DATA,):
        os.makedirs(d, exist_ok=True)
    for d in ("pokemon", "cries", "items", "types"):
        shutil.rmtree(os.path.join(OUT_ASSETS, d), ignore_errors=True)

    dex = load(os.path.join(DATA, "pokedex.json"))
    ids = {p["id"] for p in dex}
    all_moves = {m["name"]: m for m in load(os.path.join(DATA, "moves.json"))}
    all_items = {i["name"]: i for i in load(os.path.join(DATA, "items.json"))}

    pokemon, used_moves, used_items, used_abilities = [], set(), set(EVO_ITEMS) | EXTRA_ITEMS, set()
    for p in dex:
        n = f"{p['id']:03d}"
        ls = p["learnset_frlg"]
        drops = held_items(p["id"])
        used_items |= {d["item"] for d in drops}
        g3 = gen3_pokemon(p["id"])
        abilities = g3["abilities"]
        used_abilities |= set(abilities)
        learnset = {
            "level": [[m["level"], m["move"]] for m in ls["level-up"]],
            "tm": sorted(m["move"] for m in ls["machine"]),
        }
        used_moves |= {m for _, m in learnset["level"]} | set(learnset["tm"])
        pokemon.append({
            "id": p["id"],
            "name": p["name"],
            "display_name": p["display_name"],
            "genus": p["genus"],
            "types": g3["types"],
            "stats": g3["stats"],
            "ev_yield": {STAT_KEYS[k]: v for k, v in p["ev_yield"].items()},
            "abilities": abilities,
            "height_m": p["height_dm"] / 10,
            "weight_kg": p["weight_hg"] / 10,
            "base_exp": p["base_experience"],
            "capture_rate": p["capture_rate"],
            "base_happiness": p["base_happiness"],
            "gender_rate": p["gender_rate"],
            "growth_rate": p["growth_rate"],
            "legendary": p["is_legendary"] or p["is_mythical"],
            "dex_entry": text(p["pokedex_entries"].get("firered")),
            "dex_entry_lg": text(p["pokedex_entries"].get("leafgreen")),
            "evolution": evolution(p, ids),
            "learnset": learnset,
            "held_items": drops,
            "images": {
                "front": copy(p["images"]["front"], f"assets/pokemon/front/{n}.png"),
                "shiny": copy(p["images"]["shiny_front"], f"assets/pokemon/shiny/{n}.png"),
                "back": copy(p["images"]["back"], f"assets/pokemon/back/{n}.png"),
                "shiny_back": copy(p["images"]["shiny_back"], f"assets/pokemon/shiny_back/{n}.png"),
                "icon": copy(p["images"]["icon"], f"assets/pokemon/icon/{n}.png"),
            },
            "sprite_pad": {"front": bottom_pad(p["images"]["front"]), "back": bottom_pad(p["images"]["back"])},
            "cry": copy(f"assets/audio/cries/{n}.wav", f"assets/cries/{n}.wav"),
        })

    missing = used_moves - set(all_moves)
    assert not missing, f"golpes sem dados: {sorted(missing)}"
    g3_moves = gen3_moves()
    moves = [{
        "id": m["id"], "name": m["name"], "display_name": m["display_name"], **g3_moves[m["name"]],
        "damage_class": m["damage_class"],
        "priority": m["priority"], "target": m["target"], "effect_chance": m["effect_chance"],
        "effect": text(m["effect"]), "description": text(m["description"]), "tm": m["tm"],
    } for m in sorted((all_moves[n] for n in used_moves), key=lambda m: m["id"])]

    for i in all_items.values():
        if i["pocket"] == "POCKET_POKE_BALLS" or i["category"] in ITEM_CATEGORIES or i["name"] in RODS:
            used_items.add(i["name"])
    items = []
    for i in sorted((all_items[n] for n in used_items), key=lambda i: i["id"]):
        img = i.get("image")
        has_img = img and os.path.exists(os.path.join(DB, img))
        items.append({
            "id": i["id"], "name": i["name"], "display_name": i["display_name"], "price": i["price"],
            "pocket": i["pocket"].removeprefix("POCKET_").lower(), "category": i["category"],
            "effect": STONE_EFFECTS.get(i["name"]) or BERRY_EFFECTS.get(i["name"]) or OTHER_EFFECTS.get(i["name"]) or text(i["effect"]),
            "description": BERRY_DESCRIPTION if i["name"] in BERRY_EFFECTS else text(i["description"]),
            "image": copy(img, f"assets/items/{i['name']}.png") if has_img else None,
        })
    # Link Cable: não existe no jogo; substitui a evolução por troca (ícone do Itemfinder)
    items.append({
        "id": 237, "name": "link-cable", "display_name": "Link Cable", "price": 0, "pocket": "items",
        "category": "evolution", "effect": "Evolves Pokémon that only evolve by trading.",
        "description": "A link cable. Certain POKéMON evolve when connected to it.",
        "image": copy("assets/images/items/itemfinder.png", "assets/items/link-cable.png"),
    })
    # Running Shoes: no FRLG não são item da mochila; aqui são um item-chave (vêm com a insígnia do Brock)
    items.append({
        "id": 428, "name": "running-shoes", "display_name": "Running Shoes", "price": 0, "pocket": "key_items",
        "category": "gameplay", "effect": "Travel across the map faster than walking.",
        "description": "A pair of sneakers for running faster than walking.",
        "image": copy("assets/images/items/running-shoes.png", "assets/items/running-shoes.png"),
    })

    abilities = []
    for f in glob.glob(os.path.join(API, "ability", "*.json")):
        a = load(f)
        if a["name"] in used_abilities:
            abilities.append({
                "name": a["name"],
                "display_name": next(x["name"] for x in a["names"] if x["language"]["name"] == "en"),
                "description": en(a["flavor_text_entries"], "flavor_text", "firered-leafgreen"),
                "effect": en(a["effect_entries"], "short_effect"),
            })
    abilities.sort(key=lambda a: a["name"])

    natures = sorted(({
        "name": n["name"], "display_name": n["name"].capitalize(),
        "up": STAT_KEYS[n["increased_stat"]["name"]] if n["increased_stat"] else None,
        "down": STAT_KEYS[n["decreased_stat"]["name"]] if n["decreased_stat"] else None,
    } for n in map(load, glob.glob(os.path.join(API, "nature", "*.json")))), key=lambda n: n["name"])

    growth = {}
    for g in map(load, glob.glob(os.path.join(API, "growth-rate", "*.json"))):
        exp = sorted((lv["level"], lv["experience"]) for lv in g["levels"])
        growth[g["name"]] = [e for _, e in exp]

    build_type_icons()
    save("pokemon.json", pokemon)
    save("moves.json", moves)
    save("items.json", items)
    save("abilities.json", abilities)
    save("types.json", build_types())
    save("natures.json", natures)
    save("growth_rates.json", growth)
    print(f"{len(pokemon)} pokémon, {len(moves)} golpes, {len(items)} itens, {len(abilities)} habilidades")


if __name__ == "__main__":
    main()
