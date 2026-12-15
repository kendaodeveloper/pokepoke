const STORAGE_KEY = 'pokepoke.player';
const SETTINGS_KEY = 'pokepoke.settings';
const MUSIC_VOLUME = 0.45;
const SFX_VOLUME = 0.18;
const DEFAULT_TRAINER = 'red';
const STARTERS = [1, 4, 7, 25];
const STARTER_LEVEL = 5;
const SHINY_ODDS = 8192;
const GROUP_LABELS = {
  protagonist: 'Protagonistas',
  rival: 'Rival e professor',
  elite_four: 'Elite Four',
  leader: 'Líderes de ginásio',
  class: 'Classes de treinador',
  story: 'Personagens',
  npc: 'NPCs',
};
const SUBTITLES = {
  trainer: 'Escolha seu nome e seu treinador.',
  starter: 'Agora escolha seu primeiro Pokémon.',
  map: 'Kanto · escolha um lugar no mapa.',
};
const METHODS = {
  grass: 'Grama',
  surf: 'Surf',
  old_rod: 'Vara Velha',
  good_rod: 'Vara Boa',
  super_rod: 'Super Vara',
  rock_smash: 'Rock Smash',
};
const SPECIAL_METHODS = { gift: 'Presente', 'npc-trade': 'Troca', static: 'Encontro fixo', pokeflute: 'Poké Flute', event: 'Evento' };
// etiquetas de versão (Red/Blue/Yellow); sem etiqueta quando aparece nas três
const VERSION_GROUPS = [{ tag: 'RBY', cls: 'rby', versions: ['red', 'blue', 'yellow'] }];
const VERSION_TAGS = { red: 'R', blue: 'B', yellow: 'Y' };
const LEADER_ROLES = { gym: 'Líder de ginásio', elite_four: 'Elite Four', champion: 'Campeão' };
// o rival escolhe o inicial com vantagem sobre o do jogador (Pikachu: fica com o Squirtle)
const RIVAL_STARTER = { 1: 4, 4: 7, 7: 1, 25: 7 };
const OW_SCALE = 0.5; // sprites no mapa em meia escala

// Overworld: 3 quadros lado a lado (baixo, cima, esquerda); a direita é a esquerda espelhada.
// Folha mais estreita que 3 quadros (ex.: old_man_lying_down) fica parada inteira.
const OW_FRAMES = 3;
const MIN_FRAME_W = 16;
const SCALE = 2;
const TURN = [[0], [2], [1], [2, true]];

// tamanho mínimo de cada tile da grade de treinadores (px)
const TILE = { w: 88, h: 88 };
const TILE_SM = { w: 72, h: 76 };
const GRID_GAP = 8;

const $ = (id) => document.getElementById(id);
const getJson = (path) => fetch(path).then((r) => r.json());
const randInt = (n) => Math.floor(Math.random() * n);

function loadPlayer() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}

function savePlayer(player) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(player)); return true; } catch { return false; }
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function showStep(name) {
  for (const s of ['trainer', 'starter', 'map']) $(`step-${s}`).hidden = s !== name;
  $('subtitle').textContent = SUBTITLES[name];
  if (name !== 'map') sound.setScene('intro');
  window.scrollTo(0, 0);
}

function playCry(src) {
  if (!sound.settings.sound) return;
  const audio = new Audio(src);
  const vol = (sound.settings.soundVolume ?? SFX_VOLUME) * 0.5;
  audio.volume = Math.max(0, Math.min(1, vol));
  audio.play().catch(() => {});
}

// --- áudio: música de fundo e liga/desliga de música e sons --------------------------
// Antes do mapa toca a música inicial; no mapa, a música do lugar onde o jogador está.
// Web Audio repete o trecho [loop_start, loop_end] de cada faixa sem emenda. Tenta tocar
// já ao carregar; se o navegador bloquear, começa no primeiro clique/tecla.

