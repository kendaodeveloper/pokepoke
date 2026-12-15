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
const TRADE_EVO_ITEM = 'link-cable'; // substitui a evolução por troca
const LEGENDARY_HOMES = {            // seção onde cada lendário aparece
  144: 'MAPSEC_SEAFOAM_ISLANDS', 145: 'MAPSEC_POWER_PLANT',
  146: 'MAPSEC_KANTO_VICTORY_ROAD', 150: 'MAPSEC_CERULEAN_CAVE',
};
const MEW_ID = 151;
const LEGENDARY_LEVELS = { 144: 50, 145: 50, 146: 50, 150: 70, 151: 30 };
const BALL_BONUS = { 'poke-ball': 1, 'great-ball': 1.5, 'ultra-ball': 2, 'master-ball': Infinity };
const BALL_ORDER = ['ultra-ball', 'great-ball', 'poke-ball']; // bola padrão: a melhor, sem a Master
const PARTY_SIZE = 6;
const MAX_GRAYS = 3;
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
    moves: pickMoves(species, level, data, rng).map((name) => ({ name, pp: data.moves[name].pp })),
    met_at: new Date().toISOString(),
  };
}

// --- combate ---

// recarga (s) de um golpe: menos PP = golpe mais forte = espera maior
const moveCooldown = (move, spe) => COOLDOWN_PER_PP / move.pp / (1 + spe / SPEED_COOLDOWN);

const stab = (move, attTypes) => (attTypes.includes(move.type) ? 1.5 : 1);

// lutador = { mon, stats, cd }. Escolhe, entre os golpes prontos, o de maior dano esperado
function chooseMove(att, def, ready, data) {
  const attTypes = data.pokemon[att.mon.species].types;
  const defTypes = data.pokemon[def.mon.species].types;
  let best = null;
  let bestScore = 0;
  for (const name of ready) {
    const mv = data.moves[name];
    if (!isDamaging(mv)) continue;
    const score = mv.power * stab(mv, attTypes) * effectiveness(mv.type, defTypes, data.types) * (mv.accuracy ?? 100) / 100;
    if (score > bestScore) {
      best = name;
      bestScore = score;
    }
  }
  return best;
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

function rollWild(sec, data, rng = Math.random) {
  const rows = wildTable(sec, data.encounters);
  if (!rows.length) return null;
  const home = Object.keys(LEGENDARY_HOMES).find((id) => LEGENDARY_HOMES[id] === sec);
  let id = null;
  if (home && rng() < LEGENDARY_CHANCE) id = Number(home);
  else if (rng() < MEW_CHANCE) id = MEW_ID;
  let level = LEGENDARY_LEVELS[id];
  if (!id) {
    let r = rng() * rows.reduce((s, x) => s + x.weight, 0);
    const row = rows.find((x) => (r -= x.weight) < 0) ?? rows[rows.length - 1];
    id = row.id;
    level = row.min + Math.floor(rng() * (row.max - row.min + 1));
  }
  return createPokemon(data.pokemon[id], Math.min(level, MAX_LEVEL), data, rng);
}

// --- captura e Pokédex ---

// chance da 3ª geração com o HP no mínimo (o capturável já foi derrotado)
function catchChance(species, ball, maxHp) {
  const bonus = BALL_BONUS[ball] ?? 1;
  if (bonus === Infinity) return 1;
  return Math.min(1, (species.capture_rate * bonus * (3 * maxHp - 2)) / (3 * maxHp) / 255);
}

const bestBall = (bag) => BALL_ORDER.find((b) => bag[b] > 0) ?? null;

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
  const entry = { name, pp: mv.pp };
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

// soma XP e sobe nível a nível (HP atual sobe junto com o máximo; aprende os golpes de cada nível)
function gainExp(mon, amount, data, trainerLv = 1) {
  const sp = data.pokemon[mon.species];
  const table = data.growth[sp.growth_rate];
  const top = Math.min(MAX_LEVEL, table.length);
  mon.exp = Math.min(mon.exp + amount, table[top - 1]);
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

// evoluções disponíveis agora: por nível, por pedra na mochila ou (troca) com Link Cable
function evolutionOptions(mon, species, bag) {
  return species.evolution.to.flatMap((e) => {
    if (e.trigger === 'level-up') return mon.level >= e.level ? [{ id: e.id }] : [];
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

// a menor Potion que cobre o HP que falta; se nenhuma cobre, a mais forte que tiver
function pickPotion(missing, bag) {
  const have = Object.keys(POTIONS).filter((p) => bag[p] > 0).sort((a, b) => POTIONS[a] - POTIONS[b]);
  return have.find((p) => POTIONS[p] >= missing) ?? have[have.length - 1] ?? null;
}
