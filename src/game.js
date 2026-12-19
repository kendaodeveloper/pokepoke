// --- regras do jogo: atributos, dano, selvagens, captura, XP e evolução ----------------
// Sem DOM: usado pela batalha (battle.js) e pelo resto do site (app.js).
// Toda aleatoriedade vem de `rng` (padrão Math.random), para dar pra reproduzir um sorteio.

// usado quando todos os golpes estão desligados; sem tipo (nem STAB nem efetividade)
const STRUGGLE = {
  name: 'struggle', display_name: t('game.struggle'), type: null, damage_class: 'physical',
  power: 50, accuracy: null, pp: 20, // pp só define o tempo de carga (48 ÷ 20 = 2,4 s)
};
// cabe mais um Pokémon (no time ou no PC)?
const hasRoom = (player) => player.party.length < PARTY_SIZE || player.pc.length < PC_MAX;
// de `start` no Nv. 1 de treinador até `end` no Nv. máximo, em linha reta
const byTrainerLv = (start, end, trainerLv) =>
  start - ((start - end) * (Math.min(trainerLv, PLAYER_MAX_LEVEL) - 1)) / (PLAYER_MAX_LEVEL - 1);
// tempo (s) que a cura automática carrega antes de usar o item, pelo nível do treinador
const itemCharge = (trainerLv) => byTrainerLv(ITEM_CHARGE_START, ITEM_CHARGE_END, trainerLv);
// espera (s) para trocar de novo depois que entrou outro Pokémon do jogador, pelo nível do treinador
const swapDelay = (trainerLv) => byTrainerLv(SWAP_DELAY_START, SWAP_DELAY_END, trainerLv);
// espera (s) para poder sair da batalha de selvagens (botão do Mapa), pelo nível do treinador
const leaveDelay = (trainerLv) => byTrainerLv(LEAVE_DELAY_START, LEAVE_DELAY_END, trainerLv);
// item de segurar (Ovo da Sorte, itens de tipo)?
const isHoldItem = (name) => name === LUCKY_EGG || !!TYPE_ITEMS[name] || !!SPECIES_ITEMS[name] || name === FOCUS_BAND;
// o item que vale na batalha (o Knock Off derruba até o fim dela)
const heldItem = (b) => (b.vol?.knockedOff ? null : b.mon.held ?? null);
// item de uma espécie só que serve para este lutador (o Transform desliga)
const speciesItem = (b) => {
  const it = SPECIES_ITEMS[heldItem(b)];
  return it && it.species.includes(b.mon.species) && !b.vol?.transform ? it : null;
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
// --- habilidades (3ª geração). Adaptadas: Arena Trap e Run Away mexem na espera para sair
// (ARENA_TRAP_SECS, RUN_AWAY_MULT); Pressure deixa a carga do adversário mais lenta (PRESSURE_MULT,
// na batalha); Illuminate / Stench sobem / descem o nível dos selvagens (LEAD_LEVEL_SHIFT).
// Sem efeito: Magnet Pull (não existe fuga) e Lightning Rod (só em batalha dupla) ---
// as adaptadas e as sem efeito: o texto delas vem de game.ability.<nome> (o dos dados é o do jogo original)
const ABILITY_NOTES = ['illuminate', 'stench', 'run-away', 'arena-trap', 'pressure', 'magnet-pull', 'lightning-rod'];
// a da batalha: a copiada pelo Trace/Transform (vol.ability) ou a do Pokémon
const abilityOf = (b) => b.vol?.ability ?? b.mon.ability;
// status que cada habilidade impede
const ABILITY_IMMUNE = { limber: ['par'], insomnia: ['slp'], 'vital-spirit': ['slp'], immunity: ['psn', 'tox'], 'water-veil': ['brn'] };
// habilidade nova na batalha (Trace, Transform, Role Play, Skill Swap) que impede o status atual: cura
// na hora, como na 3ª geração. Devolve o status curado (ou null)
function immuneCure(b) {
  const id = b.mon.status?.id;
  if (!id || !ABILITY_IMMUNE[abilityOf(b)]?.includes(id)) return null;
  b.mon.status = null;
  return id;
}
// golpe de dano de um tipo que a habilidade anula: Levitate (Terrestre), Water/Volt Absorb (cura 1/4), Flash Fire (Fogo mais forte)
const ABILITY_ABSORB = { levitate: 'ground', 'water-absorb': 'water', 'volt-absorb': 'electric', 'flash-fire': 'fire' };
// com 1/3 dos PS ou menos, golpes do tipo ×1,5
const PINCH_ABILITIES = { blaze: 'fire', torrent: 'water', overgrow: 'grass', swarm: 'bug' };
// ao ser tocado (golpe de contato), 30% de pôr o status em quem tocou; Effect Spore: 10% de um dos três
const CONTACT_STATUS = { static: ['par'], 'poison-point': ['psn'], 'flame-body': ['brn'], 'effect-spore': ['psn', 'par', 'slp'] };
const CONTACT_CHANCE = { static: 30, 'poison-point': 30, 'flame-body': 30, 'effect-spore': 10, 'cute-charm': 30 };
// contato: golpe físico, menos os que acertam de longe (pedras, ossos, espinhos, terremoto…)
const NON_CONTACT = ['earthquake', 'magnitude', 'fissure', 'rock-throw', 'rock-tomb', 'rock-blast', 'bone-club', 'bonemerang',
  'bone-rush', 'egg-bomb', 'barrage', 'spike-cannon', 'pin-missile', 'poison-sting', 'twineedle', 'bullet-seed', 'icicle-spear',
  'self-destruct', 'explosion', 'razor-leaf', 'sand-tomb', 'sky-attack', 'secret-power', 'pay-day'];
const isContact = (mv) => mv.damage_class === 'physical' && isDamaging(mv) && !NON_CONTACT.includes(mv.name);
// Soundproof: imune a golpes de som
const SOUND_MOVES = ['growl', 'roar', 'sing', 'supersonic', 'screech', 'snore', 'uproar', 'metal-sound', 'perish-song', 'hyper-voice'];
// atributos que a habilidade não deixa o adversário baixar
const keepsStat = (b, key) => abilityOf(b) === 'clear-body' || (abilityOf(b) === 'hyper-cutter' && key === 'atk')
  || (abilityOf(b) === 'keen-eye' && key === 'acc');
// clima que vale (Cloud Nine de qualquer um dos lados anula, `field.cloudNine`, da batalha)
const weatherKind = (b) => (b.field?.cloudNine ? null : b.field?.weather?.kind ?? null);
// tipos na batalha: os que Conversion/Camouflage deram (vol.types), os da forma do Transform ou os da espécie
const typesOf = (b, data) => b.vol?.types ?? data.pokemon[b.vol?.transform?.species ?? b.mon.species].types;
// tipos do alvo contra o golpe: com Foresight/Odor Sleuth, Normal e Lutador acertam Fantasma
const typesVs = (def, type, data) => typesOf(def, data)
  .filter((t) => !(t === 'ghost' && def.vol?.identified && (type === 'normal' || type === 'fighting')));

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
  // estes falham (canFail) quando dariam 0: PS do alvo já igual ou menor / nada recebido do tipo certo
  endeavor: { label: t('game.fixed.endeavor'), canFail: true, damage: (att, def) => curHp(def) - curHp(att) },
  counter: { label: t('game.fixed.counter'), canFail: true, damage: (att) => (att.vol?.lastHit?.cls === 'physical' ? 2 * att.vol.lastHit.damage : 0) },
  'mirror-coat': { label: t('game.fixed.mirror-coat'), canFail: true, damage: (att) => (att.vol?.lastHit?.cls === 'special' ? 2 * att.vol.lastHit.damage : 0) },
};
// PS atual de um lutador: `hp` no adversário, `mon.hp` no do jogador (sem = cheio)
const curHp = (b) => b.hp ?? b.mon.hp ?? b.stats.hp;
// golpes sem `power` nos dados cujo poder vem de uma regra (o resto é como um golpe comum)
const flailPower = (att) => {
  const p = Math.floor((48 * curHp(att)) / att.stats.hp);
  return p <= 1 ? 200 : p <= 4 ? 150 : p <= 9 ? 100 : p <= 16 ? 80 : p <= 32 ? 40 : 20;
};
const POWER_RULES = {
  return: { label: t('game.power.return'), power: () => RETURN_POWER },
  frustration: { label: t('game.power.return'), power: () => RETURN_POWER },
  flail: { label: t('game.power.flail'), power: flailPower },
  reversal: { label: t('game.power.flail'), power: flailPower },
  facade: { label: t('game.power.facade'), power: (att) => (['psn', 'tox', 'brn', 'par'].includes(att.mon.status?.id) ? 140 : 70) },
  'hidden-power': { label: t('game.power.hidden-power'), power: (att) => hiddenPower(att.mon).power },
  'spit-up': { label: t('game.power.spit-up'), power: (att) => 100 * (att.vol?.stockpile ?? 0) },
  'fury-cutter': { label: t('game.power.fury-cutter'), power: (att) => STREAK_POWER['fury-cutter'](att.vol?.streaks?.['fury-cutter'] ?? 0) },
  rollout: { label: t('game.power.rollout'), power: (att) => STREAK_POWER.rollout(att.vol?.streaks?.rollout ?? 0) },
  revenge: { label: t('game.power.revenge'), power: (att) => (att.vol?.hurt ? 120 : 60) },
  magnitude: {
    label: t('game.power.magnitude'),
    power: (att, def, rng) => {
      let r = rng() * 100;
      return (MAGNITUDES.find(([, c]) => (r -= c) < 0) ?? MAGNITUDES[MAGNITUDES.length - 1])[0];
    },
  },
};
// Hidden Power (3ª geração): tipo e poder (30–70) pelos IVs; sem IVs, Normal 60
const HIDDEN_POWER_TYPES = ['fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'fire', 'water', 'grass',
  'electric', 'psychic', 'ice', 'dragon', 'dark'];
