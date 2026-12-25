// Opens the studio page in a browser and hands back finished pictures.
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import type { Picture } from '../tools/studio.ts';

export async function openStudio() {
  let receive: (data: Buffer) => void = () => {};
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), server: { port: 5199, hmr: false, watch: null }, logLevel: 'error',
    plugins: [{
      name: 'film', configureServer: ({ middlewares }) => {
        middlewares.use('/__film', (request, response) => {
          const chunks: Buffer[] = [];
          request.on('data', (c: Buffer) => chunks.push(c)).on('end', () => { receive(Buffer.concat(chunks)); response.end(); });
        });
      },
    }],
  });
  await server.listen();
  const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] });
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`${server.resolvedUrls!.local[0]}tools/studio.html`);
  await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 120_000 });
  return {
    async shoot(picture: Picture) {
      const data = new Promise<Buffer>((done) => { receive = done; });
      await page.evaluate((q) => (window as unknown as { shoot(q: unknown): Promise<void> }).shoot(q), picture);
      return data;
    },
    async close() { await browser.close(); await server.close(); },
    gpu: () => page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2')!; return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL) as string; }),
  };
}
