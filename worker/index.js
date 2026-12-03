const MODES = new Set(['skirmish', 'precision', 'royale']);
const DIFFICULTIES = new Set(['easy', 'normal', 'hard', 'expert', 'hell']);
const MAPS = new Set(['depot', 'rainforest', 'desert', 'island', 'snow']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IMPORT_ID = /^legacy-[0-9a-f]{64}$/;
const MAX_BATCH = 25;
const MAX_BODY_BYTES = 32 * 1024;
const LEADERBOARD_LIMIT = 50;
const RANK_ORDERS = {
  skirmish: '1.0 * kills / MAX(deaths, 1) DESC, kills DESC, deaths ASC, player_hash ASC',
  precision: 'best_ms ASC, matches DESC, player_hash ASC',
  royale: 'kills + 100.0 * wins / matches DESC, wins DESC, kills DESC, player_hash ASC'
};

function json(value, status = 200, extraHeaders = {}) {
  return Response.json(value, {status, headers: {'Cache-Control': 'private, no-store', 'Vary': 'Authorization', ...extraHeaders}});
}

function between(value, low, high) {
  return Number.isSafeInteger(value) && value >= low && value <= high;
}

function validateRecord(r) {
  if (!r || typeof r.id !== 'string' || (!UUID.test(r.id) && !IMPORT_ID.test(r.id))) return null;
  if (!MODES.has(r.mode) || !DIFFICULTIES.has(r.difficulty) || !MAPS.has(r.map)) return null;
  if (!between(r.date, 0, 253402300799999) || !between(r.score, 0, 1000000) ||
      !between(r.enemyScore, 0, 1000000) || !between(r.accuracy, 0, 100) || typeof r.won !== 'boolean') return null;
  const clean = {
    id: r.id, date: r.date, mode: r.mode, difficulty: r.difficulty, map: r.map,
    score: r.score, enemyScore: r.enemyScore, accuracy: r.accuracy, won: r.won
  };
  for (const key of ['shots', 'hits']) {
    if (r[key] == null) continue;
    if (!between(r[key], 0, 1000000)) return null;
    clean[key] = r[key];
  }
  if (r.mode === 'royale') {
    if (!between(r.players, 1, 128) || !between(r.placement, 1, r.players)) return null;
    clean.players = r.players;
    clean.placement = r.placement;
  }
  if (r.rulesVersion != null) {
    if (![2, 3, 4].includes(r.rulesVersion)) return null;
    clean.rulesVersion = r.rulesVersion;
  }
  if (r.rulesVersion >= 3) {
    if (!between(r.durationMs, 1, Number.MAX_SAFE_INTEGER)) return null;
    // Old 12-point games could include multiple eliminations from the final grenade.
    const currentRules = r.rulesVersion === 4;
    if (r.mode === 'skirmish' && (r.score > (currentRules ? 16 : 18) || r.enemyScore > (currentRules ? 16 : 12) ||
        r.won !== (r.score > r.enemyScore))) return null;
    if (r.mode === 'precision' && (r.score !== 10 || !r.won)) return null;
    if (r.mode === 'royale' && (r.score >= r.players || r.won !== (r.placement === 1))) return null;
    clean.durationMs = r.durationMs;
    if (currentRules) {
      if (!between(r.gunKills, 0, r.score) || !between(r.headshotKills, 0, r.gunKills) ||
          !between(r.shots, 0, 1000000) || !between(r.hits, 0, r.shots)) return null;
      clean.gunKills = r.gunKills;
      clean.headshotKills = r.headshotKills;
    }
  }
  return clean;
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  if (Number(request.headers.get('Content-Length')) > maxBytes) return {error: 413};
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return {error: 415};
  if (!request.body) return {error: 400};
  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return {error: 413};
      }
      buffer.set(value, size);
      size += value.length;
    }
    return {value: JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)))};
  } catch {
    return {error: 400};
  } finally {
    reader.releaseLock();
  }
}

async function identify(request) {
  const auth = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '');
  if (!auth) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(auth[1]));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

