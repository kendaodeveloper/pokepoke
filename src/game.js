// --- regras do jogo: atributos, dano, selvagens, captura, XP e evolução ----------------
// Sem DOM: usado pela batalha (battle.js) e pelo resto do site (app.js).
// Toda aleatoriedade vem de `rng` (padrão Math.random), para dar pra reproduzir um sorteio.

const MAX_LEVEL = 100;
const SHINY_CHANCE = 1 / 1024;       // por selvagem e para o inicial (no jogo é 1/8192)
// chain: capturas seguidas da mesma espécie (player.chain = { species, n }) aumentam a chance de
// shiny dela: ~+18,5% por captura, até 1 em 100 com 50 seguidas. Capturar outra espécie começa outra
// chain; capturar o shiny dela conta como mais uma (não zera)
const SHINY_CHAIN_STEP = (1024 / 100 - 1) / 50; // ≈ 0,185: com 50 seguidas, 1 em 100
const SHINY_CHAIN_MAX = 50;
const SHINY_STAT_MULT = 3;           // base stats × 3
const LEGENDARY_CHANCE = 0.005;      // por selvagem, só na seção do lendário
const MEW_CHANCE = 0.0005;           // por selvagem, em qualquer seção com selvagens
const CRIT_CHANCE = 1 / 16;
const CRIT_MULT = 1.5;
const PLAYER_STAT_BONUS = 0.01;      // +1% nos atributos do time por nível do treinador
const PLAYER_MAX_LEVEL = 100;
const PLAYER_GROWTH = 'medium';      // curva de XP do treinador (a medium-fast dos jogos)
const EXP_SHARE = 0.5;               // fração da XP para o resto do time não desmaiado
const COOLDOWN_PER_PP = 48;          // recarga do golpe em s = COOLDOWN_PER_PP / pp (o multiplicador geral do tempo dos golpes)
const SPEED_COOLDOWN = 200;          // recarga ÷ (1 + spe / SPEED_COOLDOWN)
const WILD_COOLDOWN_MULT = 1.5;      // selvagens atacam mais devagar (líderes e Elite 4, não)
const HEAL_ON_DEFEAT = 0;            // fração do HP máximo que quem derrota um selvagem recupera (0 = desligado; era 0.05)
const STRUGGLE_RECOIL = 0.25;        // Struggle tira 25% do HP máximo de quem usa
// usado quando todos os golpes estão desligados; sem tipo (nem STAB nem efetividade)
const STRUGGLE = {
  name: 'struggle', display_name: t('game.struggle'), type: null, damage_class: 'physical',
  power: 50, accuracy: null, pp: 20, // pp só define o tempo de carga (48 ÷ 20 = 2,4 s)
};
const TRADE_EVO_ITEM = 'link-cable'; // substitui a evolução por troca
const LEGENDARY_HOMES = {            // seção onde cada lendário aparece
  144: 'MAPSEC_SEAFOAM_ISLANDS', 145: 'MAPSEC_POWER_PLANT',
  146: 'MAPSEC_KANTO_VICTORY_ROAD', 150: 'MAPSEC_CERULEAN_CAVE',
};
const MEW_ID = 151;
// presentes do jogo: ganhos ao chegar no lugar pela 1ª vez. Os iniciais não escolhidos
// vêm como no Yellow; Hitmonlee e Hitmonchan, e os três fósseis, todos (no jogo, um só)
const GIFTS = [
  { sec: 'MAPSEC_CERULEAN_CITY', id: 1, level: 10 },
  { sec: 'MAPSEC_ROUTE_24', id: 4, level: 10 },
  { sec: 'MAPSEC_VERMILION_CITY', id: 7, level: 10 },
  { sec: 'MAPSEC_CELADON_CITY', id: 133, level: 25 },    // Eevee
  { sec: 'MAPSEC_SAFFRON_CITY', id: 131, level: 15 },    // Lapras (Silph Co.)
  { sec: 'MAPSEC_SAFFRON_CITY', id: 106, level: 30 },    // Hitmonlee (Dojo)
  { sec: 'MAPSEC_SAFFRON_CITY', id: 107, level: 30 },    // Hitmonchan (Dojo)
  { sec: 'MAPSEC_CINNABAR_ISLAND', id: 138, level: 30 }, // fósseis, revividos no laboratório
  { sec: 'MAPSEC_CINNABAR_ISLAND', id: 140, level: 30 },
  { sec: 'MAPSEC_CINNABAR_ISLAND', id: 142, level: 30 },
];
// trocas do FireRed (db/data/ingame_trades.json): `give` sai do time, `get` entra no lugar
// dele, com o mesmo nível (como no jogo) e o apelido do NPC
const TRADES = [
  { id: 'mr-mime', sec: 'MAPSEC_ROUTE_2', give: 63, get: 122, nickname: 'Mimien' },
  { id: 'jynx', sec: 'MAPSEC_CERULEAN_CITY', give: 61, get: 124, nickname: 'Zynx' },
  { id: 'nidoran', sec: 'MAPSEC_ROUTE_5', give: 29, get: 32, nickname: 'Mr. Nido' },
  { id: 'farfetchd', sec: 'MAPSEC_VERMILION_CITY', give: 21, get: 83, nickname: "Ch'Ding" },
  { id: 'nidorino', sec: 'MAPSEC_ROUTE_11', give: 30, get: 33, nickname: 'Nino' },
  { id: 'lickitung', sec: 'MAPSEC_ROUTE_18', give: 80, get: 108, nickname: 'Marc' },
  { id: 'electrode', sec: 'MAPSEC_CINNABAR_ISLAND', give: 26, get: 101, nickname: 'Esphere' },
  { id: 'tangela', sec: 'MAPSEC_CINNABAR_ISLAND', give: 48, get: 114, nickname: 'Tangeny' },
  { id: 'seel', sec: 'MAPSEC_CINNABAR_ISLAND', give: 77, get: 86, nickname: 'Seelor' },
];
const LEGENDARY_LEVELS = { 144: 50, 145: 50, 146: 50, 150: 70, 151: 30 };
// selvagens raros fora da tabela da seção: chance por selvagem e nível fixo
const RARE_WILDS = [
  { id: 143, secs: ['MAPSEC_ROUTE_12', 'MAPSEC_ROUTE_16'], chance: 0.01, level: 30 }, // Snorlax
  // Eevee: além do presente de Celadon, raro nas rotas vizinhas (dá pra ter as 3 evoluções)
  { id: 133, secs: ['MAPSEC_ROUTE_7', 'MAPSEC_ROUTE_8'], chance: 0.01, level: 25 },
];
const CATCH_RATE_MULT = 0.40;        // deixa a captura mais difícil (1 = fórmula do jogo; Master Ball sempre pega)
const BALL_BONUS = { 'poke-ball': 1, 'great-ball': 1.5, 'safari-ball': 1.75, 'ultra-ball': 2, 'master-ball': Infinity };
// prioridade padrão do jogador (arrastável na batalha); a Master Ball começa desligada
const DEFAULT_POTION_PREFS = ['potion', 'super-potion', 'hyper-potion', 'max-potion'].map((item) => ({ item, on: true }));
// remédios de status: o Full Heal e, depois, o Full Restore (cura o status e enche o PS; também
// entra na cura de PS quando as Poções acabam)
const DEFAULT_CURE_PREFS = ['full-heal', 'full-restore'].map((item) => ({ item, on: true }));
const DEFAULT_REVIVE_PREFS = ['revive', 'max-revive'].map((item) => ({ item, on: true }));
const REVIVES = { revive: 0.5, 'max-revive': 1 }; // fração do PS com que o Pokémon volta
const DEFAULT_BALL_PREFS = [
  { item: 'poke-ball', on: true }, { item: 'great-ball', on: true }, { item: 'safari-ball', on: true },
  { item: 'ultra-ball', on: true }, { item: 'master-ball', on: false },
];
const PARTY_SIZE = 6;
const PC_MAX = 9999;                 // vagas do PC: com o time e o PC cheios, nada mais entra
// cabe mais um Pokémon (no time ou no PC)?
const hasRoom = (player) => player.party.length < PARTY_SIZE || player.pc.length < PC_MAX;
const MAX_GRAYS = 5;
const BATTLE_LOG_SIZE = 100;        // acontecimentos guardados no log lateral da batalha
const POTIONS = {                    // HP curado por cada Potion (Infinity = enche)
  potion: 20, 'super-potion': 50, 'hyper-potion': 200, 'max-potion': Infinity, 'full-restore': Infinity,
  'oran-berry': 10, 'sitrus-berry': 30, // frutas: só pela mochila (a cura automática usa as Poções)
};
const AUTO_HEAL_AT = 0.5;            // padrão da cura automática (HP abaixo de 50%); o jogador muda na batalha
const AUTO_CATCH_LEVEL = 25;         // captura automática: liberada a partir deste nível de treinador
// velocidade da batalha (tudo: cargas dos golpes dos dois lados, status, captura automática) e o
// nível de treinador que libera cada uma
const BATTLE_SPEEDS = [{ x: 1, level: 1 }, { x: 2, level: 50 }, { x: 3, level: 75 }];
const TREASURE_CHANCE = 0.1;         // chance de um selvagem derrotado soltar um tesouro
const RARE_CANDY = 'rare-candy';     // sobe 1 nível (usado pela mochila)
const RARE_CANDY_CHANCE = 1 / 300;   // chance de um selvagem derrotado soltar um Rare Candy
const BERRY_CHANCE = 0.08;           // chance de um selvagem derrotado soltar uma fruta (à parte do tesouro)
const BERRIES = [                    // sorteio por peso entre as liberadas pelo nível do selvagem
  { item: 'oran-berry', weight: 30, min: 1 },
  { item: 'cheri-berry', weight: 14, min: 1 },
  { item: 'pecha-berry', weight: 14, min: 1 },
  { item: 'chesto-berry', weight: 12, min: 1 },
  { item: 'rawst-berry', weight: 12, min: 1 },
  { item: 'aspear-berry', weight: 8, min: 10 },
  { item: 'sitrus-berry', weight: 8, min: 15 },
  { item: 'lum-berry', weight: 2, min: 30 },
];
// viagem no mapa: o jogador anda em linha reta até o lugar; a demora é por célula do mapa
const WALK_MS_PER_CELL = 300;
const BIKE_MS_PER_CELL = 120;        // com a Bicicleta na mochila
const travelMs = (cells, bag) => Math.round(cells * (bag.bicycle > 0 ? BIKE_MS_PER_CELL : WALK_MS_PER_CELL));
// itens de segurar: um por Pokémon (mon.held), dado e tirado pela mochila / tela do Time
const LUCKY_EGG = 'lucky-egg';
const LUCKY_EGG_MULT = 1.5;          // XP de quem segura o Ovo da Sorte
const TYPE_ITEMS = {                 // item → tipo cujos golpes ficam mais fortes
  'silk-scarf': 'normal', 'black-belt': 'fighting', 'sharp-beak': 'flying', 'poison-barb': 'poison',
  'soft-sand': 'ground', 'hard-stone': 'rock', 'silver-powder': 'bug', 'spell-tag': 'ghost', 'metal-coat': 'steel',
  charcoal: 'fire', 'mystic-water': 'water', 'miracle-seed': 'grass', magnet: 'electric', 'twisted-spoon': 'psychic',
  'never-melt-ice': 'ice', 'dragon-fang': 'dragon', 'black-glasses': 'dark',
};
const TYPE_ITEM_MULT = 1.2;          // +20% de dano nos golpes do tipo do item
const isHoldItem = (name) => name === LUCKY_EGG || !!TYPE_ITEMS[name];
// vitaminas: +10 EVs no atributo, até 100 por vitamina em cada um e 510 no total (como no jogo)
const VITAMINS = { 'hp-up': 'hp', protein: 'atk', iron: 'def', calcium: 'spa', zinc: 'spd', carbos: 'spe' };
const VITAMIN_EVS = 10;
const VITAMIN_EV_CAP = 100;
const EV_TOTAL_MAX = 510;
const ITEM_MAX = 999999;             // máximo de cada item na mochila (comprando ou ganhando); item-chave: 1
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
const SHOP_PRICES = {                // sem preço no items.json
  'moon-stone': 2100, 'link-cable': 2100, 'old-rod': 1000, 'good-rod': 5000, 'super-rod': 15000,
  'safari-ball': 800,                // vendida em Fuchsia (Safari Zone); vale em qualquer lugar, 1,75× (entre a Great e a Ultra)
  'bicycle': 30000,
  'lucky-egg': 50000,                // Celadon (loja de departamentos), com os itens de tipo e as vitaminas
  ...Object.fromEntries(Object.keys(TYPE_ITEMS).map((n) => [n, 10000])),                  // Cerulean (a Bike Shop do jogo); deixa as viagens no mapa mais rápidas
  'master-ball': 999999,             // só no Platô Índigo, bem cara: é o atalho para os lendários
};
// o Full Heal (único remédio de status) em todas as lojas; o Revive a partir das finais
const STOCK_1 = ['poke-ball', 'potion', 'full-heal'];
const STOCK_2 = ['poke-ball', 'great-ball', 'potion', 'super-potion', 'full-heal'];
const STOCK_3 = ['poke-ball', 'great-ball', 'ultra-ball', 'potion', 'super-potion', 'hyper-potion', 'full-heal', 'revive'];
const SHOPS = {                      // estoque de cada Poké Mart, na progressão do jogo
  MAPSEC_VIRIDIAN_CITY: STOCK_1, MAPSEC_PEWTER_CITY: STOCK_1,
  MAPSEC_CERULEAN_CITY: [...STOCK_2, 'bicycle'], MAPSEC_VERMILION_CITY: [...STOCK_2, 'old-rod'], MAPSEC_LAVENDER_TOWN: STOCK_2,
  MAPSEC_FUCHSIA_CITY: [...STOCK_3, 'good-rod', 'safari-ball'], MAPSEC_SAFFRON_CITY: [...STOCK_3, 'super-rod'],
  MAPSEC_CINNABAR_ISLAND: STOCK_3,
  MAPSEC_CELADON_CITY: [...STOCK_3, 'fire-stone', 'thunder-stone', 'water-stone', 'leaf-stone', 'moon-stone', 'link-cable',
    ...Object.keys(VITAMINS), 'lucky-egg', ...Object.keys(TYPE_ITEMS)],
  MAPSEC_INDIGO_PLATEAU: ['ultra-ball', 'master-ball', 'super-potion', 'hyper-potion', 'max-potion', 'full-restore', 'full-heal', 'revive', 'max-revive', 'rare-candy'],
};
// Pokémon à venda no Poké Mart (no lugar do prêmio do Game Corner); dá pra comprar vários
const SHOP_MONS = {
  MAPSEC_CELADON_CITY: [{ id: 137, level: 18, price: 9999 }], // Porygon (9.999 fichas no jogo)
};
const CENTERS = [                    // seções que curam o time e viram ponto de retorno
  'MAPSEC_PALLET_TOWN', 'MAPSEC_VIRIDIAN_CITY', 'MAPSEC_PEWTER_CITY', 'MAPSEC_CERULEAN_CITY',
  'MAPSEC_LAVENDER_TOWN', 'MAPSEC_VERMILION_CITY', 'MAPSEC_CELADON_CITY', 'MAPSEC_FUCHSIA_CITY',
  'MAPSEC_CINNABAR_ISLAND', 'MAPSEC_SAFFRON_CITY', 'MAPSEC_INDIGO_PLATEAU',
  'MAPSEC_ROUTE_4', 'MAPSEC_ROUTE_10',
];                                   // Pallet não tem centro, mas a mãe cura
const TRAINER_EXP_MULT = 1.5;        // XP contra treinadores (líderes, Elite 4)
const PRIZE_PER_LEVEL = 100;         // prêmio = nível do último Pokémon do treinador × isto
const CHAMPION_PRIZE_PER_LEVEL = 200;
// nível do treinador para chegar a cada cidade (fora daqui, sem exigência)
const TOWN_LEVELS = {
  MAPSEC_VIRIDIAN_CITY: 5, MAPSEC_PEWTER_CITY: 10, MAPSEC_CERULEAN_CITY: 16,
  MAPSEC_VERMILION_CITY: 22, MAPSEC_LAVENDER_TOWN: 26, MAPSEC_CELADON_CITY: 28,
  MAPSEC_FUCHSIA_CITY: 34, MAPSEC_SAFFRON_CITY: 40, MAPSEC_CINNABAR_ISLAND: 44,
  MAPSEC_INDIGO_PLATEAU: 50,
};
const LEAGUE_LEVEL = 55;             // nível do treinador (e as 8 insígnias) para a Elite 4
// rotas, cavernas e afins abrem junto com a cidade de onde se parte para elas
const OPENS_WITH = {
  MAPSEC_ROUTE_2: 'MAPSEC_VIRIDIAN_CITY', MAPSEC_ROUTE_22: 'MAPSEC_VIRIDIAN_CITY',
  MAPSEC_VIRIDIAN_FOREST: 'MAPSEC_VIRIDIAN_CITY',
  MAPSEC_ROUTE_3: 'MAPSEC_PEWTER_CITY', MAPSEC_MT_MOON: 'MAPSEC_PEWTER_CITY', MAPSEC_ROUTE_4: 'MAPSEC_PEWTER_CITY',
  MAPSEC_ROUTE_24: 'MAPSEC_CERULEAN_CITY', MAPSEC_ROUTE_25: 'MAPSEC_CERULEAN_CITY',
  MAPSEC_ROUTE_5: 'MAPSEC_CERULEAN_CITY', MAPSEC_ROUTE_6: 'MAPSEC_CERULEAN_CITY',
  MAPSEC_ROUTE_9: 'MAPSEC_CERULEAN_CITY', MAPSEC_ROUTE_10: 'MAPSEC_CERULEAN_CITY',
  MAPSEC_ROCK_TUNNEL: 'MAPSEC_CERULEAN_CITY',
  MAPSEC_ROUTE_11: 'MAPSEC_VERMILION_CITY', MAPSEC_DIGLETTS_CAVE: 'MAPSEC_VERMILION_CITY',
  MAPSEC_ROUTE_8: 'MAPSEC_LAVENDER_TOWN', MAPSEC_ROUTE_7: 'MAPSEC_LAVENDER_TOWN',
  MAPSEC_POKEMON_TOWER: 'MAPSEC_LAVENDER_TOWN', MAPSEC_ROUTE_12: 'MAPSEC_LAVENDER_TOWN',
  MAPSEC_ROUTE_13: 'MAPSEC_LAVENDER_TOWN', MAPSEC_ROUTE_14: 'MAPSEC_LAVENDER_TOWN',
  MAPSEC_ROUTE_15: 'MAPSEC_LAVENDER_TOWN',
  MAPSEC_ROUTE_16: 'MAPSEC_CELADON_CITY', MAPSEC_ROUTE_17: 'MAPSEC_CELADON_CITY',
  MAPSEC_ROUTE_18: 'MAPSEC_CELADON_CITY',
  MAPSEC_KANTO_SAFARI_ZONE: 'MAPSEC_FUCHSIA_CITY', MAPSEC_ROUTE_19: 'MAPSEC_FUCHSIA_CITY',
  MAPSEC_ROUTE_20: 'MAPSEC_FUCHSIA_CITY', MAPSEC_SEAFOAM_ISLANDS: 'MAPSEC_FUCHSIA_CITY',
  MAPSEC_ROUTE_21: 'MAPSEC_FUCHSIA_CITY',
  MAPSEC_POWER_PLANT: 'MAPSEC_SAFFRON_CITY',
  MAPSEC_POKEMON_MANSION: 'MAPSEC_CINNABAR_ISLAND', MAPSEC_ROUTE_23: 'MAPSEC_CINNABAR_ISLAND',
  MAPSEC_KANTO_VICTORY_ROAD: 'MAPSEC_CINNABAR_ISLAND',
};
const POSTGAME = ['MAPSEC_CERULEAN_CAVE']; // só depois de virar Campeão
// insígnia nº → seções que só abrem depois dela (a do último ginásio antes de cada uma)
const BADGE_GATES = {
  1: ['MAPSEC_ROUTE_3', 'MAPSEC_MT_MOON', 'MAPSEC_ROUTE_4', 'MAPSEC_CERULEAN_CITY', 'MAPSEC_ROUTE_24', 'MAPSEC_ROUTE_25'],
  2: ['MAPSEC_ROUTE_5', 'MAPSEC_ROUTE_6', 'MAPSEC_VERMILION_CITY', 'MAPSEC_ROUTE_11', 'MAPSEC_DIGLETTS_CAVE'],
  3: ['MAPSEC_ROUTE_9', 'MAPSEC_ROUTE_10', 'MAPSEC_ROCK_TUNNEL', 'MAPSEC_LAVENDER_TOWN', 'MAPSEC_ROUTE_8',
    'MAPSEC_ROUTE_7', 'MAPSEC_CELADON_CITY'],
  4: ['MAPSEC_POKEMON_TOWER', 'MAPSEC_ROUTE_12', 'MAPSEC_ROUTE_13', 'MAPSEC_ROUTE_14', 'MAPSEC_ROUTE_15',
    'MAPSEC_ROUTE_16', 'MAPSEC_ROUTE_17', 'MAPSEC_ROUTE_18', 'MAPSEC_FUCHSIA_CITY', 'MAPSEC_KANTO_SAFARI_ZONE'],
  5: ['MAPSEC_SAFFRON_CITY', 'MAPSEC_POWER_PLANT', 'MAPSEC_ROUTE_19', 'MAPSEC_ROUTE_20', 'MAPSEC_SEAFOAM_ISLANDS',
    'MAPSEC_ROUTE_21', 'MAPSEC_CINNABAR_ISLAND', 'MAPSEC_POKEMON_MANSION'],
  8: ['MAPSEC_ROUTE_23', 'MAPSEC_KANTO_VICTORY_ROAD', 'MAPSEC_INDIGO_PLATEAU'],
};
// nível máximo que o time alcança ganhando XP contra selvagens em cada seção; sobe ao longo
// de cada trecho até o Pokémon mais forte do próximo líder. Contra treinadores, o limite é o
// nível do mais forte deles. Os dois ganham LEVEL_CAP_BONUS de folga. Fora da tabela
// (Cerulean Cave), sem limite
const LEVEL_CAP_BONUS = 3;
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