function hiddenPower(mon) {
  if (!mon.ivs) return { type: 'normal', power: 60 };
  const order = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];
  const bits = (k) => order.reduce((sum, s, i) => sum + (((mon.ivs[s] >> k) & 1) << i), 0);
  return { type: HIDDEN_POWER_TYPES[Math.floor((bits(0) * 15) / 63)], power: Math.floor((bits(1) * 40) / 63) + 30 };
}
// Low Kick: poder pelo peso do alvo (kg)
const LOW_KICK_POWER = [[10, 20], [25, 40], [50, 60], [100, 80], [200, 100], [Infinity, 120]];
// nocaute instantâneo (3ª geração): precisão = 30% + (nível do usuário − nível do alvo), falha
// sempre contra alvo de nível maior e derruba de uma vez; ignora estágios de precisão/evasão
// e respeita a imunidade de tipo. A carga do PP (5, como a do Hyper Beam) fica um pouco mais lenta
const OHKO_MOVES = ['guillotine', 'horn-drill', 'fissure', 'sheer-cold'];
// flinch (chance %, da 3ª geração; os dados não trazem): o alvo perde a carga do golpe da vez,
// o "perder a vez" do tempo real. Fake Out: garantido, mas só no 1º golpe depois de entrar
const FLINCH_CHANCE = { bite: 30, stomp: 30, headbutt: 30, 'rolling-kick': 30, 'bone-club': 10, waterfall: 20, 'sky-attack': 30,
  'hyper-fang': 10, twister: 20, astonish: 30, snore: 30, 'fake-out': 100 };
// errou: quem usa leva metade do dano que daria (no máximo metade dos PS do alvo)
const CRASH_MOVES = ['jump-kick', 'high-jump-kick'];
// chamam outro golpe, usado no lugar (callMove, na batalha): Sleep Talk (um dos próprios, dormindo),
// Metronome (qualquer um) e Mirror Move (o último do alvo)
const CALL_MOVES = ['sleep-talk', 'metronome', 'mirror-move'];
const SLEEP_MOVES = ['snore', 'sleep-talk']; // os que saem dormindo
// fúria: depois de 2–3 usos, quem usa fica confuso
const RAMPAGE_MOVES = ['thrash', 'petal-dance', 'outrage'];
// sequência: o poder dobra a cada uso seguido do golpe; errar ou usar outro zera (o "preso no golpe"
// do original: só cresce se for o único ligado). Fury Cutter até 160; Rollout em ciclos de 5
const STREAK_POWER = { 'fury-cutter': (n) => Math.min(160, 10 * 2 ** n), rollout: (n) => 30 * 2 ** (n % 5) };
// sacrifício: quem usa desmaia (mesmo errando); a Defesa do alvo conta pela metade (3ª geração)
const SACRIFICE_MOVES = ['self-destruct', 'explosion'];
const lowKickPower = (kg) => LOW_KICK_POWER.find(([max]) => kg < max)[1];

// golpe de dano = power > 0, de dano fixo, o Low Kick ou nocaute instantâneo
const isDamaging = (move) => move?.power > 0 || !!FIXED_DAMAGE[move?.name] || move?.name === 'low-kick'
  || OHKO_MOVES.includes(move?.name) || !!POWER_RULES[move?.name];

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
// golpes que o Pokémon tem à disposição: os 4 de batalha, os da linha até o nível e os de MT/MO
const knowsMove = (mon, name, data) => mon.moves.some((m) => m.name === name)
  || (mon.tm_moves ?? []).includes(name) || lineMoves(data.pokemon[mon.species], mon.level, data).includes(name);

// até 4 golpes sorteados, primeiro entre os de dano
function pickMoves(species, level, data, rng = Math.random) {
  const all = learnableMoves(species, level, data);
  const dmg = all.filter((n) => isDamaging(data.moves[n]));
  const rest = all.filter((n) => !isDamaging(data.moves[n]));
  return [...shuffle(dmg, rng), ...shuffle(rest, rng)].slice(0, 4);
}

// mesmo formato do save do inicial; usado pelo inicial, pelos selvagens e pelos capturados.
// `ivRolls`: sorteios de cada IV, fica o maior (selvagem da chain; ver ivRollsFor)
function createPokemon(species, level, data, rng = Math.random, { shiny, shinyChance = SHINY_CHANCE, ivRolls = 1 } = {}) {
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
    ivs: Object.fromEntries(STAT_KEYS.map((k) => [k, Math.max(...Array.from({ length: ivRolls }, () => Math.floor(rng() * 32)))])),
    evs: Object.fromEntries(STAT_KEYS.map((k) => [k, 0])),
    moves: pickMoves(species, level, data, rng).map((name) => ({ name, on: true })),
    met_at: new Date().toISOString(),
  };
}

// --- combate ---

// tempo (s) que um golpe carrega antes de ser usado: menos PP = golpe mais forte = espera maior
const moveCooldown = (move, spe, weather = null) =>
  (COOLDOWN_PER_PP / move.pp / (1 + spe / SPEED_COOLDOWN)) * (OHKO_MOVES.includes(move.name) ? OHKO_CHARGE_MULT : 1)
  * (CHARGE_MOVES.includes(move.name) && !(move.name === 'solar-beam' && weather === 'sun') ? CHARGE_MOVE_MULT : 1);
// golpes de 2 turnos: o turno de preparo vira carga mais longa (CHARGE_MOVE_MULT); Solar Beam no sol carrega normal
const CHARGE_MOVES = ['solar-beam', 'sky-attack', 'dig', 'bounce', 'future-sight', 'fly', 'dive', 'skull-bash', 'focus-punch'];
// fora de alcance (b.away, da batalha) na 2ª metade da carga, o "turno de preparo": Fly/Bounce no
// ar, Dig no subsolo, Dive embaixo d'água. Só alguns golpes alcançam, e uns com dano dobrado
const AWAY_MOVES = { fly: 'air', bounce: 'air', dig: 'ground', dive: 'water' };
const HITS_AWAY = { air: ['gust', 'twister', 'thunder', 'sky-uppercut'], ground: ['earthquake', 'magnitude', 'fissure'], water: ['surf'] };
const DOUBLE_AWAY = { air: ['gust', 'twister'], ground: ['earthquake', 'magnitude'], water: ['surf'] };
// terreno (o cenário da batalha, ver battleBgName): o efeito de 30% do Secret Power e o tipo do
// Camouflage, como na 3ª geração. Prédios, ginásios e o resto: paralisa / Normal
const TERRAINS = {
  grass: { fx: 'psn', type: 'grass' }, longgrass: { fx: 'slp', type: 'grass' }, cave: { fx: 'flinch', type: 'rock' },
  water: { fx: 'atk', type: 'water' }, pond: { fx: 'spe', type: 'water' },
};
const terrainOf = (name) => TERRAINS[name] ?? { fx: 'par', type: 'normal' };
const SECRET_POWER_CHANCE = 30;
const PERISH_TURNS = 3;
// Mimic: o golpe que ocupa o lugar dele (o copiado, depois de usar)
const slotMove = (b, name) => (name === 'mimic' && b.vol?.mimic ? b.vol.mimic : name);

const stab = (move, attTypes) => (attTypes.includes(move.type) ? 1.5 : 1);

