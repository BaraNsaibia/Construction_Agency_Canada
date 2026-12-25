import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The API answers on the same address as the website, so the session cookie never crosses sites.
const proxy = { '/api': process.env.API_URL ?? 'http://127.0.0.1:8000' };

// `vite preview` serves the built site under the same content policy as production, so the browser tests notice what it would block.
const policy = readFileSync(new URL('../infra/web/Caddyfile', import.meta.url), 'utf8').match(/Content-Security-Policy "(.+)"/)![1];

// Browsers keep these files for a year, so their addresses carry a version made from what is in them.
const version = createHash('sha256');
for (const folder of ['film', 'models', 'renders', 'textures']) {
  const place = new URL(`public/${folder}/`, import.meta.url);
  for (const name of readdirSync(place).sort()) version.update(name).update(readFileSync(new URL(name, place)));
}

export default defineConfig({
  define: { __MEDIA__: JSON.stringify(version.digest('hex').slice(0, 10)) },
  plugins: [react(), tailwindcss()],
  server: { proxy },
  preview: { proxy, headers: { 'Content-Security-Policy': policy } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
