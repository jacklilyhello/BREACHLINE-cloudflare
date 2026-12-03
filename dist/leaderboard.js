(() => {
  'use strict';

  const {t,locale,mapName,modeName} = window.ArenaI18n;
  const {el,icon,filter,count,decimal,rate,elapsed} = window.ArenaRecordUI;
  const modes = {
    skirmish: {
      title:modeName('skirmish'), icon:'battle', metric:t('战损比','K/D'),
      rule:t('累计击败数除以累计死亡数。零死亡按 1 计算，战损比相同时优先总击败数。',
        'Total eliminations divided by deaths, with zero deaths counted as one. More eliminations break a tie.'),
      empty:t('在所选地图范围内完成一局交火对抗即可上榜。','Finish a skirmish on a selected map to rank.'),
      columns:[[t('战损比','K/D'),r => decimal(r.kd)], [t('击败','Elims'),r => count(r.kills)], [t('死亡','Deaths'),r => count(r.deaths)]]
    },
    precision: {
      title:modeName('precision'), icon:'target', metric:t('最快用时','Best time'),
      rule:t('以击败 10 个标靶的个人最快用时排名。用时越短，排名越高。',
        'Your fastest ten-target finish sets your rank. Shorter times rank higher.'),
      empty:t('在所选地图范围内完成一次十靶挑战即可上榜。','Finish a ten-target run on a selected map to rank.'),
      columns:[[t('最快用时','Best time'),r => elapsed(r.bestMs)], [t('完赛次数','Finishes'),r => count(r.matches)]]
    },
    royale: {
      title:modeName('royale'), icon:'survivor', metric:t('综合分','Rating'),
      rule:t('综合分 = 累计击败数 + 100 × 吃鸡率。吃鸡率按胜场数除以已结算局数计算。',
        'Rating = total eliminations + 100 × win rate. Win rate uses all completed battle royale matches in this selection.'),
      empty:t('在所选地图范围内完成一局吃鸡生存即可上榜。','Finish a battle royale match on a selected map to rank.'),
      columns:[[t('综合分','Rating'),r => decimal(r.rating)], [t('击败','Elims'),r => count(r.kills)], [t('吃鸡率','Win rate'),r => rate(r.winRate)]]
    }
  };
  const cache = new Map();
  let mode = 'skirmish', map = 'all', root = null, generation = 0;

  function nickname(profile) {
    if (profile.isDefault && /^干员-[0-9A-F]{6}$/.test(profile.nickname)) {
      return t('干员','Operator')+'-'+profile.nickname.slice(-6);
    }
    return profile.nickname;
  }

  function mapDetail(row) {
    if (mode==='precision' && row.map) return t('最佳地图','Best map')+' · '+mapName(row.map);
    const played = row.maps?.length ? row.maps : row.map ? [row.map] : [];
    return played.map(mapName).join(' / ');
  }

  const localTime = new Intl.DateTimeFormat(locale,{
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'
  });

  const timeZone = localTime.resolvedOptions().timeZone;

  function timeLabel() {
    return mode === 'precision' ? t('首次达成','First achieved') : t('更新于','Updated');
  }

  function timestamp(row) {
    if (!Number.isSafeInteger(row.achievedAt)) return el('span',null,'—');
    const date = new Date(row.achievedAt);
    const time = el('time',null,localTime.format(date));
    time.dateTime = date.toISOString();
    time.title = time.textContent+' · '+timeZone;
    return time;
  }

  function updateModeControls() {
    root.querySelectorAll('[data-rank-mode]').forEach(button => {
      button.setAttribute('aria-pressed',String(button.dataset.rankMode === mode));
    });
    root.querySelector('.lb-rule').textContent = modes[mode].rule;
  }

  function show(target, selectedMode, selectedMap) {
    root = target;
    if (Object.hasOwn(modes,selectedMode)) mode = selectedMode;
    if (selectedMap==='all' || Object.hasOwn(window.ARENA_WORLDS,selectedMap)) map=selectedMap;
    const tabs = el('div','lb-tabs');
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label',t('排行榜模式','Leaderboard mode'));
    for (const [key,config] of Object.entries(modes)) {
      const button = el('button','lb-tab');
      button.type = 'button';
      button.dataset.rankMode = key;
      button.append(icon(config.icon),el('strong',null,config.title));
      button.addEventListener('click',() => {
        if (key !== mode) { mode = key; refresh(); }
      });
      tabs.append(button);
    }
    const rules = el('p','lb-rule');
    const filters = el('div','lb-tools');
    filters.append(rules,filter('map','rank-map',map,value=>{map=value;refresh();}));
    const me = el('div','lb-me');
    const list = el('section','lb-panel panel');
    const head = el('div','lb-heading');
    const title = el('h2',null,t('前 50 名','Top 50'));
    const reload = el('button','lb-reload',t('刷新','Refresh'));
    reload.type = 'button';
    reload.addEventListener('click',refresh);
    const status = el('span','lb-network');
    status.setAttribute('role','status');
    head.append(icon('trophy'),title,status,reload);
    list.append(head,el('div','lb-entries'));
    root.replaceChildren(tabs,filters,me,list);
    refresh();
  }

  function hide() {
    root = null;
    generation++;
  }

  function drawMe(row) {
    const place = root.querySelector('.lb-me');
    place.replaceChildren();
    const primary = el('div','lb-personal-rank');
    primary.append(el('small',null,t('我的排名','My rank')),el('strong',null,row ? '#'+count(row.rank) : '—'));
    const info = el('div','lb-personal-info');
    const name = el('strong',null,row ? nickname(row) : t('尚未上榜','Unranked'));
    info.append(name,el('span',null,row ? modes[mode].metric+'　'+modes[mode].columns[0][1](row) : modes[mode].empty));
    const detail = row && mapDetail(row);
    if (detail) info.append(el('span','lb-maps',detail));
    place.append(primary,info);
    if (row) {
      const stamp = el('div','lb-personal-stamp');
      stamp.append(el('small',null,timeLabel()),timestamp(row));
      place.append(stamp);
    }
  }

  function drawRows(rows) {
    const contents = root.querySelector('.lb-entries');
    if (!rows.length) {
      const empty = el('div','lb-empty');
      empty.append(icon('trophy'),el('h3',null,t('暂无上榜成绩','No ranked results yet')),el('p',null,modes[mode].empty));
      contents.replaceChildren(empty);
      return;
    }
    const table = el('table','lb-table lb-table-'+mode);
    const caption = el('caption','lb-visually-hidden',modes[mode].title+t('排行榜',' leaderboard'));
    const tr = el('tr');
    const columns = modes[mode].columns;
    for (const name of [t('名次','Rank'),t('玩家','Player'),...columns.map(([label])=>label)]) {
      const th = el('th',null,name);
      th.scope = 'col';
      tr.append(th);
    }
    const stampHeading = el('th','lb-stamp-heading',timeLabel());
    stampHeading.scope = 'col';
    tr.append(stampHeading);
    const thead = el('thead'), tbody = el('tbody');
    thead.append(tr);
    for (const row of rows) {
      const line = el('tr', row.isMe ? 'lb-own-row' : null);
      const medal = el('span','lb-position',count(row.rank));
      if (row.rank <= 3) medal.dataset.medal = String(row.rank);
      const place = el('td');
      place.append(medal);
      const name = el('td','lb-name');
      name.append(el('span',null,nickname(row)));
      if (row.isMe) name.append(el('small','lb-self',t('我','Me')));
      const detail = mapDetail(row);
      if (detail) name.append(el('small','lb-maps',detail));
      line.append(place,name);
      columns.forEach(([,format],index)=>line.append(el('td',index===0?'lb-primary-score':'lb-score',format(row))));
      const stamp = el('td','lb-stamp-cell');
      const mobileLabel = el('span','lb-stamp-label',timeLabel());
      mobileLabel.setAttribute('aria-hidden','true');
      stamp.append(mobileLabel,timestamp(row));
      line.append(stamp);
      tbody.append(line);
    }
    table.append(caption,thead,tbody);
    contents.replaceChildren(table);
  }

  async function refresh() {
    if (!root) return;
    const ticket = ++generation;
    const cacheKey = mode+':'+map;
    const cached = cache.get(cacheKey);
    updateModeControls();
    const area = root.querySelector('.lb-entries');
    const me = root.querySelector('.lb-me');
    const network = root.querySelector('.lb-network');
    const reload = root.querySelector('.lb-reload');
    me.hidden = !cached?.rows.length && !cached?.me;
    if (cached) { drawMe(cached.me); drawRows(cached.rows); }
    else area.replaceChildren(el('p','lb-placeholder',t('正在读取榜单…','Loading leaderboard…')));
    network.textContent = cached ? t('正在刷新…','Refreshing…') : '';
    reload.disabled = true;
    try {
      const result = await window.ArenaRecords.leaderboard(mode,map);
      if (!root || ticket !== generation) return;
      cache.set(cacheKey,result);
      me.hidden = !result.rows.length && !result.me;
      drawMe(result.me);
      drawRows(result.rows);
      network.textContent = '';
    } catch {
      if (!root || ticket !== generation) return;
      if (!cached) area.replaceChildren(el('p','lb-placeholder',t('暂时无法读取排行榜，请检查网络后重试。','The leaderboard is unavailable. Check your connection and try again.')));
      network.textContent = cached ? t('显示上次读取的成绩','Showing cached results') : t('连接中断','Offline');
    } finally {
      if (root && ticket===generation) reload.disabled = false;
    }
  }

  function mountProfile(target) {
    const form = el('form','lb-profile');
    const label = el('label',null,t('排行榜昵称','Leaderboard nickname'));
    label.htmlFor = 'arena-ranking-nickname';
    const input = el('input','lb-nickname');
    input.id = label.htmlFor;
    input.type = 'text';
    input.autocomplete = 'off';
    input.maxLength = 32;
    input.spellcheck = false;
    input.setAttribute('aria-describedby','arena-nickname-help');
    const save = el('button','lb-profile-save',t('保存昵称','Save name'));
    save.type = 'submit';
    const field = el('div','lb-profile-field');
    field.append(input,save);
    const help = el('small','lb-profile-help',t('2–16 个字符，保存后显示在公开排行榜。','2–16 characters. Your saved name appears on public leaderboards.'));
    help.id = 'arena-nickname-help';
    const status = el('p','lb-profile-status',t('正在读取昵称…','Loading nickname…'));
    status.setAttribute('role','status');
    form.append(label,field,help,status);
    target.replaceChildren(form);
    let editing = false, saving = false, loadedProfile=null;
    input.addEventListener('input',() => { editing = true; status.textContent = ''; input.removeAttribute('aria-invalid'); });
    window.ArenaRecords.profile().then(result => {
      if (!form.isConnected || editing || saving) return;
      loadedProfile=result;
      input.value=nickname(result);
      status.textContent = '';
    }).catch(() => {
      if (form.isConnected && !editing && !saving) status.textContent = t('暂时无法读取昵称，恢复连接后可保存。','Nickname unavailable. Reconnect to save.');
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (saving) return;
      const name = input.value.normalize('NFKC').trim();
      if (Array.from(name).length<2 || Array.from(name).length>16 || !/^[\p{L}\p{M}\p{N} _-]+$/u.test(name)) {
        status.textContent = t('请输入 2–16 个字，可用文字、数字、空格、下划线和连字符。','Use 2–16 characters: letters, numbers, spaces, underscores or hyphens.');
        input.setAttribute('aria-invalid','true');
        input.focus();
        return;
      }
      if (loadedProfile && !editing && name===nickname(loadedProfile)) {
        status.textContent=t('昵称已保存。','Nickname saved.');
        return;
      }
      editing = true;
      saving = true;
      input.disabled = save.disabled = true;
      status.textContent = t('正在保存…','Saving…');
      try {
        const result = await window.ArenaRecords.rename(name);
        cache.clear();
        refresh();
        if (form.isConnected) {
          loadedProfile=result;
          editing=false;
          input.value=nickname(result);
          status.textContent = t('昵称已保存。','Nickname saved.');
          input.removeAttribute('aria-invalid');
        }
      } catch (error) {
        status.textContent = error.message === 'invalid_nickname' ? t('昵称格式有误，请修改后保存。','Check the nickname format and try again.') : t('保存失败，请检查网络后重试。','Could not save. Check your connection and try again.');
      } finally {
        saving = false;
        input.disabled = save.disabled = false;
      }
    });
  }

  window.addEventListener('arena-records-changed', event => { if (event.detail?.status==='synced') refresh(); });
  window.addEventListener('online',refresh);
  window.ArenaLeaderboard = {show,hide,mountProfile};
})();
