// Makes the smaller copies of the website's pictures for phones, from the ones that render-images.ts took.
// Usage: node scripts/small-images.ts [name filter]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const folder = fileURLToPath(new URL('../public/renders/', import.meta.url)), SIZE = { width: 1200, height: 840 }, filter = process.argv[2] ?? '';
const browser = await chromium.launch({ channel: 'msedge' }), page = await browser.newPage();
try {
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.webp') && !f.endsWith('-small.webp') && f.includes(filter))) {
    const source = readFileSync(folder + file);
    const small = await page.evaluate(async ({ data, width, height, quality }) => {
      const picture = await createImageBitmap(await (await fetch(data)).blob(), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      canvas.getContext('2d')!.drawImage(picture, 0, 0);
      return canvas.toDataURL('image/webp', quality);
    }, { data: `data:image/webp;base64,${source.toString('base64')}`, ...SIZE, quality: file.includes('drawing') || file.includes('architecture') ? 0.88 : 0.8 });
    const data = Buffer.from(small.slice(small.indexOf(',') + 1), 'base64');
    writeFileSync(folder + file.replace('.webp', '-small.webp'), data);
    console.log(file, `${Math.round(source.length / 1024)} KB, small ${Math.round(data.length / 1024)} KB`);
  }
} finally {
  await browser.close();
}
