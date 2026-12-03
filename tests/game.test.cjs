const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const dist = path.join(__dirname, '..', 'dist');
const room = {
  width:48, depth:48, boxes:[], spawn:{x:20,z:25,yaw:0}, zoneCenter:{x:24,z:24}, id:'depot',
  spawns:[[5,5],[10,5],[15,5],[25,5],[32,8],[42,10],[8,37],[15,37],[27,37],[40,37],[45,30],[8,20]]
    .map(([x,z])=>({x,z}))
};

function simulation(seed=77, map=room) {
  const window = new EventTarget(), document = new EventTarget(), canvas = new EventTarget();
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32; };
  let clock=0, frame=null, state, result;
  const sounds=[];
  const context=vm.createContext({window,document,Math:math,performance:{now:()=>clock},
    requestAnimationFrame:cb=>{frame=cb;return 1;},cancelAnimationFrame:()=>{frame=null;}});
  for (const file of ['world.js','game.js']) {
    vm.runInContext(fs.readFileSync(path.join(dist,file),'utf8'),context);
  }
  window.ArenaRenderer=()=>({render(){},dispose(){}});
  window.ArenaAudio=()=>({enable(){},close(){},event:(type,params)=>sounds.push({type,params})});
  const world=typeof map==='string' ? window.ARENA_WORLDS[map] : map;
  const game=window.ArenaGame(canvas,world,{onFrame:s=>state=s,onEnd:r=>result=r});
  return {
    game, sounds, world, get state(){return state;}, get result(){return result;},
    start(mode,difficulty='normal',extra={}){game.start({mode,difficulty,sound:true,...extra});},
    advance(seconds,each=()=>{}) {
      const end=clock+seconds*1000;
      while (clock<end-.001 && frame) {
        clock=Math.min(end,clock+33);
        const next=frame;frame=null;next(clock);each(state);
      }
    },
    idle(seconds) {clock+=seconds*1000;},
    rightClick() {
      const e=new Event('pointerdown',{cancelable:true});
      Object.assign(e,{button:2,pointerType:'mouse',clientX:1,clientY:1});
      canvas.dispatchEvent(e);
      const up=new Event('pointerup'); Object.assign(up,{button:2,pointerType:'mouse'});
      window.dispatchEvent(up);
    },
    key(code) {
      const e=new Event('keydown',{cancelable:true});Object.assign(e,{code});
      window.dispatchEvent(e);
      const up=new Event('keyup');Object.assign(up,{code});window.dispatchEvent(up);
    },
    fire(){game.setInput('fire',true);game.setInput('fire',false);}
  };
}

function quiet(t) {
  t.state.bots.forEach((bot,i)=>Object.assign(bot,{x:3+i*2,z:3,wake:999}));
}
function aim(s,x,y,z) {
  const player=s.player;
  player.yaw=Math.atan2(x-player.x,player.z-z);
  player.pitch=Math.atan2(y-player.eyeY,Math.hypot(x-player.x,z-player.z));
}
function spare(s) {return [1,2,3].map(slot=>s.inventory[slot].reserveMags);}

test('six slots, independent magazines, scope inputs and reload cancellation',()=>{
  const t=simulation();t.start('royale','easy');const s=t.state;quiet(t);
  assert.deepEqual(spare(s),[5,2,2]);assert.equal(s.inventory[4].ammo,3);
  t.key('Numpad2');t.rightClick();assert(s.scoped);
  t.fire();assert.equal(s.ammo,4);t.game.reload();assert(!s.scoped);
  t.advance(.3);t.rightClick();assert(!s.scoped);t.key('Digit3');assert.equal(s.reloading,0);
  assert.equal(s.inventory[2].reserveMags,2);assert.equal(s.ammo,12);
  t.advance(1);t.fire();assert.equal(s.ammo,11);t.key('Digit2');
  t.game.setInput('scope',true);assert(s.scoped);t.key('Digit5');assert(!s.scoped);
  t.key('Numpad2');t.game.reload();t.advance(2);assert.equal(s.ammo,5);
  assert.deepEqual(spare(s),[5,1,2]);t.game.reload();t.advance(2);assert.equal(s.inventory[2].reserveMags,1);
  t.key('Digit6');assert.equal(s.ammo,2);t.fire();assert.equal(s.ammo,2);
  s.hp=35;t.fire();assert.equal(s.hp,85);assert.equal(s.ammo,1);
  t.advance(.8);t.fire();assert.equal(s.hp,100);assert.equal(s.ammo,0);
  t.game.destroy();
});

