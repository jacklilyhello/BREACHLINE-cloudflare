(() => {
  'use strict';

  const lang = window.ArenaI18n;
  const {t} = lang;
  const number = new Intl.NumberFormat(lang.locale);
  const decimal = new Intl.NumberFormat(lang.locale,{minimumFractionDigits:2,maximumFractionDigits:2});
  const percent = new Intl.NumberFormat(lang.locale,{style:'percent',minimumFractionDigits:1,maximumFractionDigits:1});

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('aria-hidden','true');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href','#'+name);
    svg.append(use);
    return svg;
  }

  function elapsed(milliseconds) {
    const ms = Math.max(0,Math.round(milliseconds));
    const seconds = String(Math.floor(ms / 1000) % 60).padStart(2,'0');
    return Math.floor(ms / 60000)+':'+seconds+'.'+String(ms % 1000).padStart(3,'0');
  }

  function filter(kind, id, value, onChange) {
    const map = kind==='map';
    const values = map ? ['depot','rainforest','desert','island','snow'] : ['skirmish','precision','royale'];
    const wrap = el('label','record-filter');
    wrap.htmlFor = id;
    wrap.append(el('span',null,map ? t('地图','Map') : t('模式','Mode')));
    const select = el('select');
    select.id = id;
    for (const key of ['all',...values]) {
      const name = key==='all' ? (map ? t('全部地图','All maps') : t('全部模式','All modes'))
        : (map ? lang.mapName(key) : lang.modeName(key));
      const opt = el('option',null,name);
      opt.value = key;
      select.append(opt);
    }
    select.value = value;
    select.addEventListener('change',()=>onChange(select.value));
    wrap.append(select);
    return wrap;
  }

  window.ArenaRecordUI = {
    el, icon, elapsed, filter, count:number.format, decimal:decimal.format, rate:percent.format
  };
})();