const sound = (() => {
  let settings = { music: true, sound: true, musicVolume: MUSIC_VOLUME, soundVolume: SFX_VOLUME };
  try { settings = { ...settings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch {}
  const save = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {} };

  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = Ctx ? new Ctx() : null;
  const gain = ctx?.createGain();
  gain?.connect(ctx.destination);
  const sfxGain = ctx?.createGain();
  sfxGain?.connect(ctx.destination);
  if (sfxGain) sfxGain.gain.value = SFX_VOLUME;

  let music = { intro: null, sections: {}, tracks: {} };
  let wanted = null;   // id da faixa que deveria estar tocando
  let source = null;
  const buffers = {};

  const decode = (id) => {
    buffers[id] ??= fetch(music.tracks[id].file)
      .then((r) => r.arrayBuffer())
      .then((b) => new Promise((ok, fail) => ctx.decodeAudioData(b, ok, fail)));
    return buffers[id];
  };

  async function play(id) {
    if (!ctx || !id || id === wanted) return;
    wanted = id;
    const buffer = await decode(id).catch(() => null);
    if (!buffer || wanted !== id) return; // trocou de faixa enquanto carregava
    source?.stop();
    const t = music.tracks[id];
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = t.loop_start;
    source.loopEnd = Math.min(t.loop_end, buffer.duration);
    source.connect(gain);
    source.start();
    $('toggle-music').title = `Música: ${t.name}`;
  }

  function apply() {
    if (!ctx) return;
    gain.gain.value = settings.music ? settings.musicVolume : 0;
    if (sfxGain) sfxGain.gain.value = settings.sound ? settings.soundVolume : 0;
    ctx.resume().catch(() => {});
    $('toggle-music').setAttribute('aria-pressed', String(settings.music));
    $('toggle-sound').setAttribute('aria-pressed', String(settings.sound));
    const volMusic = $('vol-music');
    const volSound = $('vol-sound');
    if (volMusic) volMusic.value = String(Math.round((settings.musicVolume ?? MUSIC_VOLUME) * 100));
    if (volSound) volSound.value = String(Math.round((settings.soundVolume ?? SFX_VOLUME) * 100));
  }

  // desbloqueio: o navegador só libera o áudio depois de uma interação
  const unlock = () => { ctx?.resume().catch(() => {}); };

  // efeitos sintetizados no estilo Game Boy (onda quadrada / ruído): [freq Hz, duração s]
  const SFX = {
    click: { wave: 'square', notes: [[1046, 0.035]] },
    map: { wave: 'square', notes: [[880, 0.045], [1318, 0.06]] },
    dex: { wave: 'square', notes: [[1046, 0.05], [1318, 0.05], [1568, 0.08]] },
    trainer: { wave: 'triangle', notes: [[880, 0.08], [1318, 0.14]] },
    bag: { noise: 0.12 },
  };
  function sfx(name) {
    if (!ctx || !settings.sound || !SFX[name]) return;
    ctx.resume().catch(() => {});
    const { wave, notes, noise } = SFX[name];
    let t = ctx.currentTime;
    if (noise) {
      const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * noise), ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();
      src.buffer = buf;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1200, t);
      filter.frequency.exponentialRampToValueAtTime(6000, t + noise);
      env.gain.setValueAtTime(0.9, t);
      env.gain.exponentialRampToValueAtTime(0.01, t + noise);
      src.connect(filter).connect(env).connect(sfxGain);
      src.start(t);
      return;
    }
    for (const [freq, dur] of notes) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0.5, t);
      env.gain.setValueAtTime(0.5, t + dur * 0.7);
      env.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(env).connect(sfxGain);
      osc.start(t);
      osc.stop(t + dur);
      t += dur;
    }
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }

  return {
    settings,
    sfx,
    init(data) {
      music = data;
      $('toggle-music').addEventListener('click', () => { settings.music = !settings.music; save(); apply(); });
      $('toggle-sound').addEventListener('click', () => { settings.sound = !settings.sound; save(); apply(); });
      const volMusic = $('vol-music');
      const volSound = $('vol-sound');
      if (volMusic) {
        volMusic.value = String(Math.round((settings.musicVolume ?? MUSIC_VOLUME) * 100));
        volMusic.addEventListener('input', (e) => {
          settings.musicVolume = Number(e.target.value) / 100;
          save();
          if (ctx) {
            gain.gain.value = settings.music ? settings.musicVolume : 0;
          }
        });
      }
      if (volSound) {
        volSound.value = String(Math.round((settings.soundVolume ?? SFX_VOLUME) * 100));
        volSound.addEventListener('input', (e) => {
          settings.soundVolume = Number(e.target.value) / 100;
          save();
          if (ctx && sfxGain) sfxGain.gain.value = settings.sound ? settings.soundVolume : 0;
        });
      }
      apply();
    },
    // cena 'intro' (telas antes do mapa) ou a seção do mapa onde o jogador está
    setScene(scene, location) {
      play(scene === 'map' ? music.sections[location] || music.intro : music.intro);
    },
  };
})();

let walkTimer;
function animateWalker(el, src) {
  clearInterval(walkTimer);
  el.dataset.src = src;
  const img = new Image();
  img.onload = () => {
    if (el.dataset.src !== src) return; // outro treinador foi escolhido antes de carregar
    const { naturalWidth: w, naturalHeight: h } = img;
    const animated = w >= OW_FRAMES * MIN_FRAME_W;
    const frameW = animated ? w / OW_FRAMES : w;
    el.style.backgroundImage = `url(${src})`;
    el.style.backgroundSize = `${w * SCALE}px ${h * SCALE}px`;
    el.style.backgroundPosition = '0 0';
    el.style.transform = '';
    el.style.width = `${frameW * SCALE}px`;
    el.style.height = `${h * SCALE}px`;
    if (!animated) return;
    let i = 0;
    const tick = () => {
      const [frame, flip] = TURN[i++ % TURN.length];
      el.style.backgroundPosition = `-${frame * frameW * SCALE}px 0`;
      el.style.transform = flip ? 'scaleX(-1)' : '';
    };
    tick();
    walkTimer = setInterval(tick, 600);
  };
  img.src = src;
}

// Sem retrato de batalha (front = null) mostra um "?".
function portraitHtml(t, big = false) {
  if (t.front) return `<img src="${t.front}" alt="${big ? t.name : ''}" width="64" height="64"${big ? '' : ' loading="lazy"'}>`;
  return `<span class="unknown" ${big ? `role="img" aria-label="${t.name} (sem retrato)"` : 'aria-hidden="true"'}>?</span>`;
}

const typeIcons = (types) =>
  types.map((t) => `<img class="type" src="assets/types/${t}.png" alt="${t}" title="${t}" width="32" height="12">`).join('');

// --- 1. treinador ---------------------------------------------------------------------