test('arcade modes have unlimited spare magazines and exactly one grenade per life',()=>{
  for (const mode of ['precision','skirmish']) {
    const t=simulation();t.start(mode,'easy');const s=t.state;quiet(t);
    assert.deepEqual(spare(s),[-1,-1,-1]);assert.equal(s.inventory[4].ammo,1);assert(!s.inventory[6]);
    t.key('Digit6');assert.equal(s.slot,1);t.fire();t.game.reload();t.advance(1.4);
    assert.equal(s.ammo,24);assert.equal(s.inventory[1].reserveMags,-1);
    t.key('Digit4');t.fire();assert.equal(s.projectiles.length,1);assert.equal(s.ammo,0);
    t.advance(.6);t.fire();assert.equal(s.projectiles.length,1);
    t.advance(.5);assert.equal(s.projectiles.length,0);assert(s.bursts.length);
    if (mode==='skirmish') {
      t.advance(2);s.hp=1;
      Object.assign(s.bots[0],{x:20,z:23.5,wake:0,fireIn:0,thinkIn:0});
      t.advance(3);assert(s.enemyScore>=1);assert.equal(s.inventory[4].ammo,1);
    }
    t.game.destroy();
  }
});

test('head, body and leg contacts use independent game values for all aimed weapons',()=>{
  for (const [slot,expected] of [[1,[65,36,25]],[2,[150,100,55]],[3,[45,24,16]],[5,[300,300,300]]]) {
    for (const [i,zone] of ['head','body','legs'].entries()) {
      const t=simulation();t.start('precision','easy');const s=t.state;quiet(t);
      const bot=s.bots[0]; Object.assign(bot,{x:20,z:slot===5?23:16,hp:300});
      aim(s,bot.x,[1.67,1.15,.20][i],bot.z);
      t.key('Digit'+slot);t.fire();
      assert.equal(s.lastHitZone,zone,'slot '+slot);assert.equal(300-bot.hp,expected[i]);
      assert.equal(s.impacts.length,0);t.game.destroy();
    }
  }
});

test('bullet impact records closest solid face and never pierces an actor or cover',()=>{
  const wall={x:20,z:15,w:7,d:2,h:4};
  const t=simulation(33,{...room,boxes:[wall]});t.start('precision','easy');const s=t.state;quiet(t);
  Object.assign(s.bots[0],{x:20,z:12,hp:100});
  t.fire();assert.equal(s.bots[0].hp,100);assert.equal(s.impacts.length,1);
  const mark=s.impacts[0];
  assert.equal(mark.boxIndex,0);assert.equal(mark.z,16);assert.equal(mark.nz,1);
  assert.equal(mark.nx,0);assert.equal(mark.ny,0);
  t.advance(.2);Object.assign(s.bots[0],{z:19});aim(s,20,1.1,19);
  t.fire();assert.equal(s.bots[0].hp,64);assert.equal(s.impacts.length,1);
  s.bots[0].x=3;aim(s,20,1.55,15);
  for (let i=0;i<115;i++) { t.advance(.15);if (s.reloading) t.advance(1.4);t.fire(); }
  assert.equal(s.impacts.length,96);assert(s.impacts[0].id>mark.id);
  t.game.destroy();
});

