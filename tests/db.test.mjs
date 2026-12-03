// Start Wrangler with a migrated local D1, then run:
// BREACHLINE_TEST_ORIGIN=http://127.0.0.1:8787 node --test tests/db.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';

const origin=process.env.BREACHLINE_TEST_ORIGIN;
test('local D1 match isolation, atomic validation, duplicate writes and complete totals',{skip:!origin}, async () => {
  const url=new URL('/api/records',origin);
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname),'Use a local Wrangler instance for these fixtures');
  const player=randomBytes(32).toString('hex');
  const other=randomBytes(32).toString('hex');
  const get=async key=>fetch(url,{headers:{Authorization:'Bearer '+key}}).then(r=>r.json());
  const put=async rows=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+player,'Content-Type':'application/json'},body:JSON.stringify({records:rows})});
  const fixture=i=>({id:randomUUID(),mode:'skirmish',map:'depot',difficulty:'normal',date:Date.now()+i,score:i,enemyScore:0,won:true,accuracy:75});
  assert.equal((await fetch(url)).status,401);
  assert.equal((await put([fixture(1),{...fixture(2),mode:'unknown'}])).status,400);
  assert.equal((await get(player)).total,0);
  const records=Array.from({length:34},(_,i)=>fixture(i));
  records[33]={...records[33],mode:'royale',difficulty:'hell',map:'snow',players:9,placement:1};
  assert.equal((await put(records)).status,400);
  const dup=await Promise.all([put(records.slice(0,25)),put(records.slice(0,25))]);
  assert.ok(dup.every(r=>r.ok));
  assert.equal((await put(records.slice(25))).status,200);
  const result=await get(player);
  assert.equal(result.total,34);
  assert.equal(result.bestScore,33);
  assert.equal(result.bestAccuracy,75);
  assert.equal(result.records.length,30);
  assert.equal(result.records[0].id,records[33].id);
  assert.equal(result.records[0].placement,1);
  assert.equal((await get(other)).total,0);
});

