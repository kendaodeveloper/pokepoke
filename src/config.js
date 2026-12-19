// --- configuração do jogo: os números e tabelas de equilíbrio ----------------------------
// Carregado antes do game.js (depois dos dicionários i18n). Para balancear o jogo (drops, preços,
// níveis, chances, tempos), mexa só aqui; as regras que usam estes valores ficam no game.js,
// battle.js e app.js.

// --- progressão: níveis, cidades, insígnias e Liga -----------------------------------------

const MAX_LEVEL = 100;
const PLAYER_MAX_LEVEL = 100;
const PLAYER_GROWTH = 'medium';      // curva de XP do treinador (a medium-fast dos jogos)
const PLAYER_STAT_BONUS = 0.002;     // +0,2% nos atributos do time por nível do treinador (Nv. 100: ~+20%)
// nível do treinador para chegar a cada cidade (fora daqui, sem exigência)
const TOWN_LEVELS = {
  MAPSEC_VIRIDIAN_CITY: 5, MAPSEC_PEWTER_CITY: 10, MAPSEC_CERULEAN_CITY: 16,
  MAPSEC_VERMILION_CITY: 22, MAPSEC_LAVENDER_TOWN: 26, MAPSEC_CELADON_CITY: 28,
  MAPSEC_FUCHSIA_CITY: 34, MAPSEC_SAFFRON_CITY: 40, MAPSEC_CINNABAR_ISLAND: 44,
  MAPSEC_INDIGO_PLATEAU: 50,
};
const LEAGUE_LEVEL = 55;             // nível do treinador (e as 8 insígnias) para a Elite 4
const REMATCH_LEVEL_BONUS = 12;      // revanche da Liga (depois do título): os mesmos times, +12 níveis e todos shiny
// segredo, depois de vencer a revanche da Liga: a silhueta do Red nas montanhas do canto de cima à
// esquerda do mapa (SECRET_CELL). O jogador voa até lá e batalha com ele: nome "?", o time dele no
// nível máximo e todo shiny, numa caverna (como o Mt. Silver)
const SECRET_CELL = [1, 0];
const SECRET_SEC = 'MAPSEC_INDIGO_PLATEAU'; // seção da batalha (música e limite de nível)
const SECRET_TRAINER = 'red';
const SECRET_TEAM = [25, 131, 143, 3, 6, 9]; // Pikachu, Lapras, Snorlax, Venusaur, Charizard, Blastoise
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
// MOs que o lugar exige na mochila (como no FRLG; não precisa ensinar). Corte (a árvore da Rota 9):
// tudo a partir da 3ª insígnia; Surfar: o mar, Cinnabar, a Usina, a Rota 23 e o que vem depois dela,
// a Cerulean Cave; Força: as pedras da Victory Road (e o Platô depois dela) e de Seafoam
const HM_FROM_BADGE = { hm01: 3 };
const HM_GATES = {
  hm03: ['MAPSEC_ROUTE_19', 'MAPSEC_ROUTE_20', 'MAPSEC_ROUTE_21', 'MAPSEC_SEAFOAM_ISLANDS', 'MAPSEC_CINNABAR_ISLAND',
    'MAPSEC_POKEMON_MANSION', 'MAPSEC_POWER_PLANT', 'MAPSEC_ROUTE_23', 'MAPSEC_KANTO_VICTORY_ROAD', 'MAPSEC_INDIGO_PLATEAU',
    'MAPSEC_CERULEAN_CAVE'],
  hm04: ['MAPSEC_KANTO_VICTORY_ROAD', 'MAPSEC_INDIGO_PLATEAU', 'MAPSEC_SEAFOAM_ISLANDS'],
};
// cavernas escuras: sem a MO05 Flash na mochila, os golpes do time acertam menos
const DARK_CAVES = ['MAPSEC_ROCK_TUNNEL'];
const DARK_ACCURACY = 0.8;           // precisão × isto no escuro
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
const BADGE_COUNT = 8;

// --- começo do jogo e rival ----------------------------------------------------------------

const STARTERS = [1, 4, 7, 25];
const STARTER_LEVEL = 5;
const STARTING_BAG = { 'poke-ball': 25, potion: 10, 'full-heal': 5, revive: 3 };
const STARTING_MONEY = 3000;
// o rival escolhe o inicial com vantagem sobre o do jogador (Pikachu: fica com o Squirtle)
const RIVAL_STARTER = { 1: 4, 4: 7, 7: 1, 25: 7 };
// o rival (Campeão da Liga): personagem bonzinho enfrenta o Blue; maldoso (a Equipe Rocket),
// o Red. Quem joga com o próprio Blue também enfrenta o Red (não luta contra si mesmo)
const EVIL_TRAINERS = ['leader_giovanni', 'rocket_grunt_f', 'rocket_grunt_m'];
const RED_RIVAL_FOR = [...EVIL_TRAINERS, 'rival_late'];