async function recordsApi(request, env, player, url) {
  if (request.method !== 'GET' && request.method !== 'POST') return json({error:'method'}, 405, {Allow:'GET, POST'});
  if (request.method === 'POST') {
    const body = await readJson(request);
    if (body.error) return json({error:'invalid_batch'}, body.error);
    const submitted = body.value?.records;
    if (!Array.isArray(submitted) || !submitted.length || submitted.length > MAX_BATCH) return json({error:'invalid_batch'}, 400);
    const records = submitted.map(validateRecord);
    if (!records.every(Boolean)) return json({error:'invalid_batch'}, 400);
    const insert = env.DB.prepare(`INSERT INTO match_records (player_hash,match_id,played_at,score,accuracy,record_json)
      VALUES (?,?,?,?,?,?) ON CONFLICT (player_hash,match_id) DO NOTHING`);
    await env.DB.batch(records.map(r => insert.bind(player, r.id, r.date, r.score, r.accuracy, JSON.stringify(r))));
    return json({ok:true});
  }
  const mode = url.searchParams.get('mode') ?? 'all';
  const map = url.searchParams.get('map') ?? 'all';
  if (mode !== 'all' && !MODES.has(mode)) return json({error:'invalid_mode'}, 400);
  if (map !== 'all' && !MAPS.has(map)) return json({error:'invalid_map'}, 400);
  const params = [player], listWhere = ['player_hash = ?'], totalsWhere = ['player_hash = ?'];
  for (const [column, value] of [['mode', mode], ['map', map]]) {
    if (value === 'all') continue;
    listWhere.push(`json_extract(record_json, '$.${column}') = ?`);
    totalsWhere.push(column + ' = ?');
    params.push(value);
  }
  const [matches, totals] = await env.DB.batch([
    env.DB.prepare(`SELECT record_json FROM match_records WHERE ${listWhere.join(' AND ')}
      ORDER BY played_at DESC, match_id DESC LIMIT 30`).bind(...params),
    env.DB.prepare(`SELECT COALESCE(SUM(matches),0) AS total, COALESCE(MAX(best_score),0) AS bestScore,
      COALESCE(MAX(best_accuracy),0) AS bestAccuracy, COALESCE(SUM(kills),0) AS kills,
      COALESCE(SUM(deaths),0) AS deaths, COALESCE(SUM(wins),0) AS wins, COALESCE(SUM(shots),0) AS shots,
      COALESCE(SUM(hits),0) AS hits, COALESCE(SUM(shot_rounds),0) AS shotRounds,
      COALESCE(SUM(gun_kills),0) AS gunKills, COALESCE(SUM(headshot_kills),0) AS headshotKills,
      COALESCE(SUM(tracked_rounds),0) AS trackedRounds
      FROM personal_match_totals WHERE ${totalsWhere.join(' AND ')}`).bind(...params)
  ]);
  const {total, bestScore, bestAccuracy, ...stats} = totals.results[0];
  return json({total, bestScore, bestAccuracy, stats, records: matches.results.map(row => JSON.parse(row.record_json))});
}

function normalizeNickname(input) {
  if (typeof input !== 'string') return null;
  const name = input.normalize('NFKC').trim().replace(/ {2,}/g, ' ');
  const length = Array.from(name).length;
  if (length < 2 || length > 16 || !/[\p{L}\p{N}]/u.test(name)) return null;
  return /^[\p{L}\p{N}\p{M} _-]+$/u.test(name) ? name : null;
}

async function profileApi(request, db, player) {
  if (request.method === 'GET') {
    const find = db.prepare('SELECT nickname, is_default AS isDefault FROM leaderboard_profiles WHERE player_hash = ?').bind(player);
    const existing = await find.first();
    if (existing) return json({...existing, isDefault:Boolean(existing.isDefault)});
    // Do not overwrite a concurrently chosen nickname.
    const [, saved] = await db.batch([
      db.prepare('INSERT INTO leaderboard_profiles (player_hash) VALUES (?) ON CONFLICT(player_hash) DO NOTHING').bind(player),
      find
    ]);
    const profile = saved.results[0];
    return json({...profile, isDefault:Boolean(profile.isDefault)});
  }
  if (request.method !== 'PUT') return json({error:'method'}, 405, {Allow:'GET, PUT'});
  const body = await readJson(request, 1024);
  if (body.error) return json({error:'invalid_nickname'}, body.error);
  const nickname = normalizeNickname(body.value?.nickname);
  if (!nickname) return json({error:'invalid_nickname'}, 400);
  await db.prepare(`INSERT INTO leaderboard_profiles (player_hash,nickname,is_default) VALUES (?,?,0)
                    ON CONFLICT(player_hash) DO UPDATE SET nickname=excluded.nickname, is_default=0`).bind(player,nickname).run();
  return json({nickname, isDefault:false});
}

