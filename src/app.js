const STORAGE_KEY = 'pokepoke.player';
const SETTINGS_KEY = 'pokepoke.settings';
const MUSIC_VOLUME = 0.45;
const SFX_VOLUME = 0.18;
const DEFAULT_TRAINER = 'red';
const STARTERS = [1, 4, 7, 25];
const STARTER_LEVEL = 5;
const GROUP_LABELS = {
  protagonist: 'Protagonistas',
  rival: 'Rival e professor',
  elite_four: 'Elite dos Quatro',
  leader: 'Líderes de ginásio',
  class: 'Classes de treinador',
  story: 'Personagens',
  npc: 'NPCs',
};
const SUBTITLES = {
  trainer: 'Escolha seu nome e seu treinador.',
  starter: 'Agora escolha seu primeiro Pokémon.',
  map: 'Escolha um lugar no mapa.',
};
const METHODS = {
  grass: 'Grama',
  surf: 'Surf',
  old_rod: 'Vara Velha',
  good_rod: 'Vara Boa',
  super_rod: 'Super Vara',
  rock_smash: 'Quebra-Pedra',
};
const SPECIAL_METHODS = { gift: 'Presente', shop: 'Loja', 'npc-trade': 'Troca', static: 'Encontro fixo', pokeflute: 'Selvagem raro', rare: 'Selvagem raro', event: 'Evento' };
// etiquetas de versão (Red/Blue/Yellow); sem etiqueta quando aparece nas três
const VERSION_GROUPS = [{ tag: 'RBY', cls: 'rby', versions: ['red', 'blue', 'yellow'] }];
const VERSION_TAGS = { red: 'R', blue: 'B', yellow: 'Y' };
const LEADER_ROLES = { gym: 'Líder de ginásio', elite_four: 'Elite dos Quatro', champion: 'Campeão' };
// o rival escolhe o inicial com vantagem sobre o do jogador (Pikachu: fica com o Squirtle)
const RIVAL_STARTER = { 1: 4, 4: 7, 7: 1, 25: 7 };
// o rival (Campeão da Liga): personagem bonzinho enfrenta o Blue; maldoso (a Equipe Rocket),
// o Red. Quem joga com o próprio Blue também enfrenta o Red (não luta contra si mesmo)
const EVIL_TRAINERS = ['leader_giovanni', 'rocket_grunt_f', 'rocket_grunt_m'];
const RED_RIVAL_FOR = [...EVIL_TRAINERS, 'rival_late'];
function rivalFor(l, player, trainers) {
  if (l.role !== 'champion' || !RED_RIVAL_FOR.includes(player.trainer)) return l;
  return { ...l, trainer: 'red', name: trainers.find((t) => t.id === 'red')?.name ?? l.name };
}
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

function showStep(name) {
  $('reset-map').hidden = name !== 'map'; // resetar só faz sentido com o jogo começado
  for (const s of ['trainer', 'starter', 'map']) $(`step-${s}`).hidden = s !== name;
  $('subtitle').textContent = SUBTITLES[name];
  if (name !== 'map') sound.setScene('intro');
  window.scrollTo(0, 0);
}

// aviso curto que some sozinho (level up, captura, time desmaiado…)
// avisos na linha dos ícones do menu: cada um com a cor do tipo (good: verde, bad: vermelho,
// info: neutro), um ícone e o tempo pelo tamanho do texto; clicar fecha. Vários ao mesmo tempo
// ficam sobrepostos no mesmo lugar, o mais novo por cima (some e aparece o de baixo); no máximo
// TOAST_MAX guardados (o mais antigo sai)
const TOAST_MAX = 4;
const TOAST_ICONS = { good: '✓', bad: '!', info: 'i' };
function toast(text, kind = 'info') {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast-icon" aria-hidden="true">${TOAST_ICONS[kind] ?? 'i'}</span><span class="toast-text"></span>`;
  el.querySelector('.toast-text').textContent = text;
  el.title = text; // o texto inteiro, se não couber nas 2 linhas
  const ms = Math.min(7000, 3000 + text.length * 45);
  el.style.setProperty('--life', `${ms}ms`);
  const close = () => {
    if (el.classList.contains('is-out')) return;
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 250);
  };
  el.addEventListener('click', close);
  setTimeout(close, ms);
  box.append(el); // o último na ordem é o que fica por cima
  [...box.children].slice(0, -TOAST_MAX).forEach((old) => old.remove());
}

function playCry(src) {
  if (!sound.settings.sound) return;
  const audio = new Audio(src);
  audio.volume = sound.settings.soundLevel; // no meio da barra (0.5) é o volume original
  audio.play().catch(() => {});
}
// grito do Pokémon; se for shiny, o brilho (SHINY_SOUND) toca junto
function playMonCry(mon, species) {
  playCry(species.cry);
  if (mon.shiny) playCry(SHINY_SOUND);
}

// --- áudio: música de fundo e liga/desliga de música e sons --------------------------
// Antes do mapa toca a música inicial; no mapa, a música do lugar onde o jogador está.
// Web Audio repete o trecho [loop_start, loop_end] de cada faixa sem emenda. Tenta tocar
// já ao carregar; se o navegador bloquear, começa no primeiro clique/tecla.

