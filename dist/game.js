/* First-person arcade arena simulation. All distances are expressed in arena units. */
(() => {
  'use strict';

  const RADIUS = 0.34;
  const EYE_HEIGHT = 1.57;
  const MAX_RANGE = 85;
  const RESPAWN_TIME = 0.88;
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const between = (a, b) => a + Math.random() * (b - a);
  const settings = {
    easy:   { count: 3, pace: 1.35, accuracy: .43, gap: 2.50 },
    normal: { count: 4, pace: 1.70, accuracy: .56, gap: 2.12 },
    hard:   { count: 5, pace: 2.05, accuracy: .69, gap: 1.78 },
    expert: { count: 6, pace: 2.42, accuracy: .76, gap: 1.46 },
    hell:   { count: 7, pace: 2.78, accuracy: .83, gap: 1.23 }
  };

  function flatWallDistance(ox, oy, oz, dx, dy, dz, box, limit, face) {
    let near = 0, far = limit, entryAxis = -1;
    const mins = [box.x - box.w / 2, 0, box.z - box.d / 2];
    const maxs = [box.x + box.w / 2, box.h, box.z + box.d / 2];
    const origin = [ox, oy, oz], direction = [dx, dy, dz];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(direction[i]) < .000001) {
        if (origin[i] < mins[i] || origin[i] > maxs[i]) return limit;
      } else {
        let a = (mins[i] - origin[i]) / direction[i];
        let b = (maxs[i] - origin[i]) / direction[i];
        if (a > b) [a, b] = [b, a];
        if (a > near) { near = a; entryAxis = i; }
        far = Math.min(far, b);
        if (near > far) return limit;
      }
    }
    if (face && entryAxis >= 0 && near < limit) {
      face.nx = entryAxis===0 ? -Math.sign(dx) : 0;
      face.ny = entryAxis===1 ? -Math.sign(dy) : 0;
      face.nz = entryAxis===2 ? -Math.sign(dz) : 0;
    }
    return near;
  }

  const PLAYER = -1;
  const ROYALE_LIMIT = 150;
  const SKIRMISH_LIMIT = 300;
  const SKIRMISH_GOAL = 16;
  const FINAL_FALL_SECONDS = .6;
  const RIFLE = 1, SNIPER = 2, PISTOL = 3, GRENADE = 4, KNIFE = 5, MEDKIT = 6;
  const magazines = { [RIFLE]:24, [SNIPER]:5, [PISTOL]:12 };
  const reloadSeconds = { [RIFLE]:1.35, [SNIPER]:1.80, [PISTOL]:.92 };
  const refireSeconds = { [RIFLE]:.132, [SNIPER]:1.05, [PISTOL]:.25, [KNIFE]:.42 };
  const damageByZone = {
    [RIFLE]:{head:65,body:36,legs:25}, [SNIPER]:{head:150,body:100,legs:55},
    [PISTOL]:{head:45,body:24,legs:16}
  };
  const FUSE_SECONDS = 1;
  const EQUIP_SECONDS = .28;
  const HEAL_SECONDS = 1.35;
  const gunSlots = [RIFLE, SNIPER, PISTOL];
  const flatDistance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

  function loadout(royale) {
    const spare = [5,2,2];
    const inventory = [null, ...gunSlots.map((slot,i)=>({
      ammo:magazines[slot], maxAmmo:magazines[slot], reserveMags:royale ? spare[i] : -1
    }))];
    const grenades = royale ? 3 : 1;
    inventory[GRENADE] = {ammo:grenades,maxAmmo:grenades};
    inventory[KNIFE] = {ammo:-1,maxAmmo:-1};
    if (royale) inventory[MEDKIT] = {ammo:2,maxAmmo:2};
    return inventory;
  }

  // Three adjacent capped volumes follow the robot model's head, shell and legs.
  const volumes = [
    {zone:'head', bottom:1.46, top:1.82, radius:.23},
    {zone:'body', bottom:.78, top:1.46, radius:.34},
    {zone:'legs', bottom:0, top:.78, radius:.26}
  ];

  function actorHit(origin, direction, actor, reach, sweep) {
    const ox=origin.x-actor.x, oz=origin.z-actor.z;
    const base=actor.id===PLAYER ? Math.max(0,actor.eyeY-EYE_HEIGHT) : 0;
    const oy=origin.y-base;
    const radial=direction.x**2+direction.z**2;
    const dot=ox*direction.x+oz*direction.z;
    let hit=null;
    for (const v of volumes) {
      let near=0, far=reach;
      const radius=v.radius+sweep, c=ox*ox+oz*oz-radius*radius;
      if (radial>1e-9) {
        const disc=dot*dot-radial*c;
        if (disc<0) continue;
        const root=Math.sqrt(disc);
        near=Math.max(near,(-dot-root)/radial);
        far=Math.min(far,(-dot+root)/radial);
      } else if (c>0) continue;
      if (Math.abs(direction.y)>1e-9) {
        const a=(v.bottom-oy)/direction.y, b=(v.top-oy)/direction.y;
        near=Math.max(near,Math.min(a,b));
        far=Math.min(far,Math.max(a,b));
      } else if (oy<v.bottom || oy>v.top) continue;
      if (far>=near && near<reach && (!hit || near<hit.distance)) {
        hit={distance:near, zone:v.zone, target:actor};
      }
    }
    return hit;
  }

  window.ArenaGame = function ArenaGame(canvas, world, callbacks = {}) {
    const renderer = window.ArenaRenderer(canvas, world);
    const boxes = world.boxes;
    const keys = new Set();
    const listeners = [];
    const sound = window.ArenaAudio?.() || {enable(){},event(){},close(){}};
    const initialSpawn = world.spawn;
    let state, options, tier, alive = false, active = false, stopped = false, generation = 0;
    let frameId = 0, lastTime = 0, lastLock = false;
    let reloadLeft = 0, cooldown = 0, respawnLeft = 0, shield = 0;
    let moveX = 0, moveZ = 0, mouseFire = false, touchFire = false, touchSprint = false, jumpQueued = false;
    let elevation = 0, verticalSpeed = 0, mouseX = null, mouseY = null;
    let walked = 0, nextZonePulse = 0, gunReloadSlot = 0, nextImpactId = 0;
    let activeMs = 0, segmentStart = 0, completionMs = null;
    let ending = false, outroLeft = 0, eyeAtDeath = EYE_HEIGHT;
    function elapsedMs() {
      return completionMs ?? Math.round(activeMs + (active ? performance.now() - segmentStart : 0));
    }
    let seekingLock = false, dragAim = false;
    const grid = .8;
    const cols = Math.ceil(world.width / grid), rows = Math.ceil(world.depth / grid);
    const walkable = new Uint8Array(cols * rows);
    const pathFields = new Map();
    const queue = new Int32Array(cols * rows);
    const worldX = idx => (idx % cols + .5) * grid;
    const worldZ = idx => (Math.floor(idx / cols) + .5) * grid;

    function free(x, z) {
      if (x < RADIUS || z < RADIUS || x > world.width - RADIUS || z > world.depth - RADIUS) return false;
      for (const b of boxes) {
        const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0);
        const dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0);
        if (dx * dx + dz * dz < RADIUS * RADIUS) return false;
      }
      return true;
    }
    for (let i = 0; i < walkable.length; i++) walkable[i] = free(worldX(i), worldZ(i)) ? 1 : 0;

    function navCell(x, z) {
      const cx = clamp(Math.floor(x / grid), 0, cols - 1), cz = clamp(Math.floor(z / grid), 0, rows - 1);
      let found = -1, best = Infinity;
      for (let j = Math.max(0, cz - 2); j <= Math.min(rows - 1, cz + 2); j++) {
        for (let i = Math.max(0, cx - 2); i <= Math.min(cols - 1, cx + 2); i++) {
          const n = j * cols + i;
          if (!walkable[n]) continue;
          const d = (worldX(n) - x) ** 2 + (worldZ(n) - z) ** 2;
          if (d < best) { found = n; best = d; }
        }
      }
      return found;
    }
    function pathsTo(origin) {
      if (pathFields.has(origin)) return pathFields.get(origin);
      const distanceField = new Int16Array(walkable.length);
      distanceField.fill(-1);
      let read = 0, write = 0;
      queue[write++] = origin;
      distanceField[origin] = 0;
      while (read < write) {
        const n = queue[read++];
        for (const step of [-1, 1, -cols, cols]) {
          const next = n + step;
          if (next < 0 || next >= walkable.length || !walkable[next] || distanceField[next] >= 0) continue;
          if (Math.abs(step) === 1 && Math.floor(n / cols) !== Math.floor(next / cols)) continue;
          distanceField[next] = distanceField[n] + 1;
          queue[write++] = next;
        }
      }
      if (pathFields.size >= 22) pathFields.delete(pathFields.keys().next().value);
      pathFields.set(origin, distanceField);
      return distanceField;
    }
    function move(body, dx, dz) {
      if (free(body.x + dx, body.z)) body.x += dx;
      if (free(body.x, body.z + dz)) body.z += dz;
    }
    function walls(x, y, z, dx, dy, dz, range, face) {
      let near = range;
      for (let i=0;i<boxes.length;i++) {
        const distance=flatWallDistance(x,y,z,dx,dy,dz,boxes[i],near,face);
        if (distance<near) {
          near=distance;
          if (face) face.boxIndex=i;
        }
      }
      return near;
    }
    function sees(x, y, z, tx, ty, tz) {
      const dx = tx - x, dy = ty - y, dz = tz - z;
      const len = Math.hypot(dx, dy, dz);
      return len < .01 || walls(x, y, z, dx / len, dy / len, dz / len, len) >= len - .015;
    }

    function emit(type, params = {}) {
      if (options.sound) sound.event(type, params);
      if (callbacks.onEvent) callbacks.onEvent(type, params);
    }
    function nearbySound(type, origin, mix) {
      const p = state.player, distance = flatDistance(p,origin);
      if (!options.sound || distance > 22) return;
      const side = ((origin.x-p.x)*Math.cos(p.yaw)+(origin.z-p.z)*Math.sin(p.yaw))/Math.max(1,distance);
      sound.event(type, {...mix, gain:(mix.gain ?? 1)*Math.pow(1-distance/22,1.35), pan:clamp(side,-1,1)});
    }
    const surface = world.surface || world.theme || world.id || 'depot';
    function syncSlot() {
      const item = state.inventory[state.slot];
      state.ammo = item.ammo; state.maxAmmo = item.maxAmmo;
    }
    function selectSlot(slot) {
      if (!active || ending || state.hp <= 0 || !Number.isInteger(slot) || !state.inventory[slot] || state.slot === slot) return;
      gunReloadSlot = 0; reloadLeft = 0; state.reloading = 0;
      const previousSlot=state.slot;
      state.equipFrom=state.equipProgress<.45 ? state.equipFrom : previousSlot;
      state.equipProgress=0;state.lastUseTime=null;
      state.scoped = false; state.slot = slot; state.firing = 0; syncSlot();
      emit('equip', {slot,previousSlot});
    }
    function royaleSpawns(count) {
      const points=[initialSpawn,...world.spawns].filter(p=>free(p.x,p.z));
      // Shuffle first so every authored location can be the player's first choice.
      for (let i=points.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [points[i],points[j]]=[points[j],points[i]];
      }
      const chosen=points.splice(0,1);
      while (chosen.length<count && points.length) {
        let best=-1, highest=-Infinity;
        for (let i=0;i<points.length;i++) {
          const nearest=Math.min(...chosen.map(p=>flatDistance(p,points[i])));
          if (nearest<2.8) continue;
          const weight=nearest*between(.75,1.25);
          if (weight>highest) {highest=weight;best=i;}
        }
        if (best<0) break;
        chosen.push(points.splice(best,1)[0]);
      }
      return chosen;
    }
    function pickSpawn(first) {
      const p = state.player;
      let best = -Infinity, chosen = null;
      for (const spot of world.spawns) {
        if (!free(spot.x, spot.z)) continue;
        const dx = spot.x - p.x, dz = spot.z - p.z, d = Math.hypot(dx, dz);
        const seen = sees(p.x, p.eyeY, p.z, spot.x, 1.25, spot.z);
        const forward = (Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / Math.max(1, d);
        const spacing = state.bots.reduce((n, b) => b.alive ? Math.min(n, Math.hypot(b.x - spot.x, b.z - spot.z)) : n, 50);
        let rank = between(0, 2.6) + Math.min(spacing, 6) - Math.max(0, 6 - d) * 4;
        if (first) rank += 10 * forward + (seen ? 18 : 0) - Math.abs(d - 11) * .12;
        else if (options.mode === 'precision') rank += seen ? 4 : 0;
        else rank += Math.min(d, 18) * .22;
        if (spacing < 1.6) rank -= 35;
        if (rank > best) { best = rank; chosen = spot; }
      }
      return chosen || initialSpawn;
    }
    function spawnBot(bot, first, spot=pickSpawn(first)) {
      Object.assign(bot, {
        x: spot.x, z: spot.z, yaw: Math.atan2(state.player.x-spot.x,spot.z-state.player.z),
        alive: true, hp:100,
        slot: 1, inventory:loadout(options.mode==='royale'), hit:0, flash:0,
        phase:between(0,Math.PI*2), fireIn:between(1.2,2.4), thinkIn:between(0,.25),
        target:null, attacker:null, visible:false, destination:null, goal:-1, node:-1, retreat:0, walkDir:Math.random()<.5?-1:1,
        switchIn:between(.7,1.8), speed:tier.pace*between(.9,1.12), wake:options.mode === 'royale' ? 1.5 : .65,
        homeX:spot.x, homeZ:spot.z, respawnIn:0, deathAge:null, footDistance:0, kills:0, reloadIn:0, reloadWeapon:0,
        equipFrom:RIFLE, equipProgress:1, healProgress:0, healRetry:0, lastDamageAt:-Infinity,
        nextOrb:between(4,9), handUntil:0
      });
    }
    function requestLock() {
      if (!active || seekingLock || !canvas.requestPointerLock || document.pointerLockElement === canvas) return;
      if (window.matchMedia && !window.matchMedia('(any-pointer: fine)').matches) return;
      seekingLock = true;
      try {
        const p = canvas.requestPointerLock();
        if (p && p.then) p.then(() => {seekingLock = false;}, () => {seekingLock = false;});
        else seekingLock = false;
      } catch (_) { seekingLock = false; }
    }
    function unlock() {
      lastLock = false;
      if (document.pointerLockElement !== canvas || !document.exitPointerLock) return;
      try { const result = document.exitPointerLock(); if (result && result.catch) result.catch(() => {}); } catch (_) {}
    }
    function resetInputs() {
      keys.clear(); moveX = 0; moveZ = 0; mouseFire = false; touchFire = false; touchSprint = false;
      jumpQueued = false; dragAim = false; mouseX = null; mouseY = null;
    }
    function pause() {
      if (!alive || !active) return;
      activeMs += performance.now() - segmentStart;
      active = false; state.scoped = false; generation++; cancelAnimationFrame(frameId);
      resetInputs(); unlock();sound.pause?.();
    }
    function implicitPause() {
      if (!active || ending) return;
      pause();
      if (callbacks.onPause) callbacks.onPause();
    }
    function resume() {
      if (stopped || !alive || active) return;
      active = true; generation++;
      lastTime = segmentStart = performance.now(); resetInputs();
      if (options.sound) {sound.enable();sound.resume?.(surface);}
      requestLock();
      frameId = requestAnimationFrame(frame);
    }
    function start(config = {}) {
      if (stopped) return;
      if (active) pause();
      options = {
        mode: ['precision','royale'].includes(config.mode) ? config.mode : 'skirmish',
        difficulty: Object.hasOwn(settings,config.difficulty) ? config.difficulty : 'normal',
        sensitivity: Number.isFinite(+config.sensitivity) ? clamp(+config.sensitivity,.3,2) : 1,
        sound: config.sound !== false
      };
      tier = settings[options.difficulty];
      const royale = options.mode === 'royale';
      const starts = royale ? royaleSpawns(tier.count+5) : null;
      const spawn = royale ? starts[0] : initialSpawn;
      const count = royale ? starts.length-1 : tier.count;
      const center = world.zoneCenter || {x:world.width/2,z:world.depth/2};
      const startRadius = Math.hypot(Math.max(center.x,world.width-center.x),Math.max(center.z,world.depth-center.z))+1;
      state = {
        player:{id:PLAYER,x:spawn.x,z:spawn.z,yaw:spawn.yaw ?? Math.atan2(center.x-spawn.x,spawn.z-center.z),pitch:0,eyeY:EYE_HEIGHT},
        bots:[], tracers:[], projectiles:[], bursts:[], impacts:[], scoped:false, elapsedMs:0, time:0, firing:0, walking:0, reloading:0,
        slot:1,inventory:loadout(royale), hp:100,ammo:24,maxAmmo:24,score:0,enemyScore:0,targetScore: options.mode==='precision' ? 10 : SKIRMISH_GOAL,
        remaining:royale ? ROYALE_LIMIT : options.mode === 'precision' ? 0 : SKIRMISH_LIMIT, mode:options.mode,
        players:count+1,aliveCount:count+1,placement:0,
        botColor:['classic','squad','cyan','violet'].includes(config.botColor) ? config.botColor : 'classic',
        stridePhase:0,deathAge:null,headshotKills:0,gunKills:0,equipFrom:RIFLE,equipProgress:1,lastUseTime:null,shotSequence:0,
        zone:royale ? {x:center.x,z:center.z,radius:startRadius,startRadius,damage:0} : null,
        hitMarker:0,damageFlash:0,shots:0,hits:0,accuracy:0,respawning:0
      };
      activeMs=0;completionMs=null;nextImpactId=0;ending=false;outroLeft=0;
      reloadLeft=0;gunReloadSlot=0;cooldown=0;respawnLeft=0;shield=2.7;
      elevation=0;verticalSpeed=0;walked=0;nextZonePulse=1;alive=true;pathFields.clear();
      for (let i=0;i<count;i++) {
        const bot={id:i};spawnBot(bot,i===0,starts?.[i+1]);state.bots.push(bot);
      }
      resume();renderer.render(state);
      if (callbacks.onFrame) callbacks.onFrame(state);
    }
    function reload() {
      if (!active || ending || state.hp<=0 || reloadLeft>0 || !magazines[state.slot]) return;
      const item=state.inventory[state.slot];
      if (item.ammo>=item.maxAmmo || item.reserveMags===0) return;
      state.scoped=false;state.equipProgress=1;gunReloadSlot=state.slot;reloadLeft=reloadSeconds[state.slot];state.reloading=.001;
      emit('reload',{slot:state.slot});
    }
    function refill(item) {
      if (item.reserveMags===0 || item.ammo===item.maxAmmo) return;
      if (item.reserveMags>0) item.reserveMags--;
      item.ammo=item.maxAmmo;
    }
    function tracer(x, y, z, tx, ty, tz, enemy) {
      state.tracers.push({x, y, z, tx, ty, tz, life: 1, enemy});
    }
    function damage(target, amount, owner, slot, zone) {
      if (!state.zone && (state.score>=state.targetScore || state.enemyScore>=state.targetScore)) return false;
      if (amount<=0 || (state.zone && (state.aliveCount<=1 || state.hp<=0))) return false;
      if (target.id===PLAYER) {
        if (state.hp<=0 || shield>0) return false;
        state.hp=Math.max(0,state.hp-amount);state.damageFlash=1;
        if (state.hp>0) {emit('damage');return true;}
        state.enemyScore++;state.scoped=false;state.deathAge=0;
        eyeAtDeath=state.player.eyeY;state.walking=0;
        if (state.zone) {
          state.placement=state.aliveCount;
          state.aliveCount--;
        } else {
          respawnLeft=RESPAWN_TIME;state.respawning=1;
        }
        state.firing=0;reloadLeft=0;gunReloadSlot=0;state.reloading=0;
        emit('death');
      } else {
        if (!target.alive) return false;
        target.hp=Math.max(0,target.hp-amount);target.hit=1;target.lastDamageAt=state.time;
        if (target.healProgress>0) {
          target.healProgress=0;target.healRetry=state.time+1.2;
        }
        if (owner!=null && owner!==target.id) target.attacker=owner;
        if (target.hp>0) return true;
        target.alive=false;target.deathAge=0;
        if (state.zone) state.aliveCount--;
        else target.respawnIn=options.mode==='precision'?.62:1.65;
        if (owner===PLAYER) {
          if (magazines[slot]) {
            state.gunKills++;
            if (zone==='head') state.headshotKills++;
          }
          state.score++;emit('kill');
          if (options.mode==='precision' && state.score===state.targetScore) completionMs=elapsedMs();
        }
      }
      if (owner!=null && owner!==target.id) {
        if (owner!==PLAYER) state.bots[owner].kills++;
        if (state.zone) {
          const bag=owner===PLAYER ? state.inventory : state.bots[owner].inventory;
          for (const slot of gunSlots) bag[slot].reserveMags++;
          bag[GRENADE].ammo++;
          if (owner===PLAYER) syncSlot();
        }
      }
      return true;
    }
    function confirmHit() {
      state.hitMarker=1;state.hits++;
      state.accuracy=Math.round(100*state.hits/Math.max(1,state.shots));
      emit('hit');
    }
    function aimVector(p) {
      const cos=Math.cos(p.pitch);
      return {x:Math.sin(p.yaw)*cos,y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*cos};
    }
    function traceAttack(actor, dir, slot) {
      const byPlayer=actor.id===PLAYER, melee=slot===KNIFE;
      const origin={x:actor.x,y:byPlayer ? actor.eyeY : 1.42,z:actor.z};
      const reach=melee ? 2.35 : MAX_RANGE;
      const wall={boxIndex:-1};
      let distance=walls(origin.x,origin.y,origin.z,dir.x,dir.y,dir.z,reach,wall);
      let hit=null;
      const actors=byPlayer ? state.bots : state.zone ? [state.player,...state.bots] : [state.player];
      for (const other of actors) {
        if (other===actor || !targetAlive(other)) continue;
        const contact=actorHit(origin,dir,other,distance,melee ? .12 : 0);
        if (contact) {hit=contact;distance=contact.distance;}
      }
      if (!melee) {
        const x=origin.x+dir.x*distance, y=origin.y+dir.y*distance, z=origin.z+dir.z*distance;
        tracer(origin.x+dir.x*.35,origin.y-.12,origin.z+dir.z*.35,x,y,z,!byPlayer);
        if (!hit && wall.boxIndex>=0 && distance>.001) {
          state.impacts.push({...wall,x,y,z,id:++nextImpactId});
          if (state.impacts.length>96) state.impacts.shift();
        }
      }
      if (!hit) return;
      const power=melee ? (hit.target.id===PLAYER ? state.hp : hit.target.hp) : damageByZone[slot][hit.zone];
      if (damage(hit.target,power,actor.id,slot,hit.zone) && byPlayer) {
        state.lastHitZone=hit.zone;
        confirmHit();
      }
    }
    function launchOrb(actor,dir) {
      const height=actor.id===PLAYER ? actor.eyeY-.12 : 1.40;
      state.projectiles.push({x:actor.x,y:height,z:actor.z,vx:dir.x*14,vy:dir.y*10+3,vz:dir.z*14,
        owner:actor.id,enemy:actor.id!==PLAYER,explodesAt:state.time+FUSE_SECONDS,updatedAt:state.time,remaining:FUSE_SECONDS,stuck:false});
    }
    function explode(orb) {
      state.bursts.push({x:orb.x,y:orb.y,z:orb.z,life:1,radius:5,enemy:orb.enemy});
      nearbySound('explosion',orb,{gain:1.12});
      let confirmed=false;
      const victims=orb.enemy && !state.zone ? [state.player] : [...state.bots,state.player];
      for (const target of victims) {
        const isPlayer=target.id===PLAYER;
        if (isPlayer ? state.hp<=0 || options.mode==='precision' : !target.alive) continue;
        if (target.id===orb.owner && !state.zone) continue;
        const height=isPlayer ? target.eyeY-.35 : 1.05;
        const d=Math.hypot(target.x-orb.x,height-orb.y,target.z-orb.z);
        if (d>=5 || !sees(orb.x,orb.y,orb.z,target.x,height,target.z)) continue;
        if (damage(target,Math.ceil(100*(1-.70*d/5)),orb.owner) && !orb.enemy && !isPlayer) confirmed=true;
      }
      if (confirmed) confirmHit();
    }
    function updateOrbs() {
      for (let i=state.projectiles.length-1;i>=0;i--) {
        const orb=state.projectiles[i];
        const until=Math.min(state.time,orb.explodesAt);
        const dt=until-orb.updatedAt;
        orb.updatedAt=until;
        if (!orb.stuck && dt>0) {
          orb.vy-=8*dt;
          const dx=orb.vx*dt,dy=orb.vy*dt,dz=orb.vz*dt,len=Math.hypot(dx,dy,dz);
          const wall=walls(orb.x,orb.y,orb.z,dx/len,dy/len,dz/len,len);
          const t=Math.min(1,Math.max(0,(wall-.035)/len));
          if (wall<len-.001) orb.stuck=true;
          const step=orb.stuck?t:1;
          orb.x=clamp(orb.x+dx*step,.12,world.width-.12);
          orb.z=clamp(orb.z+dz*step,.12,world.depth-.12);
          orb.y=Math.max(.16,orb.y+dy*step);
          if (orb.y<=.16) orb.stuck=true;
        }
        orb.remaining=Math.max(0,orb.explodesAt-state.time);
        if (orb.remaining<=0) {state.projectiles.splice(i,1);explode(orb);}
      }
    }
    function useItem() {
      if (!active || state.hp<=0 || cooldown>0 || reloadLeft>0 || finished()) return;
      const slot=state.slot, item=state.inventory[slot], p=state.player;
      if (item.ammo===0) {if (magazines[slot]) reload();return;}
      if (slot===MEDKIT) {
        if (state.hp>=100 || !state.zone) return;
        state.hp=Math.min(100,state.hp+50);item.ammo--;syncSlot();cooldown=.65;
        state.equipProgress=1;state.shotSequence++;state.lastUseTime=state.time;state.firing=1;emit('heal',{slot});return;
      }
      if (item.ammo>0) item.ammo--;
      state.shots++;state.accuracy=Math.round(100*state.hits/state.shots);
      state.equipProgress=1;state.shotSequence++;state.lastUseTime=state.time;state.firing=1;syncSlot();
      const dir=aimVector(p);
      if (slot===GRENADE) {
        cooldown=.48;launchOrb(p,dir);emit('throw',{slot});
      } else {
        cooldown=refireSeconds[slot];emit(slot===KNIFE?'slash':'shot',{slot});
        traceAttack(p,dir,slot);
        if (magazines[slot] && item.ammo===0) reload();
      }
    }

    function advancePlayer(dt) {
      const p = state.player;
      let side = moveX + Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
      let ahead = moveZ + Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
      const magnitude = Math.hypot(side, ahead);
      if (magnitude > 1) { side /= magnitude; ahead /= magnitude; }
      const speed = touchSprint || keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6.2 : 4.45;
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      const oldX=p.x, oldZ=p.z, grounded=elevation===0;
      move(p, (ahead * sin + side * cos) * speed * dt, (-ahead * cos + side * sin) * speed * dt);
      if (jumpQueued && grounded) {
        verticalSpeed=5.4;emit('jump',{surface,gain:1,pan:0});
      }
      jumpQueued = false;
      verticalSpeed -= 16.8 * dt;
      elevation = Math.max(0, elevation + verticalSpeed * dt);
      if (elevation === 0) {
        if (!grounded) emit('land',{surface,gain:1,pan:0});
        verticalSpeed=0;
      }
      const distance = grounded && elevation===0 ? Math.hypot(p.x-oldX,p.z-oldZ) : 0;
      const speedRatio = Math.min(1.4, distance/(4.45*dt));
      state.walking += (speedRatio-state.walking)*Math.min(1,dt*10);
      state.stridePhase = (state.stridePhase + Math.PI*distance/1.78) % (Math.PI*2);
      p.eyeY = EYE_HEIGHT + elevation + Math.sin(state.stridePhase*2) * state.walking * .025;
      if (grounded && elevation === 0) {
        walked+=distance;
        if (walked>=1.78) {walked%=1.78;emit('footstep',{surface,gain:1,pan:0});}
      }
      if (state.slot===RIFLE && (mouseFire || touchFire)) useItem();
    }
    function respawnPlayer() {
      const p = state.player;
      let best = -Infinity, chosen = initialSpawn;
      for (const point of [initialSpawn, ...world.spawns]) {
        if (!free(point.x, point.z)) continue;
        const distance = state.bots.reduce((d, bot) => bot.alive ? Math.min(d, Math.hypot(point.x - bot.x, point.z - bot.z)) : d, MAX_RANGE);
        const rank = Math.min(distance, 20) + (point === initialSpawn ? 1 : 0);
        if (rank > best) { best = rank; chosen = point; }
      }
      const cx = world.width * .5, cz = world.depth * .5;
      Object.assign(p, {x:chosen.x,z:chosen.z,yaw:chosen.yaw ?? Math.atan2(cx-chosen.x,chosen.z-cz),pitch:0,eyeY:EYE_HEIGHT});
      elevation = 0; verticalSpeed = 0; shield = 2.7; reloadLeft = 0;
      state.inventory=loadout(false);state.scoped=false;state.slot=RIFLE;syncSlot();state.hp=100;state.respawning=0;state.reloading=0;
      state.equipFrom=RIFLE;state.equipProgress=1;state.lastUseTime=null;
      walked=0;gunReloadSlot=0;state.deathAge=null;state.stridePhase=0;state.walking=0;
      emit('respawn');
    }
    function targetAlive(target) {
      return target && (target.id===PLAYER ? state.hp>0 : target.alive);
    }
    function canSee(bot,target) {
      return sees(bot.x,1.42,bot.z,target.x,target.id===PLAYER?target.eyeY:1.42,target.z);
    }
    function setDestination(bot,point) {
      bot.destination=point;
      const goal=point?navCell(point.x,point.z):-1;
      if (goal!==bot.goal) {bot.goal=goal;bot.node=-1;}
    }
    function followPath(bot,dt) {
      if (bot.goal<0) return;
      const dist=pathsTo(bot.goal);
      let next=bot.node;
      if (next<0 || Math.hypot(worldX(next)-bot.x,worldZ(next)-bot.z)<.12) {
        const here=navCell(bot.x,bot.z);
        if (here<0 || dist[here]<0) return;
        next=here;
        for (const offset of [-cols,cols,1,-1]) {
          const n=here+offset;
          if (Math.abs(offset)===1 && Math.floor(n/cols)!==Math.floor(here/cols)) continue;
          if (dist[n]>=0 && dist[n]<dist[next]) next=n;
        }
        bot.node=next;
      }
      const dx=worldX(next)-bot.x,dz=worldZ(next)-bot.z,d=Math.hypot(dx,dz);
      if (d<.03) return;
      const beforeX=bot.x,beforeZ=bot.z,step=Math.min(d,bot.speed*dt);
      move(bot,dx/d*step,dz/d*step);
      if (!bot.visible) bot.yaw=Math.atan2(dx,-dz);
      if (Math.hypot(bot.x-beforeX,bot.z-beforeZ)<.001) bot.node=-1;
    }
    function findCover(bot,threat) {
      let best=null,rank=Infinity;
      const angle=Math.atan2(bot.z-threat.z,bot.x-threat.x);
      for (const length of [2.9,5.4,7.1]) {
        for (const turn of [0,.8,-.8,1.6,-1.6]) {
          const x=bot.x+Math.cos(angle+turn)*length,z=bot.z+Math.sin(angle+turn)*length;
          if (!free(x,z) || (state.zone && Math.hypot(x-state.zone.x,z-state.zone.z)>state.zone.radius)) continue;
          if (sees(x,1.42,z,threat.x,1.42,threat.z)) continue;
          const cost=length+Math.abs(turn)*.75;
          if (cost<rank) {rank=cost;best={x,z};}
        }
      }
      return best;
    }
    function planBot(bot) {
      bot.thinkIn=between(.28,.46)*(options.difficulty==='hell'?.74:1);
      let best=null, visible=false, rank=-Infinity;
      const candidates=state.zone?[state.player,...state.bots]:[state.player];
      for (const candidate of candidates) {
        if (candidate===bot || !targetAlive(candidate)) continue;
        const d=flatDistance(bot,candidate);
        const seen=d<38 && canSee(bot,candidate);
        let value=-d+(seen?50:0);
        if (candidate===bot.target) value+=1.7;
        if (candidate.id===bot.attacker) value+=3.5;
        if (value>rank) {rank=value;best=candidate;visible=seen;}
      }
      bot.target=best;bot.visible=visible;
      if (state.zone && flatDistance(bot,state.zone)>state.zone.radius-1.7) {
        bot.retreat=0;setDestination(bot,state.zone);return;
      }
      if (bot.retreat>0 && bot.destination) return;
      if (!best) {setDestination(bot,null);return;}
      const needsCare=state.zone && bot.hp<=66 && bot.inventory[MEDKIT].ammo>0;
      if (visible && (needsCare || (bot.hit>.1 && tier.pace>=1.7)) && flatDistance(bot,best)>3) {
        const shelter=findCover(bot,best);
        if (shelter) {
          bot.retreat=between(.85,1.65);
          setDestination(bot,shelter);return;
        }
      }
      if (!visible) {
        setDestination(bot,best);return;
      }
      setDestination(bot,null);
    }
    function equipBot(bot,slot) {
      if (bot.slot===slot) return;
      const previousSlot=bot.slot;
      bot.equipFrom=bot.equipProgress<.45 ? bot.equipFrom : previousSlot;
      bot.slot=slot;bot.equipProgress=0;bot.reloadIn=0;bot.reloadWeapon=0;
      nearbySound('equip',bot,{gain:.34,slot,previousSlot,source:bot.id});
    }
    function botWeapon(bot,distance) {
      if (distance<(bot.slot===KNIFE?2.35:1.95)) return KNIFE;
      const bag=bot.inventory;
      const sightline=bot.id%3===0 ? 14 : 19;
      const longRange=distance>(sightline-(bot.slot===SNIPER?3:0));
      const sidearmRange=bot.id%3===1 ? 9 : 5.5;
      const closeRange=distance<sidearmRange+(bot.slot===PISTOL?1.5:0);
      let order;
      if (longRange) order=[SNIPER,RIFLE,PISTOL];
      else if (closeRange || (bag[RIFLE].ammo<3 && distance<11)) order=[PISTOL,RIFLE,SNIPER];
      else order=[RIFLE,PISTOL,SNIPER];
      return order.find(slot=>bag[slot].ammo>0) || order.find(slot=>bag[slot].reserveMags!==0) || KNIFE;
    }
    function useBotMedkit(bot,target,d,dt) {
      if (!state.zone || bot.inventory[MEDKIT].ammo<=0) return false;
      const exposed=flatDistance(bot,state.zone)>state.zone.radius ||
        (bot.visible && target && d<11);
      if (bot.healProgress>0) {
        if (exposed) {
          bot.healProgress=0;bot.healRetry=state.time+1.2;
          return false;
        }
        bot.healProgress=Math.min(1,bot.healProgress+dt/HEAL_SECONDS);
        if (bot.healProgress>=1) {
          bot.inventory[MEDKIT].ammo--;bot.hp=Math.min(100,bot.hp+50);
          bot.healProgress=0;bot.healRetry=state.time+1;
          nearbySound('heal',bot,{gain:.5,slot:MEDKIT,source:bot.id});
        }
        return true;
      }
      if (exposed || bot.hp>66 || state.time<bot.healRetry ||
          state.time-bot.lastDamageAt<.75 || state.time<bot.handUntil) return false;
      if (bot.visible && (bot.retreat>0 || d<17)) return false;
      equipBot(bot,MEDKIT);
      bot.healProgress=.001;
      return true;
    }
    function botReload(bot,d,dt) {
      const slot=bot.slot,item=bot.inventory[slot];
      if (!magazines[slot] || item.reserveMags===0) return false;
      if (bot.reloadIn>0) {
        // A loaded sidearm is available immediately when someone closes in.
        if (bot.visible && d<8 && botWeapon(bot,d)!==slot) return false;
        bot.reloadIn=Math.max(0,bot.reloadIn-dt);
        if (!bot.reloadIn) {
          refill(item);bot.reloadWeapon=0;
          nearbySound('reloaded',bot,{gain:.32,slot,source:bot.id});
        }
        return true;
      }
      if (item.ammo>0 && (bot.visible || item.ammo>item.maxAmmo*.45)) return false;
      bot.reloadIn=reloadSeconds[slot];bot.reloadWeapon=slot;
      nearbySound('reload',bot,{gain:.37,slot,source:bot.id});
      return true;
    }
    function attack(bot,target,d) {
      if (bot.fireIn>0 || d>35 || !targetAlive(target) || !canSee(bot,target)) return;
      const isPlayer=target.id===PLAYER;
      if (isPlayer && shield>0) return;
      const dx=target.x-bot.x,dz=target.z-bot.z;
      const nx=dx/Math.max(.01,d),nz=dz/Math.max(.01,d);
      if (state.time>=bot.nextOrb && d>=7 && d<15 && bot.inventory[GRENADE].ammo>0) {
        equipBot(bot,GRENADE);bot.handUntil=state.time+.65;bot.inventory[GRENADE].ammo--;
        bot.nextOrb=state.time+between(11,19);
        launchOrb(bot,{x:nx*Math.min(1,d/14),y:.05,z:nz*Math.min(1,d/14)});
        nearbySound('throw',bot,{gain:.46,slot:GRENADE,source:bot.id});
        bot.flash=1;bot.fireIn=1.4;return;
      }
      const slot=bot.slot;
      if (slot===KNIFE && d>2.35) return;
      if (magazines[slot]) {
        if (bot.inventory[slot].ammo===0) return;
        bot.inventory[slot].ammo--;
      }
      const interval=slot===KNIFE ? .61 : slot===SNIPER ? 1.65 : slot===PISTOL ? 1.12 : 1;
      bot.fireIn=tier.gap*between(.78,1.2)*interval;
      const chance=tier.accuracy*(d>18?.78:1)*(isPlayer && elevation>.55?.70:1);
      const miss=slot!==KNIFE && Math.random()>chance ? between(.68,1.65)*bot.walkDir : 0;
      const heightRoll=Math.random(), height=heightRoll<.10 ? 1.65 : heightRoll<.28 ? .43 : 1.18;
      const tx=dx-nz*miss, tz=dz+nx*miss, ty=(isPlayer?elevation:0)+height-1.42;
      const len=Math.max(.01,Math.hypot(tx,ty,tz));
      bot.flash=1;
      nearbySound(slot===KNIFE?'slash':'enemyShot',bot,{gain:.62,slot});
      traceAttack(bot,{x:tx/len,y:ty/len,z:tz/len},slot);
    }
    function stepBot(bot,dt) {
      if (!bot.alive) {
        bot.deathAge+=dt;
        if (!state.zone) {
          bot.respawnIn-=dt;
          if (bot.respawnIn<=0) spawnBot(bot,false);
        }
        return;
      }
      bot.equipProgress=Math.min(1,bot.equipProgress+dt/EQUIP_SECONDS);
      bot.hit=Math.max(0,bot.hit-dt*3.3);
      bot.flash=Math.max(0,bot.flash-dt*8);
      bot.phase+=dt*(options.mode==='precision'?2.2:5);
      bot.wake-=dt;
      if (bot.wake>0) return;
      if (options.mode==='precision') {
        const dx=state.player.x-bot.x,dz=state.player.z-bot.z,d=Math.max(.01,Math.hypot(dx,dz));
        bot.yaw=Math.atan2(dx,-dz);
        if (options.difficulty!=='easy') {
          const shift=Math.cos(bot.phase*.62)*dt*bot.speed*.58;
          move(bot,-dz/d*shift,dx/d*shift);
        }
        return;
      }
      bot.fireIn-=dt;bot.retreat-=dt;bot.thinkIn-=dt;
      if (bot.thinkIn<=0 || !targetAlive(bot.target)) planBot(bot);
      const target=bot.target;
      const dx=target ? target.x-bot.x : 0, dz=target ? target.z-bot.z : 0;
      const d=Math.max(.01,Math.hypot(dx,dz));
      if (useBotMedkit(bot,target,d,dt)) return;
      if (bot.destination) followPath(bot,dt);
      if (!targetAlive(target)) return;
      bot.yaw=Math.atan2(dx,-dz);
      const handBusy=state.time<bot.handUntil;
      let reloading=false;
      if (!handBusy) {
        const next=botWeapon(bot,d);
        if (!bot.reloadIn || (bot.visible && d<8 && next!==bot.slot)) {
          // When hidden, finish topping up the current gun before switching.
          const current=bot.inventory[bot.slot];
          const service=!bot.visible && magazines[bot.slot] && current.reserveMags!==0 &&
            current.ammo<=current.maxAmmo*.45;
          if (!service) equipBot(bot,next);
        }
        reloading=botReload(bot,d,dt);
      }
      if (!bot.visible) return;
      if (!bot.destination) {
        bot.switchIn-=dt;
        if (bot.switchIn<=0) {bot.walkDir*=-1;bot.switchIn=between(.75,2.1);}
        const nx=dx/d,nz=dz/d;
        let forward=d>11?.92:d<3.8 && bot.slot!==KNIFE?-.65:.05;
        if (bot.slot===SNIPER) forward=d>24?.35:d<16?-.55:0;
        if (bot.slot===KNIFE) forward=d>1.25?1:0;
        let side=bot.walkDir*(d>15?.18:.60);
        for (const other of state.bots) {
          if (other===bot || !other.alive) continue;
          const bx=bot.x-other.x,bz=bot.z-other.z,separation=Math.hypot(bx,bz);
          if (separation>=1.05 || separation<.01) continue;
          side+=(bx*-nz+bz*nx)/separation*.8;
          forward+=(bx*nx+bz*nz)/separation*.65;
        }
        move(bot,(nx*forward-nz*side)*bot.speed*dt,(nz*forward+nx*side)*bot.speed*dt);
      }
      if (!handBusy && !reloading && bot.equipProgress>=.6) attack(bot,target,d);
    }
    function updateZone() {
      const zone=state.zone;
      const progress=clamp((state.time-12)/(ROYALE_LIMIT-12),0,1);
      zone.radius=zone.startRadius*(1-progress)+.60*progress;
      zone.damage=4+Math.floor(15*progress);
      if (state.time>=nextZonePulse && state.aliveCount>1) {
        nextZonePulse+=1;
        const exposed=[state.player,...state.bots].filter(targetAlive)
          .filter(actor=>flatDistance(actor,zone)>zone.radius)
          .sort((a,b)=>flatDistance(b,zone)-flatDistance(a,zone));
        for (const actor of exposed) {
          if (state.aliveCount<=1 || state.hp<=0) break;
          damage(actor,zone.damage,null);
        }
      }
      if (state.remaining<=.0001 && state.aliveCount>1 && state.hp>0) {
        // Final collapse advances from the edge inwards, so the most central survivor wins.
        const survivors=[state.player,...state.bots].filter(targetAlive).sort((a,b)=>
          flatDistance(b,zone)-flatDistance(a,zone) || (a.id===PLAYER?state.hp:a.hp)-(b.id===PLAYER?state.hp:b.hp) || b.id-a.id);
        for (const actor of survivors.slice(0,-1)) {
          damage(actor,100,null);
          if (state.hp<=0) break;
        }
      }
    }
    function advancePlayerFall(dt) {
      state.deathAge+=dt;
      const progress=clamp(state.deathAge/FINAL_FALL_SECONDS,0,1);
      const drop=progress*progress*(3-2*progress);
      state.player.eyeY=eyeAtDeath+(.46-eyeAtDeath)*drop;
    }
    function fadeFeedback(dt) {
      state.damageFlash = Math.max(0, state.damageFlash - dt * 2.4);
      state.hitMarker = Math.max(0, state.hitMarker - dt * 3.8);
      state.firing = Math.max(0, state.firing - dt * 10);
    }
    function step(dt) {
      state.time += dt; state.remaining = Math.max(0, state.remaining - dt);
      cooldown = Math.max(0, cooldown - dt); shield = Math.max(0, shield - dt);
      fadeFeedback(dt);
      state.equipProgress=Math.min(1,state.equipProgress+dt/EQUIP_SECONDS);
      if (reloadLeft>0) {
        reloadLeft=Math.max(0,reloadLeft-dt);
        state.reloading=reloadLeft>0 ? 1-reloadLeft/reloadSeconds[gunReloadSlot] : 0;
        if (!reloadLeft) {
          refill(state.inventory[gunReloadSlot]);syncSlot();emit('reloaded',{slot:gunReloadSlot});gunReloadSlot=0;
        }
      }
      if (respawnLeft > 0) {
        respawnLeft = Math.max(0, respawnLeft - dt); state.respawning = respawnLeft / RESPAWN_TIME;
        advancePlayerFall(dt);
        if (respawnLeft === 0) respawnPlayer();
      } else advancePlayer(dt);
      for (const bot of state.bots) {
        const oldX=bot.x,oldZ=bot.z;
        stepBot(bot,dt);
        if (bot.alive && Math.hypot(bot.x-oldX,bot.z-oldZ)<1) {
          bot.footDistance+=Math.hypot(bot.x-oldX,bot.z-oldZ);
          if (bot.footDistance>=1.85) {
            bot.footDistance%=1.85;nearbySound('footstep',bot,{surface,gain:.34,source:bot.id});
          }
        }
      }
      updateOrbs();
      if (state.zone) updateZone();
      fadeTraces(dt);
    }
    function fadeTraces(dt) {
      for (let i=state.bursts.length-1;i>=0;i--) {
        state.bursts[i].life-=dt*2.9;
        if (state.bursts[i].life<=0) state.bursts.splice(i,1);
      }
      for (let i = state.tracers.length - 1; i >= 0; i--) {
        const tr = state.tracers[i]; tr.life -= dt * 9;
        if (tr.life <= 0) state.tracers.splice(i, 1);
      }
    }
    function finished() {
      if (options.mode==='precision') return state.score>=state.targetScore;
      if (state.zone) return state.hp<=0 || state.aliveCount<=1;
      return state.remaining <= .0001 || (options.mode === 'skirmish' && (state.score >= state.targetScore || state.enemyScore >= state.targetScore));
    }
    function frame(now) {
      if (!active || !alive) return;
      const stamp = generation;
      let elapsed = clamp((now - lastTime) / 1000, 0, .4);
      lastTime = now;
      if (ending) {
        // Let the last defeat play out while scores, match time and AI stay frozen.
        outroLeft-=elapsed;
        fadeFeedback(elapsed);
        fadeTraces(elapsed);
        if (state.deathAge!==null) advancePlayerFall(elapsed);
        for (const bot of state.bots) if (bot.deathAge!==null) bot.deathAge+=elapsed;
      } else {
        while (elapsed > .000001 && !finished()) {
          const dt = Math.min(.035, elapsed);
          step(dt); elapsed -= dt;
        }
        state.elapsedMs=elapsedMs();
        if (finished()) {
          ending=true;
          let youngest=state.deathAge ?? FINAL_FALL_SECONDS;
          for (const bot of state.bots) if (bot.deathAge!==null) youngest=Math.min(youngest,bot.deathAge);
          outroLeft=Math.max(0,FINAL_FALL_SECONDS-youngest);
        }
      }
      renderer.render(state);
      if (callbacks.onFrame) callbacks.onFrame(state);
      if (!active || stamp !== generation) return;
      if (ending && outroLeft<=0) {
        pause(); alive = false;
        if (callbacks.onEnd) callbacks.onEnd({
          rulesVersion:4, durationMs:Math.max(1,state.elapsedMs),
          score:state.score, enemyScore:state.enemyScore,
          won:state.zone ? state.hp>0 : options.mode==='precision' ? state.score===state.targetScore : state.score>state.enemyScore,
          placement:state.zone ? state.placement || 1 : 0,players:state.players,
          mode:options.mode, accuracy:state.accuracy, shots:state.shots, hits:state.hits,
          headshotKills:state.headshotKills, gunKills:state.gunKills
        });
      } else frameId = requestAnimationFrame(frame);
    }
    function look(dx, dy) {
      if (!active || ending || state.hp<=0 || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const p = state.player, gain = options.sensitivity * .00240 * (state.scoped ? .30 : 1);
      p.yaw += clamp(dx, -300, 300) * gain;
      p.pitch = clamp(p.pitch - clamp(dy,-300,300) * gain, -1.30, 1.30);
    }
    function toggleScope() {
      if (active && !ending && state.hp>0 && !reloadLeft && state.slot===SNIPER) state.scoped=!state.scoped;
    }
    function setInput(action, value) {
      if (!active) return;
      switch (action) {
        case 'moveX': moveX = clamp(Number(value) || 0, -1, 1); break;
        case 'moveZ': moveZ = clamp(Number(value) || 0, -1, 1); break;
        case 'fire': if (value && !touchFire) useItem(); touchFire=!!value; break;
        case 'slot': selectSlot(Number(value)); break;
        case 'scope': if (value) toggleScope(); break;
        case 'sprint': touchSprint=!!value; break;
        case 'jump': if (value) jumpQueued = true; break;
      }
    }
    function listen(target, type, handler) {
      target.addEventListener(type,handler);
      listeners.push(() => target.removeEventListener(type,handler));
    }
    const controls = new Set(['KeyW','KeyA','KeyS','KeyD','KeyR','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','ShiftLeft','ShiftRight','Escape']);
    for (let i=1;i<=6;i++) {controls.add('Digit'+i);controls.add('Numpad'+i);}
    listen(window,'keydown', event => {
      if (!active || !controls.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (event.code === 'Escape') { implicitPause(); return; }
      if (/^(Digit|Numpad)[1-6]$/.test(event.code)) { if (!event.repeat) selectSlot(Number(event.code.slice(-1))); return; }
      keys.add(event.code);
      if (event.code === 'KeyR' && !event.repeat) reload();
      if (event.code === 'Space' && !event.repeat) jumpQueued = true;
    });
    listen(window,'keyup', e => { keys.delete(e.code); });
    listen(canvas,'pointerdown', e => {
      if (!active || e.pointerType === 'touch' || (e.button !== 0 && e.button !== 2)) return;
      e.preventDefault(); mouseX = e.clientX; mouseY = e.clientY;
      if (e.button === 2) { dragAim = true; toggleScope(); return; }
      if (options.sound) sound.enable();
      requestLock(); if (!mouseFire) useItem(); mouseFire = true;
    });
    listen(window,'pointerup', e => {
      if (e.pointerType === 'touch') return;
      if (e.button === 2) dragAim = false;
      if (e.button === 0) mouseFire = false;
    });
    listen(window,'pointercancel', () => { mouseFire = false; dragAim = false; mouseX = null; mouseY = null; });
    listen(document,'mousemove', e => {
      if (!active) return;
      if (document.pointerLockElement === canvas) look(e.movementX, e.movementY);
      else if (mouseFire || dragAim) {
        if (mouseX !== null) look(e.clientX - mouseX, e.clientY - mouseY);
        mouseX = e.clientX; mouseY = e.clientY;
      }
    });
    listen(document,'pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      const lost = lastLock && !locked;
      lastLock = locked;
      if (locked && !active) unlock();
      if (lost && active) implicitPause();
    });
    listen(window,'blur', implicitPause);
    listen(document,'visibilitychange', () => { if (document.hidden) implicitPause(); });
    listen(canvas,'contextmenu', e => { if (active) e.preventDefault(); });

    function destroy() {
      if (stopped) return;
      pause(); stopped = true; alive = false;
      listeners.forEach(remove => remove());
      sound.close();
      if (renderer.dispose) renderer.dispose();
    }
    return {start, pause, resume, destroy, reload, setInput, look};
  };
})();
