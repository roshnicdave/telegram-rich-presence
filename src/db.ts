import type { Track, SpotifyTrack, Playlist } from './types';

const trackCols = `spotify_id, title, artist, album, album_art_url, duration_ms, bot_file_id, storage_chat_id, storage_message_id, input_document_id, input_document_access_hash, input_document_file_ref, ingested_at`;

function rowToTrack(r: any): Track {
  return {
    spotify_id: r.spotify_id,
    title: r.title,
    artist: r.artist,
    album: r.album,
    album_art_url: r.album_art_url,
    duration_ms: r.duration_ms,
    bot_file_id: r.bot_file_id,
    storage_chat_id: r.storage_chat_id,
    storage_message_id: r.storage_message_id,
    input_document_id: r.input_document_id,
    input_document_access_hash: r.input_document_access_hash,
    input_document_file_ref: r.input_document_file_ref,
    ingested_at: r.ingested_at,
  };
}

export async function getTrack(db: D1Database, spotifyId: string): Promise<Track | null> {
  const r = await db.prepare(`SELECT ${trackCols} FROM tracks WHERE spotify_id = ?`).bind(spotifyId).first();
  return r ? rowToTrack(r) : null;
}

export async function upsertTrack(db: D1Database, t: Track): Promise<void> {
  await db
    .prepare(
      `INSERT INTO tracks (spotify_id, title, artist, album, album_art_url, duration_ms, bot_file_id, storage_chat_id, storage_message_id, input_document_id, input_document_access_hash, input_document_file_ref, ingested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(spotify_id) DO UPDATE SET
         title=excluded.title, artist=excluded.artist, album=excluded.album, album_art_url=excluded.album_art_url,
         duration_ms=excluded.duration_ms, bot_file_id=excluded.bot_file_id, storage_chat_id=excluded.storage_chat_id,
         storage_message_id=excluded.storage_message_id, input_document_id=excluded.input_document_id,
         input_document_access_hash=excluded.input_document_access_hash, input_document_file_ref=excluded.input_document_file_ref,
         ingested_at=excluded.ingested_at`
    )
    .bind(
      t.spotify_id, t.title, t.artist, t.album, t.album_art_url, t.duration_ms, t.bot_file_id,
      t.storage_chat_id, t.storage_message_id, t.input_document_id, t.input_document_access_hash,
      t.input_document_file_ref, t.ingested_at
    )
    .run();
}

export async function searchTracks(db: D1Database, query: string, limit = 20): Promise<Track[]> {
  const like = `%${query}%`;
  const r = await db
    .prepare(
      `SELECT ${trackCols} FROM tracks WHERE title LIKE ? OR artist LIKE ? OR album LIKE ? ORDER BY ingested_at DESC LIMIT ?`
    )
    .bind(like, like, like, limit)
    .all();
  return (r.results as any[]).map(rowToTrack);
}

export async function recentTracks(db: D1Database, limit = 30): Promise<Track[]> {
  const r = await db.prepare(`SELECT ${trackCols} FROM tracks ORDER BY ingested_at DESC LIMIT ?`).bind(limit).all();
  return (r.results as any[]).map(rowToTrack);
}

export async function countLibrary(db: D1Database): Promise<number> {
  const r = await db.prepare(`SELECT COUNT(*) AS c FROM tracks`).first();
  return Number(r?.c ?? 0);
}

export async function upsertWanted(db: D1Database, t: SpotifyTrack): Promise<void> {
  await db
    .prepare(
      `INSERT INTO wanted (spotify_id, title, artist, album, album_art_url, duration_ms, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(spotify_id) DO UPDATE SET title=excluded.title, artist=excluded.artist, album=excluded.album,
         album_art_url=excluded.album_art_url, duration_ms=excluded.duration_ms`
    )
    .bind(t.spotify_id, t.title, t.artist, t.album, t.album_art_url, t.duration_ms, Date.now())
    .run();
}

export async function removeWanted(db: D1Database, spotifyId: string): Promise<void> {
  await db.prepare(`DELETE FROM wanted WHERE spotify_id = ?`).bind(spotifyId).run();
}

export async function listWanted(db: D1Database): Promise<SpotifyTrack[]> {
  const r = await db.prepare(`SELECT spotify_id, title, artist, album, album_art_url, duration_ms FROM wanted ORDER BY added_at ASC`).all();
  return (r.results as any[]).map((x) => ({
    spotify_id: x.spotify_id,
    title: x.title,
    artist: x.artist,
    album: x.album,
    album_art_url: x.album_art_url,
    duration_ms: x.duration_ms,
  }));
}

export async function countWanted(db: D1Database): Promise<number> {
  const r = await db.prepare(`SELECT COUNT(*) AS c FROM wanted`).first();
  return Number(r?.c ?? 0);
}

export async function upsertPlayed(db: D1Database, t: SpotifyTrack, isKnown: boolean): Promise<void> {
  await db
    .prepare(
      `INSERT INTO played_log (spotify_id, title, artist, album, album_art_url, duration_ms, first_played_at, last_played_at, is_known, play_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT(spotify_id) DO UPDATE SET
         title=excluded.title, artist=excluded.artist, album=excluded.album, album_art_url=excluded.album_art_url,
         duration_ms=excluded.duration_ms, last_played_at=excluded.last_played_at, is_known=excluded.is_known,
         play_count=played_log.play_count + 1`
    )
    .bind(t.spotify_id, t.title, t.artist, t.album, t.album_art_url, t.duration_ms, Date.now(), Date.now(), isKnown ? 1 : 0)
    .run();
}

export async function getPlaylists(db: D1Database): Promise<Playlist[]> {
  const r = await db.prepare(`SELECT id, name, created_at FROM playlists ORDER BY created_at ASC`).all();
  return r.results as unknown as Playlist[];
}

export async function getPlaylist(db: D1Database, id: string): Promise<Playlist | null> {
  const r = await db.prepare(`SELECT id, name, created_at FROM playlists WHERE id = ?`).bind(id).first();
  return (r as unknown as Playlist) ?? null;
}

export async function createPlaylist(db: D1Database, id: string, name: string): Promise<void> {
  await db.prepare(`INSERT INTO playlists (id, name, created_at) VALUES (?, ?, ?)`).bind(id, name, Date.now()).run();
}

export async function addToPlaylist(db: D1Database, playlistId: string, spotifyId: string): Promise<void> {
  const pos = await db.prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS p FROM playlist_tracks WHERE playlist_id = ?`).bind(playlistId).first();
  const position = Number((pos as any)?.p ?? 0);
  await db
    .prepare(`INSERT OR IGNORE INTO playlist_tracks (playlist_id, spotify_id, position) VALUES (?, ?, ?)`)
    .bind(playlistId, spotifyId, position)
    .run();
}

export async function listPlaylistTracks(db: D1Database, playlistId: string): Promise<Track[]> {
  const r = await db
    .prepare(
      `SELECT ${trackCols.split(', ').map((c) => 't.' + c).join(', ')}
       FROM playlist_tracks pt JOIN tracks t ON t.spotify_id = pt.spotify_id
       WHERE pt.playlist_id = ? ORDER BY pt.position ASC`
    )
    .bind(playlistId)
    .all();
  return (r.results as any[]).map(rowToTrack);
}

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const r = await db.prepare(`SELECT value FROM settings WHERE key = ?`).bind(key).first();
  return (r as any)?.value ?? null;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .bind(key, value)
    .run();
}
