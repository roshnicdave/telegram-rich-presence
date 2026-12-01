import type { Env } from './env';
import { handleUpdate } from './bot';
import { scheduled as runSync } from './sync';
import { buildAuthUrl, exchangeCode, getSavedTracks } from './spotify';
import * as db from './db';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function text(body: string, status = 200, contentType = 'text/html'): Response {
  return new Response(body, { status, headers: { 'Content-Type': contentType } });
}

function authorized(env: Env, request: Request): boolean {
  if (!env.ADMIN_SECRET) return true;
  const header = request.headers.get('Authorization') ?? '';
  return header === `Bearer ${env.ADMIN_SECRET}`;
}

async function handleWebhook(env: Env, request: Request): Promise<Response> {
  if (env.ADMIN_SECRET && request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.ADMIN_SECRET) {
    return text('Unauthorized', 401, 'text/plain');
  }
  let update: any;
  try {
    update = await request.json();
  } catch {
    return text('Bad request', 400, 'text/plain');
  }
  try {
    await handleUpdate(env, update);
  } catch (e) {
    console.error(e);
  }
  return text('ok', 200, 'text/plain');
}

async function handleLogin(env: Env, origin: string): Promise<Response> {
  const state = crypto.randomUUID();
  await env.KV.put('spotify_oauth_state', state, { expirationTtl: 600 });
  return Response.redirect(buildAuthUrl(env, `${origin}/spotify/callback`, state), 302);
}

async function handleCallback(env: Env, request: Request, origin: string): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (state !== (await env.KV.get('spotify_oauth_state'))) {
    return text('Invalid state.', 400, 'text/plain');
  }
  if (!code) return text('Missing code.', 400, 'text/plain');
  try {
    await exchangeCode(env, code, `${origin}/spotify/callback`);
    return text('<h1>Spotify connected ✅</h1><p>You can close this tab.</p>');
  } catch (e) {
    return text(`Spotify login failed: ${(e as Error).message}`, 500, 'text/plain');
  }
}

async function handleWanted(env: Env): Promise<Response> {
  return json({ tracks: await db.listWanted(env.DB) });
}

async function handleImport(env: Env): Promise<Response> {
  const saved = await getSavedTracks(env, 50);
  let added = 0;
  for (const t of saved) {
    const existing = await db.getTrack(env.DB, t.spotify_id);
    if (!existing) {
      await db.upsertWanted(env.DB, t);
      added++;
    }
  }
  return json({ added });
}

async function handleIngest(env: Env, request: Request): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }
  const spotifyId: string = body.spotify_id;
  if (!spotifyId) return json({ error: 'spotify_id required' }, 400);

  const existing = (await db.getTrack(env.DB, spotifyId)) ?? {
    spotify_id: spotifyId,
    title: '',
    artist: '',
    album: null,
    album_art_url: null,
    duration_ms: null,
    bot_file_id: null,
    storage_chat_id: null,
    storage_message_id: null,
    input_document_id: null,
    input_document_access_hash: null,
    input_document_file_ref: null,
    ingested_at: null,
  };

  await db.upsertTrack(env.DB, {
    ...existing,
    title: body.title ?? existing.title,
    artist: body.artist ?? existing.artist,
    album: body.album ?? existing.album,
    album_art_url: body.album_art_url ?? existing.album_art_url,
    duration_ms: body.duration_ms ?? existing.duration_ms,
    bot_file_id: body.bot_file_id ?? existing.bot_file_id,
    storage_chat_id: body.storage_chat_id ?? existing.storage_chat_id,
    storage_message_id: body.storage_message_id ?? existing.storage_message_id,
    ingested_at: Date.now(),
  });
  await db.removeWanted(env.DB, spotifyId);
  return json({ ok: true, spotify_id: spotifyId });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = url.origin;
    const method = request.method;

    if (url.pathname === '/health') return text('ok', 200, 'text/plain');
    if (url.pathname === '/tg' && method === 'POST') return handleWebhook(env, request);
    if (url.pathname === '/spotify/login' && method === 'GET') return handleLogin(env, origin);
    if (url.pathname === '/spotify/callback' && method === 'GET') return handleCallback(env, request, origin);
    if (url.pathname === '/api/wanted' && method === 'GET') {
      return authorized(env, request) ? handleWanted(env) : text('Unauthorized', 401, 'text/plain');
    }
    if (url.pathname === '/api/import' && method === 'POST') {
      return authorized(env, request) ? handleImport(env) : text('Unauthorized', 401, 'text/plain');
    }
    if (url.pathname === '/api/ingest' && method === 'POST') {
      return authorized(env, request) ? handleIngest(env, request) : text('Unauthorized', 401, 'text/plain');
    }
    return text('not found', 404, 'text/plain');
  },

  async scheduled(_controller: unknown, env: Env): Promise<void> {
    try {
      await runSync(env);
    } catch (e) {
      console.error(e);
    }
  },
};
