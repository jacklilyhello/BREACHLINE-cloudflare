(() => {
  'use strict';

  const {t,locale,mapName,modeName,difficultyName} = window.ArenaI18n;
  const {el,icon,filter,count,decimal,rate,elapsed} = window.ArenaRecordUI;
  const date = new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const icons = {skirmish:'battle',precision:'target',royale:'survivor'};
  let root=null, map='all', mode='all', generation=0, allView=null;

  function dashboard(view) {
    const totals=view.stats;
    const board=el('dl','history-stats');
    board.setAttribute('aria-label',t('个人数据看板','Player statistics'));
    function tile(key,label,value,detail,title) {
      const cell=el('div','history-tile');
      cell.dataset.stat=key;
      cell.append(el('dt',null,label),el('dd','history-value',value));
      if (detail) cell.append(el('dd','history-detail',detail));
      if (title) cell.title=title;
      board.append(cell);
    }
    const value=n=>Number.isFinite(n) ? count(n) : '—';
    const wins=totals?.wins;
    tile('rounds',t('对局数','Matches'),count(view.total),wins==null ? null :
      t('胜局 ','Wins ')+count(wins)+(view.total ? ' · '+rate(wins/view.total) : ''));
    tile('kills',t('累计击败','Eliminations'),value(totals?.kills),
      t('死亡 ','Deaths ')+value(totals?.deaths));
    tile('kd',t('战损比','K/D ratio'),totals && view.total ? decimal(totals.kills/Math.max(1,totals.deaths)) : '—',
      t('击败 / 死亡','Elims / deaths'),t('零死亡按 1 计算','Zero deaths count as one.'));
    const trackedShots=totals?.shotRounds>0;
    tile('accuracy',t('命中率','Accuracy'),trackedShots && totals.shots ? rate(totals.hits/totals.shots) : '—',
      trackedShots ? count(totals.hits)+' / '+count(totals.shots)+t(' 次攻击',' attacks') : t('命中 / 攻击次数','Hits / attacks'));
    const trackedKills=totals?.trackedRounds>0;
    tile('headshots',t('爆头率','Headshot rate'),trackedKills && totals.gunKills ? rate(totals.headshotKills/totals.gunKills) : '—',
      trackedKills ? count(totals.headshotKills)+' / '+count(totals.gunKills)+t(' 次枪械击败',' gun elims') : t('爆头击败 / 枪械击败','Headshot / gun elims'),
      t('按记录了部位数据的对局计算','Includes only matches with hit-location data.'));
    tile('best',t('单局最高得分','Best score'),view.total ? count(view.bestScore) : '—',
      t('最佳命中率 ','Best accuracy ')+(view.total ? rate(view.bestAccuracy/100) : '—'));
    return board;
  }

  function rows(view) {
    const list=el('ul','records-list');
    for (const row of view.records) {
      const li=el('li');
      li.dataset.map=row.map; li.dataset.mode=row.mode;
      const title=el('span','record-row-title',modeName(row.mode));
      title.append(el('small',null,mapName(row.map)+' · '+difficultyName(row.difficulty)));
      const time=el('time','record-time',date.format(row.date));
      time.dateTime=new Date(row.date).toISOString();
      let result=count(row.score)+' : '+count(row.enemyScore);
      if (row.mode==='royale') result=t('第 '+count(row.placement)+' 名','#'+count(row.placement));
      if (row.mode==='precision') result=row.rulesVersion>=3 && row.durationMs>0 ? elapsed(row.durationMs)
        : count(row.score)+t(' 分（旧版）',' pts (legacy)');
      li.append(icon(icons[row.mode]),title,time,el('strong',null,result));
      list.append(li);
    }
    return list;
  }

  function draw(view) {
    if (!root) return;
    const result=root.querySelector('.history-results');
    const panel=el('article','panel');
    const heading=el('div','panel-title');
    heading.append(icon('chart'),el('h2',null,t('近期对局','Recent matches')));
    if (view.total) heading.append(el('small',null,count(view.records.length)+' / '+count(view.total)));
    panel.append(heading);
    if (view.records.length) panel.append(rows(view));
    else {
      const empty=el('div','empty-state');
      const filtered=map!=='all'||mode!=='all';
      const title=view.status==='offline' ? t('没有可显示的本地记录','No local matches to show')
        : filtered ? t('此筛选下暂无对局','No matches for these filters') : t('还没有对局记录','No matches yet');
      empty.append(icon('chart'),el('h3',null,title));
      if (filtered) {
        const reset=el('button','secondary',t('清除筛选','Clear filters'));
        reset.type='button';
        reset.addEventListener('click',()=>{map='all';mode='all';show(root);});
        empty.append(reset);
      } else if (view.status!=='offline') {
        const lobby=el('button','secondary',t('前往作战大厅','Go to lobby'));
        lobby.type='button';
        lobby.dataset.page='home';
        empty.append(lobby);
      }
      panel.append(empty);
    }
    const nodes=[dashboard(view)];
    if (view.stats?.trackedRounds<view.total) {
      nodes.push(el('p','history-note',t('爆头率仅统计包含命中部位的对局。','Headshot rate uses only matches with hit-location data.')));
    }
    nodes.push(panel);
    if (view.status==='offline') {
      const note=el('p','record-state');
      note.append(view.partial ? t('当前筛选仅显示本机可用的部分战绩。','Only locally available matches are included in these filtered statistics.')
        : t('当前显示本机保存的战绩。','Showing records saved on this device.'));
      const retry=el('button','records-retry',t('重新同步','Sync again'));
      retry.type='button'; retry.dataset.action='sync';
      note.append(' ',retry);
      nodes.push(note);
    }
    result.replaceChildren(...nodes);
    result.removeAttribute('aria-busy');
  }

  async function refresh() {
    if (!root) return;
    const ticket=++generation;
    if (map==='all' && mode==='all' && allView && allView.status!=='loading') {
      draw(allView);
      return;
    }
    const results=root.querySelector('.history-results');
    results.setAttribute('aria-busy','true');
    results.replaceChildren(el('p','lb-placeholder',t('正在读取战绩…','Loading match records…')));
    try {
      const data=await window.ArenaRecords.history(map,mode);
      if (root && ticket===generation) draw(data);
    } catch {
      if (root && ticket===generation) {
        results.removeAttribute('aria-busy');
        const retry=el('button','records-retry',t('重试','Retry'));
        retry.type='button';
        retry.addEventListener('click',refresh);
        results.replaceChildren(el('p','record-state',t('暂时无法读取战绩。','Match records are unavailable.')),retry);
      }
    }
  }

  function show(target) {
    root=target;
    const bar=el('div','history-filters');
    bar.append(filter('map','history-map',map,value=>{map=value;refresh();}),
      filter('mode','history-mode',mode,value=>{mode=value;refresh();}));
    root.replaceChildren(bar,el('div','history-results'));
    refresh();
  }

  function change(view) {
    if (view===allView || !view || view.status==='loading') return;
    allView=view;
    if (root) refresh();
  }

  function hide() {
    root=null;
    generation++;
  }

  window.ArenaHistory={show,hide,change};
})();
