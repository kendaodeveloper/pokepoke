// --- regras do jogo: atributos, dano, selvagens, captura, XP e evolução ----------------
// Sem DOM: usado pela batalha (battle.js) e pelo resto do site (app.js).
// Toda aleatoriedade vem de `rng` (padrão Math.random), para dar pra reproduzir um sorteio.

const MAX_LEVEL = 100;
const SHINY_CHANCE = 1 / 512;        // por selvagem e para o inicial
const SHINY_STAT_MULT = 3;           // base stats × 3
const LEGENDARY_CHANCE = 0.005;      // por selvagem, só na seção do lendário
const MEW_CHANCE = 0.0005;           // por selvagem, em qualquer seção com selvagens
const CRIT_CHANCE = 1 / 16;
const CRIT_MULT = 1.5;
const PLAYER_STAT_BONUS = 0.01;      // +1% nos atributos do time por nível do treinador
const PLAYER_MAX_LEVEL = 100;
const PLAYER_GROWTH = 'medium';      // curva de XP do treinador (a medium-fast dos jogos)
const EXP_SHARE = 0.5;               // fração da XP para o resto do time não desmaiado
const COOLDOWN_PER_PP = 40;          // recarga do golpe em s = COOLDOWN_PER_PP / pp
const SPEED_COOLDOWN = 200;          // recarga ÷ (1 + spe / SPEED_COOLDOWN)
const WILD_COOLDOWN_MULT = 1.5;      // selvagens atacam mais devagar (líderes e Elite 4, não)
const HEAL_ON_DEFEAT = 0.05;         // quem derrota um selvagem recupera 5% do HP máximo
const STRUGGLE_RECOIL = 0.25;        // Struggle tira 25% do HP máximo de quem usa
// usado quando todos os golpes estão desligados; sem tipo (nem STAB nem efetividade)
const STRUGGLE = {
  name: 'struggle', display_name: 'Debater-se', type: null, damage_class: 'physical',
  power: 50, accuracy: null, pp: 20, // pp só define o tempo de carga (40 ÷ 20 = 2 s)
};
const TRADE_EVO_ITEM = 'link-cable'; // substitui a evolução por troca
const LEGENDARY_HOMES = {            // seção onde cada lendário aparece
  144: 'MAPSEC_SEAFOAM_ISLANDS', 145: 'MAPSEC_POWER_PLANT',
  146: 'MAPSEC_KANTO_VICTORY_ROAD', 150: 'MAPSEC_CERULEAN_CAVE',
};
const MEW_ID = 151;
const LEGENDARY_LEVELS = { 144: 50, 145: 50, 146: 50, 150: 70, 151: 30 };
const CATCH_RATE_MULT = 0.55;        // deixa a captura mais difícil (1 = fórmula do jogo; Master Ball sempre pega)
const BALL_BONUS = { 'poke-ball': 1, 'great-ball': 1.5, 'ultra-ball': 2, 'master-ball': Infinity };
// prioridade padrão do jogador (arrastável na batalha); a Master Ball começa desligada
const DEFAULT_POTION_PREFS = ['potion', 'super-potion', 'hyper-potion', 'max-potion'].map((item) => ({ item, on: true }));
const DEFAULT_BALL_PREFS = [
  { item: 'poke-ball', on: true }, { item: 'great-ball', on: true },
  { item: 'ultra-ball', on: true }, { item: 'master-ball', on: false },
];
const PARTY_SIZE = 6;
const MAX_GRAYS = 3;
const BATTLE_LOG_SIZE = 100;        // acontecimentos guardados no log lateral da batalha
const POTIONS = {                    // HP curado por cada Potion (Infinity = enche)
  potion: 20, 'super-potion': 50, 'hyper-potion': 200, 'max-potion': Infinity,
};
const AUTO_HEAL_AT = 0.3;            // cura automática quando o HP cai abaixo de 30%
const TREASURE_CHANCE = 0.15;        // chance de um selvagem derrotado soltar um tesouro
const TREASURES = [                  // sorteio por peso entre os liberados pelo nível do selvagem
  { item: 'tiny-mushroom', weight: 40, min: 1 },
  { item: 'pearl', weight: 30, min: 1 },
  { item: 'stardust', weight: 20, min: 10 },
  { item: 'big-mushroom', weight: 10, min: 20 },
  { item: 'big-pearl', weight: 6, min: 30 },
  { item: 'star-piece', weight: 4, min: 35 },
  { item: 'nugget', weight: 2, min: 40 },
];
const SELL_RATE = 0.5;               // a loja paga metade do preço
const SHOP_PRICES = { 'moon-stone': 2100, 'link-cable': 2100 }; // sem preço no items.json
const STOCK_1 = ['poke-ball', 'potion'];
const STOCK_2 = ['poke-ball', 'great-ball', 'potion', 'super-potion'];
const STOCK_3 = ['poke-ball', 'great-ball', 'ultra-ball', 'potion', 'super-potion', 'hyper-potion'];
const SHOPS = {                      // estoque de cada Poké Mart, na progressão do jogo
  MAPSEC_VIRIDIAN_CITY: STOCK_1, MAPSEC_PEWTER_CITY: STOCK_1,
  MAPSEC_CERULEAN_CITY: STOCK_2, MAPSEC_VERMILION_CITY: STOCK_2, MAPSEC_LAVENDER_TOWN: STOCK_2,
  MAPSEC_FUCHSIA_CITY: STOCK_3, MAPSEC_SAFFRON_CITY: STOCK_3, MAPSEC_CINNABAR_ISLAND: STOCK_3,
  MAPSEC_CELADON_CITY: [...STOCK_3, 'fire-stone', 'thunder-stone', 'water-stone', 'leaf-stone', 'moon-stone', 'link-cable'],
  MAPSEC_INDIGO_PLATEAU: ['great-ball', 'ultra-ball', 'super-potion', 'hyper-potion', 'max-potion'],
};
const CENTERS = [                    // seções que curam o time e viram ponto de retorno
  'MAPSEC_PALLET_TOWN', 'MAPSEC_VIRIDIAN_CITY', 'MAPSEC_PEWTER_CITY', 'MAPSEC_CERULEAN_CITY',
  'MAPSEC_LAVENDER_TOWN', 'MAPSEC_VERMILION_CITY', 'MAPSEC_CELADON_CITY', 'MAPSEC_FUCHSIA_CITY',
  'MAPSEC_CINNABAR_ISLAND', 'MAPSEC_SAFFRON_CITY', 'MAPSEC_INDIGO_PLATEAU',
  'MAPSEC_ROUTE_4', 'MAPSEC_ROUTE_10',
];                                   // Pallet não tem centro, mas a mãe cura
const CLEAR_DEFEATS = 20;            // selvagens derrotados numa rota/caverna para concluí-la
const TRAINER_EXP_MULT = 1.5;        // XP contra treinadores (líderes, Elite 4)
const PRIZE_PER_LEVEL = 100;         // prêmio = nível do último Pokémon do treinador × isto
const CHAMPION_PRIZE_PER_LEVEL = 200;
// o que libera cada seção: uma lista de alternativas (basta uma); dentro de cada uma, tudo vale:
// after = seção concluída, open = seção liberada, badge = insígnia nº, champion = venceu a Liga
const PROGRESSION = {
  MAPSEC_PALLET_TOWN: [{}],
  MAPSEC_ROUTE_1: [{}],
  MAPSEC_VIRIDIAN_CITY: [{ after: 'MAPSEC_ROUTE_1' }],
  MAPSEC_ROUTE_2: [{ open: 'MAPSEC_VIRIDIAN_CITY' }],
  MAPSEC_ROUTE_22: [{ open: 'MAPSEC_VIRIDIAN_CITY' }],
  MAPSEC_VIRIDIAN_FOREST: [{ after: 'MAPSEC_ROUTE_2' }],
  MAPSEC_PEWTER_CITY: [{ after: 'MAPSEC_VIRIDIAN_FOREST' }],
  MAPSEC_ROUTE_3: [{ badge: 1 }],
  MAPSEC_MT_MOON: [{ after: 'MAPSEC_ROUTE_3' }],
  MAPSEC_ROUTE_4: [{ after: 'MAPSEC_MT_MOON' }],
  MAPSEC_CERULEAN_CITY: [{ after: 'MAPSEC_ROUTE_4' }],
  MAPSEC_ROUTE_24: [{ open: 'MAPSEC_CERULEAN_CITY' }],
  MAPSEC_ROUTE_25: [{ after: 'MAPSEC_ROUTE_24' }],
  MAPSEC_ROUTE_5: [{ badge: 2 }],
  MAPSEC_ROUTE_6: [{ after: 'MAPSEC_ROUTE_5' }],
  MAPSEC_VERMILION_CITY: [{ after: 'MAPSEC_ROUTE_6' }],
  MAPSEC_ROUTE_11: [{ open: 'MAPSEC_VERMILION_CITY' }],
  MAPSEC_DIGLETTS_CAVE: [{ after: 'MAPSEC_ROUTE_11' }],
  MAPSEC_ROUTE_9: [{ badge: 3 }],
  MAPSEC_ROUTE_10: [{ after: 'MAPSEC_ROUTE_9' }],
  MAPSEC_ROCK_TUNNEL: [{ after: 'MAPSEC_ROUTE_10' }],
  MAPSEC_LAVENDER_TOWN: [{ after: 'MAPSEC_ROCK_TUNNEL' }],
  MAPSEC_ROUTE_8: [{ open: 'MAPSEC_LAVENDER_TOWN' }],
  MAPSEC_ROUTE_7: [{ after: 'MAPSEC_ROUTE_8' }],
  MAPSEC_CELADON_CITY: [{ after: 'MAPSEC_ROUTE_7' }],
  MAPSEC_POKEMON_TOWER: [{ badge: 4 }],
  MAPSEC_ROUTE_12: [{ after: 'MAPSEC_POKEMON_TOWER' }],
  MAPSEC_ROUTE_13: [{ after: 'MAPSEC_ROUTE_12' }],
  MAPSEC_ROUTE_14: [{ after: 'MAPSEC_ROUTE_13' }],
  MAPSEC_ROUTE_15: [{ after: 'MAPSEC_ROUTE_14' }],
  MAPSEC_ROUTE_16: [{ badge: 4 }],
  MAPSEC_ROUTE_17: [{ after: 'MAPSEC_ROUTE_16' }],
  MAPSEC_ROUTE_18: [{ after: 'MAPSEC_ROUTE_17' }],
  MAPSEC_FUCHSIA_CITY: [{ after: 'MAPSEC_ROUTE_15' }, { after: 'MAPSEC_ROUTE_18' }],
  MAPSEC_KANTO_SAFARI_ZONE: [{ open: 'MAPSEC_FUCHSIA_CITY' }],
  MAPSEC_SAFFRON_CITY: [{ badge: 5 }],
  MAPSEC_POWER_PLANT: [{ badge: 5 }],
  MAPSEC_ROUTE_19: [{ badge: 5 }],
  MAPSEC_ROUTE_20: [{ after: 'MAPSEC_ROUTE_19' }],
  MAPSEC_SEAFOAM_ISLANDS: [{ after: 'MAPSEC_ROUTE_20' }],
  MAPSEC_ROUTE_21: [{ badge: 5 }],
  MAPSEC_CINNABAR_ISLAND: [{ after: 'MAPSEC_SEAFOAM_ISLANDS' }, { after: 'MAPSEC_ROUTE_21' }],
  MAPSEC_POKEMON_MANSION: [{ open: 'MAPSEC_CINNABAR_ISLAND' }],
  MAPSEC_ROUTE_23: [{ badge: 8 }],
  MAPSEC_KANTO_VICTORY_ROAD: [{ after: 'MAPSEC_ROUTE_23' }],
  MAPSEC_INDIGO_PLATEAU: [{ after: 'MAPSEC_KANTO_VICTORY_ROAD' }],
  MAPSEC_CERULEAN_CAVE: [{ champion: true }],
};
// nível máximo que o time alcança ganhando XP contra selvagens em cada seção; sobe ao longo
// de cada trecho até o Pokémon mais forte do próximo líder. Contra treinadores, o limite é o
// nível do mais forte deles. Os dois ganham LEVEL_CAP_BONUS de folga. Fora da tabela
// (Cerulean Cave), sem limite
const LEVEL_CAP_BONUS = 5;
const LEVEL_CAPS = {
  MAPSEC_PALLET_TOWN: 7, MAPSEC_ROUTE_1: 7, MAPSEC_VIRIDIAN_CITY: 8, MAPSEC_ROUTE_2: 9,
  MAPSEC_ROUTE_22: 10, MAPSEC_VIRIDIAN_FOREST: 12, MAPSEC_PEWTER_CITY: 14,
  // Brock (14)
  MAPSEC_ROUTE_3: 15, MAPSEC_MT_MOON: 17, MAPSEC_ROUTE_4: 18, MAPSEC_CERULEAN_CITY: 20,
  MAPSEC_ROUTE_24: 20, MAPSEC_ROUTE_25: 21,
  // Misty (21)
  MAPSEC_ROUTE_5: 22, MAPSEC_ROUTE_6: 23, MAPSEC_VERMILION_CITY: 24, MAPSEC_ROUTE_11: 24,
  MAPSEC_DIGLETTS_CAVE: 24,
  // Lt. Surge (24)
  MAPSEC_ROUTE_9: 25, MAPSEC_ROUTE_10: 26, MAPSEC_ROCK_TUNNEL: 27, MAPSEC_LAVENDER_TOWN: 28,
  MAPSEC_ROUTE_8: 28, MAPSEC_ROUTE_7: 29, MAPSEC_CELADON_CITY: 29,
  // Erika (29)
  MAPSEC_POKEMON_TOWER: 32, MAPSEC_ROUTE_12: 34, MAPSEC_ROUTE_13: 36, MAPSEC_ROUTE_14: 38,
  MAPSEC_ROUTE_15: 40, MAPSEC_ROUTE_16: 34, MAPSEC_ROUTE_17: 37, MAPSEC_ROUTE_18: 40,
  MAPSEC_FUCHSIA_CITY: 43, MAPSEC_KANTO_SAFARI_ZONE: 43,
  // Koga e Sabrina (43), Blaine (47)
  MAPSEC_SAFFRON_CITY: 43, MAPSEC_POWER_PLANT: 45, MAPSEC_ROUTE_19: 44, MAPSEC_ROUTE_20: 45,
  MAPSEC_ROUTE_21: 45, MAPSEC_SEAFOAM_ISLANDS: 46, MAPSEC_CINNABAR_ISLAND: 47, MAPSEC_POKEMON_MANSION: 47,
  // Giovanni (50), Liga (63)
  MAPSEC_ROUTE_23: 52, MAPSEC_KANTO_VICTORY_ROAD: 56, MAPSEC_INDIGO_PLATEAU: 63,
};
const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const VERSIONS = ['red', 'blue', 'yellow'];

