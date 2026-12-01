import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';

const required = ['BOT_TOKEN', 'BOT_USERNAME', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'TG_API_ID', 'TG_API_HASH', 'ADMIN_SECRET'];
const secrets = ['BOT_TOKEN', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'TG_API_ID', 'TG_API_HASH', 'ADMIN_SECRET'];
const vars = ['BOT_USERNAME', 'STORAGE_CHAT_ID'];

const env = {};
for (const line of readFileSync('.dev.vars', 'utf8').split('\n')) {
  const eq = line.indexOf('=');
  if (eq > 0) env[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
}

for (const key of required) {
  if (!env[key]) {
    console.error(`Missing ${key} in .dev.vars`);
    process.exit(1);
  }
}

function sh(cmd, input) {
  return execSync(cmd, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] });
}

function resolveId(createCmd, listCmd, nameField, idField, name) {
  try {
    const out = sh(createCmd);
    const m = out.match(/database_id\s*=\s*"([^"]+)"/) || out.match(/\bid\s*=\s*"([^"]+)"/);
    if (m) return m[1];
    throw new Error('no id in output');
  } catch {
    const list = JSON.parse(sh(listCmd));
    const item = list.find((x) => x[nameField] === name);
    if (item && item[idField]) return item[idField];
    throw new Error('could not resolve id');
  }
}

const d1Id = resolveId('npx wrangler d1 create telegram-rich-presence', 'npx wrangler d1 list --json', 'name', 'uuid', 'telegram-rich-presence');
const kvId = resolveId('npx wrangler kv namespace create KV', 'npx wrangler kv namespace list', 'title', 'id', 'KV');

if (!existsSync('wrangler.jsonc')) {
  copyFileSync('wrangler.jsonc.example', 'wrangler.jsonc');
}

let config = readFileSync('wrangler.jsonc', 'utf8');
config = config.replace('REPLACE_WITH_D1_ID', d1Id).replace('REPLACE_WITH_KV_ID', kvId);
for (const v of vars) {
  config = config.replace(new RegExp(`("${v}"\\s*:\\s*")[^"]*`), `$1${env[v]}`);
}
writeFileSync('wrangler.jsonc', config);

console.log('Initializing D1 schema...');
sh('npx wrangler d1 execute telegram-rich-presence --remote --file=./schema.sql');

console.log('Setting secrets...');
for (const s of secrets) {
  sh(`npx wrangler secret put ${s}`, env[s]);
}

console.log('Deploying...');
const deploy = sh('npx wrangler deploy');
console.log(deploy);

const urlMatch = deploy.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/);
const workerUrl = urlMatch ? urlMatch[0] : process.argv[2];

if (workerUrl) {
  console.log(`Setting webhook at ${workerUrl}...`);
  sh(`node scripts/set-webhook.mjs ${workerUrl}`, undefined);
  console.log(`\nDone. Next steps:\n  1. Connect Spotify: ${workerUrl}/spotify/login\n  2. Generate userbot session: node scripts/login.mjs (then run the printed kv put command)\n  3. Set bot commands in BotFather`);
} else {
  console.log('\nDeploy done, but I could not detect your workers.dev URL.\nRun: node scripts/set-webhook.mjs <YOUR_WORKER_URL>');
}