function setupTrainer(trainers, onContinue) {
  const byId = Object.fromEntries(trainers.map((t) => [t.id, t]));
  const player = loadPlayer();
  let selected = byId[player.trainer] ? player.trainer : DEFAULT_TRAINER;

  const nickname = $('nickname');
  nickname.value = player.nickname || '';

  // Grade paginada: quantos tiles cabem é calculado pelo espaço disponível, sem rolagem.
  const grid = $('grid');
  const groupSel = $('group');
  const groups = Object.entries(GROUP_LABELS).filter(([g]) => trainers.some((t) => t.group === g));
  groupSel.innerHTML = [['all', 'Todos'], ...groups].map(([g, label]) => `<option value="${g}">${label}</option>`).join('');
  let group = 'all';
  let page = 0;
  let perPage = 1;
  const tiles = {};

  const items = () => (group === 'all' ? trainers : trainers.filter((t) => t.group === group));
  const pages = () => Math.max(1, Math.ceil(items().length / perPage));

  function layout() {
    const tile = window.matchMedia('(max-width: 720px)').matches ? TILE_SM : TILE;
    const cols = Math.max(1, Math.floor((grid.clientWidth + GRID_GAP) / (tile.w + GRID_GAP)));
    const rows = Math.max(1, Math.floor((grid.clientHeight + GRID_GAP) / (tile.h + GRID_GAP)));
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    const first = page * perPage;
    perPage = cols * rows;
    page = Math.min(Math.floor(first / perPage), pages() - 1);
    draw();
  }

  function draw() {
    const list = items().slice(page * perPage, (page + 1) * perPage);
    grid.replaceChildren(...list.map((t) => {
      if (!tiles[t.id]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tile';
        btn.title = t.name;
        btn.innerHTML = `${portraitHtml(t)}<span>${t.name}</span>`;
        btn.addEventListener('click', () => select(t.id));
        tiles[t.id] = btn;
      }
      tiles[t.id].setAttribute('aria-pressed', String(t.id === selected));
      return tiles[t.id];
    }));
    groupSel.value = group;
    $('page').textContent = `${page + 1}/${pages()}`;
    $('prev').disabled = page === 0;
    $('next').disabled = page >= pages() - 1;
  }

  const go = (delta) => {
    const next = Math.min(Math.max(page + delta, 0), pages() - 1);
    if (next !== page) { page = next; draw(); }
  };
  $('prev').addEventListener('click', () => go(-1));
  $('next').addEventListener('click', () => go(1));
  groupSel.addEventListener('change', () => { group = groupSel.value; page = 0; draw(); });

  let touchX = null;
  grid.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  grid.addEventListener('touchend', (e) => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  });

  new ResizeObserver(layout).observe(grid);

  function select(id) {
    selected = id;
    const t = byId[id];
    $('portrait').innerHTML = portraitHtml(t, true);
    $('walker').setAttribute('aria-label', `${t.name} no mapa`);
    animateWalker($('walker'), t.overworld);
    for (const [tid, btn] of Object.entries(tiles)) btn.setAttribute('aria-pressed', String(tid === id));
    $('status').textContent = '';
  }

  // posiciona a grade no grupo/página do treinador salvo
  page = Math.floor(items().findIndex((t) => t.id === selected) / perPage);

  $('save').addEventListener('click', () => {
    const name = nickname.value.trim().toUpperCase();
    if (!name) {
      $('status').textContent = 'Digite um nickname.';
      nickname.focus();
      return;
    }
    const current = loadPlayer();
    const ok = savePlayer({
      ...current,
      id: current.id || newId(),
      nickname: name,
      trainer: selected,
      created_at: current.created_at || new Date().toISOString(),
    });
    if (!ok) {
      $('status').textContent = 'Não deu pra salvar neste navegador.';
      return;
    }
    onContinue();
  });

  select(selected);
}

// --- 2. pokémon inicial ----------------------------------------------------------------

function makePokemon(species, level, data) {
  const ivs = Object.fromEntries(['hp', 'atk', 'def', 'spa', 'spd', 'spe'].map((s) => [s, randInt(32)]));
  const known = species.learnset.level.filter(([lv]) => lv <= level).map(([, m]) => m);
  const moves = [...new Set(known)].slice(-4).map((name) => ({ name, pp: data.moves[name].pp }));
  const gender = species.gender_rate < 0 ? null : randInt(8) < species.gender_rate ? 'female' : 'male';
  return {
    uid: newId(),
    species: species.id,
    nickname: null,
    level,
    exp: data.growth[species.growth_rate][level - 1],
    shiny: randInt(SHINY_ODDS) === 0,
    gender,
    nature: data.natures[randInt(data.natures.length)].name,
    ability: species.abilities[randInt(species.abilities.length)],
    ivs,
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves,
    met_at: new Date().toISOString(),
  };
}

function setupStarter(data, onChosen) {
  const box = $('starters');
  let selected = null;
  const cards = {};

  for (const id of STARTERS) {
    const p = data.pokemon[id];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'starter';
    card.setAttribute('aria-pressed', 'false');
    card.innerHTML = `
      <img class="starter-img" src="${p.images.front}" alt="" width="64" height="64">
      <span class="starter-no">Nº ${String(p.id).padStart(3, '0')}</span>
      <strong class="starter-name">${p.display_name}</strong>
      <span class="types">${typeIcons(p.types)}</span>
      <span class="muted">${p.genus}</span>`;
    card.addEventListener('click', () => {
      selected = id;
      for (const [cid, c] of Object.entries(cards)) c.setAttribute('aria-pressed', String(Number(cid) === id));
      $('choose').disabled = false;
      playCry(p.cry);
    });
    cards[id] = card;
    box.appendChild(card);
  }

  $('back').addEventListener('click', () => showStep('trainer'));
  $('choose').addEventListener('click', () => {
    if (!selected) return;
    const player = loadPlayer();
    player.party = [makePokemon(data.pokemon[selected], STARTER_LEVEL, data)];
    player.starter = selected;
    savePlayer(player);
    onChosen();
  });
}

// --- 3. mapa de Kanto -----------------------------------------------------------------

