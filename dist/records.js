(() => {
  'use strict';

  const LEGACY_KEY = 'breachline.history';
  const emptyStats = () => ({kills:0,deaths:0,wins:0,shots:0,hits:0,gunKills:0,headshotKills:0,trackedRounds:0,shotRounds:0});
  const EMPTY = {records:[], total:0, bestScore:0, bestAccuracy:0, stats:emptyStats()};
  const filteredSnapshots = new Map();
  const mods = new Set(['skirmish','precision','royale']);
  const maps = new Set(['depot','rainforest','desert','island','snow']);
  const levels = new Set(['easy','normal','hard','expert','hell']);
  const volatile = new Map();
  let opening, localChain = Promise.resolve(), lastView = EMPTY;
  let retryTimer = 0, retryDelay = 4000;

  function hex(bytes) {
    return Array.from(bytes, n => n.toString(16).padStart(2,'0')).join('');
  }

  async function digest(text) {
    return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
  }

  function openDB() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open('breachline.match-records',1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('meta');
        req.result.createObjectStore('queue',{keyPath:'id'});
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => {req.result.close(); opening = null;};
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    }).catch(error => {opening = null; throw error;});
    return opening;
  }

  async function transact(stores, mode, run) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let value;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || new Error('Profile storage unavailable'));
      run(tx, result => {value = result;});
    });
  }

  function get(store, key) {
    return transact([store],'readonly',(tx,done) => {
      const req=tx.objectStore(store).get(key);
      req.onsuccess=() => done(req.result);
    });
  }

  function readQueue() {
    return transact(['queue'],'readonly',(tx,done) => {
      const req = tx.objectStore('queue').getAll();
      req.onsuccess = () => done(req.result);
    });
  }

  function profileKey() {
    // One read/write transaction creates a single profile even when two tabs open together.
    return transact(['meta'],'readwrite',(tx,done) => {
      const store = tx.objectStore('meta');
      const req = store.get('key');
      req.onsuccess = () => {
        if (req.result) return done(req.result);
        const key = hex(crypto.getRandomValues(new Uint8Array(32)));
        store.put(key,'key');
        done(key);
      };
    });
  }

  function prepare(raw) {
    if (!raw || !mods.has(raw.mode) || !Number.isSafeInteger(raw.date) ||
        raw.date < 0 || raw.date > 253402300799999 ||
        !Number.isFinite(raw.score) || !Number.isFinite(raw.enemyScore) || !Number.isFinite(raw.accuracy)) return null;
    const count = (x,max) => Math.min(max,Math.max(0,Math.round(x)));
    const r = {
      date:raw.date,mode:raw.mode,difficulty:levels.has(raw.difficulty)?raw.difficulty:'normal',
      map:maps.has(raw.map)?raw.map:'depot',score:count(raw.score,1000000),enemyScore:count(raw.enemyScore,1000000),
      accuracy:count(raw.accuracy,100),won:typeof raw.won==='boolean'?raw.won:raw.score>raw.enemyScore
    };
    for (const key of ['shots','hits']) if (Number.isFinite(raw[key])) r[key]=count(raw[key],1000000);
    if (raw.rulesVersion === 3 || raw.rulesVersion === 4) {
      if (!Number.isSafeInteger(raw.durationMs) || raw.durationMs < 1) return null;
      r.rulesVersion = raw.rulesVersion;
      r.durationMs = raw.durationMs;
      if (r.rulesVersion === 4) {
        for (const field of ['gunKills','headshotKills']) {
          if (!Number.isSafeInteger(raw[field]) || raw[field] < 0) return null;
          r[field] = raw[field];
        }
        if (r.headshotKills > r.gunKills || r.gunKills > r.score ||
            !Number.isInteger(r.shots) || !Number.isInteger(r.hits) || r.hits>r.shots) return null;
      }
    }
    if (r.mode === 'royale') {
      r.players = Math.max(1,count(raw.players || raw.placement || 1,128));
      r.placement = Math.max(1,count(raw.placement || 1,r.players));
    }
    return r;
  }

  async function importLegacy() {
    let raw;
    try {raw = localStorage.getItem(LEGACY_KEY);} catch {return;}
    if (!raw) return;
    let rows;
    try {rows = JSON.parse(raw);} catch {return;}
    if (!Array.isArray(rows)) return;
    const fingerprint = await digest(raw);
    if (await get('meta','legacy-import') === fingerprint) return;
    const counts = new Map(), queued = [];
    for (const row of rows) {
      const clean = prepare(row);
      if (!clean) continue;
      const body = JSON.stringify(clean);
      const n = counts.get(body) || 0;
      counts.set(body,n+1);
      queued.push({id:'legacy-'+await digest(body+'#'+n),...clean});
    }
    await transact(['queue','meta'],'readwrite',tx=>{
      const queue=tx.objectStore('queue');
      for (const row of queued) queue.put(row);
      tx.objectStore('meta').put(fingerprint,'legacy-import');
    });
    try {
      if (queued.length===rows.length && localStorage.getItem(LEGACY_KEY)===raw) localStorage.removeItem(LEGACY_KEY);
    } catch { /* The durable queue already contains these rows. */ }
  }

  function addStats(stats, row) {
    stats.kills += row.score;
    stats.deaths += row.mode==='skirmish' ? row.enemyScore : Number(row.mode==='royale' && row.placement>1);
    stats.wins += Number(row.won);
    if (Number.isInteger(row.shots) && Number.isInteger(row.hits)) {
      stats.shots += row.shots;
      stats.hits += row.hits;
      stats.shotRounds++;
    }
    if (Number.isInteger(row.gunKills) && Number.isInteger(row.headshotKills)) {
      stats.gunKills += row.gunKills;
      stats.headshotKills += row.headshotKills;
      stats.trackedRounds++;
    }
  }

  function summarize(rows) {
    const stats = emptyStats();
    let bestScore=0, bestAccuracy=0;
    for (const row of rows) {
      addStats(stats,row);
      bestScore=Math.max(bestScore,row.score);
      bestAccuracy=Math.max(bestAccuracy,row.accuracy);
    }
    return {records:rows,total:rows.length,bestScore,bestAccuracy,stats};
  }

  function offlineView(cache, pending) {
    const merged = new Map(cache.records.map(r=>[r.id,r]));
    let total=cache.total, bestScore=cache.bestScore, bestAccuracy=cache.bestAccuracy;
    // v3.0 snapshots contained up to 30 records and no detailed totals.
    const stats = cache.stats ? {...cache.stats} : cache.records.length===cache.total ? summarize(cache.records).stats : null;
    for (const row of pending) {
      if (!merged.has(row.id)) {
        total++;
        if (stats) addStats(stats,row);
      }
      merged.set(row.id,row);
      bestScore=Math.max(bestScore,row.score);
      bestAccuracy=Math.max(bestAccuracy,row.accuracy);
    }
    const records = [...merged.values()].sort((a,b)=>b.date-a.date || b.id.localeCompare(a.id)).slice(0,30);
    return {total,bestScore,bestAccuracy,records,stats,partial:!!cache.partial,
      pending:pending.length,volatilePending:volatile.size,status:'offline'};
  }

  async function api(path, key, method = 'GET', body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const headers = {};
      if (key) headers.Authorization = 'Bearer ' + key;
      if (body) headers['Content-Type'] = 'application/json';
      const res = await fetch(path, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
        cache:'no-store', referrerPolicy:'same-origin', redirect:'error', signal:controller.signal
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(typeof payload.error === 'string' ? payload.error : 'request_failed');
      }
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  function request(key, batch) {
    return batch ? api('/api/records', key, 'POST', {records:batch}) : api('/api/records', key);
  }

  function accepts(row, map, mode) {
    return (map==='all' || row.map===map) && (mode==='all' || row.mode===mode);
  }

  async function history(map='all', mode='all') {
    if ((map!=='all' && !maps.has(map)) || (mode!=='all' && !mods.has(mode))) throw new Error('invalid_filter');
    const unfiltered = map==='all' && mode==='all';
    const key = unfiltered ? 'snapshot' : 'snapshot:'+map+':'+mode;
    let base=null;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const user = await profileKey();
      const result = await api('/api/records?'+new URLSearchParams({map,mode}), user);
      if (!Array.isArray(result.records) || !Number.isSafeInteger(result.total)) throw new Error('invalid_records');
      if (!unfiltered) {
        filteredSnapshots.set(key,result);
        await transact(['meta'],'readwrite',tx=>tx.objectStore('meta').put(result,key)).catch(()=>{});
      }
      return {...result,pending:0,status:'synced'};
    } catch {
      base = await get('meta',key).catch(()=>null) || filteredSnapshots.get(key);
    }
    if (!base) {
      const all = await get('meta','snapshot').catch(()=>null) || lastView;
      if (unfiltered) base = all;
      else {
        base = summarize(all.records.filter(row=>accepts(row,map,mode)));
        base.partial = all.records.length<all.total || all===EMPTY;
      }
    }
    const queued = await readQueue().catch(()=>[]);
    const pending = [...queued,...volatile.values()].filter(row=>accepts(row,map,mode));
    return offlineView(base,pending);
  }

  async function leaderboard(mode, map='all') {
    if (!mods.has(mode) || (map!=='all' && !maps.has(map))) throw new Error('invalid_filter');
    const key = await profileKey().catch(() => null);
    return api('/api/leaderboard?'+new URLSearchParams({mode,map}), key);
  }

  async function profile() {
    return api('/api/profile', await profileKey());
  }

  async function rename(nickname) {
    return api('/api/profile', await profileKey(), 'PUT', {nickname});
  }

  function deferRetry() {
    if (retryTimer || !navigator.onLine) return;
    retryTimer=setTimeout(()=>{retryTimer=0;list();},retryDelay);
    retryDelay=Math.min(retryDelay*2,60000);
  }

  async function synchronize() {
    let cache=lastView, pending=[];
    try {
      await importLegacy();
      if (volatile.size) {
        const captured=[...volatile.values()];
        await transact(['queue'],'readwrite',tx=>{
          const queue=tx.objectStore('queue');
          for (const row of captured) queue.put(row);
        });
        for (const row of captured) volatile.delete(row.id);
      }
      cache=(await get('meta','snapshot')) || EMPTY;
      pending=await readQueue();
      if (!navigator.onLine) return offlineView(cache,pending);
      const key=await profileKey();
      for (let i=0;i<pending.length;i+=25) await request(key,pending.slice(i,i+25));
      const fresh=await request(key);
      if (!Array.isArray(fresh.records) || !Number.isSafeInteger(fresh.total)) throw new Error('Invalid cloud response');
      // Commit the authoritative snapshot and acknowledge exactly the uploaded queue entries together.
      await transact(['queue','meta'],'readwrite',tx=>{
        const queue=tx.objectStore('queue');
        for (const row of pending) queue.delete(row.id);
        tx.objectStore('meta').put(fresh,'snapshot');
      });
      lastView=fresh;
      clearTimeout(retryTimer);retryTimer=0;retryDelay=4000;
      return {...fresh,pending:0,volatilePending:0,status:'synced'};
    } catch {
      if (pending.length || volatile.size) deferRetry();
      return offlineView(cache,[...pending,...volatile.values()]);
    }
  }

  function run() {
    const work=()=>navigator.locks ? navigator.locks.request('breachline.record-sync',synchronize) : synchronize();
    // Separate the synchronization chain from caller errors so a later refresh can retry.
    const result=localChain.then(work,work).then(view=>{
      window.dispatchEvent(new CustomEvent('arena-records-changed',{detail:view}));
      return view;
    });
    localChain=result.catch(()=>{});
    return result;
  }

  function list() { return run(); }

  async function add(raw) {
    const clean=prepare(raw);
    if (!clean) throw new Error('Invalid match result');
    const row={id:crypto.randomUUID(),...clean};
    // Immediately persist results, even if another tab is currently syncing or the network is slow.
    try { await transact(['queue'],'readwrite',tx=>tx.objectStore('queue').put(row)); }
    catch { volatile.set(row.id,row); }
    return run();
  }

  window.addEventListener('online',list);
  window.ArenaRecords={list, add, history, leaderboard, profile, rename};
})();