test('v3 D1 profiles and leaderboards combine eligible rounds, retain ties and share no private IDs',
  {skip:!origin}, async () => {
    const base = new URL(origin);
    assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname));
    const key = () => randomBytes(32).toString('hex');
    const alice = key(), bob = key(), guest = key();
    const request = (path, token, method='GET', data) => {
      const headers = {};
      if (token) headers.Authorization='Bearer '+token;
      if (data) headers['Content-Type']='application/json';
      return fetch(new URL(path, base), {method, headers, body:data && JSON.stringify(data)});
    };
    const profile = token => request('/api/profile',token).then(r=>r.json());
    const rename = (token,nickname) => request('/api/profile',token,'PUT',{nickname});
    const board = (mode,token) => request('/api/leaderboard?mode='+mode,token).then(r=>r.json());
    const submit = (token,...records) => request('/api/records',token,'POST',{records});
    const round = (mode,score,rest={}) => ({id:randomUUID(),mode,map:'depot',difficulty:'normal',
      date:Date.now(),score,enemyScore:2,accuracy:70,won:true,rulesVersion:3,durationMs:70000,...rest});

    assert.equal((await request('/api/profile')).status,401);
    assert.equal((await request('/api/leaderboard?mode=other')).status,400);
    assert.equal((await request('/api/leaderboard?mode=precision','invalid')).status,401);
    const [first, again] = await Promise.all([profile(alice),profile(alice)]);
    assert.deepEqual(first,again); assert.match(first.nickname,/^干员-[0-9A-F]{6}$/);
    assert.equal(first.isDefault,true);
    assert.equal((await rename(alice,'ⓝ')).status,400);
    assert.equal((await rename(alice,'<bad>')).status,400);
    assert.equal((await rename(alice,'太长'.repeat(9))).status,400);
    assert.equal((await rename(alice,'  狙击   ４２  ')).status,200);
    assert.equal((await profile(alice)).nickname,'狙击 42');
    assert.equal((await rename(bob,'狙击 42')).status,200);

    const aSk=round('skirmish',8,{enemyScore:4});
    const bSk=round('skirmish',4,{enemyScore:2});
    const replies=await Promise.all([submit(alice,aSk),submit(alice,aSk),submit(bob,bSk)]);
    assert.ok(replies.every(r=>r.ok));
    const aScore=(await board('skirmish',alice)).me, bScore=(await board('skirmish',bob)).me;
    assert.equal(aScore.kd,2); assert.equal(aScore.matches,1);assert.equal(aScore.kills,8);
    assert.ok(aScore.rank < bScore.rank,'equal ratios favor more eliminations');
    assert.equal(aScore.isDefault,false);
    const callsignPlayer = key();
    const callsignRound = round('skirmish',10,{enemyScore:1});
    assert.equal((await submit(callsignPlayer,callsignRound)).status,200);
    const autoCallsign = await profile(callsignPlayer);
    assert.equal(autoCallsign.isDefault,true);
    let callsignBoard = await board('skirmish',callsignPlayer);
    assert.equal(callsignBoard.me.isDefault,true);
    if (callsignBoard.me.rank <= 50) assert.equal(callsignBoard.rows.find(row=>row.isMe).isDefault,true);
    assert.deepEqual(await rename(callsignPlayer,autoCallsign.nickname).then(r=>r.json()),
      {nickname:autoCallsign.nickname,isDefault:false},'explicitly saving the generated spelling makes it a literal name');
    assert.deepEqual(await profile(callsignPlayer),{nickname:autoCallsign.nickname,isDefault:false});
    callsignBoard = await board('skirmish',callsignPlayer);
    assert.equal(callsignBoard.me.isDefault,false);
    if (callsignBoard.me.rank <= 50) assert.equal(callsignBoard.rows.find(row=>row.isMe).isDefault,false);
    assert.equal((await board('skirmish',guest)).me,null);
    // ACTIVE wall-clock time can exceed the simulated round limit at a low frame rate.
    const slowFramePlayer=key();
    const longSkirmish=round('skirmish',4,{enemyScore:0,durationMs:300000});
    const longRoyale=round('royale',2,{placement:1,players:9,enemyScore:0,durationMs:270000});
    assert.equal((await submit(slowFramePlayer,longSkirmish,longRoyale)).status,200);
    const savedSlow=await request('/api/records',slowFramePlayer).then(r=>r.json());
    assert.deepEqual(savedSlow.records.map(r=>r.durationMs).sort((a,b)=>a-b),[270000,300000]);
    assert.equal((await board('skirmish',slowFramePlayer)).me.kd,4);
    assert.equal((await board('precision',alice)).me,null);
    const legacy = round('precision',10);
    delete legacy.rulesVersion; delete legacy.durationMs;
    assert.equal((await submit(alice,legacy)).status,200);
    assert.equal((await board('precision',alice)).me,null);
    assert.equal((await submit(alice,round('precision',9))).status,400);
    assert.equal((await submit(alice,round('precision',10,{durationMs:-1}))).status,400);
    assert.equal((await submit(alice, round('precision',10,{durationMs:43000}),round('precision',10,{durationMs:34273}))).status,200);
    assert.equal((await submit(bob,round('precision',10,{durationMs:34000}))).status,200);
    const aPB=(await board('precision',alice)).me;
    assert.equal(aPB.bestMs,34273); assert.equal(aPB.matches,2);
    assert.ok((await board('precision',bob)).me.rank<aPB.rank);
    const aWin=round('royale',4,{placement:1,players:9,enemyScore:0});
    const aLoss=round('royale',2,{placement:3,players:9,enemyScore:1,won:false});
    assert.equal((await submit(alice,aWin,aLoss)).status,200);
    assert.equal((await submit(bob,round('royale',2,{placement:1,players:9,enemyScore:0}))).status,200);
    assert.equal((await rename(alice,'新的名字')).status,200);
    const aRoyale=(await board('royale',alice)).me, bRoyale=(await board('royale',bob)).me;
    assert.equal(aRoyale.nickname,'新的名字');assert.equal(aRoyale.winRate,.5);
    assert.equal(aRoyale.rating,56);assert.equal(bRoyale.rating,102);assert.ok(bRoyale.rank<aRoyale.rank);
    assert.equal((await board('skirmish',alice)).me.nickname,'新的名字');
    const publicView=await board('royale');
    assert.equal(publicView.me,null);assert.ok(publicView.rows.length<=50);
    assert.deepEqual(publicView.rows.map(r=>r.rank),publicView.rows.map((_,i)=>i+1));
    assert.ok(publicView.rows.every(row=>row.isMe===false && !('player_hash' in row)));
    assert.ok(!JSON.stringify(publicView).includes(alice));
  });

