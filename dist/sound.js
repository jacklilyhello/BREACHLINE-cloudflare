/* Original, locally served sound atlas. Unlock Web Audio during a player gesture. */
(() => {
  'use strict';

  const base = new URL('audio/', document.currentScript?.src || document.baseURI);
  const surfaces = new Set(['depot','rainforest','desert','island','snow']);
  const guns = ['rifle','sniper','pistol'];
  const levels = {
    rifle:.90, sniper:.96, pistol:.80, throw:.61, explosion:1, slash:.75,
    heal:.67, equip:.49, hit:.61, kill:.74, damage:.72, reload:.61,
    reloaded:.60, death:.68, respawn:.63, footstep:.72, jump:.66, land:.86
  };
  const floorCutoff = {depot:1220, rainforest:2180, desert:3700, island:870, snow:2760};
  const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
  let assetRequest;

  function loadAssets() {
    if (!assetRequest) {
      const get = async (name, format) => {
        const response = await fetch(new URL(name+'?v=3.2',base));
        if (!response.ok) throw new Error('Sound bank unavailable');
        return response[format]();
      };
      assetRequest = Promise.all([get('arena.json','json'),get('arena.wav','arrayBuffer')]).catch(error=>{
        assetRequest=null;
        throw error;
      });
    }
    return assetRequest;
  }

  window.ArenaAudio = function ArenaAudio() {
    let ctx, master, limiter, bank, index, noise, bed, bedSource, requestedMap;
    let closed=false, paused=false;
    const voices = new Set();
    const takes = new Map();

    function enable() {
      if (closed) return;
      if (!ctx) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        try {
          ctx=new Context();
          master=ctx.createGain();
          master.gain.value=.40;
          limiter=ctx.createDynamicsCompressor();
          limiter.threshold.value=-14; limiter.knee.value=9; limiter.ratio.value=5;
          master.connect(limiter);
          limiter.connect(ctx.destination);
        } catch {
          return;
        }
        const owner=ctx;
        loadAssets().then(async ([manifest,bytes])=>{
          if (closed) return;
          const decoded=await owner.decodeAudioData(bytes.slice(0));
          if (closed) return;
          bank=decoded; index=manifest;
          startBed();
        }).catch(()=>{ /* The oscillator/noise fallback covers short cues. */ });
      }
      if (ctx.state==='suspended' || ctx.state==='interrupted') ctx.resume().catch(()=>{});
    }

    function stopBed() {
      if (!bedSource) return;
      bedSource.stop();
      bedSource.disconnect();
      bed.disconnect();
      bedSource=bed=null;
    }

    function startBed() {
      if (closed || paused || !bank || !requestedMap || bedSource) return;
      const clip=index.clips[requestedMap+'-bed'];
      if (!clip) return;
      const start=clip[0]/index.rate, end=(clip[0]+clip[1])/index.rate;
      bedSource=ctx.createBufferSource();
      bedSource.buffer=bank;
      bedSource.loop=true; bedSource.loopStart=start; bedSource.loopEnd=end;
      bed=ctx.createGain();
      bed.gain.setValueAtTime(0,ctx.currentTime);
      bed.gain.linearRampToValueAtTime(.108,ctx.currentTime+.32);
      bedSource.connect(bed); bed.connect(master);
      bedSource.start(ctx.currentTime,start);
    }

    // Separate the map bed from one-shots so heavy action never evicts the loop.
    function resume(surface) {
      if (closed) return;
      paused=false;
      const map=surfaces.has(surface)?surface:'depot';
      if (map!==requestedMap) stopBed();
      requestedMap=map;
      startBed();
    }

    function route(node,gain,pan,effects=[]) {
      const volume=ctx.createGain();
      volume.gain.value=gain;
      const chain=[node,...effects,volume];
      if (typeof ctx.createStereoPanner==='function') {
        const stereo=ctx.createStereoPanner(); stereo.pan.value=pan; chain.push(stereo);
      }
      for (let i=1;i<chain.length;i++) chain[i-1].connect(chain[i]);
      chain[chain.length-1].connect(master);
      const voice={
        stop() {
          try {node.stop();} catch { /* Voice already ended. */ }
          cleanup();
        }
      };
      function cleanup() {
        node.onended=null;
        for (const link of chain) link.disconnect();
        voices.delete(voice);
      }
      node.onended=cleanup;
      voices.add(voice);
    }

    function fallback(name,gain,pan,surface,slot) {
      const now=ctx.currentTime;
      const duration={explosion:.42,sniper:.31,rifle:.14,pistol:.09,jump:.12,land:.22,footstep:.13}[name]||.15;
      const envelope=ctx.createGain();
      envelope.gain.setValueAtTime(.001,now);
      envelope.gain.exponentialRampToValueAtTime(.82,now+.006);
      envelope.gain.exponentialRampToValueAtTime(.001,now+duration);
      let source;
      if (['footstep','jump','land','slash','explosion','throw'].includes(name)) {
        if (!noise) {
          noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.56),ctx.sampleRate);
          const data=noise.getChannelData(0);
          for (let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
        }
        source=ctx.createBufferSource(); source.buffer=noise;
        const filter=ctx.createBiquadFilter();
        filter.type='lowpass';
        const movement={footstep:1,jump:1.35,land:.75}[name];
        filter.frequency.value=movement ? floorCutoff[surface]*movement : name==='explosion'?650:2560;
        route(source,gain,pan,[filter,envelope]);
      } else {
        const upward=['heal','hit','kill','respawn','reloaded'].includes(name);
        const pitch={sniper:172,rifle:305,pistol:625}[name] || (upward?490:200)+slot*33;
        source=ctx.createOscillator();
        source.type=name==='rifle'?'sawtooth':guns.includes(name)?'triangle':'sine';
        source.frequency.setValueAtTime(pitch,now);
        source.frequency.exponentialRampToValueAtTime(pitch*(upward?1.55:.28),now+duration);
        route(source,gain*.53,pan,[envelope]);
      }
      source.start(now); source.stop(now+duration);
    }

    function nextTake(key,count) {
      const take=takes.get(key) ?? Math.floor(Math.random()*count);
      takes.set(key,(take+1)%count);
      return take;
    }

    function event(type,params={}) {
      if (closed || paused || !master || ctx.state!=='running') return;
      const slot=Number(params.slot)||1;
      const shot=type==='shot' || type==='enemyShot';
      const name=shot ? guns[slot-1]||'rifle' : type;
      if (!Object.hasOwn(levels,name)) return;
      const sender=params.source ?? (type==='enemyShot'?'opponent':'player');
      const surface=surfaces.has(params.surface)?params.surface:(requestedMap || 'depot');
      const gain=levels[name]*clamp(Number.isFinite(params.gain)?params.gain:1,0,1)*(type==='enemyShot'?.77:1);
      if (gain<.004) return;
      if (voices.size>=28) {
        if (name==='footstep' || type==='enemyShot') return;
        voices.values().next().value.stop();
      }
      let clipName=name;
      let pan=clamp(Number.isFinite(params.pan)?params.pan:0,-1,1);
      if (shot) {
        clipName=name+'-'+nextTake(sender+'-'+name,3);
      } else if (name==='footstep' || name==='jump' || name==='land') {
        const step=name==='footstep';
        const take=nextTake(sender+'-'+name,step?4:2);
        clipName=surface+'-'+(step?'step':name)+'-'+take;
        if (step) pan=clamp(pan+(take%2?.07:-.07),-1,1);
      } else if (name==='equip' || name==='reload' || name==='reloaded') {
        clipName=name+'-'+slot;
      }
      const clip=index?.clips[clipName];
      if (!bank || !clip) {
        fallback(name,gain,pan,surface,slot);
        return;
      }
      const source=ctx.createBufferSource();
      source.buffer=bank;
      source.playbackRate.value=1+(Math.random()-.5)*(name==='footstep'?.065:.024);
      route(source,gain,pan);
      source.start(ctx.currentTime,clip[0]/index.rate,clip[1]/index.rate);
    }

    function pause() {
      paused=true;
      stopBed();
      for (const voice of voices) voice.stop();
    }
    function close() {
      if (closed) return;
      closed=true;
      pause(); takes.clear();
      master?.disconnect(); limiter?.disconnect();
      if (ctx && ctx.state!=='closed') ctx.close().catch(()=>{});
      bank=index=noise=null;
    }
    return {enable,event,resume,pause,close};
  };
})();
