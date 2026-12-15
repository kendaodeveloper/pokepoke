"""Renderiza as músicas do site (MIDI do jogo -> MP3) com FluidSynth + um SoundFont.

Uso: python scripts/build_site_music.py <soundfont.sf2> [--only mus_nome]
     (--only: renderiza só essa faixa e mescla no music.json, sem regravar as outras)
Requer fluidsynth e ffmpeg no PATH. Só lê de db/ — nada em db/ é alterado.

Os MIDIs do decomp marcam o trecho que repete com os marcadores "[" e "]". Cada faixa sai
como introdução + uma volta do loop (+ uma sobra), e o site repete o trecho [loop_start,
loop_end] sem emenda via Web Audio.

A música de cada seção do mapa é a do mapa externo dela no jogo (db/data/maps/*.json).
Rodar depois de build_site_map.py.

Saída: src/assets/music/<nome>.mp3 e src/data/music.json
"""
import glob, json, os, re, shutil, struct, subprocess, sys, tempfile
from collections import Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MIDI_DIR = os.path.join(ROOT, "db", "assets", "audio", "music")
MAPS = os.path.join(ROOT, "db", "data", "maps")
KANTO = os.path.join(ROOT, "src", "data", "kanto_map.json")
OUT_DIR = os.path.join(ROOT, "src", "assets", "music")
OUT_DATA = os.path.join(ROOT, "src", "data", "music.json")

# música das telas antes do mapa
INTRO = "mus_title"
# música das batalhas contra selvagens
BATTLE = "mus_vs_wild"
ALIASES = {"MAPSEC_ROUTE_4_POKECENTER": "MAPSEC_ROUTE_4", "MAPSEC_ROUTE_10_POKECENTER": "MAPSEC_ROUTE_10"}
TAIL_SECONDS = 1.5        # sobra depois do fim do loop (o site volta antes de chegar nela)
TARGET_MEAN_DB = -20.0    # volume médio alvo; ganho fixo, para o ponto de loop não ter salto
SAMPLE_RATE = 32000
BITRATE = "96k"


def read_varlen(d, i):
    v = 0
    while True:
        b = d[i]
        i += 1
        v = (v << 7) | (b & 0x7F)
        if not b & 0x80:
            return v, i


def loop_points(path):
    """Tempo (s) dos marcadores '[' e ']' e da última nota, respeitando as mudanças de tempo."""
    d = open(path, "rb").read()
    division = struct.unpack(">H", d[12:14])[0]
    events, i = [], 14  # (tick, tipo, valor)
    while i < len(d):
        kind, n = d[i:i + 4], struct.unpack(">I", d[i + 4:i + 8])[0]
        j, end, tick, status = i + 8, i + 8 + n, 0, 0
        i = end
        if kind != b"MTrk":
            continue
        while j < end:
            delta, j = read_varlen(d, j)
            tick += delta
            if d[j] == 0xFF:
                meta, (ln, k) = d[j + 1], read_varlen(d, j + 2)
                body = d[k:k + ln]
                if meta == 0x51:
                    events.append((tick, "tempo", int.from_bytes(body, "big")))
                elif meta == 0x06:
                    events.append((tick, "marker", body.decode("latin1")))
                j = k + ln
            elif d[j] in (0xF0, 0xF7):
                ln, k = read_varlen(d, j + 1)
                j = k + ln
            else:
                if d[j] & 0x80:
                    status = d[j]
                    j += 1
                j += 1 if status & 0xF0 in (0xC0, 0xD0) else 2
                events.append((tick, "event", None))
    events.sort(key=lambda e: e[0])

    def seconds(target):
        t, last, tempo = 0.0, 0, 500000
        for tick, kind, value in events:
            if tick > target:
                break
            if kind == "tempo":
                t += (tick - last) * tempo / division / 1e6
                last, tempo = tick, value
        return t + (target - last) * tempo / division / 1e6

    marks = {v: tick for tick, k, v in events if k == "marker" and v in ("[", "]")}
    last_tick = max(tick for tick, _, _ in events)
    start = seconds(marks["["]) if "[" in marks else None
    stop = seconds(marks["]"]) if "]" in marks else seconds(last_tick)
    return start, stop