function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// multiplicador do tipo do golpe contra os tipos do defensor (×0, ×0.25 … ×4)
const effectiveness = (moveType, defTypes, types) =>
  defTypes.reduce((x, t) => x * (types[moveType]?.[t] ?? 1), 1);

// --- atributos ---

// fórmula de atributos da 3ª geração; shiny multiplica os base stats e o nível do
// treinador dá um bônus em tudo (só para os Pokémon do jogador: selvagens usam nível 1)
function calcStats(mon, species, nature, trainerLevel = 1) {
  const bonus = 1 + PLAYER_STAT_BONUS * (trainerLevel - 1);
  const mult = mon.shiny ? SHINY_STAT_MULT : 1;
  const out = {};
  for (const key of STAT_KEYS) {
    const base = species.stats[key] * mult;
    const core = Math.floor(((2 * base + (mon.ivs?.[key] ?? 0) + Math.floor((mon.evs?.[key] ?? 0) / 4)) * mon.level) / 100);
    let value;
    if (key === 'hp') value = core + mon.level + 10;
    else {
      const n = nature?.up === key && nature?.down !== key ? 1.1 : nature?.down === key && nature?.up !== key ? 0.9 : 1;
      value = Math.floor((core + 5) * n);
    }
    out[key] = Math.floor(value * bonus);
  }
  return out;
}