// CP (Poder de Combate, como no Pokémon GO): um número só com a força do Pokémon, pelos status
// dele (nível, IVs, natureza e EVs; sem o bônus do treinador). O melhor ataque (físico ou
// especial) pesa mais; defesas e PS entram pela raiz; a velocidade dá um pouco a mais
function combatPower(mon, data) {
  const s = statsOf(mon, data);
  return Math.max(10, Math.floor((Math.max(s.atk, s.spa) * Math.sqrt((s.def + s.spd) / 2) * Math.sqrt(s.hp) * (1 + s.spe / 500)) / 20));
}
// qualidade dos IVs de 1 a 5 estrelas (a "avaliação"): pela soma deles, de 0 a 186 (31 × 6)
const IV_STARS = [0.375, 0.485, 0.6, 0.73]; // % dos IVs para 2★, 3★, 4★, 5★ (fica ~15/30/35/17/3% de 1★ a 5★)
function ivStars(mon) {
  const pct = STAT_KEYS.reduce((sum, k) => sum + (mon.ivs?.[k] ?? 0), 0) / (31 * STAT_KEYS.length);
  return 1 + IV_STARS.filter((t) => pct >= t).length;
}

// --- golpes e criação ---

// golpes sem `power` nos dados que causam dano por outra regra (3ª geração): `damage` dá o dano
// (respeita precisão e imunidade de tipo, sem STAB, crítico nem variação) e `label` o texto.
// PS atual do alvo: `def.hp` no selvagem/treinador, `mon.hp` no do jogador (sem = cheio)
const FIXED_DAMAGE = {
  'seismic-toss': { label: t('game.fixed.level'), damage: (att) => att.mon.level },
  'night-shade': { label: t('game.fixed.level'), damage: (att) => att.mon.level },
  'dragon-rage': { label: t('game.fixed.40'), damage: () => 40 },
  'sonic-boom': { label: t('game.fixed.20'), damage: () => 20 },
  'super-fang': { label: t('game.fixed.halfHp'), damage: (att, def) => Math.floor((def.hp ?? def.mon.hp ?? def.stats.hp) / 2) },
  psywave: { label: t('game.fixed.psywave'), damage: (att, def, rng) => Math.floor((att.mon.level * (5 + Math.floor(rng() * 11))) / 10) },
};
// Low Kick: poder pelo peso do alvo (kg)
const LOW_KICK_POWER = [[10, 20], [25, 40], [50, 60], [100, 80], [200, 100], [Infinity, 120]];
// nocaute instantâneo (3ª geração): precisão = 30% + (nível do usuário − nível do alvo), falha
// sempre contra alvo de nível maior e derruba de uma vez; ignora estágios de precisão/evasão
// e respeita a imunidade de tipo. A carga do PP (5, como a do Hyper Beam) fica um pouco mais lenta
const OHKO_MOVES = ['guillotine', 'horn-drill', 'fissure', 'sheer-cold'];
const OHKO_BASE_ACCURACY = 30;
const OHKO_CHARGE_MULT = 1.25;
const lowKickPower = (kg) => LOW_KICK_POWER.find(([max]) => kg < max)[1];

