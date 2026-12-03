-- Match history remains the source of truth. Aggregate tables keep public reads
-- independent of the number of historical matches, including queued v2 uploads.
CREATE TABLE leaderboard_profiles (
  player_hash TEXT PRIMARY KEY,
  nickname TEXT NOT NULL DEFAULT ('干员-' || upper(hex(randomblob(3))))
) WITHOUT ROWID;

CREATE TABLE leaderboard_totals (
  player_hash TEXT NOT NULL,
  mode TEXT NOT NULL,
  matches INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  best_ms INTEGER,
  PRIMARY KEY (mode, player_hash)
) WITHOUT ROWID;

-- v2 precision scores timed an entire 90-second round and cannot produce
-- a ten-target completion time. Skirmish and royale have compatible counts.
CREATE VIEW leaderboard_match_inputs AS
SELECT player_hash, match_id,
       json_extract(record_json, '$.mode') AS mode,
       score AS kills,
       json_extract(record_json, '$.enemyScore') AS deaths,
       json_extract(record_json, '$.won') AS wins,
       CASE WHEN json_extract(record_json, '$.mode') = 'precision'
            THEN json_extract(record_json, '$.durationMs') END AS best_ms
FROM match_records
WHERE (json_extract(record_json, '$.mode') = 'skirmish' AND score BETWEEN 0 AND 18
       AND json_extract(record_json, '$.enemyScore') BETWEEN 0 AND 12)
   OR (json_extract(record_json, '$.mode') = 'royale'
       AND score BETWEEN 0 AND json_extract(record_json, '$.players') - 1
       AND json_extract(record_json, '$.placement') BETWEEN 1 AND json_extract(record_json, '$.players')
       AND json_extract(record_json, '$.won') = (json_extract(record_json, '$.placement') = 1))
   OR (json_extract(record_json, '$.mode') = 'precision'
       AND json_extract(record_json, '$.rulesVersion') = 3
       AND json_extract(record_json, '$.won') = 1 AND score = 10
       AND json_type(record_json, '$.durationMs') = 'integer'
       AND json_extract(record_json, '$.durationMs') > 0);

INSERT INTO leaderboard_profiles (player_hash)
SELECT DISTINCT player_hash FROM leaderboard_match_inputs;

INSERT INTO leaderboard_totals (player_hash, mode, matches, kills, deaths, wins, best_ms)
SELECT player_hash, mode, COUNT(*), SUM(kills), SUM(deaths), SUM(wins), MIN(best_ms)
FROM leaderboard_match_inputs GROUP BY mode, player_hash;

-- Only a successful new record fires this trigger. Duplicate deliveries,
-- including concurrent retries, leave the aggregates unchanged.
CREATE TRIGGER leaderboard_after_match_insert
AFTER INSERT ON match_records
BEGIN
  INSERT INTO leaderboard_profiles (player_hash) VALUES (NEW.player_hash)
    ON CONFLICT(player_hash) DO NOTHING;
  INSERT INTO leaderboard_totals (player_hash, mode, matches, kills, deaths, wins, best_ms)
    SELECT player_hash, mode, 1, kills, deaths, wins, best_ms
    FROM leaderboard_match_inputs
    WHERE player_hash = NEW.player_hash AND match_id = NEW.match_id
    ON CONFLICT(mode,player_hash) DO UPDATE SET
      matches = leaderboard_totals.matches + 1,
      kills = leaderboard_totals.kills + excluded.kills,
      deaths = leaderboard_totals.deaths + excluded.deaths,
      wins = leaderboard_totals.wins + excluded.wins,
      best_ms = CASE WHEN leaderboard_totals.best_ms IS NULL THEN excluded.best_ms
                     ELSE MIN(leaderboard_totals.best_ms, excluded.best_ms) END;
END;

CREATE INDEX leaderboard_skirmish_order ON leaderboard_totals (
  mode, (1.0 * kills / MAX(deaths, 1)) DESC, kills DESC, deaths, player_hash
) WHERE mode = 'skirmish';
CREATE INDEX leaderboard_precision_order ON leaderboard_totals (
  mode, best_ms, matches DESC, player_hash
) WHERE mode = 'precision';
CREATE INDEX leaderboard_royale_order ON leaderboard_totals (
  mode, (kills + 100.0 * wins / matches) DESC, wins DESC, kills DESC, player_hash
) WHERE mode = 'royale';
