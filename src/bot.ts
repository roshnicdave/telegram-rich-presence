import type { Env } from './env';
import type { Track, SpotifyTrack } from './types';
import { answerCallbackQuery, answerInlineQuery, editMessageText, sendAudio, sendMessage } from './telegram';
import * as db from './db';
import { getCurrentlyPlaying, getSavedTracks, searchSpotifyTracks } from './spotify';

function fmt(t: { title: string; artist: string }): string {
  return `${t.title} — ${t.artist}`;
}

function parseCallbackData(data: string): { action: string; args: string[] } {
  const [action, ...args] = data.split(':');
  return { action, args };
}

function playButton(id: string) {
  return { text: '▶ Play', callback_data: `p:${id}` };
}

function addToPlaylistButton(id: string) {
  return { text: '➕ Playlist', callback_data: `ap:${id}` };
}

function saveWantedButton(id: string) {
  return { text: '➕ Save', callback_data: `w:${id}` };
}

async function sendTrack(env: Env, chatId: string | number, track: Track) {
  if (!track.bot_file_id) {
    await sendMessage(env.BOT_TOKEN, chatId, `⚠️ "${fmt(track)}" hasn't been downloaded yet. Run the refill tool.`);
    return;
  }
  await sendAudio(env.BOT_TOKEN, chatId, track.bot_file_id, {
    title: track.title,
    performer: track.artist,
    ...(track.duration_ms ? { duration: Math.round(track.duration_ms / 1000) } : {}),
    thumb: track.album_art_url ?? undefined,
  });
}

async function onStart(env: Env, chatId: string | number) {
  await db.setSetting(env.DB, 'owner_chat_id', String(chatId));
  const libCount = await db.countLibrary(env.DB);
  const wantedCount = await db.countWanted(env.DB);
  await sendMessage(
    env.BOT_TOKEN,
    chatId,
    [
      '🎵 *Telegram Rich Presence* — your personal Spotify library on Telegram.',
      '',
      `• Library: *${libCount}* tracks`,
      `• Wanted: *${wantedCount}*`,
      '',
      '*How to use:*',
      `• Search inline: \`@${env.BOT_USERNAME} song name\``,
      '• `/now` — what you\'re playing',
      '• `/library` — browse',
      '• `/playlists` — playlists',
      '• `/import` — pull Spotify saved tracks',
      '• `/wanted` — pending downloads',
    ].join('\n'),
    { parse_mode: 'Markdown' }
  );
}

async function onNow(env: Env, chatId: string | number) {
  let current: Awaited<ReturnType<typeof getCurrentlyPlaying>> = null;
  try {
    current = await getCurrentlyPlaying(env);
  } catch {
    await sendMessage(env.BOT_TOKEN, chatId, '❌ Could not reach Spotify.');
    return;
  }
  if (!current) {
    await sendMessage(env.BOT_TOKEN, chatId, '🎵 Nothing playing on Spotify right now.');
    return;
  }
  const track = await db.getTrack(env.DB, current.spotify_id);
  const status = track ? (track.bot_file_id ? '✅ in your library' : '📥 in library (downloading)') : '❌ not in library yet';
  await sendMessage(env.BOT_TOKEN, chatId, `🎧 *${fmt(current)}*\nAlbum: ${current.album}\nStatus: ${status}`, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        track && track.bot_file_id ? [playButton(current.spotify_id)] : [],
        track ? [] : [saveWantedButton(current.spotify_id)],
      ].filter((r) => r.length > 0),
    },
  });
}

async function onLibrary(env: Env, chatId: string | number) {
  const tracks = await db.recentTracks(env.DB, 15);
  const count = await db.countLibrary(env.DB);
  if (tracks.length === 0) {
    await sendMessage(env.BOT_TOKEN, chatId, '📚 Library is empty. Use inline search or `/import`.');
    return;
  }
  const buttons = tracks.map((t) => [{ text: fmt(t), callback_data: `p:${t.spotify_id}` }, addToPlaylistButton(t.spotify_id)]);
  await sendMessage(env.BOT_TOKEN, chatId, `📚 *Library* (${count} tracks) — most recent:`, {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: buttons },
  });
}

async function onPlaylists(env: Env, chatId: string | number) {
  const playlists = await db.getPlaylists(env.DB);
  if (playlists.length === 0) {
    await sendMessage(env.BOT_TOKEN, chatId, 'No playlists yet. Create one below 👇', {
      reply_markup: { inline_keyboard: [[{ text: '➕ Create playlist', callback_data: 'newpl' }]] },
    });
    return;
  }
  const buttons = playlists.map((p) => [{ text: p.name, callback_data: `pl:${p.id}` }]);
  await sendMessage(env.BOT_TOKEN, chatId, '🎵 *Playlists*', {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: buttons },
  });
}