// --- time e PC -----------------------------------------------------------------------------

const PARTY_SIZE = 6;
const PC_MAX = 3000;                 // vagas do PC: com o time e o PC cheios, nada mais entra (~500 caracteres por
                                     // Pokémon no save: mais que isso arrisca estourar a cota do localStorage)

// --- batalha -------------------------------------------------------------------------------

const EXP_SHARE = 0.5;               // fração da XP para o resto do time não desmaiado
const WIPE_MONEY_LOSS = 0.05;        // fração do dinheiro perdida quando o time todo desmaia (0 = nada)
const TRAINER_EXP_MULT = 1.5;        // XP contra treinadores (líderes, Elite 4)
const PRIZE_PER_LEVEL = 100;         // prêmio = nível do último Pokémon do treinador × isto
const CHAMPION_PRIZE_PER_LEVEL = 200;
const PAY_DAY_PER_LEVEL = 5;         // Pay Day do jogador: ₽ = nível de quem usa × isto, na hora
const PICKUP_CHANCE = 0.1;           // Pickup: chance de cada Pokémon do time com ela achar um item a cada selvagem derrotado
// Pickup: [nível mínimo de quem achou, item]; sorteia entre os PICKUP_WINDOW últimos que o nível já alcança
// (como no Emerald, a lista anda com o nível). Só o Meowth tem Pickup, e ele evolui no 28: vai até o 27
const PICKUP_ITEMS = [[1, 'potion'], [1, 'poke-ball'], [5, 'full-heal'], [10, 'super-potion'], [10, 'great-ball'],
  [15, 'revive'], [20, 'ultra-ball'], [20, 'hyper-potion'], [22, 'nugget'], [25, 'full-restore'], [27, 'rare-candy'], [27, 'protein']];
const PICKUP_WINDOW = 6;
const COOLDOWN_PER_PP = 48;          // recarga do golpe em s = COOLDOWN_PER_PP / pp (o multiplicador geral do tempo dos golpes)
const SPEED_COOLDOWN = 200;          // recarga ÷ (1 + spe / SPEED_COOLDOWN)
const WILD_COOLDOWN_MULT = 1.5;      // selvagens atacam mais devagar (líderes e Elite 4, não)
const HEAL_ON_DEFEAT = 0;            // fração do HP máximo que quem derrota um selvagem recupera (0 = desligado; era 0.05)
const STRUGGLE_RECOIL = 0.25;        // Struggle tira 25% do HP máximo de quem usa
const CRIT_CHANCE = 1 / 16;
const CRIT_MULT = 1.5;
const CRIT_RATES = [1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2]; // por estágio de crítico (Slash, Razor Leaf: +1)
const MULTI_HITS = [2, 2, 2, 3, 3, 3, 4, 5]; // 2–5 acertos: 37,5% / 37,5% / 12,5% / 12,5%
const OHKO_BASE_ACCURACY = 30;
const OHKO_CHARGE_MULT = 1.25;
const CHARGE_MOVE_MULT = 2;          // golpes de 2 turnos (Fly, Dig, Solar Beam…): a carga leva este × mais (Solar Beam no sol, não)
// cura automática: o item carrega antes de ser usado (como um golpe), em s: de ITEM_CHARGE_START no
// Nv. 1 de treinador até ITEM_CHARGE_END no Nv. máximo, em linha reta (Nv. 50: ~7,5 s)
const ITEM_CHARGE_START = 10;
const ITEM_CHARGE_END = 5;
// troca no time: depois que entra outro Pokémon (troca do jogador ou Roar do adversário; desmaio não), o
// jogador espera para trocar de novo, em s: de SWAP_DELAY_START no Nv. 1 de treinador até
// SWAP_DELAY_END no Nv. máximo, em linha reta (Nv. 50: ~12,5 s)
const SWAP_DELAY_START = 15;
const SWAP_DELAY_END = 10;
// sair da batalha de selvagens: o botão do Mapa libera depois de LEAVE_DELAY_START s no Nv. 1 de
// treinador até LEAVE_DELAY_END no Nv. máximo, em linha reta; os outros botões do menu ficam
// bloqueados a batalha toda (ginásio e Liga: o Mapa também, até acabar)
const LEAVE_DELAY_START = 30;
const LEAVE_DELAY_END = 15;
// Arena Trap: onde os selvagens a têm (Diglett e Dugtrio), sair demora este × mais
const ARENA_TRAP_SECS = ['MAPSEC_DIGLETTS_CAVE'];
const ARENA_TRAP_MULT = 2;
const RUN_AWAY_MULT = 0.5;           // Run Away: com ele na frente do time, sair demora metade
const PRESSURE_MULT = 1.25;          // Pressure: quem enfrenta carrega os golpes 25% mais devagar
const LEAD_LEVEL_SHIFT = 3;          // Illuminate / Stench de quem luta: selvagens 1 a 3 níveis acima / abaixo
const AUTO_HEAL_AT = 0.5;            // padrão da cura automática (HP abaixo de 50%); o jogador muda na batalha
const AUTO_CATCH_DELAY = 0.5;        // s antes de cada bola da captura automática (÷ velocidade da batalha)
const AUTO_CATCH_LEVEL = 25;         // captura automática: liberada a partir deste nível de treinador
// velocidade da batalha (tudo: cargas dos golpes dos dois lados, status, captura automática) e o
// nível de treinador que libera cada uma
const BATTLE_SPEEDS = [{ x: 1, level: 1 }, { x: 2, level: 50 }, { x: 3, level: 75 }];
const MAX_GRAYS = 5;
// bola dos Pokémon que não foram capturados (inicial, presentes, trocas, comprados): a Poké Ball, como nos jogos
const GIVEN_BALL = 'poke-ball';
const BATTLE_LOG_SIZE = 100;        // acontecimentos guardados no log lateral da batalha
const QUEUE_SIZE = 4; // selvagem ativo + 3 esperando
const INTRO_MS = 3000; // apresentação de cada treinador (ginásio, Elite 4, Campeão) antes da luta

