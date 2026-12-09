const STORAGE_KEY = 'pokepoke.player';
const DEFAULT_TRAINER = 'red';
const GROUP_LABELS = {
  protagonist: 'Protagonistas',
  rival: 'Rival e professor',
  elite_four: 'Elite Four',
  leader: 'Líderes de ginásio',
  class: 'Classes de treinador',
  story: 'Personagens',
  npc: 'NPCs',
};

// Overworld: frames de 16x32. Folhas com 9+ frames têm caminhada, com 3+ só as direções;
// abaixo disso (ex.: old_man_lying_down) a imagem fica parada inteira.
const FRAME_W = 16;
const SCALE = 2;
const WALK = [[3], [0], [4], [0]];
const TURN = [[0], [2], [1], [2, true]];

const $ = (id) => document.getElementById(id);

function loadPlayer() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}

function savePlayer(player) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(player)); return true; } catch { return false; }
}

let walkTimer;
function animateWalker(el, src) {
  clearInterval(walkTimer);
  el.dataset.src = src;
  const img = new Image();
  img.onload = () => {
    if (el.dataset.src !== src) return; // outro treinador foi escolhido antes de carregar
    const frames = img.naturalWidth / FRAME_W;
    el.style.backgroundImage = `url(${src})`;
    el.style.backgroundSize = `${img.naturalWidth * SCALE}px ${img.naturalHeight * SCALE}px`;
    el.style.backgroundPosition = '0 0';
    el.style.transform = '';
    el.style.width = `${(frames >= 3 ? FRAME_W : img.naturalWidth) * SCALE}px`;
    if (frames < 3) return;
    const seq = frames >= 9 ? WALK : TURN;
    let i = 0;
    const tick = () => {
      const [frame, flip] = seq[i++ % seq.length];
      el.style.backgroundPosition = `-${frame * FRAME_W * SCALE}px 0`;
      el.style.transform = flip ? 'scaleX(-1)' : '';
    };
    tick();
    walkTimer = setInterval(tick, frames >= 9 ? 220 : 600);
  };
  img.src = src;
}

// Sem retrato de batalha (front = null) mostra um "?".
function portraitHtml(t, big = false) {
  if (t.front) return `<img src="${t.front}" alt="${big ? t.name : ''}" width="64" height="64"${big ? '' : ' loading="lazy"'}>`;
  return `<span class="unknown" ${big ? `role="img" aria-label="${t.name} (sem retrato)"` : 'aria-hidden="true"'}>?</span>`;
}

function render(trainers) {
  const byId = Object.fromEntries(trainers.map((t) => [t.id, t]));
  const player = loadPlayer();
  let selected = byId[player.trainer] ? player.trainer : DEFAULT_TRAINER;

  const nickname = $('nickname');
  nickname.value = player.nickname || '';

  const picker = $('picker');
  const tiles = {};
  for (const [group, label] of Object.entries(GROUP_LABELS)) {
    const items = trainers.filter((t) => t.group === group);
    if (!items.length) continue;
    const section = document.createElement('div');
    section.className = 'group';
    section.innerHTML = `<h2>${label}</h2>`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const t of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile';
      btn.innerHTML = `${portraitHtml(t)}<span>${t.name}</span>`;
      btn.addEventListener('click', () => select(t.id));
      tiles[t.id] = btn;
      grid.appendChild(btn);
    }
    section.appendChild(grid);
    picker.appendChild(section);
  }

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

  $('save').addEventListener('click', () => {
    const name = nickname.value.trim().toUpperCase();
    if (!name) {
      $('status').textContent = 'Digite um nickname.';
      nickname.focus();
      return;
    }
    const ok = savePlayer({ nickname: name, trainer: selected });
    $('status').textContent = ok
      ? `Salvo! Bem-vindo, ${name}.`
      : 'Não deu pra salvar neste navegador.';
  });

  select(selected);
}

fetch('data/trainers.json')
  .then((r) => r.json())
  .then(render)
  .catch(() => { $('status').textContent = 'Não foi possível carregar os treinadores.'; });