const statsOf = (mon, data, trainerLevel = 1) =>
  calcStats(mon, data.pokemon[mon.species], data.natures.find((n) => n.name === mon.nature), trainerLevel);

// --- golpes e criação ---

// golpe de dano = power > 0 (os de dano fixo, como Sonic Boom, ficam sem efeito por ora)
const isDamaging = (move) => move?.power > 0;

// golpes do learnset por nível até `level`, sem repetir, na ordem do learnset
const learnableMoves = (species, level, data) =>
  [...new Set(species.learnset.level.filter(([lv]) => lv <= level).map(([, m]) => m))]
    .filter((name) => data.moves[name]);

// até 4 golpes sorteados, primeiro entre os de dano
function pickMoves(species, level, data, rng = Math.random) {
  const all = learnableMoves(species, level, data);
  const dmg = all.filter((n) => isDamaging(data.moves[n]));
  const rest = all.filter((n) => !isDamaging(data.moves[n]));
  return [...shuffle(dmg, rng), ...shuffle(rest, rng)].slice(0, 4);
}

// mesmo formato do save do inicial; usado pelo inicial, pelos selvagens e pelos capturados
function createPokemon(species, level, data, rng = Math.random, { shiny } = {}) {
  return {
    uid: newId(),
    species: species.id,
    nickname: null,
    level,
    exp: data.growth[species.growth_rate][level - 1],
    shiny: shiny ?? rng() < SHINY_CHANCE,
    gender: species.gender_rate < 0 ? null : Math.floor(rng() * 8) < species.gender_rate ? 'female' : 'male',
    nature: pick(data.natures, rng).name,
    ability: pick(species.abilities, rng),
    ivs: Object.fromEntries(STAT_KEYS.map((k) => [k, Math.floor(rng() * 32)])),
    evs: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])),
    moves: pickMoves(species, level, data, rng).map((name) => ({ name, pp: data.moves[name].pp, on: isDamaging(data.moves[name]) })),
    met_at: new Date().toISOString(),
  };
}