// precisão nula = nunca erra
// card do golpe: em cima o poder (ou "Status") com o efeito, "Poder 95 · 10% paralisa";
// embaixo a precisão, "Prec. 100%"
const movePower = (mv) =>
  `${FIXED_DAMAGE[mv.name]?.label ?? POWER_RULES[mv.name]?.label ?? (OHKO_MOVES.includes(mv.name) ? t('game.move.ohko') : mv.name === 'low-kick' ? t('game.move.weight')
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
// PP (nunca acaba), trocar passando efeitos (só o jogador troca), Spikes (quase sem entradas),
// e os que dependem de turnos (Imprison, Snatch)
const NO_EFFECT_MOVES = [
  'splash', 'mean-look', 'block', 'helping-hand', 'follow-me', 'trick', 'recycle',
  'spite', 'grudge', 'baton-pass', 'spikes', 'imprison', 'snatch',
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
// adversário); os outros (Splash, Mean Look…) gastam a vez sem fazer nada
function useMove(att, def, name, data, rng = Math.random) {
  const mv = data.moves[name];
  // Protect/Detect do alvo: bloqueia o próximo golpe que mira nele
  let out;
  if (def.vol?.protect && !SELF_TARGETS.includes(mv.target)) {
    def.vol.protect = false;
    out = { damage: 0, miss: false, crit: false, eff: 1, protected: true };
  } else if (SOUND_MOVES.includes(name) && abilityOf(def) === 'soundproof' && !SELF_TARGETS.includes(mv.target)) {
    out = { damage: 0, miss: false, crit: false, eff: 1, failed: true, ability: 'def' }; // Soundproof
  } else if (def.away && !SELF_TARGETS.includes(mv.target) && !att.vol?.lockOn && !HITS_AWAY[def.away].includes(name)) {
    out = { damage: 0, miss: true, crit: false, eff: 1 }; // fora de alcance
  } else out = useMoveRaw(att, def, name, data, rng);
  if (att.vol?.lockOn && !SELF_TARGETS.includes(mv.target)) att.vol.lockOn = false; // a mira vale um golpe
  if (att.vol) trackUse(att, name, out, rng);
  return out;
}
// depois de cada golpe: sequência (Fury Cutter, Rollout), fúria (Thrash…: `selfConfused`), Rage
// (fica ativo até usar outro golpe) e Revenge (conta só o que recebeu desde o último golpe)
function trackUse(att, name, out, rng) {
  const v = att.vol;
  v.destinyBond = false; // vale até o próximo golpe de quem usou (o Destiny Bond liga de novo no applySpecial)
  const streak = STREAK_POWER[name] && !out.miss && !out.failed && !out.protected ? (v.streaks?.[name] ?? 0) + 1 : 0;
  v.streaks = streak ? { [name]: streak } : {}; // outro golpe (ou errar) zera
  v.rage = name === 'rage';
  v.hurt = false;
  if (!RAMPAGE_MOVES.includes(name)) return;
  v.rampage ??= { n: 0, end: between([2, 3], rng) };
  if (++v.rampage.n < v.rampage.end) return;
  v.rampage = null;
  if (!v.confused && abilityOf(att) !== 'own-tempo') out.selfConfused = !!(v.confused = between(CONFUSION_TURNS, rng) + 1);
}
// o golpe que Sleep Talk, Metronome ou Mirror Move chamam (ou null: falha)
function callMove(att, def, name, data, rng = Math.random) {
  const ok = (n) => !!n && !CALL_MOVES.includes(n) && n !== STRUGGLE.name && !NO_EFFECT_MOVES.includes(n) && isUsableMove(data.moves[n]);
  if (name === 'sleep-talk') return att.mon.status?.id === 'slp' ? pick(att.moves.map((m) => m.name).filter(ok), rng) ?? null : null;
  if (name === 'mirror-move') return ok(def.vol?.last) ? def.vol.last : null;
  return pick(Object.keys(data.moves).filter(ok), rng) ?? null;
}
// golpes que não miram o adversário (Protect não os bloqueia; a mira não se gasta)
const SELF_TARGETS = ['user', 'users-field', 'user-or-ally', 'entire-field', 'all-allies', 'user-and-allies'];
function useMoveRaw(att, def, name, data, rng) {
  const mv = data.moves[name];
  if (isDamaging(mv)) return attack(att, def, name, data, rng);
  if (!hasEffect(mv)) return { damage: 0, miss: false, crit: false, eff: 1, idle: true };
  const onSelf = mv.target === 'user' || mv.effects?.self;
  if (onSelf) return { damage: 0, miss: false, crit: false, eff: 1, status: true };
  if (!hits(mv, att, def, rng)) return { damage: 0, miss: true, crit: false, eff: 1, status: true };
  // Flash Fire: golpe de Fogo sem dano (Will-O-Wisp) também é anulado e ativa a habilidade
  if (mv.type === 'fire' && abilityOf(def) === 'flash-fire') {
    def.vol.flashFire = true;
    return { damage: 0, miss: false, crit: false, eff: 0, ability: 'def', status: true };
  }
  // golpes de status ignoram a imunidade de tipo, menos o Thunder Wave (Terrestre não é paralisado)
  const immune = mv.name === 'thunder-wave' && effectiveness(mv.type, typesOf(def, data), data.types) === 0;
  return { damage: 0, miss: false, crit: false, eff: immune ? 0 : 1, status: true };
}

// evasão do alvo (Foresight/Odor Sleuth: a que subiu não conta)
const evasion = (def) => (def.vol?.identified ? Math.min(0, stage(def, 'eva')) : stage(def, 'eva'));
// o golpe acerta? precisão do golpe × estágios de precisão (atacante) menos evasão (alvo), somados entre −6 e +6
const hits = (mv, att, def, rng) => mv.accuracy == null || !!att.vol?.lockOn // Mind Reader / Lock-On
  || rng() * 100 < mv.accuracy * accStageMult(Math.max(-6, Math.min(6, stage(att, 'acc') - evasion(def))))
    * (att.dark ? DARK_ACCURACY : 1) // caverna escura sem Flash
    * (abilityOf(att) === 'compound-eyes' ? 1.3 : 1) * (abilityOf(def) === 'sand-veil' && weatherKind(def) === 'sandstorm' ? 0.8 : 1);

// dano da 3ª geração; físico/especial vem do golpe (divisão da 4ª geração). Golpes de vários
// acertos somam o dano de cada um (`hits`)
function attack(att, def, name, data, rng = Math.random, sure = false) {
  // Hidden Power: o tipo vem dos IVs de quem usa
  const mv = name === 'hidden-power' ? { ...data.moves[name], type: hiddenPower(att.mon).type } : data.moves[name];
  if (OHKO_MOVES.includes(name)) {
    if (abilityOf(def) === 'sturdy') return { damage: 0, miss: false, crit: false, eff: 1, failed: true, ability: 'def' }; // Sturdy
    if (ABILITY_ABSORB[abilityOf(def)] === mv.type) return { damage: 0, miss: false, crit: false, eff: 0, ability: 'def' }; // Fissure x Levitate
    const diff = att.mon.level - def.mon.level;
    if (diff < 0 || (!att.vol?.lockOn && rng() * 100 >= (OHKO_BASE_ACCURACY + diff) * (att.dark ? DARK_ACCURACY : 1))) return { damage: 0, miss: true, crit: false, eff: 1 };
    if (effectiveness(mv.type, typesVs(def, mv.type, data), data.types) === 0) return { damage: 0, miss: false, crit: false, eff: 0 };
    return { damage: def.hp ?? def.mon.hp ?? def.stats.hp, miss: false, crit: false, eff: 1, ohko: true };
  }
  // Dream Eater: só funciona com o alvo dormindo
  if (name === 'dream-eater' && def.mon.status?.id !== 'slp') return { damage: 0, miss: false, crit: false, eff: 1, failed: true };
  // Spit Up: sem Stockpile, falha. Fake Out: só no 1º golpe depois de entrar
  if (name === 'spit-up' && !att.vol?.stockpile) return { damage: 0, miss: false, crit: false, eff: 1, failed: true };
  if (name === 'fake-out' && att.vol?.moved) return { damage: 0, miss: false, crit: false, eff: 1, failed: true };
  if (name === 'focus-punch' && att.vol?.hurt) return { damage: 0, miss: false, crit: false, eff: 1, failed: true }; // apanhou enquanto carregava
  if (name === 'snore' && att.mon.status?.id !== 'slp') return { damage: 0, miss: false, crit: false, eff: 1, failed: true }; // só dormindo
  // Damp (de qualquer um dos dois): Self-Destruct e Explosion falham, e quem usou não desmaia
  if (SACRIFICE_MOVES.includes(name) && [att, def].some((b) => abilityOf(b) === 'damp')) {
    return { damage: 0, miss: false, crit: false, eff: 1, failed: true, ability: abilityOf(def) === 'damp' ? 'def' : 'att' };
  }
  if (!sure && !hits(mv, att, def, rng)) {
    const out = { damage: 0, miss: true, crit: false, eff: 1 };
    if (CRASH_MOVES.includes(name)) {
      const crash = Math.floor(Math.min(attack(att, def, name, data, rng, true).damage, curHp(def)) / 2);
      if (crash > 0) out.crash = crash;
    }
    return out;
  }
  const eff = effectiveness(mv.type, typesVs(def, mv.type, data), data.types);
  if (eff === 0) return { damage: 0, miss: false, crit: false, eff };
  // Levitate, Water Absorb, Volt Absorb, Flash Fire: o golpe do tipo não faz nada (os de absorver curam 1/4)
  if (ABILITY_ABSORB[abilityOf(def)] === mv.type) {
    const ab = abilityOf(def);
    if (ab === 'flash-fire') def.vol.flashFire = true;
    return { damage: 0, miss: false, crit: false, eff: 0, ability: 'def', absorbHeal: ab === 'water-absorb' || ab === 'volt-absorb' };
  }
  const fixed = FIXED_DAMAGE[name];
  if (fixed) {
    const dmg = fixed.damage(att, def, rng);
    if (fixed.canFail && dmg <= 0) return { damage: 0, miss: false, crit: false, eff: 1, failed: true };
    return { damage: Math.max(1, dmg), miss: false, crit: false, eff: 1 };
  }
  const power = POWER_RULES[name]?.power(att, def, rng)
    ?? (name === 'low-kick' ? lowKickPower(data.pokemon[def.mon.species].weight_kg) : mv.power);
  const [a, d] = mv.damage_class === 'special' ? [battleStat(att, 'spa'), battleStat(def, 'spd')]
    : [battleStat(att, 'atk'), Math.max(1, Math.floor(battleStat(def, 'def') / (SACRIFICE_MOVES.includes(name) ? 2 : 1)))];
  // Brick Break: quebra o Reflect e o Light Screen do alvo antes do dano
  const broke = name === 'brick-break' && !!(def.vol?.reflect || def.vol?.lightScreen);
  if (broke) {
    delete def.vol.reflect;
    delete def.vol.lightScreen;
  }
  const n = hitCount(mv.effects, rng);
  let damage = 0;
  let crit = false;
  for (let k = 0; k < n; k++) {
    const c = !['shell-armor', 'battle-armor'].includes(abilityOf(def)) && rng() < CRIT_RATES[Math.min((mv.effects?.crit_rate ?? 0) + (att.vol?.focus ? 2 : 0) + (speciesItem(att)?.crit ?? 0), CRIT_RATES.length - 1)]; // Focus Energy: +2
    const base = Math.floor(Math.floor((Math.floor((2 * att.mon.level) / 5 + 2) * power * a) / d) / 50) + 2;
    const roll = (85 + Math.floor(rng() * 16)) / 100; // 85–100%
    const held = TYPE_ITEMS[heldItem(att)] === mv.type ? TYPE_ITEM_MULT : 1; // item de tipo segurado
    // Reflect / Light Screen do alvo: metade (o crítico ignora); sol e chuva: Fogo e Água
    const screen = !c && def.vol?.[mv.damage_class === 'special' ? 'lightScreen' : 'reflect'] ? 0.5 : 1;
    const mult = stab(mv, typesOf(att, data)) * eff * (c ? CRIT_MULT : 1) * roll * held * screen
      * weatherMult(weatherKind(att), mv.type) * sportMult(att, def, mv.type)
      * (DOUBLE_AWAY[def.away]?.includes(name) ? 2 : 1) // Gust no ar, Earthquake no subsolo…
      * abilityMult(att, def, mv.type);
    damage += Math.max(1, Math.floor(base * mult));
    crit ||= c;
  }
  if (name === 'false-swipe') damage = Math.max(0, Math.min(damage, curHp(def) - 1)); // deixa pelo menos 1 PS
  return { damage, miss: false, crit, eff, hits: n, ...(broke && { broke }) };
}
// dano pelas habilidades: Blaze/Torrent/Overgrow/Swarm (PS baixo), Flash Fire ativado e Thick Fat (Fogo e Gelo pela metade)
const abilityMult = (att, def, type) => (PINCH_ABILITIES[abilityOf(att)] === type && curHp(att) * 3 <= att.stats.hp ? 1.5 : 1)
  * (type === 'fire' && att.vol?.flashFire ? 1.5 : 1) * (abilityOf(def) === 'thick-fat' && (type === 'fire' || type === 'ice') ? 0.5 : 1);
// Mud Sport / Water Sport (de qualquer um dos dois lados): Elétrico / Fogo pela metade
const sportMult = (att, def, type) => ((type === 'electric' && (att.vol?.mudSport || def.vol?.mudSport))
  || (type === 'fire' && (att.vol?.waterSport || def.vol?.waterSport)) ? 0.5 : 1);

// --- status e efeitos dos golpes ---
//
// FALTA IMPLEMENTAR (o resto dos golpes dos 151 já funciona):
// - Liberados sem efeito: os de NO_EFFECT_MOVES (Splash, Imprison, Role Play…)
//   (os de efeito próprio estão em SPECIAL_MOVES / applySpecial; poder por regra em POWER_RULES;
//   Endeavor, Counter e Mirror Coat em FIXED_DAMAGE. Simplificações: Reflect/Light Screen/Safeguard/
//   Mist valem para quem usou, não para o time; Protect bloqueia o próximo golpe; Return e
//   Frustration têm poder 102, sem amizade; Stockpile também sobe Def e Df.Esp, como na 4ª geração)
// - Causam dano, mas sem a parte especial (fica como golpe comum):
//   carga/2 turnos: viram carga mais longa (CHARGE_MOVES) · recarga: hyper-beam (o PP 5 já faz o papel)
//   (Thrash/Petal Dance/Outrage, Rollout/Fury Cutter e Uproar não prendem quem usa no golpe)
//   outros: pursuit (ninguém troca); thief/covet do adversário não roubam do jogador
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
const STAGE_LABELS = Object.fromEntries(['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'].map((k) => [k, t(`game.stage.${k}`)]));
const isBerry = (name) => BERRIES.some((b) => b.item === name);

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
  const ab = abilityOf(b);
  const guts = ab === 'guts' && !!st; // Guts: Atq ×1,5 com status (e a queimadura não corta)
  const weather = weatherKind(b);
  return b.stats[key] * stageMult(stage(b, key)) * (speciesItem(b)?.stat === key ? SPECIES_ITEM_MULT : 1)
    * (key === 'spe' && st === 'par' ? PARALYSIS_SPEED : 1) * (key === 'atk' && st === 'brn' && !guts ? BURN_ATTACK : 1)
    * (key === 'atk' && guts ? 1.5 : 1)
    * (key === 'spe' && ((ab === 'chlorophyll' && weather === 'sun') || (ab === 'swift-swim' && weather === 'rain')) ? 2 : 1);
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
// golpes com uma regra própria além dos dados: o texto do card vem de game.note.<nome>
const MOVE_NOTES = ['tri-attack', 'dream-eater', 'stockpile', 'swallow', 'synthesis', 'moonlight', 'flame-wheel',
  'self-destruct', 'explosion', 'jump-kick', 'high-jump-kick', 'pay-day', 'fake-out', 'snore', 'sleep-talk', 'metronome',
  'mirror-move', 'false-swipe', 'rapid-spin', 'brick-break', 'thrash', 'petal-dance', 'outrage', 'rage', 'uproar',
  'focus-punch', 'secret-power', 'thief', 'covet', 'knock-off'];
function effectLabel(mv) {
  const fx = mv.effects ?? {};
  const out = [];
  const chance = (c) => (c && c < 100 ? `${c}% ` : '');
  if (mv.name === 'rest') out.push(t('game.effect.rest'));
  if (AWAY_MOVES[mv.name]) out.push(t('game.effect.away'));
  for (const [kind, list] of Object.entries(HITS_AWAY)) {
    if (list.includes(mv.name)) out.push(t(DOUBLE_AWAY[kind].includes(mv.name) ? 'game.effect.doubleAway' : 'game.effect.hitsAway', { who: t(`game.away.${kind}`) }));
  }
  if (CHARGE_MOVES.includes(mv.name)) out.push(t(mv.name === 'solar-beam' ? 'game.effect.chargeSun' : 'game.effect.charge', { n: CHARGE_MOVE_MULT }));
  if (FLINCH_CHANCE[mv.name] && mv.name !== 'fake-out') out.push(t('game.effect.flinch', { n: FLINCH_CHANCE[mv.name] }));
  if (MOVE_NOTES.includes(mv.name)) out.push(t(`game.note.${mv.name}`, { n: PAY_DAY_PER_LEVEL }));
  if (SPECIAL_MOVES.includes(mv.name)) out.push(t(`game.special.${mv.name}`));
  if (AILMENT_LABELS[fx.ailment]) out.push(chance(fx.ailment_chance) + (BAD_POISON.includes(mv.name) ? t('game.ailment.badPoison') : AILMENT_LABELS[fx.ailment]));
  if (fx.stats) {
    const who = fx.self ? '' : t('game.effect.onTarget');
    out.push(chance(fx.stat_chance) + fx.stats.map(([k, n]) => `${STAGE_LABELS[k]} ${n > 0 ? '+' : '−'}${Math.abs(n)}`).join(', ') + who);
  }
  if (fx.drain > 0) out.push(t('game.effect.drain', { n: fx.drain }));
  if (fx.drain < 0) out.push(t('game.effect.recoil', { n: -fx.drain }));
  if (fx.healing && !MOVE_NOTES.includes(mv.name)) out.push(t('game.effect.heal', { n: fx.healing }));
  if (fx.max_hits) out.push(fx.min_hits === fx.max_hits ? `${fx.min_hits}×` : `${fx.min_hits}–${fx.max_hits}×`);
  if (fx.crit_rate) out.push(t('game.effect.highCrit'));
  const text = out.join(', ');
  return text && text[0].toUpperCase() + text.slice(1);
}
// golpe que faz algo mesmo sem dano (status, atributos, cura)
const hasEffect = (mv) => mv.name === 'rest' || !!AILMENT_LABELS[mv.effects?.ailment] || !!mv.effects?.stats || !!mv.effects?.healing
  || SPECIAL_MOVES.includes(mv.name) || CALL_MOVES.includes(mv.name);
// golpes de efeito próprio (applySpecial): o texto do card vem de game.special.<nome>
const SPECIAL_MOVES = ['belly-drum', 'focus-energy', 'haze', 'psych-up', 'refresh', 'aromatherapy', 'curse',
  'mind-reader', 'lock-on', 'mist', 'yawn', 'ingrain', 'nightmare', 'endure', 'protect', 'detect', 'attract',
  'reflect', 'light-screen', 'safeguard', 'taunt', 'torment', 'disable', 'encore', 'substitute', 'sunny-day',
  'rain-dance', 'hail', 'sandstorm', 'roar', 'whirlwind', 'teleport', 'mud-sport', 'water-sport', 'foresight', 'odor-sleuth',
  'camouflage', 'conversion', 'conversion-2', 'transform', 'mimic', 'perish-song', 'destiny-bond', 'role-play', 'skill-swap'];
const WEATHERS = { 'sunny-day': 'sun', 'rain-dance': 'rain', hail: 'hail', sandstorm: 'sandstorm' };
// cura (% do PS máximo) que depende do clima: sol 2/3, outro clima 1/4, sem clima 1/2
const WEATHER_HEALS = ['synthesis', 'moonlight'];
const weatherHeal = (kind) => (kind === 'sun' ? 200 / 3 : kind ? 25 : 50);
const STOCKPILE_MAX = 3;
const SWALLOW_HEAL = [0.25, 0.5, 1]; // por Stockpile acumulado
// multiplicador do clima no dano: sol (Fogo ↑, Água ↓) e chuva (o contrário)
const weatherMult = (kind, type) => (kind === 'sun' ? (type === 'fire' ? WEATHER_BOOST : type === 'water' ? WEATHER_NERF : 1)
  : kind === 'rain' ? (type === 'water' ? WEATHER_BOOST : type === 'fire' ? WEATHER_NERF : 1) : 1);

// tenta pôr o status `id` no lutador (falha se já tem um ou se o tipo é imune)
function inflict(b, id, data, rng, fx = {}) {
  if (b.mon.status || b.vol?.safeguard) return false; // Safeguard: protegido de status
  if (ABILITY_IMMUNE[abilityOf(b)]?.includes(id)) return false; // Limber, Insomnia, Immunity…
  if (id === 'slp' && b.field?.uproar) return false; // Uproar: ninguém dorme
  if ((STATUS_IMMUNE[id] ?? []).some((t) => typesOf(b, data).includes(t))) return false;
  b.mon.status = id === 'slp' ? { id, turns: between(fx.min_turns ? [fx.min_turns, fx.max_turns] : SLEEP_TURNS, rng) }
    : id === 'tox' ? { id, n: 1 } : { id };
  return true;
}

// antes de usar o golpe da vez: sono, congelamento, paralisia e confusão podem fazer perder a
// vez. `{ skip, text, selfHit, cured }` (selfHit: dano em si mesmo, da confusão)
function beforeMove(b, data, rng = Math.random, name = null) {
  if (b.vol) {
    // Protect/Endure valem até a próxima vez de quem usou
    b.vol.protect = false;
    b.vol.endure = false;
    // Yawn: chegou a vez, adormece
    if (b.vol.yawn && --b.vol.yawn === 0 && inflict(b, 'slp', data, rng)) return { skip: true, text: t('game.skip.yawn'), slept: true };
  }
  const st = b.mon.status;
  let cured = null;
  if (st?.id === 'slp') {
    st.turns -= abilityOf(b) === 'early-bird' ? 2 : 1; // Early Bird: acorda na metade do tempo
    if (st.turns > 0) {
      if (!SLEEP_MOVES.includes(name)) return { skip: true, text: t('game.skip.slp') }; // Snore e Sleep Talk saem dormindo
    } else {
      b.mon.status = null;
      cured = 'slp';
    }
  } else if (st?.id === 'frz') {
    if (name !== 'flame-wheel' && rng() >= THAW_CHANCE) return { skip: true, text: t('game.skip.frz') }; // Flame Wheel descongela
    b.mon.status = null;
    cured = 'frz';
  } else if (st?.id === 'par' && rng() < PARALYSIS_SKIP) return { skip: true, text: t('game.skip.par') };
  const mv = name && data.moves[name];
  if (b.vol?.infatuated && rng() < ATTRACT_SKIP) return { skip: true, cured, text: t('game.skip.infatuated') };
  if (mv && b.vol?.taunt && !isDamaging(mv)) return { skip: true, cured, text: t('game.skip.taunt') };
  // Torment: não repete o golpe (o Struggle pode); quem perde a vez fica livre para usá-lo na próxima
  if (mv && b.vol?.torment && b.vol.last === name && name !== STRUGGLE.name) {
    b.vol.last = null;
    return { skip: true, cured, text: t('game.skip.torment') };
  }
  if (mv && b.vol?.disabled?.name === name) return { skip: true, cured, text: t('game.skip.disabled') };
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
function afterMove(b, maxHp, data = null, rng = Math.random) {
  const out = [];
  let st = b.mon.status;
  const v = b.vol ?? {};
  // durações (vezes de quem tem o efeito); o clima conta as vezes dos dois lados
  for (const k of ['reflect', 'lightScreen', 'safeguard', 'mist', 'taunt']) if (v[k] && --v[k] <= 0) delete v[k];
  for (const k of ['disabled', 'encore']) if (v[k] && --v[k].turns <= 0) delete v[k];
  const w = b.field?.weather;
  if (w && --w.turns <= 0) delete b.field.weather;
  if (b.field?.uproar && --b.field.uproar <= 0) delete b.field.uproar;
  const types = data ? typesOf(b, data) : [];
  const ab = abilityOf(b);
  // Shed Skin: 1/3 de chance de se curar do status a cada vez
  if (ab === 'shed-skin' && st && rng() < 1 / 3) {
    out.push({ cure: st.id });
    b.mon.status = st = null;
  }
  const kind = b.field?.cloudNine ? null : w?.kind; // Cloud Nine: sem dano de clima
  if (kind === 'hail' && !types.includes('ice')) out.push({ damage: Math.max(1, Math.floor(maxHp * WEATHER_RESIDUAL)), why: 'hail' });
  if (kind === 'sandstorm' && !types.some((x) => ['rock', 'ground', 'steel'].includes(x))) {
    out.push({ damage: Math.max(1, Math.floor(maxHp * WEATHER_RESIDUAL)), why: 'sandstorm' });
  }
  if (v.cursed) out.push({ damage: Math.max(1, Math.floor(maxHp * CURSE_RESIDUAL)), why: 'curse' });
  if (v.nightmare) {
    if (st?.id === 'slp') out.push({ damage: Math.max(1, Math.floor(maxHp * CURSE_RESIDUAL)), why: 'nightmare' });
    else delete v.nightmare;
  }
  if (v.ingrain) out.push({ heal: Math.max(1, Math.floor(maxHp * INGRAIN_HEAL)) });
  if (v.perish && --v.perish === 0) out.push({ damage: maxHp, why: 'perish', both: true }); // Perish Song: o alvo marcado cai junto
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
  if (hit.miss || hit.eff === 0 || hit.protected) return out;
  if (hit.failed) return { ...out, failed: true }; // Endeavor/Counter sem efeito
  if (SPECIAL_MOVES.includes(name)) return applySpecial(att, def, name, data, maxHpAtt, hp, rng);
  if (CALL_MOVES.includes(name)) return { ...out, failed: true }; // chegou aqui: não chamou nada
  if (name === 'rest') {
    if (hp.att >= maxHpAtt || att.field?.uproar || ABILITY_IMMUNE[abilityOf(att)]?.includes('slp')) return { ...out, failed: true };
    att.mon.status = { id: 'slp', turns: REST_TURNS + 1 };
    out.heal = maxHpAtt;
    out.rest = true;
    return out;
  }
  // Stockpile acumula (até STOCKPILE_MAX); Swallow cura e Spit Up bate por quanto acumulou, e zeram
  const stock = att.vol.stockpile ?? 0;
  if (name === 'stockpile') {
    if (stock >= STOCKPILE_MAX) return { ...out, failed: true };
    att.vol.stockpile = stock + 1;
  }
  if (name === 'spit-up') att.vol.stockpile = 0;
  if (name === 'swallow') {
    if (!stock) return { ...out, failed: true };
    att.vol.stockpile = 0;
    out.heal = Math.floor(maxHpAtt * SWALLOW_HEAL[stock - 1]);
    return out;
  }
  const grace = abilityOf(att) === 'serene-grace' ? 2 : 1; // Serene Grace: chance dos efeitos ×2
  const roll = (c) => !c || rng() * 100 < c * grace;
  const targetTypes = typesOf(def, data);
  // substituto: o alvo não recebe status nem perde atributos; Shield Dust: nem os efeitos extras de golpes de
  // dano (prender, do Wrap e afins, não é extra)
  const targetUp = hp.def > 0 && !(def.vol?.sub > 0);
  const extraUp = targetUp && !(abilityOf(def) === 'shield-dust' && isDamaging(mv));
  const flinchable = extraUp && abilityOf(def) !== 'inner-focus'; // Inner Focus: não recua
  // golpe de Fogo descongela o alvo
  if (mv.type === 'fire' && hit.damage > 0 && def.mon.status?.id === 'frz') {
    def.mon.status = null;
    out.defCured = 'frz';
  }
  // Uproar: ninguém dorme por UPROAR_TURNS vezes (dos dois lados), e o alvo acorda
  if (name === 'uproar' && hit.damage > 0 && att.field) {
    att.field.uproar = UPROAR_TURNS + 1;
    if (def.mon.status?.id === 'slp') {
      def.mon.status = null;
      out.defCured = 'slp';
    }
  }
  // Secret Power: 30% de um efeito que depende do terreno
  if (name === 'secret-power' && hit.damage > 0 && extraUp && roll(SECRET_POWER_CHANCE)) {
    const { fx: what } = terrainOf(att.terrain);
    if (what === 'flinch') out.flinch = flinchable;
    else if (what === 'atk' || what === 'spe') {
      if (!def.vol?.mist && !keepsStat(def, what) && stage(def, what) > -6) {
        def.vol.stages[what] = stage(def, what) - 1;
        out.stages.push({ self: false, key: what, change: -1 });
      }
    } else if (inflict(def, what, data, rng)) {
      out.status = what;
      synchronize(def, att, what, data, rng, out);
    }
  }
  // Knock Off: o item do alvo não vale até o fim da batalha
  if (name === 'knock-off' && hit.damage > 0 && heldItem(def) && abilityOf(def) !== 'sticky-hold') { // Sticky Hold segura
    out.knockedOff = heldItem(def);
    def.vol.knockedOff = true;
  }
  // Rapid Spin: solta quem usa de preso e do Leech Seed
  if (name === 'rapid-spin' && hit.damage > 0 && (att.vol.trap || att.vol.seeded)) {
    delete att.vol.trap;
    delete att.vol.seeded;
    out.spun = true;
  }
  if (FLINCH_CHANCE[name] && hit.damage > 0 && flinchable && roll(FLINCH_CHANCE[name])) out.flinch = true;
  if (fx.ailment && (fx.ailment === 'trap' ? targetUp : extraUp) && roll(fx.ailment_chance) && (hit.damage > 0 || !isDamaging(mv))) {
    const id = BAD_POISON.includes(name) ? 'tox' : name === 'tri-attack' ? pick(['brn', 'par', 'frz'], rng) : AILMENT_STATUS[fx.ailment];
    if (id) {
      if (inflict(def, id, data, rng, fx)) {
        out.status = id;
        synchronize(def, att, id, data, rng, out);
      } else if (!isDamaging(mv)) out.failed = true;
    } else if (fx.ailment === 'confusion') {
      // Safeguard e Own Tempo: sem confusão
      if (!def.vol.confused && !def.vol.safeguard && abilityOf(def) !== 'own-tempo') out.confused = !!(def.vol.confused = between(fx.min_turns ? [fx.min_turns, fx.max_turns] : CONFUSION_TURNS, rng) + 1);
      else if (!isDamaging(mv) && !fx.stats) out.failed = true; // Swagger/Flatter no confuso: só sobe o atributo
    } else if (fx.ailment === 'trap') {
      if (!def.vol.trap) out.trapped = !!(def.vol.trap = between([fx.min_turns ?? 2, fx.max_turns ?? 5], rng));
    } else if (fx.ailment === 'leech-seed') {
      if (!def.vol.seeded && !targetTypes.includes('grass')) out.seeded = def.vol.seeded = true;
      else out.failed = true;
    }
  }
  if (fx.stats && (fx.self || extraUp) && roll(fx.stat_chance)) {
    const who = fx.self ? att : def;
    for (const [key, n] of fx.stats) {
      if (!fx.self && n < 0 && (def.vol?.mist || keepsStat(def, key))) continue; // Mist, Clear Body, Hyper Cutter, Keen Eye
      const before = stage(who, key);
      const after = Math.max(-6, Math.min(6, before + n));
      if (after === before) continue;
      who.vol.stages[key] = after;
      out.stages.push({ self: fx.self, key, change: after - before });
    }
    if (!out.stages.length && !isDamaging(mv)) out.failed = true;
  }
  if (fx.drain > 0 && hit.damage > 0) {
    const n = Math.max(1, Math.floor((hit.damage * fx.drain) / 100));
    if (abilityOf(def) === 'liquid-ooze') out.recoil = n; // Liquid Ooze: drenar fere
    else out.heal = n;
  }
  if (fx.drain < 0 && hit.damage > 0 && abilityOf(att) !== 'rock-head') out.recoil = Math.max(1, Math.floor((hit.damage * -fx.drain) / 100)); // Rock Head: sem recuo
  // habilidades de contato do alvo (Static, Poison Point, Flame Body, Effect Spore, Cute Charm) em quem tocou
  const touch = abilityOf(def);
  if (hit.damage > 0 && isContact(mv) && CONTACT_CHANCE[touch] && rng() * 100 < CONTACT_CHANCE[touch]) {
    if (touch === 'cute-charm') {
      const [g1, g2] = [att.mon.gender, def.mon.gender];
      if (g1 && g2 && g1 !== g2 && !att.vol.infatuated && abilityOf(att) !== 'oblivious') out.attInfatuated = att.vol.infatuated = true;
    } else {
      const id = pick(CONTACT_STATUS[touch], rng);
      if (inflict(att, id, data, rng)) out.attStatus = id;
    }
  }
  // Synthesis/Moonlight: mais no sol, menos com outro clima
  const healing = WEATHER_HEALS.includes(name) ? weatherHeal(weatherKind(att)) : fx.healing;
  if (healing) out.heal = Math.floor((maxHpAtt * healing) / 100);
  return out;
}

// Synchronize: quem recebeu veneno, paralisia ou queimadura passa o mesmo para quem causou (`out.attStatus`)
function synchronize(holder, other, id, data, rng, out) {
  if (abilityOf(holder) !== 'synchronize' || !['psn', 'tox', 'par', 'brn'].includes(id)) return;
  if (inflict(other, id, data, rng)) out.attStatus = id;
}

// golpes de efeito próprio (SPECIAL_MOVES). Mexe nos lutadores (vol, field) na hora; o que é
// PS ou time fica para a batalha: { stages, fx: [{ who: 'att'|'def', text }], recoil,
// partyCure, cured, roar, teleport, failed }
function applySpecial(att, def, name, data, maxHpAtt, hp, rng) {
  const out = { stages: [], fx: [] };
  const a = att.vol;
  const d = def.vol;
  const fail = () => ({ ...out, failed: true });
  const say = (who, key) => out.fx.push({ who, text: t(`game.fx.${key}`) });
  const blocked = d?.sub > 0; // o substituto protege o alvo dos efeitos
  switch (name) {
    case 'belly-drum': {
      if (hp.att <= maxHpAtt / 2 || stage(att, 'atk') >= 6) return fail();
      out.recoil = Math.floor(maxHpAtt / 2);
      out.stages.push({ self: true, key: 'atk', change: 6 - stage(att, 'atk') });
      a.stages.atk = 6;
      return out;
    }
    case 'focus-energy':
      if (a.focus) return fail();
      a.focus = true;
      say('att', 'focus');
      return out;
    case 'haze':
      a.stages = {};
      d.stages = {};
      say('att', 'haze');
      return out;
    case 'psych-up':
      a.stages = { ...d.stages };
      say('att', 'psych');
      return out;
    case 'refresh': {
      const id = att.mon.status?.id;
      if (!['brn', 'par', 'psn', 'tox'].includes(id)) return fail();
      att.mon.status = null;
      out.cured = id;
      return out;
    }
    case 'aromatherapy':
      out.partyCure = true;
      return out;
    case 'curse':
      if (typesOf(att, data).includes('ghost')) {
        if (blocked || d.cursed) return fail();
        d.cursed = true;
        out.recoil = Math.floor(maxHpAtt / 2);
        say('def', 'cursed');
        return out;
      }
      for (const [key, n] of [['atk', 1], ['def', 1], ['spe', -1]]) {
        const before = stage(att, key);
        const after = Math.max(-6, Math.min(6, before + n));
        if (after === before) continue;
        a.stages[key] = after;
        out.stages.push({ self: true, key, change: after - before });
      }
      return out.stages.length ? out : fail();
    case 'mind-reader':
    case 'lock-on':
      a.lockOn = true;
      say('att', 'lockOn');
      return out;
    case 'mist':
      if (a.mist) return fail();
      a.mist = MIST_TURNS + 1; // (a vez de agora já conta no afterMove)
      say('att', 'mist');
      return out;
    case 'yawn':
      if (blocked || def.mon.status || d.yawn || d.safeguard || ABILITY_IMMUNE[abilityOf(def)]?.includes('slp')) return fail(); // Insomnia, Vital Spirit
      d.yawn = 2;
      say('def', 'yawn');
      return out;
    case 'ingrain':
      if (a.ingrain) return fail();
      a.ingrain = true;
      say('att', 'ingrain');
      return out;
    case 'nightmare':
      if (blocked || def.mon.status?.id !== 'slp' || d.nightmare) return fail();
      d.nightmare = true;
      say('def', 'nightmare');
      return out;
    case 'endure':
      a.endure = true;
      say('att', 'endure');
      return out;
    case 'protect':
    case 'detect':
      a.protect = true;
      say('att', 'protect');
      return out;
    case 'attract': {
      const [g1, g2] = [att.mon.gender, def.mon.gender];
      if (blocked || !g1 || !g2 || g1 === g2 || d.infatuated || abilityOf(def) === 'oblivious') return fail(); // Oblivious
      d.infatuated = true;
      say('def', 'infatuated');
      return out;
    }
    case 'reflect':
    case 'light-screen': {
      const key = name === 'reflect' ? 'reflect' : 'lightScreen';
      if (a[key]) return fail();
      a[key] = SCREEN_TURNS + 1;
      say('att', key);
      return out;
    }
    case 'safeguard':
      if (a.safeguard) return fail();
      a.safeguard = SAFEGUARD_TURNS + 1;
      say('att', 'safeguard');
      return out;
    case 'taunt':
      if (blocked || d.taunt) return fail();
      d.taunt = TAUNT_TURNS;
      say('def', 'taunted');
      return out;
    case 'torment':
      if (blocked || d.torment) return fail();
      d.torment = true;
      say('def', 'tormented');
      return out;
    case 'disable':
      if (blocked || !d.last || d.disabled) return fail();
      d.disabled = { name: d.last, turns: DISABLE_TURNS };
      say('def', 'disabled');
      return out;
    case 'encore':
      if (blocked || !d.last || d.encore) return fail();
      d.encore = { name: d.last, turns: ENCORE_TURNS };
      say('def', 'encored');
      return out;
    case 'substitute': {
      const cost = Math.floor(maxHpAtt / 4);
      if (a.sub > 0 || hp.att <= cost) return fail();
      a.sub = cost;
      out.recoil = cost;
      say('att', 'subUp');
      return out;
    }
    case 'sunny-day':
    case 'rain-dance':
    case 'hail':
    case 'sandstorm': {
      const kind = WEATHERS[name];
      if (!att.field || att.field.weather?.kind === kind) return fail();
      att.field.weather = { kind, turns: WEATHER_TURNS + 1 }; // (+1: a vez de quem usou já conta no afterMove, como as telas)
      say('att', kind);
      return out;
    }
    case 'roar':
    case 'whirlwind':
      if (blocked) return fail();
      out.roar = true;
      return out;
    case 'teleport': // a batalha decide: só o selvagem foge
      out.teleport = true;
      return out;
    case 'mud-sport':
    case 'water-sport': {
      const key = name === 'mud-sport' ? 'mudSport' : 'waterSport';
      if (a[key]) return fail();
      a[key] = true; // enquanto quem usou estiver na batalha
      say('att', key);
      return out;
    }
    case 'camouflage':
    case 'conversion':
    case 'conversion-2': {
      // Camouflage: o tipo do terreno; Conversion: o de um golpe seu; Conversion 2: um que resiste ao último golpe recebido
      const mine = typesOf(att, data);
      const pool = name === 'camouflage' ? [terrainOf(att.terrain).type]
        : name === 'conversion' ? [...new Set((att.moves ?? []).map((m) => data.moves[m.name]?.type))]
        : a.lastHitType ? Object.keys(data.types).filter((t) => effectiveness(a.lastHitType, [t], data.types) < 1) : [];
      const options = pool.filter((t) => t && !(mine.length === 1 && mine[0] === t));
      if (!options.length) return fail();
      a.types = [pick(options, rng)];
      out.newType = a.types[0];
      return out;
    }
    case 'transform': {
      // vira o alvo: espécie (tipos e sprite), atributos (menos PS), golpes e estágios
      if (blocked || a.transform || d.transform) return fail();
      a.transform = { species: def.mon.species, stats: { ...def.stats }, moves: (def.moves ?? []).map((m) => ({ name: m.name })) };
      a.stages = { ...d.stages };
      a.ability = abilityOf(def); // copia a habilidade também
      out.cured = immuneCure(att);
      delete a.types;
      out.transformed = true;
      say('att', 'transformed');
      return out;
    }
    case 'mimic': {
      const n = d.last;
      if (blocked || a.mimic || !n || ['mimic', 'transform', STRUGGLE.name].includes(n) || CALL_MOVES.includes(n)
        || !isUsableMove(data.moves[n])) return fail();
      a.mimic = n;
      out.fx.push({ who: 'att', text: t('game.fx.mimic', { move: data.moves[n].display_name }) });
      return out;
    }
    case 'role-play':
    case 'skill-swap': {
      // Role Play copia a habilidade do alvo; Skill Swap troca as duas (até o fim da luta)
      const [mine, theirs] = [abilityOf(att), abilityOf(def)];
      if (blocked || mine === theirs) return fail();
      a.ability = theirs;
      out.cured = immuneCure(att);
      if (name === 'skill-swap') {
        d.ability = mine;
        out.defCured = immuneCure(def);
      }
      out.fx.push({ who: 'att', text: t(name === 'skill-swap' ? 'game.fx.skillSwap' : 'game.fx.rolePlay',
        { ability: data.abilities?.[theirs]?.display_name ?? theirs }) });
      return out;
    }
    case 'perish-song':
      // depois de PERISH_TURNS vezes de quem usou, os dois desmaiam juntos (o alvo marcado, `perished`;
      // trocar de Pokémon salva). +1: a vez de agora já conta no afterMove
      if (a.perish || a.perished || d.perish || d.perished) return fail();
      a.perish = PERISH_TURNS + 1;
      d.perished = true;
      say('att', 'perish');
      return out;
    case 'destiny-bond':
      a.destinyBond = true; // até o próximo golpe de quem usou
      say('att', 'destinyBond');
      return out;
    case 'foresight':
    case 'odor-sleuth':
      if (blocked || d.identified) return fail();
      d.identified = true;
      say('def', 'identified');
      return out;
    default:
      return out;
  }
}

// --- selvagens ---

// método → item que ele exige na mochila: as varas (pesca) e a MO03 Surfar (surf)
const RODS = { old_rod: 'old-rod', good_rod: 'good-rod', super_rod: 'super-rod', surf: 'hm03' };
// o método não exige item, ou exige e a mochila tem
const hasRodFor = (method, bag) => !RODS[method] || (bag[RODS[method]] ?? 0) > 0;
// itens que faltam para os selvagens da seção (varas, MO03), sem repetir
const missingFor = (sec, encounters, bag) => [...new Set((encounters[sec]?.areas ?? [])
  .flatMap((a) => Object.keys(a.methods)).filter((m) => !hasRodFor(m, bag)).map((m) => RODS[m]))];

// todas as áreas e métodos da seção; peso = média da chance nas três versões. O array
// `special` (presentes, trocas, encontros fixos) fica de fora: lendários vêm de LEGENDARY_HOMES
// e outros raros, de RARE_WILDS.
// Com `bag`, pesca e surf só entram se a mochila tiver a vara / a MO03 Surfar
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
// sorteios de cada IV do selvagem (fica o maior): 1 a mais a cada IV_CHAIN_STEP capturas da chain
// dele, até SHINY_CHAIN_MAX. Inicial, presentes, trocas e compras: 1 (aleatório)
const ivRollsFor = (id, chain = null) =>
  1 + (chain?.species === id ? Math.floor(Math.min(chain.n, SHINY_CHAIN_MAX) / IV_CHAIN_STEP) : 0);
// depois de uma captura: soma na chain da espécie (shiny também) ou começa outra (espécie diferente)
const nextChain = (chain, mon) => (chain?.species === mon.species ? { species: mon.species, n: chain.n + 1 } : { species: mon.species, n: 1 });

// `chain`: a sequência de capturas do jogador (player.chain), que aumenta o shiny e os IVs da espécie dela
// `shift`: níveis a mais ou a menos (Illuminate / Stench); não mexe nos lendários e raros, de nível fixo
// Os lendários (e o Mew) e os raros só aparecem com o treinador (`maxLevel`) no nível deles ou acima
function rollWild(sec, data, rng = Math.random, maxLevel = Infinity, bag = null, chain = null, shift = 0) {
  const all = wildTable(sec, data.encounters, bag);
  if (!all.length) return null;
  const lowest = Math.min(...all.map((x) => x.min));
  const fits = all.filter((x) => x.min <= maxLevel);
  const rows = fits.length ? fits : all.filter((x) => x.min === lowest);
  const home = Object.keys(LEGENDARY_HOMES).find((id) => LEGENDARY_HOMES[id] === sec);
  const rare = RARE_WILDS.find((r) => r.secs.includes(sec));
  let id = null;
  let level;
  if (home && maxLevel >= LEGENDARY_LEVELS[home] && rng() < LEGENDARY_CHANCE) id = Number(home);
  else if (rare && maxLevel >= rare.level && rng() < rare.chance) [id, level] = [rare.id, rare.level];
  else if (maxLevel >= LEGENDARY_LEVELS[MEW_ID] && rng() < MEW_CHANCE) id = MEW_ID;
  level ??= LEGENDARY_LEVELS[id];
  if (!id) {
    // a espécie da chain pesa mais (CHAIN_ENCOUNTER_STEP por captura)
    const weight = (x) => x.weight * (chain?.species === x.id ? 1 + Math.min(chain.n, SHINY_CHAIN_MAX) * CHAIN_ENCOUNTER_STEP : 1);
    let r = rng() * rows.reduce((s, x) => s + weight(x), 0);
    const row = rows.find((x) => (r -= weight(x)) < 0) ?? rows[rows.length - 1];
    id = row.id;
    const top = Math.max(row.min, Math.min(row.max, maxLevel));
    level = Math.max(1, row.min + Math.floor(rng() * (top - row.min + 1)) + shift);
  }
  const mon = createPokemon(data.pokemon[id], Math.min(level, MAX_LEVEL), data, rng, { shinyChance: shinyChanceFor(id, chain), ivRolls: ivRollsFor(id, chain) });
  const held = rollHeld(data.pokemon[id].held_items, rng);
  if (held) mon.held = held;
  return mon;
}
// item que o selvagem segura, pela chance da espécie (FireRed: 50% o comum, 5% o raro); capturado, vem com ele
function rollHeld(list, rng) {
  let r = rng() * 100;
  return list.find((h) => (r -= h.rarity) < 0)?.item ?? null;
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

// presentes pendentes de espécies que ainda não estão na Pokédex
const newGifts = (sec, player) => giftsAt(sec, player).filter((g) => !player.dex.caught.includes(g.id));

// trocas da seção ainda não feitas
const tradesAt = (sec, player) => TRADES.filter((t) => t.sec === sec && !player.trades.includes(t.id));
// quem sai numa troca: o mais fraco da espécie pedida (menos ★, depois menor nível), nunca um shiny;
// no empate, o do PC (o time fica como está). { list, i } ou null. `skip`: uids que não podem sair
function tradeCandidate(player, species, skip = new Set()) {
  let best = null;
  for (const list of [player.pc, player.party]) {
    list.forEach((m, i) => {
      if (m.species !== species || m.shiny || skip.has(m.uid)) return;
      const rank = ivStars(m) * 1000 + m.level;
      if (!best || rank < best.rank) best = { list, i, rank };
    });
  }
  return best && { list: best.list, i: best.i };
}

// trocas pendentes que dão uma espécie fora da Pokédex e que o jogador já pode fazer (tem o pedido, não shiny, no time ou no PC)
const newTrades = (sec, player) => tradesAt(sec, player).filter((t) => !player.dex.caught.includes(t.get) && tradeCandidate(player, t.give));

// a bola com mais chance entre as habilitadas que o jogador tem (lendários e o Mew: a tentativa é uma só)
const bestBall = (prefs, bag) => prefs.filter((p) => p.on && bag[p.item] > 0).map((p) => p.item)
  .sort((a, b) => (BALL_BONUS[b] ?? 1) - (BALL_BONUS[a] ?? 1))[0] ?? null;

// item que o Pickup acha, pelo nível de quem tem a habilidade (ver PICKUP_ITEMS)
const pickupItem = (level, rng) => pick(PICKUP_ITEMS.filter(([min]) => level >= min).slice(-PICKUP_WINDOW), rng)[1];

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
// poder para comparar ao aprender: o dos dados; Return/Frustration, o da regra; os outros sem poder
// fixo (dano fixo, nocaute, Low Kick, Magnitude, Flail…) contam como LEARN_RULE_POWER
const learnPower = (mv) => mv.power ?? (mv.name === 'return' || mv.name === 'frustration' ? RETURN_POWER
  : isDamaging(mv) ? LEARN_RULE_POWER : 0);
function learnMove(mon, name, data) {
  if (mon.moves.some((m) => m.name === name)) return false;
  const mv = data.moves[name];
  const entry = { name, on: true };
  if (mon.moves.length < 4) {
    mon.moves.push(entry);
    return true;
  }
  // sem vaga: sai primeiro um golpe que não faz nada (Splash, Mean Look…)
  const useless = mon.moves.findIndex((m) => NO_EFFECT_MOVES.includes(m.name));
  if (useless >= 0 && (isDamaging(mv) || hasEffect(mv))) {
    mon.moves[useless] = entry;
    return true;
  }
  if (!isDamaging(mv)) return false;
  const power = (m) => learnPower(data.moves[m.name]);
  const weakest = mon.moves.reduce((w, m, i) => (power(m) < power(mon.moves[w]) ? i : w), 0);
  if (learnPower(mv) <= power(mon.moves[weakest])) return false;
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

// itens de evolução da mochila que evoluem alguém do time numa espécie fora da Pokédex
const evoItemsReady = (player, data) => [...new Set(player.party.flatMap((m) => evolutionOptions(m, data.pokemon[m.species], player.bag)
  .filter((o) => !player.dex.caught.includes(o.id)).map((o) => o.item)))];

// mantém IVs, nature, golpes, shiny, nível e XP; HP atual proporcional; gasta o item
// Ao evoluir, aprende os golpes da forma nova do nível atual e os de "nível 1" dela (os de
// evolução, que a forma anterior não tinha: Confusion no Kadabra, Thunderbolt no Raichu);
// devolve os aprendidos. `from`: evoluindo por nível depois de subir vários de uma vez, também
// os da forma nova desde o nível da evolução (o Charmander que vai do 10 ao 40 aprende os do
// Charmeleon do 16 em diante)
function evolve(mon, option, data, bag, trainerLv = 1, from = mon.level) {
  const before = statsOf(mon, data, trainerLv).hp;
  mon.species = option.id;
  if (mon.hp != null) mon.hp = Math.round((mon.hp * statsOf(mon, data, trainerLv).hp) / before);
  if (option.item) bag[option.item]--;
  return data.pokemon[mon.species].learnset.level
    .filter(([lv, name]) => (lv === 1 || (lv >= from && lv <= mon.level)) && data.moves[name])
    .map(([, name]) => name).filter((name) => learnMove(mon, name, data));
}

// evolui por nível enquanto der (Charmander que chega ao Nv. 36 vira Charizard); devolve as
// espécies novas, em ordem
function autoEvolve(mon, data, trainerLv = 1) {
  const out = []; // [{ id, learned }]
  for (let e; (e = levelEvolution(mon, data.pokemon[mon.species]));) {
    out.push({ id: e.id, learned: evolve(mon, { id: e.id }, data, {}, trainerLv, e.level) });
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
  // MT/MO: a espécie aprende o golpe por máquina e ele ainda não está entre os golpes dele
  if (MACHINES[name]) return data.pokemon[mon.species].learnset.tm.includes(MACHINES[name]) && !knowsMove(mon, MACHINES[name], data);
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
    const evos = autoEvolve(mon, data, trainerLv);
    return { levels, learned: [...learned, ...evos.flatMap((e) => e.learned)], evolved: evos.map((e) => e.id) };
  }
  if (MACHINES[name]) {
    mon.tm_moves = [...(mon.tm_moves ?? []), MACHINES[name]];
    if (!name.startsWith('hm')) bag[name]--; // a MO fica
    return { taught: MACHINES[name] };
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
  return { evolved: [opt.id], learned: evolve(mon, opt, data, bag, trainerLv) };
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
function battleBgName(sec, kind, trainer) {
  let name = 'grass';
  if (trainer) name = trainer.role === 'gym' ? 'gym' : trainer.role === 'champion' ? 'champion' : trainer.role === 'secret' ? 'cave'
    : BG_TRAINERS[trainer.trainer] ?? 'gym';
  else if (BG_CAVES.includes(sec)) name = 'cave';
  else if (BG_BUILDINGS.includes(sec)) name = 'building';
  else if (BG_LONGGRASS.includes(sec)) name = 'longgrass';
  else if (BG_SEA.includes(sec)) name = 'water';
  else if (kind === 'town') name = 'pond';
  return name;
}
const battleBg = (sec, kind, trainer) => `assets/battle/${battleBgName(sec, kind, trainer)}.png`;

// --- loja, tesouros e Potions ---

const priceOf = (item) => SHOP_PRICES[item.name] ?? item.price;
const sellPrice = (item) => Math.floor(priceOf(item) * SELL_RATE);
// item-chave (as varas): compra única, nunca se gasta
const isKeyItem = (item) => item.pocket === 'key_items' || item.name.startsWith('hm'); // MO: compra única, não se gasta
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

// MOs que a seção exige (HM_GATES e, a partir de uma insígnia, HM_FROM_BADGE) e as que faltam
const hmsFor = (sec) => [...Object.entries(HM_FROM_BADGE).filter(([, n]) => badgeFor(sec) >= n).map(([hm]) => hm),
  ...Object.keys(HM_GATES).filter((hm) => HM_GATES[hm].includes(sec))];
const missingHms = (sec, player) => hmsFor(sec).filter((hm) => !(player.bag?.[hm] > 0));

function isUnlocked(sec, player, growth) {
  if (missingHms(sec, player).length) return false;
  if (POSTGAME.includes(sec)) return !!player.champion;
  return trainerLevel(player.trainer_exp, growth) >= townLevel(sec) && hasBadgeFor(sec, player);
}

// líder dono da insígnia nº `order`
const gymLeader = (order, leaders) =>
  Object.values(leaders).flat().find((l) => l.role === 'gym' && l.order === order);

// o que falta para liberar a seção, em texto
function lockReason(sec, player, data) {
  const out = [];
  if (POSTGAME.includes(sec) && !player.champion) out.push(t('game.lock.champion'));
  const lv = trainerLevel(player.trainer_exp, data.growth);
  if (lv < townLevel(sec)) out.push(t('game.lock.level', { n: townLevel(sec) }));
  if (!POSTGAME.includes(sec) && !hasBadgeFor(sec, player)) out.push(t('game.lock.beat', { name: gymLeader(badgeFor(sec), data.leaders).name }));
  for (const hm of missingHms(sec, player)) out.push(t('game.lock.hm', { item: data.items[hm].display_name }));
  const text = out.join(t('game.lock.and'));
  return text && text[0].toUpperCase() + text.slice(1);
}

// líder do ginásio desta seção que dá pra desafiar agora (insígnia anterior, sem a dele)
function gymChallenge(sec, player, leaders) {
  const l = (leaders[sec] || []).find((x) => x.role === 'gym');
  if (!l || player.badges.includes(l.order)) return null;
  return l.order === 1 || player.badges.includes(l.order - 1) ? l : null;
}

// revanche da Liga (depois do título): o mesmo time, REMATCH_LEVEL_BONUS níveis acima e todo shiny
const rematchTeam = (team) => team.map((m) => ({ ...m, level: Math.min(MAX_LEVEL, m.level + REMATCH_LEVEL_BONUS), shiny: true }));

const leagueOpen = (sec, player, leaders, growth) =>
  (leaders[sec] || []).some((l) => l.role === 'elite_four') && player.badges.length >= 8 &&
  trainerLevel(player.trainer_exp, growth) >= LEAGUE_LEVEL;
// a Liga aberta e ainda com o que vencer: o título e, depois dele, a revanche
const leagueNext = (sec, player, leaders, growth) => !player.league_rematch && leagueOpen(sec, player, leaders, growth);

// MOs que a jornada exige (as de HM_FROM_BADGE e HM_GATES) que a Loja da seção vende e faltam na mochila
const PROGRESS_HMS = [...Object.keys(HM_FROM_BADGE), ...Object.keys(HM_GATES)];
const hmsToBuy = (sec, player) => (MACHINE_SHOPS[sec] ?? []).filter((hm) => PROGRESS_HMS.includes(hm) && !(player.bag[hm] > 0));

// linhas da Loja da seção que piscam (e a cidade com elas) até comprar: as MOs que a jornada exige,
// a vara que traria uma espécie fora da Pokédex (selvagem de um lugar liberado que não dá para
// encontrar com o que já tem), a pedra ou o Link Cable que evolui um Pokémon do time ou do PC numa
// espécie fora da Pokédex e os Pokémon à venda que faltam nela (linhas `mon-<id>`)
function shopDue(sec, player, data) {
  const caught = new Set(player.dex.caught);
  const lacks = (name) => !(player.bag[name] > 0);
  const rods = Object.values(RODS).filter((r) => !PROGRESS_HMS.includes(r) && (SHOPS[sec] ?? []).includes(r) && lacks(r));
  let rodHelps = () => false;
  if (rods.length) {
    const open = Object.keys(data.encounters).filter((s) => isUnlocked(s, player, data.growth));
    const wildWith = (bag) => new Set(open.flatMap((s) => wildTable(s, data.encounters, bag).map((w) => w.id)));
    const now = wildWith(player.bag);
    rodHelps = (rod) => [...wildWith({ ...player.bag, [rod]: 1 })].some((id) => !now.has(id) && !caught.has(id));
  }
  const mons = [...player.party, ...player.pc];
  const evoHelps = (item) => mons.some((m) => data.pokemon[m.species].evolution.to.some((e) => e.trigger !== 'level-up'
    && (e.trigger === 'trade' ? TRADE_EVO_ITEM : e.item) === item && !caught.has(e.id)));
  const evoItems = (SHOPS[sec] ?? []).filter((n) => data.items[n]?.category === 'evolution' && lacks(n) && evoHelps(n));
  return [...hmsToBuy(sec, player), ...rods.filter(rodHelps), ...evoItems,
    ...(SHOP_MONS[sec] ?? []).filter((m) => !caught.has(m.id)).map((m) => `mon-${m.id}`)];
}

// espécies selvagens da seção: as das tabelas (com qualquer vara), os raros e o lendário dela
const wildSpecies = (sec, encounters) => [...new Set([...wildTable(sec, encounters).map((w) => w.id),
  ...RARE_WILDS.filter((r) => r.secs.includes(sec)).map((r) => r.id),
  ...Object.keys(LEGENDARY_HOMES).filter((id) => LEGENDARY_HOMES[id] === sec).map(Number)])];