// --- status --------------------------------------------------------------------------------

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
// golpes de efeito especial (os "turnos" são as vezes de quem usou; o clima conta as dos dois lados)
const SCREEN_TURNS = 5;              // Reflect / Light Screen: metade do dano físico / especial
const SAFEGUARD_TURNS = 5;           // Safeguard: sem status nem confusão vindos do adversário
const MIST_TURNS = 5;                // Mist: o adversário não baixa os atributos
const TAUNT_TURNS = 3;               // Taunt: o alvo só usa golpes de dano
const DISABLE_TURNS = 4;             // Disable: o último golpe do alvo fica travado
const ENCORE_TURNS = 3;              // Encore: o alvo repete o último golpe
const WEATHER_TURNS = 10;            // Sunny Day, Rain Dance, Hail, Sandstorm
const WEATHER_BOOST = 1.5;           // sol: Fogo ×1,5 e Água ×0,5; chuva: o contrário
const WEATHER_NERF = 0.5;
const UPROAR_TURNS = 6;              // Uproar: vezes (dos dois lados) em que ninguém dorme
const WEATHER_RESIDUAL = 1 / 16;     // Hail (menos Gelo) e Sandstorm (menos Pedra/Terrestre/Aço) por vez
const INGRAIN_HEAL = 1 / 16;         // Ingrain: cura por vez
const CURSE_RESIDUAL = 1 / 4;        // Curse de Fantasma e Nightmare: dano por vez
const ATTRACT_SKIP = 0.5;            // Attract: chance de perder a vez
const RETURN_POWER = 102;            // Return / Frustration: sem amizade no jogo, o poder máximo
const LEARN_RULE_POWER = 80;         // ao aprender golpe: poder com que contam os de dano sem poder fixo (Seismic Toss, Low Kick…)
// Magnitude: [poder, chance %]
const MAGNITUDES = [[10, 5], [30, 10], [50, 20], [70, 30], [90, 20], [110, 10], [150, 5]];

// --- captura, shiny e raros ----------------------------------------------------------------