const sound = (() => {
  // níveis das barras de volume (0–1): no meio (0.5) ficam os volumes padrão, no topo o dobro
  let settings = { music: true, sound: true, musicLevel: 0.5, soundLevel: 0.5 };
  try { settings = { ...settings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch {}
  const save = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {} };

  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = Ctx ? new Ctx() : null;
  const gain = ctx?.createGain();
  gain?.connect(ctx.destination);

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
    // o contexto segue ativo com a música desligada: os efeitos sonoros usam o mesmo
    gain.gain.value = settings.music ? settings.musicLevel * 2 * MUSIC_VOLUME : 0;
    sfxGain.gain.value = settings.soundLevel * 2 * SFX_VOLUME;
    ctx.resume().catch(() => {});
    // com a barra no zero o botão aparece desligado (não está tocando nada)
    $('toggle-music').setAttribute('aria-pressed', String(settings.music && settings.musicLevel > 0));
    $('toggle-sound').setAttribute('aria-pressed', String(settings.sound && settings.soundLevel > 0));
    for (const [id, level] of [['vol-music', settings.musicLevel], ['vol-sound', settings.soundLevel]]) {
      $(id).value = Math.round(level * 100);
      $(id).style.setProperty('--v', level); // parte preenchida da barra
    }
  }

  // desbloqueio: o navegador só libera o áudio depois de uma interação
  const unlock = () => { ctx?.resume().catch(() => {}); };

  // efeitos sintetizados no estilo Game Boy (onda quadrada): [freq Hz, duração s]
  const sfxGain = ctx?.createGain();
  sfxGain?.connect(ctx.destination);
  const SFX = {
    click: { wave: 'square', notes: [[1046, 0.035]] },
    menu: { wave: 'square', notes: [[880, 0.045], [1318, 0.06]] }, // qualquer opção do menu lateral
  };
  function sfx(name) {
    if (!ctx || !settings.sound || !SFX[name]) return;
    ctx.resume().catch(() => {});
    const { wave, notes } = SFX[name];
    let t = ctx.currentTime;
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
      // ligar com a barra no zero não teria som: volta para o meio
      const toggle = (on, level) => $(`toggle-${on}`).addEventListener('click', () => {
        settings[on] = !(settings[on] && settings[level] > 0);
        if (settings[on] && settings[level] === 0) settings[level] = 0.5;
        save();
        apply();
      });
      toggle('music', 'musicLevel');
      toggle('sound', 'soundLevel');
      // mexer na barra também liga o canal, senão o ajuste não teria efeito audível
      const slider = (id, on, level) => $(id).addEventListener('input', (e) => {
        settings[level] = Number(e.target.value) / 100;
        settings[on] = true;
        save();
        apply();
      });
      slider('vol-music', 'music', 'musicLevel');
      slider('vol-sound', 'sound', 'soundLevel');
      apply();
    },
    // cena 'intro' (telas antes do mapa), 'map' ou 'battle', com a seção onde o jogador está
    setScene(scene, location) {
      if (scene === 'battle') return play(music.battle || music.sections[location] || music.intro);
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

// treinador: retrato, nível e XP até o próximo nível (cabeçalho do mapa e da batalha)
// barra de XP: outra cor (e a dica) quando chegou no limite de nível da área com a XP cheia
// (cheia: quem já estava acima do limite também não sobe mais ali)
const xpBar = (capped, width, title, cls = '') =>
  `<span class="bar${cls}${capped ? ' capped' : ''}" title="${capped ? 'Limite de nível da área: não ganha mais XP aqui' : title}"><span style="width:${capped ? '100%' : width}"></span></span>`;

// `cap`: limite de nível da área (a da batalha ou onde o jogador está)
function trainerChipHtml(player, trainers, data, cap = levelCap(player.location || data.kanto.start, null)) {
  const t = trainers.find((x) => x.id === player.trainer) || trainers.find((x) => x.id === DEFAULT_TRAINER);
  const table = data.growth[PLAYER_GROWTH];
  const exp = player.trainer_exp ?? 0;
  const lv = trainerLevel(exp, data.growth);
  const lo = table[lv - 1];
  const hi = table[Math.min(lv, table.length - 1)];
  const fill = hi > lo ? Math.min(100, ((exp - lo) / (hi - lo)) * 100) : 100;
  return `${t.front ? `<img src="${t.front}" alt="" width="28" height="28">` : ''}
    <span class="tc-info"><span>Nv. ${lv} de Treinador</span>
      ${xpBar(trainerCapped(exp, data.growth, cap), `${fill}%`, `${exp.toLocaleString('pt-BR')} XP`)}
      <span class="muted">${exp.toLocaleString('pt-BR')} XP</span></span>`;
}

// nome de cada tipo em português (vem do pt_br.json ao carregar)
let TYPE_LABELS = {};
// etiqueta colorida do tipo, com o nome em português (as imagens do jogo têm o texto em inglês)
const typeBadge = (t) => `<span class="type-badge t-${t}">${TYPE_LABELS[t] ?? t}</span>`;
const typeIcons = (types) => types.map(typeBadge).join('');
// "★★★☆☆" da qualidade dos IVs (a nota de 1 a 5)
const starsHtml = (n) => `<span class="iv-stars" title="Qualidade (IVs): ${n} de 5" aria-label="${n} de 5 estrelas">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`;
// selo do status (DOR, ENV, QUE, PAR, CON), que fica no Pokémon até o Centro ou um item
const statusBadge = (mon) => (mon.status
  ? ` <span class="status-badge st-${mon.status.id}" title="${STATUS[mon.status.id].name}">${STATUS[mon.status.id].label}</span>` : '');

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

  // Enter no campo do apelido = Continuar
  nickname.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    $('save').click();
  });
  $('save').addEventListener('click', () => {
    const name = nickname.value.trim().toUpperCase();
    if (!name) {
      $('status').textContent = 'Digite um apelido.';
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
    player.party = [{ ...createPokemon(data.pokemon[selected], STARTER_LEVEL, data), gift: true }];
    player.starter = selected;
    savePlayer(player);
    onChosen();
  });
}

// --- 3. mapa -----------------------------------------------------------------

function setupMap(trainers, data, { onArrive, onShop, onChallenge }) {
  const { kanto, encounters, leaders } = data;
  const [mapW, mapH] = kanto.size;
  const { cols, rows, cell, x: gx, y: gy } = kanto.grid;
  const pct = (v, total) => `${(v / total) * 100}%`;
  const secName = (sec) => kanto.sections[sec].name;
  const cellSecs = (cx, cy) =>
    [kanto.layers.map[cy][cx], kanto.layers.dungeon[cy][cx]].filter((s) => s !== 'MAPSEC_NONE');
  // lugar bloqueado no meio do caminho (como a Diglett's Cave ao lado da Rota 2): não é cidade e
  // encosta (no mapa) num lugar já liberado. O aviso dele diz para seguir e voltar depois
  const onTheWay = (sec, p) => {
    if (TOWN_LEVELS[sec]) return false; // cidade é destino, não desvio
    if (badgeFor(sec) === 8) return false; // Rota 23 e Victory Road: o caminho final para a Liga, não desvio
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!cellSecs(cx, cy).includes(sec)) continue;
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          if (cellSecs(x, y).some((n) => n !== sec && isUnlocked(n, p, data.growth))) return true;
        }
      }
    }
    return false;
  };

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
      btn.dataset.secs = secs.join(' ');
      btn.addEventListener('mouseenter', () => hover(btn));
      btn.addEventListener('focus', () => hover(btn));
      btn.dataset.cx = cx;
      btn.dataset.cy = cy;
      btn.addEventListener('click', () => openArea(secs, btn));
      cells.push(btn);
      box.appendChild(btn);
    }
  }
  box.addEventListener('mouseleave', () => hover(null));

  // contorno das áreas: uma linha em cada lado da célula cujo vizinho é de outra área (ou de
  // nenhuma); células com as mesmas seções formam uma área só
  const cellAt = new Map(cells.map((b) => [`${b.dataset.cx},${b.dataset.cy}`, b]));
  const areaAt = new Map(cells.map((b) => [`${b.dataset.cx},${b.dataset.cy}`, b.dataset.secs]));
  for (const b of cells) {
    const x = Number(b.dataset.cx);
    const y = Number(b.dataset.cy);
    const edge = (dx, dy) => areaAt.get(`${x + dx},${y + dy}`) !== b.dataset.secs;
    b.style.boxShadow = [
      edge(0, -1) && 'inset 0 var(--edge) 0 var(--area-edge)',
      edge(1, 0) && 'inset calc(-1 * var(--edge)) 0 0 var(--area-edge)',
      edge(0, 1) && 'inset 0 calc(-1 * var(--edge)) 0 var(--area-edge)',
      edge(-1, 0) && 'inset var(--edge) 0 0 var(--area-edge)',
    ].filter(Boolean).join(', ');
  }

  // destaca só o pedaço contornado sob o mouse: as células vizinhas com as mesmas seções
  // (não a seção inteira, que pode se espalhar por pedaços separados do mapa)
  function hover(btn) {
    const lit = new Set();
    if (btn) {
      const todo = [btn];
      while (todo.length) {
        const b = todo.pop();
        if (lit.has(b)) continue;
        lit.add(b);
        const x = Number(b.dataset.cx);
        const y = Number(b.dataset.cy);
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const n = cellAt.get(`${x + dx},${y + dy}`);
          if (n && n.dataset.secs === btn.dataset.secs) todo.push(n);
        }
      }
    }
    for (const c of cells) c.classList.toggle('is-hover', lit.has(c));
    hovered = btn ? btn.dataset.secs.split(' ').map(secName).join(' · ') : '';
    drawSubtitle();
  }

  const here = () => `Você está em ${secName(loadPlayer().location || kanto.start)}`;
  // no mapa, o subtítulo do cabeçalho diz onde o jogador está e, com o mouse num lugar, qual é
  let hovered = '';
  const drawSubtitle = () => {
    if ($('view-map').hidden) return;
    $('subtitle').textContent = hovered ? `${here()} · ${hovered}` : here();
  };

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
    drawSubtitle();
    $('hdr-trainer').innerHTML = trainerChipHtml(withProgress(player), trainers, data);
    drawLocks();
    drawLeaders();
  }

  // células só com áreas bloqueadas ficam apagadas
  // o escurecido é uma forma só (um path no SVG, nas coordenadas do mapa): um fundo por célula
  // deixaria frestas (ou faixas mais escuras, se sobrepostas) pelo arredondamento das posições
  const locks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  locks.setAttribute('class', 'locks');
  locks.setAttribute('viewBox', `0 0 ${mapW} ${mapH}`);
  locks.setAttribute('preserveAspectRatio', 'none');
  locks.setAttribute('aria-hidden', 'true');
  box.before(locks);
  function drawLocks() {
    const p = withProgress(loadPlayer());
    let d = '';
    for (const btn of cells) {
      const locked = btn.dataset.secs.split(' ').every((s) => !isUnlocked(s, p, data.growth));
      btn.classList.toggle('locked', locked);
      if (locked) d += `M${gx + btn.dataset.cx * cell} ${gy + btn.dataset.cy * cell}h${cell}v${cell}h${-cell}z`;
    }
    locks.innerHTML = `<path d="${d}"/>`;
  }

  // líderes no mapa: o de ginásio da cidade ou, no Indigo Plateau, o campeão; um pouco à
  // direita, para o jogador não cobrir quando estiver na mesma cidade
  const leaderEls = Object.entries(leaders).map(([sec, list]) => {
    const l = list.find((e) => e.role === 'gym') || list.find((e) => e.role === 'champion');
    const el = document.createElement('div');
    el.className = 'leader';
    $('map').insertBefore(el, $('player'));
    return { el, l }; // o sprite é posto em drawLeaders (o campeão depende do jogador)
  });
  // vencidos ficam em cinza: líder com a insígnia dele; o campeão, depois de vencer a Liga
  function drawLeaders() {
    const p = withProgress(loadPlayer());
    for (const { el, l: base } of leaderEls) {
      const l = rivalFor(base, p, trainers);
      // o campeão depende do treinador do jogador: troca o sprite se mudou
      if (el.dataset.trainer !== l.trainer) {
        el.dataset.trainer = l.trainer;
        const sec = Object.keys(leaders).find((k) => leaders[k].includes(base));
        placeSprite(el, trainerById(l.trainer).overworld, kanto.sections[sec].cell, cell / 2);
      }
      const done = l.role === 'gym' ? p.badges.includes(l.order) : p.champion;
      el.classList.toggle('is-done', done);
      el.title = `${LEADER_ROLES[l.role]}: ${l.name}${done ? ' (concluído)' : ''}`;
    }
  }

  // --- painel da área: abas com as áreas da célula (cidade, rota, caverna, andares) ---

  // uma aba por seção; andares e zonas (Pokémon Tower, Safari Zone...) ficam na mesma lista
  const options = (secs) => secs.map((sec) => ({ sec, label: secName(sec), ...encounters[sec] }));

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
    // abrir (ou trocar de área no select) já viaja para lá, se estiver liberada
    const show = (i) => {
      pick.value = i;
      selected = opts[i];
      travel();
      renderArea(selected);
      renderGo();
    };
    // começa onde o jogador está; senão na 1ª área liberada
    const p = withProgress(loadPlayer());
    const at = opts.findIndex((o) => o.sec === (p.location || kanto.start));
    show(at >= 0 ? at : Math.max(0, opts.findIndex((o) => isUnlocked(o.sec, p, data.growth))));
    $('area').hidden = false;
    fitFoot();
  }

  // todos os botões numa linha: se o texto não cabe, ficam só os ícones (o texto vira sr-only)
  function fitFoot() {
    const foot = $('area-foot');
    if ($('area').hidden) return;
    foot.classList.remove('compact');
    // soma as larguras (o excesso de um flex alinhado à direita não entra no scrollWidth)
    const btns = [...foot.children].filter((b) => !b.hidden);
    const gap = parseFloat(getComputedStyle(foot).columnGap) || 0;
    const need = btns.reduce((w, b) => w + b.offsetWidth, 0) + gap * (btns.length - 1);
    foot.classList.toggle('compact', need > foot.clientWidth);
  }
  addEventListener('resize', fitFoot);

  const refreshArea = () => {
    renderArea(selected);
    renderGo();
  };

  function closeArea() {
    $('area').hidden = true;
    $('map-area').classList.remove('is-dim');
    $('map').inert = false;
    openCell?.classList.remove('is-open');
    openCell = null;
  }

  // botões da aba aberta (o jogador já está nela: abrir viaja). Cada um só aparece onde a ação
  // existe: Batalhar (há selvagens, mesmo que só pescando), Curar (Centro Pokémon ou, em Pallet,
  // a mãe), Loja (Poké Mart), Presente e Troca (desabilitados depois de feitos) e a Liga (Indigo
  // Plateau). Existe mas ainda não dá (bloqueado, sem vara): aparece desabilitado
  function renderGo() {
    const p = withProgress(loadPlayer());
    const isHere = (p.location || kanto.start) === selected.sec;
    const wild = wildTable(selected.sec, encounters, p.bag).length > 0;
    // só tem selvagem pescando, e falta a vara
    const needsRod = !wild && wildTable(selected.sec, encounters).length > 0;
    const open = isUnlocked(selected.sec, p, data.growth);
    $('area-lock').hidden = open;
    $('area-lock').textContent = open ? '' : `🔒 ${lockReason(selected.sec, p, data)}${onTheWay(selected.sec, p) ? '. Siga e volte depois' : ''}.`;
    // Batalhar só aparece onde existem selvagens; desabilitado se o lugar está bloqueado ou se
    // só dá para pescar e falta a vara
    $('area-fight').hidden = !wild && !needsRod;
    $('area-fight').disabled = !open || !wild;
    $('area-fight').title = !open ? 'Lugar ainda bloqueado' : needsRod ? 'Aqui só dá pra pescar: compre uma vara' : '';
    $('area-heal').hidden = !CENTERS.includes(selected.sec);
    const hurt = p.party.some((m) => m.hp != null || m.status); // PS abaixo do máximo ou com status
    $('area-heal').disabled = !open || (isHere && !hurt);
    $('area-heal').title = isHere && !hurt ? 'Seu time já está curado' : 'Cura todo o time';
    $('area-shop').hidden = !SHOPS[selected.sec];
    $('area-shop').disabled = !open;
    const gifts = giftsAt(selected.sec, p);
    $('area-gift').hidden = !GIFTS.some((g) => g.sec === selected.sec && g.id !== p.starter);
    $('area-gift').disabled = !open || !gifts.length;
    $('area-gift').title = gifts.length ? gifts.map((g) => `${data.pokemon[g.id].display_name} Nv. ${g.level}`).join(', ')
      : 'Você já ganhou o presente daqui';
    const trades = tradesAt(selected.sec, p);
    $('area-trade').hidden = !TRADES.some((t) => t.sec === selected.sec);
    $('area-trade').disabled = !open || !trades.length;
    $('area-trade').title = trades.length ? trades.map((t) => `${data.pokemon[t.give].display_name} → ${data.pokemon[t.get].display_name}`).join(', ')
      : 'Você já fez as trocas daqui';
    const list = leaders[selected.sec] || [];
    const league = list.some((l) => l.role === 'elite_four');
    const btn = $('area-gym');
    // o ginásio se desafia pelo botão no card do líder; o rodapé fica só para a Liga
    btn.hidden = !league;
    btn.dataset.kind = 'league';
    btn.querySelector('.btn-txt').textContent = 'Liga Índigo';
    btn.querySelector('.btn-ico').textContent = '🏆';
    if (league) {
      const ready = leagueOpen(selected.sec, p, leaders, data.growth);
      btn.disabled = !open || !ready;
      btn.title = ready ? 'Desafiar a Elite dos Quatro'
        : `Precisa do Nv. ${LEAGUE_LEVEL} de Treinador e das 8 insígnias (${p.badges.length}/8)`;
    }
    fitFoot();
  }
  // viaja para a área aberta, se estiver liberada e o jogador não estiver nela (chegar num
  // lugar com centro já cura: onArrive)
  function travel() {
    const sec = selected.sec;
    const p = withProgress(loadPlayer());
    if ((p.location || kanto.start) === sec || !isUnlocked(sec, p, data.growth)) return;
    savePlayer({ ...p, location: sec, cell: [Number(openCell.dataset.cx), Number(openCell.dataset.cy)] });
    placePlayer();
    onArrive(sec, { fight: false, moved: true });
  }
  $('area-fight').addEventListener('click', () => {
    closeArea();
    onArrive(selected.sec, { fight: true, moved: false });
  });
  $('area-heal').addEventListener('click', () => {
    const p = withProgress(loadPlayer());
    healParty(p.party);
    p.center = selected.sec;
    savePlayer(p);
    closeArea();
    playCry(HEAL_SOUND); // o jingle do Centro Pokémon
    toast('Seu time foi curado!', 'good');
  });
  $('area-shop').addEventListener('click', () => {
    closeArea();
    onShop();
  });
  // presentes do lugar: para o time ou, cheio, para o PC
  $('area-gift').addEventListener('click', () => {
    const sec = selected.sec;
    const p = withProgress(loadPlayer());
    // sem vaga (time e PC cheios), o presente que não coube fica para depois
    const got = [];
    for (const g of giftsAt(sec, p)) {
      if (!hasRoom(p)) break;
      const mon = { ...createPokemon(data.pokemon[g.id], g.level, data), met_at: new Date().toISOString(), gift: true };
      const toParty = p.party.length < PARTY_SIZE;
      (toParty ? p.party : p.pc).push(mon);
      markCaught(p.dex, mon);
      p.gifts.push(g.id);
      got.push(`${data.pokemon[g.id].display_name} Nv. ${g.level}${mon.shiny ? ' ✨' : ''}${toParty ? '' : ' (PC)'}`);
    }
    if (!got.length) return toast(`PC cheio (${PC_MAX} Pokémon): libere alguns para receber o presente.`, 'bad');
    savePlayer(p);
    playCry(CAUGHT_SOUND);
    toast(`Ganhou: ${got.join(', ')}!${giftsAt(sec, p).length ? ' O resto não coube: PC cheio.' : ''}`, 'good');
    refreshArea(); // sem presentes, o botão desabilita; a lista marca os novos como capturados
  });
  // trocas do lugar: o 1º do time da espécie pedida sai e o recebido entra no mesmo lugar,
  // com o mesmo nível; sem nenhum dos pedidos no time, só avisa
  $('area-trade').addEventListener('click', () => {
    const sec = selected.sec;
    const name = (id) => data.pokemon[id].display_name;
    const inParty = (p, t) => p.party.findIndex((m) => m.species === t.give);
    const pending = tradesAt(sec, withProgress(loadPlayer()));
    const missing = pending.filter((t) => inParty(withProgress(loadPlayer()), t) < 0);
    // "um Raichu, um Venonat ou um Ponyta"
    const need = missing.map((t) => `um ${name(t.give)}`).join(', ').replace(/, ([^,]*)$/, ' ou $1');
    if (missing.length === pending.length) {
      sound.sfx('click');
      return toast(`Troca não feita: tenha ${need} no time.`, 'bad');
    }
    const p = withProgress(loadPlayer());
    const done = [];
    for (const t of pending) {
      const i = inParty(p, t);
      if (i < 0) continue;
      const old = p.party[i];
      const mon = { ...createPokemon(data.pokemon[t.get], old.level, data), nickname: t.nickname, met_at: new Date().toISOString(), gift: true };
      p.party[i] = mon;
      markCaught(p.dex, mon);
      p.trades.push(t.id);
      done.push(`${old.nickname || name(t.give)} por ${name(t.get)}`);
    }
    savePlayer(p);
    playCry(CAUGHT_SOUND);
    toast(`Trocou ${done.join(' e ')}!${missing.length ? ` Para ${missing.length > 1 ? 'as outras trocas' : 'a outra troca'}, leve ${need} no time.` : ''}`, 'good');
    refreshArea(); // sem trocas pendentes, o botão desabilita; a lista marca os novos como capturados
  });
  $('area-gym').addEventListener('click', () => {
    closeArea();
    onChallenge(selected.sec, 'league');
  });
  // botão de desafiar no card do líder de ginásio (a lista é redesenhada: o evento fica no corpo)
  $('area-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-gym]');
    if (!b || b.disabled) return;
    closeArea();
    onChallenge(b.dataset.gym, 'gym');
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
  // chance igual em todas as versões (e áreas): "40%"; senão a faixa entre elas: "5–35%"
  const chance = (cs) => {
    const vals = cs.flatMap(Object.values);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return lo === hi ? `${lo}%` : `${lo}–${hi}%`;
  };
  const chanceTitle = (c) =>
    Object.entries(c).map(([v, x]) => `${VERSION_TAGS[v]} ${x}%`).join(' · ');
  let caughtIds = new Set(); // espécies da Pokédex do jogador, atualizado a cada renderArea
  // `missing`: o que falta para ele aparecer (a vara de pesca); deixa o card cinza
  const monHtml = (id, line1, line2, versions, hint, where = [], missing = null) => {
    const p = data.pokemon[id];
    const caught = caughtIds.has(id);
    return `<li class="mon${missing ? ' off' : ''}" title="${p.display_name}${caught ? ' (já capturado)' : ''}${missing ? ` (precisa da ${missing})` : ''}">
      <span class="picon" style="background-image:url(${p.images.icon})"></span>
      <span class="mon-name">${p.display_name}${caught ? `<img class="caught-icon" src="${data.items['poke-ball'].image}" alt="Já capturado" width="12" height="12">` : ''}</span>
      <span class="mon-info"${hint ? ` title="${hint}"` : ''}><span class="nw">${line1}</span>${line2 ? ` · <span class="nw">${line2}</span>` : ''}</span>
      ${versions || where.length ? `<span class="mon-vers">${versions ? versionTag(versions) : ''}${
        where.map((w) => `<span class="ver ver-area">${w}</span>`).join('')}</span>` : ''}</li>`;
  };

  const leaderHtml = (base) => {
    const player = withProgress(loadPlayer());
    const l = rivalFor(base, player, trainers);
    const t = trainerById(l.trainer);
    const team = l.team || l.teams[RIVAL_STARTER[player.starter] || 7];
    // concluído: líder com a insígnia dele no bolso; Elite 4 e Campeão, depois de vencer a Liga
    const done = l.role === 'gym' ? player.badges.includes(l.order) : player.champion;
    // líder de ginásio: o botão de desafiar fica no próprio card (vira o ✓ depois de vencido);
    // a Liga continua no botão do rodapé
    let action = done ? '<span class="leader-done" role="img" aria-label="Concluído" title="Concluído">✓</span>' : '';
    if (l.role === 'gym' && !done) {
      const sec = Object.keys(leaders).find((k) => leaders[k].includes(base));
      const ready = isUnlocked(sec, player, data.growth) && gymChallenge(sec, player, leaders);
      const why = !isUnlocked(sec, player, data.growth) ? 'Lugar ainda bloqueado' : `Vença antes ${gymLeader(l.order - 1, leaders)?.name}`;
      action = `<button type="button" class="leader-fight" data-gym="${sec}" title="${ready ? `Desafiar ${l.name}` : why}"
        aria-label="${ready ? `Desafiar ${l.name}` : why}"${ready ? '' : ' disabled'}>🏅</button>`;
    }
    return `<li class="leader-card${done ? ' is-done' : ''}">
      <span class="leader-pic">${portraitHtml(t)}</span>
      <span class="leader-info">
        <span class="leader-name">${l.name}${l.type ? typeIcons([l.type]) : ''}</span>
        <span class="mon-info">${LEADER_ROLES[l.role]}${l.badge ? ` · ${l.badge}` : ''}</span>
        <span class="leader-team">${team.map((m) => {
          const p = data.pokemon[m.id];
          return `<span class="team-mon" title="${p.display_name} Nv. ${m.level}">
            <span class="picon" style="background-image:url(${p.images.icon})"></span><small>${m.level}</small></span>`;
        }).join('')}</span>
      </span>${action}</li>`;
  };

  // junta as áreas de um lugar: cada Pokémon aparece uma vez por método, com a faixa de
  // níveis e chances de todas elas e, se não estiver em todas, em quais áreas aparece
  const mergeMons = (areas, key) => {
    const byId = new Map();
    for (const area of areas) {
      for (const m of area.methods[key] || []) {
        let e = byId.get(m.id);
        if (!e) byId.set(m.id, e = { id: m.id, min: m.min, max: m.max, chances: [], where: [], versions: [] });
        e.min = Math.min(e.min, m.min);
        e.max = Math.max(e.max, m.max);
        e.chances.push([area.name, m.chance]);
        e.where.push(area.name);
        e.versions = e.versions && m.versions ? [...new Set([...e.versions, ...m.versions])] : null;
      }
    }
    return [...byId.values()];
  };

  function renderArea({ sec, areas, special }) {
    const { dex, bag } = withProgress(loadPlayer());
    caughtIds = new Set(dex.caught);
    const groups = [];
    const list = leaders[sec];
    if (list) {
      const title = list[0].role === 'gym' ? 'Ginásio' : 'Pokémon League';
      groups.push(`<h3>${title}</h3><ul class="leaders">${list.map(leaderHtml).join('')}</ul>`);
    }
    const multi = areas.length > 1;
    for (const [key, label] of Object.entries(METHODS)) {
      const mons = mergeMons(areas, key);
      if (!mons.length) continue;
      const missing = hasRodFor(key, bag) ? null : data.items[RODS[key]].display_name;
      groups.push(`<h3>${label}</h3><ul class="mons">${mons.map((m) => monHtml(m.id, levels(m.min, m.max),
        chance(m.chances.map(([, c]) => c)), m.versions,
        m.chances.map(([area, c]) => (multi ? `${area}: ` : '') + chanceTitle(c)).join('\n'),
        multi && m.where.length < areas.length ? m.where : [], missing)).join('')}</ul>`);
    }
    // selvagens raros daqui que os dados do jogo não listam (ver RARE_WILDS)
    const rares = RARE_WILDS.filter((r) => r.secs.includes(sec) && !special.some((s) => s.id === r.id))
      .map((r) => ({ id: r.id, method: 'rare', level: r.level, versions: null }));
    // os vendidos no Poké Mart (SHOP_MONS) aparecem como "Loja", não como o presente do jogo
    const sold = (s) => (SHOP_MONS[sec]?.some((m) => m.id === s.id) ? { ...s, method: 'shop' } : s);
    // trocas: as do FireRed (TRADES) no lugar das do Red/Blue/Yellow que vêm nos dados
    const trades = TRADES.filter((t) => t.sec === sec)
      .map((t) => monHtml(t.get, SPECIAL_METHODS['npc-trade'], `por ${data.pokemon[t.give].display_name}`));
    const others = [...special.filter((s) => s.method !== 'npc-trade').map(sold), ...rares]
      .map((s) => monHtml(s.id, SPECIAL_METHODS[s.method] || s.method, `Nv. ${s.level}`, s.versions));
    if (trades.length || others.length) {
      groups.push(`<h3>Especiais</h3><ul class="mons">${[...others, ...trades].join('')}</ul>`);
    }
    // limite de nível dos selvagens daqui (só onde dá pra batalhar com eles)
    const cap = levelCap(sec);
    if (cap < MAX_LEVEL && wildTable(sec, encounters).length) {
      groups.unshift(`<p class="area-cap">Nível máximo do time aqui: ${cap}</p>`);
    }
    $('area-body').innerHTML = groups.join('') || '<p class="muted">Nenhum Pokémon por aqui.</p>';
  }

  return {
    // posição, cadeados e treinador (nível/XP) atualizados, e o painel do lugar, se aberto
    refresh: () => {
      placePlayer();
      if (!$('area').hidden) refreshArea();
    },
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
  dex: 'Pokédex.',
  bag: 'Mochila.',
  trainer: 'Cartão de treinador.',
  about: 'Sobre o projeto.',
  shop: 'Loja.',
  battle: 'Batalha! Os golpes são automáticos.',
};
const STARTING_BAG = { 'poke-ball': 25, potion: 5 };
// todos os itens que dá para ter (os que as lojas vendem e os tesouros dos selvagens)
const GAME_ITEMS = [...new Set([...Object.values(SHOPS).flat(), ...TREASURES.map((t) => t.item), ...Object.keys(STARTING_BAG)])];
// ordem na mochila: Poções, remédios de status, Revives e bolas como na batalha; tesouros do
// mais barato ao mais caro; o resto (pedras, varas…) na ordem do jogo
const BAG_ORDER = [DEFAULT_POTION_PREFS, DEFAULT_CURE_PREFS, DEFAULT_REVIVE_PREFS, DEFAULT_BALL_PREFS]
  .flatMap((prefs) => prefs.map((p) => p.item)).concat(TREASURES.map((t) => t.item));