// golpe de dano = power > 0, de dano fixo, o Low Kick ou nocaute instantâneo
const isDamaging = (move) => move?.power > 0 || !!FIXED_DAMAGE[move?.name] || move?.name === 'low-kick'
  || OHKO_MOVES.includes(move?.name);

// golpes do learnset por nível até `level`, sem repetir, na ordem do learnset
const learnableMoves = (species, level, data) =>
  [...new Set(species.learnset.level.filter(([lv]) => lv <= level).map(([, m]) => m))]
    .filter((name) => data.moves[name]);

// golpes que o Pokémon pode ter até o nível: os da espécie e os das formas anteriores (o Metapod
// guarda Tackle e String Shot do Caterpie, que ele mesmo não aprende)
function lineMoves(species, level, data) {
  const all = [];
  for (let sp = species; sp; sp = data.pokemon[sp.evolution?.from]) all.push(...learnableMoves(sp, level, data));
  return [...new Set(all)];
}

// até 4 golpes sorteados, primeiro entre os de dano
function pickMoves(species, level, data, rng = Math.random) {
  const all = learnableMoves(species, level, data);
  const dmg = all.filter((n) => isDamaging(data.moves[n]));
  const rest = all.filter((n) => !isDamaging(data.moves[n]));
  return [...shuffle(dmg, rng), ...shuffle(rest, rng)].slice(0, 4);
}

