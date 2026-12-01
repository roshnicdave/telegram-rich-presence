export interface Track {
  spotify_id: string;
  title: string;
  artist: string;
  album: string | null;
  album_art_url: string | null;
  duration_ms: number | null;
  bot_file_id: string | null;
  storage_chat_id: string | null;
  storage_message_id: number | null;
  input_document_id: string | null;
  input_document_access_hash: string | null;
  input_document_file_ref: string | null;
  ingested_at: number | null;
}

export interface SpotifyTrack {
  spotify_id: string;
  title: string;
  artist: string;
  album: string;
  album_art_url: string | null;
  duration_ms: number;
  is_local?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  created_at: number;
}
