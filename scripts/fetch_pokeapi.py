"""Baixa da PokeAPI os dados relevantes para FireRed/LeafGreen (Pokémon #1-151) em db/raw/pokeapi/."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import requests

API = "https://pokeapi.co/api/v2"
OUT = os.path.join(os.path.dirname(__file__), "..", "db", "raw", "pokeapi")
S = requests.Session()


def get(url):
    if not url.startswith("http"):
        url = f"{API}/{url}"
    for _ in range(5):
        try:
            r = S.get(url, timeout=30)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.json()
        except Exception as e:
            err = e
    print("FAIL", url, err, file=sys.stderr)
    return None


def save(kind, key, data):
    d = os.path.join(OUT, kind)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, f"{key}.json"), "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def fetch_many(kind, keys, path=None):
    def one(k):
        data = get(f"{path or kind}/{k}")
        if data is not None:
            save(kind, k, data)
        return k, data
    with ThreadPoolExecutor(16) as ex:
        res = dict(ex.map(one, keys))
    print(kind, sum(v is not None for v in res.values()), "/", len(keys))
    return res


def id_of(url):
    return int(url.rstrip("/").split("/")[-1])


ids = range(1, 152)
species = fetch_many("pokemon-species", ids)
fetch_many("pokemon", ids)
# encontros por versão (filtrados depois para firered/leafgreen)
def enc(i):
    data = get(f"pokemon/{i}/encounters")
    data = [a for a in data or [] if any(v["version"]["name"] in ("firered", "leafgreen") for v in a["version_details"])]
    save("pokemon-encounters", i, data)
with ThreadPoolExecutor(16) as ex:
    list(ex.map(enc, ids))

chains = sorted({id_of(s["evolution_chain"]["url"]) for s in species.values() if s})
fetch_many("evolution-chain", chains)

fetch_many("move", range(1, 355))          # moves até a Gen III
fetch_many("ability", range(1, 77))        # abilities da Gen III
fetch_many("type", range(1, 19))
fetch_many("nature", range(1, 26))
fetch_many("growth-rate", range(1, 7))
fetch_many("egg-group", range(1, 16))
fetch_many("stat", range(1, 9))
fetch_many("pokemon-color", range(1, 11))
fetch_many("pokemon-shape", range(1, 15))
fetch_many("pokemon-habitat", range(1, 10))
fetch_many("move-damage-class", range(1, 4))
fetch_many("move-target", range(1, 17))
fetch_many("move-ailment", ["-1", *map(str, range(0, 22))])
fetch_many("version", ["firered", "leafgreen"])
fetch_many("version-group", ["firered-leafgreen"])
fetch_many("generation", [1, 3])
fetch_many("pokedex", ["kanto"])
fetch_many("region", ["kanto"])
fetch_many("encounter-method", range(1, 8))
fetch_many("encounter-condition", range(1, 6))

# itens que existem na Gen III
listing = get("item?limit=5000")["results"]
items = fetch_many("item", [id_of(x["url"]) for x in listing])
for k, v in items.items():
    if v and not any(g["generation"]["name"] == "generation-iii" for g in v.get("game_indices", [])):
        os.remove(os.path.join(OUT, "item", f"{k}.json"))
gen3 = {k: v for k, v in items.items() if v and any(g["generation"]["name"] == "generation-iii" for g in v.get("game_indices", []))}
print("items gen3", len(gen3))
fetch_many("item-category", sorted({id_of(v["category"]["url"]) for v in gen3.values()}))
fetch_many("item-pocket", range(1, 9))
fetch_many("item-attribute", range(1, 9))
fetch_many("item-fling-effect", range(1, 8))

# TMs/HMs de FireRed/LeafGreen
machines = sorted({id_of(m["machine"]["url"]) for v in gen3.values() for m in v.get("machines", []) if m["version_group"]["name"] == "firered-leafgreen"})
fetch_many("machine", machines)

# locais de Kanto e suas áreas
kanto = get("region/kanto")
locs = fetch_many("location", [id_of(l["url"]) for l in kanto["locations"]])
areas = sorted({id_of(a["url"]) for l in locs.values() if l for a in l["areas"]})
fetch_many("location-area", areas)
print("done")
