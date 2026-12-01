CREATE TABLE IF NOT EXISTS tracks (
  spotify_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT,
  album_art_url TEXT,
  duration_ms INTEGER,
  bot_file_id TEXT,
  storage_chat_id TEXT,
  storage_message_id INTEGER,
  input_document_id TEXT,
  input_document_access_hash TEXT,
  input_document_file_ref TEXT,
  ingested_at INTEGER
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id TEXT NOT NULL,
  spotify_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (playlist_id, spotify_id)
);

CREATE TABLE IF NOT EXISTS wanted (
  spotify_id TEXT PRIMARY KEY,
  title TEXT,
  artist TEXT,
  album TEXT,
  album_art_url TEXT,
  duration_ms INTEGER,
  added_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS played_log (
  spotify_id TEXT PRIMARY KEY,
  title TEXT,
  artist TEXT,
  album TEXT,
  album_art_url TEXT,
  duration_ms INTEGER,
  first_played_at INTEGER NOT NULL,
  last_played_at INTEGER NOT NULL,
  is_known INTEGER NOT NULL DEFAULT 0,
  play_count INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_playlist_tracks_playlist ON playlist_tracks(playlist_id);
CREATE INDEX IF NOT EXISTS idx_played_log_last ON played_log(last_played_at);
CREATE INDEX IF NOT EXISTS idx_wanted_added ON wanted(added_at);