function setupMap(trainers, data) {
  const { kanto, encounters, leaders } = data;
  const [mapW, mapH] = kanto.size;
  const { cols, rows, cell, x: gx, y: gy } = kanto.grid;
  const pct = (v, total) => `${(v / total) * 100}%`;
  const secName = (sec) => kanto.sections[sec].name;
  const cellSecs = (cx, cy) =>
    [kanto.layers.map[cy][cx], kanto.layers.dungeon[cy][cx]].filter((s) => s !== 'MAPSEC_NONE');

  // células clicáveis: uma por quadradinho da grade que tenha alguma seção
  const box = $('cells');
  const cells = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const secs = cellSecs(cx, cy);
      if (!secs.length) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell';
      btn.style.left = pct(gx + cx * cell, mapW);
      btn.style.top = pct(gy + cy * cell, mapH);
      btn.style.width = pct(cell, mapW);
      btn.style.height = pct(cell, mapH);
      btn.setAttribute('aria-label', secs.map(secName).join(' e '));
      btn.dataset.sec = secs[0];
      btn.addEventListener('mouseenter', () => hover(secs));
      btn.addEventListener('focus', () => hover(secs));
      btn.dataset.cx = cx;
      btn.dataset.cy = cy;
      btn.addEventListener('click', () => openArea(secs, btn));
      cells.push(btn);
      box.appendChild(btn);
    }
  }
  box.addEventListener('mouseleave', () => hover(null));

  function hover(secs) {
    for (const c of cells) c.classList.toggle('is-hover', !!secs && c.dataset.sec === secs[0]);
    $('map-hover').textContent = secs ? secs.map(secName).join(' · ') : '';
  }

  const here = () => `Você está em ${secName(loadPlayer().location || kanto.start)}`;

  const trainerById = (id) => trainers.find((x) => x.id === id) || trainers.find((x) => x.id === DEFAULT_TRAINER);

  // desenha o 1º quadro do overworld (olhando para baixo) em meia escala, com os pés no
  // centro da célula; dx desloca na horizontal (px do mapa)
  function placeSprite(el, overworld, [cx, cy], dx = 0) {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      const frameW = w >= OW_FRAMES * MIN_FRAME_W ? w / OW_FRAMES : w;
      const sw = frameW * OW_SCALE;
      const sh = h * OW_SCALE;
      el.style.backgroundImage = `url(${overworld})`;
      el.style.backgroundSize = `${(w / frameW) * 100}% 100%`;
      el.style.width = pct(sw, mapW);
      el.style.height = pct(sh, mapH);
      el.style.left = pct(gx + cx * cell + cell / 2 - sw / 2 + dx, mapW);
      el.style.top = pct(gy + cy * cell + cell / 2 + 1 - sh, mapH);
    };
    img.src = overworld;
  }

  // posição do jogador: a célula salva (se for da seção) ou a célula principal da seção
  const playerCell = (player) => {
    const sec = player.location || kanto.start;
    const c = player.cell;
    return c && cellSecs(c[0], c[1]).includes(sec) ? c : kanto.sections[sec].cell;
  };

  function placePlayer() {
    const player = loadPlayer();
    placeSprite($('player'), trainerById(player.trainer).overworld, playerCell(player));
    $('map-here').textContent = here();
  }

  // líderes no mapa: o de ginásio da cidade ou, no Indigo Plateau, o campeão; um pouco à
  // direita, para o jogador não cobrir quando estiver na mesma cidade
  for (const [sec, list] of Object.entries(leaders)) {
    const l = list.find((e) => e.role === 'gym') || list.find((e) => e.role === 'champion');
    const el = document.createElement('div');
    el.className = 'leader';
    el.title = `${LEADER_ROLES[l.role]}: ${l.name}`;
    $('map').insertBefore(el, $('player'));
    placeSprite(el, trainerById(l.trainer).overworld, kanto.sections[sec].cell, cell / 2);
  }

  // --- painel da área: abas com as áreas da célula (cidade, rota, caverna, andares) ---

  function options(secs) {
    const out = [];
    for (const sec of secs) {
      const { areas, special } = encounters[sec];
      if (areas.length <= 1) {
        out.push({ sec, first: true, label: secName(sec), area: areas[0], special, multi: false });
        continue;
      }
      // agrega todos os andares/áreas em uma única visão (evita clicar item por item)
      out.push({ sec, first: true, label: secName(sec), areas, special, multi: true });
    }
    return out;
  }

  let openCell = null;
  let selected = null; // aba aberta no painel
  function openArea(secs, btn) {
    openCell?.classList.remove('is-open');
    openCell = btn;
    btn.classList.add('is-open');
    $('map-area').classList.add('is-dim');
    $('map').inert = true; // com o painel aberto o mapa não recebe clique, hover nem foco
    const opts = options(secs);
    $('area-title').textContent = secs.map(secName).join(' · ');
    // áreas do mesmo lugar (cidade, rota, caverna, andares) num select; some se houver só uma
    const pick = $('area-option');
    $('area-pick').hidden = opts.length < 2;
    pick.replaceChildren(...opts.map((o, i) => new Option(o.label, i)));
    pick.onchange = () => show(Number(pick.value));
    const show = (i) => {
      pick.value = i;
      selected = opts[i];
      renderArea(selected);
      renderGo();
    };
    show(0);
    $('area').hidden = false;
  }

  function closeArea() {
    $('area').hidden = true;
    $('map-area').classList.remove('is-dim');
    $('map').inert = false;
    openCell?.classList.remove('is-open');
    openCell = null;
  }

  // botão de viajar para a seção da aba aberta
  function renderGo() {
    const isHere = (loadPlayer().location || kanto.start) === selected.sec;
    $('area-go').disabled = isHere;
    $('area-go').textContent = isHere ? 'Você está aqui' : `Ir para ${secName(selected.sec)}`;
  }
  $('area-go').addEventListener('click', () => {
    if (!selected || !openCell) return;
    const cellXY = [Number(openCell.dataset.cx), Number(openCell.dataset.cy)];
    savePlayer({ ...loadPlayer(), location: selected.sec, cell: cellXY });
    closeArea();
    placePlayer();
    sound.setScene('map', selected.sec);
  });
  $('area-close').addEventListener('click', closeArea);
  // clique no mapa escurecido (fora do painel) só fecha o painel. Com o mapa inerte, esse
  // clique chega direto no map-area; os que vêm de dentro do mapa são o que abriu o painel.
  $('map-area').addEventListener('click', (e) => {
    if ($('area').hidden || $('area').contains(e.target) || $('map').contains(e.target)) return;
    closeArea();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeArea(); });

  const versionTag = (versions) => {
    if (!versions) return ''; // aparece em todas as versões
    return VERSION_GROUPS.map(({ tag, cls, versions: group }) => {
      const has = group.filter((v) => versions.includes(v));
      if (has.length === group.length) return `<span class="ver ver-${cls}">${tag}</span>`;
      return has.map((v) => `<span class="ver ver-${v}">${VERSION_TAGS[v]}</span>`).join('');
    }).join('');
  };
  const levels = (min, max) => (min === max ? `Nv. ${min}` : `Nv. ${min}–${max}`);
  // chance igual em todas as versões: "40%"; senão a faixa entre elas: "5–35%"
  const chance = (c) => {
    const vals = Object.values(c);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return lo === hi ? `${lo}%` : `${lo}–${hi}%`;
  };
  const chanceTitle = (c) =>
    Object.entries(c).map(([v, x]) => `${VERSION_TAGS[v]} ${x}%`).join(' · ');
  const monHtml = (id, line1, line2, versions, hint) => {
    const p = data.pokemon[id];
    return `<li class="mon" title="${p.display_name}">
      <span class="picon" style="background-image:url(${p.images.icon})"></span>
      <span class="mon-name">${p.display_name}</span>
      <span class="mon-info"${hint ? ` title="${hint}"` : ''}><span class="nw">${line1}</span>${line2 ? ` · <span class="nw">${line2}</span>` : ''}</span>
      ${versions ? `<span class="mon-vers">${versionTag(versions)}</span>` : ''}</li>`;
  };

  const leaderHtml = (l) => {
    const t = trainerById(l.trainer);
    const starter = loadPlayer().party?.[0]?.species;
    const team = l.team || l.teams[RIVAL_STARTER[starter] || 7];
    return `<li class="leader-card">
      <span class="leader-pic">${portraitHtml(t)}</span>
      <span class="leader-info">
        <span class="leader-name">${l.name}${l.type ? typeIcons([l.type]) : ''}</span>
        <span class="mon-info">${LEADER_ROLES[l.role]}${l.badge ? ` · ${l.badge}` : ''}</span>
        <span class="leader-team">${team.map((m) => {
          const p = data.pokemon[m.id];
          return `<span class="team-mon" title="${p.display_name} Nv. ${m.level}">
            <span class="picon" style="background-image:url(${p.images.icon})"></span><small>${m.level}</small></span>`;
        }).join('')}</span>
      </span></li>`;
  };

  function renderArea(opt) {
    const groups = [];
    const list = opt.first && leaders[opt.sec];
    if (list) {
      const title = list[0].role === 'gym' ? 'Ginásio' : 'Pokémon League';
      groups.push(`<h3>${title}</h3><ul class="leaders">${list.map(leaderHtml).join('')}</ul>`);
    }
    if (opt.multi) {
      for (const area of opt.areas) {
        const hasMons = Object.values(METHODS).some((_, i) => (area.methods[Object.keys(METHODS)[i]] || []).length);
        const areaLabel = area.name || '';
        if (areaLabel) groups.push(`<h3 class="subarea">${areaLabel}</h3>`);
        for (const [key, label] of Object.entries(METHODS)) {
          const mons = area.methods?.[key];
          if (!mons?.length) continue;
          groups.push(`<h3>${label}</h3><ul class="mons">${mons.map((m) =>
            monHtml(m.id, levels(m.min, m.max), chance(m.chance), m.versions, chanceTitle(m.chance))).join('')}</ul>`);
        }
      }
      if (opt.special?.length) {
        groups.push(`<h3>Especiais</h3><ul class="mons">${opt.special.map((s) =>
          monHtml(s.id, SPECIAL_METHODS[s.method] || s.method, `Nv. ${s.level}`, s.versions)).join('')}</ul>`);
      }
    } else {
      const area = opt.area;
      for (const [key, label] of Object.entries(METHODS)) {
        const mons = area?.methods?.[key];
        if (!mons?.length) continue;
        groups.push(`<h3>${label}</h3><ul class="mons">${mons.map((m) =>
          monHtml(m.id, levels(m.min, m.max), chance(m.chance), m.versions, chanceTitle(m.chance))).join('')}</ul>`);
      }
      if (opt.special?.length) {
        groups.push(`<h3>Especiais</h3><ul class="mons">${opt.special.map((s) =>
          monHtml(s.id, SPECIAL_METHODS[s.method] || s.method, `Nv. ${s.level}`, s.versions)).join('')}</ul>`);
      }
    }
    $('area-body').innerHTML = groups.join('') || '<p class="muted">Nenhum Pokémon por aqui.</p>';
  }

  return {
    show: () => {
      closeArea();
      placePlayer();
      showStep('map');
      sound.setScene('map', loadPlayer().location || kanto.start);
    },
  };
}