// mesmo formato do save do inicial; usado pelo inicial, pelos selvagens e pelos capturados
function createPokemon(species, level, data, rng = Math.random, { shiny, shinyChance = SHINY_CHANCE } = {}) {
  return {
    uid: newId(),
    species: species.id,
    nickname: null,
    level,
    exp: data.growth[species.growth_rate][level - 1],
    shiny: shiny ?? rng() < shinyChance,
    gender: species.gender_rate < 0 ? null : Math.floor(rng() * 8) < species.gender_rate ? 'female' : 'male',
    nature: pick(data.natures, rng).name,
    ability: pick(species.abilities, rng),
    ivs: Object.fromEntries(STAT_KEYS.map((k) => [k, Math.floor(rng() * 32)])),
    evs: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])),
    moves: pickMoves(species, level, data, rng).map((name) => ({ name, pp: data.moves[name].pp, on: true })),
    met_at: new Date().toISOString(),
  };
}

// --- combate ---

// tempo (s) que um golpe carrega antes de ser usado: menos PP = golpe mais forte = espera maior
const moveCooldown = (move, spe) =>
  (COOLDOWN_PER_PP / move.pp / (1 + spe / SPEED_COOLDOWN)) * (OHKO_MOVES.includes(move.name) ? OHKO_CHARGE_MULT : 1);

const stab = (move, attTypes) => (attTypes.includes(move.type) ? 1.5 : 1);

// precisão nula = nunca erra
// card do golpe: em cima o poder (ou "Status") com o efeito, "Poder 95 · 10% paralisa";
// embaixo a precisão, "Prec. 100%"
const movePower = (mv) =>
  `${FIXED_DAMAGE[mv.name]?.label ?? (OHKO_MOVES.includes(mv.name) ? t('game.move.ohko') : mv.name === 'low-kick' ? t('game.move.weight')
    : isDamaging(mv) ? t('game.move.power', { n: mv.power }) : hasEffect(mv) ? t('game.move.status') : t('game.move.noDamage'))}${effectLabel(mv) ? ` · ${effectLabel(mv)}` : ''}`;
const moveAccuracy = (mv) => `${t('game.move.accuracy', { n: mv.accuracy == null ? '—' : `${mv.accuracy}%` })}${OHKO_MOVES.includes(mv.name) ? t('game.move.plusLevel') : ''}`;
// tudo numa linha (dicas)
const moveInfo = (mv) => `${movePower(mv)} · ${moveAccuracy(mv)}`;

// golpe ligado (entra na sequência do jogador); sem o campo, vem ligado
const isMoveOn = (m) => m.on ?? true;
// golpe que dá para usar na batalha: causa dano ou tem efeito implementado. Os outros (lista
// "FALTA IMPLEMENTAR", mais abaixo) ficam bloqueados: aparecem no time, mas ninguém os usa
// liberados, mas só gastam a vez: não fazem nada nem no jogo (Splash) ou não teriam efeito
// aqui — fugir/impedir fuga (não existe fuga), batalha dupla, item segurado (ninguém segura),
// PP (nunca acaba), trocar passando efeitos (só o jogador troca) e Spikes (quase sem entradas)
const NO_EFFECT_MOVES = [
  'splash', 'teleport', 'mean-look', 'block', 'helping-hand', 'follow-me', 'trick', 'recycle',
  'spite', 'grudge', 'baton-pass', 'spikes',
];
const isUsableMove = (mv) => isDamaging(mv) || hasEffect(mv) || NO_EFFECT_MOVES.includes(mv.name);
// sequência de golpes do jogador: os ligados que dá para usar; nenhum = Struggle
const activeMoves = (mon, data) => {
  const on = mon.moves.filter((m) => isMoveOn(m) && isUsableMove(data.moves[m.name]));
  return on.length ? on : [{ name: STRUGGLE.name }];
};
// sequência dos adversários: todos os golpes que dá para usar; nenhum = Struggle
const foeMoves = (mon, data) => {
  const ok = mon.moves.filter((m) => isUsableMove(data.moves[m.name]));
  return ok.length ? ok : [{ name: STRUGGLE.name }];
};

// golpe sem dano: os de status/atributos/cura (hasEffect) testam a precisão (se miram o
// adversário); os outros (Splash, Teleport…) gastam a vez sem fazer nada
function useMove(att, def, name, data, rng = Math.random) {
  const mv = data.moves[name];
  if (isDamaging(mv)) return attack(att, def, name, data, rng);
  if (!hasEffect(mv)) return { damage: 0, miss: false, crit: false, eff: 1, idle: true };
  const onSelf = mv.target === 'user' || mv.effects?.self;
  if (onSelf) return { damage: 0, miss: false, crit: false, eff: 1, status: true };
  if (!hits(mv, att, def, rng)) return { damage: 0, miss: true, crit: false, eff: 1, status: true };
  // golpes de status ignoram a imunidade de tipo, menos o Thunder Wave (Terrestre não é paralisado)
  const immune = mv.name === 'thunder-wave' && effectiveness(mv.type, data.pokemon[def.mon.species].types, data.types) === 0;
  return { damage: 0, miss: false, crit: false, eff: immune ? 0 : 1, status: true };
}

// o golpe acerta? precisão do golpe × estágios de precisão (atacante) e evasão (alvo)
const hits = (mv, att, def, rng) =>
  mv.accuracy == null || rng() * 100 < mv.accuracy * accStageMult(stage(att, 'acc') - stage(def, 'eva'));

