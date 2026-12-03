-- Pre-3.1 profiles stored only the final nickname. A manually chosen name
-- could match the old generator exactly, so all existing display names are
-- preserved verbatim. New automatically created profiles can be localized.
ALTER TABLE leaderboard_profiles ADD COLUMN is_default INTEGER NOT NULL DEFAULT 1
  CHECK (is_default IN (0, 1));
UPDATE leaderboard_profiles SET is_default = 0;
