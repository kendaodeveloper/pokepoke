const STORAGE_KEY = 'pokepoke.player';
const SETTINGS_KEY = 'pokepoke.settings';
const MUSIC_VOLUME = 0.45;
const SFX_VOLUME = 0.18;
const DEFAULT_TRAINER = 'red';
// formato de números e datas no idioma atual
const LOCALE = LANG === 'pt' ? 'pt-BR' : 'en-US';
// "Nv. 5" / "Lv. 5"
const lvText = (n) => t('app.lv', { n });
const GROUP_LABELS = {
  protagonist: t('app.group.protagonist'),
  rival: t('app.group.rival'),
  elite_four: t('app.group.elite_four'),
  leader: t('app.group.leader'),
  class: t('app.group.class'),
  story: t('app.group.story'),
  npc: t('app.group.npc'),
};
const SUBTITLES = {
  trainer: t('app.subtitle.trainer'),
  starter: t('app.subtitle.starter'),
  map: t('app.subtitle.map'),
};
const METHODS = {
  grass: t('app.method.grass'),
  surf: t('app.method.surf'),
  old_rod: t('app.method.old_rod'),
  good_rod: t('app.method.good_rod'),
  super_rod: t('app.method.super_rod'),
  rock_smash: t('app.method.rock_smash'),
};
const SPECIAL_METHODS = {
  gift: t('app.special.gift'), shop: t('app.special.shop'), 'npc-trade': t('app.special.trade'), static: t('app.special.static'),
  pokeflute: t('app.special.rare'), rare: t('app.special.rare'), event: t('app.special.event'),
};
// versões (Red/Blue/Yellow) na dica da chance de cada selvagem
const VERSION_TAGS = { red: 'R', blue: 'B', yellow: 'Y' };
const LEADER_ROLES = { gym: t('app.role.gym'), elite_four: t('app.role.elite_four'), champion: t('app.role.champion') };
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
// texto digitado pelo jogador (apelido) dentro de innerHTML
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function loadPlayer() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}

// chamado depois de cada save (o menu atualiza o aviso da Mochila)
let afterSave = null;
let saveFailedAt = 0;
function savePlayer(player) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(player)); } catch {
    // sem espaço (ou armazenamento bloqueado): avisa, no máximo uma vez por minuto (a batalha salva a cada evento)
    if (Date.now() - saveFailedAt > 60000) toast(t('app.toast.saveFailed'), 'bad');
    saveFailedAt = Date.now();
    return false;
  }
  afterSave?.(player);
  return true;
}

