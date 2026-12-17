// --- idioma: português (pt) ou inglês (en) ---------------------------------------------
// Carregado antes de tudo. Os textos da interface ficam em I18N[idioma][chave] (os arquivos
// i18n-*.js completam o dicionário); t('chave', { n: 3 }) devolve o texto no idioma atual, com
// {n} trocado pelo valor. Os dados do jogo (Pokémon, golpes, itens…) vêm em inglês e, em pt,
// recebem a tradução de data/pt_br.json (applyPtBr, no app.js).
// O idioma escolhido fica no navegador; na 1ª visita, o do navegador (pt para quem usa português).

const LANG_KEY = 'pokepoke.lang';
const LANGS = ['pt', 'en'];
const LANG = (() => {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch {}
  return (navigator.language || '').toLowerCase().startsWith('pt') ? 'pt' : 'en';
})();
document.documentElement.lang = LANG === 'pt' ? 'pt-BR' : 'en';
// depois de trocar o idioma, a tela volta aparecendo aos poucos (ver setLang)
try {
  if (sessionStorage.getItem(LANG_KEY)) {
    sessionStorage.removeItem(LANG_KEY);
    document.documentElement.classList.add('lang-in');
  }
} catch {}

const I18N = { pt: {}, en: {} };

// texto da chave no idioma atual (cai no português e, por fim, na própria chave)
function t(key, vars = {}) {
  const text = I18N[LANG][key] ?? I18N.pt[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}
// plural simples: t(n === 1 ? um : vários)
const tn = (n, one, many, vars = {}) => t(n === 1 ? one : many, { n, ...vars });

// troca o idioma (guarda e recarrega a página já no novo): a tela some antes e reaparece depois
function setLang(lang) {
  try { localStorage.setItem(LANG_KEY, lang); sessionStorage.setItem(LANG_KEY, '1'); } catch {}
  document.documentElement.classList.add('lang-out');
  setTimeout(() => location.reload(), 220);
}

// textos fixos do HTML: data-i18n (conteúdo), data-i18n-title, data-i18n-aria (aria-label),
// data-i18n-alt, data-i18n-placeholder e data-i18n-html (conteúdo com marcação, como <strong>)
function applyStaticI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  root.querySelectorAll('[data-i18n-alt]').forEach((el) => { el.alt = t(el.dataset.i18nAlt); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
}

Object.assign(I18N.pt, {
  'lang.switch': 'Idioma: português (clique para English)',
});
Object.assign(I18N.en, {
  'lang.switch': 'Language: English (click for português)',
});
