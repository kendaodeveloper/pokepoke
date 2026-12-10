"""Cruza os sprites de overworld (npcs/people) com os retratos de batalha (trainers/front)
e copia para src/assets/trainers/, gerando src/data/trainers.json.

Entra todo sprite de overworld; quem não tem retrato de batalha sai com front = null.
O overworld é recortado para só 3 quadros: baixo, cima e esquerda (a direita é a esquerda espelhada).
Foco na 1ª geração: nada de Ruby/Sapphire/Emerald.

Só lê de db/ — nada em db/ é alterado.
"""
import json, os, shutil

from pngtools import crop, read_png, write_png

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
IMG = os.path.join(ROOT, "db", "assets", "images")
PEOPLE = os.path.join(IMG, "npcs", "people")
FRONT = os.path.join(IMG, "trainers", "front")
SRC = os.path.join(ROOT, "src")
OUT_IMG = os.path.join(SRC, "assets", "trainers")
OUT_DATA = os.path.join(SRC, "data", "trainers.json")

# variações de pose do mesmo personagem e sprites de Ruby/Sapphire/Emerald
EXCLUDE = {
    "rs_brendan", "rs_may",
    "red_bike", "red_fish", "red_item", "red_surf", "red_surf_run", "red_vs_seeker_bike",
    "green_bike", "green_fish", "green_item", "green_surf", "green_surf_run", "green_vs_seeker_bike",
    "swimmer_f_water", "swimmer_m_water", "tuber_m_water",
}

# overworld (npcs/people) -> retrato (trainers/front), quando o nome não bate direto
ALIASES = {
    "red_normal": "red",
    "green_normal": "leaf",
    "blue": "rival_late",
    "prof_oak": "professor_oak",
    "agatha": "elite_four_agatha",
    "bruno": "elite_four_bruno",
    "lance": "elite_four_lance",
    "lorelei": "elite_four_lorelei",
    "brock": "leader_brock",
    "misty": "leader_misty",
    "lt_surge": "leader_lt_surge",
    "erika": "leader_erika",
    "koga": "leader_koga",
    "sabrina": "leader_sabrina",
    "blaine": "leader_blaine",
    "giovanni": "leader_giovanni",
    "cooltrainer_f": "cool_trainer_f",
    "cooltrainer_m": "cool_trainer_m",
    "fisher": "fisherman",
    "poke_maniac": "pokemaniac",
    "rocket_f": "rocket_grunt_f",
    "rocket_m": "rocket_grunt_m",
    "swimmer_f_land": "swimmer_f",
    "swimmer_m_land": "swimmer_m",
    "tuber_m_land": "tuber_m",
}

NAMES = {
    "red": "Red", "leaf": "Leaf", "rival_late": "Blue",
    "mr_fuji": "Mr. Fuji", "gba_kid": "GBA Kid", "mg_deliveryman": "MG Deliveryman",
    "teachy_tv_host": "Teachy TV Host", "old_man_1": "Old Man 1", "old_man_2": "Old Man 2",
    "professor_oak": "Prof. Oak", "leader_lt_surge": "Lt. Surge",
    "cool_trainer_f": "Cooltrainer ♀", "cool_trainer_m": "Cooltrainer ♂",
    "rocket_grunt_f": "Rocket Grunt ♀", "rocket_grunt_m": "Rocket Grunt ♂",
    "swimmer_f": "Swimmer ♀", "swimmer_m": "Swimmer ♂",
    "tuber_f": "Tuber ♀", "tuber_m": "Tuber ♂", "pokemaniac": "PokéManiac",
    "worker_f": "Worker ♀", "worker_m": "Worker ♂",
}

STORY = {"bill", "celio", "daisy", "mom", "mr_fuji"}

OW_FRAMES = 3


def save_overworld(src, dst):
    """Mantém só os 3 primeiros quadros (baixo, cima, esquerda); descarta caminhada e extras.
    Os quadros têm 16px de largura, exceto folhas largas como a do Biker (bicicleta, 32px)."""
    w, h, rows = read_png(src)
    frame_w = 32 if w >= 288 else 16
    if w <= frame_w * OW_FRAMES:  # já tem 3 quadros ou menos (ex.: old_man_lying_down)
        shutil.copyfile(src, dst)
        return
    write_png(dst, crop(rows, 0, 0, frame_w * OW_FRAMES, h))


GROUPS = [("protagonist", {"red", "leaf"}),
          ("rival", {"rival_late", "professor_oak"}),
          ("elite_four", None), ("leader", None), ("class", None),
          ("story", STORY), ("npc", None)]


def display(front):
    if front in NAMES:
        return NAMES[front]
    base = front.removeprefix("elite_four_").removeprefix("leader_")
    return " ".join(w.capitalize() for w in base.split("_"))


def group(tid, has_front):
    if not has_front:
        return "story" if tid in STORY else "npc"
    for g, ids in GROUPS:
        if ids is not None and tid in ids:
            return g
        if ids is None and (tid.startswith(g + "_") or g == "class"):
            return g


def main():
    fronts = {f[:-4] for f in os.listdir(FRONT) if f.endswith(".png")}
    pairs = []
    for f in sorted(os.listdir(PEOPLE)):
        ow = f[:-4]
        if not f.endswith(".png") or ow in EXCLUDE:
            continue
        front = ALIASES.get(ow, ow)
        pairs.append((ow, front if front in fronts else None))

    shutil.rmtree(OUT_IMG, ignore_errors=True)
    os.makedirs(OUT_IMG)
    os.makedirs(os.path.dirname(OUT_DATA), exist_ok=True)

    order = [g for g, _ in GROUPS]
    trainers = []
    for ow, front in pairs:
        tid = front or ow
        d = os.path.join(OUT_IMG, tid)
        os.makedirs(d)
        if front:
            shutil.copyfile(os.path.join(FRONT, front + ".png"), os.path.join(d, "front.png"))
        save_overworld(os.path.join(PEOPLE, ow + ".png"), os.path.join(d, "overworld.png"))
        trainers.append({
            "id": tid,
            "name": display(tid),
            "group": group(tid, bool(front)),
            "front": f"assets/trainers/{tid}/front.png" if front else None,
            "overworld": f"assets/trainers/{tid}/overworld.png",
            "source": {
                "front": f"trainers/front/{front}.png" if front else None,
                "overworld": f"npcs/people/{ow}.png",
            },
        })
    trainers.sort(key=lambda t: (order.index(t["group"]), t["name"]))

    with open(OUT_DATA, "w", encoding="utf-8") as fh:
        json.dump(trainers, fh, ensure_ascii=False, indent=2)
    n_front = sum(1 for t in trainers if t["front"])
    print(f"{len(trainers)} trainers ({n_front} com retrato) -> {os.path.relpath(OUT_IMG, ROOT)}")


if __name__ == "__main__":
    main()
