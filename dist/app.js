(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const icon = name => '<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
  const {t, mapName, modeName, biomeName, mapKicker, difficultyName} = window.ArenaI18n;
  const brand = t('裂线行动 BREACHLINE','BREACHLINE');
  const sections = {
    home:t('作战大厅','Lobby'), records:t('战绩记录','Match history'),
    leaderboard:t('排行榜','Leaderboards'), guide:t('操作指南','Controls')
  };
  const modes = ['skirmish','precision','royale'];
  const difficulties = ['easy','normal','hard','expert','hell'];
  const colors = {
    squad:t('多色编队','Mixed squad'), classic:t('经典配色','Classic'),
    cyan:t('青蓝','Cyan'), violet:t('紫罗兰','Violet')
  };
  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem('breachline.'+key)) ?? fallback; }
    catch { return fallback; }
  };
  const write = (key,value) => {
    try { localStorage.setItem('breachline.'+key,JSON.stringify(value)); } catch { /* Storage may be disabled. */ }
  };
  const worlds = window.ARENA_WORLDS;
  const briefings = {
    skirmish: [t('5 分钟内先得 16 分获胜，时间耗尽时比分领先者获胜。备用弹匣无限，每次复活配发一枚手雷。',
      'Score 16 first, or lead when the five-minute clock expires. Spare magazines are unlimited. Each life starts with one grenade.'),'05:00',t('16 分制','First to 16')],
    precision: [t('淘汰第 10 个标靶即停止计时，用时越短，排名越高。配发无限备用弹匣和一枚手雷。',
      'Eliminate 10 targets as fast as you can. You start with unlimited spare magazines and one grenade.'),t('正计时','Stopwatch'),t('10 个标靶','10 targets')],
    royale: [t('带齐装备从随机位置开局。安全区逐渐缩小，最后生还者获胜。每淘汰一个对手，三种枪各补一匣，手雷补一枚。',
      'Start fully equipped at a random location. Survive the shrinking zone. Each elimination earns one spare magazine per gun and one grenade.'),'02:30',t('单命生存','One life')]
  };
  const saved = read('settings', {}) || {};
  const config = {
    map:Object.hasOwn(worlds,saved.map) ? saved.map : 'depot',
    mode:modes.includes(saved.mode) ? saved.mode : 'skirmish',
    difficulty:difficulties.includes(saved.difficulty) ? saved.difficulty : 'normal',
    sensitivity:Math.max(.3,Math.min(2,Number(saved.sensitivity)||1)),
    sound:saved.sound !== false,
    botColor:Object.hasOwn(colors,saved.botColor) ? saved.botColor : 'squad',
    victoryAnimation:saved.victoryAnimation !== false
  };
  const onOff = enabled => enabled ? t('开启','On') : t('关闭','Off');
  const currentWorld = () => worlds[config.map];
  const matchDescription = () => [mapName(config.map), modeName(config.mode), difficultyName(config.difficulty)].join(' · ');
  let recordsView = {pending:0, status:'loading'};
  let resultGeneration = 0;
  let game = null, hud = null, modalType = '', phase = 'home';
  const dialog = $('#dialog');
  const controlLists = {
    desktop:[
      [t('移动','Move'),t('W / A / S / D 或方向键','W / A / S / D or arrow keys')],
      [t('瞄准','Look'),t('移动鼠标，或按住右键拖动','Move the mouse or drag with right click')],
      [t('使用当前装备','Use equipment'),t('鼠标左键','Left click')],
      [t('切换武器','Switch weapon'),t('1 步枪 · 2 狙击枪 · 3 手枪 · 4 手雷 · 5 刀','1 Rifle · 2 Sniper · 3 Pistol · 4 Grenade · 5 Knife')],
      [t('开关瞄准镜','Toggle scope'),t('装备狙击枪时点鼠标右键','Right click with the sniper rifle')],
      [t('吃鸡模式回血','Heal in Battle Royale'),t('6 选择急救包，再按左键使用','Press 6 for a medkit, then left click')],
      [t('换弹 / 跳跃','Reload / Jump'),t('R / 空格','R / Space')],
      [t('加速移动','Sprint'),t('Shift + 移动键','Shift + movement')],
      [t('暂停','Pause'),'Esc']
    ],
    touch:[
      [t('移动','Move'),t('拖动左摇杆，推到外圈冲刺','Drag the left stick. Push to its rim to sprint.')],
      [t('瞄准','Look'),t('滑动屏幕右侧','Swipe the right side')],
      [t('使用当前装备','Use equipment'),t('轻点使用；按住开火键拖动可同时瞄准','Tap to use. Hold and drag Fire to shoot while aiming.')],
      [t('切换武器','Switch weapon'),t('点按对应装备格','Tap an equipment slot')],
      [t('开关瞄准镜','Toggle scope'),t('选择第 2 格狙击枪，再点开镜键','Choose slot 2, then tap Scope')],
      [t('吃鸡模式回血','Heal in Battle Royale'),t('点选第 6 格，再按使用键','Choose slot 6, then tap Use')],
      [t('换弹与跳跃','Reload and jump'),t('点按右侧的操作键','Tap the buttons on the right')],
      [t('暂停','Pause'),t('点按右上角暂停键','Tap Pause in the upper right')]
    ]
  };
  for (const world of Object.values(worlds)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-choice';
    button.dataset.map = world.id;
    const preview = document.createElement('img');
    preview.src = world.cover;
    preview.alt = '';
    const label = document.createElement('strong');
    label.textContent = mapName(world.id);
    button.append(preview,label);
    $('#map-picker').append(button);
  }
  for (const [device,items] of Object.entries(controlLists)) {
    $('#'+device+'-controls').innerHTML = items.map(([action,key])=>'<div><dt>'+action+'</dt><dd>'+key+'</dd></div>').join('');
  }
  function syncConfig() {
    all('.config [data-mode],.config [data-difficulty],#map-picker [data-map]').forEach(btn=>{
      const key = ['mode','difficulty','map'].find(key=>key in btn.dataset);
      const picked = btn.dataset[key] === config[key];
      btn.classList.toggle('selected',picked);
      btn.setAttribute('aria-pressed',String(picked));
    });
    const world = currentWorld();
    $('.hero').setAttribute('aria-label',[mapName(world.id),biomeName(world.id)].join(' · '));
    $('.art').style.backgroundImage = 'url("'+world.cover+'")';
    $('#hero-name').textContent = mapName(world.id);
    $('#hero-english').textContent = world.english;
    $('#hero-kicker').textContent = mapKicker(world.id);
    $('#hero-biome').textContent = biomeName(world.id);
    $('#map-count').textContent = String(Object.keys(worlds).indexOf(world.id)+1).padStart(2,'0')+' / 05';
    $('#map-open img').src = world.plan;
    $('#brief-title').textContent = modeName(config.mode);
    const [description,limit,goal] = briefings[config.mode];
    $('#brief-text').textContent = description;
    $('#time-limit').textContent = limit;
    $('#goal').textContent = goal;
    $('.audio').innerHTML = icon(config.sound?'volume':'mute');
    const label = config.sound ? t('关闭音效','Mute sound') : t('开启音效','Enable sound');
    $('.audio').setAttribute('aria-label',label);
    $('.audio').title = label;
    $('.audio').setAttribute('aria-pressed',String(config.sound));
    write('settings',config);
  }
  function showPage(id, rankedMode, rankedMap) {
    if (phase!=='home') return;
    all('.page').forEach(el=>el.hidden=el.id!==id);
    all('.nav').forEach(el=>{
      const selected=el.dataset.page===id;
      el.classList.toggle('active',selected);
      if(selected) el.setAttribute('aria-current','page'); else el.removeAttribute('aria-current');
    });
    if(id==='records') {
      window.ArenaHistory.show($('#records-content'));
      drawRecordStatus();
      refreshRecords();
    } else window.ArenaHistory.hide();
    if(id==='leaderboard') window.ArenaLeaderboard.show($('#leaderboard-content'),rankedMode,rankedMap);
    else window.ArenaLeaderboard.hide();
    document.title=brand+' · '+sections[id];
    window.scrollTo(0,0);
  }
  function syncLabel(view) {
    if(view.status==='loading') return t('正在读取战绩','Loading records');
    if(view.volatilePending) return t('浏览器存储不可用，请保留当前页面','Storage unavailable. Keep this tab open.');
    if(view.pending) return t(view.pending+' 条战绩待同步',view.pending+' pending');
    return view.status==='synced' ? t('云端已同步','Synced') : t('云端连接中断','Offline');
  }
  function drawRecordStatus() {
    const status = $('#record-status');
    status.dataset.sync = recordsView.status;
    status.querySelector('span').textContent = syncLabel(recordsView);
  }
  function acceptRecords(view) {
    const changed = recordsView !== view;
    recordsView = view;
    drawRecordStatus();
    if(changed) window.ArenaHistory.change(view);
  }
  async function refreshRecords() {
    try { acceptRecords(await window.ArenaRecords.list()); }
    catch { acceptRecords({...recordsView,status:'offline'}); }
  }
  window.addEventListener('arena-records-changed',event=>acceptRecords(event.detail));
  function formatRunTime(ms) {
    const whole = Math.max(0,Math.round(ms));
    const seconds = Math.floor(whole/1000);
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'.'+String(whole%1000).padStart(3,'0');
  }
  function closeModal() {
    modalType='';
    if(dialog.open) dialog.close();
    dialog.classList.remove('victory-animated');
    delete dialog.dataset.victory;
  }
  function openModal(type,kicker,title,contents,canClose=true) {
    modalType=type;
    const close = '<button class="ico" data-action="close" aria-label="'+t('关闭','Close')+'">'+icon('close')+'</button>';
    $('#modal-content').innerHTML='<div class="modal-head"><div><div class="modal-kicker">'+kicker+'</div><h2 id="dialog-title">'+title+'</h2></div>'+(canClose?close:'')+'</div>'+contents;
    dialog.setAttribute('aria-labelledby','dialog-title');
    if(!dialog.open) dialog.showModal();
  }
  function showSettings() {
    const paletteOptions = Object.entries(colors).map(([value,name])=>'<option value="'+value+'">'+name+'</option>').join('');
    openModal('settings',t('偏好设置','Preferences'),t('游戏设置','Game settings'),
      '<div id="leaderboard-profile"></div>'+
      '<div class="modal-row"><label for="settings-audio">'+t('游戏音效','Game audio')+'</label><button id="settings-audio" class="settings-sound" data-action="sound" aria-pressed="'+config.sound+'">'+onOff(config.sound)+'</button></div>'+
      '<div class="modal-row"><label for="sense">'+t('视角灵敏度','Look sensitivity')+'</label><input type="range" id="sense" min="0.3" max="2" step="0.05" value="'+config.sensitivity+'"><output for="sense">'+config.sensitivity.toFixed(2)+'</output></div>'+
      '<div class="modal-row"><label for="bot-color">'+t('机器人配色','Bot colors')+'</label><select id="bot-color">'+paletteOptions+'</select></div>'+
      '<div class="modal-row"><label for="victory-animation">'+t('胜利动画','Victory animation')+'</label><button id="victory-animation" class="settings-sound" data-action="victory-animation" aria-pressed="'+config.victoryAnimation+'">'+onOff(config.victoryAnimation)+'</button></div>'+
      '<div class="modal-actions"><button class="primary" data-action="close">'+t('关闭设置','Close settings')+'</button></div>');
    $('#bot-color').value=config.botColor;
    window.ArenaLeaderboard.mountProfile($('#leaderboard-profile'));
  }
  function pauseMenu() {
    if(!game || phase!=='playing') return;
    hud?.resetTouches();
    game.pause();
    phase='paused';
    openModal('pause',t('局内菜单','Match menu'),t('行动暂停','Paused'),
      '<p>'+matchDescription()+'</p><div class="modal-actions"><button class="primary" data-action="resume">'+icon('play')+t('继续行动','Resume')+'</button><button class="secondary" data-action="leave">'+t('退出本局','Leave match')+'</button></div>',false);
  }
  function releaseMatch() {
    game?.destroy();
    hud?.destroy();
    game=null; hud=null;
  }
  function leaveMatch(page='home') {
    releaseMatch(); closeModal(); phase='home';
    $('#match').hidden=true; $('#lobby').hidden=false; document.body.classList.remove('in-match');
    showPage(page,config.mode,config.map);
    const focus=page==='home' ? $('#start') : $('.nav.active');
    focus.focus({preventScroll:true});
  }
  function endMatch(result) {
    phase='result';
    const generation=++resultGeneration;
    const record={...result, date:Date.now(), difficulty:config.difficulty, map:config.map};
    const royale=result.mode==='royale', precision=result.mode==='precision';
    let title;
    if(royale) title=result.won ? t('成功吃鸡','Last one standing') : t('生存结束','Eliminated');
    else if(precision) title=t('挑战完成','Challenge complete');
    else if(result.score===result.enemyScore) title=t('对局平手','Match drawn');
    else title=result.won ? t('行动胜利','Victory') : t('行动结束','Defeat');
    const stat=(label,value)=>'<div class="result-stat">'+label+'<b>'+value+'</b></div>';
    const ranking=royale ? stat(t('生存排名','Placement'),result.placement+' / '+result.players) : '';
    const timing=precision ? stat(t('十靶用时','Time to ten'),formatRunTime(result.durationMs)) : '';
    const score=result.mode==='skirmish' ? stat(t('击败 / 死亡','Kills / deaths'),result.score+' / '+result.enemyScore) : stat(t('淘汰数','Eliminations'),result.score);
    const emblem=result.won ? '<div class="victory-mark" aria-hidden="true"><i></i><span>'+icon('trophy')+'</span><i></i></div>' : '';
    dialog.dataset.victory=String(result.won);
    dialog.classList.toggle('victory-animated',result.won && config.victoryAnimation);
    openModal('result',t('行动报告','After-action report'),title,emblem+
      '<p>'+matchDescription()+'</p>'+timing+ranking+score+stat(t('命中率','Accuracy'),result.accuracy+'%')+
      '<p id="save-status" class="record-state" role="status">'+t('正在保存战绩…','Saving match…')+'</p><div class="modal-actions"><button class="primary" data-action="replay">'+icon('play')+t('再来一局','Play again')+'</button><div class="result-navigation"><button class="secondary" data-action="ranks">'+t('查看排行榜','View leaderboard')+'</button><button class="secondary" data-action="leave">'+t('返回大厅','Back to lobby')+'</button></div></div>',false);
    const saveMessage=text=>{
      if(generation===resultGeneration && modalType==='result') $('#save-status').textContent=text;
    };
    window.ArenaRecords.add(record).then(view=>{
      acceptRecords(view);
      saveMessage(view.pending && !view.volatilePending ? t('战绩已暂存，联网后自动同步。','Saved locally. This match will sync when you reconnect.') : syncLabel(view));
    }).catch(()=>saveMessage(t('保存失败，请检查浏览器存储权限及数据库连接。','Save failed. Check browser storage and the database connection.')));
  }
  function startMatch() {
    closeModal(); releaseMatch(); phase='playing';
    $('#lobby').hidden=true; $('#match').hidden=false; document.body.classList.add('in-match');
    const prevCanvas=$('#arena');
    const canvas=prevCanvas.cloneNode(false);
    prevCanvas.replaceWith(canvas);
    canvas.focus({preventScroll:true});
    try {
      hud=window.ArenaHUD($('#hud'),currentWorld(),{
        mode:config.mode,pause:pauseMenu,reload:()=>game?.reload(),slot:n=>game?.setInput('slot',n),scope:()=>game?.setInput('scope',true),
        move:(x,z)=>{game?.setInput('moveX',x);game?.setInput('moveZ',z);},
        sprint:on=>game?.setInput('sprint',on),
        look:(x,y)=>game?.look(x,y),fire:on=>game?.setInput('fire',on),jump:on=>game?.setInput('jump',on)
      });
      game=window.ArenaGame(canvas,currentWorld(),{onFrame:state=>hud?.update(state),onEnd:endMatch,onPause:pauseMenu});
      game.start(config);
      document.title=brand+' · '+mapName(config.map);
    } catch(error) {
      console.error('Unable to launch arena',error);
      leaveMatch();
      openModal('error',t('客户端状态','Client status'),t('载入中断','Unable to start'),'<p>'+t('竞技场未能启动，请刷新页面重试。','The arena could not start. Refresh the page and try again.')+'</p><div class="modal-actions"><button class="primary" data-action="close">'+t('返回大厅','Back to lobby')+'</button></div>');
    }
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button,a.brand');
    if(!button) return;
    if(button.matches('a.brand')) {event.preventDefault();showPage('home');return;}
    if(button.dataset.page) {showPage(button.dataset.page);return;}
    if(button.matches('.map-choice')) {config.map=button.dataset.map;syncConfig();return;}
    if(button.dataset.action==='sync') {refreshRecords();return;}
    if(button.matches('.config [data-mode]')) {config.mode=button.dataset.mode;syncConfig();return;}
    if(button.matches('.config [data-difficulty]')) {config.difficulty=button.dataset.difficulty;syncConfig();return;}
    if(button.matches('.settings')) {showSettings();return;}
    if(button.matches('.audio') || button.dataset.action==='sound') {
      config.sound=!config.sound; syncConfig();
      if(button.id==='settings-audio') {
        button.textContent=onOff(config.sound); button.setAttribute('aria-pressed',String(config.sound));
      }
      return;
    }
    if(button.dataset.action==='victory-animation') {
      config.victoryAnimation=!config.victoryAnimation;
      button.textContent=onOff(config.victoryAnimation);
      button.setAttribute('aria-pressed',String(config.victoryAnimation));
      write('settings',config); return;
    }
    if(button.id==='map-open') {
      const world=currentWorld(), name=mapName(world.id);
      openModal('map',t('战区平面图','Tactical map'),name,'<img class="modal-map" src="'+world.plan+'" alt="'+t(name+'俯视图',name+' overhead map')+'"><div class="modal-actions"><button class="secondary" data-action="close">'+t('返回简报','Back to briefing')+'</button></div>');
      return;
    }
    if(button.id==='start' || button.dataset.action==='replay') {startMatch();return;}
    if(button.dataset.action==='close') closeModal();
    else if(button.dataset.action==='leave') leaveMatch();
    else if(button.dataset.action==='ranks') leaveMatch('leaderboard');
    else if(button.dataset.action==='resume' && game && phase==='paused') {
      closeModal(); phase='playing'; $('#arena').focus({preventScroll:true}); game.resume();
    }
  });
  dialog.addEventListener('input',event=>{
    if(event.target.id==='sense') {
      config.sensitivity=Number(event.target.value);
      dialog.querySelector('output').textContent=config.sensitivity.toFixed(2);
      write('settings',config);
    }
  });
  dialog.addEventListener('change',event=>{
    if(event.target.id==='bot-color' && Object.hasOwn(colors,event.target.value)) {
      config.botColor=event.target.value;
      write('settings',config);
    }
  });
  dialog.addEventListener('cancel',e=>{
    if(modalType==='pause'||modalType==='result') e.preventDefault();
    else modalType='';
  });
  dialog.addEventListener('click',e=>{
    if(e.target===dialog && modalType!=='pause' && modalType!=='result') closeModal();
  });
  syncConfig(); showPage('home'); refreshRecords();
})();