async function onWanted(env: Env, chatId: string | number) {
  const wanted = await db.listWanted(env.DB);
  if (wanted.length === 0) {
    await sendMessage(env.BOT_TOKEN, chatId, '✅ No pending downloads.');
    return;
  }
  const lines = wanted.slice(0, 20).map((t) => `• ${fmt(t)}`);
  await sendMessage(
    env.BOT_TOKEN,
    chatId,
    `📥 *${wanted.length} songs waiting to be downloaded*\n\n${lines.join('\n')}\n\nRun the refill tool on your Mac.`,
    { parse_mode: 'Markdown' }
  );
}

async function onImport(env: Env, chatId: string | number) {
  await sendMessage(env.BOT_TOKEN, chatId, '🔄 Pulling your Spotify saved tracks…');
  try {
    const saved = await getSavedTracks(env, 50);
    let added = 0;
    for (const t of saved) {
      const existing = await db.getTrack(env.DB, t.spotify_id);
      if (!existing) {
        await db.upsertWanted(env.DB, t);
        added++;
      }
    }
    await sendMessage(env.BOT_TOKEN, chatId, `✅ Added ${added} saved tracks. Run the refill tool to download them.`);
  } catch (e) {
    await sendMessage(env.BOT_TOKEN, chatId, `❌ Import failed: ${(e as Error).message}`);
  }
}

function audioResult(t: Track): any {
  return {
    type: 'audio',
    id: `lib:${t.spotify_id}`,
    audio_file_id: t.bot_file_id,
    title: t.title,
    performer: t.artist,
    audio_duration: Math.round((t.duration_ms ?? 0) / 1000),
    thumb_url: t.album_art_url ?? undefined,
  };
}

function spotifyResult(t: SpotifyTrack): any {
  return {
    type: 'article',
    id: `sp:${t.spotify_id}`,
    title: `🎵 ${t.title}`,
    description: `${t.artist} — ${t.album} (save to library)`,
    thumb_url: t.album_art_url ?? undefined,
    input_message_content: {
      message_text: `🎵 *${fmt(t)}*\n_${t.album}_\n\nNot in your library yet.`,
      parse_mode: 'Markdown',
    },
    reply_markup: { inline_keyboard: [[saveWantedButton(t.spotify_id)]] },
  };
}

async function handleInlineQuery(env: Env, inlineQuery: any) {
  const query = (inlineQuery.query ?? '').trim();
  const results: any[] = [];
  const seen = new Set<string>();

  if (query) {
    const libMatches = await db.searchTracks(env.DB, query, 10);
    for (const t of libMatches) {
      seen.add(t.spotify_id);
      if (t.bot_file_id) results.push(audioResult(t));
    }
    try {
      const spotifyMatches = await searchSpotifyTracks(env, query, 10);
      for (const t of spotifyMatches) {
        if (seen.has(t.spotify_id)) continue;
        seen.add(t.spotify_id);
        results.push(spotifyResult(t));
      }
    } catch {}
  } else {
    for (const t of await db.recentTracks(env.DB, 20)) {
      if (t.bot_file_id) results.push(audioResult(t));
    }
  }

  await answerInlineQuery(env.BOT_TOKEN, inlineQuery.id, results, {
    cache_time: 0,
    switch_pm_text: 'Open library',
    switch_pm_parameter: 'start',
  });
}