// --- 4. menu: Time, Pokédex, Mochila e Treinador (substituem o mapa no centro) --------

const VIEW_SUBTITLES = {
  map: SUBTITLES.map,
  team: 'Seu time.',
  dex: 'Pokédex de Kanto.',
  bag: 'Mochila.',
  trainer: 'Cartão de treinador.',
};
const STARTING_BAG = { 'poke-ball': 5, potion: 1 };
const STARTING_MONEY = 3000;
const BADGE_COUNT = 8;
const BAG_POCKETS = { items: 'Itens', poke_balls: 'Poké Balls', berry_pouch: 'Frutas' };
const STAT_NAMES = { hp: 'HP', atk: 'Ataque', def: 'Defesa', spa: 'At. Esp.', spd: 'Def. Esp.', spe: 'Velocidade' };

// completa os dados de progresso de saves antigos (e de jogos novos)
function withProgress(player) {
  const p = { ...player };
  const party = (p.party || []).map((m) => m.species);
  const shinies = (p.party || []).filter((m) => m.shiny).map((m) => m.species);
  // Pokédex: espécies capturadas e as que já teve shiny (libera a versão shiny no detalhe)
  p.dex = {
    caught: [...new Set([...(p.dex?.caught || []), ...party])],
    shiny: [...new Set([...(p.dex?.shiny || []), ...shinies])],
  };
  p.bag ??= { ...STARTING_BAG };
  p.money ??= STARTING_MONEY;
  p.trainer_no ??= randInt(65536);
  p.badges ??= [];
  return p;
}