test('royale credits every credited elimination once and preserves loaded magazines',()=>{
  const t=simulation();t.start('royale','easy');const s=t.state;quiet(t);
  for(let i=0;i<2;i++) {
    Object.assign(s.bots[i],{x:20,z:16,hp:20});aim(s,20,1.15,16);
    t.advance(.2);t.fire();
    assert.equal(s.score,i+1);assert.deepEqual(spare(s),[6+i,3+i,3+i]);
    assert.equal(s.inventory[4].ammo,4+i);assert.equal(s.ammo,23-i);
    assert.equal(s.inventory[2].ammo,5);assert.equal(s.inventory[3].ammo,12);
  }
  t.game.destroy();
});

test('ten-elimination stopwatch excludes pauses, includes long frames and stops on the tenth elimination',()=>{
  const t=simulation();t.start('precision','easy');const s=t.state;quiet(t);
  t.advance(.25);t.game.pause();t.idle(11);t.game.resume();t.idle(100);t.advance(.02);
  assert(s.elapsedMs>=100260 && s.elapsedMs<100300);
  for(let i=0;i<10;i++){
    t.advance(.70);const bot=s.bots[i%3];assert(bot.alive);
    Object.assign(bot,{x:20,z:16,hp:34,wake:999});
    aim(s,20,1.2,16);t.fire();assert.equal(s.lastHitZone,'body');assert.equal(s.score,i+1);
    if(i<9) assert(!t.result);
  }
  t.idle(.8);t.advance(.02);
  assert.equal(t.result,undefined);
  assert.equal(s.elapsedMs,107270);t.advance(.65);
  assert(t.result.won);assert.equal(t.result.score,10);
  assert.equal(t.result.rulesVersion,4);assert.equal(t.result.durationMs,107270);
  assert.equal(t.result.gunKills,10);assert.equal(t.result.headshotKills,0);
  t.game.destroy();
});

test('footsteps require actual grounded movement and stop against solid cover',()=>{
  const map={...room,boxes:[{x:20,z:21,w:12,d:1,h:4}]};
  const t=simulation(55,map);t.start('precision','easy');
  const count=()=>t.sounds.filter(e=>e.type==='footstep' && e.params.gain===1).length;
  t.advance(.8);assert.equal(count(),0);
  t.game.setInput('moveZ',1);t.advance(1.3);assert(count()>0);
  const atWall=count(), phase=t.state.stridePhase;
  t.advance(1);assert.equal(count(),atWall);assert.equal(phase,t.state.stridePhase);assert(t.state.walking<.01);
  t.game.setInput('moveZ',0);t.key('Space');t.game.setInput('moveX',1);t.advance(.3);
  assert.equal(count(),atWall);
  t.game.destroy();
});

test('final zone produces a single survivor and a first-place result',()=>{
  const t=simulation();t.start('royale');const s=t.state;
  Object.assign(s.player,s.zone && {x:s.zone.x,z:s.zone.z});
  for (const b of s.bots) b.wake=999;
  t.advance(151);
  assert(t.result.won);assert.equal(t.result.placement,1);assert.equal(s.aliveCount,1);
  assert(s.zone.radius<s.zone.startRadius/2);
  t.game.destroy();
});

test('royale on all maps has autonomous rival targeting, weapon changes, and permanent eliminations',()=>{
  let duels=0,robotKills=0;const used=new Set();
  for (const [i,map] of ['depot','rainforest','desert','island','snow'].entries()) {
    const t=simulation(60+i,map);t.start('royale',['easy','normal','hard','expert','hell'][i]);
    const s=t.state,eliminated=new Set();
    t.advance(151,()=>{
      for (const b of s.bots) {
        if (b.target && b.target.id>=0) duels++;
        used.add(b.slot);
        if (!b.alive) eliminated.add(b.id);
        else assert(!eliminated.has(b.id),'Eliminated bot respawned');
      }
    });
    robotKills+=s.bots.reduce((total,b)=>total+b.kills,0);
    assert(t.result && t.result.placement>=1 && t.result.placement<=s.players);
    if (!t.result.won) assert.equal(t.result.placement,s.bots.filter(b=>b.alive).length+1);
    assert.equal(t.result.players,s.players);
    t.game.destroy();
  }
  assert(duels>0);assert(robotKills>0);
  assert(used.has(1) && used.has(2) && used.has(3),[...used].join(', '));
});

