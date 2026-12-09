# db — Pokémon FireRed / LeafGreen

Dados, imagens e áudio de FireRed/LeafGreen, focados nos Pokémon #1–151.

```
db/
  data/      JSONs prontos para uso
  assets/    imagens (PNG RGBA) e áudio prontos para uso
  raw/       material bruto: respostas da PokeAPI e arquivos do jogo, para regenerar ou uso avançado
```

O que está em `data/` e `assets/` pode ser usado direto. Os caminhos citados dentro dos JSONs são relativos a `db/` (ex.: `assets/images/pokemon/front/025.png`).

## Fontes

- **[PokeAPI](https://pokeapi.co)**: stats, tipos, habilidades, moves, itens, evoluções, encontros e textos da Pokédex. Os dados foram filtrados para o version group `firered-leafgreen` e para os Pokémon #1–151.
- **[pret/pokefirered](https://github.com/pret/pokefirered)** (decompilação do jogo): mapas, NPCs, diálogos, treinadores, ginásios, lojas, trocas, todas as imagens e todo o áudio.

## `data/`

| Arquivo | Conteúdo |
|---|---|
| `pokedex.json` | Visão consolidada dos 151: tipos, stats, EVs, habilidades, learnset FRLG (level-up, TM/HM, egg, tutor), evolução, entradas FR/LG, encontros, imagens e cry |
| `moves.json` | Moves 1–354 (Gen I–III): tipo, poder, precisão, PP, efeito e TM correspondente |
| `items.json` | 309 itens da Gen III: id no jogo, preço, bolso, categoria, efeito, descrição e imagem |
| `maps/<Mapa>.json` | 425 mapas: conexões, warps, NPCs (`object_events`) com diálogos resolvidos, placas (`bg_events`), textos, tamanho/tileset e imagem |
| `npcs.json` | Todos os NPCs (1648) com mapa, posição, sprite, diálogos, batalhas, itens dados e itens da loja |
| `trainers.json` | 632 treinadores com time (espécie, nível, IV, moves, item) e onde aparecem |
| `gym_leaders.json` | 8 ginásios em ordem: líder e time, flag da insígnia, TM de recompensa e treinadores do ginásio |
| `elite_four_and_champion.json`, `rival_battles.json` | Elite Four, Campeão e todas as batalhas contra o rival |
| `marts.json` | Itens de cada loja |
| `wild_encounters.json` | Tabelas de encontros selvagens do jogo (FR e LG) |
| `ingame_trades.json`, `signs.json`, `heal_locations.json` | Trocas, placas e Pokémon Centers |
| `songs.json` | Músicas e efeitos sonoros: id no jogo, tipo, MIDI, voicegroup, volume e mapas onde tocam |

## `assets/images/`

| Caminho | Conteúdo |
|---|---|
| `pokemon/front`, `pokemon/back` | Sprites de batalha normais (`001.png` … `151.png`) |
| `pokemon/shiny/front`, `pokemon/shiny/back` | Sprites shiny, gerados com a paleta shiny do jogo |
| `pokemon/icon`, `pokemon/footprint` | Ícones de party (2 frames) e pegadas |
| `items/` | Ícone de cada item, já com a paleta correta |
| `trainers/front`, `trainers/back` | Sprites de batalha dos treinadores, líderes e do jogador |
| `npcs/` | Spritesheets de overworld (pessoas, Pokémon e objetos) |
| `maps/<Mapa>.png` | Os 425 mapas renderizados a partir dos tilesets, sem NPCs (16 px por bloco) |
| `battle_backgrounds/` | Fundos de batalha (grama, caverna, água, ginásio, Elite Four etc.) |

Todas são PNG RGBA com fundo transparente.

## `assets/audio/`

| Caminho | Conteúdo |
|---|---|
| `cries/001.wav` … `151.wav` | Cries originais do jogo (PCM 8-bit), com cópia em `.ogg` |
| `music/*.mid` | 92 músicas em MIDI, a partitura original do jogo |
| `sfx/*.mid` | 255 efeitos sonoros em MIDI |

Os MIDIs não carregam o som dos instrumentos. Tocados num player comum, saem com instrumentos genéricos (General MIDI). Para o timbre do GBA é preciso sintetizar com os samples e voicegroups de `raw/game/audio/`. Os efeitos sonoros usam muito os canais de onda quadrada e de ruído do GBA, então ficam bem diferentes em GM.

## `raw/`

| Caminho | Conteúdo |
|---|---|
| `pokeapi/<recurso>/<id>.json` | Respostas da PokeAPI já filtradas para FRLG e #1–151 (pokemon, pokemon-species, pokemon-encounters, move, ability, item, machine, type, nature, evolution-chain, location, location-area etc.) |
| `game/tilesets/` | Tiles, paletas e metatiles, para montar mapas em outro engine |
| `game/ui/` | Demais gráficos do jogo (interface, menus, Pokédex, mapa da região, title screen, clima, animações). PNG indexados, vários com a paleta `.pal` (JASC) ao lado |
| `game/audio/samples/` | Samples de instrumentos do GBA (`.wav`) e ondas programáveis (`.pcm`) |
| `game/audio/engine/` | Voicegroups, keysplits e tabelas do engine de som (m4a) |
| `game/items.json`, `game/layouts.json`, `game/map_groups.json` | Itens, layouts e grupos de mapas no formato interno do jogo |

## Como regenerar

```sh
python3 -m venv .venv && .venv/bin/pip install pillow requests
.venv/bin/python scripts/fetch_pokeapi.py
git clone --depth 1 https://github.com/pret/pokefirered.git /tmp/pokefirered
.venv/bin/python scripts/extract_decomp.py /tmp/pokefirered
.venv/bin/python scripts/build_pokedex.py
```

`ffmpeg` é opcional e serve para gerar os cries em `.ogg`.

Pokémon é © Nintendo / Creatures / GAME FREAK. Use este material apenas para estudo ou projetos não comerciais.