// dano da 3ª geração; físico/especial vem do golpe (divisão da 4ª geração). Golpes de vários
// acertos somam o dano de cada um (`hits`)
function attack(att, def, name, data, rng = Math.random) {
  const mv = data.moves[name];
  if (OHKO_MOVES.includes(name)) {
    const diff = att.mon.level - def.mon.level;
    if (diff < 0 || rng() * 100 >= OHKO_BASE_ACCURACY + diff) return { damage: 0, miss: true, crit: false, eff: 1 };
    if (effectiveness(mv.type, data.pokemon[def.mon.species].types, data.types) === 0) return { damage: 0, miss: false, crit: false, eff: 0 };
    return { damage: def.hp ?? def.mon.hp ?? def.stats.hp, miss: false, crit: false, eff: 1, ohko: true };
  }
  if (!hits(mv, att, def, rng)) return { damage: 0, miss: true, crit: false, eff: 1 };
  const eff = effectiveness(mv.type, data.pokemon[def.mon.species].types, data.types);
  if (eff === 0) return { damage: 0, miss: false, crit: false, eff };
  const fixed = FIXED_DAMAGE[name];
  if (fixed) return { damage: Math.max(1, fixed.damage(att, def, rng)), miss: false, crit: false, eff: 1 };
  const power = name === 'low-kick' ? lowKickPower(data.pokemon[def.mon.species].weight_kg) : mv.power;
  const [a, d] = mv.damage_class === 'special' ? [battleStat(att, 'spa'), battleStat(def, 'spd')]
    : [battleStat(att, 'atk'), battleStat(def, 'def')];
  const n = hitCount(mv.effects, rng);
  let damage = 0;
  let crit = false;
  for (let k = 0; k < n; k++) {
    const c = rng() < CRIT_RATES[Math.min(mv.effects?.crit_rate ?? 0, CRIT_RATES.length - 1)];
    const base = Math.floor(Math.floor((Math.floor((2 * att.mon.level) / 5 + 2) * power * a) / d) / 50) + 2;
    const roll = (85 + Math.floor(rng() * 16)) / 100; // 85–100%
    const held = TYPE_ITEMS[att.mon.held] === mv.type ? TYPE_ITEM_MULT : 1; // item de tipo segurado
    const mult = stab(mv, data.pokemon[att.mon.species].types) * eff * (c ? CRIT_MULT : 1) * roll * held;
    damage += Math.max(1, Math.floor(base * mult));
    crit ||= c;
  }
  return { damage, miss: false, crit, eff, hits: n };
}

// --- status e efeitos dos golpes ---
//
// FALTA IMPLEMENTAR (golpes aprendidos por nível; o resto dos golpes já funciona):
// - Sem efeito nenhum (bloqueados na batalha):
//   barreiras/campo: reflect, light-screen, mist, safeguard, haze, sandstorm, rain-dance,
//     sunny-day, mud-sport, water-sport
//   proteção/defesa: protect, detect, endure, substitute
//   bloqueio/controle: disable, encore, imprison, torment, whirlwind, roar
//   copiar/transformar: transform, mimic, metronome, mirror-move, conversion, conversion-2,
//     psych-up, role-play, sleep-talk
//   outros status: nightmare, perish-song, yawn, ingrain, foresight, odor-sleuth, destiny-bond,
//     curse, belly-drum, focus-energy, mind-reader, lock-on, refresh, aromatherapy, camouflage
//   (liberados sem efeito, ver NO_EFFECT_MOVES: splash, teleport, mean-look, block, helping-hand,
//   follow-me, trick, recycle, spite, grudge, baton-pass, spikes)
//   dano por outra regra (sem `power`): counter, mirror-coat, flail, reversal, magnitude, spit-up,
//     endeavor
// - Causam dano, mas sem a parte especial (fica como golpe comum):
//   flinch (fazer o alvo perder a vez; sem turnos, não se aplica): bite, stomp, headbutt,
//     rolling-kick, bone-club, waterfall, sky-attack, hyper-fang, snore, twister, astonish, fake-out
//   carga/2 turnos (acertam na hora): solar-beam, sky-attack, dig, bounce, future-sight
//   recarga: hyper-beam · usuário desmaia: self-destruct, explosion
//   repetição/fúria: thrash, petal-dance, outrage (sem confundir o usuário), rollout, fury-cutter,
//     uproar, rage
//   outros: jump-kick e high-jump-kick (sem dano ao errar), false-swipe (pode derrubar),
//     pay-day (sem dinheiro), rapid-spin (não solta preso/Leech Seed), revenge, pursuit,
//     brick-break, knock-off, covet, gust/earthquake/sky-uppercut (acertar quem voa/cava)
//
// Status (mon.status = { id, turns?, n? }) fica no Pokémon, também fora da batalha, até o
// Centro Pokémon ou um item; andar pelo mapa não faz nada. O resto (estágios de atributo,
// confusão, preso, Leech Seed) vale só na batalha, em `b.vol` de cada lutador.
// A batalha é em tempo real: o "turno" de cada lado é cada vez que a carga de um golpe termina.

// sigla, nome, texto ao pegar e ao curar (game.status.<id>.*)
const STATUS = Object.fromEntries(['slp', 'psn', 'tox', 'brn', 'par', 'frz'].map((id) => [id, {
  label: t(`game.status.${id}.label`), name: t(`game.status.${id}.name`),
  got: t(`game.status.${id}.got`), cure: t(`game.status.${id}.cure`),
}]));
const AILMENT_STATUS = { sleep: 'slp', poison: 'psn', burn: 'brn', paralysis: 'par', freeze: 'frz' };
const BAD_POISON = ['toxic', 'poison-fang']; // envenenamento grave (dano crescente)
// tipos imunes a cada status (3ª geração: Elétrico ainda podia ser paralisado)
const STATUS_IMMUNE = { psn: ['poison', 'steel'], tox: ['poison', 'steel'], brn: ['fire'], frz: ['ice'] };
const PARALYSIS_SKIP = 0.25;         // chance de perder o golpe paralisado
const PARALYSIS_SPEED = 0.25;        // velocidade paralisado (carga mais lenta)
const BURN_ATTACK = 0.5;             // ataque físico queimado
const THAW_CHANCE = 0.2;             // chance de descongelar a cada golpe
const CONFUSION_SELF = 0.5;          // chance de bater em si mesmo confuso (golpe de poder 40, sem tipo)
const RESIDUAL = 1 / 8;              // veneno, queimadura e Leech Seed: fração do PS máximo por turno
const TRAP_RESIDUAL = 1 / 16;        // Wrap, Bind, Fire Spin, Clamp
const SLEEP_TURNS = [2, 5];          // sem duração no golpe (Sleep Powder, Spore…)
const CONFUSION_TURNS = [2, 5];
const REST_TURNS = 2;
const CRIT_RATES = [1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2]; // por estágio de crítico (Slash, Razor Leaf: +1)
const MULTI_HITS = [2, 2, 2, 3, 3, 3, 4, 5]; // 2–5 acertos: 37,5% / 37,5% / 12,5% / 12,5%
const STAGE_LABELS = Object.fromEntries(['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'].map((k) => [k, t(`game.stage.${k}`)]));
// o que cada remédio cura (a ordem de uso é a prioridade do jogador, cure_prefs)
const ALL_STATUS = ['slp', 'psn', 'tox', 'brn', 'par', 'frz'];
const STATUS_CURES = {
  'full-heal': ALL_STATUS, 'full-restore': ALL_STATUS, // o Full Restore enche o PS e também cura
  'cheri-berry': ['par'], 'chesto-berry': ['slp'], 'pecha-berry': ['psn', 'tox'], 'rawst-berry': ['brn'],
  'aspear-berry': ['frz'], 'lum-berry': ALL_STATUS,
};
const isBerry = (name) => BERRIES.some((b) => b.item === name);
const CATCH_STATUS_BONUS = { slp: 2, frz: 2, psn: 1.5, tox: 1.5, brn: 1.5, par: 1.5 };

const between = ([lo, hi], rng) => lo + Math.floor(rng() * (hi - lo + 1));
const newVol = () => ({ stages: {} });
const stage = (b, key) => b.vol?.stages[key] ?? 0;
const stageMult = (n) => (n >= 0 ? (2 + n) / 2 : 2 / (2 - n));
const accStageMult = (n) => (n >= 0 ? (3 + n) / 3 : 3 / (3 - n));
const hitCount = (fx, rng) => (!fx?.max_hits ? 1 : fx.min_hits === fx.max_hits ? fx.min_hits
  : MULTI_HITS[Math.floor(rng() * MULTI_HITS.length)]);
