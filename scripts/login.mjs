import { TelegramClient, MemoryStorage } from '@mtcute/node';
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import qrcode from 'qrcode-terminal';

const apiId = Number(process.env.TG_API_ID);
const apiHash = process.env.TG_API_HASH;

if (!apiId || !apiHash) {
  console.error('Set TG_API_ID and TG_API_HASH first (https://my.telegram.org).');
  process.exit(1);
}

const client = new TelegramClient({ apiId, apiHash, storage: new MemoryStorage() });

if (process.argv.includes('--phone')) {
  await client.start({
    phone: () => client.input('Phone number (+...): '),
    code: () => client.input('Login code: '),
    password: () => client.input('2FA password (empty if none): ').then((p) => p || undefined),
  });
} else {
  console.log('Scan this with your phone (Telegram → Settings → Devices → Link Device):\n');
  await client.start({
    qrCodeHandler: (url) => {
      console.log('\n=== URL: ' + url + ' ===\n');
      qrcode.generate(url, { small: true });
    },
  });
}

const session = await client.exportSession();
writeFileSync('.mtcute-session', session);
await client.destroy();

try {
  execSync('npx wrangler kv key put --binding KV mtcute_session --path ./.mtcute-session --remote', { stdio: 'inherit' });
  console.log('\nSession uploaded to Cloudflare KV. Profile sync is now live.');
} catch {
  console.log('\nSession saved locally. Upload with: npx wrangler kv key put --binding KV mtcute_session --path ./.mtcute-session --remote');
}