// --- combate ---

// tempo (s) que um golpe carrega antes de ser usado: menos PP = golpe mais forte = espera maior
const moveCooldown = (move, spe) => COOLDOWN_PER_PP / move.pp / (1 + spe / SPEED_COOLDOWN);

const stab = (move, attTypes) => (attTypes.includes(move.type) ? 1.5 : 1);

// "Poder 40 · Prec. 95%" (precisão nula = nunca erra)
const moveInfo = (mv) =>
  `${isDamaging(mv) ? `Poder ${mv.power}` : 'Sem dano'} · Prec. ${mv.accuracy == null ? '—' : `${mv.accuracy}%`}`;

// golpe ligado (entra na sequência do jogador); sem o campo, os de dano vêm ligados
const isMoveOn = (m, data) => m.on ?? isDamaging(data.moves[m.name]);
// sequência de golpes do jogador: os ligados; nenhum ligado = Struggle
const activeMoves = (mon, data) => {
  const on = mon.moves.filter((m) => isMoveOn(m, data));
  return on.length ? on : [{ name: STRUGGLE.name }];
};

// golpe sem dano (status, dano fixo): gasta a vez e o tempo dele, mas não faz nada por ora
function useMove(att, def, name, data, rng = Math.random) {
  if (!isDamaging(data.moves[name])) return { damage: 0, miss: false, crit: false, eff: 1, idle: true };
  return attack(att, def, name, data, rng);
}