const CATCH_RATE_MULT = 0.40;        // deixa a captura mais difícil (1 = fórmula do jogo; Master Ball sempre pega)
const BALL_BONUS = { 'poke-ball': 1, 'great-ball': 1.5, 'safari-ball': 1.75, 'ultra-ball': 2, 'master-ball': Infinity };
const CATCH_STATUS_BONUS = { slp: 2, frz: 2, psn: 1.5, tox: 1.5, brn: 1.5, par: 1.5 };
const SHINY_CHANCE = 1 / 1024;       // por selvagem e para o inicial (no jogo é 1/8192)
// chain: capturas seguidas da mesma espécie (player.chain = { species, n }) aumentam a chance de
// shiny dela: ~+18,5% por captura, até 1 em 100 com 50 seguidas. Capturar outra espécie começa outra
// chain; capturar o shiny dela conta como mais uma (não zera)
const SHINY_CHAIN_STEP = (1024 / 100 - 1) / 50; // ≈ 0,185: com 50 seguidas, 1 em 100
const SHINY_CHAIN_MAX = 50;
// a chain também melhora os IVs (e o CP) dos selvagens da espécie: a cada 10 seguidas, cada IV é
// sorteado mais uma vez e fica o maior (2 sorteios com 10, até 6 com 50); ver ivRollsFor
const IV_CHAIN_STEP = 10;
// e a espécie da chain aparece um pouco mais: o peso dela na tabela de selvagens sobe 1% a cada
// captura, até +50% com 50 seguidas (ver rollWild)
const CHAIN_ENCOUNTER_STEP = 0.01;
const SHINY_STAT_MULT = 3;           // base stats × 3
const LEGENDARY_CHANCE = 0.005;      // por selvagem, só na seção do lendário
const MEW_CHANCE = 0.0005;           // por selvagem, em qualquer seção com selvagens
const MEW_ID = 151;
const LEGENDARY_HOMES = {            // seção onde cada lendário aparece
  144: 'MAPSEC_SEAFOAM_ISLANDS', 145: 'MAPSEC_POWER_PLANT',
  146: 'MAPSEC_KANTO_VICTORY_ROAD', 150: 'MAPSEC_CERULEAN_CAVE',
};
const LEGENDARY_LEVELS = { 144: 50, 145: 50, 146: 50, 150: 70, 151: 30 };
// selvagens raros fora da tabela da seção: chance por selvagem e nível fixo
const RARE_WILDS = [
  { id: 143, secs: ['MAPSEC_ROUTE_12', 'MAPSEC_ROUTE_16'], chance: 0.01, level: 30 }, // Snorlax
  // Eevee: além do presente de Celadon, raro nas rotas vizinhas (dá pra ter as 3 evoluções)
  { id: 133, secs: ['MAPSEC_ROUTE_7', 'MAPSEC_ROUTE_8'], chance: 0.01, level: 25 },
];

// --- presentes e trocas --------------------------------------------------------------------

// item-chave que vem junto com a insígnia nº (no FRLG, o ajudante do Oak entrega os tênis depois do Brock)
const BADGE_ITEMS = { 1: 'running-shoes' };
// a Bicicleta sai de graça depois desta insígnia, a do ginásio de Vermilion (no jogo, o vale do
// Fã-Clube de Vermilion troca por ela na loja de Cerulean)
const BIKE_VOUCHER_BADGE = 3;
const BIKE_VOUCHER_PRICE = 0;

