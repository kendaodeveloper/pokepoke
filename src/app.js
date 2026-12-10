const STORAGE_KEY = 'pokepoke.player';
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
  done: 'Tudo pronto para a jornada.',
};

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
  for (const s of ['trainer', 'starter', 'done']) $(`step-${s}`).hidden = s !== name;
  $('subtitle').textContent = SUBTITLES[name];
  window.scrollTo(0, 0);
}

function playCry(src) {
  const audio = new Audio(src);
  audio.volume = 0.5;
  audio.play().catch(() => {});
}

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
    $('trainer-name').textContent = t.name;
    $('walker').setAttribute('aria-label', `${t.name} andando`);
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
    const known = p.learnset.level.filter(([lv]) => lv <= STARTER_LEVEL).map(([, m]) => m);
    const moves = [...new Set(known)].slice(-4).map((m) => data.moves[m]);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'starter';
    card.setAttribute('aria-pressed', 'false');
    card.innerHTML = `
      <img class="starter-img" src="${p.images.front}" alt="" width="64" height="64">
      <span class="starter-no">Nº ${String(p.id).padStart(3, '0')}</span>
      <strong class="starter-name">${p.display_name}</strong>
      <span class="types">${typeIcons(p.types)}</span>
      <span class="muted">${p.genus}</span>
      <ul class="moves">${moves.map((m) => `<li>${typeIcons([m.type])}${m.display_name}</li>`).join('')}</ul>`;
    card.addEventListener('click', () => {
      selected = id;
      for (const [cid, c] of Object.entries(cards)) c.setAttribute('aria-pressed', String(Number(cid) === id));
      $('choose').disabled = false;
      $('choose').textContent = `Escolher ${p.display_name}`;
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

// --- 3. resumo -------------------------------------------------------------------------

function renderSummary(trainers, data) {
  const player = loadPlayer();
  const t = trainers.find((x) => x.id === player.trainer) || trainers.find((x) => x.id === DEFAULT_TRAINER);
  const mon = player.party[0];
  const p = data.pokemon[mon.species];
  const nature = data.natures.find((n) => n.name === mon.nature);
  const gender = mon.gender === 'female' ? ' ♀' : mon.gender === 'male' ? ' ♂' : '';

  $('sum-trainer').innerHTML = `
    <div class="sum-img">${portraitHtml(t, true)}</div>
    <span class="label">Treinador</span>
    <strong class="sum-name">${player.nickname}</strong>
    <span class="muted">${t.name}</span>
    <code class="player-id" title="ID do jogador">${player.id}</code>`;
  $('sum-pokemon').innerHTML = `
    <div class="sum-img"><img src="${mon.shiny ? p.images.shiny : p.images.front}" alt="${p.display_name}" width="64" height="64"></div>
    <span class="label">Parceiro${mon.shiny ? ' · ✨ shiny' : ''}</span>
    <strong class="sum-name">${p.display_name}${gender}</strong>
    <span class="types">${typeIcons(p.types)}</span>
    <span class="muted">Nv. ${mon.level} · ${nature.display_name}</span>
    <ul class="moves">${mon.moves.map((m) => {
      const mv = data.moves[m.name];
      return `<li>${typeIcons([mv.type])}${mv.display_name} <span class="muted">${m.pp}/${mv.pp}</span></li>`;
    }).join('')}</ul>
    <button id="cry" class="btn btn-ghost btn-sm" type="button">Ouvir</button>`;
  $('cry').addEventListener('click', () => playCry(p.cry));
}

// --- início ----------------------------------------------------------------------------

async function main() {
  const [trainers, pokemon, moves, natures, growth] = await Promise.all([
    getJson('data/trainers.json'),
    getJson('data/pokemon.json'),
    getJson('data/moves.json'),
    getJson('data/natures.json'),
    getJson('data/growth_rates.json'),
  ]);
  const data = {
    pokemon: Object.fromEntries(pokemon.map((p) => [p.id, p])),
    moves: Object.fromEntries(moves.map((m) => [m.name, m])),
    natures,
    growth,
  };

  const done = () => { renderSummary(trainers, data); showStep('done'); };
  setupTrainer(trainers, () => showStep('starter'));
  setupStarter(data, done);

  $('reset').addEventListener('click', () => {
    if (!confirm('Começar um novo jogo? Seu treinador e seu Pokémon atuais serão apagados.')) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    location.reload();
  });

  const player = loadPlayer();
  if (player.party?.length && data.pokemon[player.party[0].species]) done();
  else if (player.id && player.nickname) showStep('starter');
  else showStep('trainer');
}

main().catch(() => { $('status').textContent = 'Não foi possível carregar os dados.'; });