const STARTING_MONEY = 3000;
const BADGE_COUNT = 8;
// abas da mochila: o bolso "Itens" do jogo é separado por uso (Poções, remédios, Revives, evolução)
const BAG_POCKETS = {
  potions: 'Poções', cures: 'Remédios', revives: 'Reviver', evolution: 'Evolução',
  poke_balls: 'Poké Balls', key_items: 'Itens-chave', treasures: 'Tesouros', items: 'Outros',
};
const bagPocketOf = (item) => (POTIONS[item.name] ? 'potions' : STATUS_CURES[item.name] ? 'cures'
  : REVIVES[item.name] ? 'revives' : item.category === 'evolution' ? 'evolution' : pocketOf(item));
const STAT_NAMES = { hp: 'PS', atk: 'Ataque', def: 'Defesa', spa: 'At. Esp.', spd: 'Def. Esp.', spe: 'Velocidade' };
const STAT_SHORT = { hp: 'PS', atk: 'Atq', def: 'Def', spa: 'At.Esp', spd: 'Df.Esp', spe: 'Vel' };

// completa os dados de progresso de um jogo novo (valores iniciais)
function withProgress(player) {
  const p = { ...player };
  p.party ??= [];
  p.pc ??= [];
  const owned = [...p.party, ...p.pc];
  // Pokédex: espécies capturadas e as que já teve shiny (libera a versão shiny no detalhe)
  p.dex = {
    caught: [...new Set([...(p.dex?.caught || []), ...owned.map((m) => m.species)])],
    shiny: [...new Set([...(p.dex?.shiny || []), ...owned.filter((m) => m.shiny).map((m) => m.species)])],
  };
  p.bag ??= { ...STARTING_BAG };
  p.money ??= STARTING_MONEY;
  p.trainer_no ??= randInt(65536);
  p.badges ??= [];
  p.trainer_exp ??= 0;
  p.gifts ??= []; // espécies já ganhas de presente (GIFTS)
  p.trades ??= []; // trocas já feitas (TRADES)
  p.center ??= 'MAPSEC_PALLET_TOWN';
  // automáticos da batalha (healAt: fração do PS abaixo da qual a cura usa Poção) e a
  // prioridade de Poções, remédios de status, Revives e bolas
  p.auto ??= { heal: true, catch: true, catchMode: 'new', healAt: AUTO_HEAL_AT }; // heal: Poções, Full Heal e Revives
  p.battle_speed ??= 1;
  p.chain ??= null; // capturas seguidas da mesma espécie: { species, n } (aumenta o shiny dela)
  p.potion_prefs ??= DEFAULT_POTION_PREFS.map((x) => ({ ...x }));
  p.cure_prefs ??= DEFAULT_CURE_PREFS.map((x) => ({ ...x }));
  p.revive_prefs ??= DEFAULT_REVIVE_PREFS.map((x) => ({ ...x }));
  p.ball_prefs ??= DEFAULT_BALL_PREFS.map((x) => ({ ...x }));
  p.champion ??= false;
  p.hall_of_fame ??= [];
  return p;
}

