"""Extrai dados e imagens de FireRed/LeafGreen a partir do decomp pret/pokefirered.

Uso: python scripts/extract_decomp.py <caminho/para/pokefirered>
Gera db/data/*.json, db/assets/{images,audio}/** e db/raw/game/**.
"""
import glob, json, os, re, shutil, struct, sys
from collections import defaultdict
from PIL import Image

SRC = os.path.abspath(sys.argv[1])
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db")
DATA = os.path.join(ROOT, "data")            # JSONs prontos para uso
IMG = os.path.join(ROOT, "assets", "images")  # imagens prontas (PNG RGBA)
AUD = os.path.join(ROOT, "assets", "audio")   # cries e músicas/efeitos
RAW = os.path.join(ROOT, "raw", "game")       # material bruto do jogo (tilesets, ui indexada, engine de som)
MAX_DEX = 151


def src(*p):
    return os.path.join(SRC, *p)


def read(*p):
    with open(src(*p), encoding="utf-8") as f:
        return f.read()


def dump(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def jasc(path):
    lines = open(path).read().split("\n")
    n = int(lines[2])
    return [tuple(map(int, l.split())) for l in lines[3:3 + n]]


def flat(pal):
    return [c for rgb in pal for c in rgb]


def save_png(im, path, transparent_index=0):
    """Salva PNG RGBA com a cor do índice 0 transparente (como no GBA)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if im.mode == "P" and transparent_index is not None:
        im.info["transparency"] = transparent_index
        im = im.convert("RGBA")
    im.save(path)


# ---------------------------------------------------------------- constantes
def defines(path):
    out = {}
    for m in re.finditer(r"#define\s+(\w+)\s+\(?(\d+|0x[0-9A-Fa-f]+)\)?", read(path)):
        out[m.group(1)] = int(m.group(2), 0)
    return out


SPECIES = defines("include/constants/species.h")
species_by_id = {v: k for k, v in SPECIES.items() if k.startswith("SPECIES_") and 1 <= v <= MAX_DEX}
KANTO_SPECIES = set(species_by_id.values())


# ---------------------------------------------------------------- textos
def parse_texts(content):
    texts, cur = {}, None
    for line in content.split("\n"):
        m = re.match(r"^(\w+)::", line)
        if m:
            cur = m.group(1)
            texts[cur] = ""
            continue
        m = re.match(r'^\s*\.string\s+"(.*)"', line)
        if m and cur:
            texts[cur] += m.group(1)
        elif line.strip() and not line.strip().startswith(".string"):
            cur = None
    return {k: v for k, v in texts.items() if v}


ALL_TEXTS = {}
for f in glob.glob(src("data/text/*.inc")) + glob.glob(src("data/maps/*/text.inc")) + glob.glob(src("data/scripts/*.inc")):
    ALL_TEXTS.update(parse_texts(open(f, encoding="utf-8").read()))


def clean(t):
    """Converte a string do jogo em texto legível (\\n quebra de linha, \\p novo parágrafo, $ fim)."""
    return t.replace("\\p", "\n\n").replace("\\n", "\n").replace("\\l", "\n").rstrip("$")


def script_blocks(content):
    blocks, cur = {}, None
    for line in content.split("\n"):
        m = re.match(r"^(\w+)::", line)
        if m:
            cur = m.group(1)
            blocks[cur] = []
        elif cur:
            blocks[cur].append(line.strip())
    return blocks


ALL_SCRIPTS = {}
for f in glob.glob(src("data/maps/*/scripts.inc")) + glob.glob(src("data/scripts/*.inc")):
    ALL_SCRIPTS.update(script_blocks(open(f, encoding="utf-8").read()))


def resolve_script(label, depth=0, seen=None):
    """Segue o script (goto/call) e coleta textos, treinadores, itens dados e lojas."""
    seen = seen if seen is not None else set()
    info = {"texts": [], "trainers": [], "items_given": [], "mart": None}
    if not label or label in seen or depth > 4 or label not in ALL_SCRIPTS:
        return info
    seen.add(label)
    for line in ALL_SCRIPTS[label]:
        for tok in re.findall(r"\b\w+\b", line):
            if tok in ALL_TEXTS and tok not in info["texts"]:
                info["texts"].append(tok)
        m = re.match(r"trainerbattle\w*\s+(TRAINER_\w+)", line)
        if m:
            info["trainers"].append(m.group(1))
        m = re.match(r"(?:giveitem\w*|finditem)\s+(?:\w+_Text_\w+,\s*)?(ITEM_\w+)", line)
        if m:
            info["items_given"].append(m.group(1))
        m = re.match(r"pokemart\s+(\w+)", line)
        if m:
            info["mart"] = m.group(1)
        m = re.match(r"(?:goto|call)(?:_if\w*)?\s+.*?(\w+_EventScript_\w+|EventScript_\w+)\s*$", line)
        if m:
            sub = resolve_script(m.group(1), depth + 1, seen)
            for k in ("texts", "trainers", "items_given"):
                info[k] += [x for x in sub[k] if x not in info[k]]
            info["mart"] = info["mart"] or sub["mart"]
        if line in ("end", "return", "releaseall", "release") and depth > 0:
            break
    return info


def mart_items(label):
    lines = ALL_SCRIPTS.get(label, [])
    items = []
    for l in lines:
        m = re.match(r"\.2byte\s+(ITEM_\w+)", l)
        if m:
            if m.group(1) == "ITEM_NONE":
                break
            items.append(m.group(1))
    return items


# ---------------------------------------------------------------- treinadores
def parse_c_struct_array(content, start_regex):
    """Retorna lista de (nome, corpo) para blocos `[NOME] = { ... },` balanceando chaves."""
    out = []
    for m in re.finditer(start_regex, content):
        i = content.index("{", m.end() - 1)
        depth, j = 0, i
        while True:
            if content[j] == "{":
                depth += 1
            elif content[j] == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        out.append((m.group(1), content[i + 1:j]))
    return out


def fields(body):
    out = {}
    for m in re.finditer(r"\.(\w+)\s*=\s*(\{[^}]*\}|_\(\"[^\"]*\"\)|[^,\n]+)", body):
        k, v = m.group(1), m.group(2).strip()
        if v.startswith("{"):
            v = [int(x) if re.fullmatch(r"-?\d+", x) else x for x in (y.strip() for y in v[1:-1].split(",")) if x]
        elif v.startswith('_("'):
            v = v[3:-2]
        elif re.fullmatch(r"-?\d+", v):
            v = int(v)
        out[k] = v
    return out


def parse_trainers():
    parties_src = read("src/data/trainer_parties.h")
    parties = {}
    for m in re.finditer(r"static const struct (\w+) (\w+)\[\] = \{(.*?)\n\};", parties_src, re.S):
        body = m.group(3)
        if "DUMMY_TRAINER" in body:
            continue
        mons = [fields(b) for b in re.findall(r"\{\s*(\.[^{}]*?(?:\{[^}]*\}[^{}]*?)?)\}", body)]
        parties[m.group(2)] = mons
    trainers = []
    tsrc = read("src/data/trainers.h")
    for idx, (name, body) in enumerate(parse_c_struct_array(tsrc, r"\[(TRAINER_\w+)\]\s*=\s*\{")):
        f = fields(body)
        pm = re.search(r"\.party\s*=\s*\w+\((\w+)\)", body)
        party_label = pm.group(1) if pm else None
        if party_label not in parties:
            continue  # treinadores dummy herdados de Ruby/Sapphire
        f.update(id=name, index=idx, party_label=party_label, party=parties[party_label])
        f.pop("party_label", None)
        trainers.append(f)
    return trainers


# ---------------------------------------------------------------- mapas
def render_maps(layouts, maps_by_layout):
    headers = read("src/data/tilesets/headers.h")
    gfx = read("src/data/tilesets/graphics.h") + read("src/data/tilesets/metatiles.h") + read("src/graphics.c")
    # tiles, paletas e metatiles podem vir de pastas diferentes (ex.: SilphCo compartilha tiles)
    tileset_files = {}
    for name, body in re.findall(r"const struct Tileset (\w+) =\s*\{(.*?)\};", headers, re.S):
        def path_of(field):
            sym = re.search(r"\." + field + r"\s*=\s*(\w+)", body).group(1)
            block = gfx[gfx.index(sym + "[]"):]
            return re.search(r"INCBIN_U\d+\(\"([^\"]+)\"\)", block).group(1)
        tiles = re.sub(r"\.4bpp(\.lz)?$", ".png", path_of("tiles"))
        pal_dir = os.path.join(os.path.dirname(path_of("palettes")))
        tileset_files[name] = (tiles, pal_dir, path_of("metatiles"))

    cache = {}

    def load_tileset(name):
        if name not in cache:
            tiles_p, pal_dir, meta_p = tileset_files[name]
            tiles = Image.open(src(tiles_p))
            pals = [jasc(p) for p in sorted(glob.glob(src(pal_dir, "*.pal")))]
            raw = open(src(meta_p), "rb").read()
            metas = [struct.unpack_from("<8H", raw, i) for i in range(0, len(raw), 16)]
            cache[name] = (tiles, pals, metas)
        return cache[name]

    def tile_img(tiles, idx):
        w = tiles.size[0] // 8
        x, y = (idx % w) * 8, (idx // w) * 8
        if y >= tiles.size[1]:
            return None
        return tiles.crop((x, y, x + 8, y + 8))

    out_dir = os.path.join(IMG, "maps")
    os.makedirs(out_dir, exist_ok=True)
    rendered = 0
    for lay in layouts:
        targets = maps_by_layout.get(lay.get("id"), [])
        if not targets or not lay.get("primary_tileset"):
            continue
        p_t, p_pals, p_meta = load_tileset(lay["primary_tileset"])
        s_t, s_pals, s_meta = load_tileset(lay["secondary_tileset"])
        pals = (p_pals[:7] + s_pals[7:13] + [[(0, 0, 0)] * 16] * 3)[:16]
        rgba_pals = [[(r, g, b, 255) for r, g, b in p] for p in pals]
        block_cache = {}

        def block(mid):
            if mid in block_cache:
                return block_cache[mid]
            meta = p_meta[mid] if mid < 640 else (s_meta[mid - 640] if mid - 640 < len(s_meta) else None)
            img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
            if meta:
                for layer in range(2):
                    for q in range(4):
                        e = meta[layer * 4 + q]
                        ti, hf, vf, pal = e & 0x3FF, e & 0x400, e & 0x800, e >> 12
                        t = tile_img(p_t, ti) if ti < 640 else tile_img(s_t, ti - 640)
                        if t is None:
                            continue
                        px = t.load()
                        cols = rgba_pals[pal]
                        tile = Image.new("RGBA", (8, 8))
                        tp = tile.load()
                        for yy in range(8):
                            for xx in range(8):
                                c = px[xx, yy]
                                tp[xx, yy] = (0, 0, 0, 0) if (c == 0 and layer == 1) else cols[c]
                        if hf:
                            tile = tile.transpose(Image.FLIP_LEFT_RIGHT)
                        if vf:
                            tile = tile.transpose(Image.FLIP_TOP_BOTTOM)
                        img.alpha_composite(tile, ((q % 2) * 8, (q // 2) * 8))
            block_cache[mid] = img
            return img

        w, h = lay["width"], lay["height"]
        raw = open(src(lay["blockdata_filepath"]), "rb").read()
        im = Image.new("RGBA", (w * 16, h * 16))
        for i in range(w * h):
            mid = struct.unpack_from("<H", raw, i * 2)[0] & 0x3FF
            im.alpha_composite(block(mid), ((i % w) * 16, (i // w) * 16))
        for m in targets:
            im.save(os.path.join(out_dir, f"{m}.png"))
            rendered += 1
    print("mapas renderizados:", rendered)


def render_battle_bg(d, pal_path, out_path):
    tiles = Image.open(os.path.join(d, "terrain.png"))
    pal = jasc(pal_path)
    pals = [pal[i:i + 16] for i in range(0, len(pal), 16)]
    raw = open(os.path.join(d, "terrain.bin"), "rb").read()
    w = tiles.size[0] // 8
    out = Image.new("RGB", (240, 160))
    for ty in range(20):
        for tx in range(30):
            e = struct.unpack_from("<H", raw, (ty * 32 + tx) * 2)[0]
            ti, hf, vf, pn = e & 0x3FF, e & 0x400, e & 0x800, e >> 12
            x, y = (ti % w) * 8, (ti // w) * 8
            if y >= tiles.size[1]:
                continue
            cols = pals[(pn - 2) % len(pals)]
            tile = Image.new("RGB", (8, 8))
            tp, sp = tile.load(), tiles.crop((x, y, x + 8, y + 8)).load()
            for yy in range(8):
                for xx in range(8):
                    tp[xx, yy] = cols[sp[xx, yy]]
            if hf:
                tile = tile.transpose(Image.FLIP_LEFT_RIGHT)
            if vf:
                tile = tile.transpose(Image.FLIP_TOP_BOTTOM)
            out.paste(tile, (tx * 8, ty * 8))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out.save(out_path)


def extract_audio():
    """Cries (WAV originais), músicas e efeitos sonoros (MIDI) e samples de instrumentos."""
    import subprocess
    has_ffmpeg = shutil.which("ffmpeg") is not None
    for num, const in species_by_id.items():
        wav = src("sound/direct_sound_samples/cries", const[len("SPECIES_"):].lower() + ".wav")
        dst = os.path.join(AUD, "cries", f"{num:03d}.wav")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy(wav, dst)
        if has_ffmpeg:
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-c:a", "libvorbis", "-q:a", "5", dst[:-4] + ".ogg"], check=True)

    # parâmetros do mid2agb por música: -G voicegroup, -V volume, -R reverb, -P prioridade
    cfg = {}
    for line in read("sound/songs/midi/midi.cfg").split("\n"):
        if ":" in line:
            name, opts = line.split(":", 1)
            cfg[name.strip()[:-4]] = dict(re.findall(r"-([A-Z])(\S*)", opts))
    maps_by_song = defaultdict(list)
    for mj in glob.glob(src("data/maps/*/map.json")):
        m = json.load(open(mj))
        maps_by_song[m.get("music", "").lower()].append(m["name"])
    songs = []
    for i, line in enumerate(re.findall(r"^\s*song\s+(\w+)", read("sound/song_table.inc"), re.M)):
        midi = src("sound/songs/midi", line + ".mid")
        kind = "music" if line.startswith("mus_") else "sfx"
        rel = None
        if os.path.exists(midi):
            rel = f"assets/audio/{kind}/{line}.mid"
            os.makedirs(os.path.join(AUD, kind), exist_ok=True)
            shutil.copy(midi, os.path.join(ROOT, rel))
        o = cfg.get(line, {})
        songs.append({
            "id": i, "name": line, "type": kind, "midi": rel,
            "voicegroup": int(o["G"]) if o.get("G", "").isdigit() else None,
            "volume": int(o["V"]) if o.get("V", "").isdigit() else None,
            "reverb": int(o["R"]) if o.get("R", "").isdigit() else None,
            "maps": sorted(maps_by_song.get(line, [])),
        })
    dump(os.path.join(DATA, "songs.json"), songs)

    # samples de instrumentos + dados de voicegroups (para sintetizar as músicas fielmente)
    raw_aud = os.path.join(RAW, "audio")
    os.makedirs(os.path.join(raw_aud, "samples"), exist_ok=True)
    for p in glob.glob(src("sound/direct_sound_samples/*.wav")):
        shutil.copy(p, os.path.join(raw_aud, "samples", os.path.basename(p)))
    shutil.copytree(src("sound/programmable_wave_samples"), os.path.join(raw_aud, "samples", "programmable_wave"), dirs_exist_ok=True)
    os.makedirs(os.path.join(raw_aud, "engine"), exist_ok=True)
    for f in ("voice_groups.inc", "keysplit_tables.inc", "direct_sound_data.inc", "programmable_wave_data.inc", "song_table.inc", "cry_tables.inc", "songs/midi/midi.cfg"):
        shutil.copy(src("sound", f), os.path.join(raw_aud, "engine", os.path.basename(f)))
    print("áudio: cries", len(species_by_id), "músicas", sum(s["type"] == "music" for s in songs), "sfx", sum(s["type"] == "sfx" for s in songs))


# ---------------------------------------------------------------- execução
def main():
    os.makedirs(DATA, exist_ok=True)

    # JSONs nativos do decomp
    os.makedirs(RAW, exist_ok=True)
    for rel, dst in [
        ("src/data/wild_encounters.json", os.path.join(DATA, "wild_encounters.json")),
        ("src/data/heal_locations.json", os.path.join(DATA, "heal_locations.json")),
        ("src/data/items.json", os.path.join(RAW, "items.json")),
        ("data/layouts/layouts.json", os.path.join(RAW, "layouts.json")),
        ("data/maps/map_groups.json", os.path.join(RAW, "map_groups.json")),
    ]:
        if os.path.exists(src(rel)):
            shutil.copy(src(rel), dst)

    # mapas + NPCs + lojas
    layouts = json.load(open(src("data/layouts/layouts.json")))["layouts"]
    layout_by_id = {l["id"]: l for l in layouts if "id" in l}
    maps_by_layout = defaultdict(list)
    all_npcs, marts, signs = [], [], []
    for mj in sorted(glob.glob(src("data/maps/*/map.json"))):
        m = json.load(open(mj))
        name = m["name"]
        maps_by_layout[m["layout"]].append(name)
        lay = layout_by_id.get(m["layout"], {})
        m["layout_info"] = {k: lay.get(k) for k in ("width", "height", "primary_tileset", "secondary_tileset")}
        m["image"] = f"assets/images/maps/{name}.png"
        for obj in m.get("object_events", []):
            info = resolve_script(obj.get("script"))
            obj["dialog"] = [{"label": t, "text": clean(ALL_TEXTS[t])} for t in info["texts"]]
            obj["trainers"] = info["trainers"]
            obj["items_given"] = info["items_given"]
            if info["mart"]:
                obj["mart_items"] = mart_items(info["mart"])
                marts.append({"map": name, "map_id": m["id"], "clerk": obj.get("local_id"), "label": info["mart"], "items": obj["mart_items"]})
            all_npcs.append({"map": name, "map_id": m["id"], **obj})
        for bg in m.get("bg_events", []):
            if bg.get("script"):
                info = resolve_script(bg["script"])
                bg["text"] = [clean(ALL_TEXTS[t]) for t in info["texts"]]
                if bg.get("type") == "sign":
                    signs.append({"map": name, **bg})
        # textos e script bruto do mapa
        tpath = os.path.join(os.path.dirname(mj), "text.inc")
        if os.path.exists(tpath):
            m["texts"] = {k: clean(v) for k, v in parse_texts(open(tpath, encoding="utf-8").read()).items()}
        dump(os.path.join(DATA, "maps", f"{name}.json"), m)
    # lojas sem NPC associado direto (ex.: department store com vários balcões)
    seen = {x["label"] for x in marts}
    for label in ALL_SCRIPTS:
        if label.endswith("_Items") and label not in seen and any(l.startswith(".2byte ITEM_") for l in ALL_SCRIPTS[label]):
            marts.append({"map": label.split("_EventScript")[0].rsplit("_Items", 1)[0], "label": label, "items": mart_items(label)})
    dump(os.path.join(DATA, "npcs.json"), all_npcs)
    dump(os.path.join(DATA, "marts.json"), marts)
    dump(os.path.join(DATA, "signs.json"), signs)
    print("mapas:", len(glob.glob(src("data/maps/*/map.json"))), "npcs:", len(all_npcs), "lojas:", len(marts))

    # treinadores, líderes, elite four
    trainers = parse_trainers()
    trainer_locations = defaultdict(list)
    for n in all_npcs:
        for t in n["trainers"]:
            trainer_locations[t].append({"map": n["map"], "x": n["x"], "y": n["y"], "graphics_id": n["graphics_id"], "dialog": n["dialog"]})
    for t in trainers:
        t["locations"] = trainer_locations.get(t["id"], [])
    dump(os.path.join(DATA, "trainers.json"), trainers)

    gyms = []
    for gym in sorted(glob.glob(src("data/maps/*_Gym/scripts.inc"))):
        mapname = os.path.basename(os.path.dirname(gym))
        content = open(gym, encoding="utf-8").read()
        leader = re.search(r"trainerbattle_single\s+(TRAINER_LEADER_\w+)", content)
        badge = re.search(r"(FLAG_BADGE\d+_GET)", content)
        tm = re.search(r"(ITEM_TM\d+)", content)
        lid = leader.group(1) if leader else None
        gyms.append({
            "map": mapname,
            "leader": lid,
            "leader_data": next((t for t in trainers if t["id"] == lid), None),
            "badge_flag": badge.group(1) if badge else None,
            "tm_reward": tm.group(1) if tm else None,
            "gym_trainers": [t for t in trainers if any(l["map"] == mapname for l in t["locations"]) and t["id"] != lid],
        })
    gyms.sort(key=lambda g: int(re.search(r"BADGE(\d+)", g["badge_flag"] or "BADGE99").group(1)))
    dump(os.path.join(DATA, "gym_leaders.json"), gyms)
    e4 = [t for t in trainers if t["id"].startswith(("TRAINER_ELITE_FOUR_", "TRAINER_CHAMPION_"))]
    dump(os.path.join(DATA, "elite_four_and_champion.json"), e4)
    rivals = [t for t in trainers if t["id"].startswith(("TRAINER_RIVAL_", "TRAINER_CHAMPION_"))]
    dump(os.path.join(DATA, "rival_battles.json"), rivals)
    print("treinadores:", len(trainers), "ginásios:", len(gyms))

    # trocas in-game
    trades = [dict(fields(b), id=n) for n, b in parse_c_struct_array(read("src/data/ingame_trades.h"), r"\[(INGAME_TRADE_\w+)\]\s*=\s*\{")]
    dump(os.path.join(DATA, "ingame_trades.json"), trades)

    # ---------------------------------------------------------- imagens
    # pokémon (normal e shiny, frente/costas, ícone, pegada)
    pk = os.path.join(IMG, "pokemon")
    for num, const in species_by_id.items():
        folder = src("graphics/pokemon", const[len("SPECIES_"):].lower())
        nid = f"{num:03d}"
        shiny = jasc(os.path.join(folder, "shiny.pal"))
        for side in ("front", "back"):
            p = os.path.join(folder, f"{side}.png")
            if not os.path.exists(p):
                p = os.path.join(folder, "anim_front.png") if side == "front" else p
            im = Image.open(p)
            if side == "front" and im.size[1] > 64:
                im = im.crop((0, 0, 64, 64))  # anim_front tem 2 frames empilhados
            save_png(im.copy(), os.path.join(pk, side, f"{nid}.png"))
            sh = im.copy()
            sh.putpalette(flat(shiny))
            save_png(sh, os.path.join(pk, "shiny", side, f"{nid}.png"))
        for extra in ("icon", "footprint"):
            p = os.path.join(folder, f"{extra}.png")
            if os.path.exists(p):
                save_png(Image.open(p), os.path.join(pk, extra, f"{nid}.png"), None if extra == "footprint" else 0)

    # itens (ícone + paleta correta de cada item)
    gitems = read("src/data/graphics/items.h")
    sym = dict(re.findall(r"(\w+)\[\]\s*=\s*INCBIN_U32\(\"([^\"]+)\"\)", gitems))
    for item, icon, pal in re.findall(r"\[(ITEM_\w+)\]\s*=\s*\{(\w+),\s*(\w+)\}", read("src/data/item_icon_table.h")):
        if icon not in sym or pal not in sym:
            continue
        png = src(re.sub(r"\.4bpp(\.lz)?$", ".png", sym[icon]))
        palf = src(re.sub(r"\.gbapal(\.lz)?$", ".pal", sym[pal]))
        if not (os.path.exists(png) and os.path.exists(palf)):
            continue
        im = Image.open(png).copy()
        im.putpalette(flat(jasc(palf)))
        save_png(im, os.path.join(IMG, "items", f"{item[5:].lower()}.png"))

    # treinadores (sprites de batalha) e NPCs (overworld)
    for sub in ("front_pics", "back_pics"):
        for p in glob.glob(src("graphics/trainers", sub, "*.png")):
            save_png(Image.open(p), os.path.join(IMG, "trainers", sub.replace("_pics", ""), os.path.basename(p).replace("_front_pic", "").replace("_back_pic", "")))
    for p in glob.glob(src("graphics/object_events/pics/**/*.png"), recursive=True):
        rel = os.path.relpath(p, src("graphics/object_events/pics"))
        save_png(Image.open(p), os.path.join(IMG, "npcs", rel))

    # fundos de batalha (tilemap 32x20 renderizado; "indoor" tem uma paleta por variante)
    for d in glob.glob(src("graphics/battle_terrain/*/")):
        name = os.path.basename(d.rstrip("/"))
        if not os.path.exists(os.path.join(d, "terrain.bin")):
            continue
        if os.path.exists(os.path.join(d, "terrain.pal")):
            variants = {name: os.path.join(d, "terrain.pal")}
        else:
            variants = {f"{name}_{os.path.basename(p)[:-4]}": p for p in glob.glob(os.path.join(d, "*.pal"))}
        for out_name, pal_path in variants.items():
            render_battle_bg(d, pal_path, os.path.join(IMG, "battle_backgrounds", f"{out_name}.png"))

    # tilesets (tiles + paletas) para quem quiser montar mapas no próprio engine
    for d in glob.glob(src("data/tilesets/*/*/")):
        rel = os.path.relpath(d, src("data/tilesets"))
        dst = os.path.join(RAW, "tilesets", rel)
        os.makedirs(dst, exist_ok=True)
        for f in ("tiles.png", "metatiles.bin", "metatile_attributes.bin"):
            if os.path.exists(os.path.join(d, f)):
                shutil.copy(os.path.join(d, f), dst)
        if os.path.isdir(os.path.join(d, "palettes")):
            shutil.copytree(os.path.join(d, "palettes"), os.path.join(dst, "palettes"), dirs_exist_ok=True)

    # demais gráficos de interface/fundos (cru, como no decomp)
    skip = {"pokemon", "trainers", "object_events", "battle_terrain", "items", "fonts"}
    for p in glob.glob(src("graphics/**/*.png"), recursive=True) + glob.glob(src("graphics/**/*.pal"), recursive=True):
        rel = os.path.relpath(p, src("graphics"))
        if rel.split(os.sep)[0] in skip:
            continue
        dst = os.path.join(RAW, "ui", rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy(p, dst)

    render_maps(layouts, maps_by_layout)
    extract_audio()


if __name__ == "__main__":
    main()