async function handleCallback(env: Env, callback: any) {
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const userId = callback.from?.id;
  const { action, args } = parseCallbackData(callback.data ?? '');

  if (!chatId) return;

  switch (action) {
    case 'p': {
      const track = await db.getTrack(env.DB, args[0]);
      if (track) await sendTrack(env, chatId, track);
      await answerCallbackQuery(env.BOT_TOKEN, callback.id);
      break;
    }
    case 'w': {
      const t = await db.getTrack(env.DB, args[0]);
      if (t) {
        await db.upsertWanted(env.DB, {
          spotify_id: t.spotify_id,
          title: t.title,
          artist: t.artist,
          album: t.album ?? '',
          album_art_url: t.album_art_url,
          duration_ms: t.duration_ms ?? 0,
        });
      }
      await answerCallbackQuery(env.BOT_TOKEN, callback.id, 'Saved to wanted list 📥');
      break;
    }
    case 'newpl': {
      await answerCallbackQuery(env.BOT_TOKEN, callback.id);
      await sendMessage(env.BOT_TOKEN, chatId, 'Send me a name for your new playlist.');
      await db.setSetting(env.DB, `awaiting_pl_name:${userId}`, '1');
      break;
    }
    case 'pl': {
      const playlistId = args[0];
      const tracks = await db.listPlaylistTracks(env.DB, playlistId);
      const playlist = await db.getPlaylist(env.DB, playlistId);
      const title = playlist?.name ?? 'Playlist';
      const buttons = tracks.slice(0, 30).map((t) => [{ text: fmt(t), callback_data: `p:${t.spotify_id}` }]);
      buttons.push([{ text: '▶ Play all', callback_data: `playall:${playlistId}` }]);
      await editMessageText(env.BOT_TOKEN, chatId, messageId, `🎵 *${title}* (${tracks.length} tracks):`, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: buttons },
      });
      await answerCallbackQuery(env.BOT_TOKEN, callback.id);
      break;
    }
    case 'playall': {
      const tracks = await db.listPlaylistTracks(env.DB, args[0]);
      for (const t of tracks.slice(0, 30)) {
        await sendTrack(env, chatId, t);
      }
      await answerCallbackQuery(env.BOT_TOKEN, callback.id, 'Playing playlist ▶');
      break;
    }
    case 'ap': {
      const trackId = args[0];
      const playlistId = args[1];
      if (playlistId) {
        await db.addToPlaylist(env.DB, playlistId, trackId);
        await answerCallbackQuery(env.BOT_TOKEN, callback.id, 'Added to playlist ✅');
        break;
      }
      const playlists = await db.getPlaylists(env.DB);
      if (playlists.length === 0) {
        await answerCallbackQuery(env.BOT_TOKEN, callback.id, 'Create a playlist first (/playlists)');
        break;
      }
      const buttons = playlists.map((p) => [{ text: p.name, callback_data: `ap:${trackId}:${p.id}` }]);
      await sendMessage(env.BOT_TOKEN, chatId, 'Add to which playlist?', {
        reply_markup: { inline_keyboard: buttons },
      });
      await answerCallbackQuery(env.BOT_TOKEN, callback.id);
      break;
    }
    default:
      await answerCallbackQuery(env.BOT_TOKEN, callback.id);
  }
}

async function handleMessage(env: Env, message: any) {
  const chatId = message.chat?.id;
  const userId = message.from?.id;
  const text: string = (message.text ?? '').trim();

  if (!chatId) return;

  const fwdChatId = message.forward_origin?.chat?.id ?? message.forward_from_chat?.id;
  if (fwdChatId) {
    const title = message.forward_origin?.chat?.title ?? message.forward_from_chat?.title ?? 'channel';
    await db.setSetting(env.DB, 'storage_chat_id', String(fwdChatId));
    await sendMessage(env.BOT_TOKEN, chatId, `✅ Storage channel set: ${title} (\`${fwdChatId}\`)\n\nPut this id in your refill tool's \`.env\` as \`STORAGE_CHAT_ID\`.`, { parse_mode: 'Markdown' });
    return;
  }

  const awaiting = await db.getSetting(env.DB, `awaiting_pl_name:${userId}`);
  if (awaiting === '1' && text && !text.startsWith('/')) {
    const id = crypto.randomUUID();
    await db.createPlaylist(env.DB, id, text.slice(0, 60));
    await db.setSetting(env.DB, `awaiting_pl_name:${userId}`, '0');
    await sendMessage(env.BOT_TOKEN, chatId, `✅ Created playlist "${text}". Add tracks via inline search → "➕ Playlist".`);
    return;
  }

  if (text.startsWith('/')) {
    const [command] = text.split(' ');
    const handlers: Record<string, () => Promise<void>> = {
      '/start': () => onStart(env, chatId),
      '/now': () => onNow(env, chatId),
      '/library': () => onLibrary(env, chatId),
      '/playlists': () => onPlaylists(env, chatId),
      '/wanted': () => onWanted(env, chatId),
      '/import': () => onImport(env, chatId),
    };
    if (handlers[command]) await handlers[command]();
  }
}

export async function handleUpdate(env: Env, update: any): Promise<void> {
  if (update.message) await handleMessage(env, update.message);
  else if (update.callback_query) await handleCallback(env, update.callback_query);
  else if (update.inline_query) await handleInlineQuery(env, update.inline_query);
}

export type { Track, SpotifyTrack };
