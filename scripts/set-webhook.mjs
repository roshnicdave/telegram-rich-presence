import { readFileSync } from 'node:fs';

try {
  for (const line of readFileSync('.dev.vars', 'utf8').split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0) process.env[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
} catch {}

const webhookUrl = process.argv[2];
const token = process.env.BOT_TOKEN;
const secret = process.env.ADMIN_SECRET || '';

if (!webhookUrl || !token) {
  console.error('Usage: node scripts/set-webhook.mjs <WEBHOOK_URL>');
  process.exit(1);
}

const body = { url: `${webhookUrl.replace(/\/$/, '')}/tg` };
if (secret) body.secret_token = secret;

const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
console.log(await res.text());
