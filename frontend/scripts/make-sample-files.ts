// Makes the sample PDF documents of the demonstration project. Usage: node scripts/make-sample-files.ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const seed = (name: string) => fileURLToPath(new URL(`../../backend/app/seed_data/files/${name}`, import.meta.url));
const picture = (path: string) => `data:image/webp;base64,${readFileSync(path).toString('base64')}`;
const drawing = picture(fileURLToPath(new URL('../public/renders/hillcrest-drawing.webp', import.meta.url)));
const page = (body: string) => `<meta charset="utf-8"><style>
  body { margin: 0; font: 11pt/1.5 "Segoe UI", sans-serif; color: #111f2a; } h1 { font-size: 22pt; margin: 0 0 4mm; } h2 { font-size: 13pt; margin: 8mm 0 2mm; }
  table { width: 100%; border-collapse: collapse; } td, th { text-align: left; padding: 2mm 0; border-top: .3mm solid #111f2a; } .sample { color: #a32818; font-weight: 600; }
  .sheet { background: #1c4260; color: #fff; height: 209mm; position: relative; } .sheet img { width: 100%; height: 175mm; object-fit: contain; }
  .block { position: absolute; inset: auto 10mm 8mm; display: flex; justify-content: space-between; border-top: .4mm solid #fff; padding-top: 3mm; }
</style>${body}`;

const FILES = [
  { name: 'perspective-drawing.pdf', landscape: true, margin: '0', html: page(`<div class="sheet"><img src="${drawing}"><div class="block"><b>Hillcrest House, street view</b><span>Sample drawing. Not for construction.</span><span>Sheet A-901</span></div></div>`) },
  { name: 'progress-report.pdf', landscape: false, margin: '20mm', html: page(`<h1>Progress report</h1><p>Hillcrest House, Hudson</p><p class="sample">Sample document for the demonstration project.</p>
    <h2>Work completed</h2><p>The timber frame, the stairs and the metal roof are complete. On the ground floor, the outside walls are clad and the windows are in.</p>
    <h2>Work in progress</h2><table><tr><th>Work</th><th>Where</th></tr><tr><td>Outside walls</td><td>Upper floor and gables</td></tr><tr><td>Electrical wiring</td><td>Ground floor</td></tr><tr><td>Water, drainage and ventilation</td><td>Upper floors</td></tr><tr><td>Interior work</td><td>Ground floor</td></tr></table>
    <h2>Needs attention</h2><p>The windows for the upper floor and the attic have not arrived. Interior work upstairs waits for them.</p>`) },
];

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const tab = await browser.newPage();
  for (const f of FILES) {
    await tab.setContent(f.html, { waitUntil: 'load' });
    await tab.pdf({ path: seed(f.name), format: 'Letter', landscape: f.landscape, printBackground: true, margin: { top: f.margin, bottom: f.margin, left: f.margin, right: f.margin } });
    console.log(f.name);
  }
} finally {
  await browser.close();
}
