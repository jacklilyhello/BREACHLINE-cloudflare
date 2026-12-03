-- The v3 aggregate and profile tables stay in place. Queued older results and
-- the new 16-point game both feed the same rankings from the original match IDs.
DROP VIEW leaderboard_match_inputs;
CREATE VIEW leaderboard_match_inputs AS
SELECT player_hash, match_id,
       json_extract(record_json, '$.mode') AS mode,
       json_extract(record_json, '$.map') AS map,
       score AS kills,
       json_extract(record_json, '$.enemyScore') AS deaths,
       json_extract(record_json, '$.won') AS wins,
       CASE WHEN json_extract(record_json, '$.mode') = 'precision'
            THEN json_extract(record_json, '$.durationMs') END AS best_ms
FROM match_records
WHERE (json_extract(record_json, '$.mode') = 'skirmish'
       AND ((json_extract(record_json, '$.rulesVersion') = 4 AND score BETWEEN 0 AND 16
             AND json_extract(record_json, '$.enemyScore') BETWEEN 0 AND 16)
        OR (COALESCE(json_extract(record_json, '$.rulesVersion'), 0) < 4 AND score BETWEEN 0 AND 18
            AND json_extract(record_json, '$.enemyScore') BETWEEN 0 AND 12)))
   OR (json_extract(record_json, '$.mode') = 'royale'
       AND score BETWEEN 0 AND json_extract(record_json, '$.players') - 1
       AND json_extract(record_json, '$.placement') BETWEEN 1 AND json_extract(record_json, '$.players')
       AND json_extract(record_json, '$.won') = (json_extract(record_json, '$.placement') = 1))
   OR (json_extract(record_json, '$.mode') = 'precision'
       AND json_extract(record_json, '$.rulesVersion') IN (3, 4)
       AND json_extract(record_json, '$.won') = 1 AND score = 10
       AND json_type(record_json, '$.durationMs') = 'integer'
       AND json_extract(record_json, '$.durationMs') > 0);

CREATE TABLE leaderboard_map_totals (
  mode TEXT NOT NULL,
  map TEXT NOT NULL,
  player_hash TEXT NOT NULL,
  matches INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  best_ms INTEGER,
  PRIMARY KEY (mode, map, player_hash)
) WITHOUT ROWID;

INSERT INTO leaderboard_map_totals (mode, map, player_hash, matches, kills, deaths, wins, best_ms)
SELECT mode, map, player_hash, COUNT(*), SUM(kills), SUM(deaths), SUM(wins), MIN(best_ms)
FROM leaderboard_match_inputs GROUP BY mode, map, player_hash;

CREATE TRIGGER map_leaderboard_after_match_insert AFTER INSERT ON match_records
BEGIN
  INSERT INTO leaderboard_map_totals (mode, map, player_hash, matches, kills, deaths, wins, best_ms)
    SELECT mode, map, player_hash, 1, kills, deaths, wins, best_ms FROM leaderboard_match_inputs
    WHERE player_hash = NEW.player_hash AND match_id = NEW.match_id
    ON CONFLICT(mode,map,player_hash) DO UPDATE SET
      matches = matches + 1, kills = kills + excluded.kills,
      deaths = deaths + excluded.deaths, wins = wins + excluded.wins,
      best_ms = MIN(best_ms, excluded.best_ms);
END;

CREATE INDEX map_leaderboard_skirmish_order ON leaderboard_map_totals (
  mode, map, (1.0 * kills / MAX(deaths, 1)) DESC, kills DESC, deaths, player_hash
) WHERE mode = 'skirmish';
CREATE INDEX map_leaderboard_precision_order ON leaderboard_map_totals (
  mode, map, best_ms, matches DESC, player_hash
) WHERE mode = 'precision';
CREATE INDEX map_leaderboard_royale_order ON leaderboard_map_totals (
  mode, map, (kills + 100.0 * wins / matches) DESC, wins DESC, kills DESC, player_hash
) WHERE mode = 'royale';
CREATE INDEX map_leaderboard_by_player ON leaderboard_map_totals (mode, player_hash, map, best_ms);