// atributo na batalha: estágios, paralisia (velocidade) e queimadura (ataque)
function battleStat(b, key) {
  const st = b.mon.status?.id;
  return b.stats[key] * stageMult(stage(b, key)) * (key === 'spe' && st === 'par' ? PARALYSIS_SPEED : 1)
    * (key === 'atk' && st === 'brn' ? BURN_ATTACK : 1);
}
// Toxic vira veneno comum ao sair da luta (trocar, capturar, batalha nova), como no jogo: o
// dano crescente não acumula de uma batalha para a outra
function calmPoison(mon) {
  if (mon.status?.id === 'tox') mon.status = { id: 'psn' };
}
// 1º remédio habilitado (na prioridade do jogador) que serve para o status e está na mochila
const cureFor = (status, bag, prefs) =>
  prefs.find((p) => p.on && bag[p.item] > 0 && STATUS_CURES[p.item]?.includes(status))?.item ?? null;

// "Paralisa", "30% paralisa", "Atq −1 no alvo", "Cura 50%"… (o que o golpe faz além do dano)
const AILMENT_LABELS = {
  paralysis: t('game.ailment.paralysis'), sleep: t('game.ailment.sleep'), poison: t('game.ailment.poison'),
  burn: t('game.ailment.burn'), freeze: t('game.ailment.freeze'), confusion: t('game.ailment.confusion'),
  trap: t('game.ailment.trap'), 'leech-seed': t('game.ailment.leech-seed'),
};
function effectLabel(mv) {
  const fx = mv.effects ?? {};
  const out = [];
  const chance = (c) => (c && c < 100 ? `${c}% ` : '');
  if (mv.name === 'rest') out.push(t('game.effect.rest'));
  if (AILMENT_LABELS[fx.ailment]) out.push(chance(fx.ailment_chance) + (BAD_POISON.includes(mv.name) ? t('game.ailment.badPoison') : AILMENT_LABELS[fx.ailment]));
  if (fx.stats) {
    const who = fx.self ? '' : t('game.effect.onTarget');
    out.push(chance(fx.stat_chance) + fx.stats.map(([k, n]) => `${STAGE_LABELS[k]} ${n > 0 ? '+' : '−'}${Math.abs(n)}`).join(', ') + who);
  }
  if (fx.drain > 0) out.push(t('game.effect.drain', { n: fx.drain }));
  if (fx.drain < 0) out.push(t('game.effect.recoil', { n: -fx.drain }));
  if (fx.healing) out.push(t('game.effect.heal', { n: fx.healing }));
  if (fx.max_hits) out.push(fx.min_hits === fx.max_hits ? `${fx.min_hits}×` : `${fx.min_hits}–${fx.max_hits}×`);
  if (fx.crit_rate) out.push(t('game.effect.highCrit'));
  const text = out.join(', ');
  return text && text[0].toUpperCase() + text.slice(1);
}
// golpe que faz algo mesmo sem dano (status, atributos, cura)
const hasEffect = (mv) => mv.name === 'rest' || !!AILMENT_LABELS[mv.effects?.ailment] || !!mv.effects?.stats || !!mv.effects?.healing;

// tenta pôr o status `id` no lutador (falha se já tem um ou se o tipo é imune)
function inflict(b, id, data, rng, fx = {}) {
  if (b.mon.status) return false;
  if ((STATUS_IMMUNE[id] ?? []).some((t) => data.pokemon[b.mon.species].types.includes(t))) return false;
  b.mon.status = id === 'slp' ? { id, turns: between(fx.min_turns ? [fx.min_turns, fx.max_turns] : SLEEP_TURNS, rng) }
    : id === 'tox' ? { id, n: 1 } : { id };
  return true;
}

// antes de usar o golpe da vez: sono, congelamento, paralisia e confusão podem fazer perder a
// vez. `{ skip, text, selfHit, cured }` (selfHit: dano em si mesmo, da confusão)
function beforeMove(b, data, rng = Math.random) {
  const st = b.mon.status;
  let cured = null;
  if (st?.id === 'slp') {
    if (--st.turns > 0) return { skip: true, text: t('game.skip.slp') };
    b.mon.status = null;
    cured = 'slp';
  } else if (st?.id === 'frz') {
    if (rng() >= THAW_CHANCE) return { skip: true, text: t('game.skip.frz') };
    b.mon.status = null;
    cured = 'frz';
  } else if (st?.id === 'par' && rng() < PARALYSIS_SKIP) return { skip: true, text: t('game.skip.par') };
  if (b.vol?.confused) {
    if (--b.vol.confused === 0) return { cured, unconfused: true };
    if (rng() < CONFUSION_SELF) {
      const base = Math.floor(Math.floor((Math.floor((2 * b.mon.level) / 5 + 2) * 40 * battleStat(b, 'atk')) / battleStat(b, 'def')) / 50) + 2;
      return { skip: true, cured, text: t('game.skip.confused'), selfHit: Math.max(1, base) };
    }
  }
  return { cured };
}

// depois da vez: veneno, queimadura, preso e Leech Seed tiram PS (`drain`: o que o Leech Seed
// devolve ao adversário)
function afterMove(b, maxHp) {
  const out = [];
  const st = b.mon.status;
  if (st?.id === 'psn' || st?.id === 'brn') out.push({ damage: Math.max(1, Math.floor(maxHp * RESIDUAL)), why: st.id });
  if (st?.id === 'tox') out.push({ damage: Math.max(1, Math.floor((maxHp * st.n++) / 16)), why: 'tox' });
  if (b.vol?.trap) {
    b.vol.trap--;
    out.push({ damage: Math.max(1, Math.floor(maxHp * TRAP_RESIDUAL)), why: 'trap' });
  }
  if (b.vol?.seeded) out.push({ damage: Math.max(1, Math.floor(maxHp * RESIDUAL)), why: 'seed', drain: true });
  return out;
}

// efeitos do golpe que acertou (`hit`): status, confusão, preso, Leech Seed, atributos, dreno,
// recuo e cura. Muda o status e os estágios na hora; PS (heal/recoil) fica para a batalha.
// Devolve o que aconteceu, para a tela: { status, confused, trapped, seeded, stages, heal, recoil, failed }
// `hp`: PS atuais { att, def } (o alvo derrubado não recebe status nem perde atributos; Rest
// com o PS cheio falha)
function applyEffects(att, def, name, hit, data, maxHpAtt, hp, rng = Math.random) {
  const mv = data.moves[name];
  const fx = mv.effects ?? {};
  const out = { stages: [] };
  if (hit.miss || hit.eff === 0) return out;
  if (name === 'rest') {
    if (hp.att >= maxHpAtt) return { ...out, failed: true };
    att.mon.status = { id: 'slp', turns: REST_TURNS + 1 };
    out.heal = maxHpAtt;
    out.rest = true;
    return out;
  }
  const roll = (c) => !c || rng() * 100 < c;
  const targetTypes = data.pokemon[def.mon.species].types;
  const targetUp = hp.def > 0;
  if (fx.ailment && targetUp && roll(fx.ailment_chance) && (hit.damage > 0 || !isDamaging(mv))) {
    const id = BAD_POISON.includes(name) ? 'tox' : AILMENT_STATUS[fx.ailment];
    if (id) {
      if (inflict(def, id, data, rng, fx)) out.status = id;
      else if (!isDamaging(mv)) out.failed = true;
    } else if (fx.ailment === 'confusion') {
      if (!def.vol.confused) out.confused = !!(def.vol.confused = between(fx.min_turns ? [fx.min_turns, fx.max_turns] : CONFUSION_TURNS, rng) + 1);
      else if (!isDamaging(mv)) out.failed = true;
    } else if (fx.ailment === 'trap') {
      if (!def.vol.trap) out.trapped = !!(def.vol.trap = between([fx.min_turns ?? 2, fx.max_turns ?? 5], rng));
    } else if (fx.ailment === 'leech-seed') {
      if (!def.vol.seeded && !targetTypes.includes('grass')) out.seeded = def.vol.seeded = true;
      else out.failed = true;
    }
  }
  if (fx.stats && (fx.self || targetUp) && roll(fx.stat_chance)) {
    const who = fx.self ? att : def;
    for (const [key, n] of fx.stats) {
      const before = stage(who, key);
      const after = Math.max(-6, Math.min(6, before + n));
      if (after === before) continue;
      who.vol.stages[key] = after;
      out.stages.push({ self: fx.self, key, change: after - before });
    }
    if (!out.stages.length && !isDamaging(mv)) out.failed = true;
  }
  if (fx.drain > 0 && hit.damage > 0) out.heal = Math.max(1, Math.floor((hit.damage * fx.drain) / 100));
  if (fx.drain < 0 && hit.damage > 0) out.recoil = Math.max(1, Math.floor((hit.damage * -fx.drain) / 100));
  if (fx.healing) out.heal = Math.floor((maxHpAtt * fx.healing) / 100);
  return out;
}