// fórmula de atributos da 3ª geração
function calcStats(mon, species, nature) {
  const out = {};
  for (const key of Object.keys(STAT_NAMES)) {
    const core = Math.floor(((2 * species.stats[key] + (mon.ivs?.[key] ?? 0) + Math.floor((mon.evs?.[key] ?? 0) / 4)) * mon.level) / 100);
    if (key === 'hp') { out.hp = core + mon.level + 10; continue; }
    const mult = nature?.up === key && nature?.down !== key ? 1.1 : nature?.down === key && nature?.up !== key ? 0.9 : 1;
    out[key] = Math.floor((core + 5) * mult);
  }
  return out;
}

const pad3 = (n) => String(n).padStart(3, '0');

function setupMenu(trainers, data) {
  const views = ['map', 'team', 'dex', 'bag', 'trainer'];
  const buttons = [...document.querySelectorAll('[data-view]')];
  let current = 'map';

  function showView(name, quiet = false) {
    current = name;
    for (const v of views) $(`view-${v}`).hidden = v !== name;
    for (const b of buttons) b.toggleAttribute('aria-current', b.dataset.view === name);
    $('subtitle').textContent = VIEW_SUBTITLES[name];
    if (name === 'team') renderTeam();
    if (name === 'dex') renderDex();
    if (name === 'bag') renderBag();
    if (name === 'trainer') renderTrainer();
    if (quiet) return;
    if (name === 'team') {
      const lead = loadPlayer().party?.[0];
      if (lead) playCry(data.pokemon[lead.species].cry); // o Time abre com o cry do 1º Pokémon
    } else sound.sfx(name);
  }
  for (const b of buttons) b.addEventListener('click', () => showView(b.dataset.view));

  // --- Time: lista do grupo à esquerda, resumo do selecionado à direita ---
  let teamSel = 0;
  function renderTeam() {
    const player = loadPlayer();
    const party = player.party || [];
    teamSel = Math.min(teamSel, Math.max(0, party.length - 1));
    const slots = [...Array(6)].map((_, i) => {
      const mon = party[i];
      if (!mon) return '<li class="slot slot-empty" aria-hidden="true"></li>';
      const p = data.pokemon[mon.species];
      return `<li><button type="button" class="slot" data-i="${i}" aria-pressed="${i === teamSel}">
        <span class="picon" style="background-image:url(${p.images.icon})"></span>
        <span class="slot-name">${mon.nickname || p.display_name}</span>
        <span class="slot-lv">Nv. ${mon.level}</span></button></li>`;
    }).join('');
    const mon = party[teamSel];
    $('view-team').innerHTML = `
      <div class="view-bar"><span class="view-title">Time</span><span class="view-title">${party.length}/6</span></div>
      <div class="team-body"><ul class="slots">${slots}</ul>${mon ? summaryHtml(mon) : ''}</div>`;
    $('view-team').querySelectorAll('.slot[data-i]').forEach((b) => b.addEventListener('click', () => {
      teamSel = Number(b.dataset.i);
      sound.sfx('click');
      renderTeam();
    }));
  }

  function summaryHtml(mon) {
    const p = data.pokemon[mon.species];
    const nature = data.natures.find((n) => n.name === mon.nature);
    const ability = data.abilities[mon.ability];
    const stats = calcStats(mon, p, nature);
    const growth = data.growth[p.growth_rate];
    const lo = growth[mon.level - 1];
    const hi = growth[Math.min(mon.level, growth.length - 1)];
    const expPct = hi > lo ? Math.round(((mon.exp - lo) / (hi - lo)) * 100) : 100;
    const gender = mon.gender === 'female' ? '<span class="g-f">♀</span>' : mon.gender === 'male' ? '<span class="g-m">♂</span>' : '';
    const statRows = Object.entries(STAT_NAMES).map(([k, label]) => {
      const cls = nature?.up === k && nature?.down !== k ? 'up' : nature?.down === k && nature?.up !== k ? 'down' : '';
      return `<tr class="${cls}"><th>${label}</th><td>${stats[k]}</td></tr>`;
    }).join('');
    const moves = mon.moves.map((m) => {
      const mv = data.moves[m.name];
      return `<li>${typeIcons([mv.type])}<span class="mv-name">${mv.display_name}</span>
        <span class="mv-pp">PP ${m.pp}/${mv.pp}</span></li>`;
    }).join('');
    return `<div class="summary">
      <div class="sum-head">
        <img class="sum-sprite" src="${mon.shiny ? p.images.shiny : p.images.front}" alt="" width="64" height="64">
        <div class="sum-id">
          <span class="dex-no">Nº ${pad3(p.id)}${mon.shiny ? ' · ✨' : ''}</span>
          <strong class="sum-name">${mon.nickname || p.display_name} ${gender}</strong>
          <span class="types">${typeIcons(p.types)}</span>
          <span class="muted">Nv. ${mon.level} · ${nature?.display_name ?? ''}</span>
          <span class="bar" title="Exp. ${mon.exp} (próximo nível: ${hi})"><span style="width:${expPct}%"></span></span>
        </div>
      </div>
      <div class="sum-cols">
        <table class="stats"><tbody>${statRows}</tbody></table>
        <div class="sum-side">
          <p class="sum-ability"><strong>${ability?.display_name ?? mon.ability}</strong> <span class="muted">${ability?.description ?? ''}</span></p>
          <ul class="moves">${moves}</ul>
        </div>
      </div></div>`;
  }

  // --- Pokédex: grade com rolagem + detalhe ---
  // Só os capturados abrem o detalhe (e tocam o cry); a versão shiny aparece se o
  // jogador já teve um shiny daquela espécie.
  let dexSel = null;
  let dexShiny = false;
  const grid = $('dex-grid');
  const allIds = Object.keys(data.pokemon).map(Number).sort((a, b) => a - b);

  // onde cada Pokémon aparece no mapa (selvagem ou especial), pelo nome do lugar
  const whereFound = {};
  for (const [sec, { areas, special }] of Object.entries(data.encounters)) {
    const add = (id) => (whereFound[id] ??= new Set()).add(data.kanto.sections[sec].name);
    for (const a of areas) for (const ms of Object.values(a.methods)) ms.forEach((m) => add(m.id));
    special.forEach((x) => add(x.id));
  }

  // os 151 botões são criados uma vez; depois só o estado (visto/capturado/selecionado) muda
  grid.innerHTML = allIds.map((id) => `<button type="button" class="dex-tile" data-id="${id}">
    <span class="picon" style="background-image:url(${data.pokemon[id].images.icon})"></span>
    <span class="dex-no">${pad3(id)}</span></button>`).join('');
  const tiles = Object.fromEntries([...grid.children].map((b) => [b.dataset.id, b]));
  grid.addEventListener('click', (e) => {
    const tile = e.target.closest('.dex-tile');
    if (!tile) return;
    const id = Number(tile.dataset.id);
    if (!withProgress(loadPlayer()).dex.caught.includes(id)) return; // não capturado: nada
    if (id !== dexSel) dexShiny = false;
    dexSel = id;
    playCry(data.pokemon[id].cry);
    drawDex();
    drawDexDetail();
    $('view-dex').classList.add('has-detail');
  });

  function drawDex() {
    const { dex } = withProgress(loadPlayer());
    for (const id of allIds) {
      const p = data.pokemon[id];
      const caught = dex.caught.includes(id);
      const t = tiles[id];
      t.classList.toggle('locked', !caught);
      t.disabled = !caught;
      t.setAttribute('aria-pressed', String(id === dexSel));
      t.title = caught ? p.display_name : '???';
    }
    $('dex-count').textContent = `${dex.caught.length}/${allIds.length}`;
  }

  function drawDexDetail() {
    const box = $('dex-detail');
    const { dex } = withProgress(loadPlayer());
    if (!dexSel || !dex.caught.includes(dexSel)) {
      box.innerHTML = '<p class="muted">Escolha um Pokémon capturado.</p>';
      return;
    }
    const p = data.pokemon[dexSel];
    const where = [...(whereFound[p.id] || [])];
    const hasShiny = dex.shiny.includes(dexSel);
    const shiny = hasShiny && dexShiny;
    const toggle = hasShiny
      ? `<div class="seg" role="group" aria-label="Versão">
          <button type="button" class="tab" data-shiny="0" aria-pressed="${!shiny}">Normal</button>
          <button type="button" class="tab" data-shiny="1" aria-pressed="${shiny}">Shiny</button></div>`
      : '';
    box.innerHTML = `<button type="button" class="pager-btn dex-close" aria-label="Fechar">✕</button>
      <img class="dex-sprite" src="${shiny ? p.images.shiny : p.images.front}" alt="${p.display_name}${shiny ? ' (shiny)' : ''}" width="64" height="64">
      ${toggle}
      <span class="dex-no">Nº ${pad3(p.id)}</span>
      <strong class="dex-name">${p.display_name}</strong>
      <span class="types">${typeIcons(p.types)}</span>
      <span class="muted">${p.genus} · ${p.height_m} m · ${p.weight_kg} kg</span>
      <p class="dex-entry">${p.dex_entry ?? ''}</p>
      <p class="muted"><strong>Onde encontrar:</strong> ${where.length ? where.join(', ') : 'evolução'}</p>`;
    box.querySelector('.dex-close').addEventListener('click', () => $('view-dex').classList.remove('has-detail'));
    box.querySelectorAll('[data-shiny]').forEach((b) => b.addEventListener('click', () => {
      dexShiny = b.dataset.shiny === '1';
      sound.sfx('click');
      drawDexDetail();
    }));
  }

  function renderDex() {
    drawDex();
    drawDexDetail();
  }

  // --- Mochila: bolsos, lista de itens e descrição ---
  let pocket = 'items';
  let bagSel = null;
  function renderBag() {
    const { bag, money } = withProgress(loadPlayer());
    $('bag-money').textContent = `₽ ${money.toLocaleString('pt-BR')}`;
    $('bag-pockets').innerHTML = Object.entries(BAG_POCKETS).map(([k, label]) =>
      `<button type="button" class="tab" role="tab" data-pocket="${k}" aria-selected="${k === pocket}">${label}</button>`).join('');
    $('bag-pockets').querySelectorAll('[data-pocket]').forEach((b) => b.addEventListener('click', () => {
      pocket = b.dataset.pocket;
      bagSel = null;
      sound.sfx('click');
      renderBag();
    }));
    const items = Object.entries(bag).filter(([name, qty]) => qty > 0 && data.items[name]?.pocket === pocket);
    $('bag-list').innerHTML = items.length
      ? items.map(([name, qty]) => {
        const it = data.items[name];
        return `<li><button type="button" class="bag-item" data-item="${name}" aria-pressed="${name === bagSel}">
          ${it.image ? `<img src="${it.image}" alt="" width="24" height="24">` : '<span></span>'}
          <span class="bag-name">${it.display_name}</span><span class="bag-qty">×${qty}</span></button></li>`;
      }).join('')
      : '<li class="muted">Vazio.</li>';
    $('bag-list').querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => {
      bagSel = b.dataset.item;
      sound.sfx('click');
      renderBag();
    }));
    const it = data.items[bagSel];
    $('bag-detail').innerHTML = it
      ? `${it.image ? `<img src="${it.image}" alt="" width="24" height="24" class="bag-icon">` : ''}
        <strong>${it.display_name}</strong><p>${it.description ?? ''}</p>
        <p class="muted">${it.effect ?? ''}</p>${it.price ? `<p class="muted">Preço: ₽ ${it.price}</p>` : ''}`
      : '<p class="muted">Escolha um item.</p>';
  }

  // --- Cartão de treinador ---
  function renderTrainer() {
    const player = withProgress(loadPlayer());
    const t = trainers.find((x) => x.id === player.trainer) || trainers.find((x) => x.id === DEFAULT_TRAINER);
    const gyms = Object.values(data.leaders).flat().filter((l) => l.role === 'gym').sort((a, b) => a.order - b.order);
    const since = player.created_at ? new Date(player.created_at).toLocaleDateString('pt-BR') : '—';
    const badges = gyms.map((g) => {
      const got = player.badges.includes(g.order);
      return `<li class="badge${got ? '' : ' missing'}" title="${g.badge} · ${g.name}${got ? '' : ' (não obtida)'}">
        <img src="${g.badge_icon}" alt="${g.badge}" width="16" height="16"></li>`;
    }).join('');
    $('view-trainer').innerHTML = `
      <div class="view-bar"><span class="view-title">Cartão de treinador</span>
        <span class="view-title">Nº ID ${String(player.trainer_no).padStart(5, '0')}</span></div>
      <div class="card-body">
        <dl class="card-info">
          <dt>Nome</dt><dd>${player.nickname}</dd>
          <dt>Dinheiro</dt><dd>₽ ${player.money.toLocaleString('pt-BR')}</dd>
          <dt>Pokédex</dt><dd>${player.dex.caught.length}</dd>
          <dt>Insígnias</dt><dd>${player.badges.length}/${BADGE_COUNT}</dd>
          <dt>Início</dt><dd>${since}</dd>
        </dl>
        <div class="card-pic">${portraitHtml(t, true)}</div>
      </div>
      <ul class="badges">${badges}</ul>`;
  }

  return { showView };
}

