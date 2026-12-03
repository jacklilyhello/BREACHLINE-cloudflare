CREATE TABLE IF NOT EXISTS match_records (
  player_hash TEXT NOT NULL,
  match_id TEXT NOT NULL,
  played_at INTEGER NOT NULL,
  score INTEGER NOT NULL,
  accuracy INTEGER NOT NULL,
  record_json TEXT NOT NULL,
  PRIMARY KEY (player_hash, match_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS match_records_by_date
ON match_records (player_hash, played_at DESC, match_id DESC);
