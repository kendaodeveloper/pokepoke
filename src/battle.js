// --- batalha contínua: selvagens em fila, golpes automáticos, captura dos derrotados ---
// Regras em game.js; aqui ficam o tempo, a tela e o salvamento. Usa globais do app.js
// ($, loadPlayer, savePlayer, withProgress, playCry, toast, typeIcons) só dentro das funções.

const QUEUE_SIZE = 3; // selvagem ativo + 2 esperando

// sem `trainers`: selvagens sem fim. Com `trainers` (ginásio, Elite 4): os times deles em
// sequência, sem captura; vencer o último chama onVictory
function setupBattle(data, { onLeave, onWipe, onVictory }) {
  let sec = null;
  let trainers = null; // [{ name, role, order, badge, team: [{ id, level }] }] ou null
  let player = null; // save carregado no início; salvo a cada evento
  let queue = [];    // adversários: { mon, stats, hp, cd, trainer }
  let grays = [];    // derrotados que ainda dá pra capturar: { mon }
  let cds = {};      // recarga dos golpes do time, por uid: { golpe: s }
  let ball = null;   // bola escolhida no seletor
  let raf = null;
  let last = 0;

  const species = (mon) => data.pokemon[mon.species];
  const nameOf = (mon) => mon.nickname || species(mon).display_name;
  const tLevel = () => trainerLevel(player.trainer_exp, data.growth);
  const myStats = (mon) => statsOf(mon, data, tLevel());
  const hpOf = (mon) => mon.hp ?? myStats(mon).hp;
  const active = () => player.party.find(isAlive);
  const save = () => savePlayer(player);

  const foeOf = (mon, trainer = null) => {
    const stats = statsOf(mon, data);
    return { mon, stats, hp: stats.hp, cd: {}, trainer };
  };
  const wild = () => foeOf(rollWild(sec, data));

  function start(section, opts = {}) {
    stop();
    sec = section;
    trainers = opts.trainers ?? null;
    player = withProgress(loadPlayer());
    queue = trainers
      ? trainers.flatMap((t) => t.team.map((m) =>
        foeOf(createPokemon(data.pokemon[m.id], m.level, data, Math.random, { shiny: false }), t)))
      : Array.from({ length: QUEUE_SIZE }, wild);
    grays = [];
    cds = {};
    ball = bestBall(player.bag);
    drawHeader();
    if (trainers) toast(`${queue[0].trainer.name} quer batalhar!`);
    $('battle-body').innerHTML = `
      <div class="field">
        <ul class="grays" id="battle-grays"></ul>
        <div class="foe" id="battle-foe"></div>
        <ul class="queue" id="battle-queue"></ul>
      </div>
      <div class="me">
        <div class="me-card" id="battle-me"></div>
        <ul class="me-moves" id="battle-moves"></ul>
        <div class="me-foot" id="battle-foot"></div>
      </div>
      <div class="fx" id="battle-fx" aria-hidden="true"></div>`;
    playCry(species(queue[0].mon).cry);
    drawField(false);
    drawMe();
    drawFoot();
    drawBars();
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = null;
    save(); // o HP muda a cada golpe; garante o último estado
  }
  // fechou a aba no meio da batalha: guarda o HP dos golpes desde o último evento
  window.addEventListener('pagehide', () => { if (raf) save(); });

  // um lado: desconta a recarga dos golpes e, se algum estiver pronto, ataca
  function turn(att, def, dt) {
    for (const k of Object.keys(att.cd)) att.cd[k] = Math.max(0, att.cd[k] - dt);
    const ready = att.mon.moves.map((m) => m.name).filter((n) => !(att.cd[n] > 0));
    const name = chooseMove(att, def, ready, data);
    if (!name) return null;
    att.cd[name] = moveCooldown(data.moves[name], att.stats.spe);
    return attack(att, def, name, data);
  }

  // rAF para sozinho com a aba escondida; ao voltar, o salto de tempo é limitado (sem compensar)
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;
    const me = active();
    const foe = queue[0];
    const mine = { mon: me, stats: myStats(me), cd: (cds[me.uid] ??= {}) };
    const hit = turn(mine, foe, dt);
    if (hit) {
      foe.hp = Math.max(0, foe.hp - hit.damage);
      feedback('foe', hit);
      if (foe.hp === 0) return defeat(me);
    }
    const back = turn(foe, mine, dt);
    if (back) {
      me.hp = Math.max(0, hpOf(me) - back.damage);
      feedback('me', back);
      if (me.hp === 0) return faint(me);
      autoHeal(me);
    }
    drawBars();
  }

  function defeat(me) {
    const foe = queue.shift();
    const exp = Math.floor(expYield(species(foe.mon), foe.mon.level) * (foe.trainer ? TRAINER_EXP_MULT : 1));
    const before = tLevel();
    const news = [];
    for (const m of player.party) {
      if (!isAlive(m)) continue;
      const { levels } = gainExp(m, m === me ? exp : Math.floor(exp * EXP_SHARE), data, before);
      if (levels.length) news.push(`${nameOf(m)} subiu para o Nv. ${m.level}!`);
    }
    player.trainer_exp = Math.min(player.trainer_exp + exp, trainerMaxExp(data.growth));
    if (tLevel() > before) news.push(`Treinador subiu para o Nv. ${tLevel()}!`);
    if (foe.trainer) {
      // último Pokémon do treinador: prêmio (e insígnia, se for líder de ginásio)
      if (queue[0]?.trainer !== foe.trainer) {
        const t = foe.trainer;
        const prize = foe.mon.level * (t.role === 'champion' ? CHAMPION_PRIZE_PER_LEVEL : PRIZE_PER_LEVEL);
        player.money += prize;
        if (t.role === 'gym' && !player.badges.includes(t.order)) player.badges.push(t.order);
        news.push(`Venceu ${t.name}!${t.role === 'gym' ? ` Ganhou a ${t.badge}.` : ''} ₽ ${prize.toLocaleString('pt-BR')}.`);
        if (queue.length) news.push(`${queue[0].trainer.name} entra na batalha!`);
      }
    } else {
      player.defeats[sec] = defeatsIn(sec, player) + 1;
      if (player.defeats[sec] === CLEAR_DEFEATS) news.push('Área concluída! Novos caminhos liberados.');
      grays.push({ mon: foe.mon });
      if (grays.length > MAX_GRAYS) news.push(`${nameOf(grays.shift().mon)} fugiu...`);
      const treasure = rollTreasure(foe.mon.level);
      if (treasure) {
        player.bag[treasure] = (player.bag[treasure] ?? 0) + 1;
        news.push(`Encontrou ${data.items[treasure].display_name}!`);
      }
      queue.push(wild());
    }
    if (news.length) toast(news.join(' '));
    save();
    if (!queue.length) {
      stop();
      return onVictory(trainers);
    }
    playCry(species(queue[0].mon).cry);
    drawHeader();
    drawField(true);
    drawMe();
    drawBars();
  }

  function faint(me) {
    toast(`${nameOf(me)} desmaiou!`);
    save();
    if (!active()) {
      stop();
      return onWipe(queue[0].trainer?.name ?? null);
    }
    drawMe();
    drawBars();
  }

  function capture(uid) {
    const i = grays.findIndex((g) => g.mon.uid === uid);
    if (i < 0 || !(player.bag[ball] > 0)) return;
    const { mon } = grays[i];
    grays.splice(i, 1);
    player.bag[ball]--;
    const sp = species(mon);
    if (Math.random() < catchChance(sp, ball, statsOf(mon, data).hp)) {
      const caught = { ...mon, met_at: new Date().toISOString() };
      const toParty = player.party.length < PARTY_SIZE;
      (toParty ? player.party : player.pc).push(caught);
      markCaught(player.dex, caught);
      playCry(sp.cry);
      toast(`Capturou ${sp.display_name}!${toParty ? '' : ' Foi para o PC.'}`);
    } else toast(`${sp.display_name} escapou e fugiu!`);
    if (!(player.bag[ball] > 0)) ball = bestBall(player.bag);
    save();
    drawGrays(null);
    drawMe();
    drawFoot();
    drawBars();
  }

  // HP abaixo de AUTO_HEAL_AT: usa a menor Potion que cobre o que falta (se a cura está ligada)
  function autoHeal(me) {
    if (!player.auto_heal) return;
    const max = myStats(me).hp;
    if (hpOf(me) >= max * AUTO_HEAL_AT) return;
    const potion = pickPotion(max - hpOf(me), player.bag);
    if (!potion) return;
    me.hp = Math.min(max, hpOf(me) + POTIONS[potion]);
    player.bag[potion]--;
    feedback('me', { heal: data.items[potion].display_name });
    save();
    drawFoot();
  }

  // --- tela: cada parte se redesenha só quando muda; as barras, a cada quadro ---

  const sprite = (mon) => (mon.shiny ? species(mon).images.shiny : species(mon).images.front);
  const pct = (a, b) => `${Math.max(0, Math.min(100, (a / b) * 100))}%`;

  // lugar e progresso da área (selvagens) ou o treinador da vez
  function drawHeader() {
    const place = data.kanto.sections[sec].name;
    const n = defeatsIn(sec, player);
    $('battle-place').textContent = trainers
      ? `${place} · ${queue[0].trainer.name}`
      : `${place} · ${n >= CLEAR_DEFEATS ? 'concluída' : `${n}/${CLEAR_DEFEATS}`}`;
  }

  // `fresh`: chegou um selvagem novo (anima a entrada dele e a ida do derrotado para os cinzas)
  function drawField(fresh) {
    const foe = queue[0];
    $('battle-foe').innerHTML = `
      <img class="foe-img${fresh ? ' is-new' : ''}" src="${sprite(foe.mon)}" alt="${species(foe.mon).display_name}" width="96" height="96">
      <span class="fighter-name">${species(foe.mon).display_name}${foe.mon.shiny ? ' ✨' : ''}</span>
      <span class="muted">Nv. ${foe.mon.level}</span>
      <span class="bar hp"><span id="foe-hp"></span></span>`;
    $('battle-queue').innerHTML = queue.slice(1).map((w) =>
      `<li><img src="${sprite(w.mon)}" alt="" width="48" height="48"></li>`).join('');
    drawGrays(fresh ? grays[grays.length - 1]?.mon.uid : null);
  }

  function drawGrays(newUid) {
    // sobrepostos: cada um mostra só o sprite e o botão com a bola; nome e nível no tooltip
    const icon = ball ? data.items[ball].image : data.items['poke-ball'].image;
    $('battle-grays').innerHTML = grays.map((g) => {
      const label = `${species(g.mon).display_name} · Nv. ${g.mon.level}`;
      return `<li class="gray${g.mon.uid === newUid ? ' is-new' : ''}" title="${label}">
        <img src="${sprite(g.mon)}" alt="${label}" width="64" height="64">
        <button type="button" class="gray-catch" data-catch="${g.mon.uid}" aria-label="Capturar ${label}"${ball ? '' : ' disabled'}>
          <img src="${icon}" alt="" width="24" height="24"></button>
      </li>`;
    }).join('');
  }

  function drawMe() {
    const me = active();
    const sp = species(me);
    const growth = data.growth[sp.growth_rate];
    const lo = growth[me.level - 1];
    const hi = growth[Math.min(me.level, growth.length - 1)];
    const canEvolve = evolutionOptions(me, sp, player.bag).length > 0;
    $('battle-me').innerHTML = `
      <img class="me-img" src="${sprite(me)}" alt="${nameOf(me)}" width="96" height="96">
      <span class="fighter-name">${nameOf(me)}${me.shiny ? ' ✨' : ''}${canEvolve ? ' <span class="evo-tag">pode evoluir</span>' : ''}</span>
      <span class="muted">Nv. ${me.level} · <span id="me-hp-text"></span></span>
      <span class="bar hp"><span id="me-hp"></span></span>
      <span class="bar" title="Exp."><span style="width:${hi > lo ? pct(me.exp - lo, hi - lo) : '100%'}"></span></span>
      <span class="team-dots">${player.party.map((m) =>
        `<span class="dot${isAlive(m) ? '' : ' out'}${m === me ? ' on' : ''}" title="${nameOf(m)}"></span>`).join('')}</span>
      <span class="muted">Treinador Nv. ${tLevel()}</span>`;
    $('battle-moves').innerHTML = me.moves.map((m) => {
      const mv = data.moves[m.name];
      return `<li class="${isDamaging(mv) ? '' : 'nodmg'}" title="${isDamaging(mv) ? `Poder ${mv.power}` : 'Sem dano'}">
        ${typeIcons([mv.type])}<span class="mv-name">${mv.display_name}</span>
        <span class="bar cd"><span data-cd="${m.name}"></span></span></li>`;
    }).join('');
  }

  // cura automática e seletor de bola: só mudam com a mochila (redesenhar fecharia o <select> aberto)
  function drawFoot() {
    const balls = Object.keys(BALL_BONUS).filter((b) => player.bag[b] > 0);
    const options = balls.map((b) =>
      `<option value="${b}"${b === ball ? ' selected' : ''}>${data.items[b].display_name} ×${player.bag[b]}</option>`).join('');
    const potions = Object.keys(POTIONS).filter((p) => player.bag[p] > 0)
      .map((p) => `${data.items[p].display_name} ×${player.bag[p]}`).join(' · ');
    $('battle-foot').innerHTML = `
      <button type="button" class="btn btn-ghost heal-toggle" data-heal aria-pressed="${Boolean(player.auto_heal)}"
        title="Usa uma Potion quando o HP cai abaixo de ${Math.round(AUTO_HEAL_AT * 100)}%">Cura automática</button>
      <span class="muted">${potions || 'Sem Potions'}</span>
      <span class="select ball-select">
        <label class="sr-only" for="battle-ball">Bola</label>
        <select id="battle-ball"${balls.length ? '' : ' disabled'}>${balls.length
          ? `${ball ? '' : '<option value="" selected>Escolha a bola</option>'}${options}`
          : '<option value="">Sem bolas</option>'}</select>
      </span>`;
  }

  function drawBars() {
    const me = active();
    const foe = queue[0];
    const max = myStats(me).hp;
    $('foe-hp').style.width = pct(foe.hp, foe.stats.hp);
    $('me-hp').style.width = pct(hpOf(me), max);
    $('me-hp-text').textContent = `HP ${hpOf(me)}/${max}`;
    const cd = cds[me.uid] || {};
    const spe = myStats(me).spe;
    for (const el of $('battle-moves').querySelectorAll('[data-cd]')) {
      const full = moveCooldown(data.moves[el.dataset.cd], spe);
      el.style.width = pct(full - (cd[el.dataset.cd] || 0), full);
    }
  }

  // número de dano ou aviso flutuando sobre quem apanhou
  function feedback(side, hit) {
    const words = [];
    if (hit.heal) words.push(`+ ${hit.heal}`);
    else if (hit.miss) words.push('Errou!');
    else if (hit.eff === 0) words.push('Não afetou...');
    else {
      words.push(`-${hit.damage}`);
      if (hit.crit) words.push('Crítico!');
      if (hit.eff > 1) words.push('É super eficaz!');
      if (hit.eff < 1) words.push('Não é muito eficaz...');
    }
    const el = document.createElement('span');
    el.className = `float float-${side}${hit.heal ? ' float-heal' : ''}`;
    el.textContent = words.join(' ');
    $('battle-fx').appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // o conteúdo é redesenhado, então os eventos ficam no contêiner
  $('battle-body').addEventListener('click', (e) => {
    const c = e.target.closest('[data-catch]');
    if (c) return capture(c.dataset.catch);
    if (e.target.closest('[data-heal]')) {
      player.auto_heal = !player.auto_heal;
      save();
      drawFoot();
    }
  });
  $('battle-body').addEventListener('change', (e) => {
    if (e.target.id !== 'battle-ball') return;
    ball = e.target.value || null;
    drawGrays(null);
  });
  $('battle-leave').addEventListener('click', () => onLeave());

  return { start, stop };
}