test('3.1 filtered history, map leaderboards and measured headshot totals survive duplicate uploads',
  {skip:!origin}, async () => {
    assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname));
    const token = randomBytes(32).toString('hex');
    const headers = {Authorization:'Bearer '+token, 'Content-Type':'application/json'};
    const request = (path, records) => fetch(new URL(path,origin), {
      headers, method:records ? 'POST' : 'GET', body:records ? JSON.stringify({records}) : undefined
    });
    const read = async path => {
      const response = await request(path);
      assert.equal(response.status,200);
      return response.json();
    };
    const submit = rows => request('/api/records',rows);
    const history = (map='all',mode='all') => read('/api/records?map='+map+'&mode='+mode);
    const board = (map,mode) => read('/api/leaderboard?map='+map+'&mode='+mode);
    const round = (overrides={}) => ({
      id:randomUUID(), map:'snow', mode:'skirmish', difficulty:'normal', date:Date.now(),
      rulesVersion:4, durationMs:303000, score:16, enemyScore:4, won:true, accuracy:80,
      shots:25, hits:20, gunKills:13, headshotKills:8, ...overrides
    });

    const snow = Array.from({length:32},()=>round());
    const desert = round({map:'desert',score:1,enemyScore:16,won:false,gunKills:1,headshotKills:0});
    const oldTargets = round({map:'rainforest',mode:'precision',score:22});
    for (const field of ['rulesVersion','durationMs','gunKills','headshotKills','shots','hits']) delete oldTargets[field];
    const quick = round({map:'rainforest',mode:'precision',score:10,gunKills:8,headshotKills:4,durationMs:31234});
    const slow = {...quick, id:randomUUID(), map:'island',durationMs:32105};
    const loss = round({map:'island',mode:'royale',score:2,gunKills:1,headshotKills:1,
      placement:2,players:7,enemyScore:1,won:false});
    for (const invalid of [{headshotKills:14},{gunKills:17},{hits:26},{score:17},{enemyScore:17}]) {
      assert.equal((await submit([round(invalid)])).status,400);
    }
    assert.equal((await request('/api/records?map=unknown')).status,400);
    assert.equal((await request('/api/records?mode=unknown')).status,400);
    assert.equal((await request('/api/leaderboard?mode=royale&map=unknown')).status,400);
    assert.equal((await submit(snow.slice(0,25))).status,200);
    const repeatedBatch=[...snow.slice(25),desert,oldTargets,quick,slow,loss];
    const replies=await Promise.all([submit(repeatedBatch),submit(repeatedBatch)]);
    assert.ok(replies.every(r=>r.ok));

    const filtered=await history('snow','skirmish');
    assert.equal(filtered.total,32); assert.equal(filtered.records.length,30);
    assert.ok(filtered.records.every(r=>r.map==='snow' && r.mode==='skirmish' && r.rulesVersion===4));
    assert.deepEqual(filtered.stats,{kills:512,deaths:128,wins:32,shots:800,hits:640,
      shotRounds:32,gunKills:416,headshotKills:256,trackedRounds:32});
    assert.equal((await history('desert')).stats.deaths,16);
    assert.equal((await history('all','royale')).stats.deaths,1);
    assert.equal((await history('rainforest')).stats.trackedRounds,1);
    const all=await history();
    assert.equal(all.total,37); assert.equal(all.stats.trackedRounds,36);
    assert.equal(all.stats.gunKills,434); assert.equal(all.stats.headshotKills,265);
    assert.equal(all.stats.deaths,145);
    assert.equal((await history('depot','royale')).total,0);

    const globalKD=(await board('all','skirmish')).me;
    assert.equal(globalKD.kills,513); assert.equal(globalKD.deaths,144); assert.equal(globalKD.map,null);
    assert.deepEqual(globalKD.maps,['desert','snow']);
    const iceKD=(await board('snow','skirmish')).me;
    assert.equal(iceKD.kd,4); assert.deepEqual(iceKD.maps,['snow']); assert.equal(iceKD.map,'snow');
    const globalPB=(await board('all','precision')).me;
    assert.equal(globalPB.map,'rainforest'); assert.equal(globalPB.bestMs,31234);
    assert.deepEqual(globalPB.maps,['island','rainforest']); assert.equal(globalPB.matches,2);
    const islandPB=(await board('island','precision')).me;
    assert.equal(islandPB.map,'island');assert.equal(islandPB.bestMs,32105);
    assert.equal((await board('rainforest','royale')).me,null);
    assert.equal((await board('island','royale')).me.rating,2);
  });

