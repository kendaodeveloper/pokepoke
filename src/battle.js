// --- batalha contínua: selvagens em fila, golpes automáticos, captura dos derrotados ---
// Regras em game.js; aqui ficam o tempo, a tela e o salvamento. Usa globais do app.js
// ($, loadPlayer, savePlayer, withProgress, playCry, toast, typeIcons) só dentro das funções.

const CAUGHT_SOUND = 'assets/sfx/caught.mp3'; // mus_caught_intro, renderizado com o soundfont das músicas
const SHINY_SOUND = 'assets/sfx/shiny.mp3';   // se_shiny (o brilho), com o mesmo soundfont
const HEAL_SOUND = 'assets/sfx/heal.mp3';     // mus_heal (cura do Centro Pokémon), com o mesmo soundfont
const DEFEAT_SOUND = 'assets/sfx/defeat.mp3'; // mus_too_bad (derrota: time todo desmaiado), com o mesmo soundfont
const EVOLVED_SOUND = 'assets/sfx/evolved.mp3'; // mus_evolved (evoluiu: batalha, Rare Candy, pedra), com o mesmo soundfont

// troca o conteúdo de `el` por `html` mexendo só no que mudou. Os elementos continuam os
// mesmos, então um clique não se perde quando a tela é redesenhada entre apertar e soltar
// o botão (com nós novos, o navegador não reconhece o clique)
function patchHtml(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  patchChildren(el, t.content);
}
function patchChildren(a, b) {
  const an = [...a.childNodes];
  const bn = [...b.childNodes];
  if (an.length !== bn.length || an.some((n, i) => n.nodeName !== bn[i].nodeName)) {
    a.replaceChildren(...bn);
    return;
  }
  an.forEach((n, i) => {
    const m = bn[i];
    if (n.nodeType === Node.TEXT_NODE) {
      if (n.data !== m.data) n.data = m.data;
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    for (const { name } of [...n.attributes]) if (!m.hasAttribute(name)) n.removeAttribute(name);
    for (const { name, value } of m.attributes) if (n.getAttribute(name) !== value) n.setAttribute(name, value);
    patchChildren(n, m);
    // o estado que o jogador mexe fica na propriedade, não no atributo
    if (n.tagName === 'INPUT') n.checked = m.hasAttribute('checked');
    if (n.tagName === 'SELECT') n.value = m.querySelector('option[selected]')?.value ?? n.value;
  });
}

// sem `trainers`: selvagens sem fim. Com `trainers` (ginásio, Elite 4): os times deles em
// sequência, sem captura; vencer o último chama onVictory
function setupBattle(data, { onWipe, onVictory, onElsewhere, trainers: people }) {
  let sec = null;
  let trainers = null; // [{ name, role, order, badge, team: [{ id, level }] }] ou null
  let player = null; // save carregado no início; salvo a cada evento
  let queue = [];    // adversários: { mon, stats, hp, cd, trainer }
  let grays = [];    // derrotados que ainda dá pra capturar: { mon }
  let leaving = null; // o cinza que acabou de sair da lista (anima a saída no próximo desenho)
  let tried = null;   // o cinza em que acabou de jogar a bola: { mon, ok } (sobe sumindo com ✓ ou ✗)
  let cds = {};      // golpe da vez de cada um do time, por uid: { i: slot, t: s até usar }
  let vols = {};     // estágios, confusão, preso e Leech Seed de cada um do time, por uid (só na batalha)
  let field = {};    // o que vale para os dois lados (clima)
  let raf = null;
  let last = 0;
  let intro = null;  // apresentação do treinador na tela: a batalha espera (timer para fechar)
  const log = [];    // acontecimentos desta batalha (o mais novo primeiro); zera a cada batalha nova
  const locale = LANG === 'pt' ? 'pt-BR' : 'en-US'; // hora do registro e números
  const lv = (n) => t('battle.lv', { n }); // "Nv. 5"

  const species = (mon) => data.pokemon[mon.species];
  const nameOf = (mon) => mon.nickname || species(mon).display_name;
  // nomes no registro: o brilho ✨ à direita de todo Pokémon shiny (do jogador ou adversário)
  const shine = (mon) => (mon.shiny ? ' ✨' : '');
  const logName = (mon) => `${nameOf(mon)}${shine(mon)}`;
  const logSpecies = (mon) => `${species(mon).display_name}${shine(mon)}`;
  // de quem é, no registro: "Seu Bulbasaur", "Pidgey selvagem", "Onix de Brock"
  const yours = (mon) => t('battle.log.yours', { name: logName(mon) });
  const foeName = (f) => (f.trainer ? t('battle.log.trainerMon', { name: logSpecies(f.mon), trainer: f.trainer.name })
    : t('battle.log.wildMon', { name: logSpecies(f.mon) }));
  const tLevel = () => trainerLevel(player.trainer_exp, data.growth);
  const myStats = (mon) => statsOf(mon, data, tLevel());
  const hpOf = (mon) => mon.hp ?? myStats(mon).hp;
  let chosen = null; // uid escolhido pelo jogador para lutar (senão, o 1º de pé)
  // espera para trocar de novo (s; swapDelay): começa quando entra outro do time (troca ou Roar do
  // adversário; desmaio não); até zerar, os cards do time ficam desabilitados
  let swapWait = 0;
  let swapTotal = 0;
  const swapped = () => { swapWait = swapTotal = swapDelay(tLevel()); };
  const active = () => player.party.find((m) => m.uid === chosen && isAlive(m)) ?? player.party.find(isAlive);
  const save = () => savePlayer(player);

  const foeOf = (mon, trainer = null) => {
    const stats = statsOf(mon, data);
    return { mon, stats, hp: stats.hp, moves: foeMoves(mon, data), cd: {}, vol: newVol(), trainer, slow: trainer ? 1 : WILD_COOLDOWN_MULT };
  };
  // selvagem até o nível do treinador (ele já entra carregando o 1º golpe)
  // Illuminate / Stench de quem está lutando: o selvagem vem 1 a LEAD_LEVEL_SHIFT níveis acima / abaixo
  const leadShift = () => {
    const ab = active()?.ability;
    const n = between([1, LEAD_LEVEL_SHIFT], Math.random);
    return ab === 'illuminate' ? n : ab === 'stench' ? -n : 0;
  };
  const wild = () => foeOf(rollWild(sec, data, Math.random, tLevel(), player.bag, player.chain, leadShift()));

  function start(section, opts = {}) {
    stop();
    sec = section;
    trainers = opts.trainers ?? null;
    seen = {};
    player = withProgress(loadPlayer());
    queue = trainers
      ? trainers.flatMap((t) => t.team.map((m) =>
        foeOf(createPokemon(data.pokemon[m.id], m.level, data, Math.random, { shiny: !!m.shiny }), t)))
      : Array.from({ length: QUEUE_SIZE }, wild);
    grays = [];
    leaving = null;
    cds = {};
    vols = {};
    field = {};
    player.party.forEach(calmPoison);
    chosen = null;
    swapWait = 0;
    log.length = 0; // batalha nova: o registro começa do zero
    drawHeader();

    // palco com o cenário: o selvagem na plataforma de cima, o do jogador na de baixo; ao
    // lado, o log com os últimos acontecimentos
    $('battle-body').innerHTML = `
      <div class="battle-main">
      <div class="stage-wrap">
      <div class="stage" id="battle-stage">
        <div class="foe-info" id="battle-foe-info"></div>
        <ul class="queue" id="battle-queue"></ul>
        <ul class="grays" id="battle-grays"></ul>
        <div class="foe" id="battle-foe"></div>
        <img class="me-img" id="battle-me-img" alt="">
        <div class="fx" id="battle-fx" aria-hidden="true"></div>
        <div class="speed" id="battle-speed" role="group" aria-label="${t('battle.stage.speedAria')}"></div>
        <div class="chain" id="battle-chain" aria-live="polite"></div>
        <div class="intro" id="battle-intro" hidden></div>
      </div>
      </div>
      <div class="me">
        <span class="view-title me-title-moves">${t('battle.me.moves')}</span>
        <ul class="me-moves" id="battle-moves"></ul>
        <span class="view-title me-title-team">${t('battle.me.team')}<span class="swap-charge" aria-hidden="true"><span id="battle-swap-charge"></span></span></span>
        <ul class="team-cards" id="battle-team"></ul>
        <div class="me-foot" id="battle-foot"></div>
      </div>
      </div>
      <aside class="battle-log" aria-label="${t('battle.log.aria')}">
        <span class="view-title">${t('battle.log.title')}</span>
        <ol id="battle-log" aria-live="polite"></ol>
      </aside>`;
    drawLog();
    if (trainers) showIntro(queue[0].trainer); // o grito do 1º Pokémon vem no fim da apresentação
    else playMonCry(queue[0].mon, species(queue[0].mon));
    if (trainers) note(t('battle.log.wantsBattle', { name: queue[0].trainer.name }), 'trainer');
    else note(t('battle.log.battleIn', { place: data.kanto.sections[sec].name }), 'info');
    // quem já passou do nível de evoluir (capturado ou ganho acima dele) evolui agora
    let evolved = false;
    for (const m of player.party) {
      const from = yours(m);
      for (const { id, learned } of autoEvolve(m, data, tLevel())) {
        note([t('battle.log.evolved', { from, to: `${data.pokemon[id].display_name}${shine(m)}` }),
          ...learned.map((n) => t('battle.log.learned', { name: yours(m), move: data.moves[n].display_name }))], 'good');
        markCaught(player.dex, m);
        evolved = true;
      }
    }
    if (evolved) {
      save();
      playCry(EVOLVED_SOUND);
    }
    announce();
    drawField(false);
    drawMe();
    drawFoot();
    drawBars();
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    clearTimeout(intro);
    intro = null;
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = null;
    save(); // o HP muda a cada golpe; garante o último estado
  }
  // fechou ou escondeu a aba no meio da batalha: guarda o HP dos golpes desde o último evento
  // (no celular, a aba em segundo plano pode ser encerrada sem o pagehide)
  window.addEventListener('pagehide', () => { if (raf) save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && raf) save(); });
  // o jogo mudou em outra aba: para sem salvar (o save desta batalha está velho e apagaria o de lá)
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !raf) return;
    cancelAnimationFrame(raf);
    raf = null;
    clearTimeout(intro); // o cartão (de vitória) aberto não fecha mais: nada de onVictory sobre o save de lá
    intro = null;
    onElsewhere();
  });

  // tempo que o golpe da vez carrega (selvagens, mais devagar)
  // Pressure do adversário: a carga fica mais lenta
  const pressured = (att) => {
    const me = active();
    const opp = att.isMe ? queue[0] : me && { mon: me, vol: vols[me.uid] };
    return !!opp && abilityOf(opp) === 'pressure';
  };
  const chargeOf = (att, name) => moveCooldown(data.moves[name], battleStat(att, 'spe'), weatherKind(att)) * (att.slow ?? 1)
    * (pressured(att) ? PRESSURE_MULT : 1);
  const abilityName = (name) => data.abilities[name]?.display_name ?? name;
  // habilidades de entrada (Intimidate, Trace): uma vez por Pokémon que entra. Selvagem novo é batalha
  // nova: as do jogador valem de novo também
  let seen = {};
  function entries(me, mine, foe) {
    const newFoe = foe.mon.uid !== seen.foe;
    if (newFoe) {
      seen.foe = foe.mon.uid;
      onEnter(foe, mine, 'foe', 'me');
    }
    if (me.uid !== seen.me || (newFoe && !foe.trainer)) {
      seen.me = me.uid;
      onEnter(mine, foe, 'me', 'foe');
    }
  }
  function onEnter(b, other, side, otherSide) {
    if (abilityOf(b) === 'trace' && abilityOf(other) !== 'trace') {
      b.vol.ability = abilityOf(other);
      feedback(side, { text: `${abilityName('trace')}: ${abilityName(b.vol.ability)}` });
      const cured = immuneCure(b); // copiou Limber, Insomnia…: o status que ela impede sai
      if (cured) statusNote(b, `${b.isMe ? yours(b.mon) : foeName(b)} ${STATUS[cured].cure}`);
    }
    if (abilityOf(b) === 'intimidate' && !other.vol.mist && !keepsStat(other, 'atk') && stage(other, 'atk') > -6) {
      other.vol.stages.atk = stage(other, 'atk') - 1;
      feedback(side, { text: abilityName('intimidate') });
      feedback(otherSide, { text: `${STAGE_LABELS.atk} ↓` });
    }
  }
  // quem sai da batalha: Natural Cure cura o status (a da batalha: copiada pelo Trace, trocada pelo Skill Swap…)
  const leave = (mon) => { if (abilityOf({ mon, vol: vols[mon.uid] }) === 'natural-cure') delete mon.status; };
  // fora de alcance agora? O golpe da vez é Fly/Bounce/Dig/Dive e a carga já passou da parte
  // normal (a que sobra é o turno de preparo, CHARGE_MOVE_MULT). Dormindo ou congelado, não sai do lugar
  const awayOf = (b) => {
    const s = b.cd;
    if (s.t == null || !b.moves.length || ['slp', 'frz'].includes(b.mon.status?.id)) return null;
    const name = slotMove(b, b.moves[(s.i ?? 0) % b.moves.length].name);
    return AWAY_MOVES[name] && s.t <= chargeOf(b, name) * (1 - 1 / CHARGE_MOVE_MULT) ? AWAY_MOVES[name] : null;
  };
  // o lutador do jogador (refeito a cada quadro; a carga e os estágios ficam em cds/vols)
  // caverna escura sem a MO05 Flash: os golpes do time acertam menos (DARK_ACCURACY)
  const isDark = () => DARK_CAVES.includes(sec) && !(player.bag.hm05 > 0);
  // Transform: golpes e atributos (menos PS) da forma copiada
  const mineOf = (me) => {
    const vol = (vols[me.uid] ??= newVol());
    const tf = vol.transform;
    return { mon: me, moves: tf?.moves ?? activeMoves(me, data), stats: tf ? { ...tf.stats, hp: myStats(me).hp } : myStats(me),
      cd: (cds[me.uid] ??= {}), vol, field, dark: isDark(), isMe: true };
  };
  // terreno da batalha (o cenário): Secret Power e Camouflage
  const terrainNow = () => battleBgName(sec, data.kanto.sections[sec].kind, queue[0]?.trainer);
  // o sprite mostra a forma do Transform
  const looks = (mon, vol) => (vol?.transform ? { ...mon, species: vol.transform.species } : mon);
  // PS de um lado: o do jogador fica no Pokémon (salvo); o do adversário, no lutador
  const hpGet = (b) => (b.isMe ? hpOf(b.mon) : b.hp);
  const hpSet = (b, v) => {
    if (b.isMe) b.mon.hp = Math.max(0, Math.min(b.stats.hp, v));
    else b.hp = Math.max(0, Math.min(b.stats.hp, v));
  };

  // um lado: um golpe por vez, na ordem dos slots. O da vez carrega o tempo dele e é usado;
  // então passa para o próximo (golpes sem dano também gastam a vez)
  function turn(att, dt) {
    const moves = att.moves; // jogador: os ligados; adversários: todos (bloqueados de fora)
    if (!moves.length) return null;
    const s = att.cd;
    s.i = (s.i ?? 0) % moves.length;
    const name = slotMove(att, moves[s.i].name); // Mimic: o golpe copiado
    s.t = (s.t ?? chargeOf(att, name)) - dt;
    if (s.t > 0) return null;
    s.i = (s.i + 1) % moves.length;
    s.t = undefined;
    return name;
  }

  // a vez de `att` (lado `side`): status/confusão podem fazer perder a vez; senão usa o golpe
  // e os efeitos dele; no fim, veneno, queimadura, preso e Leech Seed tiram PS
  function act(side, att, def, name) {
    const other = side === 'me' ? 'foe' : 'me';
    const who = (b) => (b.isMe ? yours(b.mon) : foeName(b));
    if (att.vol.encore) name = att.vol.encore.name; // Encore: repete o último golpe
    const pre = beforeMove(att, data, Math.random, name);
    if (pre.slept) statusNote(att, `${who(att)} ${STATUS.slp.got}`); // Yawn
    if (pre.cured) statusNote(att, `${who(att)} ${STATUS[pre.cured].cure}`);
    if (pre.unconfused) feedback(side, { text: t('battle.fx.unconfused') });
    if (pre.text) feedback(side, { text: pre.text });
    if (pre.selfHit) {
      hpSet(att, hpGet(att) - pre.selfHit);
      feedback(side, { damage: pre.selfHit, eff: 1 });
    }
    if (!pre.skip) {
      att.vol.last = name; // Disable, Encore e Torment olham o último golpe
      // Sleep Talk / Metronome / Mirror Move: mostra o golpe que chamou e usa o chamado no lugar
      if (CALL_MOVES.includes(name)) {
        const called = callMove(att, def, name, data);
        feedback(side, { text: `${data.moves[name].display_name}!`, move: true });
        if (called) name = called;
      }
      def.away = awayOf(def); // Fly, Dig…: só alguns golpes alcançam
      att.terrain = terrainNow();
      const hit = { name, ...useMove(att, def, name, data) };
      att.vol.moved = true; // Fake Out: só no 1º golpe depois de entrar
      if (hit.protected) feedback(other, { text: t('game.fx.protected') });
      const dealt = absorb(def, other, hit.damage);
      if (hit.damage > 0 && dealt === 0) hit.absorbed = true; // o substituto levou
      hit.damage = dealt;
      // Counter / Mirror Coat devolvem só o último golpe recebido, uma vez: golpe sem dano não deixa nada
      def.vol.lastHit = hit.damage > 0 ? { damage: hit.damage, cls: data.moves[name]?.damage_class } : null;
      if (hit.damage > 0 && data.moves[name]?.type) def.vol.lastHitType = data.moves[name].type; // Conversion 2
      if (hit.damage > 0) {
        def.vol.hurt = true; // Revenge
        if (def.vol.rage && stage(def, 'atk') < 6) { // Rage: o Ataque sobe a cada golpe recebido
          def.vol.stages.atk = stage(def, 'atk') + 1;
          feedback(other, { text: `${STAGE_LABELS.atk} ↑` });
        }
      }
      if (hit.broke) feedback(other, { text: t('battle.fx.broke') });
      if (hit.selfConfused) feedback(side, { text: t('battle.fx.confused') });
      if (name === 'counter' || name === 'mirror-coat') att.vol.lastHit = null;
      hpSet(def, hpGet(def) - hit.damage);
      // Destiny Bond: quem derrubou o alvo cai junto
      if (hit.damage > 0 && hpGet(def) === 0 && def.vol.destinyBond && hpGet(att) > 0) {
        hpSet(att, 0);
        feedback(other, { text: t('battle.fx.destinyBond') });
      }
      strike(side, hit);
      // Struggle: o próprio Pokémon perde parte do HP máximo
      if (name === STRUGGLE.name) {
        hpSet(att, hpGet(att) - Math.ceil(att.stats.hp * STRUGGLE_RECOIL));
        feedback(side, { text: t('battle.fx.recoil', { n: Math.ceil(att.stats.hp * STRUGGLE_RECOIL) }) });
      }
      // Self-Destruct / Explosion: quem usa desmaia, acertando ou não (o tick cuida do desmaio)
      if (SACRIFICE_MOVES.includes(name) && !hit.failed) hpSet(att, 0);
      // habilidade que agiu (Levitate, Sturdy, Soundproof, Damp…): o nome dela sobre quem tem
      if (hit.ability) feedback(hit.ability === 'def' ? other : side, { text: abilityName(abilityOf(hit.ability === 'def' ? def : att)) });
      if (hit.absorbHeal && hpGet(def) > 0) { // Water Absorb / Volt Absorb: cura 1/4
        const before = hpGet(def);
        hpSet(def, before + Math.floor(def.stats.hp / 4));
        if (hpGet(def) > before) feedback(other, { heal: hpGet(def) - before });
      }
      // Jump Kick errado: quem usa leva parte do dano
      if (hit.crash) {
        hpSet(att, hpGet(att) - hit.crash);
        feedback(side, { text: t('battle.fx.crash', { n: hit.crash }) });
      }
      // Pay Day do jogador: dinheiro na hora (o save vem com o próximo)
      if (name === 'pay-day' && att.isMe && hit.damage > 0) {
        const coins = att.mon.level * PAY_DAY_PER_LEVEL;
        player.money += coins;
        feedback(side, { text: `+₽ ${coins.toLocaleString(locale)}` });
      }
      const fx = applyEffects(att, def, name, hit, data, att.stats.hp, { att: hpGet(att), def: hpGet(def) });
      if (fx.failed) feedback(other, { text: t('battle.fx.failed') });
      if (fx.defCured) statusNote(def, `${who(def)} ${STATUS[fx.defCured].cure}`); // Fogo descongela, Uproar acorda
      if (fx.spun) feedback(side, { text: t('battle.fx.spun') });
      if (fx.knockedOff) {
        feedback(other, { text: t('battle.fx.knockedOff', { item: data.items[fx.knockedOff].display_name }) });
        if (!def.isMe) drawFoeInfo();
      }
      // Thief / Covet do jogador: o item do alvo vai para a mochila
      if ((name === 'thief' || name === 'covet') && att.isMe && hit.damage > 0 && heldItem(def) && abilityOf(def) !== 'sticky-hold'
        && addItem(player.bag, def.mon.held, 1, data)) {
        const item = data.items[def.mon.held].display_name;
        delete def.mon.held;
        feedback(side, { text: `+${item}` });
        note(t('battle.log.stole', { item, name: who(def) }), 'good');
        drawFoeInfo();
      }
      if (fx.newType) feedback(side, { text: t('battle.fx.newType', { type: TYPE_LABELS[fx.newType] ?? fx.newType }) }); // Conversion, Camouflage
      if (fx.transformed) { // Transform: recomeça o ciclo com os golpes copiados
        att.cd.i = 0;
        att.cd.t = undefined;
        if (!att.isMe) {
          att.stats = { ...att.vol.transform.stats, hp: att.stats.hp };
          att.moves = att.vol.transform.moves;
        }
        if (att.isMe) drawMe();
        else drawField(false);
      }
      if (att.isMe && name === 'mimic' && !fx.failed) drawMe(); // o Mimic mostra o golpe copiado
      if (fx.flinch) { // o alvo perde a carga do golpe da vez
        def.cd.t = undefined;
        feedback(other, { text: t('battle.fx.flinched') });
      }
      if (fx.status) statusNote(def, `${who(def)} ${STATUS[fx.status].got}`);
      // Static, Poison Point, Flame Body, Effect Spore, Synchronize: o status volta em quem atacou
      if (fx.attStatus) {
        feedback(other, { text: abilityName(abilityOf(def)) });
        statusNote(att, `${who(att)} ${STATUS[fx.attStatus].got}`);
      }
      if (fx.attInfatuated) { // Cute Charm
        feedback(other, { text: abilityName(abilityOf(def)) });
        feedback(side, { text: t('game.fx.infatuated') });
      }
      if (fx.rest) statusNote(att, t('battle.log.rest', { name: who(att) }));
      if (fx.confused) feedback(other, { text: t('battle.fx.confused') });
      if (fx.trapped) feedback(other, { text: t('battle.fx.trapped') });
      if (fx.seeded) feedback(other, { text: t('battle.fx.seeded') });
      for (const st of fx.stages) {
        feedback(st.self ? side : other, { text: `${STAGE_LABELS[st.key]} ${st.change > 0 ? '↑'.repeat(st.change) : '↓'.repeat(-st.change)}` });
      }
      if (fx.heal && hpGet(att) > 0) {
        const before = hpGet(att);
        hpSet(att, before + fx.heal);
        if (hpGet(att) > before) feedback(side, { heal: hpGet(att) - before });
      }
      if (fx.recoil) {
        hpSet(att, hpGet(att) - fx.recoil);
        feedback(side, { text: t('battle.fx.recoil', { n: fx.recoil }) });
      }
      // golpes de efeito próprio (applySpecial)
      for (const f of fx.fx ?? []) feedback(f.who === 'att' ? side : other, { text: f.text });
      if (fx.cured) statusNote(att, `${who(att)} ${STATUS[fx.cured].cure}`); // Refresh
      if (fx.partyCure) { // Aromatherapy / Heal Bell: o time de quem usou
        for (const m of att.isMe ? player.party : [att.mon]) m.status = null;
        feedback(side, { text: t('game.fx.teamCured') });
        if (att.isMe) save();
        drawMe();
        drawFoeInfo();
      }
      if (fx.roar && hpGet(def) > 0) return roar(att, def);
      // Teleport: só o selvagem foge com ele (sem XP); do jogador ou do treinador não faz nada
      if (fx.teleport && !att.isMe && !att.trainer) return wildFlees();
    }
    if (hpGet(att) > 0 && hpGet(def) > 0) {
      for (const r of afterMove(att, att.stats.hp, data)) {
        if (r.cure) { // Shed Skin
          statusNote(att, `${who(att)} ${STATUS[r.cure].cure}`);
          continue;
        }
        if (r.heal) { // Ingrain
          const before = hpGet(att);
          hpSet(att, before + r.heal);
          if (hpGet(att) > before) feedback(side, { heal: hpGet(att) - before });
          continue;
        }
        hpSet(att, hpGet(att) - r.damage);
        feedback(side, { damage: r.damage, eff: 1, text: `-${r.damage} ${t(RESIDUAL_LABELS[r.why])}` });
        if (r.drain && hpGet(def) > 0) hpSet(def, hpGet(def) + (abilityOf(att) === 'liquid-ooze' ? -r.damage : r.damage)); // Liquid Ooze: o Leech Seed fere
        if (r.both && def.vol.perished && hpGet(def) > 0) { // Perish Song: o alvo cai junto (se não trocou)
          const left = hpGet(def);
          hpSet(def, 0);
          feedback(other, { damage: left, eff: 1, text: `-${left} ${t(RESIDUAL_LABELS.perish)}` });
        }
        if (hpGet(att) === 0) break;
      }
    }
  }
  const RESIDUAL_LABELS = { psn: 'battle.residual.psn', tox: 'battle.residual.psn', brn: 'battle.residual.brn', trap: 'battle.residual.trap', seed: 'battle.residual.seed',
    curse: 'game.residual.curse', perish: 'game.residual.perish', nightmare: 'game.residual.nightmare', hail: 'game.residual.hail', sandstorm: 'game.residual.sandstorm' };

  // dano que chega em `b`: o substituto absorve; Endure deixa com 1 PS. Devolve o que sobra
  function absorb(b, side, damage) {
    if (damage <= 0) return damage;
    if (b.vol.sub > 0) {
      b.vol.sub -= damage;
      feedback(side, { text: t(b.vol.sub > 0 ? 'game.fx.subHit' : 'game.fx.subBroke') });
      if (b.vol.sub <= 0) delete b.vol.sub;
      return 0;
    }
    if (b.vol.endure && damage >= hpGet(b)) {
      b.vol.endure = false;
      feedback(side, { text: t('game.fx.endured') });
      return hpGet(b) - 1;
    }
    if (damage >= hpGet(b) && heldItem(b) === FOCUS_BAND && Math.random() < FOCUS_BAND_CHANCE) {
      feedback(side, { text: t('battle.fx.focusBand') });
      return hpGet(b) - 1;
    }
    return damage;
  }

  // Roar/Whirlwind. Do jogador: o selvagem foge (sem XP, vem o próximo); o treinador manda o
  // próximo do time dele (se tiver). Do adversário: o jogador troca para outro de pé (se tiver)
  // o selvagem da vez sai (Roar/Whirlwind do jogador, Teleport dele mesmo): sem XP, vem o próximo
  function wildFlees() {
    const foe = queue.shift();
    queue.push(wild());
    vols = {}; // é outra batalha, como ao derrotar um selvagem
    field = {};
    note(t('battle.log.fled', { name: foeName(foe) }));
    playMonCry(queue[0].mon, species(queue[0].mon));
    announce();
    drawHeader();
    drawField(true, false); // quem fugiu não vai para os cinzas
    return 'swap';
  }

  function roar(att, def) {
    if (att.isMe) {
      const foe = queue[0];
      if (foe.trainer) {
        const j = queue.findIndex((q, k) => k > 0 && q.trainer === foe.trainer);
        if (j < 0) return void feedback('foe', { text: t('battle.fx.failed') });
        // quem sai perde o que era só da batalha (estágios, Transform, habilidade copiada…), como o do jogador
        Object.assign(foe, { vol: newVol(), cd: {}, stats: statsOf(foe.mon, data), moves: foeMoves(foe.mon, data) });
        calmPoison(foe.mon);
        [queue[0], queue[j]] = [queue[j], queue[0]];
      } else return wildFlees();
      playMonCry(queue[0].mon, species(queue[0].mon));
      announce();
      drawHeader();
      drawField(true, false); // quem foi trocado não vai para os cinzas
      return 'swap';
    }
    const others = player.party.filter((m) => m !== def.mon && isAlive(m));
    if (!others.length) return void feedback('me', { text: t('battle.fx.failed') });
    const next = others[Math.floor(Math.random() * others.length)];
    chosen = next.uid;
    swapped();
    leave(def.mon);
    delete vols[def.mon.uid];
    calmPoison(def.mon);
    note(`${logName(def.mon)} ⇄ ${logName(next)}`);
    drawMe();
    return 'swap';
  }

  // status que entrou ou saiu: linha no registro e redesenho de quem mostra o selo
  function statusNote(b, text) {
    note(text); // status (pegou ou curou): sem cor
    if (b.isMe) {
      save();
      drawMe();
    } else drawFoeInfo();
  }

  // rAF para sozinho com a aba escondida; ao voltar, o salto de tempo é limitado (sem compensar)
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.25)) * speed();
    last = now;
    if (intro) return; // apresentando o treinador: ninguém age ainda
    if (swapWait > 0) {
      swapWait = Math.max(0, swapWait - dt);
      if (!swapWait) drawTeam(); // pode trocar de novo
    }
    const me = active();
    const foe = queue[0];
    if (!me) { // segurança: ninguém de pé (não deveria acontecer) é derrota, não tela travada
      stop();
      return onWipe(foe?.trainer?.name ?? null);
    }
    const mine = mineOf(me);
    foe.field = field;
    field.cloudNine = abilityOf(mine) === 'cloud-nine' || abilityOf(foe) === 'cloud-nine'; // Cloud Nine: sem clima
    entries(me, mine, foe);
    const mv = turn(mine, dt);
    if (mv) {
      if (act('me', mine, foe, mv) === 'swap') return drawBars(); // Roar: o adversário saiu
      if (foe.hp === 0) return defeat(me);
      if (me.hp === 0) return faint(me);
    }
    const back = turn(foe, dt);
    if (back) {
      if (act('foe', foe, mine, back) === 'swap') return drawBars(); // Roar: o jogador trocou
      if (foe.hp === 0) return defeat(me);
      if (me.hp === 0) return faint(me);
    }
    healTick(me, dt);
    drawBars();
  }

  function defeat(me) {
    const foe = queue.shift();
    // a barra do derrotado vai a zero já (o cartão de vitória entra antes do próximo quadro)
    const foeBar = $('foe-hp');
    if (foeBar) foeBar.style.width = '0%';
    const exp = Math.floor(expYield(species(foe.mon), foe.mon.level) * (foe.trainer ? TRAINER_EXP_MULT : 1));
    const before = tLevel();
    // uma linha por derrota com tudo o que veio dela; só o que é marcante ganha linha própria
    const parts = [t('battle.log.defeated', { name: foeName(foe), level: foe.mon.level }), t('battle.log.exp', { n: exp })];
    const big = [];
    let good = false;
    let evolvedNow = false;
    let beaten = null; // treinador vencido agora (o último Pokémon dele): { tr, prize }
    const infos = []; // fora da batalha (cidade liberada): linhas em azul
    // todos do time e o treinador no limite de nível da área (selvagens): avisa só quando isso acontece agora
    const cap = levelCap(sec, trainers);
    const allCapped = () => !trainers && cap < MAX_LEVEL && player.party.every((m) => monCapped(m, data, cap))
      && trainerCapped(player.trainer_exp, data.growth, cap);
    const cappedBefore = allCapped();
    for (const m of player.party) {
      // quem derrubou ganha a XP mesmo se desmaiou junto (recuo do Struggle)
      if (!isAlive(m) && m !== me) continue;
      const share = (m === me ? exp : Math.floor(exp * EXP_SHARE)) * (m.held === LUCKY_EGG ? LUCKY_EGG_MULT : 1); // Ovo da Sorte: +50%
      const { levels, learned } = gainExp(m, Math.floor(share), data, before, levelCap(sec, trainers));
      if (levels.length) parts.push(t('battle.log.grew', { name: yours(m), level: m.level }));
      for (const n of learned) parts.push(t('battle.log.learned', { name: yours(m), move: data.moves[n].display_name }));
      // chegou no nível de evoluir: evolui na hora
      const from = yours(m);
      for (const { id, learned: evoMoves } of levels.length ? autoEvolve(m, data, before) : []) {
        big.push([t('battle.log.evolved', { from, to: `${data.pokemon[id].display_name}${shine(m)}` }),
          ...evoMoves.map((n) => t('battle.log.learned', { name: yours(m), move: data.moves[n].display_name }))]);
        markCaught(player.dex, m);
        evolvedNow = true;
        if (m === me && isAlive(me)) evolveFx(); // quem está lutando (e de pé): a animação no palco
      }
      good ||= levels.length > 0;
    }
    player.trainer_exp = trainerExpAfter(player.trainer_exp, exp, data.growth, levelCap(sec, trainers));
    if (tLevel() > before) {
      parts.push(t('battle.log.trainerLevel', { level: tLevel() }));
      good = true; // subir de nível (Pokémon ou treinador) pinta a linha de verde
      // cidades que esse nível liberou
      for (const [town, lv] of Object.entries(TOWN_LEVELS)) {
        if (lv > before && lv <= tLevel() && isUnlocked(town, player, data.growth)) infos.push(t('battle.log.townUnlocked', { place: data.kanto.sections[town].name }));
      }
    }
    if (foe.trainer) {
      // último Pokémon do treinador: prêmio (e insígnia, se for líder de ginásio)
      if (queue[0]?.trainer !== foe.trainer) {
        const tr = foe.trainer;
        const prize = foe.mon.level * (tr.role === 'champion' || tr.role === 'secret' ? CHAMPION_PRIZE_PER_LEVEL : PRIZE_PER_LEVEL);
        player.money += prize;
        if (tr.role === 'gym' && !player.badges.includes(tr.order)) {
          player.badges.push(tr.order);
          // item-chave que vem com a insígnia (os tênis, depois do Brock)
          const gift = BADGE_ITEMS[tr.order];
          if (gift && addItem(player.bag, gift, 1, data)) {
            infos.push(t('battle.log.badgeItem', { item: data.items[gift].display_name }));
            toast(t('battle.log.badgeItem', { item: data.items[gift].display_name }), 'good');
          }
        }
        if (tr.role === 'champion' && tr.rematch) player.league_rematch = true; // conquista: revanche da Liga
        if (tr.role === 'secret') player.secret_beaten = true; // conquista: o treinador secreto
        // Campeão vencido: o título e o Hall da Fama já ficam salvos (sair durante o cartão não perde)
        if (tr.role === 'champion') {
          player.champion = true;
          player.hall_of_fame.push({
            date: new Date().toISOString(),
            team: player.party.map((m) => ({ species: m.species, level: m.level, shiny: m.shiny })),
          });
        }
        playCry(CAUGHT_SOUND); // a mesma fanfarra da captura: líder, cada um da Elite 4 e o Campeão
        beaten = { tr, prize };
        big.push(`${t('battle.log.won', { name: tr.name })}${tr.role === 'gym' ? ` · ${tr.badge}` : ''} · ₽ ${prize.toLocaleString(locale)}`);
      }
    } else {
      // recupera um pouco a cada selvagem derrotado (contra treinadores, não)
      if (HEAL_ON_DEFEAT > 0 && isAlive(me)) heal(me, Math.ceil(myStats(me).hp * HEAL_ON_DEFEAT));
      grays.push({ mon: foe.mon });
      // sai um cinza para dar lugar ao novo, sem ir para o registro: o mais antigo que a
      // captura automática não vai pegar (se todos estão na fila dela, o mais antigo)
      if (grays.length > MAX_GRAYS) {
        const i = grays.findIndex((g) => !wantsCatch(g.mon));
        leaving = grays.splice(Math.max(i, 0), 1)[0];
      }
      autoCatch();
      vols = {}; // outro selvagem é outra batalha: estágios, confusão e preso do time voltam ao normal
      field = {};
      player.party.forEach(calmPoison);
      // Pickup: cada um do time com ela pode achar um item
      for (const m of player.party) {
        if (m.ability !== 'pickup' || !isAlive(m) || Math.random() >= PICKUP_CHANCE) continue;
        const item = pickupItem(m.level, Math.random);
        if (addItem(player.bag, item, 1, data)) parts.push(t('battle.log.pickup', { name: nameOf(m), item: data.items[item].display_name }));
      }
      const treasure = rollTreasure(foe.mon.level);
      if (treasure && addItem(player.bag, treasure, 1, data)) parts.push(`+${data.items[treasure].display_name}`); // item: aparece, mas não pinta a linha
      // fruta: sorteio à parte (pode vir junto com o tesouro)
      const berry = rollBerry(foe.mon.level);
      if (berry && addItem(player.bag, berry, 1, data)) parts.push(`+${data.items[berry].display_name}`);
      // Rare Candy: bem raro, e à parte do tesouro (pode vir junto)
      if (Math.random() < RARE_CANDY_CHANCE) {
        if (addItem(player.bag, RARE_CANDY, 1, data)) big.push(`+${data.items[RARE_CANDY].display_name}`);
      }
      queue.push(wild());
    }
    note(parts, good ? 'good' : '');
    for (const n of big) note(n, 'good');
    if (!cappedBefore && allCapped()) {
      infos.push(t('battle.log.capped', { n: cap }));
      toast(t('battle.toast.capped', { n: cap }));
    }
    for (const n of infos) note(n, 'info');
    if (evolvedNow && !beaten) playCry(EVOLVED_SOUND); // (vencendo um treinador, a fanfarra dele já toca)
    // o golpe que derrubou o adversário também pode ter derrubado quem usou (recuo do Struggle)
    if (!isAlive(me)) {
      note(t('battle.log.fainted', { name: yours(me) }), 'bad');
      benchFainted(me); // entra outro, sem reiniciar a espera da troca
    }
    // venceu o último treinador: a vitória já fica salva, com o time curado e sem a trava (recarregar
    // ou outra aba durante o cartão não conta como fuga nem perde a cura)
    if (!queue.length) {
      healParty(player.party);
      player.battle_lock = null;
    }
    save();
    // treinador vencido: o cartão de vitória antes de seguir (próximo treinador ou fim da Liga)
    if (beaten) hideFoe(true); // o último Pokémon do treinador vencido some com o cartão de vitória
    if (!queue.length) {
      const end = () => { stop(); onVictory(trainers); };
      return beaten ? showWin(beaten, end) : end();
    }
    if (!active()) {
      stop();
      return onWipe(queue[0].trainer?.name ?? null);
    }
    // próximo treinador (Elite 4, Campeão): a vitória sobre o anterior e a apresentação dele; o
    // Pokémon dele só entra no palco quando o cartão de vitória sai
    if (beaten) showWin(beaten, () => { drawField(true); showIntro(queue[0].trainer); });
    else playMonCry(queue[0].mon, species(queue[0].mon));
    announce();
    drawHeader();
    if (!beaten) drawField(true);
    drawMe();
    drawBars();
  }

  function faint(me) {
    note(t('battle.log.fainted', { name: yours(me) }), 'bad');
    benchFainted(me);
    save();
    if (!active()) {
      stop();
      return onWipe(queue[0].trainer?.name ?? null);
    }
    drawMe(); // entrou outro, sem reiniciar a espera da troca
    drawBars();
  }

  // captura automática: logo depois do derrotado virar cinza (todos ou só os novos)
  // (também os cinzas que já estavam esperando, do mais antigo ao mais novo, um por vez)
  let catching = false;
  // captura automática: ligada e já liberada pelo nível de treinador
  const autoCatchOn = () => player.auto.catch && tLevel() >= AUTO_CATCH_LEVEL;
  // modos: novos (fora da Pokédex ou shiny novo), todos, ou chain (só a espécie da chain atual;
  // sem chain, não pega nada: espera o jogador capturar um à mão para começar)
  const wantsCatch = (mon) => autoCatchOn() && (player.auto.catchMode === 'all'
    || (player.auto.catchMode === 'chain' ? player.chain?.n > 0 && player.chain.species === mon.species : isNewCatch(mon, player.dex)));
  // lendários e o Mew: a melhor bola da mochila (a tentativa é uma só); os outros, a da prioridade
  const ballFor = (mon) => (species(mon).legendary ? bestBall(player.ball_prefs, player.bag) : firstUsable(player.ball_prefs, player.bag));
  function autoCatch() {
    if (catching || !autoCatchOn() || !hasRoom(player)) return; // PC cheio: a captura automática para
    const next = grays.find((g) => wantsCatch(g.mon));
    if (!next) return;
    catching = true;
    setTimeout(() => {
      catching = false;
      if (!raf || !ballFor(next.mon)) return;
      // o escolhido pode ter saído da lista (capturado à mão ou empurrado por um novo):
      // nesse caso segue para o próximo pendente em vez de parar até a próxima derrota
      if (grays.includes(next) && wantsCatch(next.mon)) capture(next.mon.uid);
      autoCatch(); // o próximo pendente, se houver
    }, (AUTO_CATCH_DELAY * 1000) / speed());
  }

  // gasta a 1ª bola habilitada (na ordem de prioridade) que o jogador tem
  function capture(uid) {
    const i = grays.findIndex((g) => g.mon.uid === uid);
    const ball = i >= 0 && ballFor(grays[i].mon);
    if (!ball) return;
    if (!hasRoom(player)) return toast(t('battle.toast.pcFull', { max: PC_MAX }), 'bad');
    const { mon } = grays[i];
    grays.splice(i, 1);
    player.bag[ball]--;
    const sp = species(mon);
    const ok = Math.random() < catchChance(sp, ball, statsOf(mon, data).hp, mon.status);
    tried = { mon, ok }; // o próximo desenho dos cinzas anima: o Pokémon some e a bola, com ✓ verde ou ✗ vermelho, desce, para e some
    if (ok) {
      // chega com o PS cheio e sem status (como numa Poké Ball de verdade, sem o desgaste da luta)
      const caught = { ...mon, met_at: new Date().toISOString(), met: { how: 'caught', sec }, ball }; // como e onde veio e a bola (na foto, na tela de time)
      delete caught.hp;
      delete caught.status;
      const toParty = player.party.length < PARTY_SIZE;
      (toParty ? player.party : player.pc).push(caught);
      const firstTime = isNewCatch(mon, player.dex); // espécie nova ou 1º shiny dela
      player.chain = nextChain(player.chain, mon); // chain de capturas seguidas da mesma espécie
      drawChain();
      markCaught(player.dex, caught);
      drawFoeInfo(); // se for a mesma espécie do selvagem atual, a pokébola aparece já
      if (firstTime) playCry(CAUGHT_SOUND); // fanfarra de captura do FireRed: só a 1ª vez
      note(`${t('battle.log.caught', { name: logSpecies(mon), level: mon.level })}${toParty ? '' : ' (PC)'}`, 'good');
      toast(`${t('battle.toast.caught', { name: `${sp.display_name}${mon.shiny ? ' ✨' : ''}` })}${toParty ? '' : ` ${t('battle.toast.toPc')}`}`, 'good');
    } else note(t('battle.log.escaped', { name: t('battle.log.wildMon', { name: logSpecies(mon) }), level: mon.level }), 'bad');
    // essa era a última bola (das habilitadas): a captura para até comprar mais. Sobrando alguma
    // desligada na prioridade (a Master Ball, por padrão), o aviso diz isso
    if (!firstUsable(player.ball_prefs, player.bag)) {
      const off = Object.keys(BALL_BONUS).some((b) => player.bag[b] > 0) ? 'Off' : '';
      note(t(`battle.log.noBalls${off}`), 'bad');
      toast(t(`battle.toast.noBalls${off}`), 'bad');
    }
    save();
    drawGrays(null);
    drawMe();
    drawFoot();
    drawBars();
  }

  // desmaiou: perde o status e o que era só da batalha e vai para o banco; entra o próximo de pé
  // depois dele na ordem do time (dando a volta). Sem ninguém de pé, é derrota (o Revive vem da
  // cura automática, para quem está no banco)
  function benchFainted(me) {
    delete me.status;
    delete vols[me.uid];
    cds[me.uid] = {};
    const i = player.party.indexOf(me);
    const next = [...player.party.slice(i + 1), ...player.party.slice(0, i)].find(isAlive);
    if (next) chosen = next.uid;
  }

  // recupera até `amount` de HP (sem passar do máximo) e mostra o quanto em verde: "+15"
  function heal(me, amount) {
    const before = hpOf(me);
    me.hp = Math.min(myStats(me).hp, before + amount);
    if (me.hp > before) feedback('me', { heal: me.hp - before });
  }

  // o item que a cura automática usa agora (um por carga), na ordem da linha: Revive no 1º
  // desmaiado do time; com os PS de quem está lutando abaixo do limite (player.auto.healAt), o Full
  // Restore (cura o status junto) e, sem ele, a Poção; por fim, o remédio para o status. null: nada
  function healPlan(me) {
    if (!me || !player.auto.heal) return null;
    const down = player.party.find((m) => !isAlive(m));
    const revive = down && firstUsable(player.revive_prefs, player.bag);
    if (revive) return { kind: 'revive', item: revive, mon: down };
    const potion = hpOf(me) < myStats(me).hp * player.auto.healAt
      && (firstUsable(player.restore_prefs, player.bag) || firstUsable(player.potion_prefs, player.bag));
    if (potion) return { kind: 'potion', item: potion, mon: me };
    const cure = me.status && cureFor(me.status.id, player.bag, player.cure_prefs);
    return cure ? { kind: 'cure', item: cure, mon: me } : null;
  }
  // a cura automática carrega como um golpe (itemCharge, mais rápido com o nível do treinador e
  // na velocidade da batalha) e fica cheia esperando: na próxima vez que tiver o que usar, usa um
  // item na hora e volta a carregar do zero. Desligada, a carga zera (religou: carrega de novo)
  let healCharge = 0;  // s carregados (até itemCharge)
  function healTick(me, dt) {
    if (!player.auto.heal) return void (healCharge = 0);
    const full = itemCharge(tLevel());
    healCharge = Math.min(full, healCharge + dt);
    const plan = healCharge >= full && healPlan(me);
    if (!plan) return;
    healCharge = 0;
    autoHeal(plan);
  }

  function autoHeal({ kind, item, mon }) {
    player.bag[item]--;
    if (kind === 'revive') { // Revive: metade do PS; Max Revive: cheio
      mon.hp = Math.max(1, Math.floor(myStats(mon).hp * REVIVES[item]));
      note(t('battle.log.revived', { item: data.items[item].display_name, name: logName(mon), hp: mon.hp }), 'item');
    } else if (kind === 'potion') {
      heal(mon, POTIONS[item]);
      if (STATUS_CURES[item]?.includes(mon.status?.id)) mon.status = null; // Full Restore: cura o status junto
      note(t('battle.log.usedItem', { item: data.items[item].display_name, name: logName(mon) }), 'item');
    } else {
      const was = mon.status.id;
      mon.status = null;
      note(t('battle.log.cured', { item: data.items[item].display_name, name: logName(mon), cure: STATUS[was].cure }), 'item');
    }
    save();
    drawMe();
    drawFoot();
  }

  // --- tela: cada parte se redesenha só quando muda; as barras, a cada quadro ---

  const sprite = (mon) => (mon.shiny ? species(mon).images.shiny : species(mon).images.front);
  // o Pokémon do jogador aparece de costas, como no jogo
  const backSprite = (mon) => (mon.shiny ? species(mon).images.shiny_back : species(mon).images.back);
  const pct = (a, b) => `${Math.max(0, Math.min(100, (a / b) * 100))}%`;

  // --- log lateral ---

  // `text`: um acontecimento ou uma lista deles (cada um vira uma linha "· …"). Sem pontuação no
  // fim: é uma lista. Cor: verde (good) para o que é bom de verdade (nível, evolução, captura,
  // vitória); itens (tesouro, Poção, Revive) e status só aparecem, sem pintar a linha
  function note(text, kind = '') {
    log.unshift({ lines: [].concat(text), kind, time: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) });
    log.length = Math.min(log.length, BATTLE_LOG_SIZE);
    drawLog(true);
  }

  // apresentação do treinador sobre o palco: retrato, cargo, nome e quantos Pokémon ele tem.
  // A batalha espera INTRO_MS (ou um clique nela) e então segue, com o grito do 1º Pokémon
  // evolução de quem está lutando: o sprite antigo vira um brilho branco e some, e o novo
  // (posto pelo drawMe logo depois) aparece do branco. Web Animations, para não brigar com as
  // animações de golpe (classes CSS) do mesmo <img>
  const EVOLVE_MS = 1800;
  function evolveFx() {
    const img = $('battle-me-img');
    const ghost = img.cloneNode(); // ainda com o sprite de antes
    ghost.removeAttribute('id');
    ghost.alt = '';
    ghost.classList.add('evo-ghost');
    img.after(ghost);
    const white = 'brightness(0) invert(1)';
    const plain = 'brightness(1) invert(0)';
    ghost.animate([{ filter: plain }, { filter: white, offset: 0.3 }, { filter: white, opacity: 1, offset: 0.5 }, { filter: white, opacity: 0 }],
      { duration: EVOLVE_MS, easing: 'ease-in-out' }).onfinish = () => ghost.remove();
    img.animate([{ filter: white, opacity: 0 }, { filter: white, opacity: 0, offset: 0.45 }, { filter: white, opacity: 1, offset: 0.75 }, { filter: plain, opacity: 1 }],
      { duration: EVOLVE_MS, easing: 'ease-in-out' });
  }

  const picOf = (tr) => people.find((p) => p.id === tr.trainer)?.front;
  // retrato no cartão (apresentação, vitória); o treinador secreto é só a silhueta
  const picHtml = (tr) => (picOf(tr) ? `<img class="intro-pic${tr.silhouette ? ' silhouette' : ''}" src="${picOf(tr)}" alt="">` : '');
  function showIntro(tr) {
    const n = queue.filter((q) => q.trainer === tr).length;
    overlay(`<div class="intro-band">
        ${picHtml(tr)}
        <div class="intro-text">
          <span class="intro-role">${t(`app.role.${tr.role}`)}${tr.role === 'gym' && tr.badge ? ` · ${tr.badge}` : ''}${tr.rematch ? ` · ${t('battle.intro.rematch')}` : ''}</span>
          <strong class="intro-name">${tr.name}</strong>
          <span class="intro-balls" aria-label="${t('battle.intro.mons', { n })}">${'<span class="intro-ball"></span>'.repeat(n)}</span>
        </div>
      </div>
      <span class="intro-skip">${t('battle.intro.skip')}</span>`, () => playMonCry(queue[0].mon, species(queue[0].mon)));
  }
  // vitória sobre um líder / Elite 4 / Campeão: retrato, "Você venceu…", a insígnia e o prêmio
  function showWin({ tr, prize }, then) {
    overlay(`<div class="intro-band intro-win">
        ${picHtml(tr)}
        <div class="intro-text">
          <span class="intro-role">${t('battle.win.title')}</span>
          <strong class="intro-name">${tr.role === 'secret' ? t('battle.win.beatSecret') : t('battle.win.beat', { name: tr.name })}</strong>
          <span class="intro-prize">${tr.role === 'gym' && tr.badge_icon ? `<img src="${tr.badge_icon}" alt="" width="24" height="24"> ${tr.badge} · ` : ''}₽ ${prize.toLocaleString(locale)}</span>
        </div>
      </div>
      <span class="intro-skip">${t('battle.win.skip')}</span>`, then);
  }
  // cartão sobre o palco (apresentação, vitória): a batalha espera INTRO_MS ou um clique; depois, `then`
  function overlay(html, then) {
    const el = $('battle-intro');
    el.innerHTML = html;
    el.classList.remove('out');
    el.hidden = false;
    const close = () => {
      if (intro !== timer) return; // já fechou (ou outro cartão entrou)
      clearTimeout(timer);
      intro = null;
      el.classList.add('out');
      setTimeout(() => { if (!intro) el.hidden = true; }, 300);
      last = performance.now();
      then?.();
    };
    el.onclick = close;
    clearTimeout(intro);
    const timer = setTimeout(close, INTRO_MS);
    intro = timer;
  }

  // quem entrou agora na frente da fila: só treinador ou selvagem raro (shiny, lendário)
  // ganham linha; o selvagem comum já aparece na tela
  function announce() {
    const { mon, trainer } = queue[0];
    const who = t('battle.log.monLevel', { name: logSpecies(mon), level: mon.level });
    const rare = mon.shiny || species(mon).legendary;
    if (trainer) note(t('battle.log.sentOut', { trainer: trainer.name, mon: who }), 'trainer');
    else if (rare) note(t('battle.log.appeared', { mon: t('battle.log.monLevel', { name: foeName(queue[0]), level: mon.level }) }), 'rare');
  }

  // `fresh`: acabou de chegar uma linha (ela entra em cima com destaque)
  function drawLog(fresh = false) {
    const el = $('battle-log');
    if (!el) return;
    // as 3 mais novas com cor cheia; as mais antigas vão clareando até 40%
    const fade = (i) => (i < 3 ? 1 : Math.max(0.4, 1 - (i - 2) * 0.08));
    el.innerHTML = log.map((e, i) =>
      `<li class="${e.kind ? `log-${e.kind}` : ''}${fresh && i === 0 ? ' log-new' : ''}" style="opacity:${fade(i)}">
        <time>${e.time}</time>${e.lines.map((l) => `<span class="log-line">· ${l}</span>`).join('')}</li>`).join('');
  }

  // lugar e progresso da área (selvagens) ou o treinador da vez
  // (no subtítulo do cabeçalho, no lugar do texto fixo da batalha)
  function drawHeader() {
    const place = data.kanto.sections[sec].name;
    const cap = levelCap(sec, trainers);
    $('subtitle').textContent = (trainers
      ? `${place} · ${queue[0].trainer.name}`
      : place) +
      (cap < MAX_LEVEL ? ` · ${t('battle.header.levelCap', { n: cap })}` : '') +
      (isDark() ? ` · ${t('battle.header.dark')}` : '');
  }

  // `fresh`: chegou um selvagem novo (anima a entrada dele e a ida do derrotado para os cinzas).
  // Adversário shiny (selvagem ou de treinador): uma estrela acende e apaga no centro dele ao aparecer
  // sem adversário no palco (cartão de vitória): o sprite, a caixinha dele e a fila somem
  const hideFoe = (off) => {
    for (const id of ['battle-foe', 'battle-foe-info', 'battle-queue']) $(id).style.visibility = off ? 'hidden' : '';
  };
  // `grayIn`: um derrotado acabou de ir para os cinzas (anima a entrada do último); quem fugiu ou
  // foi trocado (Roar, Teleport) não vai, então ali só anima a entrada do adversário novo
  function drawField(fresh, grayIn = fresh) {
    hideFoe(false);
    const foe = queue[0];
    // duas camadas do mesmo cenário: ele inteiro na base e, atrás, a 1ª linha (o céu, de uma
    // cor só) esticada para cobrir o palco mais alto que o cenário (ver .stage no CSS)
    const bg = `url(${battleBg(sec, data.kanto.sections[sec].kind, foe.trainer)})`;
    $('battle-stage').style.backgroundImage = `${bg}, ${bg}`;
    // --pad: linhas vazias na base do sprite; o CSS desce o Pokémon para os pés ficarem na plataforma
    $('battle-foe').style.setProperty('--pad', species(looks(foe.mon, foe.vol)).sprite_pad.front);
    $('battle-foe').innerHTML = `
      <img class="foe-img${fresh ? ' is-new' : ''}" src="${sprite(looks(foe.mon, foe.vol))}" alt="${species(foe.mon).display_name}" width="64" height="64">${
      foe.mon.shiny ? '<span class="shiny-star" aria-hidden="true"></span>' : ''}`;
    drawFoeInfo();
    // próximos da fila: os selvagens, ou só os do treinador da vez (na Liga, não os dos próximos)
    $('battle-queue').innerHTML = queue.slice(1).filter((w) => w.trainer === foe.trainer).map((w) =>
      `<li><img src="${sprite(w.mon)}" alt="" width="32" height="32"></li>`).join('');
    drawGrays(grayIn ? grays[grays.length - 1]?.mon.uid : null);
  }

  // caixinha do selvagem: pokébola (espécie já capturada), nome, brilho, nível e, no fim à
  // direita, o status; embaixo o HP
  function drawFoeInfo() {
    const foe = queue[0];
    $('battle-foe-info').innerHTML = `
      <span class="fighter-name">${player.dex.caught.includes(foe.mon.species)
        ? `<img class="caught-icon" src="${data.items['poke-ball'].image}" alt="${t('battle.foe.caught')}" title="${t('battle.foe.caught')}" width="12" height="12">` : ''}<span title="${abilityName(abilityOf(foe))}">${species(foe.mon).display_name}${foe.mon.shiny ? ' ✨' : ''}</span>
        <span class="muted">${lv(foe.mon.level)}</span>${statusBadge(foe.mon)}${heldItem(foe) ? `<img class="held-icon" src="${data.items[foe.mon.held].image}" alt="" title="${
          t('battle.foe.holding', { item: data.items[foe.mon.held].display_name })}" width="16" height="16">` : ''}</span>
      <span class="bar hp"><span id="foe-hp"></span></span>`;
  }

  function drawGrays(newUid) {
    // sobrepostos: cada um mostra só o sprite e o botão com a bola; nome e nível no tooltip
    // posição de cada um antes do redesenho: quem continua na lista desliza (sprite + bola) até o
    // lugar novo, em vez de pular (quando um sai ou é capturado, os outros andam)
    const box = $('battle-grays');
    const before = new Map([...box.querySelectorAll('.gray[data-uid]')].map((li) => [li.dataset.uid, li.getBoundingClientRect()]));
    // os que saem (empurrado por um novo, ou tentado com a bola): o card (sprite + bola), para
    // animar a saída a partir de onde estava
    const htmlOf = (uid) => box.querySelector(`.gray[data-uid="${uid}"]`)?.innerHTML;
    const oldHtml = leaving && htmlOf(leaving.mon.uid);
    const triedHtml = tried && htmlOf(tried.mon.uid);
    // só os cards de verdade são redesenhados: os que ainda estão saindo ou subindo (de um desenho
    // anterior) continuam a animação; como a lista muda de largura (e é centralizada), eles são
    // compensados para não pular de lugar
    const boxLeft = box.getBoundingClientRect().left;
    const running = [...box.querySelectorAll('.gray.is-out, .gray.is-tried')];
    box.querySelectorAll('.gray[data-uid]').forEach((li) => li.remove());
    box.insertAdjacentHTML('beforeend', grays.map((g) => {
      const label = `${species(g.mon).display_name} · ${lv(g.mon.level)}`;
      const ball = ballFor(g.mon);
      const icon = data.items[ball ?? 'poke-ball'].image;
      return `<li class="gray${g.mon.uid === newUid ? ' is-new' : ''}" data-uid="${g.mon.uid}" title="${label}">
        <img src="${sprite(g.mon)}" alt="${label}" width="48" height="48">
        <button type="button" class="gray-catch${isNewCatch(g.mon, player.dex) ? ' is-wanted' : ''}" data-catch="${g.mon.uid}" aria-label="${t('battle.grays.catch', { label })}"${ball && hasRoom(player) ? '' : ' disabled'}${hasRoom(player) ? '' : ` title="${t('battle.grays.pcFull', { max: PC_MAX })}"`}>
          <img src="${icon}" alt="" width="24" height="24"></button>
      </li>`;
    }).join(''));
    const shift = boxLeft - box.getBoundingClientRect().left;
    for (const li of running) li.style.left = `${parseFloat(li.style.left || 0) + shift}px`;
    // o que saiu (sprite + bola) desliza para a esquerda a partir de onde estava, fora do fluxo,
    // sumindo aos poucos (o espelho da entrada dos novos), e é removido no fim da animação
    // (fora do fluxo, na posição de antes; só visual: a bola dele não captura mais)
    // `behind`: vai direto no palco (fora da lista, que é redesenhada), na frente do sprite do jogador
    const ghost = (mon, html, cls, mark = '', behind = false) => {
      const li = document.createElement(behind ? 'div' : 'li');
      li.className = `gray ${cls}`;
      li.setAttribute('aria-hidden', 'true');
      li.innerHTML = (html ?? `<img src="${sprite(mon)}" alt="" width="48" height="48">`) + mark;
      li.querySelectorAll('button').forEach((b) => { b.tabIndex = -1; delete b.dataset.catch; });
      li.addEventListener('animationend', (e) => { if (e.target === li) li.remove(); });
      const was = before.get(mon.uid);
      if (behind) {
        const stage = $('battle-stage');
        const st = stage.getBoundingClientRect();
        stage.appendChild(li);
        li.style.left = `${(was?.left ?? box.getBoundingClientRect().left) - st.left - stage.clientLeft}px`;
        li.style.top = `${(was?.top ?? box.getBoundingClientRect().top) - st.top - stage.clientTop}px`;
        return;
      }
      box.prepend(li);
      li.style.left = was == null ? '-34px' : `${was.left - box.getBoundingClientRect().left}px`;
    };
    if (leaving) {
      ghost(leaving.mon, oldHtml, 'is-out', '', true); // sai deslizando para a esquerda, na frente do Pokémon do jogador
      leaving = null;
    }
    // tentou capturar: o Pokémon some e a bola desce, para e some, com ✓ verde (pegou) ou ✗ vermelho (escapou) nela
    if (tried) {
      ghost(tried.mon, triedHtml, `is-tried ${tried.ok ? 'ok' : 'fail'}`,
        `<span class="try-mark" aria-hidden="true">${tried.ok ? '✓' : '✗'}</span>`);
      tried = null;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const li of box.querySelectorAll('.gray[data-uid]')) {
      const was = before.get(li.dataset.uid)?.left;
      const dx = was == null ? 0 : was - li.getBoundingClientRect().left;
      if (Math.abs(dx) > 0.5) li.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 300, easing: 'ease-out' });
    }
  }

  // o Pokémon do jogador: sprite no palco e golpes (nome, nível, PS e XP ficam no card do time)
  function drawMe() {
    const me = active();
    const vol = vols[me.uid];
    const tf = vol?.transform;
    const sp = species(looks(me, vol));
    const struggling = !tf && activeMoves(me, data)[0].name === STRUGGLE.name;
    $('battle-me-img').src = backSprite(looks(me, vol));
    $('battle-me-img').style.setProperty('--pad', sp.sprite_pad.back);
    $('battle-me-img').alt = nameOf(me);
    // sempre 4 espaços de golpe (vazios: "—", sem clique) e, embaixo, uma linha fixa e
    // pequena que só mostra o Struggle quando não sobra golpe ligado e usável (o layout não mexe)
    const row = (m, i) => {
      if (!m) return '<li class="empty" aria-disabled="true"><span></span><span></span><span class="mv-name">—</span><span class="mv-stat">&nbsp;</span><span class="mv-acc">&nbsp;</span><span class="bar cd"></span></li>';
      const mv = data.moves[slotMove({ vol }, m.name)]; // Mimic: mostra o golpe copiado
      // golpe com efeito ainda não implementado: bloqueado (cadeado no lugar do checkbox, nunca entra na sequência)
      if (!isUsableMove(mv)) {
        return `<li class="mv-toggle blocked" title="${t('battle.move.blocked', { move: mv.display_name })}" aria-disabled="true">
        <span class="mv-lock" role="img" aria-label="${t('battle.move.locked')}">🔒</span>
        ${typeIcons([mv.type])}<span class="mv-name">${mv.display_name}</span>
        <span class="mv-stat">${movePower(mv)}</span><span class="mv-acc">${moveAccuracy(mv)}</span>
        <span class="bar cd"></span></li>`;
      }
      const on = isMoveOn(m);
      // o checkbox (ou um clique em qualquer parte da linha) habilita o golpe na sequência
      // (o golpe em si não é um botão de "usar agora")
      return `<li class="mv-toggle${isDamaging(mv) ? '' : ' nodmg'}${on ? '' : ' off'}" title="${moveInfo(mv)}">
        <input type="checkbox" data-move="${i}"${on ? ' checked' : ''} aria-label="${t('battle.move.toggle', { move: mv.display_name })}">
        ${typeIcons([mv.type])}<span class="mv-name">${mv.display_name}</span>
        <span class="mv-stat" title="${movePower(mv)}">${movePower(mv)}</span><span class="mv-acc">${moveAccuracy(mv)}</span>
        <span class="bar cd"><span data-cd="${m.name}"></span></span></li>`;
    };
    // Transform: os golpes copiados, sempre ligados (não dá para desligar nem reordenar)
    const copied = (m) => {
      if (!m) return row(null);
      const mv = data.moves[m.name];
      return `<li class="mv-toggle copied${isDamaging(mv) ? '' : ' nodmg'}" title="${t('battle.move.copied')} · ${moveInfo(mv)}">
        <input type="checkbox" checked disabled aria-label="${t('battle.move.copiedAria', { move: mv.display_name })}">
        ${typeIcons([mv.type])}<span class="mv-name">${mv.display_name}</span>
        <span class="mv-stat" title="${movePower(mv)}">${movePower(mv)}</span><span class="mv-acc">${moveAccuracy(mv)}</span>
        <span class="bar cd"><span data-cd="${m.name}"></span></span></li>`;
    };
    patchHtml($('battle-moves'), [0, 1, 2, 3].map((i) => (tf ? copied(tf.moves[i]) : row(me.moves[i], i))).join('') + `
      <li class="struggle-row${struggling ? '' : ' idle'}" title="${t('battle.struggle.tip', { why: t(struggling ? 'battle.struggle.active' : 'battle.struggle.idle'), n: Math.round(STRUGGLE_RECOIL * 100) })}">
        ${STRUGGLE.display_name} <span class="bar cd"><span data-cd="${STRUGGLE.name}"></span></span></li>`);
    drawTeam();
    drawTrainer();
  }

  // time em cards de largura fixa (6 colunas): clicar troca quem luta
  function drawTeam() {
    const me = active();
    $('battle-team').innerHTML = [...Array(PARTY_SIZE)].map((_, i) => {
      const m = player.party[i];
      if (!m) return '<li class="team-card empty" aria-hidden="true"></li>';
      const on = m === me;
      const sp = species(m);
      const max = myStats(m).hp;
      const growth = data.growth[sp.growth_rate];
      const lo = growth[m.level - 1];
      const hi = growth[Math.min(m.level, growth.length - 1)];
      // card compacto (6 numa linha): nome e PS vão na dica; no li também, porque o botão
      // desabilitado (quem luta, desmaiado) não mostra dica em alguns navegadores
      const tip = `${nameOf(m)}${m.shiny ? ' ✨' : ''} ${lv(m.level)} · ${t('battle.team.hp', { hp: hpOf(m), max })}${isAlive(m) ? (on ? ` ${t('battle.team.fighting')}` : ` · ${t(swapWait > 0 ? 'battle.team.wait' : 'battle.team.clickSwap')}`) : ` ${t('battle.team.fainted')}`}`;
      return `<li class="team-slot" title="${tip}"><button type="button" class="team-card${m.shiny ? ' is-shiny' : ''}${on ? ' on' : ''}${isAlive(m) ? (!on && swapWait > 0 ? ' wait' : '') : ' out'}" data-swap="${m.uid}"
        title="${tip}" aria-label="${tip}"${on || !isAlive(m) || swapWait > 0 ? ' disabled' : ''}>
        <span class="picon" style="background-image:url(${sp.images.icon})"></span>
        <span class="tc-name">${nameOf(m)}</span>
        <span class="tc-lv">${lv(m.level)}<span class="tc-hp"> · <span data-hp-text="${m.uid}">${hpOf(m)}/${max}</span></span>${statusBadge(m)}</span>
        <span class="bar hp"><span data-hp="${m.uid}" style="width:${pct(hpOf(m), max)}"></span></span>
        ${xpBar(monCapped(m, data, levelCap(sec, trainers)), hi > lo ? pct(m.exp - lo, hi - lo) : '100%', 'Exp.', ' xp')}
      </button></li>`;
    }).join('');
  }

  // treinador no cabeçalho: retrato, nível e XP até o próximo nível
  function drawTrainer() {
    $('hdr-trainer').innerHTML = trainerChipHtml(player, people, data, levelCap(sec, trainers)); // no cabeçalho, com o limite da batalha
    drawSpeed(); // subir de nível pode liberar uma velocidade (e a captura automática)
    drawChain();
    drawFoot();
  }

  // chain de capturas no palco: ícone da espécie e "Chain ×3"
  function drawChain() {
    const el = $('battle-chain');
    if (!el) return;
    // contra treinadores (ginásio, Liga) não há captura: a sequência não aparece
    if (trainers) return void (el.hidden = true);
    const c = player.chain;
    // sem chain e com a captura automática no modo chain: avisa que ela espera a 1ª captura
    const waiting = !c?.n && autoCatchOn() && player.auto.catchMode === 'chain';
    el.hidden = !c?.n && !waiting;
    if (waiting) {
      el.innerHTML = `<span>${t('battle.chain.waiting')}</span>`;
      el.title = t('battle.chain.waitingTip');
      return;
    }
    if (!c?.n) return;
    const sp = data.pokemon[c.species];
    el.innerHTML = `<span class="picon" style="background-image:url(${sp.images.icon})"></span>
      <span>${t('battle.chain.badge', { n: c.n })}</span>`;
    el.title = tn(c.n, 'battle.chain.tipOne', 'battle.chain.tipMany', { name: sp.display_name });
  }

  // velocidade escolhida, se já liberada (senão, a maior liberada)
  const speedOk = (x) => tLevel() >= (BATTLE_SPEEDS.find((s) => s.x === x)?.level ?? Infinity);
  const speed = () => (speedOk(player.battle_speed) ? player.battle_speed
    : Math.max(...BATTLE_SPEEDS.filter((s) => speedOk(s.x)).map((s) => s.x)));
  // botões x1/x2/x3 no canto do palco; os bloqueados mostram o nível que libera
  function drawSpeed() {
    const el = $('battle-speed');
    if (!el) return;
    patchHtml(el, BATTLE_SPEEDS.map(({ x, level }) => {
      const ok = speedOk(x);
      return `<button type="button" class="speed-btn" data-speed="${x}" aria-pressed="${speed() === x}"${ok ? '' : ' disabled'}
        title="${ok ? t('battle.speed.title', { x }) : t('battle.speed.locked', { level })}">×${x}</button>`;
    }).join(''));
  }

  // Poções e bolas fixas, com checkbox de habilitar e arrastar para definir a prioridade;
  // cura e captura automáticas ligam/desligam. Só muda com a mochila ou as preferências
  function drawFoot() {
    // quantidade curta no selo sobre o ícone (999, 1k, 12k, 1M): o chip tem sempre a mesma largura
    const qty = (n) => (n < 1e3 ? `${n}` : n < 1e6 ? `${Math.floor(n / 1e3)}k` : `${Math.floor(n / 1e6)}M`);
    const row = (kind, prefs) => prefs.map((p, i) => {
      const it = data.items[p.item];
      const n = player.bag[p.item] ?? 0;
      // arrastar muda a prioridade
      return `<li class="pref${p.on ? '' : ' off'}${n ? '' : ' empty'}" draggable="true" data-kind="${kind}" data-i="${i}"
        title="${it.display_name} ×${n} · ${t('battle.foot.drag')}">
        <input type="checkbox" data-pref="${kind}" data-i="${i}"${p.on ? ' checked' : ''} aria-label="${t('battle.foot.use', { item: it.display_name })}">
        <span class="pref-pic"><img src="${it.image}" alt="" width="24" height="24"><span class="pref-qty">${qty(n)}</span></span></li>`;
    }).join('');
    const { heal, catch: auto, catchMode, healAt } = player.auto;
    const catchOpen = tLevel() >= AUTO_CATCH_LEVEL;
    const pctOpts = [10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) =>
      `<option value="${n}"${Math.round(healAt * 100) === n ? ' selected' : ''}>${t('battle.foot.healAt', { n })}</option>`).join('');
    patchHtml($('battle-foot'), `
      <div class="auto-row${heal ? '' : ' off'}">
        <label class="auto-toggle" title="${t('battle.foot.healTip', { n: Math.round(healAt * 100) })}">
          <input type="checkbox" data-auto="heal"${heal ? ' checked' : ''}> ${t('battle.foot.autoHeal')}
          <span class="heal-charge" aria-hidden="true"><span id="battle-heal-charge"></span></span></label>
        <span class="pref-groups">
          <ol class="prefs" aria-label="${t('battle.foot.revivesAria')}">${row('revive', player.revive_prefs)}</ol>
          <ol class="prefs" aria-label="${t('battle.foot.restoreAria')}">${row('restore', player.restore_prefs)}</ol>
          <ol class="prefs" aria-label="${t('battle.foot.potionsAria')}">${row('potion', player.potion_prefs)}</ol>
          <ol class="prefs" aria-label="${t('battle.foot.cureAria')}">${row('cure', player.cure_prefs)}</ol>
        </span>
        <span class="select auto-mode">
          <label class="sr-only" for="heal-at">${t('battle.foot.healAtLabel')}</label>
          <select id="heal-at">${pctOpts}</select>
        </span>
      </div>
      <div class="auto-row${auto && catchOpen ? '' : ' off'}${catchOpen ? '' : ' locked'}">
        <label class="auto-toggle" title="${catchOpen ? t('battle.foot.catchTip')
          : t('battle.foot.catchLockedTip', { level: AUTO_CATCH_LEVEL })}">
          <input type="checkbox" data-auto="catch"${auto && catchOpen ? ' checked' : ''}${catchOpen ? '' : ' disabled'}> ${t('battle.foot.autoCatch')}${catchOpen ? '' : ' 🔒'}</label>
        <ol class="prefs" aria-label="${t('battle.foot.ballsAria')}">${row('ball', player.ball_prefs)}</ol>
        <span class="select auto-mode">
          <label class="sr-only" for="catch-mode">${t('battle.foot.catchModeLabel')}</label>
          <select id="catch-mode">
            <option value="new"${catchMode === 'new' ? ' selected' : ''}>${t('battle.foot.modeNew')}</option>
            <option value="all"${catchMode === 'all' ? ' selected' : ''}>${t('battle.foot.modeAll')}</option>
            <option value="chain"${catchMode === 'chain' ? ' selected' : ''}>${t('battle.foot.modeChain')}</option>
          </select>
        </span>
      </div>`);
  }

  function drawBars() {
    const me = active();
    const foe = queue[0];
    if (!foe) return; // acabou (cartão de vitória na tela): nada a desenhar
    const charge = $('battle-heal-charge'); // carga da cura automática
    if (charge) {
      charge.style.width = pct(healCharge, itemCharge(tLevel()));
      charge.classList.toggle('ready', healCharge >= itemCharge(tLevel())); // cheia: pronta para usar
    }
    const swapBar = $('battle-swap-charge'); // espera para trocar de novo: esvazia até poder
    if (swapBar) swapBar.style.width = swapWait > 0 ? pct(swapWait, swapTotal) : '0%';
    const max = myStats(me).hp;
    $('foe-hp').style.width = pct(foe.hp, foe.stats.hp);
    // fora de alcance (Fly, Dig…): o sprite some de leve
    $('battle-me-img').classList.toggle('is-away', !!awayOf(mineOf(me)));
    $('battle-body').querySelector('.foe-img')?.classList.toggle('is-away', !!awayOf(foe));
    // o PS do que está lutando muda a cada golpe: só o card dele é atualizado
    const card = $('battle-team').querySelector(`[data-hp="${me.uid}"]`);
    if (card) card.style.width = pct(hpOf(me), max);
    const text = $('battle-team').querySelector(`[data-hp-text="${me.uid}"]`);
    if (text) text.textContent = `${hpOf(me)}/${max}`;
    // só o golpe da vez enche a barra; os outros esperam vazios
    const s = cds[me.uid] || {};
    const mine = mineOf(me);
    const seq = mine.moves;
    const current = seq[(s.i ?? 0) % seq.length].name;
    for (const el of $('battle-body').querySelectorAll('[data-cd]')) {
      const now = el.dataset.cd === current;
      el.closest('li')?.classList.toggle('is-next', now);
      const full = chargeOf(mine, slotMove(mine, el.dataset.cd));
      el.style.width = now ? pct(full - (s.t ?? full), full) : '0%';
    }
  }

  // reinicia uma animação CSS no elemento
  // (tira as outras animações do sprite antes: a que sobrasse — entrada, tremor — teria
  // prioridade no CSS e a nova não tocaria)
  const replay = (el, cls) => {
    if (!el) return;
    el.classList.remove('is-new', 'shake', 'lunge-me', 'lunge-foe');
    void el.offsetWidth;
    el.classList.add(cls);
  };

  // golpe usado por `side` ('me' ou 'foe'): o atacante avança, quem apanha treme (se levou
  // dano) e o resultado flutua. Golpe sem dano: só o nome dele, sobre o atacante
  function strike(side, hit) {
    const target = side === 'me' ? 'foe' : 'me';
    replay(document.querySelector(`.${side}-img`), `lunge-${side}`);
    feedback(side, { text: `${data.moves[hit.name].display_name}!`, move: true });
    if (hit.idle || (hit.status && !hit.miss && hit.eff !== 0)) return; // status: o efeito aparece depois
    if (hit.protected || hit.failed || hit.absorbed) return; // o aviso (Protegeu-se, Falhou, substituto) vem de act
    if (!hit.miss) typeBurst(document.querySelector(`.${target}-img`), data.moves[hit.name].type);
    if (hit.damage > 0) replay(document.querySelector(`.${target}-img`), 'shake');
    feedback(target, hit);
  }

  // efeito do tipo do golpe sobre quem apanha: um anel na cor do tipo e o ícone dele
  // surgindo e sumindo (Struggle, sem tipo: só o anel neutro)
  // (posição pelo offset do sprite no cartão: não muda com as animações de avanço/tremor)
  function typeBurst(img, type) {
    if (!img) return;
    const el = document.createElement('span');
    el.className = `burst${type ? ` t-${type}` : ''}`;
    el.style.left = `${img.offsetLeft + img.offsetWidth / 2}px`;
    el.style.top = `${img.offsetTop + img.offsetHeight / 2}px`;
    el.innerHTML = `<span class="burst-ring"></span>${type ? typeBadge(type) : ''}`;
    img.parentElement.appendChild(el);
    setTimeout(() => el.remove(), 600);
  }

  // número de dano ou aviso flutuando sobre quem apanhou
  function feedback(side, hit) {
    const words = [];
    if (hit.text) words.push(hit.text);
    else if (hit.heal) words.push(`+${hit.heal}`);
    else if (hit.miss) words.push(t('battle.fx.miss'));
    else if (hit.eff === 0) words.push(t('battle.fx.noEffect'));
    else words.push(`${hit.ohko ? `${t('battle.fx.ohko')} ` : ''}-${hit.damage}${hit.hits > 1 ? ` (${hit.hits}×)` : ''}`);
    // a cor diz o tipo do acerto: crítico, forte (super eficaz), fraco (pouco eficaz) ou normal
    const hitKind = hit.damage > 0 ? (hit.crit ? ' hit-crit' : hit.eff > 1 ? ' hit-strong' : hit.eff < 1 ? ' hit-weak' : ' hit-normal') : '';
    const el = document.createElement('span');
    el.className = `float float-${side}${hit.heal ? ' float-heal' : ''}${hit.move ? ' float-move' : hit.text ? ' float-idle' : ''}${hitKind}`;
    el.textContent = words.join(' ');
    $('battle-fx').appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // troca o Pokémon que está lutando (o que sai guarda a carga do golpe dele)
  function switchTo(uid) {
    if (!queue.length || swapWait > 0) return; // a batalha acabou (cartão de vitória) / ainda esperando
    const prev = active();
    const next = player.party.find((m) => m.uid === uid);
    if (!next || next === prev || !isAlive(next)) return;
    chosen = uid;
    swapped();
    leave(prev);
    delete vols[prev.uid]; // quem sai perde estágios, confusão e o resto que é só da batalha
    calmPoison(prev);
    note(`${logName(prev)} ⇄ ${logName(next)}`);
    sound.sfx('click');
    drawMe();
    drawBars();
  }

  // liga/desliga um golpe no meio da batalha; a sequência recomeça do primeiro ligado
  function toggleMove(i) {
    if (!queue.length) return; // a batalha acabou (cartão de vitória)
    const me = active();
    if (vols[me.uid]?.transform) return; // transformado: os golpes são os copiados
    const m = me.moves[i];
    if (!m || !isUsableMove(data.moves[m.name])) return; // bloqueado: não liga nem desliga
    m.on = !isMoveOn(m);
    cds[me.uid] = {};
    save();
    sound.sfx('click');
    drawMe();
    drawBars();
  }

  // o conteúdo é redesenhado, então os eventos ficam no contêiner
  $('battle-body').addEventListener('click', (e) => {
    // clique na linha do golpe, fora do checkbox: marca/desmarca o checkbox (dispara o change)
    const mvRow = e.target.closest('.mv-toggle');
    if (mvRow && !e.target.matches('input')) return mvRow.querySelector('input').click();
    // idem na faixa da cura/captura automática, menos nas Poções/bolas, nos seletores e no
    // próprio rótulo (que já marca o checkbox sozinho)
    const autoRow = e.target.closest('.auto-row');
    if (autoRow && !e.target.closest('.pref, .auto-mode, label')) return autoRow.querySelector('[data-auto]').click();
    const c = e.target.closest('[data-catch]');
    if (c) return capture(c.dataset.catch);
    const sw = e.target.closest('[data-swap]');
    if (sw) return switchTo(sw.dataset.swap);
    const sp = e.target.closest('[data-speed]');
    if (sp && !sp.disabled) {
      player.battle_speed = Number(sp.dataset.speed);
      save();
      sound.sfx('click');
      return drawSpeed();
    }
  });
  // efeito de clique na linha do golpe e na faixa da cura/captura automática: afunda de leve.
  // Vai por animate() porque o patchHtml apagaria uma classe posta no elemento
  function pressFx(el) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ scale: 1 }, { scale: .985, offset: .4 }, { scale: 1 }], { duration: 140, easing: 'ease-out' });
  }

  // checkbox de cada golpe (sequência), da cura/captura automática e de cada Poção/bola
  $('battle-body').addEventListener('change', (e) => {
    if (e.target.matches('[data-move], [data-auto]')) pressFx(e.target.closest('.mv-toggle, .auto-row'));
    if (e.target.id === 'catch-mode') { // o que a captura automática pega: novos, todos ou a chain
      player.auto.catchMode = e.target.value;
      return prefsChanged();
    }
    if (e.target.id === 'heal-at') { // % de PS abaixo da qual a cura automática usa Poção
      player.auto.healAt = Number(e.target.value) / 100;
      return prefsChanged();
    }
    const move = e.target.closest('[data-move]');
    if (move) return toggleMove(Number(move.dataset.move));
    const auto = e.target.closest('[data-auto]');
    if (auto) {
      player.auto[auto.dataset.auto] = auto.checked;
      return prefsChanged(); // ligou a captura: começa pelos cinzas pendentes
    }
    const box = e.target.closest('[data-pref]');
    if (!box) return;
    prefsOf(box.dataset.pref)[Number(box.dataset.i)].on = box.checked;
    prefsChanged();
  });

  // arrastar e soltar dentro da mesma lista: muda a ordem de prioridade
  let dragging = null; // { kind, i }
  $('battle-body').addEventListener('dragstart', (e) => {
    const li = e.target.closest?.('.pref');
    if (!li) return;
    dragging = { kind: li.dataset.kind, i: Number(li.dataset.i) };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', li.dataset.i);
    li.classList.add('dragging');
  });
  // onde dá para soltar (outro item da mesma lista): contorno tracejado, como na tela de time
  const clearDrop = () => $('battle-body').querySelectorAll('.pref.drop-target').forEach((el) => el.classList.remove('drop-target'));
  $('battle-body').addEventListener('dragover', (e) => {
    const li = e.target.closest?.('.pref');
    if (!dragging) return;
    if (!li || li.dataset.kind !== dragging.kind || Number(li.dataset.i) === dragging.i) return clearDrop(); // fora de um alvo
    e.preventDefault();
    if (li.classList.contains('drop-target')) return;
    clearDrop();
    li.classList.add('drop-target');
  });
  $('battle-body').addEventListener('drop', (e) => {
    const li = e.target.closest?.('.pref');
    clearDrop();
    if (!li || !dragging || li.dataset.kind !== dragging.kind) return;
    e.preventDefault();
    const list = prefsOf(dragging.kind);
    const [moved] = list.splice(dragging.i, 1);
    list.splice(Number(li.dataset.i), 0, moved);
    dragging = null;
    prefsChanged();
  });
  $('battle-body').addEventListener('dragend', () => {
    dragging = null;
    clearDrop();
    drawFoot();
  });

  const prefsOf = (kind) => ({ restore: player.restore_prefs, potion: player.potion_prefs, cure: player.cure_prefs, revive: player.revive_prefs, ball: player.ball_prefs })[kind];
  // vale na hora: ligar uma bola retoma a captura dos cinzas pendentes, e mudar a cura (ou as
  // Poções) já cura quem está lutando, se ficou abaixo do limite
  function prefsChanged() {
    save();
    sound.sfx('click');
    drawFoot();
    drawGrays(null); // o ícone e o botão de captura dependem da 1ª bola habilitada
    drawChain(); // o aviso de "capture um para começar" depende do modo da captura automática
    autoCatch();
  }

  return { start, stop };
}
