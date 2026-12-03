(() => {
  'use strict';

  function browserLanguage() {
    try {
      if (navigator.language?.trim()) return navigator.language.trim();
    } catch { /* Some restricted browsers hide their language. */ }
    try {
      return navigator.languages?.[0]?.trim() || '';
    } catch { return ''; }
  }

  const locale = /^zh(?:[-_]|$)/i.test(browserLanguage()) ? 'zh-CN' : 'en';
  const t = (zh, en) => locale === 'zh-CN' ? zh : en;
  const modes = {
    skirmish: t('交火对抗', 'Skirmish'),
    precision: t('限时标靶', 'Target Sprint'),
    royale: t('吃鸡生存', 'Battle Royale')
  };
  const difficulties = {
    easy: t('新兵', 'Rookie'),
    normal: t('标准', 'Normal'),
    hard: t('精英', 'Elite'),
    expert: t('噩梦', 'Nightmare'),
    hell: t('地狱', 'Hell')
  };
  function worldFor(id) {
    const maps = window.ARENA_WORLDS;
    return maps && Object.hasOwn(maps, id) ? maps[id] : null;
  }
  function mapName(id) {
    if (id === 'all') return t('全部地图', 'All maps');
    const map = worldFor(id);
    return map ? t(map.name, map.english.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())) : t('未知地图', 'Unknown map');
  }
  function biomeName(id) {
    const map = worldFor(id);
    return map ? t(map.biome, map.englishBiome) : '';
  }
  function mapKicker(id) {
    const map = worldFor(id);
    return map ? t(map.chineseKicker, map.kicker) : '';
  }
  const modeName = id => Object.hasOwn(modes, id) ? modes[id] : (id === 'all' ? t('全部模式', 'All modes') : t('未知模式', 'Unknown mode'));
  const difficultyName = id => Object.hasOwn(difficulties, id) ? difficulties[id] : t('未知难度', 'Unknown difficulty');
  window.ArenaI18n = Object.freeze({locale, t, mapName, biomeName, mapKicker, modeName, difficultyName});

  document.documentElement.lang = locale;
  if (locale === 'zh-CN') {
    for (const el of document.querySelectorAll('[data-zh]')) {
      // Preserve icons and keyboard caps beside the translated text.
      const label = Array.from(el.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      if (label) label.textContent = el.dataset.zh;
    }
    for (const attr of ['aria-label', 'title', 'content']) {
      for (const el of document.querySelectorAll('[data-zh-' + attr + ']')) {
        el.setAttribute(attr, el.getAttribute('data-zh-' + attr));
      }
    }
  }
})();