// dano da 3ª geração; físico/especial vem do golpe (divisão da 4ª geração)
function attack(att, def, name, data, rng = Math.random) {
  const mv = data.moves[name];
  if (mv.accuracy != null && rng() * 100 >= mv.accuracy) return { damage: 0, miss: true, crit: false, eff: 1 };
  const eff = effectiveness(mv.type, data.pokemon[def.mon.species].types, data.types);
  if (eff === 0) return { damage: 0, miss: false, crit: false, eff };
  const crit = rng() < CRIT_CHANCE;
  const [a, d] = mv.damage_class === 'special' ? [att.stats.spa, def.stats.spd] : [att.stats.atk, def.stats.def];
  const base = Math.floor(Math.floor((Math.floor((2 * att.mon.level) / 5 + 2) * mv.power * a) / d) / 50) + 2;
  const roll = (85 + Math.floor(rng() * 16)) / 100; // 85–100%
  const mult = stab(mv, data.pokemon[att.mon.species].types) * eff * (crit ? CRIT_MULT : 1) * roll;
  return { damage: Math.max(1, Math.floor(base * mult)), miss: false, crit, eff };
}

// --- selvagens ---

// todas as áreas e métodos da seção; peso = média da chance nas três versões. O array
// `special` (presentes, trocas, encontros fixos) fica de fora: lendários vêm de LEGENDARY_HOMES
function wildTable(sec, encounters) {
  const rows = [];
  for (const area of encounters[sec]?.areas ?? []) {
    for (const mons of Object.values(area.methods)) {
      for (const m of mons) {
        const weight = VERSIONS.reduce((s, v) => s + (m.chance[v] ?? 0), 0) / VERSIONS.length;
        if (weight > 0) rows.push({ id: m.id, min: m.min, max: m.max, weight });
      }
    }
  }
  return rows;
}

