import { TelegramClient } from '@mtcute/core/client.js';
import { MemoryStorage, Long } from '@mtcute/core';
import type { tl } from '@mtcute/core';
import type { Env } from './env';
import type { Track } from './types';
import { JsCryptoProvider } from './jscrypto';
import { CfTcpTransport, CfPlatform } from './cf-transport';

const SESSION_KEY = 'mtcute_session';

export function hasSession(env: Env): Promise<string | null> {
  return env.KV.get(SESSION_KEY);
}

function toInputDocument(id: string | null, accessHash: string | null, fileReference?: Uint8Array | null): tl.RawInputDocument {
  return {
    _: 'inputDocument',
    id: Long.fromString(id ?? '0'),
    accessHash: Long.fromString(accessHash ?? '0'),
    fileReference: fileReference && fileReference.length > 0 ? fileReference : new Uint8Array(),
  };
}

function buildClient(env: Env): TelegramClient {
  return new TelegramClient({
    apiId: Number(env.TG_API_ID),
    apiHash: env.TG_API_HASH,
    storage: new MemoryStorage(),
    crypto: new JsCryptoProvider(),
    transport: new CfTcpTransport(),
    platform: new CfPlatform(),
  });
}

async function withUserbot(env: Env, fn: (client: TelegramClient) => Promise<void>): Promise<void> {
  const session = await env.KV.get(SESSION_KEY);
  if (!session) throw new Error('No mtcute session in KV');

  const client = buildClient(env);
  try {
    await client.importSession(session);
    await fn(client);
    const updated = await client.exportSession();
    if (updated !== session) await env.KV.put(SESSION_KEY, updated);
  } finally {
    await client.destroy().catch(() => {});
  }
}

function resolveStoragePeer(storageChatId: string): string | number {
  const trimmed = storageChatId.trim();
  return /^-?\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
}

export async function syncNowPlaying(env: Env, track: Track): Promise<void> {
  if (track.input_document_id == null || track.input_document_access_hash == null) return;
  await withUserbot(env, async (client) => {
    const inputDoc = toInputDocument(
      track.input_document_id,
      track.input_document_access_hash,
      track.input_document_file_ref ? Uint8Array.from(Buffer.from(track.input_document_file_ref, 'hex')) : null
    );
    await client.call({ _: 'account.saveMusic', id: inputDoc });
    await client.call({ _: 'messages.reportMusicListen', id: inputDoc, listenedDuration: 30 });
  });
}

export async function scanStorageForDocuments(env: Env): Promise<number> {
  const setting = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'storage_chat_id'`).first();
  const chatId = (setting as any)?.value || env.STORAGE_CHAT_ID;
  if (!chatId) return 0;
  let resolved = 0;
  await withUserbot(env, async (client) => {
    const peer = await client.resolvePeer(resolveStoragePeer(chatId));
    const history = await client.getHistory(peer, { limit: 100 });
    for (const msg of history) {
      const raw = (msg.media as any)?.raw;
      if (!raw || raw._ !== 'document') continue;
      const row = await env.DB.prepare(`SELECT spotify_id, input_document_id FROM tracks WHERE storage_message_id = ?`)
        .bind(msg.id)
        .first();
      if (!row || (row as any).input_document_id != null) continue;
      const fileRefHex = Buffer.from(raw.fileReference ?? new Uint8Array()).toString('hex');
      await env.DB.prepare(
        `UPDATE tracks SET input_document_id = ?, input_document_access_hash = ?, input_document_file_ref = ? WHERE spotify_id = ?`
      )
        .bind(raw.id.toString(), raw.accessHash.toString(), fileRefHex, (row as any).spotify_id)
        .run();
      resolved++;
    }
  });
  return resolved;
}