// presentes do jogo: ganhos ao chegar no lugar pela 1ª vez. Os iniciais não escolhidos
// vêm como no Yellow; Hitmonlee e Hitmonchan, e os três fósseis, todos (no jogo, um só)
const GIFTS = [
  { sec: 'MAPSEC_CERULEAN_CITY', id: 1, level: 10 },
  { sec: 'MAPSEC_ROUTE_24', id: 4, level: 10 },
  { sec: 'MAPSEC_VERMILION_CITY', id: 7, level: 10 },
  { sec: 'MAPSEC_ROUTE_4', id: 129, level: 5 },          // Magikarp (no jogo, o vendedor do Centro da Rota 4: ₽ 500)
  { sec: 'MAPSEC_CELADON_CITY', id: 133, level: 25 },    // Eevee
  { sec: 'MAPSEC_SAFFRON_CITY', id: 131, level: 15 },    // Lapras (Silph Co.)
  { sec: 'MAPSEC_SAFFRON_CITY', id: 106, level: 30 },    // Hitmonlee (Dojo)
  { sec: 'MAPSEC_SAFFRON_CITY', id: 107, level: 30 },    // Hitmonchan (Dojo)
  { sec: 'MAPSEC_CINNABAR_ISLAND', id: 138, level: 30 }, // fósseis, revividos no laboratório
  { sec: 'MAPSEC_CINNABAR_ISLAND', id: 140, level: 30 },
  { sec: 'MAPSEC_CINNABAR_ISLAND', id: 142, level: 30 },
  // itens-chave, como no FRLG: as varas dos pescadores de Vermilion, Fuchsia e da Rota 12
  { sec: 'MAPSEC_VERMILION_CITY', item: 'old-rod' },
  { sec: 'MAPSEC_FUCHSIA_CITY', item: 'good-rod' },
  { sec: 'MAPSEC_ROUTE_12', item: 'super-rod' },
];
// trocas de FireRed e LeafGreen juntas: `give` sai do time, `get` entra no lugar dele, com o mesmo
// nível e o apelido do NPC. Onde as versões diferem (Rotas 5, 11 e 18), as duas trocas existem
const TRADES = [
  { id: 'mr-mime', sec: 'MAPSEC_ROUTE_2', give: 63, get: 122, nickname: 'Mimien' },
  { id: 'jynx', sec: 'MAPSEC_CERULEAN_CITY', give: 61, get: 124, nickname: 'Zynx' },
  { id: 'nidoran', sec: 'MAPSEC_ROUTE_5', give: 29, get: 32, nickname: 'Mr. Nido' },  // LeafGreen
  { id: 'nidoran-f', sec: 'MAPSEC_ROUTE_5', give: 32, get: 29, nickname: 'Ms. Nido' }, // FireRed
  { id: 'farfetchd', sec: 'MAPSEC_VERMILION_CITY', give: 21, get: 83, nickname: "Ch'Ding" },
  { id: 'nidorino', sec: 'MAPSEC_ROUTE_11', give: 30, get: 33, nickname: 'Nino' },    // LeafGreen
  { id: 'nidorina', sec: 'MAPSEC_ROUTE_11', give: 33, get: 30, nickname: 'Nina' },    // FireRed
  { id: 'lickitung', sec: 'MAPSEC_ROUTE_18', give: 80, get: 108, nickname: 'Marc' },  // LeafGreen (Slowbro)
  { id: 'lickitung-fr', sec: 'MAPSEC_ROUTE_18', give: 55, get: 108, nickname: 'Marc' }, // FireRed (Golduck)
  { id: 'electrode', sec: 'MAPSEC_CINNABAR_ISLAND', give: 26, get: 101, nickname: 'Esphere' },
  { id: 'tangela', sec: 'MAPSEC_CINNABAR_ISLAND', give: 48, get: 114, nickname: 'Tangeny' },
  { id: 'seel', sec: 'MAPSEC_CINNABAR_ISLAND', give: 77, get: 86, nickname: 'Seelor' },
];

// --- itens: cura, evolução, segurar, vitaminas ---------------------------------------------

