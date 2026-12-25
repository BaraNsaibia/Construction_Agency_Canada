// Creates .env from .env.example with random passwords. Never replaces an existing file.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), target = fileURLToPath(new URL('.env', root));
if (existsSync(target)) {
  console.log('.env already exists. Nothing was changed.');
} else {
  const text = readFileSync(new URL('.env.example', root), 'utf8').replace(/^(\w+PASSWORD)=$/gm, (_, name) => `${name}=${randomBytes(18).toString('base64url')}`);
  writeFileSync(target, text, { mode: 0o600, flag: 'wx' });
  console.log('Created .env with random passwords. Open it to see the local sign-in details.');
}