async function leaderboardApi(request, db, url, player) {
  if (request.method !== 'GET') return json({error:'method'}, 405, {Allow:'GET'});
  const mode = url.searchParams.get('mode');
  if (!MODES.has(mode)) return json({error:'invalid_mode'}, 400);
  const map = url.searchParams.get('map') ?? 'all';
  if (map !== 'all' && !MAPS.has(map)) return json({error:'invalid_map'}, 400);
  const scoped = map !== 'all';
  const table = scoped ? 'leaderboard_map_totals' : 'leaderboard_totals';
  const scope = scoped ? 'mode = ? AND map = ?' : 'mode = ?';
  const scopeParams = scoped ? [mode, map] : [mode];
  const playedMaps = scoped ? 't.map' : `(SELECT group_concat(m.map) FROM leaderboard_map_totals m
      WHERE m.mode = t.mode AND m.player_hash = t.player_hash)`;
  let resultMap = scoped ? 't.map' : 'NULL';
  let resultTime = scoped ? 't.result_at' : `(SELECT MAX(m.result_at) FROM leaderboard_map_totals m
      WHERE m.mode = t.mode AND m.player_hash = t.player_hash)`;
  if (!scoped && mode === 'precision') {
    // Select both details from the first map to achieve the global PB.
    const firstBest = `FROM leaderboard_map_totals m WHERE m.mode = t.mode
      AND m.player_hash = t.player_hash AND m.best_ms = t.best_ms ORDER BY m.result_at, m.map LIMIT 1`;
    resultMap = `(SELECT m.map ${firstBest})`;
    resultTime = `(SELECT m.result_at ${firstBest})`;
  }
  const fields = `p.nickname, p.is_default AS isDefault, t.matches, t.kills, t.deaths, t.wins, t.best_ms AS bestMs,
      ${resultMap} AS map, ${playedMaps} AS playedMaps, ${resultTime} AS achievedAt,
      1.0 * t.kills / MAX(t.deaths, 1) AS kd, 1.0 * t.wins / t.matches AS winRate,
      t.kills + 100.0 * t.wins / t.matches AS rating`;
  const order = RANK_ORDERS[mode];
  const top = db.prepare(`SELECT ${fields}, t.player_hash = ? AS isMe
    FROM ${table} t JOIN leaderboard_profiles p USING (player_hash)
    WHERE ${scope} ORDER BY ${order} LIMIT ?`).bind(player, ...scopeParams, LEADERBOARD_LIMIT);
  const statements = [top];
  if (player) {
    statements.push(db.prepare(`WITH ranked AS (
        SELECT *, ROW_NUMBER() OVER (ORDER BY ${order}) AS position FROM ${table}
        WHERE ${scope} AND EXISTS (SELECT 1 FROM ${table} WHERE ${scope} AND player_hash = ?)
      )
      SELECT ${fields}, t.position AS rank FROM ranked t JOIN leaderboard_profiles p USING (player_hash)
      WHERE t.player_hash = ?`).bind(...scopeParams, ...scopeParams, player, player));
  }
  const [leaders, mine] = await db.batch(statements);
  function publicRow({playedMaps, ...fields}, rank, isMe) {
    const maps = (playedMaps || '').split(',').filter(Boolean).sort();
    return {...fields, isDefault:Boolean(fields.isDefault), maps, rank, isMe};
  }
  const rows = leaders.results.map((row, i) => publicRow(row, i + 1, Boolean(row.isMe)));
  const self = mine?.results[0];
  return json({rows, me: self ? publicRow(self, self.rank, true) : null});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/records','/api/profile','/api/leaderboard'].includes(url.pathname)) return env.ASSETS.fetch(request);
    try {
      const player = await identify(request);
      if (url.pathname === '/api/leaderboard') {
        if (request.headers.has('Authorization') && !player) return json({error:'profile_required'}, 401);
        return await leaderboardApi(request,env.DB,url,player);
      }
      if (!player) return json({error:'profile_required'}, 401);
      if (url.pathname === '/api/profile') return await profileApi(request,env.DB,player);
      return await recordsApi(request,env,player,url);
    } catch {
      return json({error:'records_temporarily_unavailable'}, 503);
    }
  }
};