function showStep(name) {
  $('reset-map').disabled = name !== 'map'; // resetar só faz sentido com o jogo começado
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
    const tr = music.tracks[id];
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = tr.loop_start;
    source.loopEnd = Math.min(tr.loop_end, buffer.duration);
    source.connect(gain);
    source.start();
    $('toggle-music').title = t('app.music.title', { name: tr.name });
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
function portraitHtml(tr, big = false) {
  if (tr.front) return `<img src="${tr.front}" alt="${big ? tr.name : ''}" width="64" height="64"${big ? '' : ' loading="lazy"'}>`;
  return `<span class="unknown" ${big ? `role="img" aria-label="${t('app.portrait.none', { name: tr.name })}"` : 'aria-hidden="true"'}>?</span>`;
}

// treinador: retrato, nível e XP até o próximo nível (cabeçalho do mapa e da batalha)
// barra de XP: outra cor (e a dica) quando chegou no limite de nível da área com a XP cheia
// (cheia: quem já estava acima do limite também não sobe mais ali)
const xpBar = (capped, width, title, cls = '') =>
  `<span class="bar${cls}${capped ? ' capped' : ''}" title="${capped ? t('app.xp.capped') : title}"><span style="width:${capped ? '100%' : width}"></span></span>`;

// `cap`: limite de nível da área (a da batalha ou onde o jogador está)
function trainerChipHtml(player, trainers, data, cap = levelCap(player.location || data.kanto.start, null)) {
  const tr = trainers.find((x) => x.id === player.trainer) || trainers.find((x) => x.id === DEFAULT_TRAINER);
  const table = data.growth[PLAYER_GROWTH];
  const exp = player.trainer_exp ?? 0;
  const lv = trainerLevel(exp, data.growth);
  const lo = table[lv - 1];
  const hi = table[Math.min(lv, table.length - 1)];
  const fill = hi > lo ? Math.min(100, ((exp - lo) / (hi - lo)) * 100) : 100;
  return `${tr.front ? `<img src="${tr.front}" alt="" width="28" height="28">` : ''}
    <span class="tc-info"><span>${t('app.trainer.level', { lv })}</span>
      ${xpBar(trainerCapped(exp, data.growth, cap), `${fill}%`, `${exp.toLocaleString(LOCALE)} XP`)}
      <span class="muted">${exp.toLocaleString(LOCALE)} XP</span></span>`;
}

// nome de cada tipo em português (vem do pt_br.json ao carregar)
let TYPE_LABELS = {};
// etiqueta colorida do tipo, com o nome em português (as imagens do jogo têm o texto em inglês)
const typeBadge = (t) => `<span class="type-badge t-${t}">${TYPE_LABELS[t] ?? t}</span>`;
const typeIcons = (types) => types.map(typeBadge).join('');
// "★★★☆☆" da qualidade dos IVs (a nota de 1 a 5)
const starsHtml = (n) => `<span class="iv-stars" title="${t('app.stars.title', { n })}" aria-label="${t('app.stars.aria', { n })}">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`;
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
  groupSel.innerHTML = [['all', t('app.group.all')], ...groups].map(([g, label]) => `<option value="${g}">${label}</option>`).join('');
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
        btn.addEventListener('click', () => { sound.sfx('click'); select(t.id); });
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
    const tr = byId[id];
    $('portrait').innerHTML = portraitHtml(tr, true);
    $('walker').setAttribute('aria-label', t('app.trainer.walker', { name: tr.name }));
    animateWalker($('walker'), tr.overworld);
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
    sound.sfx('click');
    const name = nickname.value.trim().toUpperCase();
    if (!name) {
      $('status').textContent = t('app.trainer.needNickname');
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
      $('status').textContent = t('app.trainer.saveFailed');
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
      <span class="starter-no">${t('app.dexNo', { n: String(p.id).padStart(3, '0') })}</span>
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
    sound.sfx('click');
    const player = loadPlayer();
    player.party = [{ ...createPokemon(data.pokemon[selected], STARTER_LEVEL, data), gift: true, ball: GIVEN_BALL,
      met_at: new Date().toISOString(), met: { how: 'starter', sec: data.kanto.start } }];
    player.starter = selected;
    player.dex = { caught: [], shiny: [] };
    markCaught(player.dex, player.party[0]);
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
  // no lugar secreto (que não é uma seção) fica salvo só a célula dele; a seção segue a de antes
  const atSecret = (player) => player.cell?.[0] === SECRET_CELL[0] && player.cell?.[1] === SECRET_CELL[1];
  // lugar bloqueado ao redor do jogador: encosta (no mapa) num lugar que ele já pode acessar, mas
  // ainda não dá para ir. O aviso dele diz para continuar a jornada e voltar depois
  const onTheWay = (sec, p) => {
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
      btn.setAttribute('aria-label', secs.map(secName).join(t('app.join.and')));
      btn.dataset.sec = secs[0];
      btn.dataset.secs = secs.join(' ');
      btn.addEventListener('mouseenter', () => hover(btn));
      btn.addEventListener('focus', () => hover(btn));
      btn.dataset.cx = cx;
      btn.dataset.cy = cy;
      btn.addEventListener('click', () => go(secs, btn));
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
    hovered = btn ? btn.dataset.secs.split(' ') : null;
    drawSubtitle();
  }

  const here = () => {
    const p = loadPlayer();
    return t('app.map.here', { place: atSecret(p) ? '?' : secName(p.location || kanto.start) });
  };
  // no mapa, o subtítulo do cabeçalho diz onde o jogador está e, com o mouse num lugar, qual é
  let hovered = null; // seções da célula sob o mouse
  // por que cada lugar pisca (textos) e os que não têm mais nada a fazer: calculados em drawLeaders
  let dueWhy = new Map();
  let clearSecs = new Set();
  // o lugar sob o mouse: o nome e por que pisca (ou que está tudo feito)
  const hoverText = (secs) => {
    const name = secs.map(secName).join(' · ');
    const why = secs.flatMap((s) => dueWhy.get(s) ?? []);
    return why.length ? `${name} · ${why.join(' · ')}` : secs.every((s) => clearSecs.has(s)) ? `${name} · ${t('app.due.clear')}` : name;
  };
  let walking = null; // andando até outro lugar (walk): o nome dele
  let travelMode = 'walk'; // como está indo: 'walk', 'run' (Tênis de Corrida), 'bike' (Bicicleta), 'surf' (no mar) ou 'fly' (MO02 Voar)
  const drawSubtitle = () => {
    if ($('view-map').hidden) return;
    $('subtitle').textContent = walking ? t({ fly: 'app.map.flying', bike: 'app.map.biking', run: 'app.map.running', surf: 'app.map.surfing' }[travelMode] ?? 'app.map.going', { place: walking }) : `${here()} · ${hovered ? hoverText(hovered) : t('app.map.pick')}`; // sem lugar sob o mouse: o convite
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
      el.dataset.sw = sw; // para andar até outra célula (walk)
      el.dataset.sh = sh;
      moveSprite(el, [cx, cy], dx);
    };
    img.src = overworld;
  }
  function moveSprite(el, [cx, cy], dx = 0) {
    el.style.left = pct(gx + cx * cell + cell / 2 - el.dataset.sw / 2 + dx, mapW);
    el.style.top = pct(gy + cy * cell + cell / 2 + 1 - el.dataset.sh, mapH);
  }

  // clicar num lugar: o jogador vai até ele e, ao chegar, abre o painel (outra célula da área onde
  // ele já está também: anda até ela). Lugar bloqueado, ou a célula onde ele está, abre na hora.
  // Andando, outro clique no mapa não conta
  function go(secs, btn) {
    if (walking) return;
    const p = withProgress(loadPlayer());
    const at = p.location || kanto.start;
    const sec = secs.includes(at) ? at : secs.find((s) => isUnlocked(s, p, data.growth));
    const from = playerCell(p);
    const to = [Number(btn.dataset.cx), Number(btn.dataset.cy)];
    if (!sec || (to[0] === from[0] && to[1] === from[1])) return openArea(secs, btn);
    walk(legs(from, to, p), secName(sec)).then(() => {
      if (!$('view-map').hidden) return openArea(secs, btn);
      // foi para outra tela no caminho: chega sem abrir o painel nem trocar a música
      const q = withProgress(loadPlayer());
      savePlayer({ ...q, location: sec, cell: to, center: CENTERS.includes(sec) ? sec : q.center });
    });
  }

  // trechos da viagem: [{ to, dir: [dx, dy], ms, mode }]. Com a MO02 Voar, um só, em linha reta;
  // senão, pelo caminho da grade, um trecho por reta (mesma direção e mesmo modo: no mar, surfando)
  function legs(from, to, p) {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    if (p.bag.hm02 > 0) return [{ to, dir: [dx, dy], ms: Math.round(Math.hypot(dx, dy) * TRAVEL_MS_PER_CELL.fly), mode: 'fly' }];
    const land = p.bag.bicycle > 0 ? 'bike' : p.bag['running-shoes'] > 0 ? 'run' : 'walk';
    const out = [];
    const path = route(from, to, p);
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i];
      const dir = [x - path[i - 1][0], y - path[i - 1][1]];
      const mode = cellSecs(x, y).some((s) => SURF_SECS.includes(s)) ? 'surf' : land;
      const leg = out[out.length - 1];
      if (leg && leg.mode === mode && leg.dir[0] === dir[0] && leg.dir[1] === dir[1]) {
        leg.to = [x, y];
        leg.ms += TRAVEL_MS_PER_CELL[mode];
      } else out.push({ to: [x, y], dir, ms: TRAVEL_MS_PER_CELL[mode], mode });
    }
    return out;
  }

  // caminho mais curto pela grade (só para os lados, em cima e embaixo), de célula em célula: pelas
  // que têm algum lugar liberado (se não der, por qualquer uma com lugar). Lista de [cx, cy]
  const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function route(from, to, p) {
    const open = (x, y) => cellSecs(x, y).some((s) => isUnlocked(s, p, data.growth));
    return pathOn(from, to, open) ?? pathOn(from, to, (x, y) => cellSecs(x, y).length > 0) ?? [from, to];
  }
  function pathOn([fx, fy], [tx, ty], ok) {
    // distância (em passos) de cada célula até o destino
    const dist = Array.from({ length: rows }, () => Array(cols).fill(Infinity));
    const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? Infinity : dist[y][x]);
    dist[ty][tx] = 0;
    const queue = [[tx, ty]];
    for (const [x, y] of queue) {
      for (const [dx, dy] of STEPS) {
        const [nx, ny] = [x + dx, y + dy];
        if (at(nx, ny) !== Infinity || nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        if (!ok(nx, ny) && !(nx === fx && ny === fy)) continue;
        dist[ny][nx] = dist[y][x] + 1;
        queue.push([nx, ny]);
      }
    }
    if (at(fx, fy) === Infinity) return null;
    // da origem, sempre para uma célula mais perto; na mesma direção enquanto der (menos curvas)
    const path = [[fx, fy]];
    let dir = null;
    for (let [x, y] = [fx, fy]; x !== tx || y !== ty;) {
      const next = STEPS.filter(([dx, dy]) => at(x + dx, y + dy) === dist[y][x] - 1);
      dir = next.includes(dir) ? dir : next[0];
      [x, y] = [x + dir[0], y + dir[1]];
      path.push([x, y]);
    }
    return path;
  }

  // anda os trechos, um depois do outro (os passinhos são os mesmos em todo modo; muda o subtítulo)
  async function walk(legs, place) {
    const el = $('player');
    const map = $('map');
    walking = place;
    map.classList.add('is-walking');
    for (const { to, dir: [dx, dy], ms, mode } of legs) {
      travelMode = mode;
      drawSubtitle();
      // virado para onde anda: de lado (o quadro olha para a esquerda; espelhado, direita), de costas ou de frente
      const frame = Math.abs(dx) >= Math.abs(dy) ? 2 : dy < 0 ? 1 : 0;
      el.style.backgroundPosition = `${frame * 50}% 0`;
      el.style.transform = frame === 2 && dx > 0 ? 'scaleX(-1)' : '';
      el.style.transition = `left ${ms}ms linear, top ${ms}ms linear`;
      el.getBoundingClientRect(); // a transição parte da posição atual
      moveSprite(el, to);
      await new Promise((done) => setTimeout(done, ms));
    }
    el.style.transition = '';
    el.style.transform = '';
    el.style.backgroundPosition = '';
    map.classList.remove('is-walking');
    walking = null;
  }

  // posição do jogador: a célula salva (se for da seção, ou o lugar secreto) ou a célula principal da seção
  const playerCell = (player) => {
    if (atSecret(player)) return SECRET_CELL;
    const sec = player.location || kanto.start;
    const c = player.cell;
    return c && cellSecs(c[0], c[1]).includes(sec) ? c : kanto.sections[sec].cell;
  };

  // cheat: CHEAT_CLICKS cliques seguidos no treinador do cabeçalho (com o mapa na tela) dão o nível
  // máximo de treinador, as 8 insígnias (a Elite dos Quatro não), +₽ CHEAT_MONEY, +CHEAT_ITEMS de cada
  // item (item-chave e MO: 1), sem passar do máximo da mochila (addItem), e os CHEAT_MONS no PC (o que
  // não couber se perde). Um clique em qualquer outro lugar zera a contagem. Uma vez só por treinador (save)
  let cheatClicks = 0;
  document.addEventListener('click', (e) => { if (!e.target.closest('#hdr-trainer')) cheatClicks = 0; }, true);
  $('hdr-trainer').addEventListener('click', () => {
    if ($('view-map').hidden || walking || ++cheatClicks < CHEAT_CLICKS) return;
    cheatClicks = 0;
    const p = withProgress(loadPlayer());
    if (p.cheated) return;
    p.cheated = true;
    p.trainer_exp = Math.max(p.trainer_exp, data.growth[PLAYER_GROWTH][PLAYER_MAX_LEVEL - 1]);
    p.badges = Array.from({ length: BADGE_COUNT }, (_, i) => i + 1);
    p.money += CHEAT_MONEY;
    for (const name of Object.keys(data.items)) addItem(p.bag, name, CHEAT_ITEMS, data);
    let lost = 0;
    for (const id of CHEAT_MONS) {
      if (p.pc.length >= PC_MAX) { lost++; continue; }
      const mon = createPokemon(data.pokemon[id], MAX_LEVEL, data, Math.random, { shiny: true });
      mon.ivs = Object.fromEntries(STAT_KEYS.map((k) => [k, 31])); // 5 estrelas
      mon.ball = GIVEN_BALL;
      p.pc.push(mon);
      markCaught(p.dex, mon);
    }
    savePlayer(p);
    placePlayer();
    playCry(EVOLVED_SOUND); // a fanfarra de evolução
    toast(t('app.cheat.done', { lv: PLAYER_MAX_LEVEL, n: CHEAT_ITEMS, money: CHEAT_MONEY.toLocaleString(LOCALE), mons: CHEAT_MONS.length - lost })
      + (lost ? ` ${t('app.cheat.lost', { n: lost })}` : ''), 'good');
  });

  function placePlayer() {
    const player = loadPlayer();
    // andando (walk), o sprite está a caminho: o save só muda na chegada
    if (!walking) placeSprite($('player'), trainerById(player.trainer).overworld, playerCell(player));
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
  // segredo: depois da revanche da Liga, a silhueta do treinador secreto nas montanhas (SECRET_CELL),
  // sobre um círculo de cidade; clicar voa até lá (em linha reta, como com a MO02), o jogador fica lá
  // (como nos outros lugares) e abre o painel dele (openSecret)
  const secretTown = document.createElement('img');
  secretTown.className = 'secret-town';
  secretTown.src = 'assets/map/town.png';
  secretTown.alt = '';
  secretTown.style.left = pct(gx + SECRET_CELL[0] * cell, mapW);
  secretTown.style.top = pct(gy + SECRET_CELL[1] * cell, mapH);
  secretTown.style.width = pct(cell, mapW);
  secretTown.style.height = pct(cell, mapH);
  $('cells').before(secretTown);
  const secretEl = document.createElement('div');
  secretEl.className = 'leader silhouette';
  $('map').insertBefore(secretEl, $('player'));
  const secretBtn = document.createElement('button');
  secretBtn.type = 'button';
  secretBtn.className = 'cell secret-cell';
  secretBtn.setAttribute('aria-label', '?');
  secretBtn.title = '?';
  secretBtn.style.left = pct(gx + SECRET_CELL[0] * cell, mapW);
  secretBtn.style.top = pct(gy + SECRET_CELL[1] * cell, mapH);
  secretBtn.style.width = pct(cell, mapW);
  secretBtn.style.height = pct(cell, mapH);
  box.append(secretBtn);
  secretBtn.addEventListener('click', () => {
    if (walking) return;
    const p = withProgress(loadPlayer());
    if (!p.party.some(isAlive)) return toast(t('app.toast.needCenter'), 'bad');
    if (atSecret(p)) return openSecret();
    const from = playerCell(p);
    const [dx, dy] = [SECRET_CELL[0] - from[0], SECRET_CELL[1] - from[1]];
    walk([{ to: SECRET_CELL, dir: [dx, dy], ms: Math.round(Math.hypot(dx, dy) * TRAVEL_MS_PER_CELL.fly), mode: 'fly' }], '?')
      .then(() => {
        savePlayer({ ...withProgress(loadPlayer()), cell: SECRET_CELL });
        placePlayer();
        openSecret();
      });
  });
  placeSprite(secretEl, trainerById(SECRET_TRAINER).overworld, SECRET_CELL, cell / 2); // à direita, como os líderes

  // vencidos ficam em cinza: líder com a insígnia dele; o campeão, depois de vencer a revanche da Liga
  function drawLeaders() {
    const p = withProgress(loadPlayer());
    secretTown.hidden = secretEl.hidden = secretBtn.hidden = !p.league_rematch;
    secretEl.classList.toggle('is-done', p.secret_beaten);
    // piscam no mapa os lugares com o próximo passo da jornada: o próximo ginásio, algo a comprar
    // na Loja (shopDue), um presente ou uma troca (já possível) de espécie fora da Pokédex, a Liga
    // aberta (o título e depois a revanche) e, por fim, o treinador secreto. Ficam verdes os
    // liberados sem mais nada a fazer: sem líder a vencer nem nada a comprar, sem presente ou troca
    // que dê uma espécie nova e com todos os selvagens dali na Pokédex
    const caught = new Set(p.dex.caught);
    const names = (ids) => ids.map((id) => data.pokemon[id].display_name).join(', ');
    // os motivos de piscar (vazio: não pisca), para o subtítulo com o mouse em cima
    const why = (sec) => {
      if (!isUnlocked(sec, p, data.growth)) return [];
      const out = [];
      const gym = gymChallenge(sec, p, leaders);
      if (gym) out.push(t('app.due.gym', { name: gym.name }));
      if (leagueNext(sec, p, leaders, data.growth)) out.push(t(p.champion ? 'app.due.rematch' : 'app.due.league'));
      const buy = shopDue(sec, p, data);
      if (buy.length) out.push(t('app.due.buy', { items: buy.map((n) => (n.startsWith('mon-') ? data.pokemon[n.slice(4)].display_name : data.items[n].display_name)).join(', ') }));
      const gifts = newGifts(sec, p);
      if (gifts.length) out.push(t('app.due.gift', { names: gifts.map((g) => (g.item ? data.items[g.item] : data.pokemon[g.id]).display_name).join(', ') }));
      const trades = newTrades(sec, p);
      if (trades.length) out.push(t('app.due.trade', { names: names(trades.map((tr) => tr.get)) }));
      return out;
    };
    const done = (sec) => isUnlocked(sec, p, data.growth) && !shopDue(sec, p, data).length
      && !(leaders[sec] || []).some((l) => (l.role === 'gym' ? !p.badges.includes(l.order) : !p.league_rematch))
      && !newGifts(sec, p).length && !tradesAt(sec, p).some((tr) => !caught.has(tr.get)) && wildSpecies(sec, encounters).every((id) => caught.has(id));
    const secs = Object.keys(kanto.sections);
    dueWhy = new Map(secs.map((s) => [s, why(s)]));
    const open = new Set(secs.filter((s) => dueWhy.get(s).length));
    const finished = clearSecs = new Set(secs.filter(done));
    for (const c of cells) {
      const cs = c.dataset.secs.split(' ');
      c.classList.toggle('challenge', cs.some((s) => open.has(s)));
      c.classList.toggle('is-clear', cs.every((s) => finished.has(s)));
    }
    secretBtn.classList.toggle('challenge', p.league_rematch && !p.secret_beaten);
    secretBtn.classList.toggle('is-clear', p.secret_beaten);
    for (const { el, l: base } of leaderEls) {
      const l = rivalFor(base, p, trainers);
      // o campeão depende do treinador do jogador: troca o sprite se mudou
      if (el.dataset.trainer !== l.trainer) {
        el.dataset.trainer = l.trainer;
        const sec = Object.keys(leaders).find((k) => leaders[k].includes(base));
        placeSprite(el, trainerById(l.trainer).overworld, kanto.sections[sec].cell, cell / 2);
      }
      // o campeão (Liga): cinza só depois da revanche, como o ✓ cheio no painel
      const done = l.role === 'gym' ? p.badges.includes(l.order) : p.league_rematch;
      el.classList.toggle('is-done', done);
      el.title = `${LEADER_ROLES[l.role]}: ${l.name}${done ? t('app.leader.doneSuffix') : ''}`;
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
    $('area-title').hidden = opts.length > 1; // várias áreas: o select (ao lado do ✕) faz de título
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
  }

  // botões só com ícone: sem dica própria (motivo de estar desabilitado etc.), a dica é o nome
  function footTips() {
    for (const b of $('area-foot').children) if (!b.title) b.title = b.querySelector('.btn-txt').textContent;
  }

  const refreshArea = () => {
    if (selected?.secret) return renderSecret();
    renderArea(selected);
    renderGo();
  };

  // painel do lugar secreto: o título "?", o card do treinador (só a silhueta; o time, 6 bolas) e,
  // no rodapé, só o Batalhar
  function openSecret() {
    openCell?.classList.remove('is-open');
    openCell = secretBtn;
    secretBtn.classList.add('is-open');
    $('map-area').classList.add('is-dim');
    $('map').inert = true;
    $('area-title').textContent = '?';
    $('area-title').hidden = false;
    $('area-pick').hidden = true;
    selected = { secret: true };
    renderSecret();
    $('area').hidden = false;
    footTips();
  }
  function renderSecret() {
    const p = withProgress(loadPlayer());
    const pic = trainerById(SECRET_TRAINER).front;
    const ball = `<img src="${data.items['poke-ball'].image}" alt="" width="24" height="24">`;
    $('area-body').innerHTML = `<ul class="leaders"><li class="leader-card${p.secret_beaten ? ' is-done' : ''}">
      <span class="leader-pic"><img class="silhouette" src="${pic}" alt="" width="64" height="64"></span>
      <span class="leader-info">
        <span class="leader-name">?</span>
        <span class="mon-info">${t('app.role.secret')}</span>
        <span class="leader-team secret-team">${ball.repeat(SECRET_TEAM.length)}</span>
      </span>${p.secret_beaten ? `<span class="leader-done" role="img" aria-label="${t('app.leader.done')}" title="${t('app.leader.done')}">✓</span>` : ''}</li></ul>`;
    $('area-lock').hidden = true;
    for (const id of ['area-heal', 'area-shop', 'area-gift', 'area-trade', 'area-gym']) $(id).hidden = true;
    $('area-fight').hidden = false;
    $('area-fight').disabled = false;
    $('area-fight').classList.replace('btn-fight', 'btn-gym'); // roxo, como a Liga e os ginásios
    $('area-fight').classList.toggle('is-due', !p.secret_beaten); // o último desafio: pisca até vencer
    $('area-fight').title = t('app.leader.challenge', { name: '?' });
  }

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
    // só tem selvagem pescando ou surfando, e falta a vara / a MO03
    const needsRod = !wild && wildTable(selected.sec, encounters).length > 0;
    // "Vara Velha, Vara Boa ou MO03 Surfar" (na ordem de RODS)
    const missing = missingFor(selected.sec, encounters, p.bag).sort((a, b) => Object.values(RODS).indexOf(a) - Object.values(RODS).indexOf(b))
      .map((n) => data.items[n].display_name).join(', ').replace(/, ([^,]*)$/, `${t('app.join.or')}$1`);
    const open = isUnlocked(selected.sec, p, data.growth);
    $('area-lock').hidden = open;
    $('area-lock').textContent = open ? '' : `🔒 ${lockReason(selected.sec, p, data)}${onTheWay(selected.sec, p) ? t('app.area.onTheWay') : ''}.`;
    // Batalhar só aparece onde existem selvagens; desabilitado se o lugar está bloqueado ou se
    // só dá para pescar e falta a vara
    $('area-fight').classList.replace('btn-gym', 'btn-fight'); // (o do lugar secreto é roxo)
    $('area-fight').classList.remove('is-due');
    $('area-fight').hidden = !wild && !needsRod;
    $('area-fight').disabled = !open || !wild;
    $('area-fight').title = !open ? t('app.area.locked') : needsRod ? t('app.area.needRod', { items: missing }) : '';
    $('area-heal').hidden = !CENTERS.includes(selected.sec);
    const tLv = trainerLevel(p.trainer_exp, data.growth);
    const hurt = p.party.some((m) => (m.hp != null && m.hp < statsOf(m, data, tLv).hp) || m.status); // PS abaixo do máximo ou com status
    $('area-heal').disabled = !open || (isHere && !hurt);
    $('area-heal').title = isHere && !hurt ? t('app.area.healed') : t('app.area.heal');
    $('area-shop').hidden = !SHOPS[selected.sec];
    $('area-shop').disabled = !open;
    $('area-shop').title = '';
    $('area-shop').classList.toggle('is-due', open && shopDue(selected.sec, p, data).length > 0); // MO, pedra ou Pokémon que falta
    const gifts = giftsAt(selected.sec, p);
    // o presente que é o seu inicial (Bulbasaur em Cerulean, se começou com ele) aparece desabilitado
    const here = GIFTS.filter((g) => g.sec === selected.sec);
    const starterGift = here.find((g) => g.id === p.starter);
    $('area-gift').hidden = !here.length;
    $('area-gift').disabled = !open || !gifts.length;
    $('area-gift').classList.toggle('is-due', open && newGifts(selected.sec, p).length > 0); // item-chave ou espécie que falta na Pokédex
    $('area-gift').title = gifts.length ? gifts.map((g) => (g.item ? data.items[g.item].display_name : `${data.pokemon[g.id].display_name} ${lvText(g.level)}`)).join(', ')
      : starterGift && !p.gifts.some((id) => here.some((g) => g.id === id)) ? t('app.area.giftStarter', { name: data.pokemon[starterGift.id].display_name })
        : t('app.area.giftDone');
    const trades = tradesAt(selected.sec, p);
    $('area-trade').hidden = !TRADES.some((t) => t.sec === selected.sec);
    $('area-trade').disabled = !open || !trades.length;
    $('area-trade').classList.toggle('is-due', open && newTrades(selected.sec, p).length > 0); // espécie que falta na Pokédex
    $('area-trade').title = trades.length ? trades.map((t) => `${data.pokemon[t.give].display_name} → ${data.pokemon[t.get].display_name}`).join(', ')
      : t('app.area.tradeDone');
    const list = leaders[selected.sec] || [];
    const league = list.some((l) => l.role === 'elite_four');
    const btn = $('area-gym');
    // o ginásio se desafia pelo botão no card do líder; o rodapé fica só para a Liga
    btn.hidden = !league;
    btn.dataset.kind = 'league';
    btn.querySelector('.btn-txt').textContent = t('app.area.league');
    // depois do título, o botão é o da revanche: um "2" pequeno no canto de baixo à direita
    btn.querySelector('.btn-num')?.remove();
    if (league && p.champion) btn.insertAdjacentHTML('beforeend', '<span class="btn-num" aria-hidden="true">2</span>');
    // lugar bloqueado: a dica dos botões diz isso (não o que fariam)
    if (!open) for (const id of ['area-heal', 'area-shop', 'area-gift', 'area-trade']) $(id).title = t('app.area.locked');
    if (league) {
      const ready = leagueOpen(selected.sec, p, leaders, data.growth);
      btn.disabled = !open || !ready;
      btn.classList.toggle('is-due', open && leagueNext(selected.sec, p, leaders, data.growth)); // o título, depois a revanche
      btn.title = ready ? t(p.champion ? 'app.area.rematchE4' : 'app.area.challengeE4')
        : t('app.area.leagueNeeds', { lv: LEAGUE_LEVEL, n: p.badges.length });
    }
    footTips();
  }
  // viaja para a área aberta, se estiver liberada e o jogador não estiver nela (chegar num
  // lugar com centro já cura: onArrive). Já nela, só guarda a célula (andou para outra da mesma área)
  function travel() {
    const sec = selected.sec;
    const p = withProgress(loadPlayer());
    if (!isUnlocked(sec, p, data.growth)) return;
    const cell = [Number(openCell.dataset.cx), Number(openCell.dataset.cy)];
    if ((p.location || kanto.start) === sec && !atSecret(p)) {
      if (cellSecs(cell[0], cell[1]).includes(sec)) savePlayer({ ...p, cell });
      return;
    }
    savePlayer({ ...p, location: sec, cell });
    placePlayer();
    onArrive(sec, { fight: false, moved: true });
  }
  $('area-fight').addEventListener('click', () => {
    closeArea();
    if (selected.secret) return onChallenge(null, 'secret'); // o treinador secreto
    onArrive(selected.sec, { fight: true, moved: false });
  });
  $('area-heal').addEventListener('click', () => {
    const p = withProgress(loadPlayer());
    healParty(p.party);
    p.center = selected.sec;
    savePlayer(p);
    closeArea();
    playCry(HEAL_SOUND); // o jingle do Centro Pokémon
    toast(t('app.toast.healed'), 'good');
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
      if (g.item) { // item-chave: vai para a mochila (sempre cabe)
        addItem(p.bag, g.item, 1, data);
        got.push(data.items[g.item].display_name);
        continue;
      }
      if (!hasRoom(p)) break;
      const mon = { ...createPokemon(data.pokemon[g.id], g.level, data), met_at: new Date().toISOString(), met: { how: 'gift', sec }, gift: true, ball: GIVEN_BALL };
      const toParty = p.party.length < PARTY_SIZE;
      (toParty ? p.party : p.pc).push(mon);
      markCaught(p.dex, mon);
      p.gifts.push(g.id);
      got.push(`${data.pokemon[g.id].display_name} ${lvText(g.level)}${mon.shiny ? ' ✨' : ''}${toParty ? '' : ' (PC)'}`);
    }
    if (!got.length) return toast(t('app.toast.pcFullGift', { max: PC_MAX }), 'bad');
    savePlayer(p);
    playCry(CAUGHT_SOUND);
    toast(t('app.toast.gotGift', { list: got.join(', ') }) + (giftsAt(sec, p).length ? t('app.toast.giftRestPcFull') : ''), 'good');
    refreshArea(); // sem presentes, o botão desabilita; a lista marca os novos como capturados
    drawLeaders(); // o lugar para de piscar (ou fica verde)
  });
  // trocas do lugar: o mais fraco da espécie pedida, não shiny (tradeCandidate), sai e o recebido entra no mesmo lugar,
  // com o mesmo nível; sem nenhum dos pedidos no time nem no PC, só avisa
  $('area-trade').addEventListener('click', () => {
    const sec = selected.sec;
    const name = (id) => data.pokemon[id].display_name;
    // (sem os recebidos nesta mesma troca: na Rota 5, o Nidoran♂ que chegou não volta na outra)
    const findGive = (p, t, fresh = new Set()) => tradeCandidate(p, t.give, fresh);
    const pending = tradesAt(sec, withProgress(loadPlayer()));
    const missing = pending.filter((t) => !findGive(withProgress(loadPlayer()), t));
    // "um Raichu, um Venonat ou um Ponyta"
    const need = missing.map((tr) => t('app.trade.one', { name: name(tr.give) })).join(', ')
      .replace(/, ([^,]*)$/, `${t('app.join.or')}$1`);
    if (missing.length === pending.length) {
      sound.sfx('click');
      return toast(t('app.toast.tradeNeed', { need }), 'bad');
    }
    const p = withProgress(loadPlayer());
    const done = [];
    const fresh = new Set(); // uids recebidos agora
    for (const tr of pending) {
      const at = findGive(p, tr, fresh);
      if (!at) continue;
      const old = at.list[at.i];
      takeItem(old, p.bag, data); // o que segurava fica com o jogador
      const mon = { ...createPokemon(data.pokemon[tr.get], old.level, data), nickname: tr.nickname, met_at: new Date().toISOString(),
        met: { how: 'trade', sec: p.location || data.kanto.start }, gift: true, ball: GIVEN_BALL };
      at.list[at.i] = mon;
      fresh.add(mon.uid);
      markCaught(p.dex, mon);
      p.trades.push(tr.id);
      done.push(t('app.trade.pair', { old: old.nickname || name(tr.give), got: name(tr.get) }));
    }
    savePlayer(p);
    playCry(CAUGHT_SOUND);
    toast(t('app.toast.traded', { list: done.join(t('app.join.and')) })
      + (missing.length ? tn(missing.length, 'app.toast.tradeRestOne', 'app.toast.tradeRestMany', { need }) : ''), 'good');
    refreshArea(); // sem trocas pendentes, o botão desabilita; a lista marca os novos como capturados
    drawLeaders(); // o lugar para de piscar (ou fica verde)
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
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('keys-help')?.open) closeArea(); }); // com a ajuda aberta, o Esc só fecha ela

  const levels = (min, max) => (min === max ? lvText(min) : t('app.lvRange', { min, max }));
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
  // `missing`: o que falta para ele aparecer (a vara de pesca, o nível do treinador), já como o
  // sufixo da dica; deixa o card cinza
  const monHtml = (id, line1, line2, hint, where = [], missing = null) => {
    const p = data.pokemon[id];
    const caught = caughtIds.has(id);
    return `<li class="mon${missing ? ' off' : ''}" title="${p.display_name}${caught ? t('app.mon.caughtSuffix') : ''}${missing ?? ''}">
      <span class="picon" style="background-image:url(${p.images.icon})"></span>
      <span class="mon-name">${p.display_name}${caught ? `<img class="caught-icon" src="${data.items['poke-ball'].image}" alt="${t('app.mon.caught')}" width="12" height="12">` : ''}</span>
      <span class="mon-info"${hint ? ` title="${hint}"` : ''}><span class="nw">${line1}</span>${line2 ? ` · <span class="nw">${line2}</span>` : ''}</span>
      ${where.length ? `<span class="mon-vers">${where.map((w) => `<span class="ver ver-area">${w}</span>`).join('')}</span>` : ''}</li>`;
  };

  const leaderHtml = (base) => {
    const player = withProgress(loadPlayer());
    const l = rivalFor(base, player, trainers);
    const tr = trainerById(l.trainer);
    const league = l.role !== 'gym';
    // Elite 4 e Campeão depois do título: o time da revanche (mais forte e todo shiny)
    const base0 = l.team || l.teams[RIVAL_STARTER[player.starter] || 7];
    const team = league && player.champion ? rematchTeam(base0) : base0;
    // concluído: líder com a insígnia dele no bolso; Elite 4 e Campeão, depois de vencer a revanche
    // da Liga. Só o título (falta a revanche): o ✓ parcial, só contornado
    const done = league ? player.league_rematch : player.badges.includes(l.order);
    const partial = league && player.champion && !done;
    const doneTip = partial ? t('app.leader.partial') : t('app.leader.done');
    let action = done || partial ? `<span class="leader-done${partial ? ' partial' : ''}" role="img" aria-label="${doneTip}" title="${doneTip}">✓</span>` : '';
    // líder de ginásio: o botão de desafiar fica no próprio card (vira o ✓ depois de vencido);
    // a Liga continua no botão do rodapé
    if (l.role === 'gym' && !done) {
      const sec = Object.keys(leaders).find((k) => leaders[k].includes(base));
      const ready = isUnlocked(sec, player, data.growth) && gymChallenge(sec, player, leaders);
      const why = !isUnlocked(sec, player, data.growth) ? t('app.area.locked') : t('app.leader.beatFirst', { name: gymLeader(l.order - 1, leaders)?.name });
      action = `<button type="button" class="leader-fight${ready ? ' is-due' : ''}" data-gym="${sec}" title="${ready ? t('app.leader.challenge', { name: l.name }) : why}"
        aria-label="${ready ? t('app.leader.challenge', { name: l.name }) : why}"${ready ? '' : ' disabled'}>${MEDAL_ICON}</button>`;
    }
    return `<li class="leader-card${done ? ' is-done' : ''}">
      <span class="leader-pic">${portraitHtml(tr)}</span>
      <span class="leader-info">
        <span class="leader-name">${l.name}${l.type ? typeIcons([l.type]) : ''}</span>
        <span class="mon-info">${LEADER_ROLES[l.role]}${l.badge ? ` · ${l.badge}` : ''}</span>
        <span class="leader-team">${team.map((m) => {
          const p = data.pokemon[m.id];
          return `<span class="team-mon${m.shiny ? ' is-shiny' : ''}" title="${p.display_name}${m.shiny ? ' ✨' : ''} ${lvText(m.level)}">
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
        if (!e) byId.set(m.id, e = { id: m.id, min: m.min, max: m.max, chances: [], where: [] });
        e.min = Math.min(e.min, m.min);
        e.max = Math.max(e.max, m.max);
        e.chances.push([area.name, m.chance]);
        e.where.push(area.name);
      }
    }
    return [...byId.values()];
  };

  function renderArea({ sec, areas, special }) {
    const { dex, bag, trainer_exp: exp } = withProgress(loadPlayer());
    caughtIds = new Set(dex.caught);
    const tLv = trainerLevel(exp, data.growth);
    const groups = [];
    const list = leaders[sec];
    if (list) {
      const title = list[0].role === 'gym' ? t('app.area.gym') : t('app.area.pokemonLeague');
      groups.push(`<h3>${title}</h3><ul class="leaders">${list.map(leaderHtml).join('')}</ul>`);
    }
    const multi = areas.length > 1;
    for (const [key, label] of Object.entries(METHODS)) {
      const mons = mergeMons(areas, key);
      if (!mons.length) continue;
      const missing = hasRodFor(key, bag) ? null : t('app.mon.needsSuffix', { item: data.items[RODS[key]].display_name });
      groups.push(`<h3>${label}</h3><ul class="mons">${mons.map((m) => monHtml(m.id, levels(m.min, m.max),
        chance(m.chances.map(([, c]) => c)),
        m.chances.map(([area, c]) => (multi ? `${area}: ` : '') + chanceTitle(c)).join('\n'),
        multi && m.where.length < areas.length ? m.where : [], missing)).join('')}</ul>`);
    }
    // selvagens raros daqui que os dados do jogo não listam (ver RARE_WILDS)
    const rares = RARE_WILDS.filter((r) => r.secs.includes(sec) && !special.some((s) => s.id === r.id))
      .map((r) => ({ id: r.id, method: 'rare', level: r.level }));
    // os vendidos no Poké Mart (SHOP_MONS) aparecem como "Loja", não como o presente do jogo
    const sold = (s) => (SHOP_MONS[sec]?.some((m) => m.id === s.id) ? { ...s, method: 'shop' } : s);
    // trocas: as do FireRed (TRADES) no lugar das do Red/Blue/Yellow que vêm nos dados
    const trades = TRADES.filter((t) => t.sec === sec)
      .map((tr) => monHtml(tr.get, SPECIAL_METHODS['npc-trade'], data.pokemon[tr.give].display_name));
    // lendários, o Mew e os raros: só aparecem com o treinador no nível deles (ver rollWild)
    const minLv = (s) => (['gift', 'shop', 'npc-trade'].includes(s.method) ? 0
      : LEGENDARY_LEVELS[s.id] ?? RARE_WILDS.find((r) => r.id === s.id && r.secs.includes(sec))?.level ?? 0);
    const others = [...special.filter((s) => s.method !== 'npc-trade').map(sold), ...rares]
      .map((s) => {
        const lv = minLv(s);
        const early = tLv < lv;
        return monHtml(s.id, SPECIAL_METHODS[s.method] || s.method, early ? t('app.mon.trainerLv', { lv }) : lvText(s.level),
          '', [], early ? t('app.mon.trainerLvSuffix', { lv }) : null);
      });
    if (trades.length || others.length) {
      groups.push(`<h3>${t('app.area.special')}</h3><ul class="mons">${[...others, ...trades].join('')}</ul>`);
    }
    // limite de nível dos selvagens daqui (só onde dá pra batalhar com eles)
    const cap = levelCap(sec);
    if (cap < MAX_LEVEL && wildTable(sec, encounters).length) {
      groups.unshift(`<p class="area-cap">${t('app.area.cap', { cap })}</p>`);
    }
    $('area-body').innerHTML = groups.join('') || `<p class="muted">${t('app.area.empty')}</p>`;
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
  team: t('app.view.team'),
  dex: t('app.view.dex'),
  bag: t('app.view.bag'),
  trainer: t('app.view.trainer'),
  about: t('app.view.about'),
  shop: t('app.view.shop'),
  battle: t('app.view.battle'),
};
// todos os itens que dá para ter (os que as lojas vendem, os tesouros dos selvagens e os que só
// selvagens seguram, para roubar com Thief ou vir com a captura)
const GAME_ITEMS = [...new Set([...Object.values(SHOPS).flat(), ...TREASURES.map((t) => t.item), ...Object.keys(STARTING_BAG), RARE_CANDY, ...BERRIES.map((b) => b.item),
  ...Object.keys(SPECIES_ITEMS), FOCUS_BAND])];