// MTs e MOs (todas as 50 + 8 do FireRed): item → golpe. A MT se gasta ao ensinar; a MO não
// (compra única, como item-chave). O golpe vai para os "outros movimentos" do Pokémon
// (mon.tm_moves), de onde se arrasta para os 4 de batalha. Golpes sem efeito implementado
// (Protect, Reflect, clima…) aparecem bloqueados na batalha, como os aprendidos por nível
const MACHINES = {
  tm01: 'focus-punch', tm02: 'dragon-claw', tm03: 'water-pulse', tm04: 'calm-mind', tm05: 'roar',
  tm06: 'toxic', tm07: 'hail', tm08: 'bulk-up', tm09: 'bullet-seed', tm10: 'hidden-power',
  tm11: 'sunny-day', tm12: 'taunt', tm13: 'ice-beam', tm14: 'blizzard', tm15: 'hyper-beam',
  tm16: 'light-screen', tm17: 'protect', tm18: 'rain-dance', tm19: 'giga-drain', tm20: 'safeguard',
  tm21: 'frustration', tm22: 'solar-beam', tm23: 'iron-tail', tm24: 'thunderbolt', tm25: 'thunder',
  tm26: 'earthquake', tm27: 'return', tm28: 'dig', tm29: 'psychic', tm30: 'shadow-ball',
  tm31: 'brick-break', tm32: 'double-team', tm33: 'reflect', tm34: 'shock-wave', tm35: 'flamethrower',
  tm36: 'sludge-bomb', tm37: 'sandstorm', tm38: 'fire-blast', tm39: 'rock-tomb', tm40: 'aerial-ace',
  tm41: 'torment', tm42: 'facade', tm43: 'secret-power', tm44: 'rest', tm45: 'attract',
  tm46: 'thief', tm47: 'steel-wing', tm48: 'skill-swap', tm49: 'snatch', tm50: 'overheat',
  hm01: 'cut', hm02: 'fly', hm03: 'surf', hm04: 'strength', hm05: 'flash', hm06: 'rock-smash',
  hm07: 'waterfall', hm08: 'dive',
};
// preço pela força do golpe: status e fracos, médios (60–80), fortes (90–100), os mais fortes (120+); MO
const MACHINE_PRICES = {
  2000: ['tm03', 'tm04', 'tm05', 'tm06', 'tm07', 'tm08', 'tm09', 'tm10', 'tm11', 'tm12', 'tm16', 'tm17', 'tm18', 'tm20',
    'tm21', 'tm27', 'tm28', 'tm32', 'tm33', 'tm34', 'tm37', 'tm39', 'tm40', 'tm41', 'tm44', 'tm45', 'tm46', 'tm48', 'tm49'],
  3500: ['tm02', 'tm19', 'tm30', 'tm31', 'tm42', 'tm43', 'tm47'],
  5500: ['tm13', 'tm23', 'tm24', 'tm26', 'tm29', 'tm35', 'tm36'],
  7500: ['tm01', 'tm14', 'tm15', 'tm22', 'tm25', 'tm38', 'tm50'],
  3000: ['hm01', 'hm02', 'hm03', 'hm04', 'hm05', 'hm06', 'hm07', 'hm08'],
};
// onde cada uma é vendida: as fracas cedo, as fortes no fim; de preferência na cidade do tipo. As MOs
// onde se ganham no FRLG: Corte em Vermilion (S.S. Anne), Flash em Viridian (Rota 2), Força e Surfar
// em Fuchsia (Safari), Voar em Celadon (Rota 16); as das Ilhas Sevii, em Vermilion e no Índigo
// (Rocha em Pewter, Água em Cerulean, Elétrico em Vermilion, Fantasma em Lavender, Planta em
// Celadon, Veneno em Fuchsia, Psíquico em Saffron, Fogo em Cinnabar; as mais fortes no Índigo)
const MACHINE_SHOPS = {
  MAPSEC_VIRIDIAN_CITY: ['hm05', 'tm10', 'tm17', 'tm45'],
  MAPSEC_PEWTER_CITY: ['tm37', 'tm39', 'tm40'],
  MAPSEC_CERULEAN_CITY: ['tm03', 'tm18', 'tm46'],
  MAPSEC_VERMILION_CITY: ['hm01', 'hm06', 'tm28', 'tm32', 'tm34'],
  MAPSEC_LAVENDER_TOWN: ['tm12', 'tm20', 'tm21', 'tm27', 'tm30', 'tm41', 'tm49'],
  MAPSEC_CELADON_CITY: ['hm02', 'tm05', 'tm07', 'tm09', 'tm11', 'tm13', 'tm16', 'tm19', 'tm24', 'tm33', 'tm42',
    'tm43', 'tm44'],
  MAPSEC_FUCHSIA_CITY: ['hm03', 'hm04', 'tm06', 'tm23', 'tm31', 'tm36', 'tm47'],
  MAPSEC_SAFFRON_CITY: ['tm01', 'tm02', 'tm04', 'tm08', 'tm29', 'tm48'],
  MAPSEC_CINNABAR_ISLAND: ['tm35', 'tm38', 'tm50'],
  MAPSEC_INDIGO_PLATEAU: ['hm07', 'hm08', 'tm14', 'tm15', 'tm22', 'tm25', 'tm26'],
};
const ITEM_MAX = 999999;             // máximo de cada item na mochila (comprando ou ganhando); item-chave: 1
const POTIONS = {                    // HP curado por cada Potion (Infinity = enche)
  potion: 20, 'super-potion': 50, 'hyper-potion': 200, 'max-potion': Infinity, 'full-restore': Infinity,
  'oran-berry': 10, 'sitrus-berry': 30, // frutas: só pela mochila (a cura automática usa as Poções)
};
const REVIVES = { revive: 0.5, 'max-revive': 1 }; // fração do PS com que o Pokémon volta
// o que cada remédio cura (a ordem de uso é a prioridade do jogador, cure_prefs)
const ALL_STATUS = ['slp', 'psn', 'tox', 'brn', 'par', 'frz'];
const STATUS_CURES = {
  'full-heal': ALL_STATUS, 'full-restore': ALL_STATUS, // o Full Restore enche o PS e também cura
  'cheri-berry': ['par'], 'chesto-berry': ['slp'], 'pecha-berry': ['psn', 'tox'], 'rawst-berry': ['brn'],
  'aspear-berry': ['frz'], 'lum-berry': ALL_STATUS,
};
// prioridade padrão do jogador (arrastável na batalha); a Master Ball começa desligada
const DEFAULT_POTION_PREFS = ['potion', 'super-potion', 'hyper-potion', 'max-potion'].map((item) => ({ item, on: true }));
// Full Restore sozinho na linha: na cura de PS, antes das Poções (enche o PS e cura o status junto)
const DEFAULT_RESTORE_PREFS = [{ item: 'full-restore', on: true }];
// remédio de status: o Full Heal sozinho, por último na linha
const DEFAULT_CURE_PREFS = [{ item: 'full-heal', on: true }];
const DEFAULT_REVIVE_PREFS = ['revive', 'max-revive'].map((item) => ({ item, on: true }));
const DEFAULT_BALL_PREFS = [
  { item: 'poke-ball', on: true }, { item: 'great-ball', on: true }, { item: 'safari-ball', on: true },
  { item: 'ultra-ball', on: true }, { item: 'master-ball', on: false },
];
const TRADE_EVO_ITEM = 'link-cable'; // substitui a evolução por troca
const RARE_CANDY = 'rare-candy';     // sobe 1 nível (usado pela mochila)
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
// itens de uma espécie só (3ª geração): Thick Club (Atq ×2 de Cubone/Marowak), Metal Powder (Def ×2
// do Ditto sem Transform) e Stick (crítico +2 do Farfetch'd)
const SPECIES_ITEMS = {
  'thick-club': { species: [104, 105], stat: 'atk' }, 'metal-powder': { species: [132], stat: 'def' }, stick: { species: [83], crit: 2 },
};
const SPECIES_ITEM_MULT = 2;
const FOCUS_BAND = 'focus-band';
const FOCUS_BAND_CHANCE = 0.1;       // Focus Band: chance de aguentar com 1 PS um golpe que derrubaria
// vitaminas: +10 EVs no atributo, até 100 por vitamina em cada um e 510 no total (como no jogo)
const VITAMINS = { 'hp-up': 'hp', protein: 'atk', iron: 'def', calcium: 'spa', zinc: 'spd', carbos: 'spe' };
const VITAMIN_EVS = 10;
const VITAMIN_EV_CAP = 100;
const EV_TOTAL_MAX = 510;