// `maxLevel`: nível do Pokémon mais forte do time. Só vêm entradas que começam até ele, no
// máximo nesse nível; se nenhuma couber, a de menor nível, no mínimo dela. Lendários: fora disso
function rollWild(sec, data, rng = Math.random, maxLevel = Infinity) {
  const all = wildTable(sec, data.encounters);
  if (!all.length) return null;
  const lowest = Math.min(...all.map((x) => x.min));
  const fits = all.filter((x) => x.min <= maxLevel);
  const rows = fits.length ? fits : all.filter((x) => x.min === lowest);
  const home = Object.keys(LEGENDARY_HOMES).find((id) => LEGENDARY_HOMES[id] === sec);
  let id = null;
  if (home && rng() < LEGENDARY_CHANCE) id = Number(home);
  else if (rng() < MEW_CHANCE) id = MEW_ID;
  let level = LEGENDARY_LEVELS[id];
  if (!id) {
    let r = rng() * rows.reduce((s, x) => s + x.weight, 0);
    const row = rows.find((x) => (r -= x.weight) < 0) ?? rows[rows.length - 1];
    id = row.id;
    const top = Math.max(row.min, Math.min(row.max, maxLevel));
    level = row.min + Math.floor(rng() * (top - row.min + 1));
  }
  return createPokemon(data.pokemon[id], Math.min(level, MAX_LEVEL), data, rng);
}

// --- captura e Pokédex ---

// chance da 3ª geração com o HP no mínimo (o capturável já foi derrotado), × CATCH_RATE_MULT
function catchChance(species, ball, maxHp) {
  const bonus = BALL_BONUS[ball] ?? 1;
  if (bonus === Infinity) return 1;
  return Math.min(1, (species.capture_rate * bonus * CATCH_RATE_MULT * (3 * maxHp - 2)) / (3 * maxHp) / 255);
}

// 1º item habilitado da lista de prioridade que o jogador tem na mochila (ou null)
const firstUsable = (prefs, bag) => prefs.find((p) => p.on && bag[p.item] > 0)?.item ?? null;
// "novo" para a captura automática: espécie fora da Pokédex ou shiny que ainda não tem
const isNewCatch = (mon, dex) => !dex.caught.includes(mon.species) || (mon.shiny && !dex.shiny.includes(mon.species));

function markCaught(dex, mon) {
  if (!dex.caught.includes(mon.species)) dex.caught.push(mon.species);
  if (mon.shiny && !dex.shiny.includes(mon.species)) dex.shiny.push(mon.species);
}

// HP atual fica em mon.hp; sem o campo = cheio
const isAlive = (mon) => (mon.hp ?? 1) > 0;
const healParty = (party) => party.forEach((m) => delete m.hp);

// --- XP e nível ---

const expYield = (species, level) => Math.floor((species.base_exp * level) / 7);

// tabela[n − 1] = XP total para estar no nível n
function levelForExp(table, exp, maxLevel) {
  let level = 1;
  while (level < maxLevel && level < table.length && exp >= table[level]) level++;
  return level;
}

const trainerLevel = (exp, growth) => levelForExp(growth[PLAYER_GROWTH], exp ?? 0, PLAYER_MAX_LEVEL);
const trainerMaxExp = (growth) => growth[PLAYER_GROWTH][Math.min(PLAYER_MAX_LEVEL, growth[PLAYER_GROWTH].length) - 1];

// com menos de 4 golpes, aprende; com 4, um golpe de dano novo troca o mais fraco se for mais forte
function learnMove(mon, name, data) {
  if (mon.moves.some((m) => m.name === name)) return false;
  const mv = data.moves[name];
  const entry = { name, pp: mv.pp, on: isDamaging(mv) };
  if (mon.moves.length < 4) {
    mon.moves.push(entry);
    return true;
  }
  if (!isDamaging(mv)) return false;
  const power = (m) => data.moves[m.name].power ?? 0;
  const weakest = mon.moves.reduce((w, m, i) => (power(m) < power(mon.moves[w]) ? i : w), 0);
  if (mv.power <= power(mon.moves[weakest])) return false;
  mon.moves[weakest] = entry;
  return true;
}