// itens que a mochila usa num Pokémon do time (botão Usar)
const usableItem = (item) => !!(POTIONS[item.name] || REVIVES[item.name] || STATUS_CURES[item.name] || VITAMINS[item.name]
  || item.name === RARE_CANDY || item.category === 'evolution' || isHoldItem(item.name) || !!MACHINES[item.name]);
// ordem na mochila: Revives, Full Restore, Poções, remédios de status e bolas como na batalha;
// tesouros do mais barato ao mais caro; o resto (pedras, varas…) na ordem do jogo
const BAG_ORDER = [DEFAULT_REVIVE_PREFS, DEFAULT_RESTORE_PREFS, DEFAULT_POTION_PREFS, DEFAULT_CURE_PREFS, DEFAULT_BALL_PREFS]
  .flatMap((prefs) => prefs.map((p) => p.item)).concat(BERRIES.map((b) => b.item), Object.keys(VITAMINS), RARE_CANDY,
    LUCKY_EGG, Object.keys(TYPE_ITEMS), TREASURES.map((t) => t.item), Object.keys(MACHINES).sort());
// abas da mochila: o bolso "Itens" do jogo é separado por uso (cura — Poções, remédios e
// Revives —, frutas, vitaminas, itens de segurar e evolução — pedras, Link Cable e Rare Candy)
const BAG_POCKETS = {
  medicine: t('app.pocket.medicine'), berries: t('app.pocket.berries'), vitamins: t('app.pocket.vitamins'),
  held: t('app.pocket.held'), evolution: t('app.pocket.evolution'), machines: t('app.pocket.machines'),
  poke_balls: t('app.pocket.poke_balls'), key_items: t('app.pocket.key_items'), treasures: t('app.pocket.treasures'), items: t('app.pocket.items'),
};
const bagPocketOf = (item) => (isBerry(item.name) ? 'berries' : POTIONS[item.name] || STATUS_CURES[item.name] || REVIVES[item.name] ? 'medicine'
  : VITAMINS[item.name] ? 'vitamins' : isHoldItem(item.name) ? 'held'
    : item.category === 'evolution' || item.name === RARE_CANDY ? 'evolution' : MACHINES[item.name] ? 'machines' : pocketOf(item));
