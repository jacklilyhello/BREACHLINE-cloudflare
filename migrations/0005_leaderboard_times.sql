-- Keep one timestamp per map: first attainment of the current target record,
-- or the last counted match for a cumulative score. Global rankings combine
-- these at read time across at most five maps for each player.
ALTER TABLE leaderboard_map_totals ADD COLUMN result_at INTEGER;

WITH dates AS (
  SELECT t.mode, t.map, t.player_hash,
         CASE WHEN t.mode = 'precision'
              THEN MIN(CASE WHEN i.best_ms = t.best_ms THEN r.played_at END)
              ELSE MAX(r.played_at) END AS result_at
  FROM leaderboard_match_inputs i
  JOIN match_records r USING (player_hash, match_id)
  JOIN leaderboard_map_totals t USING (mode, map, player_hash)
  GROUP BY t.mode, t.map, t.player_hash
)
UPDATE leaderboard_map_totals AS dest SET result_at = dates.result_at
FROM dates
WHERE dest.mode = dates.mode AND dest.map = dates.map AND dest.player_hash = dates.player_hash;

DROP TRIGGER map_leaderboard_after_match_insert;
CREATE TRIGGER map_leaderboard_after_match_insert AFTER INSERT ON match_records
BEGIN
  INSERT INTO leaderboard_map_totals (mode, map, player_hash, matches, kills, deaths, wins, best_ms, result_at)
    SELECT mode, map, player_hash, 1, kills, deaths, wins, best_ms, NEW.played_at
    FROM leaderboard_match_inputs WHERE player_hash = NEW.player_hash AND match_id = NEW.match_id
    ON CONFLICT(mode,map,player_hash) DO UPDATE SET
      matches = matches + 1, kills = kills + excluded.kills, deaths = deaths + excluded.deaths,
      wins = wins + excluded.wins, best_ms = MIN(best_ms, excluded.best_ms),
      result_at = CASE
        WHEN excluded.mode <> 'precision' THEN MAX(result_at, excluded.result_at)
        WHEN excluded.best_ms < best_ms THEN excluded.result_at
        WHEN excluded.best_ms = best_ms THEN MIN(result_at, excluded.result_at)
        ELSE result_at END;
END;