// --- selvagens ---

const RODS = { old_rod: 'old-rod', good_rod: 'good-rod', super_rod: 'super-rod' }; // método → vara
// o método não é de pesca, ou é e a mochila tem a vara dele
const hasRodFor = (method, bag) => !RODS[method] || (bag[RODS[method]] ?? 0) > 0;

// todas as áreas e métodos da seção; peso = média da chance nas três versões. O array
// `special` (presentes, trocas, encontros fixos) fica de fora: lendários vêm de LEGENDARY_HOMES
// e outros raros, de RARE_WILDS.
// Com `bag`, os métodos de pesca só entram se a mochila tiver a vara deles
function wildTable(sec, encounters, bag = null) {
  const rows = [];
  for (const area of encounters[sec]?.areas ?? []) {
    for (const [method, mons] of Object.entries(area.methods)) {
      if (bag && !hasRodFor(method, bag)) continue;
      for (const m of mons) {
        const weight = VERSIONS.reduce((s, v) => s + (m.chance[v] ?? 0), 0) / VERSIONS.length;
        if (weight > 0) rows.push({ id: m.id, min: m.min, max: m.max, weight });
      }
    }
  }
  return rows;
}

// `bag`: sem a vara, nada da pesca dela (ver wildTable)
// `maxLevel`: nível do treinador. Só vêm entradas que começam até ele, no
// máximo nesse nível; se nenhuma couber, a de menor nível, no mínimo dela. Lendários: fora disso
// chance de shiny da espécie para o jogador (sobe se ela é a da chain atual)
const shinyChanceFor = (id, chain = null) =>
  SHINY_CHANCE * (1 + (chain?.species === id ? Math.min(chain.n, SHINY_CHAIN_MAX) * SHINY_CHAIN_STEP : 0));
// depois de uma captura: soma na chain da espécie (shiny também) ou começa outra (espécie diferente)
const nextChain = (chain, mon) => (chain?.species === mon.species ? { species: mon.species, n: chain.n + 1 } : { species: mon.species, n: 1 });

// `chain`: a sequência de capturas do jogador (player.chain), que aumenta o shiny da espécie dela
function rollWild(sec, data, rng = Math.random, maxLevel = Infinity, bag = null, chain = null) {
  const all = wildTable(sec, data.encounters, bag);
  if (!all.length) return null;
  const lowest = Math.min(...all.map((x) => x.min));
  const fits = all.filter((x) => x.min <= maxLevel);
  const rows = fits.length ? fits : all.filter((x) => x.min === lowest);
  const home = Object.keys(LEGENDARY_HOMES).find((id) => LEGENDARY_HOMES[id] === sec);
  const rare = RARE_WILDS.find((r) => r.secs.includes(sec));
  let id = null;
  let level;
  if (home && rng() < LEGENDARY_CHANCE) id = Number(home);
  else if (rare && rng() < rare.chance) [id, level] = [rare.id, rare.level];
  else if (rng() < MEW_CHANCE) id = MEW_ID;
  level ??= LEGENDARY_LEVELS[id];
  if (!id) {
    let r = rng() * rows.reduce((s, x) => s + x.weight, 0);
    const row = rows.find((x) => (r -= x.weight) < 0) ?? rows[rows.length - 1];
    id = row.id;
    const top = Math.max(row.min, Math.min(row.max, maxLevel));
    level = row.min + Math.floor(rng() * (top - row.min + 1));
  }
  return createPokemon(data.pokemon[id], Math.min(level, MAX_LEVEL), data, rng, { shinyChance: shinyChanceFor(id, chain) });
}

// --- captura e Pokédex ---

// chance da 3ª geração com o HP no mínimo (o capturável já foi derrotado), × CATCH_RATE_MULT
function catchChance(species, ball, maxHp, status = null) {
  const bonus = BALL_BONUS[ball] ?? 1;
  if (bonus === Infinity) return 1;
  const st = CATCH_STATUS_BONUS[status?.id] ?? 1; // dormindo/congelado ×2; envenenado/queimado/paralisado ×1,5
  return Math.min(1, (species.capture_rate * bonus * CATCH_RATE_MULT * st * (3 * maxHp - 2)) / (3 * maxHp) / 255);
}

// 1º item habilitado da lista de prioridade que o jogador tem na mochila (ou null)
const firstUsable = (prefs, bag) => prefs.find((p) => p.on && bag[p.item] > 0)?.item ?? null;
// "novo" para a captura automática: espécie fora da Pokédex ou shiny que ainda não tem
const isNewCatch = (mon, dex) => !dex.caught.includes(mon.species) || (mon.shiny && !dex.shiny.includes(mon.species));

// presentes da seção que o jogador ainda não ganhou (o inicial dele não vem de novo)
const giftsAt = (sec, player) =>
  GIFTS.filter((g) => g.sec === sec && g.id !== player.starter && !player.gifts.includes(g.id));

// trocas da seção ainda não feitas
const tradesAt = (sec, player) => TRADES.filter((t) => t.sec === sec && !player.trades.includes(t.id));

function markCaught(dex, mon) {
  if (!dex.caught.includes(mon.species)) dex.caught.push(mon.species);
  if (mon.shiny && !dex.shiny.includes(mon.species)) dex.shiny.push(mon.species);
}

// HP atual fica em mon.hp; sem o campo = cheio
const isAlive = (mon) => (mon.hp ?? 1) > 0;
const healParty = (party) => party.forEach((m) => { delete m.hp; delete m.status; });

// --- XP e nível ---

const expYield = (species, level) => Math.floor((species.base_exp * level) / 7);

// tabela[n − 1] = XP total para estar no nível n
function levelForExp(table, exp, maxLevel) {
  let level = 1;
  while (level < maxLevel && level < table.length && exp >= table[level]) level++;
  return level;
}

const trainerLevel = (exp, growth) => levelForExp(growth[PLAYER_GROWTH], exp ?? 0, PLAYER_MAX_LEVEL);
// XP do treinador depois de ganhar `amount` numa área de limite `cap`: como os Pokémon, não passa
// do nível máximo da área (fica logo abaixo do próximo); quem já estava acima não perde nada
function trainerExpAfter(exp, amount, growth, cap = MAX_LEVEL) {
  return Math.max(exp, Math.min(exp + amount, expCeiling(growth[PLAYER_GROWTH], cap, PLAYER_MAX_LEVEL)));
}

