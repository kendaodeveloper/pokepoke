// --- arrastar e soltar no celular: tocar para pegar, tocar no destino para soltar -----------
// No toque o arrastar nativo (draggable) não funciona. Aqui um toque "pega" o elemento
// arrastável e o toque seguinte, num destino válido, solta: os eventos de arrastar
// (dragstart/dragover/drop/dragend) são disparados nele, então as regras de cada tela valem
// igual às do mouse. Só vale para toque; com mouse nada muda.
// - Quem tem seleção (aria-pressed, como os Pokémon do time): o 1º toque seleciona, como antes;
//   tocar de novo no selecionado pega.
// - Tocar de novo no que está na mão, ou fora de um destino, larga. Botões, seletores e campos
//   seguem funcionando com algo na mão (dá para rolar a faixa do PC até o destino).
(() => {
  let touch = false; // o último toque veio do dedo?
  let held = null; // { el, dt } o que está na mão
  document.addEventListener('pointerdown', (e) => { touch = e.pointerType === 'touch'; }, true);

  const fire = (el, type, dt) => {
    const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
    el.dispatchEvent(ev);
    return ev.defaultPrevented; // no dragover, quem é destino válido chama preventDefault
  };
  const release = () => {
    if (!held) return;
    held.el.classList.remove('held');
    if (held.el.isConnected) fire(held.el, 'dragend', held.dt);
    held = null;
  };
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };

  document.addEventListener('click', (e) => {
    if (!touch) return;
    const el = e.target;
    // redesenhado ou escondido (outra tela): o que estava na mão some
    if (held && (!held.el.isConnected || !held.el.offsetParent)) release();
    if (held) {
      if (held.el.contains(el)) return void (release(), stop(e));
      if (el.closest('button:not([draggable]), select, input, label, a')) return; // segue com ele na mão
      if (fire(el, 'dragover', held.dt)) {
        fire(el, 'drop', held.dt);
        release();
        return void stop(e);
      }
      release(); // fora de um destino: larga, e o toque segue normal
      return;
    }
    const src = el.closest('[draggable="true"]');
    if (!src || el.closest('input, select, label')) return;
    if (src.hasAttribute('aria-pressed') && src.getAttribute('aria-pressed') !== 'true') return; // 1º toque só seleciona
    const dt = new DataTransfer();
    fire(src, 'dragstart', dt);
    src.classList.add('held');
    held = { el: src, dt };
    stop(e);
  }, true);
})();