def section_songs():
    """Seção do mapa -> música do mapa externo dela (cidade/rota/caverna)."""
    sections = json.load(open(KANTO, encoding="utf-8"))["sections"]
    by_sec = {}
    for m in map(lambda f: json.load(open(f, encoding="utf-8")), glob.glob(os.path.join(MAPS, "*.json"))):
        sec = ALIASES.get(m["region_map_section"], m["region_map_section"])
        if sec in sections:
            by_sec.setdefault(sec, []).append(m)
    out = {}
    for sec, maps in by_sec.items():
        outdoor = [m for m in maps if m["map_type"] != "MAP_TYPE_INDOOR"] or maps
        out[sec] = Counter(m["music"] for m in outdoor).most_common(1)[0][0].lower()
    return dict(sorted(out.items()))


def title(name):
    """'mus_route11' -> 'Route 11', 'mus_mt_moon' -> 'Mt Moon'."""
    return re.sub(r"(\D)(\d)", r"\1 \2", " ".join(w.capitalize() for w in name.removeprefix("mus_").split("_")))


def gain_db(wav):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", wav, "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True)
    mean = float(re.search(r"mean_volume: (-?[\d.]+)", r.stderr).group(1))
    peak = float(re.search(r"max_volume: (-?[\d.]+)", r.stderr).group(1))
    return min(TARGET_MEAN_DB - mean, -1.0 - peak)  # sem clipar


def render(sf2, name, tmp):
    mid = os.path.join(MIDI_DIR, f"{name}.mid")
    wav = os.path.join(tmp, f"{name}.wav")
    subprocess.run(["fluidsynth", "-ni", "-q", "-r", str(SAMPLE_RATE), "-F", wav, sf2, mid], check=True)
    start, stop = loop_points(mid)
    if start is None or stop - start < 2:
        start = 0.0  # sem marcador: a faixa inteira repete
    mp3 = os.path.join(OUT_DIR, f"{name}.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav,
                    "-af", f"atrim=0:{stop + TAIL_SECONDS:.3f},volume={gain_db(wav):.2f}dB",
                    "-ar", "44100", "-b:a", BITRATE, mp3], check=True)
    return {"name": title(name), "file": f"assets/music/{name}.mp3",
            "loop_start": round(start, 3), "loop_end": round(stop, 3)}


def main():
    args = sys.argv[1:]
    only = None
    if "--only" in args:
        i = args.index("--only")
        only = args[i + 1]
        del args[i:i + 2]
    if not args:
        sys.exit("uso: python scripts/build_site_music.py <soundfont.sf2> [--only mus_nome]")
    sf2 = os.path.abspath(args[0])
    if only:
        # uma faixa só, sem regravar as outras (ex.: faixa nova)
        with open(OUT_DATA, encoding="utf-8") as f:
            out = json.load(f)
        with tempfile.TemporaryDirectory() as tmp:
            out["tracks"][only] = render(sf2, only, tmp)
        out["battle"] = BATTLE
        with open(OUT_DATA, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
        t = out["tracks"][only]
        print(f"{t['loop_start']:6.1f}s -> {t['loop_end']:6.1f}s  {only}")
        return
    sections = section_songs()
    names = [INTRO, BATTLE, *sorted(set(sections.values()))]
    shutil.rmtree(OUT_DIR, ignore_errors=True)
    os.makedirs(OUT_DIR)
    with tempfile.TemporaryDirectory() as tmp:
        tracks = {n: render(sf2, n, tmp) for n in names}
    with open(OUT_DATA, "w", encoding="utf-8") as f:
        json.dump({"intro": INTRO, "battle": BATTLE, "sections": sections, "tracks": tracks}, f, ensure_ascii=False, indent=1)
    for n, t in tracks.items():
        print(f"{t['loop_start']:6.1f}s -> {t['loop_end']:6.1f}s  {n}")


if __name__ == "__main__":
    main()