// --- drops dos selvagens derrotados --------------------------------------------------------

const TREASURE_CHANCE = 0.1;         // chance de um selvagem derrotado soltar um tesouro
const TREASURES = [                  // sorteio por peso entre os liberados pelo nível do selvagem
  { item: 'tiny-mushroom', weight: 40, min: 1 },
  { item: 'pearl', weight: 30, min: 1 },
  { item: 'stardust', weight: 20, min: 10 },
  { item: 'big-mushroom', weight: 10, min: 20 },
  { item: 'big-pearl', weight: 6, min: 30 },
  { item: 'star-piece', weight: 4, min: 35 },
  { item: 'nugget', weight: 2, min: 40 },
];
const BERRY_CHANCE = 0.025;          // chance de um selvagem derrotado soltar uma fruta (à parte do tesouro)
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
const RARE_CANDY_CHANCE = 1 / 500;   // chance de um selvagem derrotado soltar um Rare Candy

// --- lojas e Centros Pokémon ---------------------------------------------------------------

const SELL_RATE = 0.5;               // a loja paga metade do preço
const SHOP_PRICES = {                // sem preço no items.json
  'moon-stone': 2100, 'link-cable': 2100,
  'bicycle': 7500,                   // Cerulean (a Bike Shop do jogo); deixa as viagens no mapa mais rápidas
  'safari-ball': 800,                // vendida em Fuchsia (Safari Zone); vale em qualquer lugar, 1,75× (entre a Great e a Ultra)
  'lucky-egg': 50000,                // Celadon (loja de departamentos), com os itens de tipo e as vitaminas
  ...Object.fromEntries(Object.keys(TYPE_ITEMS).map((n) => [n, 10000])),
  ...Object.fromEntries(Object.entries(MACHINE_PRICES).flatMap(([price, items]) => items.map((n) => [n, Number(price)]))),
  'master-ball': 999999,             // só no Platô Índigo, bem cara: é o atalho para os lendários
};
// o Full Heal (único remédio de status) em todas as lojas; o Revive a partir das finais
const STOCK_1 = ['poke-ball', 'potion', 'full-heal'];
const STOCK_2 = ['poke-ball', 'great-ball', 'potion', 'super-potion', 'full-heal'];
const STOCK_3 = ['poke-ball', 'great-ball', 'ultra-ball', 'potion', 'super-potion', 'hyper-potion', 'full-heal', 'revive'];
const SHOPS = {                      // estoque de cada Poké Mart, na progressão do jogo
  MAPSEC_VIRIDIAN_CITY: STOCK_1, MAPSEC_PEWTER_CITY: STOCK_1,
  MAPSEC_CERULEAN_CITY: [...STOCK_2, 'bicycle'], MAPSEC_VERMILION_CITY: STOCK_2, MAPSEC_LAVENDER_TOWN: STOCK_2,
  MAPSEC_FUCHSIA_CITY: [...STOCK_3, 'safari-ball'], MAPSEC_SAFFRON_CITY: STOCK_3,
  MAPSEC_CINNABAR_ISLAND: STOCK_3,
  MAPSEC_CELADON_CITY: [...STOCK_3, 'fire-stone', 'thunder-stone', 'water-stone', 'leaf-stone', 'moon-stone', 'link-cable',
    ...Object.keys(VITAMINS), 'lucky-egg', ...Object.keys(TYPE_ITEMS)],
  MAPSEC_INDIGO_PLATEAU: ['ultra-ball', 'master-ball', 'super-potion', 'hyper-potion', 'max-potion', 'full-restore', 'full-heal', 'revive', 'max-revive', 'rare-candy'],
};
// Pokémon à venda no Poké Mart (no lugar do prêmio do Game Corner); dá pra comprar vários
for (const [sec, items] of Object.entries(MACHINE_SHOPS)) SHOPS[sec] = [...SHOPS[sec], ...items]; // + MTs/MOs
// os prêmios do Game Corner de FireRed e LeafGreen (Scyther só no FR, Pinsir só no LG): preço em ₽
// = o das fichas no jogo
const SHOP_MONS = {
  MAPSEC_CELADON_CITY: [
    { id: 63, level: 9, price: 180 },    // Abra
    { id: 35, level: 8, price: 500 },    // Clefairy
    { id: 147, level: 18, price: 2800 }, // Dratini
    { id: 123, level: 25, price: 5500 }, // Scyther (FireRed)
    { id: 127, level: 18, price: 5500 }, // Pinsir (LeafGreen)
    { id: 137, level: 26, price: 9999 }, // Porygon
  ],
};
const CENTERS = [                    // seções que curam o time e viram ponto de retorno
  'MAPSEC_PALLET_TOWN', 'MAPSEC_VIRIDIAN_CITY', 'MAPSEC_PEWTER_CITY', 'MAPSEC_CERULEAN_CITY',
  'MAPSEC_LAVENDER_TOWN', 'MAPSEC_VERMILION_CITY', 'MAPSEC_CELADON_CITY', 'MAPSEC_FUCHSIA_CITY',
  'MAPSEC_CINNABAR_ISLAND', 'MAPSEC_SAFFRON_CITY', 'MAPSEC_INDIGO_PLATEAU',
  'MAPSEC_ROUTE_4', 'MAPSEC_ROUTE_10',
];                                   // Pallet não tem centro, mas a mãe cura

