(function () {
  'use strict';

  const {t, mapName} = window.ArenaI18n;
  const svg = (body) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  const icons = {
    pause: svg('<path d="M8 5v14m8-14v14" stroke-width="3"/>'),
    health: svg('<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>'),
    energy: svg('<path d="m14 2-9 12h6l-1 8 9-13h-6z"/>'),
    aim: svg('<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>'),
    jump: svg('<path d="M5 19h14M12 15V4m-5 5 5-5 5 5"/>'),
    reload: svg('<path d="M20 11a8 8 0 1 0-2.2 6.2M20 4v7h-7"/>'),
    pin: svg('<path d="M18 10c0 5-6 10-6 10S6 15 6 10a6 6 0 1 1 12 0z"/><circle cx="12" cy="10" r="1.5"/>')
  };

  const gear = [
    {name: t('突击步枪', 'Assault rifle'), label: t('突击步枪', 'Rifle'), icon: svg('<path fill="currentColor" stroke="none" d="M2 9h4.6l1.2-2h2l.8 1.5h6.1l.7-1.5h1.4v2H23v2h-4l-.5 1.6h-5.8l.8 3.5-2.4.4-1.2-4.4H8.2l-.7 2.3-2-.4.3-2.8-3.8 1.3z"/>')},
    {name: t('狙击枪', 'Sniper rifle'), label: t('狙击枪', 'Sniper'), icon: svg('<path d="M2 12h3l2-1h8l1-1h6v2h-6l-2 1H9l.8 3-1.9.5L6.6 14l-4 2z" fill="currentColor" stroke="none"/><path d="M8 7.5h5.5m-4 0V10m3-2.5V10M7.6 7v1.1M14 7v1.1M16 13l2 2.3"/>')},
    {name: t('手枪', 'Pistol'), label: t('手枪', 'Pistol'), icon: svg('<path fill="currentColor" stroke="none" d="M3 6.5h15.7l1.3.6h1v3.7h-6.4l-1.7 3.1H9.4L8.6 19H4.5l1.7-8.2-3.2-.6zm7.2 4.3-.4 1.8H12l1-1.8z" fill-rule="evenodd"/>')},
    {name: t('手雷', 'Grenade'), label: t('手雷', 'Grenade'), icon: svg('<path fill="currentColor" stroke="none" d="M8 4.5h6v3l2.3 1.3c2.4 1.6 3.2 4.5 2.3 7.4-.8 2.6-3.2 4.5-6.8 4.5-4.4 0-7.2-2.5-7.2-6.1 0-2.7 1.3-4.8 4.1-6.6V6.9H8z"/><path d="M13.5 5.5h3l3 5.3" stroke-width="2"/><path d="m8.4 13.8 1.7-1.8" stroke="#34382d" stroke-width="1.4"/>')},
    {name: t('战术刀', 'Tactical knife'), label: t('战术刀', 'Knife'), icon: svg('<path fill="currentColor" stroke="none" d="m2 16.9 5.6-4.6 3 3-5.2 5.1zM8 10.8l1.2-1.2 1.4 1.3C14 8 18.3 4.6 22 3c-1.5 4.7-4.3 9.2-9.8 11.6l1 1.4-1.2 1.2z"/>')},
    {name: t('急救包', 'Medkit'), label: t('急救包', 'Medkit'), icon: svg('<path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><rect x="2.5" y="7" width="19" height="13.5" rx="2" fill="currentColor" stroke="none"/><path d="M12 10.5v6m-3-3h6" stroke="#283025" stroke-width="2.1"/>')}
  ];
  const loadout = gear.map((item, i) => {
    const slot = i + 1;
    return '<button type="button" class="ah-slot" data-slot="' + slot + '" aria-label="' + slot + ' ' + item.name + '" aria-pressed="false"><kbd>' + slot + '</kbd>' + item.icon + '<span>' + item.label + '</span><small class="ah-slot-stock" aria-hidden="true"></small></button>';
  }).join('');

  const reticle = '<svg class="ah-reticle" viewBox="0 0 200 200" aria-hidden="true">' +
    '<g fill="none" stroke="currentColor" stroke-linecap="square">' +
    '<path stroke-width=".38" d="M0 100h96m8 0h96M100 0v96m0 8v96"/>' +
    '<path stroke-width="1.1" d="M0 100h45m110 0h45M100 155v45"/>' +
    '<path stroke-width=".5" d="M60 98v4m10-3.5v3m10-3v3m10-2.7v2.4m20-2.4v2.4m10-2.7v3m10-3v3m10-3.5v4M98 60h4m-3.5 10h3m-3 10h3m-2.7 10h2.4m-2.4 20h2.4m-2.7 10h3m-3 10h3m-3.5 10h4"/>' +
    '</g><circle cx="100" cy="100" r=".55" fill="#ffcf5e" stroke="#2a2215" stroke-width=".24"/></svg>';

  const layout = [
    `<div class="ah-optic" aria-hidden="true" hidden>${reticle}</div>`,
    `<div class="ah-damage"></div>`,
    `<div class="ah-radar"><div class="ah-radar-head"><span><i></i>${t('战术雷达', 'Radar')}</span><b>N ↑</b></div><canvas width="256" height="212" aria-label="${t('场内位置雷达', 'Arena radar')}"></canvas><div class="ah-mapname">${icons.pin}<span data-val="mapName"></span></div></div>`,
    `<div class="ah-board"><div class="ah-point ah-player"><small data-val="playerLabel">${t('我方', 'You')}</small><strong data-val="score">0</strong></div><div class="ah-clock"><span data-val="mode">${t('交火对抗', 'Skirmish')}</span><b data-val="clock">05:00</b></div><div class="ah-point ah-foe"><strong data-val="enemy">0</strong><small data-val="foeLabel">${t('对手', 'Foes')}</small></div><div class="ah-zone" data-val="zone" hidden></div></div>`,
    `<button type="button" class="ah-pause" aria-label="${t('暂停对局', 'Pause match')}" title="${t('暂停对局 (Esc)', 'Pause match (Esc)')}">${icons.pause}</button>`,
    `<div class="ah-cross" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div>`,
    `<div class="ah-hit" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`,
    `<div class="ah-status" aria-live="polite" hidden></div>`,
    `<div class="ah-bottom ah-health"><span class="ah-stat-icon">${icons.health}</span><div class="ah-stat"><small>${t('生命值', 'Health')}</small><div class="ah-digits"><b data-val="hp">100</b><span>HP</span></div><div class="ah-meter"><i></i></div></div></div>`,
    `<div class="ah-bottom ah-ammo"><span class="ah-stat-icon">${icons.energy}</span><div class="ah-stat"><small data-val="ammoLabel">${t('脉冲弹药', 'Ammo')}</small><div class="ah-digits"><b data-val="ammo">24</b><span data-val="unit" hidden></span></div><div class="ah-meter"><i></i></div></div><div class="ah-reserve"><small>${t('备用弹匣', 'Spare mags')}</small><b data-val="reserveMags">∞</b></div></div>`,
    `<div class="ah-loadout" role="group" aria-label="${t('装备栏', 'Equipment')}">${loadout}</div>`,
    `<div class="ah-hint"><span class="ah-desktop-hint"><kbd>WASD</kbd> ${t('移动', 'Move')}　·　<kbd class="ah-slot-tip">1–5</kbd> ${t('切换装备', 'Equip')}　·　<kbd>R</kbd> ${t('换弹', 'Reload')}</span><span class="ah-touch-hint">${t('外推摇杆冲刺 · 按住开火键滑动瞄准', 'Push stick to sprint · Drag Fire to aim')}</span></div>`,
    `<div class="ah-touch"><div class="ah-look" aria-hidden="true"></div><div class="ah-move-pad" role="group" aria-label="${t('移动摇杆', 'Movement joystick')}"><div class="ah-stick"><div class="ah-stick-cross"></div><i></i><span class="ah-sprint-label">${t('冲刺','Sprint')}</span></div></div>`,
    `<div class="ah-actions"><button type="button" class="ah-action ah-scope-toggle" aria-label="${t('开启瞄准镜', 'Open scope')}" aria-pressed="false" hidden>${icons.aim}<small>${t('开镜', 'Scope')}</small></button><button type="button" class="ah-action ah-jump" aria-label="${t('跳跃', 'Jump')}">${icons.jump}</button><button type="button" class="ah-action ah-reload" aria-label="${t('换弹', 'Reload')}">${icons.reload}</button><button type="button" class="ah-action ah-fire" aria-label="${t('按住射击', 'Hold to fire')}">${icons.aim}</button></div></div>`
  ].join('');

  function createRadar(canvas, world) {
    const bg = document.createElement('canvas');
    bg.width = canvas.width;
    bg.height = canvas.height;
    const background = bg.getContext('2d');
    const context = canvas.getContext('2d');
    if (!background || !context) return () => {};
    const pad = 15;
    const scale = Math.min((bg.width - pad * 2) / world.width, (bg.height - pad * 2) / world.depth);
    const startX = (bg.width - world.width * scale) / 2;
    const startZ = (bg.height - world.depth * scale) / 2;
    background.fillStyle = 'rgba(30,38,35,.76)';
    background.fillRect(0, 0, bg.width, bg.height);
    background.translate(startX, startZ);
    background.scale(scale, scale);
    background.strokeStyle = 'rgba(194,208,189,.12)';
    background.lineWidth = 1 / scale;
    background.beginPath();
    for (let x = 0; x < world.width; x += 4) {
      background.moveTo(x, 0);
      background.lineTo(x, world.depth);
    }
    for (let z = 0; z < world.depth; z += 4) {
      background.moveTo(0, z);
      background.lineTo(world.width, z);
    }
    background.stroke();
    background.fillStyle = '#5c645a';
    background.strokeStyle = '#979d89';
    world.boxes.forEach((box) => {
      background.fillRect(box.x - box.w / 2, box.z - box.d / 2, box.w, box.d);
      background.strokeRect(box.x - box.w / 2, box.z - box.d / 2, box.w, box.d);
    });
    background.strokeRect(0, 0, world.width, world.depth);

    return (state) => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bg, 0, 0);
      const zone = state.zone;
      if (zone) {
        const zx = startX + zone.x * scale, zz = startZ + zone.z * scale;
        const radius = Math.max(0, zone.radius * scale);
        context.save();
        context.beginPath();
        context.rect(startX, startZ, world.width * scale, world.depth * scale);
        context.clip();
        context.beginPath();
        context.rect(startX, startZ, world.width * scale, world.depth * scale);
        context.moveTo(zx + radius, zz);
        context.arc(zx, zz, radius, 0, Math.PI * 2);
        context.fillStyle = 'rgba(234,107,77,.31)';
        context.fill('evenodd');
        context.beginPath();
        context.arc(zx, zz, radius, 0, Math.PI * 2);
        context.strokeStyle = '#94e7c3';
        context.lineWidth = 2.7;
        context.stroke();
        context.restore();
      }
      context.fillStyle = '#ff8c60';
      state.bots.forEach((bot) => {
        if (!bot.alive) return;
        context.beginPath();
        context.arc(startX + bot.x * scale, startZ + bot.z * scale, 3.4, 0, Math.PI * 2);
        context.fill();
      });
      const player = state.player;
      context.save();
      context.translate(startX + player.x * scale, startZ + player.z * scale);
      context.rotate(player.yaw);
      context.beginPath();
      context.moveTo(0, 0);
      context.arc(0, 0, 24, -2.15, -.99);
      context.closePath();
      context.fillStyle = 'rgba(255,226,91,.22)';
      context.fill();
      context.beginPath();
      context.moveTo(0, -7);
      context.lineTo(5, 5);
      context.lineTo(0, 3);
      context.lineTo(-5, 5);
      context.closePath();
      context.fillStyle = '#f6dc5a';
      context.fill();
      context.restore();
    };
  }

  function ArenaHUD(root, world, controls) {
    root.innerHTML = layout;
    root.classList.add('arena-hud');
    const pick = (s) => root.querySelector(s);
    const fields = Object.fromEntries(Array.from(root.querySelectorAll('[data-val]'), (el) => [el.dataset.val, el]));
    fields.mapName.textContent = mapName(world.id || 'depot');
    const slotButtons = Array.from(root.querySelectorAll('[data-slot]'));
    const stockLabels = slotButtons.map((button) => button.querySelector('.ah-slot-stock'));
    const reloadButton = pick('.ah-reload');
    const scopeButton = pick('.ah-scope-toggle');
    const scopeText = scopeButton.querySelector('small');
    const optic = pick('.ah-optic');
    const spareMags = pick('.ah-reserve');
    const zoneLabel = fields.zone;
    const health = pick('.ah-health');
    const ammo = pick('.ah-ammo');
    const hpBar = health.querySelector('.ah-meter i');
    const ammoBar = ammo.querySelector('.ah-meter i');
    const clock = pick('.ah-clock');
    const board = pick('.ah-board');
    const damage = pick('.ah-damage');
    const mark = pick('.ah-hit');
    const cross = pick('.ah-cross');
    const hint = pick('.ah-hint');
    const status = pick('.ah-status');
    const stick = pick('.ah-stick');
    const knob = stick.querySelector('i');
    const fireButton = pick('.ah-fire');
    const jumpButton = pick('.ah-jump');
    const controller = new AbortController();
    const listen = (target, event, fn) => target.addEventListener(event, fn, {signal: controller.signal});
    const call = (key, ...args) => controls[key]?.(...args);
    const coarse = window.matchMedia('(pointer: coarse)');
    const movePad = pick('.ah-move-pad');
    const releasePointers = [];
    let touchLayout = coarse.matches;
    let usedTouch = false;

    function resetTouches() {
      releasePointers.forEach(release => release());
    }
    function setTouchLayout(enabled) {
      if (enabled !== touchLayout) resetTouches();
      touchLayout = enabled;
      root.classList.toggle('ah-has-touch',enabled);
    }
    setTouchLayout(touchLayout);
    listen(coarse,'change',()=>setTouchLayout(coarse.matches));
    listen(window,'pointerdown',e=>{
      if (e.pointerType==='touch' || e.pointerType==='pen') setTouchLayout(true);
    });
    listen(window,'pointermove',e=>{
      if (e.pointerType==='mouse' && touchLayout && !coarse.matches) setTouchLayout(false);
    });
    listen(window,'blur',resetTouches);
    listen(window,'pagehide',resetTouches);
    listen(window,'resize',resetTouches);
    listen(document,'visibilitychange',()=>{if (document.hidden) resetTouches();});
    listen(root,'contextmenu',e=>e.preventDefault());

    // Ownership is per control, so releasing one finger never cancels another.
    function trackPointer(element, down, move, up, touchOnly=false) {
      let active=null;
      function finish(e=null) {
        if (active===null || (e && active!==e.pointerId)) return;
        const id=active;
        active=null;
        if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
        element.classList.remove('ah-held');
        up(e && e.type==='pointerup' ? e : null);
      }
      listen(element,'pointerdown',e=>{
        if (active!==null || e.button!==0 || (touchOnly && e.pointerType==='mouse')) return;
        active=e.pointerId;
        usedTouch=true;
        e.preventDefault();
        element.setPointerCapture(active);
        element.classList.add('ah-held');
        down(e);
      });
      listen(element,'pointermove',e=>{if (active===e.pointerId) move(e);});
      listen(element,'pointerup',finish);
      listen(element,'pointercancel',finish);
      listen(element,'lostpointercapture',finish);
      releasePointers.push(finish);
    }

    // Secondary fingers do not reliably produce a browser "click". Activate
    // touch taps on release and keep native click for mouse and keyboard.
    function tap(element, action) {
      let x=0,y=0,lastTouch=-Infinity;
      trackPointer(element,e=>{x=e.clientX;y=e.clientY;},()=>{},e=>{
        lastTouch=performance.now();
        if (!e) return;
        const box=element.getBoundingClientRect();
        if (e.clientX>=box.left-5 && e.clientX<=box.right+5 &&
            e.clientY>=box.top-5 && e.clientY<=box.bottom+5 &&
            Math.hypot(e.clientX-x,e.clientY-y)<21) action();
      },true);
      listen(element,'click',e=>{
        if (e.detail && (e.pointerType==='touch' || e.pointerType==='pen' ||
            (!e.pointerType && performance.now()-lastTouch<700))) return;
        action();
      });
    }
    tap(pick('.ah-pause'),()=>{resetTouches();call('pause');});
    tap(reloadButton,()=>call('reload'));
    tap(scopeButton,()=>call('scope'));
    slotButtons.forEach(button=>tap(button,()=>call('slot',Number(button.dataset.slot))));

    let stickX=0,stickY=0,radius=1,sprinting=false;
    function sprint(enabled) {
      if (enabled===sprinting) return;
      sprinting=enabled;
      stick.classList.toggle('ah-sprinting',enabled);
      call('sprint',enabled);
    }
    function moveStick(e) {
      const dx=e.clientX-stickX,dy=e.clientY-stickY;
      const dist=Math.hypot(dx,dy),extent=dist/radius;
      const thumb=Math.min(1,extent)*radius;
      const x=dx/(dist||1),y=dy/(dist||1);
      knob.style.transform='translate(calc(-50% + '+(x*thumb)+'px),calc(-50% + '+(y*thumb)+'px))';
      // A dead zone stabilizes the resting thumb. Separate enter/exit radii
      // prevent sprint from flickering when a finger hovers near the rim.
      const speed=Math.max(0,Math.min(1,(extent-.12)/.88));
      call('move',x*speed,-y*speed);
      sprint(sprinting ? extent>=.99 : extent>=1.20);
    }
    trackPointer(movePad,e=>{
      const pad=movePad.getBoundingClientRect(),base=stick.getBoundingClientRect();
      stickX=base.left+base.width/2;
      stickY=base.top+base.height/2;
      radius=base.width*.34;
      if (Math.hypot(e.clientX-stickX,e.clientY-stickY)>base.width*.5) {
        const half=base.width/2;
        const centerX=Math.max(pad.left+half,Math.min(pad.right-half,e.clientX));
        const centerY=Math.max(pad.top+half,Math.min(pad.bottom-half,e.clientY));
        stick.style.left=(centerX-pad.left-half)+'px';
        stick.style.top=(centerY-pad.top-half)+'px';
        stickX=e.clientX;
        stickY=e.clientY;
      }
      moveStick(e);
    },moveStick,()=>{
      knob.style.transform='';
      stick.style.removeProperty('left');
      stick.style.removeProperty('top');
      sprint(false);
      call('move',0,0);
    });
    function touchLook(dx,dy) {
      const gain=Math.max(1.35,Math.min(2.15,820/Math.min(innerWidth,innerHeight)));
      call('look',dx*gain,dy*gain);
    }
    function aimDrag(element, held) {
      let x=0,y=0;
      trackPointer(element,e=>{
        x=e.clientX;y=e.clientY;
        if (held) held(true);
      },e=>{
        touchLook(e.clientX-x,e.clientY-y);
        x=e.clientX;y=e.clientY;
      },()=>{if (held) held(false);});
    }
    aimDrag(pick('.ah-look'));
    aimDrag(fireButton,on=>call('fire',on));
    trackPointer(jumpButton,()=>call('jump',true),()=>{},()=>call('jump',false));
    for (const [button,action] of [[jumpButton,'jump'],[fireButton,'fire']]) {
      listen(button,'click',e=>{
        if (!e.detail && !e.pointerType) {call(action,true);call(action,false);}
      });
    }

    const radar = createRadar(pick('.ah-radar canvas'), world);
    let lastRadar = -Infinity;
    const set = (key, value) => {
      const text = String(value);
      if (fields[key].textContent !== text) fields[key].textContent = text;
    };
    let wasDown = false;
    let activeSlot = 0, lastMode = '', scopeHintUntil = 0;
    function update(s) {
      const mode = s.mode || controls.mode || 'skirmish';
      const royale = mode === 'royale';
      const slot = s.slot || 1;
      const item = gear[slot - 1];
      const stock = s.inventory?.[slot];
      const count = stock?.ammo ?? s.ammo;
      const capacity = stock?.maxAmmo ?? s.maxAmmo;
      const reserve = stock?.reserveMags ?? -1;
      const gun = slot >= 1 && slot <= 3;
      const sniper = slot === 2;
      const knife = slot === 5;
      const heal = slot === 6;
      const scoped = sniper && Boolean(s.scoped);
      const precision = mode === 'precision';
      const hp = Math.max(0, Math.ceil(s.hp));
      const down=hp<=0 || s.respawning>0;
      if (down && !wasDown) resetTouches();
      wasDown=down;
      const load = Math.max(0, Math.min(1, s.reloading || 0));

      if (mode !== lastMode) {
        root.classList.toggle('ah-royale', royale);
        board.classList.toggle('ah-precision', mode === 'precision');
        slotButtons[5].hidden = !royale;
        pick('.ah-slot-tip').textContent = royale ? '1–6' : '1–5';
        set('playerLabel', royale ? t('淘汰', 'Kills') : precision ? t('标靶', 'Targets') : t('我方', 'You'));
        set('foeLabel', royale ? t('存活', 'Alive') : t('对手', 'Foes'));
        set('mode', royale ? t('吃鸡模式', 'Battle Royale') : precision ? t('十靶计时', 'Target Sprint') : t('交火对抗', 'Skirmish'));
        lastMode = mode;
      }
      if (slot !== activeSlot) {
        slotButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i + 1 === slot)));
        fireButton.innerHTML = heal ? icons.health : knife ? item.icon : icons.aim;
        fireButton.setAttribute('aria-label', heal ? t('使用急救包', 'Use medkit') : knife ? t('挥刀', 'Swing knife') : slot === 4 ? t('投掷手雷', 'Throw grenade') : t('射击', 'Fire'));
        reloadButton.hidden = !gun;
        scopeButton.hidden = !sniper;
        if (sniper) scopeHintUntil = s.time + 2.2;
        spareMags.hidden = !gun;
        fields.unit.hidden = gun;
        pick('.ah-ammo .ah-stat-icon').innerHTML = item.icon;
        activeSlot = slot;
      }
      if (optic.hidden === scoped) {
        optic.hidden = !scoped;
        cross.hidden = scoped;
        scopeButton.setAttribute('aria-pressed', String(scoped));
        scopeButton.setAttribute('aria-label', scoped ? t('关闭瞄准镜', 'Close scope') : t('开启瞄准镜', 'Open scope'));
        scopeText.textContent = scoped ? t('退镜', 'Close') : t('开镜', 'Scope');
      }
      for (let i = 0; i < (royale ? 6 : 5); i++) {
        const ammo = s.inventory?.[i + 1]?.ammo;
        const label = i === 4 ? '∞' : ammo == null ? '' : String(ammo);
        if (stockLabels[i].textContent !== label) stockLabels[i].textContent = label;
      }
      const elapsedMs = Math.max(0, s.elapsedMs ?? s.time * 1000);
      const seconds = precision ? Math.floor(elapsedMs / 1000) : Math.max(0, Math.ceil(s.remaining));
      let timeText = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
      if (precision) timeText += '.' + Math.floor(elapsedMs / 100) % 10;
      set('clock', timeText);
      set('score', precision ? (s.score ?? 0) + '/' + (s.targetScore ?? 10) : s.score ?? 0);
      set('enemy', (royale ? s.aliveCount : s.enemyScore) ?? 0);
      set('hp', hp);
      set('ammo', knife ? '∞' : count);
      if (gun) set('reserveMags', reserve < 0 ? '∞' : reserve);
      else set('unit', knife ? t('近战', 'Melee') : heal ? t('份', count === 1 ? 'kit' : 'kits') : t('枚', ''));
      set('ammoLabel', load > 0 ? t('正在换弹', 'Reloading') : item.name);
      if (royale && s.zone) {
        const distance = Math.hypot(s.player.x - s.zone.x, s.player.z - s.zone.z) - s.zone.radius;
        const outside = distance > 0;
        zoneLabel.classList.toggle('ah-outside', outside);
        set('zone', outside ? t('圈外 · 距安全区 ', 'Outside · to zone ') + Math.ceil(distance) + ' m' : t('安全区 · 半径 ', 'Zone radius · ') + Math.ceil(s.zone.radius) + ' m');
        zoneLabel.hidden = false;
      } else {
        zoneLabel.hidden = true;
      }
      clock.classList.toggle('ah-urgent', !precision && seconds <= 15);
      health.classList.toggle('ah-critical', hp <= 30);
      ammo.classList.toggle('ah-low', !knife && count <= capacity * .2 && !load);
      hpBar.style.transform = 'scaleX(' + hp / 100 + ')';
      const stockFraction = knife ? 1 : Math.min(1, Math.max(0, count / Math.max(1, capacity)));
      ammoBar.style.transform = 'scaleX(' + (load || stockFraction) + ')';
      damage.style.opacity = String(s.damageFlash || 0);
      mark.style.opacity = String(s.hitMarker || 0);
      cross.style.setProperty('--ah-kick', ((s.firing || 0) * 5 + (s.walking || 0) * 1.7).toFixed(1) + 'px');
      let message = '';
      if (s.respawning > 0) message = t('正在重返赛场', 'Respawning');
      else if (load > 0) message = t('换弹中', 'Reloading');
      else if (count === 0 && gun) message = reserve === 0 ? t('备弹耗尽 · 请切换装备', 'Out of ammo · Switch gear') : t('弹仓已空', 'Magazine empty');
      else if (count === 0 && !knife) message = t(item.name + '已用尽', 'No ' + (heal ? 'medkits' : 'grenades') + ' left');
      else if (heal) message = hp >= 100 ? t('生命值已满', 'Health full') : touchLayout ? t('点按使用急救包', 'Tap to use medkit') : t('左键使用急救包', 'Click to use medkit');
      else if (sniper && !scoped && s.time < scopeHintUntil && !touchLayout) message = t('鼠标右键开镜', 'Right-click to scope');
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
      hint.hidden = s.time > 6 || s.respawning > 0 || (touchLayout && usedTouch);
      if (s.time - lastRadar >= .075 || s.time < lastRadar) {
        radar(s);
        lastRadar = s.time;
      }
    }
    function destroy() {
      resetTouches();
      controller.abort();
      root.classList.remove('arena-hud', 'ah-has-touch', 'ah-royale');
      root.replaceChildren();
    }
    return {update, destroy, resetTouches};
  }

  window.ArenaHUD = ArenaHUD;
})();