-- Private dashboards cover every match, including old target-practice rounds
-- without a comparable time. Unknown counters contribute neither hits nor shots.
CREATE VIEW personal_match_inputs AS
SELECT player_hash, match_id,
       json_extract(record_json, '$.mode') AS mode, json_extract(record_json, '$.map') AS map,
       score, accuracy, json_extract(record_json, '$.won') AS wins,
       CASE json_extract(record_json, '$.mode')
         WHEN 'skirmish' THEN json_extract(record_json, '$.enemyScore')
         WHEN 'royale' THEN json_extract(record_json, '$.placement') > 1
         ELSE 0 END AS deaths,
       json_extract(record_json, '$.shots') AS shots, json_extract(record_json, '$.hits') AS hits,
       json_extract(record_json, '$.gunKills') AS gun_kills,
       json_extract(record_json, '$.headshotKills') AS headshot_kills
FROM match_records;

CREATE TABLE personal_match_totals (
  player_hash TEXT NOT NULL,
  mode TEXT NOT NULL,
  map TEXT NOT NULL,
  matches INTEGER NOT NULL,
  best_score INTEGER NOT NULL,
  best_accuracy INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  shots INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  shot_rounds INTEGER NOT NULL,
  gun_kills INTEGER NOT NULL,
  headshot_kills INTEGER NOT NULL,
  tracked_rounds INTEGER NOT NULL,
  PRIMARY KEY (player_hash, mode, map)
) WITHOUT ROWID;

-- Normalize optional counter pairs once. An omitted v2/v3 headshot counter is
-- distinguishable from an observed v3.1 round with zero headshots.
CREATE VIEW personal_match_counters AS
SELECT player_hash, match_id, mode, map, score, accuracy, wins, deaths,
       CASE WHEN hits IS NOT NULL AND shots IS NOT NULL THEN shots ELSE 0 END AS shots,
       CASE WHEN hits IS NOT NULL AND shots IS NOT NULL THEN hits ELSE 0 END AS hits,
       (hits IS NOT NULL AND shots IS NOT NULL) AS shot_rounds,
       CASE WHEN gun_kills IS NOT NULL AND headshot_kills IS NOT NULL THEN gun_kills ELSE 0 END AS gun_kills,
       CASE WHEN gun_kills IS NOT NULL AND headshot_kills IS NOT NULL THEN headshot_kills ELSE 0 END AS headshot_kills,
       (gun_kills IS NOT NULL AND headshot_kills IS NOT NULL) AS tracked_rounds
FROM personal_match_inputs;

INSERT INTO personal_match_totals
SELECT player_hash, mode, map, COUNT(*), MAX(score), MAX(accuracy),
       SUM(score), SUM(deaths), SUM(wins), SUM(shots), SUM(hits), SUM(shot_rounds),
       SUM(gun_kills), SUM(headshot_kills), SUM(tracked_rounds)
FROM personal_match_counters GROUP BY player_hash, mode, map;

CREATE TRIGGER personal_totals_after_match_insert AFTER INSERT ON match_records
BEGIN
  INSERT INTO personal_match_totals
    SELECT player_hash, mode, map, 1, score, accuracy, score, deaths, wins,
           shots, hits, shot_rounds, gun_kills, headshot_kills, tracked_rounds
    FROM personal_match_counters
    WHERE player_hash = NEW.player_hash AND match_id = NEW.match_id
    ON CONFLICT(player_hash,mode,map) DO UPDATE SET
      matches = matches + 1, best_score = MAX(best_score, excluded.best_score),
      best_accuracy = MAX(best_accuracy, excluded.best_accuracy),
      kills = kills + excluded.kills, deaths = deaths + excluded.deaths, wins = wins + excluded.wins,
      shots = shots + excluded.shots, hits = hits + excluded.hits, shot_rounds = shot_rounds + excluded.shot_rounds,
      gun_kills = gun_kills + excluded.gun_kills, headshot_kills = headshot_kills + excluded.headshot_kills,
      tracked_rounds = tracked_rounds + excluded.tracked_rounds;
END;

CREATE INDEX private_records_by_map_date
ON match_records (player_hash, json_extract(record_json, '$.map'), played_at DESC, match_id DESC);
CREATE INDEX private_records_by_mode_date
ON match_records (player_hash, json_extract(record_json, '$.mode'), played_at DESC, match_id DESC);