// --- viagem no mapa ------------------------------------------------------------------------

// viagem no mapa: a pé, de Bicicleta ou surfando, o jogador segue as células do mapa (para os lados,
// em cima e embaixo); com a MO02 Voar, vai em linha reta. A demora é por célula
const TRAVEL_MS_PER_CELL = {
  walk: 300,
  run: 200,                          // com o Tênis de Corrida na mochila
  bike: 120,                         // com a Bicicleta na mochila
  surf: 200,                         // nas células de mar (SURF_SECS), com ou sem a Bicicleta
  fly: 50,                           // com a MO02 Voar na mochila (a mais rápida)
};
// cheat: cliques seguidos no treinador do cabeçalho para o nível máximo de treinador, as 8 insígnias,
// +₽ CHEAT_MONEY e +CHEAT_ITEMS de cada item
const CHEAT_CLICKS = 10;
const CHEAT_ITEMS = 100;
const CHEAT_MONEY = 1000000;
// e os mais fortes do jogo (maior soma de base stats), shiny, no nível máximo e com IVs perfeitos
// (5 estrelas), direto no PC; o que não couber (PC cheio) é perdido
const CHEAT_MONS = [150, 149, 151, 144, 145, 146]; // Mewtwo, Dragonite, Mew, Articuno, Zapdos, Moltres
const SURF_SECS = ['MAPSEC_ROUTE_19', 'MAPSEC_ROUTE_20', 'MAPSEC_ROUTE_21', 'MAPSEC_SEAFOAM_ISLANDS'];
