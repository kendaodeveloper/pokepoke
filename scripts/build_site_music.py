"""Renderiza as músicas do site (MIDI do jogo -> MP3) com FluidSynth + um SoundFont.

Uso: python scripts/build_site_music.py <soundfont.sf2>
Requer fluidsynth e ffmpeg no PATH. Só lê de db/ — nada em db/ é alterado.

Os MIDIs do decomp marcam o trecho que repete com os marcadores "[" e "]". Cada faixa
sai como: introdução + o trecho de loop repetido até passar de MIN_SECONDS + fade-out.

Saída: src/assets/music/<nome>.mp3 e src/data/music.json
"""
import json, os, shutil, struct, subprocess, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MIDI_DIR = os.path.join(ROOT, "db", "assets", "audio", "music")
OUT_DIR = os.path.join(ROOT, "src", "assets", "music")
OUT_DATA = os.path.join(ROOT, "src", "data", "music.json")

# música das telas antes do mapa
INTRO = ("mus_title", "Title Screen")
# temas principais das cidades e rotas de Kanto, tocados em ordem aleatória no mapa
MAP_SONGS = [
    ("mus_pallet", "Pallet Town"),
    ("mus_pewter", "Viridian / Pewter City"),
    ("mus_fuchsia", "Cerulean / Fuchsia City"),
    ("mus_vermillion", "Vermilion City"),
    ("mus_lavender", "Lavender Town"),
    ("mus_celadon", "Celadon City"),
    ("mus_cinnabar", "Cinnabar Island"),
    ("mus_route1", "Route 1"),
    ("mus_route3", "Route 3"),
    ("mus_route11", "Route 11"),
    ("mus_route24", "Route 24"),
]
MIN_SECONDS = 120
FADE_SECONDS = 5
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


def render(sf2, name, tmp):
    mid = os.path.join(MIDI_DIR, f"{name}.mid")
    wav = os.path.join(tmp, f"{name}.wav")
    subprocess.run(["fluidsynth", "-ni", "-q", "-r", str(SAMPLE_RATE), "-F", wav, sf2, mid], check=True)
    start, stop = loop_points(mid)
    if start is None or stop - start < 2:
        start, stop = 0.0, stop  # sem loop: repete a faixa inteira
    repeats = 1
    while stop + (stop - start) * repeats < MIN_SECONDS:
        repeats += 1
    total = stop + (stop - start) * repeats
    parts = [f"[0:a]atrim=0:{stop:.3f},asetpts=PTS-STARTPTS[p0]"]
    parts += [f"[0:a]atrim={start:.3f}:{stop:.3f},asetpts=PTS-STARTPTS[p{k + 1}]" for k in range(repeats)]
    chain = "".join(f"[p{k}]" for k in range(repeats + 1))
    filt = ";".join(parts) + f";{chain}concat=n={repeats + 1}:v=0:a=1," \
        f"afade=t=out:st={total - FADE_SECONDS:.3f}:d={FADE_SECONDS},loudnorm=I=-18:TP=-1.5[out]"
    mp3 = os.path.join(OUT_DIR, f"{name}.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-filter_complex", filt, "-map", "[out]",
                    "-ar", "44100", "-b:a", BITRATE, mp3], check=True)
    return {"file": f"assets/music/{name}.mp3", "seconds": round(total, 1)}


def main():
    if len(sys.argv) < 2:
        sys.exit("uso: python scripts/build_site_music.py <soundfont.sf2>")
    sf2 = os.path.abspath(sys.argv[1])
    shutil.rmtree(OUT_DIR, ignore_errors=True)
    os.makedirs(OUT_DIR)
    with tempfile.TemporaryDirectory() as tmp:
        track = lambda name, title: {"name": title, **render(sf2, name, tmp)}
        data = {"intro": track(*INTRO), "map": [track(*s) for s in MAP_SONGS]}
    with open(OUT_DATA, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    for t in [data["intro"], *data["map"]]:
        print(f"{t['seconds']:6.1f}s  {t['name']}")


if __name__ == "__main__":
    main()