// --- início ----------------------------------------------------------------------------

async function main() {
  const [trainers, pokemon, moves, natures, growth, kanto, encounters, leaders, music, abilities, items] = await Promise.all([
    getJson('data/trainers.json'),
    getJson('data/pokemon.json'),
    getJson('data/moves.json'),
    getJson('data/natures.json'),
    getJson('data/growth_rates.json'),
    getJson('data/kanto_map.json'),
    getJson('data/encounters.json'),
    getJson('data/leaders.json'),
    getJson('data/music.json'),
    getJson('data/abilities.json'),
    getJson('data/items.json'),
  ]);
  sound.init(music);
  const data = {
    pokemon: Object.fromEntries(pokemon.map((p) => [p.id, p])),
    moves: Object.fromEntries(moves.map((m) => [m.name, m])),
    natures,
    growth,
    kanto,
    encounters,
    leaders,
    abilities: Object.fromEntries(abilities.map((a) => [a.name, a])),
    items: Object.fromEntries(items.map((i) => [i.name, i])),
  };

  const map = setupMap(trainers, data);
  const menu = setupMenu(trainers, data);
  // escolheu o inicial: a jornada começa na cidade inicial
  const startJourney = () => {
    const player = loadPlayer();
    savePlayer(withProgress({ ...player, location: kanto.sections[player.location] ? player.location : kanto.start }));
    map.show();
    menu.showView('map', true);
  };
  setupTrainer(trainers, () => showStep('starter'));
  setupStarter(data, startJourney);

  const reset = () => {
    if (!confirm('Começar um novo jogo? Seu treinador e seu Pokémon atuais serão apagados.')) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    location.reload();
  };
  $('reset-map').addEventListener('click', reset);

  const player = loadPlayer();
  const hasParty = player.party?.length && data.pokemon[player.party[0].species];
  if (hasParty) startJourney();
  else if (player.id && player.nickname) showStep('starter');
  else showStep('trainer');
}

main().catch(() => { $('status').textContent = 'Não foi possível carregar os dados.'; });