// limite de nível de uma batalha: o mais forte dos treinadores, ou o da seção (com a folga)
function levelCap(sec, trainers) {
  const base = trainers ? Math.max(...trainers.flatMap((t) => t.team.map((m) => m.level))) : LEVEL_CAPS[sec];
  return base ? Math.min(base + LEVEL_CAP_BONUS, MAX_LEVEL) : MAX_LEVEL;
}

// soma XP e sobe nível a nível (HP atual sobe junto com o máximo; aprende os golpes de cada nível).
// No `cap`, a XP para logo antes do próximo nível; quem já está acima dele não ganha nada
function gainExp(mon, amount, data, trainerLv = 1, cap = MAX_LEVEL) {
  const sp = data.pokemon[mon.species];
  const table = data.growth[sp.growth_rate];
  const top = Math.min(MAX_LEVEL, cap, table.length);
  const ceiling = top < Math.min(MAX_LEVEL, table.length) ? table[top] - 1 : table[top - 1];
  mon.exp = Math.max(mon.exp, Math.min(mon.exp + amount, ceiling));
  const levels = [];
  const learned = [];
  while (mon.level < top && mon.exp >= table[mon.level]) {
    const before = statsOf(mon, data, trainerLv).hp;
    mon.level++;
    if (mon.hp != null) mon.hp += statsOf(mon, data, trainerLv).hp - before;
    levels.push(mon.level);
    for (const [lv, name] of sp.learnset.level) {
      if (lv === mon.level && data.moves[name] && learnMove(mon, name, data)) learned.push(name);
    }
  }
  return { levels, learned };
}

// --- evolução ---

// evolução por nível que ele já alcançou (ou null); essa acontece sozinha, ao subir de nível
const levelEvolution = (mon, species) =>
  species.evolution.to.find((e) => e.trigger === 'level-up' && mon.level >= e.level) ?? null;

// evoluções que o jogador escolhe fazer agora: por pedra na mochila ou (troca) com Link Cable
function evolutionOptions(mon, species, bag) {
  return species.evolution.to.flatMap((e) => {
    if (e.trigger === 'level-up') return [];
    const item = e.trigger === 'trade' ? TRADE_EVO_ITEM : e.item;
    return bag[item] > 0 ? [{ id: e.id, item }] : [];
  });
}

// mantém IVs, nature, golpes, shiny, nível e XP; HP atual proporcional; gasta o item
function evolve(mon, option, data, bag, trainerLv = 1) {
  const before = statsOf(mon, data, trainerLv).hp;
  mon.species = option.id;
  if (mon.hp != null) mon.hp = Math.round((mon.hp * statsOf(mon, data, trainerLv).hp) / before);
  if (option.item) bag[option.item]--;
}

// evolui por nível enquanto der (Charmander que chega ao Nv. 36 vira Charizard); devolve as
// espécies novas, em ordem
function autoEvolve(mon, data, trainerLv = 1) {
  const out = [];
  for (let e; (e = levelEvolution(mon, data.pokemon[mon.species]));) {
    evolve(mon, { id: e.id }, data, {}, trainerLv);
    out.push(e.id);
  }
  return out;
}

// --- fundo da batalha (cenários do FireRed, em assets/battle) ---

const BG_CAVES = ['MAPSEC_MT_MOON', 'MAPSEC_ROCK_TUNNEL', 'MAPSEC_DIGLETTS_CAVE', 'MAPSEC_KANTO_VICTORY_ROAD', 'MAPSEC_SEAFOAM_ISLANDS', 'MAPSEC_CERULEAN_CAVE'];
const BG_BUILDINGS = ['MAPSEC_POKEMON_TOWER', 'MAPSEC_POKEMON_MANSION', 'MAPSEC_POWER_PLANT'];
const BG_LONGGRASS = ['MAPSEC_VIRIDIAN_FOREST', 'MAPSEC_KANTO_SAFARI_ZONE'];
const BG_SEA = ['MAPSEC_ROUTE_19', 'MAPSEC_ROUTE_20', 'MAPSEC_ROUTE_21'];
const BG_TRAINERS = { // pelo id (o nome pode vir traduzido)
  elite_four_lorelei: 'lorelei', elite_four_bruno: 'bruno', elite_four_agatha: 'agatha', elite_four_lance: 'lance',
};

