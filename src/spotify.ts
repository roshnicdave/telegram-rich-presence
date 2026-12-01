import type { Env } from './env';
import type { SpotifyTrack } from './types';

export const SPOTIFY_SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-library-read',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ');

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_URL = 'https://api.spotify.com/v1';

interface TokenResponse {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
}

async function basicAuth(env: Env): Promise<string> {
  return btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);
}

export async function getAccessToken(env: Env, forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh) {
    const cached = await env.KV.get('spotify_access_token');
    const expiry = Number(await env.KV.get('spotify_access_expires'));
    if (cached && expiry && now < expiry - 30_000) {
      return cached;
    }
  }

  const refreshToken = await env.KV.get('spotify_refresh_token');
  if (!refreshToken) {
    throw new Error('No Spotify refresh token stored. Run the Spotify OAuth login first.');
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${await basicAuth(env)}`,
    },
    body: params.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Spotify token refresh failed: ${text}`);
  }

  const data: TokenResponse = await res.json();
  await env.KV.put('spotify_access_token', data.access_token, { expirationTtl: data.expires_in - 60 });
  if (data.refresh_token) {
    await env.KV.put('spotify_refresh_token', data.refresh_token);
  }
  return data.access_token;
}

export async function exchangeCode(env: Env, code: string, redirectUri: string): Promise<string> {
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${await basicAuth(env)}`,
    },
    body: params.toString(),
  });
  if (!res.ok) {
    throw new Error(`Spotify code exchange failed: ${await res.text()}`);
  }
  const data: TokenResponse = await res.json();
  if (data.refresh_token) {
    await env.KV.put('spotify_refresh_token', data.refresh_token);
  }
  await env.KV.put('spotify_access_token', data.access_token, { expirationTtl: data.expires_in - 60 });
  return data.refresh_token ?? '';
}

export function buildAuthUrl(env: Env, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: env.SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SPOTIFY_SCOPES,
    state,
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

async function spotifyGet(env: Env, path: string): Promise<any> {
  const token = await getAccessToken(env);
  const res = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`Spotify ${path} failed: ${await res.text()}`);
  return res.json();
}

function mapTrack(item: any): SpotifyTrack {
  const images = item.album?.images ?? [];
  return {
    spotify_id: item.id,
    title: item.name,
    artist: (item.artists ?? []).map((a: any) => a.name).join(', '),
    album: item.album?.name ?? '',
    album_art_url: images.length ? images[0].url : null,
    duration_ms: item.duration_ms ?? 0,
    is_local: item.is_local ?? false,
  };
}

export async function getCurrentlyPlaying(env: Env): Promise<SpotifyTrack & { is_playing: boolean; progress_ms: number } | null> {
  const data = await spotifyGet(env, '/me/player/currently-playing?additional_types=track');
  if (!data || !data.item) return null;
  return { ...mapTrack(data.item), is_playing: data.is_playing ?? false, progress_ms: data.progress_ms ?? 0 };
}

export async function searchSpotifyTracks(env: Env, query: string, limit = 20): Promise<SpotifyTrack[]> {
  const q = encodeURIComponent(query);
  const data = await spotifyGet(env, `/search?type=track&limit=${limit}&q=${q}`);
  return ((data?.tracks?.items ?? []) as any[]).map(mapTrack);
}

export async function getSpotifyTrack(env: Env, id: string): Promise<SpotifyTrack | null> {
  const data = await spotifyGet(env, `/tracks/${id}`);
  return data ? mapTrack(data) : null;
}

export async function getSavedTracks(env: Env, limit = 50, offset = 0): Promise<SpotifyTrack[]> {
  const data = await spotifyGet(env, `/me/tracks?limit=${limit}&offset=${offset}`);
  return ((data?.items ?? []) as any[]).map((it) => mapTrack(it.track));
}