test('a grenade can finish a ten-target run with a single credited hit and a capped score',()=>{
  const t=simulation();t.start('precision','easy');const s=t.state;quiet(t);
  for (let i=0;i<9;i++) {
    t.advance(.7);
    Object.assign(s.bots[i%3],{x:20,z:16,hp:34,wake:999});
    aim(s,20,1.2,16);t.fire();
  }
  t.advance(.7);assert.equal(s.score,9);
  for (const [i,bot] of s.bots.entries()) Object.assign(bot,{x:20+i*.4,z:12.8,hp:30,wake:999});
  s.player.pitch=0;s.player.yaw=0;t.key('Digit4');t.fire();
  t.advance(1.7);assert.equal(t.result.score,10);assert.equal(t.result.shots,10);
  assert.equal(t.result.hits,10);assert.equal(t.result.won,true);
  assert.equal(t.result.gunKills,9);assert.equal(t.result.headshotKills,0);
  t.game.destroy();
});

test('royale bot earns all three spare magazines plus a grenade, environment damage awards no bounty',()=>{
  const t=simulation();t.start('royale','hell');const s=t.state;quiet(t);
  const [killer,victim]=s.bots;
  Object.assign(killer,{x:30,z:30,wake:0,thinkIn:0,fireIn:0});
  Object.assign(victim,{x:30,z:28.7,hp:1,wake:999});
  t.advance(.3);assert.equal(victim.alive,false);assert.equal(killer.kills,1);
  assert.deepEqual([1,2,3].map(slot=>killer.inventory[slot].reserveMags),[6,3,3]);assert.equal(killer.inventory[4].ammo,4);
  assert.deepEqual(spare(s),[5,2,2]);assert.equal(s.inventory[4].ammo,3);
  Object.assign(s.player,{x:s.zone.x,z:s.zone.z});
  for (const bot of s.bots) {bot.x=2;bot.z=2;bot.wake=999;}
  t.advance(151);assert(t.result.won);assert.equal(t.result.score,0);assert.deepEqual(spare(s),[5,2,2]);
  assert.equal(s.inventory[4].ammo,3);assert.equal(t.result.gunKills,0);t.game.destroy();
});

test('skirmish plays past the old score limit and ends at 16 or the five-minute clock',()=>{
  const t=simulation();t.start('skirmish','easy');const s=t.state;quiet(t);
  assert.equal(s.remaining,300);assert.equal(s.targetScore,16);
  for(let i=0;i<16;i++){
    t.advance(.70);
    const bot=s.bots[i%3];assert(bot.alive);
    Object.assign(bot,{x:20,z:16,hp:34,wake:999});
    aim(s,20,1.15,16);t.fire();assert.equal(s.score,i+1);
    assert.equal(t.result,undefined);
  }
  t.advance(.7);assert.equal(t.result.score,16);assert(t.result.won);t.game.destroy();
  const clock=simulation();clock.start('skirmish','easy');quiet(clock);
  clock.advance(181);assert.equal(clock.result,undefined);
  clock.advance(120);assert.equal(clock.result.score,0);assert.equal(clock.result.won,false);
  clock.game.destroy();
});

test('headshot rate uses only lethal firearm hits and defeated targets remain in the animation state',()=>{
  const t=simulation();t.start('skirmish','easy',{botColor:'squad'});const s=t.state;quiet(t);
  assert.equal(s.botColor,'squad');
  const [rifleVictim,knifeVictim,bodyVictim]=s.bots;
  Object.assign(rifleVictim,{x:20,z:16,hp:100});aim(s,20,1.67,16);t.fire();
  assert.equal(s.headshotKills,0);assert.equal(s.gunKills,0);
  t.advance(.2);t.fire();
  assert.equal(s.headshotKills,1);assert.equal(s.gunKills,1);assert.equal(rifleVictim.deathAge,0);
  t.advance(.24);t.fire();assert(rifleVictim.deathAge>=.23);assert.equal(s.gunKills,1);
  Object.assign(knifeVictim,{x:20,z:23,hp:10});t.advance(.2);
  t.key('Digit5');aim(s,20,1.67,23);t.fire();assert.equal(s.score,2);assert.equal(s.headshotKills,1);assert.equal(s.gunKills,1);
  Object.assign(bodyVictim,{x:20,z:18,hp:10});t.advance(.5);
  t.key('Digit3');aim(s,20,1.15,18);t.fire();
  assert.equal(s.score,3);assert.equal(s.headshotKills,1);assert.equal(s.gunKills,2);
  t.advance(1);assert(rifleVictim.alive);assert.equal(rifleVictim.deathAge,null);
  t.game.destroy();
});

