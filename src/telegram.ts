export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  switch_inline_query?: string;
  switch_inline_query_current_chat?: string;
}

export type InlineKeyboardMarkup = { inline_keyboard: InlineKeyboardButton[][] };

export async function callTg(token: string, method: string, body: Record<string, unknown>): Promise<any> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json: any = await res.json();
  if (!json.ok) {
    throw new Error(`Telegram ${method} failed: ${JSON.stringify(json)}`);
  }
  return json.result;
}

export function sendMessage(token: string, chatId: string | number, text: string, extra: Record<string, unknown> = {}): Promise<any> {
  return callTg(token, 'sendMessage', { chat_id: chatId, text, ...extra });
}

export function editMessageText(
  token: string,
  chatId: string | number,
  messageId: number,
  text: string,
  extra: Record<string, unknown> = {}
): Promise<any> {
  return callTg(token, 'editMessageText', { chat_id: chatId, message_id: messageId, text, ...extra });
}

export function answerCallbackQuery(token: string, callbackQueryId: string, text?: string): Promise<any> {
  return callTg(token, 'answerCallbackQuery', { callback_query_id: callbackQueryId, text });
}

export function answerInlineQuery(token: string, inlineQueryId: string, results: unknown[], extra: Record<string, unknown> = {}): Promise<any> {
  return callTg(token, 'answerInlineQuery', { inline_query_id: inlineQueryId, results, ...extra });
}

export function sendAudio(
  token: string,
  chatId: string | number,
  audio: string,
  extra: Record<string, unknown> = {}
): Promise<any> {
  return callTg(token, 'sendAudio', { chat_id: chatId, audio, ...extra });
}
