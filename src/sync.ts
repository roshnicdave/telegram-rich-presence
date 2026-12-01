import type { Env } from './env';
import * as db from './db';
import { getCurrentlyPlaying } from './spotify';
import { syncNowPlaying, scanStorageForDocuments, hasSession } from './profile';
import { sendMessage } from './telegram';

export async function scheduled(env: Env): Promise<void> {
  let current: Awaited<ReturnType<typeof getCurrentlyPlaying>> = null;
  try {
    current = await getCurrentlyPlaying(env);
  } catch {}

  if (current && current.spotify_id) {
    const spotifyTrack = {
      spotify_id: current.spotify_id,
      title: current.title,
      artist: current.artist,
      album: current.album,
      album_art_url: current.album_art_url,
      duration_ms: current.duration_ms,
    };
    const track = await db.getTrack(env.DB, current.spotify_id);
    const isKnown = !!track;

    await db.upsertPlayed(env.DB, spotifyTrack, isKnown);

    if (!isKnown) {
      await db.upsertWanted(env.DB, spotifyTrack);
    } else if (track.bot_file_id && track.input_document_id && (await hasSession(env))) {
      const lastSynced = await db.getSetting(env.DB, 'last_synced_spotify_id');
      if (lastSynced !== current.spotify_id) {
        try {
          await syncNowPlaying(env, track);
          await db.setSetting(env.DB, 'last_synced_spotify_id', current.spotify_id);
        } catch {}
      }
    }
  }

  const storageChat = (await db.getSetting(env.DB, 'storage_chat_id')) || env.STORAGE_CHAT_ID;
  if (storageChat && (await hasSession(env))) {
    const unresolved = await env.DB.prepare(
      `SELECT COUNT(*) AS c FROM tracks WHERE bot_file_id IS NOT NULL AND input_document_id IS NULL`
    ).first();
    if (Number((unresolved as any)?.c ?? 0) > 0) {
      try {
        await scanStorageForDocuments(env);
      } catch {}
    }
  }

  const wanted = await db.countWanted(env.DB);
  const threshold = Number(env.GAP_THRESHOLD || '10');
  if (wanted >= threshold) {
    const ownerChat = await db.getSetting(env.DB, 'owner_chat_id');
    const lastNotify = Number((await db.getSetting(env.DB, 'last_gap_notified_at')) ?? '0');
    if (ownerChat && Date.now() - lastNotify > 12 * 60 * 60 * 1000) {
      await db.setSetting(env.DB, 'last_gap_notified_at', String(Date.now()));
      await sendMessage(
        env.BOT_TOKEN,
        ownerChat,
        `📥 You've played *${wanted}* songs that aren't in your library yet.\n\nRun the refill tool on your Mac.`,
        { parse_mode: 'Markdown' }
      );
    }
  }
}