// com menos de 4 golpes, aprende; com 4, um golpe de dano novo troca o mais fraco se for mais forte
function learnMove(mon, name, data) {
  if (mon.moves.some((m) => m.name === name)) return false;
  const mv = data.moves[name];
  const entry = { name, pp: mv.pp, on: true };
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
// XP máxima com o limite de nível `cap`: logo abaixo do próximo nível (ou a do nível máximo)
function expCeiling(table, cap, maxLevel) {
  const max = Math.min(maxLevel, table.length);
  const top = Math.min(max, cap);
  return top < max ? table[top] - 1 : table[top - 1];
}
// chegou no limite da área (ou no nível máximo) com a XP cheia: não ganha mais nada ali
const monCapped = (mon, data, cap) => mon.exp >= expCeiling(data.growth[data.pokemon[mon.species].growth_rate], cap, MAX_LEVEL);
const trainerCapped = (exp, growth, cap) => (exp ?? 0) >= expCeiling(growth[PLAYER_GROWTH], cap, PLAYER_MAX_LEVEL);

function gainExp(mon, amount, data, trainerLv = 1, cap = MAX_LEVEL) {
  const sp = data.pokemon[mon.species];
  const table = data.growth[sp.growth_rate];
  const top = Math.min(MAX_LEVEL, cap, table.length);
  const ceiling = expCeiling(table, cap, MAX_LEVEL);
  mon.exp = Math.max(mon.exp, Math.min(mon.exp + amount, ceiling));
  const levels = [];
  const learned = [];
  while (mon.level < top && mon.exp >= table[mon.level]) {
    const before = statsOf(mon, data, trainerLv).hp;
    mon.level++;
    if (mon.hp) mon.hp += statsOf(mon, data, trainerLv).hp - before; // desmaiado (0) continua desmaiado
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

// --- itens usados pela mochila num Pokémon do time ---

// o item serve para algo neste Pokémon agora? (quem não pode fica desabilitado na escolha)
function canUseItem(name, mon, data, bag, trainerLv = 1) {
  const max = statsOf(mon, data, trainerLv).hp;
  // Poção e fruta de PS: falta PS (o Full Restore serve também só para o status)
  if (POTIONS[name]) return isAlive(mon) && ((mon.hp ?? max) < max || (!!mon.status && !!STATUS_CURES[name]?.includes(mon.status.id)));
  if (REVIVES[name]) return !isAlive(mon);
  if (STATUS_CURES[name]) return isAlive(mon) && !!mon.status && STATUS_CURES[name].includes(mon.status.id);
  if (name === RARE_CANDY) return mon.level < MAX_LEVEL;
  if (VITAMINS[name]) {
    const evs = mon.evs ?? {};
    const total = STAT_KEYS.reduce((s, k) => s + (evs[k] ?? 0), 0);
    return (evs[VITAMINS[name]] ?? 0) < VITAMIN_EV_CAP && total < EV_TOTAL_MAX;
  }
  return evolutionOptions(mon, data.pokemon[mon.species], bag).some((o) => o.item === name);
}

// usa o item (gasta 1) e devolve o que aconteceu: { healed } | { revived } | { cured } |
// { evolved: [espécies] } | { levels, learned, evolved } (Rare Candy, que pode evoluir junto)
function useItem(name, mon, data, bag, trainerLv = 1) {
  if (!bag[name] || !canUseItem(name, mon, data, bag, trainerLv)) return null;
  const max = statsOf(mon, data, trainerLv).hp;
  if (POTIONS[name]) {
    const before = mon.hp ?? max;
    mon.hp = Math.min(max, before + POTIONS[name]);
    const cured = STATUS_CURES[name]?.includes(mon.status?.id) ? mon.status.id : null;
    if (cured) delete mon.status;
    bag[name]--;
    return { healed: mon.hp - before, cured };
  }
  if (REVIVES[name]) {
    mon.hp = Math.max(1, Math.floor(max * REVIVES[name]));
    delete mon.status;
    bag[name]--;
    return { revived: mon.hp };
  }
  if (STATUS_CURES[name]) {
    const cured = mon.status.id;
    delete mon.status;
    bag[name]--;
    return { cured };
  }
  if (name === RARE_CANDY) {
    // XP no começo do próximo nível; sobe como numa batalha (golpes novos e evolução por nível)
    const table = data.growth[data.pokemon[mon.species].growth_rate];
    mon.exp = Math.max(mon.exp, table[mon.level]);
    const { levels, learned } = gainExp(mon, 0, data, trainerLv);
    bag[name]--;
    return { levels, learned, evolved: autoEvolve(mon, data, trainerLv) };
  }
  if (VITAMINS[name]) {
    const stat = VITAMINS[name];
    mon.evs = { ...mon.evs };
    const total = STAT_KEYS.reduce((s, k) => s + (mon.evs[k] ?? 0), 0);
    mon.evs[stat] = (mon.evs[stat] ?? 0) + Math.min(VITAMIN_EVS, VITAMIN_EV_CAP - (mon.evs[stat] ?? 0), EV_TOTAL_MAX - total);
    if (stat === 'hp' && mon.hp) mon.hp += statsOf(mon, data, trainerLv).hp - max; // o PS novo entra cheio (desmaiado continua desmaiado)
    bag[name]--;
    return { stat };
  }
  const opt = evolutionOptions(mon, data.pokemon[mon.species], bag).find((o) => o.item === name);
  evolve(mon, opt, data, bag, trainerLv);
  return { evolved: [opt.id] };
}

// dá o item para o Pokémon segurar; o que ele segurava volta para a mochila (devolve qual era)
// (sem lugar na mochila para o antigo, que já está no máximo: não troca, devolve { full })
function holdItem(mon, name, bag, data) {
  if (!bag[name] || mon.held === name) return null;
  const old = mon.held ?? null;
  if (old && !addItem(bag, old, 1, data)) return { full: old };
  bag[name]--;
  mon.held = name;
  return { old };
}
// tira o item que o Pokémon segura e põe na mochila (devolve qual era, ou null)
// (mochila já no máximo dele: o item fica com o Pokémon e devolve null)
function takeItem(mon, bag, data) {
  const old = mon.held;
  if (!old || !addItem(bag, old, 1, data)) return null;
  delete mon.held;
  return old;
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
// item-chave (as varas): compra única, nunca se gasta
const isKeyItem = (item) => item.pocket === 'key_items';
// tesouros (categoria loot) ficam num bolso próprio da mochila: são o que dá pra vender
const pocketOf = (item) => (item.category === 'loot' ? 'treasures' : item.pocket);

// sorteio de um drop (tesouro, fruta) por um selvagem derrotado: `chance` de vir algo e, se vier,
// um item por peso entre os liberados pelo nível (ou null)
function rollDrop(table, chance, level, rng = Math.random) {
  if (rng() >= chance) return null;
  const open = table.filter((t) => level >= t.min);
  let r = rng() * open.reduce((s, t) => s + t.weight, 0);
  return (open.find((t) => (r -= t.weight) < 0) ?? open[open.length - 1]).item;
}
const rollTreasure = (level, rng) => rollDrop(TREASURES, TREASURE_CHANCE, level, rng);
const rollBerry = (level, rng) => rollDrop(BERRIES, BERRY_CHANCE, level, rng);

// põe `n` do item na mochila, sem passar do máximo (item-chave: 1); devolve quanto entrou
function addItem(bag, name, n, data) {
  const max = isKeyItem(data.items[name]) ? 1 : ITEM_MAX;
  const add = Math.max(0, Math.min(n, max - (bag[name] ?? 0)));
  bag[name] = (bag[name] ?? 0) + add;
  return add;
}

// --- progressão: áreas liberadas, ginásios e Liga ---

// cidade cujo nível do treinador libera a seção (a própria, se for cidade)
const townOf = (sec) => OPENS_WITH[sec] ?? sec;
const townLevel = (sec) => TOWN_LEVELS[townOf(sec)] ?? 0;
const badgeFor = (sec) => Number(Object.keys(BADGE_GATES).find((n) => BADGE_GATES[n].includes(sec)) ?? 0);
const hasBadgeFor = (sec, player) => !badgeFor(sec) || player.badges.includes(badgeFor(sec));

function isUnlocked(sec, player, growth) {
  if (POSTGAME.includes(sec)) return !!player.champion;
  return trainerLevel(player.trainer_exp, growth) >= townLevel(sec) && hasBadgeFor(sec, player);
}

// líder dono da insígnia nº `order`
const gymLeader = (order, leaders) =>
  Object.values(leaders).flat().find((l) => l.role === 'gym' && l.order === order);

// o que falta para liberar a seção, em texto
function lockReason(sec, player, data) {
  if (POSTGAME.includes(sec)) return t('game.lock.champion');
  const out = [];
  const lv = trainerLevel(player.trainer_exp, data.growth);
  if (lv < townLevel(sec)) out.push(t('game.lock.level', { n: townLevel(sec) }));
  if (!hasBadgeFor(sec, player)) out.push(t('game.lock.beat', { name: gymLeader(badgeFor(sec), data.leaders).name }));
  const text = out.join(t('game.lock.and'));
  return text && text[0].toUpperCase() + text.slice(1);
}

// líder do ginásio desta seção que dá pra desafiar agora (insígnia anterior, sem a dele)
function gymChallenge(sec, player, leaders) {
  const l = (leaders[sec] || []).find((x) => x.role === 'gym');
  if (!l || player.badges.includes(l.order)) return null;
  return l.order === 1 || player.badges.includes(l.order - 1) ? l : null;
}

const leagueOpen = (sec, player, leaders, growth) =>
  (leaders[sec] || []).some((l) => l.role === 'elite_four') && player.badges.length >= 8 &&
  trainerLevel(player.trainer_exp, growth) >= LEAGUE_LEVEL;
