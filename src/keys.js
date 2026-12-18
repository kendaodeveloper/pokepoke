// --- atalhos de teclado ------------------------------------------------------------------
// Só aperta os botões que já existem na tela (o mesmo que clicar), então as regras de cada um
// (desabilitado, bloqueado…) continuam valendo. Nada acontece digitando num campo nem com
// Ctrl/Cmd/Alt. "?" abre a lista (KEYS_HELP, também na tela Sobre).
//   1–6        menu: Mapa, Time, Mochila, Pokédex, Treinador, Sobre
//   Esc        fecha o painel do lugar / o detalhe da Pokédex; senão, volta ao mapa
//   painel     C Curar · S Loja · P Presente · T Troca · B Batalhar · G Ginásio · L Liga
//   batalha    Espaço/Enter pula a apresentação ou captura · Q W E R ligam os golpes 1–4 ·
//              Shift+1–6 troca quem luta · A cura e K captura automáticas · + / − velocidade
//   mochila    ↑ ↓ item · ← → bolso · Shift+1–6 usa/segura no Pokémon do time
//   time       ← → escolhe o Pokémon anterior/próximo
//   loja       ← → Comprar/Vender
const KEYS_HELP = [
  ['1–6', 'keys.menu'], ['Esc', 'keys.esc'], ['?', 'keys.help'],
  ['C S P T B', 'keys.area'], ['G · L', 'keys.leaders'],
  ['Espaço', 'keys.space'], ['Q W E R', 'keys.moves'], ['Shift + 1–6', 'keys.party'],
  ['A · K', 'keys.auto'], ['+ −', 'keys.speed'], ['↑ ↓ ← →', 'keys.arrows'],
];

(() => {
  const $ = (id) => document.getElementById(id);
  const shown = (el) => !!el && !el.hidden && el.offsetParent !== null;
  const press = (el) => {
    if (!el || el.disabled || !shown(el)) return false;
    el.click();
    return true;
  };
  const view = () => [...document.querySelectorAll('.view, #view-map')].find(shown)?.id?.replace('view-', '') ?? null;
  // o próximo/anterior de uma lista de botões (o marcado por `on`), sem dar a volta
  const step = (list, on, d) => {
    const i = list.findIndex(on);
    return press(list[Math.max(0, Math.min(list.length - 1, (i < 0 ? (d > 0 ? -1 : list.length) : i) + d))]);
  };
  const AREA = { c: 'area-heal', s: 'area-shop', p: 'area-gift', t: 'area-trade', b: 'area-fight', l: 'area-gym' };

  function help() {
    let dlg = $('keys-help');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'keys-help';
      dlg.className = 'keys-help';
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // clique fora fecha
      document.body.append(dlg);
    }
    dlg.innerHTML = `<strong class="view-title">${t('keys.title')}</strong>
      <dl>${KEYS_HELP.map(([k, d]) => `<dt><kbd>${k === 'Espaço' ? t('keys.spaceKey') : k}</kbd></dt><dd>${t(d)}</dd>`).join('')}</dl>
      <button type="button" class="btn btn-ghost" onclick="this.closest('dialog').close()">${t('app.close')}</button>`;
    dlg.showModal();
  }

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    // campos de texto ficam com as teclas; a barra de volume, só com as setas (e Home/End/PgUp/PgDn)
    if (e.target.closest?.('input:not([type="checkbox"]):not([type="range"]), select, textarea') || $('keys-help')?.open) return;
    if (e.target.type === 'range' && /^(Arrow|Home$|End$|Page)/.test(e.key)) return;
    if (!shown($('step-map'))) return; // telas de começo: só o Enter do apelido (app.js)
    const key = e.key.toLowerCase();
    const digit = /^Digit([1-6])$/.exec(e.code)?.[1];
    const done = () => e.preventDefault();
    if (e.key === '?') return void (help(), done());

    // painel do lugar aberto (no mapa): os botões dele
    if (shown($('area'))) {
      if (AREA[key] && press($(AREA[key]))) return done();
      if (key === 'g' && press(document.querySelector('#area .leader-fight'))) return done();
      return; // Esc: o app.js fecha o painel
    }
    if (e.key === 'Escape') {
      if (press(document.querySelector('#view-dex.has-detail .dex-close'))) return done();
      if (view() !== 'map' && press(document.querySelector('.side-btn[data-view="map"]'))) return done();
      return;
    }
    // menu: 1–6 (sem Shift)
    if (digit && !e.shiftKey) {
      if (press(document.querySelectorAll('.side-btn')[digit - 1])) done();
      return;
    }

    const v = view();
    if (v === 'battle') {
      if (e.key === ' ' || e.key === 'Enter') {
        if (press($('battle-intro')) || press(document.querySelector('[data-catch]'))) done();
        return;
      }
      const move = 'qwer'.indexOf(key);
      if (move >= 0 && key.length === 1) return void (press(document.querySelector(`[data-move="${move}"]`)) && done());
      if (digit && e.shiftKey) return void (press(document.querySelectorAll('#battle-team button.team-card')[digit - 1]) && done());
      if (key === 'a') return void (press(document.querySelector('[data-auto="heal"]')) && done());
      if (key === 'k') return void (press(document.querySelector('[data-auto="catch"]')) && done());
      if (e.key === '+' || e.key === '=' || e.key === '-') {
        const speeds = [...document.querySelectorAll('[data-speed]')];
        if (step(speeds, (b) => b.getAttribute('aria-pressed') === 'true', e.key === '-' ? -1 : 1)) done();
      }
      return;
    }
    if (v === 'bag') {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (step([...document.querySelectorAll('#bag-list .bag-item')], (b) => b.getAttribute('aria-pressed') === 'true', e.key === 'ArrowDown' ? 1 : -1)) done();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (step([...document.querySelectorAll('#bag-pockets [data-pocket]')], (b) => b.getAttribute('aria-selected') === 'true', e.key === 'ArrowRight' ? 1 : -1)) done();
        return;
      }
      if (digit && e.shiftKey && press(document.querySelector(`.bag-mon-use[data-use="${digit - 1}"]`))) done();
      return;
    }
    if (v === 'team' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (step([...document.querySelectorAll('#view-team .slot[data-i]')], (b) => b.getAttribute('aria-pressed') === 'true', e.key === 'ArrowRight' ? 1 : -1)) done();
      return;
    }
    if (v === 'shop' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (step([...document.querySelectorAll('#view-shop [data-tab]')], (b) => b.getAttribute('aria-selected') === 'true', e.key === 'ArrowRight' ? 1 : -1)) done();
    }
  });
})();