// ícone do PC (monitor) do botão de mandar para o PC
const PC_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h12v9H2zM4 4v5h8V4zM6 12h4v1h2v1H4v-1h2z"/></svg>';
// ícone de X do botão de liberar um Pokémon do PC (duas barras cruzadas, preenchidas como o do PC)
const RELEASE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2 8 6.5 12.5 2 14 3.5 9.5 8 14 12.5 12.5 14 8 9.5 3.5 14 2 12.5 6.5 8 2 3.5z"/></svg>';

const pad3 = (n) => String(n).padStart(3, '0');

function setupMenu(trainers, data, onLeaveBattle, onShowMap) {
  const views = ['map', 'team', 'dex', 'bag', 'trainer', 'about', 'battle', 'shop'];
  const buttons = [...document.querySelectorAll('[data-view]')];
  let current = 'map';

  function showView(name, quiet = false) {
    if (current === 'battle' && name !== 'battle') onLeaveBattle();
    current = name;
    for (const v of views) $(`view-${v}`).hidden = v !== name;
    for (const b of buttons) b.toggleAttribute('aria-current', b.dataset.view === name);
    $('subtitle').textContent = VIEW_SUBTITLES[name];
    // voltou ao mapa: o painel do lugar pode estar velho, e o subtítulo diz onde o jogador está
    if (name === 'map') onShowMap();
    if (name === 'team') renderTeam();
    if (name === 'dex') renderDex();
    if (name === 'bag') renderBag();
    if (name === 'trainer') renderTrainer();
    if (name === 'shop') renderShop();
    if (!quiet) sound.sfx('menu'); // o mesmo som para todas as opções do menu
  }
  for (const b of buttons) b.addEventListener('click', () => showView(b.dataset.view));
  // Sobre: a logo da esquerda com a mesma altura do texto da direita
  new ResizeObserver(() => { $('about-logo').style.height = `${$('about-box').offsetHeight}px`; }).observe($('about-box'));
  // Sobre: copiar o Pix copia e cola (o mesmo código do QR)
  $('about-pix').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('about-pix').dataset.code);
      $('about-pix-status').textContent = 'Código copiado! Cole no app do banco (Pix copia e cola).';
    } catch {
      $('about-pix-status').textContent = 'Não foi possível copiar, use o QR Code.';
    }
  });

  // --- Time: em cima, o time, os atributos e os golpes lado a lado (com o resumo do selecionado
  // sobre os dois últimos); embaixo, a faixa dos outros golpes e o PC ocupando o resto ---
  let teamSel = { where: 'party', i: 0 };
  // purgar: os do PC que saem — os repetidos mais fracos de cada espécie. Fica o de maior CP de cada
  // uma (contando a equipe, que nunca sai), todos os shinies e os presentes/trocas
  const cpOf = (m) => combatPower(m, data);
  const strength = cpOf; // o mais forte de cada espécie: o de maior CP
  function purgeList(player) {
    const best = {};
    for (const m of [...player.party, ...player.pc]) {
      if (!best[m.species] || strength(m) > strength(best[m.species])) best[m.species] = m;
    }
    return player.pc.filter((m) => !m.shiny && !m.gift && best[m.species] !== m);
  }
  // filtro/ordem dos outros Pokémon (PC); só muda o que aparece: a ordem guardada é a de chegada
  let pcFilter = 'recent';
  const PC_FILTERS = {
    recent: { label: 'Mais recentes', sort: (a, b) => b.i - a.i },
    oldest: { label: 'Mais antigos', sort: (a, b) => a.i - b.i },
    'level-desc': { label: 'Maior nível', sort: (a, b) => b.m.level - a.m.level || b.i - a.i },
    'level-asc': { label: 'Menor nível', sort: (a, b) => a.m.level - b.m.level || b.i - a.i },
    cp: { label: 'Maior CP', sort: (a, b) => cpOf(b.m) - cpOf(a.m) || b.i - a.i },
    stars: { label: 'Mais estrelas', sort: (a, b) => ivStars(b.m) - ivStars(a.m) || cpOf(b.m) - cpOf(a.m) },
    dex: { label: 'Nº da Pokédex', sort: (a, b) => a.m.species - b.m.species || b.m.level - a.m.level },
    name: { label: 'Nome (A–Z)', sort: (a, b, name) => name(a.m).localeCompare(name(b.m), 'pt-BR') },
    shiny: { label: 'Só shinies ✨', keep: (m) => m.shiny, sort: (a, b) => b.i - a.i },
  };
  function renderTeam() {
    const player = withProgress(loadPlayer());
    const lists = { party: player.party, pc: player.pc };
    if (!lists[teamSel.where][teamSel.i]) teamSel = { where: 'party', i: 0 };
    const slot = (mon, where, i) => {
      const p = data.pokemon[mon.species];
      const on = teamSel.where === where && teamSel.i === i;
      // todos podem ser arrastados: no time muda a ordem (o 1º é quem luta primeiro); entre o
      // time e o PC, troca de lugar. No time, um botão de ícone também manda direto para o PC; no
      // PC, o botão libera o Pokémon (some de vez). O inicial, presentes e trocas (gift) não podem
      // ser liberados: só vêm uma vez, e sem eles faltariam espécies (as evoluções) para os 151
      const toPc = where === 'party'
        ? `<button type="button" class="slot-pc" data-act="to-pc" data-arg="${i}" title="Mandar para o PC"
            aria-label="Mandar ${mon.nickname || p.display_name} para o PC"${player.party.length > 1 ? '' : ' disabled'}>${PC_ICON}</button>`
        : `<button type="button" class="slot-pc" data-act="release" data-arg="${i}"
            title="${mon.gift ? 'Presentes e trocas não podem ser liberados' : 'Liberar'}"
            aria-label="Liberar ${mon.nickname || p.display_name}"${mon.gift ? ' disabled' : ''}>${RELEASE_ICON}</button>`;
      return `<li class="slot-li"><button type="button" class="slot${isAlive(mon) ? '' : ' fainted'}" data-where="${where}" data-i="${i}" aria-pressed="${on}" draggable="true" title="Arraste para mudar a ordem ou trocar com o ${where === 'party' ? 'PC' : 'time'}">
        <span class="picon" style="background-image:url(${p.images.icon})"></span>
        <span class="slot-name">${mon.nickname || p.display_name}${mon.shiny ? ' ✨' : ''}</span>
        <span class="slot-lv">Nv. ${mon.level}${statusBadge(mon)}</span>
        <span class="slot-cp">CP ${combatPower(mon, data)}</span></button>${toPc}</li>`;
    };
    const slots = [...Array(PARTY_SIZE)].map((_, i) =>
      player.party[i] ? slot(player.party[i], 'party', i) : '<li class="slot slot-empty" data-drop="party" aria-hidden="true"></li>').join('');
    // (data-i continua sendo a posição real no PC: arrastar e soltar não muda)
    const pcName = (m) => m.nickname || data.pokemon[m.species].display_name;
    const filter = PC_FILTERS[pcFilter];
    const pc = player.pc.map((m, i) => ({ m, i })).filter(({ m }) => !filter.keep || filter.keep(m))
      .sort((a, b) => filter.sort(a, b, pcName)).map(({ m, i }) => slot(m, 'pc', i)).join('');
    const purgeN = purgeList(player).length;
    const pcSelect = `<span class="select pc-filter"><label class="sr-only" for="pc-filter">Mostrar os outros Pokémon por</label>
      <select id="pc-filter">${Object.entries(PC_FILTERS).map(([k, f]) =>
    `<option value="${k}"${k === pcFilter ? ' selected' : ''}>${f.label}</option>`).join('')}</select></span>
      <button type="button" class="pager-btn pc-purge" data-act="purge"${purgeN ? '' : ' disabled'}
        title="${purgeN ? `Purgar: liberar ${purgeN} repetido${purgeN > 1 ? 's' : ''} mais fraco${purgeN > 1 ? 's' : ''} (fica o de maior CP de cada espécie, os shinies e os presentes)` : 'Nada para purgar: nenhum repetido mais fraco'}"
        aria-label="Purgar repetidos mais fracos">🧹</button>`;
    const mon = lists[teamSel.where][teamSel.i];
    const sum = summaryParts(mon, player);
    // faixa com rolagem lateral pelas setas (desligadas quando não há o que passar)
    const strip = (cls, title, list, extra = '') => `<div class="strip ${cls}">
        <div class="strip-bar"><span class="view-title">${title}</span>${extra}<span class="pager">
          <button type="button" class="pager-btn" data-scroll="-1" aria-label="Anteriores">‹</button>
          <button type="button" class="pager-btn" data-scroll="1" aria-label="Próximos">›</button></span></div>
        ${list}</div>`;
    // o redesenho troca as listas: guarda onde cada faixa estava (a dos golpes volta ao
    // começo quando muda o Pokémon)
    const was = (sel) => $('view-team').querySelector(sel)?.scrollLeft ?? 0;
    const keep = { pc: was('.t-pc .slots'), others: mon.uid === teamUid ? was('.t-others .moves') : 0 };
    teamUid = mon.uid;
    $('view-team').innerHTML = `
      <div class="team-body">
        <div class="t-party-wrap"><span class="view-title">Equipe</span><ul class="slots t-party">${slots}</ul></div>
        ${sum.head}
        <span class="view-title t-moves-title">Movimentos</span>
        ${sum.stats}
        ${sum.moves}
        ${strip('t-others', 'Outros movimentos', sum.others)}
        ${strip('t-pc', `Outros Pokémons (${player.pc.length})`, `<ul class="slots pc" data-drop="pc">${pc
    || `<li class="muted">${player.pc.length ? 'Nenhum com esse filtro.' : 'Vazio.'}</li>`}</ul>`, pcSelect)}
      </div>`;
    $('view-team').querySelectorAll('.slot[data-i]').forEach((b) => b.addEventListener('click', () => {
      teamSel = { where: b.dataset.where, i: Number(b.dataset.i) };
      const mon = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i];
      playMonCry(mon, data.pokemon[mon.species]);
      renderTeam();
    }));
    $('view-team').querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => teamAction(b.dataset.act, b.dataset.arg)));
    $('view-team').querySelectorAll('[data-scroll]').forEach((b) => b.addEventListener('click', () => scrollStrip(b)));
    $('pc-filter').addEventListener('change', (e) => {
      pcFilter = e.target.value;
      sound.sfx('click');
      renderTeam();
      $('view-team').querySelector('.t-pc .slots').scrollLeft = 0; // outra ordem: volta ao começo
    });
    layoutStrips();
    for (const [key, sel] of [['pc', '.t-pc .slots'], ['others', '.t-others .moves']]) {
      const ul = $('view-team').querySelector(sel);
      ul.addEventListener('scroll', () => syncStrip(ul));
      ul.scrollLeft = keep[key];
      syncStrip(ul);
    }
  }
  let teamUid = null;

  // nas faixas cabem só colunas inteiras (--cols, cada uma com pelo menos a largura mínima) e
  // quantas linhas couberem na altura que sobra (--rows)
  const PC_ROW = 44;
  const MOVE_ROW = 48; // altura de um golpe (nome + 2 linhas)
  const STRIP_GAP = 6;
  const STRIP_PAD = 6; // margem interna do fundo da faixa (também deixa o contorno de "soltar aqui" inteiro)
  const STRIP_MIN = { 't-others': 240, 't-pc': 150 };
  const fit = (size, min) => Math.max(1, Math.floor((size - 2 * STRIP_PAD + STRIP_GAP) / (min + STRIP_GAP)));
  function layoutStrips() {
    for (const [cls, min] of Object.entries(STRIP_MIN)) {
      const ul = $('view-team').querySelector(`.${cls} > ul`);
      if (!ul) return;
      ul.style.setProperty('--cols', fit(ul.clientWidth, min));
      ul.style.setProperty('--rows', cls === 't-pc' ? fit(ul.clientHeight, PC_ROW) : Math.max(2, fit(ul.clientHeight, MOVE_ROW)));
      syncStrip(ul);
    }
  }
  new ResizeObserver(layoutStrips).observe($('view-team'));

  const stripOf = (btn) => btn.closest('.strip').querySelector(':scope > ul');
  function syncStrip(ul) {
    const [prev, next] = ul.closest('.strip').querySelectorAll('[data-scroll]');
    prev.disabled = ul.scrollLeft <= 1;
    next.disabled = ul.scrollLeft + ul.clientWidth >= ul.scrollWidth - 1;
  }
  // passa uma "página" (a largura visível); as colunas encaixam pelo scroll-snap
  function scrollStrip(btn) {
    const ul = stripOf(btn);
    ul.scrollBy({ left: Number(btn.dataset.scroll) * ul.clientWidth, behavior: 'smooth' });
  }

  // arrastar e soltar: Pokémon (ordem do time, time ⇄ PC) e golpes (trocar e reordenar). O
  // conteúdo é redesenhado, então os eventos ficam no contêiner (registrados uma vez só)
  const teamView = $('view-team');
  let drag = null; // { kind: 'mon', where, i } | { kind: 'move', slot } | { kind: 'move', name }
  const clearDrop = () => teamView.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
  teamView.addEventListener('dragstart', (e) => {
    const mon = e.target.closest('.slot[data-i]');
    const mv = e.target.closest('.mv-row[draggable]');
    if (mon) drag = { kind: 'mon', where: mon.dataset.where, i: Number(mon.dataset.i) };
    else if (mv) drag = { kind: 'move', ...(mv.dataset.slot != null ? { slot: Number(mv.dataset.slot) } : { name: mv.dataset.move }) };
    else return void (drag = null); // outra coisa (imagem, texto): não é um Pokémon nem golpe
    e.dataTransfer.setData('text/plain', ''); // o Firefox só arrasta com algum dado
    e.dataTransfer.effectAllowed = 'move';
    (mon || mv).classList.add('dragging');
  });
  teamView.addEventListener('dragend', () => {
    teamView.querySelector('.dragging')?.classList.remove('dragging');
    clearDrop();
    drag = null;
  });
  // alvo de cada tipo: Pokémon caem num slot (ou na lista do PC / slot vazio do time);
  // golpes caem num dos 4 de batalha. Solto no espaço livre do PC (mesmo vazio), o do time só
  // vai se não for o último da equipe
  const dropTarget = (el) => {
    if (drag?.kind === 'move') {
      // um dos 4 solto nos outros golpes sai da batalha (menos o último que sobrou)
      const out = drag.slot != null && teamView.querySelectorAll('.t-moves .mv-row[data-slot]:not(.empty)').length > 1;
      return el.closest('.mv-row[data-slot]') || (out && el.closest('.moves-alt')) || null;
    }
    if (drag?.kind !== 'mon') return null;
    const t = el.closest('.slot[data-i], [data-drop]');
    const last = drag.where === 'party' && teamView.querySelectorAll('.t-party .slot[data-i]').length < 2;
    return t?.dataset.drop === 'pc' && last ? null : t;
  };
  let stripAt = 0;
  teamView.addEventListener('dragover', (e) => {
    const arrow = drag && e.target.closest('[data-scroll]');
    if (arrow && !arrow.disabled && Date.now() - stripAt > 500) {
      stripAt = Date.now();
      scrollStrip(arrow);
    }
    const t = dropTarget(e.target);
    if (!t) return;
    e.preventDefault();
    if (t.classList.contains('drop-target')) return;
    clearDrop();
    t.classList.add('drop-target');
  });
  teamView.addEventListener('drop', (e) => {
    const t = dropTarget(e.target);
    if (!t) return;
    e.preventDefault();
    // o redesenho tira o arrastado da página e o dragend não chega: limpa aqui
    const from = drag;
    drag = null;
    clearDrop();
    if (from.kind === 'mon') {
      dropMon(from, t.dataset.i != null ? { where: t.dataset.where, i: Number(t.dataset.i) } : { where: t.dataset.drop, i: null });
    } else dropMove(from, t.dataset.slot != null ? Number(t.dataset.slot) : null);
  });

  // solta o Pokémon `from` em `to` (i null = fim da lista). Na mesma lista, muda de posição; entre
  // o time e o PC, troca com quem estava lá (ou só vai, se soltou no vazio). O time nunca passa de
  // PARTY_SIZE nem fica vazio; quem vai para o PC continua com os PS que tinha. A seleção acompanha quem estava nela
  function dropMon(from, to) {
    const player = withProgress(loadPlayer());
    const lists = { party: player.party, pc: player.pc };
    const src = lists[from.where];
    const dst = lists[to.where];
    const mon = src[from.i];
    const target = to.i != null ? dst[to.i] : null;
    const selUid = lists[teamSel.where][teamSel.i]?.uid;
    if (!mon || mon === target) return renderTeam();
    if (from.where === to.where) {
      src.splice(from.i, 1);
      src.splice(target ? to.i : src.length, 0, mon);
    } else if (target) {
      src[from.i] = target;
      dst[to.i] = mon;
    } else {
      if (to.where === 'party' ? player.party.length >= PARTY_SIZE : player.party.length < 2) return renderTeam();
      src.splice(from.i, 1);
      dst.push(mon);
    }
    const at = player.party.findIndex((m) => m.uid === selUid);
    teamSel = at >= 0 ? { where: 'party', i: at } : { where: 'pc', i: Math.max(0, player.pc.findIndex((m) => m.uid === selUid)) };
    savePlayer(player);
    sound.sfx('click');
    renderTeam();
  }

  // golpes do selecionado: um dos 4 solto em outro troca a ordem; um dos outros solto num dos
  // 4 entra no lugar dele (ou no fim, se o espaço estava vazio); um dos 4 solto nos outros
  // (slot null) sai da batalha, se não for o último
  function dropMove(from, slot) {
    const player = withProgress(loadPlayer());
    const mon = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i];
    if (!mon) return;
    if (slot == null) {
      if (from.slot == null || mon.moves.length < 2) return renderTeam();
      mon.moves.splice(from.slot, 1);
    } else if (from.slot != null) {
      if (from.slot === slot || !mon.moves[slot]) return renderTeam();
      [mon.moves[from.slot], mon.moves[slot]] = [mon.moves[slot], mon.moves[from.slot]];
    } else {
      const mv = data.moves[from.name];
      const entry = { name: from.name, pp: mv.pp, on: true };
      if (mon.moves[slot]) mon.moves[slot] = entry;
      else mon.moves.push(entry);
    }
    savePlayer(player);
    sound.sfx('click');
    renderTeam();
  }

  // ações fora da batalha por botão: mandar para o PC, liberar, evoluir (o resto é arrastar e soltar)
  function teamAction(act, arg) {
    const player = withProgress(loadPlayer());
    if (act === 'purge') { // libera de uma vez os repetidos mais fracos do PC
      const out = new Set(purgeList(player));
      if (!out.size) return;
      if (!confirm(`Liberar ${out.size} Pokémon repetido${out.size > 1 ? 's' : ''} mais fraco${out.size > 1 ? 's' : ''} do PC?\n`
        + 'Ficam o de maior CP de cada espécie, todos os shinies e os presentes/trocas. Não dá para desfazer.')) return;
      const selUid = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i]?.uid;
      player.pc = player.pc.filter((m) => !out.has(m));
      if (teamSel.where === 'pc') {
        const at = player.pc.findIndex((m) => m.uid === selUid);
        teamSel = at >= 0 ? { where: 'pc', i: at } : { where: 'party', i: 0 };
      }
      savePlayer(player);
      sound.sfx('click');
      toast(`Você liberou ${out.size} Pokémon repetido${out.size > 1 ? 's' : ''}.`);
      return renderTeam();
    }
    if (act === 'release') { // `arg`: posição no PC; libera sem ganhar nada
      const i = Number(arg);
      const mon = player.pc[i];
      if (!mon || mon.gift) return;
      const name = mon.nickname || data.pokemon[mon.species].display_name;
      if (!confirm(`Liberar ${name} (Nv. ${mon.level})? Não dá para desfazer.`)) return;
      const selUid = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i]?.uid;
      player.pc.splice(i, 1);
      // a seleção acompanha quem estava selecionado (ou volta para o 1º do time)
      const at = player.pc.findIndex((m) => m.uid === selUid);
      if (teamSel.where === 'pc') teamSel = at >= 0 ? { where: 'pc', i: at } : { where: 'party', i: 0 };
      savePlayer(player);
      sound.sfx('click');
      toast(`Você liberou ${name}.`);
      return renderTeam();
    }
    if (act === 'to-pc') { // `arg`: posição no time (botão de ícone do slot)
      const i = Number(arg);
      const mon = player.party[i];
      if (!mon || player.party.length < 2) return;
      const selUid = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i]?.uid;
      player.party.splice(i, 1);
      player.pc.push(mon);
      // a seleção acompanha quem estava selecionado, no time ou no PC (ou vai para o que foi ao PC)
      const at = player.party.findIndex((m) => m.uid === selUid);
      const inPc = player.pc.findIndex((m) => m.uid === selUid);
      teamSel = at >= 0 ? { where: 'party', i: at } : { where: 'pc', i: inPc >= 0 ? inPc : player.pc.length - 1 };
      savePlayer(player);
      sound.sfx('click');
      return renderTeam();
    }
    const list = teamSel.where === 'party' ? player.party : player.pc;
    const mon = list[teamSel.i];
    if (!mon) return;
    if (act === 'evolve') {
      const opt = evolutionOptions(mon, data.pokemon[mon.species], player.bag)[Number(arg)];
      if (!opt) return;
      evolve(mon, opt, data, player.bag, trainerLevel(player.trainer_exp, data.growth));
      markCaught(player.dex, mon);
      playCry(data.pokemon[mon.species].cry);
      toast(`Evoluiu para ${data.pokemon[mon.species].display_name}!`, 'good');
    } else return;
    savePlayer(player);
    sound.sfx('click');
    renderTeam();
  }

  // pedaços do resumo do selecionado, cada um numa área da grade do Time
  function summaryParts(mon, player) {
    const p = data.pokemon[mon.species];
    const nature = data.natures.find((n) => n.name === mon.nature);
    const ability = data.abilities[mon.ability];
    const stats = calcStats(mon, p, nature, trainerLevel(player.trainer_exp, data.growth));
    const growth = data.growth[p.growth_rate];
    const lo = growth[mon.level - 1];
    const hi = growth[Math.min(mon.level, growth.length - 1)];
    const expPct = hi > lo ? Math.round(((mon.exp - lo) / (hi - lo)) * 100) : 100;
    const gender = mon.gender === 'female' ? '<span class="g-f">♀</span>' : mon.gender === 'male' ? '<span class="g-m">♂</span>' : '';
    // status numa faixa de 6 (nome curto em cima, valor embaixo; o nome inteiro na dica)
    const statCells = Object.entries(STAT_NAMES).map(([k, label]) => {
      const cls = nature?.up === k && nature?.down !== k ? 'up' : nature?.down === k && nature?.up !== k ? 'down' : '';
      return `<span class="st-cell ${cls}" title="${label}"><small>${STAT_SHORT[k]}</small><b>${k === 'hp' ? `${mon.hp ?? stats.hp}/${stats.hp}` : stats[k]}</b></span>`;
    }).join('');
    // liga/desliga de cada golpe: só os ligados entram na sequência da batalha
    // os 4 golpes de batalha (clicar escolhe qual trocar) e os outros que ele já sabe pelo nível (dele e das formas anteriores)
    const moveLi = (mv, attrs) => `<li class="mv-row" ${attrs}>${typeIcons([mv.type])}
      <span class="mv-text"><span class="mv-name">${mv.display_name}</span><span class="mv-pp" title="${movePower(mv)}">${movePower(mv)}</span><span class="mv-pp">${moveAccuracy(mv)}</span></span></li>`;
    const moves = [0, 1, 2, 3].map((i) => {
      const m = mon.moves[i];
      // vazio com as mesmas 3 linhas de um golpe (a mesma altura), só com o "—"
      if (!m) return `<li class="mv-row empty" data-slot="${i}"><span class="mv-text"><span class="mv-name muted">—</span><span class="mv-pp">&nbsp;</span><span class="mv-pp">&nbsp;</span></span></li>`;
      return moveLi(data.moves[m.name], `data-slot="${i}" draggable="true" title="Arraste para mudar a ordem"`);
    }).join('');
    const known = new Set(mon.moves.map((m) => m.name));
    const others = lineMoves(p, mon.level, data).filter((n) => !known.has(n));
    // evoluções disponíveis agora: botões ao lado do nome, no topo do resumo
    const evos = evolutionOptions(mon, p, player.bag);
    const otherMoves = others.map((n) => moveLi(data.moves[n], `data-move="${n}" draggable="true" title="Arraste para um dos movimentos"`)).join('');
    return {
      head: `<div class="sum-head t-head">
        <img class="sum-sprite" src="${mon.shiny ? p.images.shiny : p.images.front}" alt="" width="64" height="64">
        <div class="sum-id">
          <span class="dex-no">Nº ${pad3(p.id)}${mon.shiny ? ' · ✨' : ''}</span>
          <strong class="sum-name">${mon.nickname || p.display_name} ${gender}</strong>
          <span class="types">${typeIcons(p.types)}</span>
          <span class="muted">Nv. ${mon.level} · ${nature?.display_name ?? ''}${statusBadge(mon)}</span>
          <span class="sum-cp"><strong>CP ${combatPower(mon, data)}</strong> ${starsHtml(ivStars(mon))}</span>
          ${xpBar(monCapped(mon, data, levelCap(player.location || data.kanto.start, null)), `${expPct}%`, `Exp. ${mon.exp} (próximo nível: ${hi})`)}
          <p class="sum-ability"><strong>${ability?.display_name ?? mon.ability}</strong>${ability?.description ? ` <span class="muted">· ${ability.description}</span>` : ''}</p>
        </div>
        ${evos.length ? `<div class="sum-evolve">${evos.map((o, k) =>
          `<button type="button" class="btn" data-act="evolve" data-arg="${k}">Evoluir para ${data.pokemon[o.id].display_name}${o.item ? ` (${data.items[o.item]?.display_name ?? o.item})` : ''}</button>`).join('')}</div>` : ''}
      </div>`,
      stats: `<div class="t-stats" role="group" aria-label="Status">${statCells}</div>`,
      moves: `<ul class="moves t-moves">${moves}</ul>`,
      others: `<ul class="moves moves-alt">${otherMoves || '<li class="muted">Vazio.</li>'}</ul>`,
    };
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
    $('subtitle').textContent = `Pokédex · ${dex.caught.length}/${allIds.length} Pokémons capturados`; // no cabeçalho
  }


  function drawDexDetail() {
    const box = $('dex-detail');
    const { dex } = withProgress(loadPlayer());
    if (!dexSel || !dex.caught.includes(dexSel)) {
      box.innerHTML = '<p class="muted">Escolha um Pokémon.</p>';
      return;
    }
    const p = data.pokemon[dexSel];
    const where = [...(whereFound[p.id] || [])];
    const hasShiny = dex.shiny.includes(dexSel);
    const shiny = hasShiny && dexShiny;
    // sem shiny dessa espécie, o Brilhante aparece desabilitado
    const toggle = `<div class="seg" role="group" aria-label="Versão">
          <button type="button" class="tab" data-shiny="0" aria-pressed="${!shiny}">Normal</button>
          <button type="button" class="tab" data-shiny="1" aria-pressed="${shiny}"${hasShiny ? ''
            : ' disabled title="Capture um shiny desta espécie para ver"'}>Brilhante</button></div>`;
    box.innerHTML = `<button type="button" class="pager-btn dex-close" aria-label="Fechar">✕</button>
      <img class="dex-sprite" src="${shiny ? p.images.shiny : p.images.front}" alt="${p.display_name}${shiny ? ' (shiny)' : ''}" width="64" height="64">
      ${toggle}
      <span class="dex-no">Nº ${pad3(p.id)}</span>
      <strong class="dex-name">${p.display_name}</strong>
      <span class="types">${typeIcons(p.types)}</span>
      <span class="muted">${p.genus} · ${p.height_m.toLocaleString('pt-BR')} m · ${p.weight_kg.toLocaleString('pt-BR')} kg</span>
      <p class="dex-entry">${p.dex_entry ?? ''}</p>
      <p class="muted"><strong>Onde encontrar:</strong> ${where.length ? where.join(', ') : 'evolução'}</p>`;
    box.querySelector('.dex-close').addEventListener('click', () => $('view-dex').classList.remove('has-detail'));
    box.querySelectorAll('[data-shiny]').forEach((b) => b.addEventListener('click', () => {
      dexShiny = b.dataset.shiny === '1';
      playMonCry({ shiny: dexShiny }, p); // no Brilhante, o brilho junto com o grito
      drawDexDetail();
    }));
  }

  function renderDex() {
    drawDex();
    drawDexDetail();
  }

  // --- Mochila: bolsos, lista de itens e descrição ---
  let pocket = 'potions';
  let bagSel = null;
  function renderBag() {
    const { bag, money } = withProgress(loadPlayer());
    // "Outros" só aparece se tiver algo nele
    const used = new Set([...GAME_ITEMS, ...Object.keys(bag).filter((n) => bag[n] > 0)].filter((n) => data.items[n]).map((n) => bagPocketOf(data.items[n])));
    $('bag-pockets').innerHTML = Object.entries(BAG_POCKETS).filter(([k]) => used.has(k)).map(([k, label]) =>
      `<button type="button" class="tab" role="tab" data-pocket="${k}" aria-selected="${k === pocket}">${label}</button>`).join('')
      // o dinheiro no fim da linha das abas
      + `<span class="view-title bag-money" title="Dinheiro">₽ ${money.toLocaleString('pt-BR')}</span>`;
    $('bag-pockets').querySelectorAll('[data-pocket]').forEach((b) => b.addEventListener('click', () => {
      pocket = b.dataset.pocket;
      bagSel = null;
      sound.sfx('click');
      renderBag();
    }));
    // sempre os mesmos itens em cada bolso (todos os que o jogo dá: lojas, tesouros), na ordem
    // do jogo; os que não tem ficam apagados. Qualquer outro que esteja na mochila entra também
    const names = [...new Set([...GAME_ITEMS, ...Object.keys(bag).filter((n) => bag[n] > 0)])]
      .filter((n) => data.items[n] && bagPocketOf(data.items[n]) === pocket)
      .sort((a, b) => {
        const rank = (n) => (BAG_ORDER.includes(n) ? BAG_ORDER.indexOf(n) : BAG_ORDER.length + data.items[n].id);
        return rank(a) - rank(b);
      });
    if (!names.includes(bagSel)) bagSel = null;
    $('bag-list').innerHTML = names.map((name) => {
      const it = data.items[name];
      const qty = bag[name] ?? 0;
      return `<li><button type="button" class="bag-item${qty ? '' : ' none'}" data-item="${name}" aria-pressed="${name === bagSel}">
          ${it.image ? `<img src="${it.image}" alt="" width="24" height="24">` : '<span></span>'}
          <span class="bag-name">${it.display_name}</span><span class="bag-qty">×${qty}</span></button></li>`;
    }).join('');
    $('bag-list').querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => {
      bagSel = b.dataset.item;
      sound.sfx('click');
      renderBag();
    }));
    const it = data.items[bagSel];
    // onde conseguir: as lojas que vendem (na ordem do jogo) ou, tesouro, os selvagens derrotados
    const shops = it ? Object.keys(SHOPS).filter((sec) => SHOPS[sec].includes(bagSel))
      .sort((x, y) => townLevel(x) - townLevel(y)) : [];
    const treasure = TREASURES.find((t) => t.item === bagSel);
    const shopList = shops.length === Object.keys(SHOPS).length ? 'todas as lojas'
      : shops.map((sec) => data.kanto.sections[sec].name).join(', ');
    const where = shops.length ? `<p class="muted"><strong>Onde comprar:</strong> ${shopList}</p>`
      : treasure ? `<p class="muted"><strong>Onde conseguir:</strong> deixado por selvagens derrotados${treasure.min > 1 ? ` (a partir do Nv. ${treasure.min})` : ''}</p>` : '';
    $('bag-detail').innerHTML = it
      ? `<div class="bag-title">${it.image ? `<img src="${it.image}" alt="" width="24" height="24" class="bag-icon">` : ''}
        <strong>${it.display_name}</strong></div><p>${it.description ?? ''}</p>
        <p class="muted">${it.effect ?? ''}</p>${pocketOf(it) === 'treasures'
          ? `<p class="muted">Venda: ₽ ${sellPrice(it)}</p>` : priceOf(it) ? `<p class="muted">Preço: ₽ ${priceOf(it)}</p>` : ''}${where}`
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
      <ul class="badges">${badges}</ul>
      ${player.champion ? `<div class="hof"><span class="view-title">Hall da Fama</span>
        ${player.hall_of_fame.slice(-3).reverse().map((h) => `<p class="hof-row">
          <span class="muted">${new Date(h.date).toLocaleDateString('pt-BR')}</span>
          <span class="hof-team">${h.team.map((m) => `<span class="picon" title="${data.pokemon[m.species].display_name} Nv. ${m.level}"
            style="background-image:url(${data.pokemon[m.species].images.icon})"></span>`).join('')}</span></p>`).join('')}</div>` : ''}`;
  }

  // --- Loja (Poké Mart da cidade onde o jogador está): comprar o estoque, vender tesouros ---
  let shopTab = 'buy';
  const shopQty = {}; // quantidade escolhida em cada linha
  function renderShop() {
    const player = withProgress(loadPlayer());
    const sec = player.location || data.kanto.start;
    const stock = SHOPS[sec] || [];
    const owned = (name) => player.bag[name] ?? 0;
    // Pokémon à venda (SHOP_MONS) entram como linhas `mon-<id>`, depois dos itens
    const monsOwned = (id) => [...player.party, ...player.pc].filter((m) => m.species === id).length;
    const rows = shopTab === 'buy'
      ? [...stock.map((name) => ({ name, price: priceOf(data.items[name]), max: isKeyItem(data.items[name]) ? 1 : 99 })),
        ...(SHOP_MONS[sec] || []).map((m) => ({ name: `mon-${m.id}`, price: m.price, max: 99, mon: m }))]
      // vender: sempre os tesouros que os selvagens soltam (os que não tem ficam apagados), mais
      // qualquer outro tesouro que esteja na mochila
      : [...new Set([...TREASURES.map((t) => t.item),
        ...Object.keys(player.bag).filter((n) => owned(n) > 0 && data.items[n] && pocketOf(data.items[n]) === 'treasures')])]
        .map((name) => ({ name, price: sellPrice(data.items[name]), max: owned(name) }));
    const sellAll = rows.reduce((s, r) => s + r.price * r.max, 0);
    $('subtitle').textContent = `Loja · ${data.kanto.sections[sec].name}`; // no cabeçalho
    // abas à esquerda, o dinheiro no centro e o "Vender tudo" à direita
    $('view-shop').innerHTML = `
      <div class="shop-bar">
        <span class="bag-pockets" role="tablist">
          <button type="button" class="tab" role="tab" data-tab="buy" aria-selected="${shopTab === 'buy'}">Comprar</button>
          <button type="button" class="tab" role="tab" data-tab="sell" aria-selected="${shopTab === 'sell'}">Vender</button>
        </span>
        <span class="view-title shop-money" title="Seu dinheiro">₽ ${player.money.toLocaleString('pt-BR')}</span>
        <span class="shop-right">${shopTab === 'sell' ? `<button type="button" class="btn btn-ghost shop-all" data-sell-all${sellAll ? '' : ' disabled'}>Vender tudo · ₽ ${sellAll.toLocaleString('pt-BR')}</button>` : ''}</span>
      </div>
      <ul class="shop-list">${rows.length ? rows.map(({ name, price, max, mon }) => {
        const it = mon ? null : data.items[name];
        const sp = mon && data.pokemon[mon.id];
        // Máx. (e limite do +): comprando, o que o dinheiro paga só deste item (até 99, mínimo 1);
        // vendendo, tudo o que tem. Se o dinheiro baixou (comprou noutra linha), a quantidade
        // escolhida desce até o novo Máx.
        const top = shopTab === 'buy' ? Math.max(1, Math.min(max, Math.floor(player.money / price))) : max;
        const qty = Math.min(shopQty[name] ?? 1, top);
        if (shopQty[name] > top) shopQty[name] = Math.max(1, top);
        const total = price * qty;
        const had = shopTab === 'buy' && !mon && isKeyItem(it) && owned(name) > 0; // item-chave: só um
        const none = shopTab === 'sell' && !max; // tesouro que não tem: aparece apagado
        const can = shopTab === 'sell' ? !none : total <= player.money && !had;
        return `<li class="shop-row${none ? ' none' : ''}">
          ${mon ? `<span class="picon" style="background-image:url(${sp.images.icon})"></span>` : `<img src="${it.image}" alt="" width="24" height="24">`}
          <span class="shop-name">${mon ? `${sp.display_name} Nv. ${mon.level}` : it.display_name}<small class="muted">₽ ${price.toLocaleString('pt-BR')} · ${mon
            ? `no time e PC: ${monsOwned(mon.id)}` : `na mochila: ${owned(name)}`}</small></span>
          <span class="stepper">
            <button type="button" class="pager-btn" data-step="-1" data-item="${name}" aria-label="Menos"${qty <= 1 ? ' disabled' : ''}>−</button>
            <span class="stepper-qty">${qty}</span>
            <button type="button" class="pager-btn" data-step="1" data-item="${name}" aria-label="Mais"${qty >= top ? ' disabled' : ''}>+</button>
            <button type="button" class="pager-btn stepper-max" data-qty-max="${top}" data-item="${name}"
              aria-label="Quantidade máxima (${top})"${qty === top ? ' disabled' : ''}>Máx.</button>
          </span>
          <button type="button" class="btn" data-deal="${name}" data-qty="${qty}"${can ? '' : ' disabled'}>
            ${had ? 'Já tem' : `${shopTab === 'buy' ? 'Comprar' : 'Vender'} · ₽ ${total.toLocaleString('pt-BR')}`}</button>
        </li>`;
      }).join('') : `<li class="muted">${shopTab === 'buy' ? 'Esta cidade não tem loja.' : 'Nenhum tesouro para vender.'}</li>`}</ul>`;
    const view = $('view-shop');
    view.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      shopTab = b.dataset.tab;
      sound.sfx('click');
      renderShop();
    }));
    view.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
      const { item } = b.dataset;
      shopQty[item] = Math.max(1, (shopQty[item] ?? 1) + Number(b.dataset.step));
      renderShop();
    }));
    view.querySelectorAll('[data-qty-max]').forEach((b) => b.addEventListener('click', () => {
      shopQty[b.dataset.item] = Number(b.dataset.qtyMax);
      renderShop();
    }));
    view.querySelectorAll('[data-deal]').forEach((b) => b.addEventListener('click', () => deal(b.dataset.deal, Number(b.dataset.qty))));
    view.querySelector('[data-sell-all]')?.addEventListener('click', () => {
      for (const r of rows) deal(r.name, r.max, true);
      sound.sfx('click');
      toast(`Vendeu todos os tesouros por ₽ ${sellAll.toLocaleString('pt-BR')}.`, 'good');
      renderShop();
    });
  }

  // compra (aba Comprar) ou venda (aba Vender) de `qty` unidades
  function deal(name, qty, quiet = false) {
    const player = withProgress(loadPlayer());
    if (name.startsWith('mon-')) return buyMon(player, Number(name.slice(4)), qty);
    const it = data.items[name];
    if (shopTab === 'buy') {
      if (isKeyItem(it) && player.bag[name] > 0) return;
      const cost = priceOf(it) * qty;
      if (cost > player.money) return;
      player.money -= cost;
      player.bag[name] = (player.bag[name] ?? 0) + qty;
      toast(`Comprou ${qty}× ${it.display_name}.`, 'good');
    } else {
      qty = Math.min(qty, player.bag[name] ?? 0);
      if (!qty) return;
      player.bag[name] -= qty;
      player.money += sellPrice(it) * qty;
      if (!quiet) toast(`Vendeu ${qty}× ${it.display_name} por ₽ ${(sellPrice(it) * qty).toLocaleString('pt-BR')}.`, 'good');
    }
    savePlayer(player);
    if (quiet) return; // vender tudo: um som e um redesenho só, no fim
    sound.sfx('click');
    renderShop();
  }

  // Pokémon comprado: vai para o time ou, cheio, para o PC (como os presentes)
  function buyMon(player, id, qty) {
    const offer = (SHOP_MONS[player.location || data.kanto.start] || []).find((m) => m.id === id);
    const room = PARTY_SIZE - player.party.length + PC_MAX - player.pc.length; // vagas no time + PC
    if (!offer || offer.price * qty > player.money) return;
    if (qty > room) return toast(room ? `Só cabem mais ${room} Pokémon (PC cheio).` : `PC cheio (${PC_MAX} Pokémon): libere alguns para comprar.`, 'bad');
    player.money -= offer.price * qty;
    const first = !player.dex.caught.includes(id); // 1ª vez com a espécie: fanfarra
    let toPc = 0;
    for (let i = 0; i < qty; i++) {
      const mon = { ...createPokemon(data.pokemon[id], offer.level, data), met_at: new Date().toISOString() };
      if (player.party.length < PARTY_SIZE) player.party.push(mon);
      else { player.pc.push(mon); toPc++; }
      markCaught(player.dex, mon);
    }
    savePlayer(player);
    playCry(first ? CAUGHT_SOUND : data.pokemon[id].cry);
    toast(`Comprou ${qty}× ${data.pokemon[id].display_name}${toPc ? ` (${toPc} no PC)` : ''}.`, 'good');
    renderShop();
  }

  return { showView };
}

// --- início ----------------------------------------------------------------------------

// traduções pt-BR (src/data/pt_br.json) por cima dos dados, que os scripts geram em inglês
function applyPtBr(pt, { pokemon, moves, items, abilities, natures, kanto, leaders, trainers, types }) {
  const put = (list, key, tr) => list.forEach((x) => Object.assign(x, tr?.[x[key]]));
  put(moves, 'name', pt.moves);
  put(items, 'name', pt.items);
  put(abilities, 'name', pt.abilities);
  put(pokemon, 'id', pt.species);
  natures.forEach((n) => { n.display_name = pt.natures?.[n.name] ?? n.display_name; });
  for (const [sec, name] of Object.entries(pt.sections ?? {})) if (kanto.sections[sec]) kanto.sections[sec].name = name;
  trainers.forEach((t) => { t.name = pt.trainers?.[t.id] ?? t.name; });
  for (const l of Object.values(leaders).flat()) {
    l.name = pt.trainers?.[l.trainer] ?? l.name;
    if (l.badge) l.badge = pt.badges?.[l.badge] ?? l.badge;
  }
  TYPE_LABELS = { ...Object.fromEntries(types.map((t) => [t.name, t.display_name])), ...pt.types };
}

async function main() {
  const [trainers, pokemon, moves, natures, growth, kanto, encounters, leaders, music, abilities, items, types, ptBr] = await Promise.all([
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
    getJson('data/types.json'),
    getJson('data/pt_br.json'),
  ]);
  applyPtBr(ptBr, { pokemon, moves, items, abilities, natures, kanto, leaders, trainers, types });
  sound.init(music);
  const data = {
    pokemon: Object.fromEntries(pokemon.map((p) => [p.id, p])),
    moves: Object.fromEntries([...moves, STRUGGLE].map((m) => [m.name, m])),
    natures,
    growth,
    kanto,
    encounters,
    leaders,
    abilities: Object.fromEntries(abilities.map((a) => [a.name, a])),
    items: Object.fromEntries(items.map((i) => [i.name, i])),
    types: Object.fromEntries(types.map((t) => [t.name, t.attack])),
  };

  let battle = null;
  const here = () => loadPlayer().location || kanto.start;
  // chegou num lugar (moved) com Pokémon Center: vira o ponto de volta (curar é no botão
  // Curar). Batalhar só começa com selvagens e alguém de pé
  const arrive = (sec, { fight, moved }) => {
    const p = withProgress(loadPlayer());
    if (moved && CENTERS.includes(sec)) p.center = sec;
    savePlayer(p);
    if (!fight || !wildTable(sec, encounters, p.bag).length) return sound.setScene('map', sec);
    if (!p.party.some(isAlive)) {
      toast('Seu time precisa de um Centro Pokémon.', 'bad');
      return sound.setScene('map', sec);
    }
    menu.showView('battle', true);
    battle.start(sec);
    sound.setScene('battle', sec);
  };
  // ginásio da cidade ou Liga (Elite 4 + Campeão, em sequência): os times dos treinadores
  const challenge = (sec, kind) => {
    const p = withProgress(loadPlayer());
    if (!p.party.some(isAlive)) return toast('Seu time precisa de um Centro Pokémon.', 'bad');
    const { starter } = p;
    const list = kind === 'gym'
      ? [gymChallenge(sec, p, leaders)]
      : leaders[sec].filter((l) => l.role !== 'gym').sort((a, b) => a.order - b.order);
    menu.showView('battle', true);
    battle.start(sec, { trainers: list.map((l) => ({ ...rivalFor(l, p, trainers), team: l.team || l.teams[RIVAL_STARTER[starter] || 7] })) });
    sound.setScene('battle', sec);
  };
  const map = setupMap(trainers, data, { onArrive: arrive, onShop: () => menu.showView('shop'), onChallenge: challenge });
  // sair da batalha (por qualquer botão do menu) para o laço e volta a música do lugar
  const menu = setupMenu(trainers, data, () => {
    battle.stop();
    map.refresh();
    sound.setScene('map', here());
  }, () => map.refresh());
  battle = setupBattle(data, {
    trainers,
    // time todo desmaiado: volta para o último Pokémon Center (em Pallet, para casa), curado
    onWipe: (lostTo) => {
      playCry(DEFEAT_SOUND); // o jingle de derrota (selvagens, ginásio ou Liga)
      const p = withProgress(loadPlayer());
      healParty(p.party);
      // time todo desmaiado: volta ao Centro e perde a chain de capturas
      savePlayer({ ...p, location: p.center, cell: null, chain: null });
      const place = kanto.sections[p.center].name;
      toast(`${lostTo ? `Você perdeu para ${lostTo}…` : 'Seu time desmaiou…'} voltando ${p.center === 'MAPSEC_PALLET_TOWN' ? 'para casa' : `para o Centro Pokémon de ${place}`}.`, 'bad');
      menu.showView('map', true);
      map.show();
    },
    // venceu o ginásio (a insígnia já foi salva pela batalha) ou a Liga inteira
    onVictory: (beaten) => {
      const p = withProgress(loadPlayer());
      if (beaten.some((t) => t.role === 'champion')) {
        p.champion = true;
        p.hall_of_fame.push({
          date: new Date().toISOString(),
          team: p.party.map((m) => ({ species: m.species, level: m.level, shiny: m.shiny })),
        });
        savePlayer(p);
        toast('Parabéns! Você é o novo Campeão da Liga Pokémon!', 'good');
      }
      const gym = beaten.find((t) => t.role === 'gym');
      if (gym) toast(`Você venceu ${gym.name} e ganhou a ${gym.badge}!`, 'good');
      menu.showView('map', true);
      map.show();
    },
    // o jogo mudou em outra aba: a batalha parou sem salvar; volta ao mapa com o save de lá
    onElsewhere: () => {
      toast('O jogo foi aberto em outra aba. A batalha parou aqui.', 'bad');
      menu.showView('map', true);
      map.show();
    },
  });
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
    if (!confirm('Resetar o jogo? Seu treinador, seus Pokémon e todo o progresso serão apagados.')) return;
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