// STAT_KEYS vem do game.js
const STAT_NAMES = Object.fromEntries(STAT_KEYS.map((k) => [k, t(`app.stat.${k}`)]));
const STAT_SHORT = Object.fromEntries(STAT_KEYS.map((k) => [k, t(`app.statShort.${k}`)]));

// completa os dados de progresso de um jogo novo (valores iniciais)
function withProgress(player) {
  const p = { ...player };
  p.party ??= [];
  p.pc ??= [];
  // Pokédex: espécies capturadas e as que já teve shiny (libera a versão shiny no detalhe)
  p.dex ??= { caught: [], shiny: [] };
  p.bag ??= { ...STARTING_BAG };
  p.money ??= STARTING_MONEY;
  p.trainer_no ??= randInt(65536);
  p.badges ??= [];
  p.trainer_exp ??= 0;
  p.gifts ??= []; // espécies já ganhas de presente (GIFTS)
  p.trades ??= []; // trocas já feitas (TRADES)
  p.battle_lock ??= null; // batalha em andamento que ainda não dá para deixar (ver lockBattle)
  p.cheated ??= false; // já usou o cheat do cabeçalho (uma vez só)
  p.center ??= 'MAPSEC_PALLET_TOWN';
  // automáticos da batalha (healAt: fração do PS abaixo da qual a cura usa Poção) e a
  // prioridade de Poções, remédios de status, Revives e bolas
  p.auto ??= { heal: true, catch: true, catchMode: 'new', healAt: AUTO_HEAL_AT }; // heal: Poções, Full Heal e Revives
  p.battle_speed ??= 1;
  p.chain ??= null; // capturas seguidas da mesma espécie: { species, n } (aumenta o shiny dela)
  p.restore_prefs ??= DEFAULT_RESTORE_PREFS.map((x) => ({ ...x }));
  p.potion_prefs ??= DEFAULT_POTION_PREFS.map((x) => ({ ...x }));
  p.cure_prefs ??= DEFAULT_CURE_PREFS.map((x) => ({ ...x }));
  p.revive_prefs ??= DEFAULT_REVIVE_PREFS.map((x) => ({ ...x }));
  p.ball_prefs ??= DEFAULT_BALL_PREFS.map((x) => ({ ...x }));
  p.champion ??= false;
  p.league_rematch ??= false; // venceu a revanche da Liga (libera o treinador secreto)
  p.secret_beaten ??= false; // venceu o treinador secreto
  p.hall_of_fame ??= [];
  return p;
}

// ícone do PC (monitor) do botão de mandar para o PC
const PC_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h12v9H2zM4 4v5h8V4zM6 12h4v1h2v1H4v-1h2z"/></svg>';
// ícone de X do botão de liberar um Pokémon do PC (duas barras cruzadas, preenchidas como o do PC)
const RELEASE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2 8 6.5 12.5 2 14 3.5 9.5 8 14 12.5 12.5 14 8 9.5 3.5 14 2 12.5 6.5 8 2 3.5z"/></svg>';
// centraliza o desenho do sprite (sem as bordas transparentes, que variam de um Pokémon para
// outro) no lugar da imagem: --dx/--dy, em % do tamanho dela. O centro fica guardado por endereço
const spriteCenters = {};
function centerSprite(img) {
  const apply = (c) => {
    img.style.setProperty('--dx', `${(0.5 - c.x) * 100}%`);
    img.style.setProperty('--dy', `${(0.5 - c.y) * 100}%`);
  };
  if (spriteCenters[img.src]) return apply(spriteCenters[img.src]);
  const run = () => {
    const { naturalWidth: w, naturalHeight: h } = img;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    let px;
    try { px = ctx.getImageData(0, 0, w, h).data; } catch { return; } // (sem acesso aos pixels: fica como está)
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!px[(y * w + x) * 4 + 3]) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    if (x1 < 0) return;
    apply(spriteCenters[img.src] = { x: (x0 + x1 + 1) / 2 / w, y: (y0 + y1 + 1) / 2 / h });
  };
  if (img.complete && img.naturalWidth) run();
  else img.addEventListener('load', run, { once: true });
}

// purge: duas cópias sobrepostas, com um X na da frente (tira os repetidos)
const PURGE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6">'
  + '<path d="M4 10.5H1.5v-9h9V4"/><rect x="5.5" y="5.5" width="9" height="9" rx="1"/><path d="M8 8l4 4M12 8l-4 4"/></g></svg>';

// desafiar o líder de ginásio: uma medalha no traço dos ícones do painel (como o troféu da Liga)
const MEDAL_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 1.5h7M4.5 1.5L7 6.3M11.5 1.5L9 6.3"/><circle cx="8" cy="10.3" r="4.2"/><circle cx="8" cy="10.3" r="1.8"/></svg>';
// troféu da Liga (o mesmo do botão Liga Índigo), nas conquistas do cartão
const TROPHY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2h6v4a3 3 0 0 1-6 0zM5 3H2.8a2.2 2.2 0 0 0 2.4 3.2M11 3h2.2a2.2 2.2 0 0 1-2.4 3.2M8 9v3.5M5.5 14h5"/></svg>';
const pad3 = (n) => String(n).padStart(3, '0');

