-- Dice Baseball: store data the way the API models it.
--
-- Additive: no tables, columns or rows are dropped. Two constraints are
-- replaced (team name length, team foreign keys on game_sessions).
--
-- Auth is the API's own (bcrypt + JWT), not Supabase Auth, and the browser
-- never queries tables directly: it only listens to Realtime broadcasts. So
-- table access is revoked from the public API roles; the server uses the
-- secret key, which bypasses RLS and grants.

-- ---------------------------------------------------------------------
-- Users: password hash for API-managed auth
-- ---------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- ---------------------------------------------------------------------
-- Teams: roster as JSONB. roster_slots can't represent tier rosters
-- (it allows one player per position and uses 'P' where the app uses 'SP').
-- ---------------------------------------------------------------------
ALTER TABLE teams ADD COLUMN IF NOT EXISTS roster JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS roster_complete BOOLEAN NOT NULL DEFAULT false;

-- Match the API's validation (1-50 characters)
ALTER TABLE teams DROP CONSTRAINT IF EXISTS team_name_length;
ALTER TABLE teams ADD CONSTRAINT team_name_length CHECK (char_length(name) BETWEEN 1 AND 50);

-- ---------------------------------------------------------------------
-- Game sessions: full game snapshot + optimistic-concurrency version +
-- per-player presence for the disconnect timeout
-- ---------------------------------------------------------------------
ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS game_data JSONB;
ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'arcade';
ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS home_last_seen TIMESTAMPTZ;
ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS visitor_last_seen TIMESTAMPTZ;

-- A game keeps its own copy of both rosters, so deleting a team must not be
-- blocked by games that used it
ALTER TABLE game_sessions DROP CONSTRAINT IF EXISTS game_sessions_home_team_id_fkey;
ALTER TABLE game_sessions ADD CONSTRAINT game_sessions_home_team_id_fkey
    FOREIGN KEY (home_team_id) REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE game_sessions DROP CONSTRAINT IF EXISTS game_sessions_visitor_team_id_fkey;
ALTER TABLE game_sessions ADD CONSTRAINT game_sessions_visitor_team_id_fkey
    FOREIGN KEY (visitor_team_id) REFERENCES teams(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_games_home_user ON game_sessions(home_user_id, status);
CREATE INDEX IF NOT EXISTS idx_games_visitor_user ON game_sessions(visitor_user_id, status);

-- ---------------------------------------------------------------------
-- Lock down the public API roles. The publishable key ships in the
-- frontend bundle; without this, "Users are viewable by everyone" would
-- expose emails and password hashes.
-- ---------------------------------------------------------------------
REVOKE ALL ON TABLE users, teams, roster_slots, game_sessions, game_moves, friends
    FROM anon, authenticated;

-- MLB player data is public reference data; read-only is fine
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE mlb_players FROM anon, authenticated;