test('3.2 board timestamps follow match chronology across maps, ties and offline replays',
  {skip:!origin}, async () => {
    assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname));
    const headers = {Authorization:'Bearer '+randomBytes(32).toString('hex'), 'Content-Type':'application/json'};
    const baseTime = Date.UTC(2025,9,10,18,0);
    const day = 86400000;
    const match = (mode,map,days,durationMs=22000) => ({
      id:randomUUID(), mode, map, date:baseTime + days*day, difficulty:'normal',
      rulesVersion:4, durationMs, score:mode==='precision' ? 10 : 2,
      enemyScore:0, won:true, accuracy:50, shots:20, hits:10, gunKills:2, headshotKills:1,
      ...(mode==='royale' ? {placement:1,players:6} : {})
    });
    const submit = async (...records) => {
      const res=await fetch(new URL('/api/records',origin),{method:'POST',headers,body:JSON.stringify({records})});
      assert.equal(res.status,200);
    };
    const check = async (mode,map,days,expectedMap) => {
      const res=await fetch(new URL('/api/leaderboard?mode='+mode+'&map='+map,origin),{headers});
      assert.equal(res.status,200);
      const {rows,me}=await res.json();
      assert.equal(me.achievedAt,baseTime + days*day);
      assert.equal(me.map,expectedMap);
      if (me.rank <= 50) assert.equal(rows.find(r=>r.isMe).achievedAt,me.achievedAt);
    };
    const first=match('precision','snow',4);
    await submit(first,match('precision','depot',5),match('precision','snow',6,24000));
    await check('precision','all',4,'snow');
    await submit(match('precision','depot',3),first);
    await check('precision','all',3,'depot');
    await check('precision','snow',4,'snow');
    await submit(match('precision','island',7,18000),match('precision','depot',9,19000));
    await check('precision','all',7,'island');
    await check('precision','depot',9,'depot');
    await submit(match('precision','snow',1,18000),match('precision','desert',1,18000));
    await check('precision','all',1,'desert');
    for (const mode of ['skirmish','royale']) {
      const old=match(mode,'depot',1), latest=match(mode,'depot',3);
      await submit(latest,match(mode,'snow',2),old,latest);
      await check(mode,'all',3,null);
      await check(mode,'depot',3,'depot');
      await check(mode,'snow',2,'snow');
    }
  });