test('a defeated player drops their viewpoint before the match ends and respawn resets the fall',()=>{
  for (const mode of ['skirmish','royale']) {
    const t=simulation();t.start(mode,'hell');const s=t.state;quiet(t);
    t.advance(3);s.hp=1;
    const killer=s.bots[0];
    Object.assign(s.player,{x:20,z:25});
    Object.assign(killer,{x:20,z:23.5,wake:0,fireIn:0,thinkIn:0});
    t.advance(.27);assert.equal(s.hp,0);assert(s.deathAge!==null);
    const y=s.player.eyeY;t.advance(.35);assert(s.player.eyeY<y-.15);assert.equal(t.result,undefined);
    t.advance(.6);
    if (mode==='royale') {assert.equal(t.result.won,false);assert.equal(t.result.gunKills,0);}
    else {assert(s.hp>0);assert.equal(s.deathAge,null);assert(s.player.eyeY>1.5);}
    t.game.destroy();
  }
});

test('royale shuffles collision-free spawn points and keeps every participant separated on five maps',()=>{
  for (const map of ['depot','rainforest','desert','island','snow']) {
    const t=simulation(800,map), playerStarts=new Set(), allOrders=new Set();
    // Restarting the same instance exercises replay as well as the first match.
    for(let round=0;round<8;round++) {
      t.start('royale','hell');
      const s=t.state, actors=[s.player,...s.bots];
      assert.equal(actors.length,12,map);
      const keys=actors.map(b=>b.x+'/'+b.z);
      assert.equal(new Set(keys).size,actors.length);
      playerStarts.add(keys[0]);allOrders.add(keys.join('|'));
      actors.forEach((a,i)=>{
        for(const b of actors.slice(0,i)) assert(Math.hypot(a.x-b.x,a.z-b.z)>=2.8,map);
        assert(t.world.boxes.every(box=>{
          const dx=Math.max(0,Math.abs(a.x-box.x)-box.w/2);
          const dz=Math.max(0,Math.abs(a.z-box.z)-box.d/2);
          return Math.hypot(dx,dz)>=.34;
        }));
      });
    }
    assert(playerStarts.size>=3,map);assert.equal(allOrders.size,8);
    t.game.destroy();
  }
});

test('a royale bot channels limited healing in cover and a fresh hit interrupts it',()=>{
  const wall={x:24,z:24,w:2,d:30,h:4};
  const t=simulation(910,{...room,boxes:[wall]});t.start('royale','normal');
  const s=t.state;quiet(t);
  Object.assign(s.player,{x:10,z:24});
  for(const other of s.bots) {other.x=8;other.z=8;}
  const b=s.bots[0];Object.assign(b,{x:28,z:24,hp:28,wake:0,fireIn:99});
  t.advance(.45);
  assert.equal(b.slot,6);assert(b.healProgress>.2 && b.healProgress<.5);
  assert.equal(b.hp,28);assert.equal(b.inventory[6].ammo,2);
  t.advance(1.1);assert.equal(b.hp,78);assert.equal(b.inventory[6].ammo,1);

  b.hp=54;t.advance(1.1);assert(b.healProgress>0);
  Object.assign(s.player,{x:31,z:24});aim(s,b.x,1.15,b.z);t.fire();
  assert.equal(b.healProgress,0);assert.equal(b.hp,18);
  t.advance(.45);assert.equal(b.inventory[6].ammo,1);assert.notEqual(b.slot,6);
  Object.assign(s.player,{x:10,z:24});t.advance(3);
  assert.equal(b.inventory[6].ammo,0);assert.equal(b.hp,68);
  b.hp=10;t.advance(3);assert.equal(b.hp,10);assert.equal(b.healProgress,0);
  t.game.destroy();
});