// cenário: do treinador (ginásio, Elite 4, Campeão) ou do tipo de lugar
function battleBg(sec, kind, trainer) {
  let name = 'grass';
  if (trainer) name = trainer.role === 'gym' ? 'gym' : trainer.role === 'champion' ? 'champion' : BG_TRAINERS[trainer.trainer] ?? 'gym';
  else if (BG_CAVES.includes(sec)) name = 'cave';
  else if (BG_BUILDINGS.includes(sec)) name = 'building';
  else if (BG_LONGGRASS.includes(sec)) name = 'longgrass';
  else if (BG_SEA.includes(sec)) name = 'water';
  else if (kind === 'town') name = 'pond';
  return `assets/battle/${name}.png`;
}

// --- loja, tesouros e Potions ---

const priceOf = (item) => SHOP_PRICES[item.name] ?? item.price;
const sellPrice = (item) => Math.floor(priceOf(item) * SELL_RATE);
// tesouros (categoria loot) ficam num bolso próprio da mochila: são o que dá pra vender
const pocketOf = (item) => (item.category === 'loot' ? 'treasures' : item.pocket);

// tesouro solto por um selvagem derrotado (ou null)
function rollTreasure(level, rng = Math.random) {
  if (rng() >= TREASURE_CHANCE) return null;
  const open = TREASURES.filter((t) => level >= t.min);
  let r = rng() * open.reduce((s, t) => s + t.weight, 0);
  return (open.find((t) => (r -= t.weight) < 0) ?? open[open.length - 1]).item;
}

// --- progressão: áreas liberadas, ginásios e Liga ---

const defeatsIn = (sec, player) => player.defeats?.[sec] ?? 0;
// rota/caverna concluída: derrotou CLEAR_DEFEATS selvagens nela
const isCleared = (sec, player) => defeatsIn(sec, player) >= CLEAR_DEFEATS;

const meets = (alt, player) =>
  (!alt.after || isCleared(alt.after, player)) &&
  (!alt.open || isUnlocked(alt.open, player)) &&
  (!alt.badge || player.badges.includes(alt.badge)) &&
  (!alt.champion || player.champion);

// o lugar onde o jogador está nunca fica bloqueado (saves de antes da progressão)
function isUnlocked(sec, player) {
  if (sec === player.location) return true;
  return (PROGRESSION[sec] ?? [{}]).some((alt) => meets(alt, player));
}

// líder dono da insígnia nº `order`
const gymLeader = (order, leaders) =>
  Object.values(leaders).flat().find((l) => l.role === 'gym' && l.order === order);

// o que falta para liberar a seção, em texto (alternativas separadas por "ou")
function lockReason(sec, player, data) {
  const name = (s) => data.kanto.sections[s].name;
  const one = (alt) => {
    const out = [];
    if (alt.after && !isCleared(alt.after, player)) {
      out.push(`derrote ${CLEAR_DEFEATS} selvagens em ${name(alt.after)} (${defeatsIn(alt.after, player)}/${CLEAR_DEFEATS})`);
    }
    if (alt.open && !isUnlocked(alt.open, player)) out.push(`libere ${name(alt.open)}`);
    if (alt.badge && !player.badges.includes(alt.badge)) {
      const l = gymLeader(alt.badge, data.leaders);
      out.push(`vença ${l.name} (${l.badge})`);
    }
    if (alt.champion && !player.champion) out.push('torne-se Campeão da Liga');
    return out.join(' e ');
  };
  const text = (PROGRESSION[sec] ?? []).map(one).filter(Boolean).join(' ou ');
  return text && text[0].toUpperCase() + text.slice(1);
}

// líder do ginásio desta seção que dá pra desafiar agora (insígnia anterior, sem a dele)
function gymChallenge(sec, player, leaders) {
  const l = (leaders[sec] || []).find((x) => x.role === 'gym');
  if (!l || player.badges.includes(l.order)) return null;
  return l.order === 1 || player.badges.includes(l.order - 1) ? l : null;
}

const leagueOpen = (sec, player, leaders) =>
  (leaders[sec] || []).some((l) => l.role === 'elite_four') && player.badges.length >= 8;