function setupMenu(trainers, data, onLeaveBattle, onShowMap) {
  const views = ['map', 'team', 'dex', 'bag', 'trainer', 'about', 'battle', 'shop'];
  const buttons = [...document.querySelectorAll('[data-view]')];
  let current = 'map';

  // na batalha os botões do menu (e os atalhos 1–6/Esc, que só apertam os botões) ficam
  // desabilitados; o do Mapa libera na hora da trava da batalha (battle_lock.until, no save).
  // Ginásio ou Liga (battle_lock.trainer): nem o Mapa libera, até ela acabar (vitória, derrota ou outra aba)
  let leaveTimer;
  function showView(name, quiet = false) {
    if (current === 'battle' && name !== 'battle') onLeaveBattle();
    current = name;
    clearTimeout(leaveTimer);
    const mapBtn = buttons.find((b) => b.dataset.view === 'map');
    const lock = name === 'battle' ? loadPlayer().battle_lock : null;
    for (const b of buttons) b.disabled = name === 'battle';
    $('toggle-lang').disabled = name === 'battle'; // trocar o idioma recarrega a página: na batalha, seria fugir
    mapBtn.title = t(name !== 'battle' ? 'html.menu.map' : lock?.trainer ? 'app.menu.leaveLocked' : 'app.menu.leaveWait');
    mapBtn.querySelector('.side-wait')?.remove();
    if (lock?.until) {
      // barrinha no botão do Mapa, esvaziando até liberar
      const ms = Math.max(0, lock.until - Date.now());
      mapBtn.insertAdjacentHTML('beforeend', `<span class="side-wait" aria-hidden="true"><span style="animation-duration:${ms}ms"></span></span>`);
      leaveTimer = setTimeout(() => {
        mapBtn.disabled = false;
        mapBtn.title = t('html.menu.map');
        mapBtn.querySelector('.side-wait')?.remove();
      }, ms);
    }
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
  // a Mochila pisca enquanto tiver pedra ou Link Cable que evolui alguém do time numa espécie fora da Pokédex
  const bagBtn = buttons.find((b) => b.dataset.view === 'bag');
  afterSave = (p) => bagBtn.classList.toggle('is-due', evoItemsReady(withProgress(p), data).length > 0);
  afterSave(loadPlayer());
  // Sobre: copiar o Pix copia e cola (o mesmo código do QR)
  $('about-pix').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('about-pix').dataset.code);
      $('about-pix-status').textContent = t('app.about.copied');
    } catch {
      $('about-pix-status').textContent = t('app.about.copyFailed');
    }
  });

  // --- Time: em cima, o time, os atributos e os golpes lado a lado (com o resumo do selecionado
  // sobre os dois últimos); embaixo, a faixa dos outros golpes e o PC ocupando o resto ---
  let teamSel = { where: 'party', i: 0 };
  // purgar: os do PC que saem — os repetidos mais fracos de cada espécie. Fica o de maior CP de cada
  // uma (contando a equipe, que nunca sai), todos os shinies e os presentes/trocas
  const cpOf = (m) => combatPower(m, data);
  // o mais forte de cada espécie: o de maior CP; empatado (o CP tem piso), o de maior nível e depois mais estrelas
  const stronger = (a, b) => (cpOf(a) - cpOf(b) || a.level - b.level || ivStars(a) - ivStars(b)) > 0;
  // o de maior CP de cada espécie é escolhido entre os normais: os shiny já ficam todos, então
  // não contam (senão um shiny mais forte levaria todos os normais da espécie)
  function purgeList(player) {
    const best = {};
    for (const m of [...player.party, ...player.pc]) {
      if (!m.shiny && (!best[m.species] || stronger(m, best[m.species]))) best[m.species] = m;
    }
    return player.pc.filter((m) => !m.shiny && !m.gift && best[m.species] !== m);
  }
  // filtro/ordem dos outros Pokémon (PC); só muda o que aparece: a ordem guardada é a de chegada
  let pcFilter = 'recent';
  const PC_FILTERS = {
    recent: { label: t('app.pc.recent'), sort: (a, b) => b.i - a.i },
    oldest: { label: t('app.pc.oldest'), sort: (a, b) => a.i - b.i },
    'level-desc': { label: t('app.pc.levelDesc'), sort: (a, b) => b.m.level - a.m.level || b.i - a.i },
    'level-asc': { label: t('app.pc.levelAsc'), sort: (a, b) => a.m.level - b.m.level || b.i - a.i },
    cp: { label: t('app.pc.cp'), sort: (a, b) => cpOf(b.m) - cpOf(a.m) || b.i - a.i },
    stars: { label: t('app.pc.stars'), sort: (a, b) => ivStars(b.m) - ivStars(a.m) || cpOf(b.m) - cpOf(a.m) },
    dex: { label: t('app.pc.dex'), sort: (a, b) => a.m.species - b.m.species || b.m.level - a.m.level },
    name: { label: t('app.pc.name'), sort: (a, b, name) => name(a.m).localeCompare(name(b.m), LOCALE) },
    shiny: { label: t('app.pc.shiny'), keep: (m) => m.shiny, sort: (a, b) => b.i - a.i },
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
        ? `<button type="button" class="slot-pc" data-act="to-pc" data-arg="${i}" title="${t('app.team.toPc')}"
            aria-label="${t('app.team.toPcAria', { name: mon.nickname || p.display_name })}"${player.party.length > 1 ? '' : ' disabled'}>${PC_ICON}</button>`
        : `<button type="button" class="slot-pc" data-act="release" data-arg="${i}"
            title="${mon.gift ? t('app.team.cantRelease') : t('app.team.release')}"
            aria-label="${t('app.team.releaseAria', { name: mon.nickname || p.display_name })}"${mon.gift ? ' disabled' : ''}>${RELEASE_ICON}</button>`;
      return `<li class="slot-li"><button type="button" class="slot${isAlive(mon) ? '' : ' fainted'}${mon.shiny ? ' is-shiny' : ''}" data-where="${where}" data-i="${i}" aria-pressed="${on}" draggable="true" title="${t(where === 'party' ? 'app.team.dragParty' : 'app.team.dragPc')}">
        <span class="picon" style="background-image:url(${p.images.icon})"></span>
        <span class="slot-name">${mon.nickname || p.display_name}</span>
        <span class="slot-lv">${lvText(mon.level)}${statusBadge(mon)}</span></button>${toPc}</li>`;
    };
    const slots = [...Array(PARTY_SIZE)].map((_, i) =>
      player.party[i] ? slot(player.party[i], 'party', i) : '<li class="slot slot-empty" data-drop="party" aria-hidden="true"></li>').join('');
    // (data-i continua sendo a posição real no PC: arrastar e soltar não muda)
    const pcName = (m) => m.nickname || data.pokemon[m.species].display_name;
    const filter = PC_FILTERS[pcFilter];
    const pc = player.pc.map((m, i) => ({ m, i })).filter(({ m }) => !filter.keep || filter.keep(m))
      .sort((a, b) => filter.sort(a, b, pcName)).map(({ m, i }) => slot(m, 'pc', i)).join('');
    const purgeN = purgeList(player).length;
    const pcSelect = `<span class="select pc-filter"><label class="sr-only" for="pc-filter">${t('app.pc.sortLabel')}</label>
      <select id="pc-filter">${Object.entries(PC_FILTERS).map(([k, f]) =>
    `<option value="${k}"${k === pcFilter ? ' selected' : ''}>${f.label}</option>`).join('')}</select></span>
      <button type="button" class="pager-btn pc-purge" data-act="purge"${purgeN ? '' : ' disabled'}
        title="${purgeN ? tn(purgeN, 'app.pc.purgeOne', 'app.pc.purgeMany') : t('app.pc.purgeNone')}"
        aria-label="${t('app.pc.purgeAria')}">${PURGE_ICON}</button>`;
    const mon = lists[teamSel.where][teamSel.i];
    const sum = summaryParts(mon, player);
    // faixa com rolagem lateral pelas setas (desligadas quando não há o que passar)
    const strip = (cls, title, list, extra = '') => `<div class="strip ${cls}">
        <div class="strip-bar"><span class="view-title">${title}</span>${extra}<span class="pager">
          <button type="button" class="pager-btn" data-scroll="-1" aria-label="${t('app.strip.prev')}">‹</button>
          <button type="button" class="pager-btn" data-scroll="1" aria-label="${t('app.strip.next')}">›</button></span></div>
        ${list}</div>`;
    // o redesenho troca as listas: guarda onde cada faixa estava (a dos golpes volta ao
    // começo quando muda o Pokémon) e a rolagem da tela (telas médias e celular: ela rola inteira)
    const was = (sel) => $('view-team').querySelector(sel)?.scrollLeft ?? 0;
    const keep = { pc: was('.t-pc .slots'), others: mon.uid === teamUid ? was('.t-others .moves') : 0,
      body: $('view-team').querySelector('.team-body')?.scrollTop ?? 0 };
    teamUid = mon.uid;
    $('view-team').innerHTML = `
      <div class="team-body">
        <div class="t-party-wrap"><span class="view-title">${t('app.team.party')}</span><ul class="slots t-party">${slots}</ul></div>
        ${sum.head}
        <span class="view-title t-moves-title">${t('app.team.moves')}</span>
        ${sum.stats}
        ${sum.moves}
        ${strip('t-others', t('app.team.otherMoves'), sum.others)}
        ${strip('t-pc', t('app.team.others', { n: player.pc.length }), `<ul class="slots pc" data-drop="pc">${pc
    || `<li class="muted">${player.pc.length ? t('app.pc.noneFilter') : t('app.empty')}</li>`}</ul>`, pcSelect)}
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
    centerSprite($('view-team').querySelector('.sum-sprite'));
    for (const [key, sel] of [['pc', '.t-pc .slots'], ['others', '.t-others .moves']]) {
      const ul = $('view-team').querySelector(sel);
      ul.addEventListener('scroll', () => syncStrip(ul));
      ul.scrollLeft = keep[key];
      syncStrip(ul);
    }
    $('view-team').querySelector('.team-body').scrollTop = keep.body;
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
      const entry = { name: from.name, on: true };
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
      if (!confirm(`${tn(out.size, 'app.confirm.purgeOne', 'app.confirm.purgeMany')}\n${t('app.confirm.purgeKeep')}`)) return;
      const selUid = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i]?.uid;
      player.pc = player.pc.filter((m) => !out.has(m));
      for (const m of out) takeItem(m, player.bag, data); // o que seguravam volta para a mochila
      if (teamSel.where === 'pc') {
        const at = player.pc.findIndex((m) => m.uid === selUid);
        teamSel = at >= 0 ? { where: 'pc', i: at } : { where: 'party', i: 0 };
      }
      savePlayer(player);
      sound.sfx('click');
      toast(tn(out.size, 'app.toast.purgedOne', 'app.toast.purgedMany'));
      return renderTeam();
    }
    if (act === 'release') { // `arg`: posição no PC; libera sem ganhar nada
      const i = Number(arg);
      const mon = player.pc[i];
      if (!mon || mon.gift) return;
      const name = mon.nickname || data.pokemon[mon.species].display_name;
      if (!confirm(t('app.confirm.release', { name, lv: mon.level }))) return;
      const selUid = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i]?.uid;
      player.pc.splice(i, 1);
      takeItem(mon, player.bag, data); // o que segurava volta para a mochila
      // a seleção acompanha quem estava selecionado (ou volta para o 1º do time)
      const at = player.pc.findIndex((m) => m.uid === selUid);
      if (teamSel.where === 'pc') teamSel = at >= 0 ? { where: 'pc', i: at } : { where: 'party', i: 0 };
      savePlayer(player);
      sound.sfx('click');
      toast(t('app.toast.released', { name }));
      return renderTeam();
    }
    if (act === 'take') { // tira o item que o selecionado segura (volta para a mochila)
      const mon = (teamSel.where === 'party' ? player.party : player.pc)[teamSel.i];
      if (!mon?.held) return;
      const old = takeItem(mon, player.bag, data);
      if (!old) return toast(t('app.hold.full', { item: data.items[mon.held].display_name }), 'bad');
      savePlayer(player);
      sound.sfx('click');
      toast(t('app.hold.back', { item: data.items[old].display_name }));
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
  }

  // pedaços do resumo do selecionado, cada um numa área da grade do Time
  function summaryParts(mon, player) {
    const p = data.pokemon[mon.species];
    const nature = data.natures.find((n) => n.name === mon.nature);
    const ability = data.abilities[mon.ability];
    // adaptadas ao jogo (Illuminate, Pressure…): o texto do que fazem aqui, não o do original
    const abilityText = ABILITY_NOTES.includes(mon.ability) ? t(`game.ability.${mon.ability}`) : ability?.description ?? '';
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
      return moveLi(data.moves[m.name], `data-slot="${i}" draggable="true" title="${t('app.team.dragMove')}"`);
    }).join('');
    const known = new Set(mon.moves.map((m) => m.name));
    const others = [...new Set([...lineMoves(p, mon.level, data), ...(mon.tm_moves ?? [])])].filter((n) => !known.has(n)); // + MTs/MOs
    const otherMoves = others.map((n) => moveLi(data.moves[n], `data-move="${n}" draggable="true" title="${t('app.team.dragOther')}"`)).join('');
    // item segurado, no canto de cima à direita (sempre: sem item, o espaço vazio dele)
    const heldIt = mon.held && data.items[mon.held];
    const ballIt = mon.ball && data.items[mon.ball]; // a bola em que veio, no canto de baixo à direita da foto
    // dica da bola: como e onde veio (capturado, inicial, presente, troca, comprado) e quando
    const metSec = mon.met && data.kanto.sections[mon.met.sec];
    const ballTip = ballIt && [metSec ? t(`app.met.${mon.met.how}`, { place: metSec.name, ball: ballIt.display_name }) : ballIt.display_name,
      mon.met_at && new Date(mon.met_at).toLocaleDateString(LOCALE)].filter(Boolean).join(' · ');
    const heldHtml = `<p class="sum-held">${heldIt
      ? `<img src="${heldIt.image}" alt="${heldIt.display_name}" title="${heldIt.display_name}" width="20" height="20">
        <button type="button" class="pager-btn sum-take" data-act="take" title="${t('app.team.take')}" aria-label="${t('app.team.take')}">${RELEASE_ICON}</button>`
      : `<span class="held-slot" role="img" title="${t('app.team.holdingNone')}" aria-label="${t('app.team.holdingNone')}"></span>`}</p>`;
    return {
      head: `<div class="sum-head t-head">
        <span class="sum-pic${mon.shiny ? ' is-shiny' : ''}"><img class="sum-sprite" src="${mon.shiny ? p.images.shiny : p.images.front}" alt="" width="64" height="64">${ballIt
          ? `<img class="sum-ball" src="${ballIt.image}" alt="${ballIt.display_name}" title="${ballTip}" width="20" height="20">` : ''}</span>
        <div class="sum-id">
          <div class="sum-top">
            <span class="dex-no">${t('app.dexNo', { n: pad3(p.id) })}</span>
            ${heldHtml}
          </div>
          <strong class="sum-name">${mon.nickname || p.display_name} ${gender}</strong>
          <span class="types">${typeIcons(p.types)}</span>
          <span class="muted">${lvText(mon.level)} · ${nature?.display_name ?? ''}${statusBadge(mon)}</span>
          <span class="sum-cp"><strong>CP ${combatPower(mon, data)}</strong> ${starsHtml(ivStars(mon))}</span>
          ${xpBar(monCapped(mon, data, levelCap(player.location || data.kanto.start, null)), `${expPct}%`, t('app.team.exp', { exp: mon.exp, next: hi }))}
        </div>
        <p class="sum-ability" title="${abilityText}"><strong>${ability?.display_name ?? mon.ability}</strong>${abilityText ? `<span class="muted">${abilityText}</span>` : ''}</p>
      </div>`,
      stats: `<div class="t-stats" role="group" aria-label="${t('app.team.stats')}">${statCells}</div>`,
      moves: `<ul class="moves t-moves">${moves}</ul>`,
      others: `<ul class="moves moves-alt">${otherMoves || `<li class="muted">${t('app.empty')}</li>`}</ul>`,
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
    $('subtitle').textContent = t('app.dex.subtitle', { n: dex.caught.length, total: allIds.length }); // no cabeçalho
  }


  function drawDexDetail() {
    const box = $('dex-detail');
    const { dex } = withProgress(loadPlayer());
    if (!dexSel || !dex.caught.includes(dexSel)) {
      box.innerHTML = `<p class="muted">${t('app.dex.pick')}</p>`;
      return;
    }
    const p = data.pokemon[dexSel];
    const where = [...(whereFound[p.id] || [])];
    const hasShiny = dex.shiny.includes(dexSel);
    const shiny = hasShiny && dexShiny;
    // sem shiny dessa espécie, o Brilhante aparece desabilitado
    const toggle = `<div class="seg" role="group" aria-label="${t('app.dex.version')}">
          <button type="button" class="tab" data-shiny="0" aria-pressed="${!shiny}">${t('app.dex.normal')}</button>
          <button type="button" class="tab" data-shiny="1" aria-pressed="${shiny}"${hasShiny ? ''
            : ` disabled title="${t('app.dex.shinyLocked')}"`}>${t('app.dex.shiny')}</button></div>`;
    box.innerHTML = `<button type="button" class="pager-btn dex-close" aria-label="${t('app.close')}">✕</button>
      <img class="dex-sprite" src="${shiny ? p.images.shiny : p.images.front}" alt="${p.display_name}${shiny ? t('app.dex.shinySuffix') : ''}" width="64" height="64">
      ${toggle}
      <span class="dex-no">${t('app.dexNo', { n: pad3(p.id) })}</span>
      <strong class="dex-name">${p.display_name}</strong>
      <span class="types">${typeIcons(p.types)}</span>
      <span class="muted">${p.genus} · ${p.height_m.toLocaleString(LOCALE)} m · ${p.weight_kg.toLocaleString(LOCALE)} kg</span>
      ${[['fr', 'FR', p.dex_entry], ['lg', 'LG', p.dex_entry_lg]].filter(([, , txt]) => txt).map(([cls, tag, txt]) =>
        `<p class="dex-entry"><span class="ver ver-${cls}" title="${t(`app.dex.${cls}`)}">${tag}</span> ${txt}</p>`).join('')}
      <p class="muted"><strong>${t('app.dex.where')}</strong> ${where.length ? where.join(', ') : t('app.dex.evolution')}</p>`;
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
  let pocket = 'medicine';
  let bagSel = null;
  function renderBag() {
    const player = withProgress(loadPlayer());
    const { bag, money } = player;
    // "Outros" só aparece se tiver algo nele
    const ready = evoItemsReady(player, data); // piscam até usar: a aba, o item e o Usar de quem evolui numa espécie nova
    const readyPockets = new Set(ready.map((n) => bagPocketOf(data.items[n])));
    const used = new Set([...GAME_ITEMS, ...Object.keys(bag).filter((n) => bag[n] > 0)].filter((n) => data.items[n]).map((n) => bagPocketOf(data.items[n])));
    $('bag-pockets').innerHTML = Object.entries(BAG_POCKETS).filter(([k]) => used.has(k)).map(([k, label]) =>
      `<button type="button" class="tab${readyPockets.has(k) ? ' is-due' : ''}" role="tab" data-pocket="${k}" aria-selected="${k === pocket}">${label}</button>`).join('')
      // o dinheiro no fim da linha das abas
      + `<span class="view-title bag-money" title="${t('app.bag.money')}">₽ ${money.toLocaleString(LOCALE)}</span>`;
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
      const mv = MACHINES[name] && data.moves[MACHINES[name]]; // MT/MO: o tipo do golpe antes do nome
      return `<li><button type="button" class="bag-item${qty ? '' : ' none'}${ready.includes(name) ? ' is-due' : ''}" data-item="${name}" aria-pressed="${name === bagSel}">
          ${it.image ? `<img src="${it.image}" alt="" width="24" height="24">` : '<span></span>'}
          <span class="bag-name">${mv ? typeIcons([mv.type]) : ''}${it.display_name}</span><span class="bag-qty">×${qty.toLocaleString(LOCALE)}</span></button></li>`;
    }).join('');
    $('bag-list').querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => {
      bagSel = b.dataset.item;
      sound.sfx('click');
      renderBag();
      // no celular (tudo numa coluna) rola até a descrição e o time
      if (matchMedia('(max-width: 720px)').matches) $('bag-detail').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));
    const it = data.items[bagSel];
    // onde conseguir: as lojas que vendem (na ordem do jogo) ou, tesouro, os selvagens derrotados
    const shops = it ? Object.keys(SHOPS).filter((sec) => SHOPS[sec].includes(bagSel))
      .sort((x, y) => townLevel(x) - townLevel(y)) : [];
    const treasure = [...TREASURES, ...BERRIES].find((t) => t.item === bagSel); // tesouros e frutas: drops
    const shopList = shops.length === Object.keys(SHOPS).length ? t('app.bag.allShops')
      : shops.map((sec) => data.kanto.sections[sec].name).join(', ');
    // o Rare Candy é vendido (Índigo) e também cai dos selvagens: mostra os dois
    const gift = it && GIFTS.find((g) => g.item === bagSel); // itens-chave de presente (as varas)
    const badgeItem = Object.keys(BADGE_ITEMS).find((n) => BADGE_ITEMS[n] === bagSel); // os tênis, com a insígnia
    const where = (gift ? `<p class="muted"><strong>${t('app.bag.whereGift')}</strong> ${data.kanto.sections[gift.sec].name}</p>` : '')
      + (badgeItem ? `<p class="muted"><strong>${t('app.bag.whereGet')}</strong> ${t('app.bag.afterBadge', { name: gymLeader(Number(badgeItem), data.leaders).name })}</p>` : '')
      + (shops.length ? `<p class="muted"><strong>${t('app.bag.whereBuy')}</strong> ${shopList}</p>`
      : treasure ? `<p class="muted"><strong>${t('app.bag.whereGet')}</strong> ${t('app.bag.dropped')}${treasure.min > 1 ? t('app.bag.fromLv', { lv: treasure.min }) : ''}</p>` : '')
      + (bagSel === RARE_CANDY ? `<p class="muted"><strong>${t('app.bag.whereGet')}</strong> ${t('app.bag.droppedRare')}</p>` : '');
    // pedra de evolução / Link Cable (no lugar da troca): quem evolui com ele, "de → para"
    const monChip = (p) => `<span class="bag-evo-mon"><span class="picon" style="background-image:url(${p.images.icon})"></span>${p.display_name}</span>`;
    const evos = Object.values(data.pokemon).flatMap((p) => p.evolution.to
      .filter((e) => e.trigger !== 'level-up' && (e.trigger === 'trade' ? TRADE_EVO_ITEM : e.item) === bagSel && data.pokemon[e.id])
      .map((e) => `<li>${monChip(p)}<span aria-hidden="true">→</span>${monChip(data.pokemon[e.id])}</li>`));
    const evolves = evos.length ? `<p class="muted"><strong>${t('app.bag.evolves')}</strong></p><ul class="bag-evos">${evos.join('')}</ul>` : '';
    // embaixo, os 6 do time (3×2), cada um com o botão do item selecionado: Usar (ou Segurar),
    // habilitado só em quem pode receber agora (regras do item: canUseItem / quem já segura)
    const tLv = trainerLevel(player.trainer_exp, data.growth);
    const hold = it && isHoldItem(bagSel);
    const usable = it && usableItem(it) && bag[bagSel] > 0;
    const party = [...Array(PARTY_SIZE)].map((_, i) => {
      const m = player.party[i];
      if (!m) return '<li class="bag-mon empty" aria-hidden="true"></li>';
      const sp = data.pokemon[m.species];
      const max = statsOf(m, data, tLv).hp;
      const hp = m.hp ?? max;
      const ok = usable && (hold ? m.held !== bagSel : canUseItem(bagSel, m, data, bag, tLv));
      const due = ok && evolutionOptions(m, sp, bag).some((o) => o.item === bagSel && !player.dex.caught.includes(o.id));
      const heldIt = m.held && data.items[m.held];
      const why = !it || !usableItem(it) ? '' : !usable ? '' : ok ? '' : ` · ${t(hold ? 'app.bag.alreadyHolds' : 'app.bag.cantUse')}`;
      const tip = `${m.nickname || sp.display_name} ${lvText(m.level)} · ${t('app.bag.hp', { hp, max })}${heldIt ? ` · ${t('app.team.holding')}: ${heldIt.display_name}` : ''}${why}`;
      return `<li class="bag-mon${isAlive(m) ? '' : ' out'}${m.shiny ? ' is-shiny' : ''}" title="${tip}">
          <span class="picon" style="background-image:url(${sp.images.icon})"></span>
          <span class="bag-mon-name">${m.nickname || sp.display_name}</span>
          <span class="held-slot bag-mon-held">${heldIt ? `<img src="${heldIt.image}" alt="" width="16" height="16">` : ''}</span>
          <span class="bag-mon-lv">${lvText(m.level)}${statusBadge(m)}</span>
          <span class="bar hp"><span style="width:${Math.round((hp / max) * 100)}%"></span></span>
          ${it && usableItem(it) ? `<button type="button" class="btn bag-mon-use${due ? ' is-due' : ''}" data-use="${i}"${ok ? '' : ' disabled'}>${t(hold ? 'app.bag.hold' : 'app.bag.use')}</button>`
    : `<span class="btn bag-mon-use is-off" aria-hidden="true">${t('app.bag.use')}</span>`}</li>`;
    }).join('');
    // MT/MO: o golpe que ensina — tipo, poder (ou Status) com o efeito, e precisão
    const machineMove = (item) => {
      const mv = MACHINES[item.name] && data.moves[MACHINES[item.name]];
      return mv ? `<p class="bag-move">${typeIcons([mv.type])}<span>${moveInfo(mv)}</span></p>` : '';
    };
    // mesmo item (usou ou segurou): a descrição fica onde estava, em vez de voltar ao topo
    const oldInfo = $('bag-detail').querySelector('.bag-info');
    const infoTop = oldInfo?.dataset.item === String(bagSel) ? oldInfo.scrollTop : 0;
    $('bag-detail').innerHTML = `<div class="bag-info" data-item="${bagSel ?? ''}">${it
      ? `<div class="bag-title">${it.image ? `<img src="${it.image}" alt="" width="24" height="24" class="bag-icon">` : ''}
        <strong>${it.display_name}</strong></div><p>${it.description ?? ''}</p>${machineMove(it)}
        <p class="muted">${it.effect ?? ''}</p>${pocketOf(it) === 'treasures'
          ? `<p class="muted">${t('app.bag.sell', { price: sellPrice(it).toLocaleString(LOCALE) })}</p>` : priceOf(it, player) && !isBerry(it.name) ? `<p class="muted">${t('app.bag.price', { price: priceOf(it, player).toLocaleString(LOCALE) })}</p>` : ''}${where}${evolves}`
      : `<p class="muted">${t('app.bag.pick')}</p>`}</div>
      <ul class="bag-party" aria-label="${t('app.team.party')}">${party}</ul>`;
    $('bag-detail').querySelector('.bag-info').scrollTop = infoTop;
    $('bag-detail').querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => (hold ? holdOn : useOn)(Number(b.dataset.use))));
  }

  // usa o item selecionado no Pokémon `i` do time e conta o que aconteceu
  function useOn(i) {
    const player = withProgress(loadPlayer());
    const mon = player.party[i];
    if (!mon) return;
    const name = mon.nickname || data.pokemon[mon.species].display_name;
    const res = useItem(bagSel, mon, data, player.bag, trainerLevel(player.trainer_exp, data.growth));
    if (!res) return;
    const msgs = [];
    if (res.healed) msgs.push(t('app.use.healed', { name, n: res.healed }));
    if (res.revived != null) msgs.push(t('app.use.revived', { name, hp: res.revived }));
    if (res.cured) msgs.push(t('app.use.cured', { name, cure: STATUS[res.cured].cure }));
    if (res.stat) msgs.push(t('app.use.vitamin', { name, stat: STAT_NAMES[res.stat] }));
    if (res.taught) msgs.push(t('app.use.taught', { name, move: data.moves[res.taught].display_name }));
    if (res.levels?.length) msgs.push(t('app.use.level', { name, level: mon.level }));
    for (const n of res.learned ?? []) msgs.push(t('app.use.learned', { name, move: data.moves[n].display_name }));
    if (res.evolved?.length) {
      markCaught(player.dex, mon);
      msgs.push(t('app.use.evolved', { name, to: data.pokemon[mon.species].display_name }));
      playCry(EVOLVED_SOUND); // a fanfarra da evolução
    } else sound.sfx('menu');
    savePlayer(player);
    toast(msgs.join(' '), 'good');
    renderBag();
  }

  // dá o item selecionado para o Pokémon `i` do time segurar (o que ele tinha volta para a mochila)
  function holdOn(i) {
    const player = withProgress(loadPlayer());
    const mon = player.party[i];
    const res = mon && holdItem(mon, bagSel, player.bag, data);
    if (!res) return;
    if (res.full) return toast(t('app.hold.full', { item: data.items[res.full].display_name }), 'bad');
    const name = mon.nickname || data.pokemon[mon.species].display_name;
    savePlayer(player);
    sound.sfx('menu');
    toast(t('app.hold.done', { name, item: data.items[bagSel].display_name })
      + (res.old ? ` ${t('app.hold.back', { item: data.items[res.old].display_name })}` : ''), 'good');
    renderBag();
  }

  // --- Cartão de treinador ---
  function renderTrainer() {
    const player = withProgress(loadPlayer());
    const tr = trainers.find((x) => x.id === player.trainer) || trainers.find((x) => x.id === DEFAULT_TRAINER);
    const gyms = Object.values(data.leaders).flat().filter((l) => l.role === 'gym').sort((a, b) => a.order - b.order);
    const since = player.created_at ? new Date(player.created_at).toLocaleDateString(LOCALE) : '—';
    const badges = gyms.map((g) => {
      const got = player.badges.includes(g.order);
      return `<li class="badge${got ? '' : ' missing'}" title="${g.badge} · ${g.name}${got ? '' : t('app.card.missing')}">
        <img src="${g.badge_icon}" alt="${g.badge}" width="16" height="16"></li>`;
    }).join('');
    // conquistas: a Liga, a revanche dela, o treinador secreto (só a silhueta, mesmo vencido) e a
    // Pokédex completa (os 151)
    const secretPic = trainers.find((x) => x.id === SECRET_TRAINER)?.front;
    const dexDone = Object.values(data.pokemon).every((sp) => player.dex.caught.includes(sp.id));
    const feats = [
      { got: player.champion, icon: TROPHY_ICON, label: t('app.card.featLeague') },
      { got: player.league_rematch, icon: `<span class="feat-icon">${TROPHY_ICON}<span class="btn-num">2</span></span>`, label: t('app.card.featRematch') },
      { got: player.secret_beaten, icon: secretPic ? `<img class="silhouette" src="${secretPic}" alt="" width="32" height="32">` : '?', label: '?' },
      { got: dexDone, icon: `<img src="${data.items['poke-ball'].image}" alt="" width="32" height="32">`, label: t('app.card.featDex') },
    ].map(({ got, icon, label }) => `<li class="feat${got ? '' : ' missing'}" title="${label}${got ? '' : t('app.card.notYet')}">
        ${icon}<span>${label}</span></li>`).join('');
    $('view-trainer').innerHTML = `
      <div class="tcard${player.champion ? ' tcard-champion' : player.badges.length >= BADGE_COUNT ? ' tcard-badges' : ''}">
      <div class="view-bar"><span class="view-title">${t('app.card.title')}</span>
        <span class="view-title">${t('app.card.idNo', { n: String(player.trainer_no).padStart(5, '0') })}</span></div>
      <div class="card-body">
        <dl class="card-info">
          <dt>${t('app.card.name')}</dt><dd>${escapeHtml(player.nickname)}</dd>
          <dt>${t('app.card.money')}</dt><dd>₽ ${player.money.toLocaleString(LOCALE)}</dd>
          <dt>${t('app.card.dex')}</dt><dd>${player.dex.caught.length}/${Object.keys(data.pokemon).length}</dd>
          <dt>${t('app.card.badges')}</dt><dd>${player.badges.length}/${BADGE_COUNT}</dd>
          <dt>${t('app.card.since')}</dt><dd>${since}</dd>
        </dl>
        <div class="card-pic">${portraitHtml(tr, true)}</div>
      </div>
      <ul class="badges">${badges}</ul>
      <ul class="feats" aria-label="${t('app.card.feats')}">${feats}</ul>
      </div>
      ${player.champion ? `<div class="hof"><span class="view-title">${t('app.card.hof')}</span>
        ${player.hall_of_fame.slice(-3).reverse().map((h) => `<p class="hof-row">
          <span class="muted">${new Date(h.date).toLocaleDateString(LOCALE)}</span>
          <span class="hof-team">${h.team.map((m) => `<span class="picon" title="${data.pokemon[m.species].display_name} ${lvText(m.level)}"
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
    const due = shopDue(sec, player, data); // o que a jornada ou a Pokédex pedem: a linha pisca até comprar
    // Pokémon à venda (SHOP_MONS) entram como linhas `mon-<id>`, depois dos itens
    const monsOwned = (id) => [...player.party, ...player.pc].filter((m) => m.species === id).length;
    const rows = shopTab === 'buy'
      // até o máximo da mochila (ITEM_MAX; item-chave: 1), descontado o que já tem
      ? [...stock.map((name) => ({ name, price: priceOf(data.items[name], player), max: (isKeyItem(data.items[name]) ? 1 : ITEM_MAX) - owned(name) })),
        ...(SHOP_MONS[sec] || []).map((m) => ({ name: `mon-${m.id}`, price: m.price, max: 99, mon: m }))]
      // vender: sempre os tesouros que os selvagens soltam (os que não tem ficam apagados), mais
      // qualquer outro tesouro que esteja na mochila
      : [...new Set([...TREASURES.map((t) => t.item),
        ...Object.keys(player.bag).filter((n) => owned(n) > 0 && data.items[n] && pocketOf(data.items[n]) === 'treasures')])]
        .map((name) => ({ name, price: sellPrice(data.items[name]), max: owned(name) }));
    const sellAll = rows.reduce((s, r) => s + r.price * r.max, 0);
    $('subtitle').textContent = t('app.shop.subtitle', { place: data.kanto.sections[sec].name }); // no cabeçalho
    // o redesenho troca a lista inteira: na mesma aba, a rolagem (da lista e da página) e o foco
    // (o botão clicado: −, +, Máx., comprar) voltam para onde estavam, em vez de subir tudo
    const oldList = $('view-shop').querySelector('.shop-list');
    const sameTab = oldList?.dataset.tab === shopTab;
    const listTop = sameTab ? oldList.scrollTop : 0;
    const pageTop = window.scrollY;
    const focused = sameTab && document.activeElement?.closest('#view-shop [data-item], #view-shop [data-deal]');
    const focusSel = focused && (focused.dataset.step ? `[data-step="${focused.dataset.step}"][data-item="${focused.dataset.item}"]`
      : focused.dataset.qtyMax ? `[data-qty-max][data-item="${focused.dataset.item}"]` : `[data-deal="${focused.dataset.deal}"]`);
    // abas à esquerda, o dinheiro no centro e o "Vender tudo" à direita
    $('view-shop').innerHTML = `
      <div class="shop-bar">
        <span class="bag-pockets" role="tablist">
          <button type="button" class="tab" role="tab" data-tab="buy" aria-selected="${shopTab === 'buy'}">${t('app.shop.buy')}</button>
          <button type="button" class="tab" role="tab" data-tab="sell" aria-selected="${shopTab === 'sell'}">${t('app.shop.sell')}</button>
        </span>
        <span class="view-title shop-money" title="${t('app.shop.yourMoney')}">₽ ${player.money.toLocaleString(LOCALE)}</span>
        <span class="shop-right">${shopTab === 'sell' ? `<button type="button" class="btn btn-ghost shop-all" data-sell-all${sellAll ? '' : ' disabled'}>${t('app.shop.sellAll', { total: sellAll.toLocaleString(LOCALE) })}</button>` : ''}</span>
      </div>
      <ul class="shop-list" data-tab="${shopTab}">${rows.length ? rows.map(({ name, price, max, mon }) => {
        const it = mon ? null : data.items[name];
        const sp = mon && data.pokemon[mon.id];
        // Máx. (e limite do +): comprando, o que o dinheiro paga só deste item (até encher a mochila, mínimo 1);
        // vendendo, tudo o que tem. Se o dinheiro baixou (comprou noutra linha), a quantidade
        // escolhida desce até o novo Máx.
        const top = shopTab === 'buy' ? Math.max(1, Math.min(max, price ? Math.floor(player.money / price) : max)) : max; // grátis: só o limite
        const qty = Math.min(shopQty[name] ?? 1, top);
        if (shopQty[name] > top) shopQty[name] = Math.max(1, top);
        const total = price * qty;
        const had = shopTab === 'buy' && !mon && isKeyItem(it) && owned(name) > 0; // item-chave: só um
        const none = shopTab === 'sell' && !max; // tesouro que não tem: aparece apagado
        const full = shopTab === 'buy' && !mon && !had && max <= 0; // já tem o máximo
        const can = shopTab === 'sell' ? !none : total <= player.money && !had && !full;
        return `<li class="shop-row${none ? ' none' : ''}${shopTab === 'buy' && due.includes(name) ? ' is-due' : ''}">
          ${mon ? `<span class="picon" style="background-image:url(${sp.images.icon})"></span>` : `<img src="${it.image}" alt="" width="24" height="24">`}
          <span class="shop-name">${mon ? `${sp.display_name} ${lvText(mon.level)}` : it.display_name}<small class="muted">${price ? `₽ ${price.toLocaleString(LOCALE)}` : t('app.shop.freeTag')} · ${mon
            ? t('app.shop.ownedMons', { n: monsOwned(mon.id) }) : t('app.shop.inBag', { n: owned(name).toLocaleString(LOCALE) })}</small></span>
          <span class="stepper">
            <button type="button" class="pager-btn" data-step="-1" data-item="${name}" aria-label="${t('app.shop.less')}"${qty <= 1 ? ' disabled' : ''}>−</button>
            <span class="stepper-qty">${qty}</span>
            <button type="button" class="pager-btn" data-step="1" data-item="${name}" aria-label="${t('app.shop.more')}"${qty >= top ? ' disabled' : ''}>+</button>
            <button type="button" class="pager-btn stepper-max" data-qty-max="${top}" data-item="${name}"
              aria-label="${t('app.shop.maxAria', { n: top })}"${qty === top ? ' disabled' : ''}>${t('app.shop.max')}</button>
          </span>
          <button type="button" class="btn" data-deal="${name}" data-qty="${qty}"${can ? '' : ' disabled'}>
            ${had ? t('app.shop.owned') : full ? t('app.shop.full') : shopTab === 'buy' && !total ? t('app.shop.free') // a Bicicleta, com o vale
    : t(shopTab === 'buy' ? 'app.shop.buyFor' : 'app.shop.sellFor', { total: total.toLocaleString(LOCALE) })}</button>
        </li>`;
      }).join('') : `<li class="muted">${shopTab === 'buy' ? t('app.shop.none') : t('app.shop.noTreasure')}</li>`}</ul>`;
    const view = $('view-shop');
    view.querySelector('.shop-list').scrollTop = listTop;
    if (sameTab) window.scrollTo(0, pageTop);
    const refocus = focusSel && view.querySelector(focusSel);
    // (o − e o + ficam desabilitados no limite: aí o foco vai para o botão de comprar/vender da linha)
    if (refocus) (refocus.disabled ? refocus.closest('li')?.querySelector('[data-deal]') : refocus)?.focus({ preventScroll: true });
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
      toast(t('app.toast.soldAll', { total: sellAll.toLocaleString(LOCALE) }), 'good');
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
      const cost = priceOf(it, player) * qty;
      if (cost > player.money) return;
      qty = addItem(player.bag, name, qty, data); // não passa do máximo
      if (!qty) return;
      player.money -= priceOf(it, player) * qty;
      toast(t('app.toast.bought', { qty, name: it.display_name }), 'good');
    } else {
      qty = Math.min(qty, player.bag[name] ?? 0);
      if (!qty) return;
      player.bag[name] -= qty;
      player.money += sellPrice(it) * qty;
      if (!quiet) toast(t('app.toast.sold', { qty, name: it.display_name, total: (sellPrice(it) * qty).toLocaleString(LOCALE) }), 'good');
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
    if (qty > room) return toast(room ? t('app.toast.roomLeft', { n: room }) : t('app.toast.pcFullBuy', { max: PC_MAX }), 'bad');
    player.money -= offer.price * qty;
    const first = !player.dex.caught.includes(id); // 1ª vez com a espécie: fanfarra
    let toPc = 0;
    for (let i = 0; i < qty; i++) {
      const mon = { ...createPokemon(data.pokemon[id], offer.level, data), met_at: new Date().toISOString(),
        met: { how: 'shop', sec: player.location || data.kanto.start }, ball: GIVEN_BALL };
      if (player.party.length < PARTY_SIZE) player.party.push(mon);
      else { player.pc.push(mon); toPc++; }
      markCaught(player.dex, mon);
    }
    savePlayer(player);
    playCry(first ? CAUGHT_SOUND : data.pokemon[id].cry);
    toast(t('app.toast.bought', { qty, name: `${data.pokemon[id].display_name}${toPc ? t('app.toast.toPcSuffix', { n: toPc }) : ''}` }), 'good');
    renderShop();
  }

  return { showView };
}

// --- início ----------------------------------------------------------------------------

// traduções pt-BR (src/data/pt_br.json) por cima dos dados, que os scripts geram em inglês
function applyPtBr(pt, { pokemon, moves, items, abilities, natures, kanto, leaders, trainers, types, encounters, music }) {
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
  // áreas dos encontros (Safari: Centro, Leste…; os andares, 1F/B1F, ficam como no jogo) e nomes das músicas
  for (const e of Object.values(encounters)) for (const a of e.areas ?? []) a.name = pt.areas?.[a.name] ?? a.name;
  for (const [id, name] of Object.entries(pt.music ?? {})) if (music.tracks[id]) music.tracks[id].name = name;
}

async function main() {
  // idioma: textos fixos do HTML e o botão PT/EN (mostra o atual; clicar troca)
  applyStaticI18n();
  const langBtn = $('toggle-lang');
  langBtn.textContent = LANG.toUpperCase();
  langBtn.title = t('lang.switch');
  langBtn.setAttribute('aria-label', t('lang.switch'));
  langBtn.addEventListener('click', () => setLang(LANG === 'pt' ? 'en' : 'pt'));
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
  // dados em inglês por padrão; em português, a tradução de pt_br.json por cima
  if (LANG === 'pt') applyPtBr(ptBr, { pokemon, moves, items, abilities, natures, kanto, leaders, trainers, types, encounters, music });
  else TYPE_LABELS = Object.fromEntries(types.map((tp) => [tp.name, tp.display_name]));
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
  // cada aba tem um id, guardado na trava da batalha; a aba dona da trava responde (tabAlive) se
  // ainda está aberta, para quem abre o jogo em outra aba não tratar isso como fuga
  const TAB_ID = newId();
  const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('pokepoke.tabs') : null;
  tabs?.addEventListener('message', (e) => {
    if (e.data?.ping && e.data.ping === TAB_ID && loadPlayer().battle_lock?.tab === TAB_ID) tabs.postMessage({ pong: TAB_ID });
  });
  const tabAlive = (id) => new Promise((resolve) => {
    if (!tabs || !id) return resolve(false);
    const done = (ok) => {
      clearTimeout(timer);
      tabs.removeEventListener('message', onPong);
      resolve(ok);
    };
    const onPong = (e) => { if (e.data?.pong === id) done(true); };
    const timer = setTimeout(() => done(false), 300);
    tabs.addEventListener('message', onPong);
    tabs.postMessage({ ping: id });
  });
  // trava da batalha, no save: até quando não dá para sair (selvagens: leaveDelay) ou, em ginásio e
  // Liga, até acabar. Sair antes (recarregar ou fechar a página) conta como o time todo desmaiado
  // (Diglett's Cave: Arena Trap, a espera é maior; Run Away no 1º de pé do time: menor)
  const lockBattle = (p, trainer, sec = null) => savePlayer({ ...p, battle_lock: trainer ? { trainer: true, tab: TAB_ID }
    : { until: Date.now() + leaveDelay(trainerLevel(p.trainer_exp, data.growth)) * (ARENA_TRAP_SECS.includes(sec) ? ARENA_TRAP_MULT : 1)
      * (p.party.find(isAlive)?.ability === 'run-away' ? RUN_AWAY_MULT : 1) * 1000, tab: TAB_ID } });
  // só a aba dona solta a trava: a que parou porque outra aba começou uma batalha não mexe no save
  const unlockBattle = () => {
    const p = loadPlayer();
    if (p.battle_lock?.tab === TAB_ID) savePlayer({ ...p, battle_lock: null });
  };
  const lockActive = (lock) => !!lock && (lock.trainer || Date.now() < lock.until);
  // chegou num lugar (moved) com Pokémon Center: vira o ponto de volta (curar é no botão
  // Curar). Batalhar só começa com selvagens e alguém de pé
  const arrive = (sec, { fight, moved }) => {
    const p = withProgress(loadPlayer());
    if (moved && CENTERS.includes(sec)) p.center = sec;
    savePlayer(p);
    if (!fight || !wildTable(sec, encounters, p.bag).length) return sound.setScene('map', sec);
    if (!p.party.some(isAlive)) {
      toast(t('app.toast.needCenter'), 'bad');
      return sound.setScene('map', sec);
    }
    lockBattle(p, false, sec);
    menu.showView('battle', true);
    battle.start(sec);
    sound.setScene('battle', sec);
  };
  // ginásio da cidade, Liga (Elite 4 + Campeão, em sequência) ou o treinador secreto: os times dos treinadores
  const challenge = (sec, kind) => {
    const p = withProgress(loadPlayer());
    if (!p.party.some(isAlive)) return toast(t('app.toast.needCenter'), 'bad');
    if (kind === 'secret') {
      lockBattle(p, true);
      menu.showView('battle', true);
      battle.start(SECRET_SEC, { trainers: [{ trainer: SECRET_TRAINER, name: '?', role: 'secret', silhouette: true,
        team: SECRET_TEAM.map((id) => ({ id, level: MAX_LEVEL, shiny: true })) }] });
      return sound.setScene('battle', SECRET_SEC);
    }
    const { starter } = p;
    const list = kind === 'gym'
      ? [gymChallenge(sec, p, leaders)]
      : leaders[sec].filter((l) => l.role !== 'gym').sort((a, b) => a.order - b.order);
    // Liga depois do título: revanche, com os mesmos times mais fortes (REMATCH_LEVEL_BONUS) e todos shiny
    const rematch = kind !== 'gym' && p.champion;
    const teamOf = (l) => {
      const team = l.team || l.teams[RIVAL_STARTER[starter] || 7];
      return rematch ? rematchTeam(team) : team;
    };
    lockBattle(p, true);
    menu.showView('battle', true);
    battle.start(sec, { trainers: list.map((l) => ({ ...rivalFor(l, p, trainers), team: teamOf(l), rematch })) });
    sound.setScene('battle', sec);
  };
  const map = setupMap(trainers, data, { onArrive: arrive, onShop: () => menu.showView('shop'), onChallenge: challenge });
  // sair da batalha (por qualquer botão do menu) para o laço e volta a música do lugar
  const menu = setupMenu(trainers, data, () => {
    battle.stop();
    unlockBattle();
    map.refresh();
    sound.setScene('map', here());
  }, () => map.refresh());
  battle = setupBattle(data, {
    trainers,
    // time todo desmaiado: volta para o último Pokémon Center (em Pallet, para casa), curado
    onWipe: (lostTo) => wipe(lostTo ? t('app.wipe.lostTo', { name: lostTo }) : t('app.wipe.fainted')),
    // venceu o ginásio (a insígnia já foi salva pela batalha) ou a Liga inteira
    onVictory: (beaten) => {
      unlockBattle();
      // venceu (ginásio, Liga inteira ou o secreto): o time volta curado para o mapa
      const p = withProgress(loadPlayer());
      healParty(p.party);
      savePlayer(p);
      // (o título de Campeão e o Hall da Fama a batalha já salvou)
      const champ = beaten.find((t) => t.role === 'champion');
      if (champ) toast(t(champ.rematch ? 'app.toast.rematchWon' : 'app.toast.champion'), 'good');
      if (beaten.some((t) => t.role === 'secret')) toast(t('app.toast.secretWon'), 'good');
      const gym = beaten.find((t) => t.role === 'gym');
      if (gym) toast(t('app.toast.gymWon', { name: gym.name, badge: gym.badge }), 'good');
      menu.showView('map', true);
      map.show();
    },
    // o jogo mudou em outra aba: a batalha parou sem salvar; volta ao mapa com o save de lá
    onElsewhere: () => {
      toast(t('app.toast.elsewhere'), 'bad');
      menu.showView('map', true);
      map.show();
    },
  });
  // time todo desmaiado (ou saiu da batalha antes da hora): volta ao Centro curado, perde a chain
  // de capturas e parte do dinheiro. `lost`: o começo do aviso
  function wipe(lost) {
    playCry(DEFEAT_SOUND); // o jingle de derrota (selvagens, ginásio ou Liga)
    const p = withProgress(loadPlayer());
    healParty(p.party);
    const fine = Math.floor(p.money * WIPE_MONEY_LOSS);
    savePlayer({ ...p, location: p.center, cell: null, chain: null, money: p.money - fine, battle_lock: null });
    const place = kanto.sections[p.center].name;
    toast(t(p.center === 'MAPSEC_PALLET_TOWN' ? 'app.wipe.home' : 'app.wipe.center', { lost, place })
      + (fine ? ` ${t('app.wipe.money', { n: fine.toLocaleString(LOCALE) })}` : ''), 'bad');
    menu.showView('map', true);
    map.show();
  }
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
    if (!confirm(t('app.confirm.reset'))) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    location.reload();
  };
  $('reset-map').addEventListener('click', reset);

  const player = loadPlayer();
  const hasParty = player.party?.length && data.pokemon[player.party[0].species];
  const lock = player.battle_lock;
  // a batalha segue aberta em outra aba: abrir esta não é fugir (a de lá para, porque o save mudou)
  const elsewhere = hasParty && lock && await tabAlive(lock.tab);
  // a página recarregou (ou fechou) no meio da batalha, antes de poder sair: conta como derrota
  if (hasParty && !elsewhere && lockActive(lock)) {
    startJourney();
    wipe(t('app.wipe.fled'));
  } else if (hasParty) {
    if (lock && !elsewhere) savePlayer({ ...player, battle_lock: null }); // já podia sair: sem castigo
    startJourney();
  }
  else if (player.id && player.nickname) showStep('starter');
  else showStep('trainer');
}

main().catch(() => { $('step-trainer').hidden = false; $('status').textContent = t('app.loadFailed'); });