test('a skirmish bot switches for range, drawn sidearm, empty magazines and nearby melee',()=>{
  const t=simulation(941);t.start('skirmish','easy');const s=t.state;quiet(t);
  Object.assign(s.player,{x:20,z:32});
  const b=s.bots[0];
  const put=(distance,initial=false)=>{
    Object.assign(b,{x:20,z:32-distance,thinkIn:0,fireIn:99,nextOrb:99});
    if(initial) Object.assign(b,{wake:0,speed:0});
    t.advance(.32);
  };
  put(24,true);assert.equal(b.slot,2);
  put(10);assert.equal(b.slot,1);
  b.inventory[1].ammo=1;put(9);assert.equal(b.slot,3);
  b.inventory[3].ammo=0;b.inventory[1].ammo=0;put(9);assert.equal(b.slot,2);
  put(1.3);assert.equal(b.slot,5);assert(!b.inventory[6]);
  // A full-strength knife takes down a 100 HP player even on Rookie.
  t.advance(2.9);b.fireIn=0;t.advance(.035);assert.equal(s.hp,0);
  t.game.destroy();
});

test('grenades use one throw-time fuse in midair, on the ground and at a wall',()=>{
  for(const kind of ['air','ground','wall']) {
    const boxes=kind==='wall'?[{x:20,z:21,w:8,d:.6,h:4}]:[];
    const t=simulation(994,{...room,boxes});t.start('precision','easy');
    const s=t.state;quiet(t);
    s.player.pitch=kind==='air'?.42:kind==='ground'?-.9:0;
    t.key('Digit4');t.fire();
    const orb=s.projectiles[0];
    t.advance(.78);assert.equal(orb.stuck,kind!=='air');
    if(kind==='air') {
      Object.assign(s.bots[0],{x:20,z:s.player.z-Math.cos(.42)*14,hp:100});
      Object.assign(s.bots[1],{x:31,z:s.bots[0].z,hp:100});
    }
    t.game.pause();t.idle(4);t.game.resume();
    t.advance(.21);assert.equal(s.bursts.length,0);
    t.advance(.02);assert.equal(s.projectiles.length,0);assert.equal(s.bursts.length,1);
    if(kind==='air') {
      assert(s.bursts[0].y>3);assert(s.bots[0].hp<100);assert.equal(s.bots[1].hp,100);
    }
    t.game.destroy();
  }
});

test('touch sprint resets across pause and terrain takeoff/landing fire once per jump',()=>{
  const t=simulation(1056);t.start('precision','easy');const s=t.state;
  const travel=()=>{
    const z=s.player.z;t.game.setInput('moveZ',1);t.advance(.4);t.game.setInput('moveZ',0);
    return z-s.player.z;
  };
  const walk=travel();t.game.setInput('sprint',true);const sprint=travel();
  assert(sprint>walk*1.32);t.game.pause();t.game.resume();assert(Math.abs(walk-travel())<.01);
  t.game.setInput('jump',true);t.advance(.17);t.game.setInput('jump',true);t.advance(.75);
  const movement=t.sounds.filter(e=>e.type==='jump' || e.type==='land');
  assert.deepEqual(movement.map(e=>e.type),['jump','land']);
  assert(movement.every(e=>e.params.surface==='depot'));
  t.key('Digit3');t.advance(.07);assert.equal(s.equipFrom,1);assert(s.equipProgress<.45);
  t.key('Digit2');assert.equal(s.equipFrom,1);
  t.advance(.3);assert.equal(s.equipProgress,1);t.fire();
  assert.equal(s.shotSequence,1);assert.equal(s.lastUseTime,s.time);t.game.reload();assert(s.reloading>0);
  t.game.destroy();
});
