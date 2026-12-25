// Bundles the prototype into one self-contained index.html that opens without a server.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const here = new URL('./', import.meta.url);
const require = createRequire(import.meta.url);
const read = (path) => readFile(new URL(path, here), 'utf8');

const bundle = await build({ entryPoints: [new URL('src/main.js', here).pathname.replace(/^\/(\w:)/, '$1')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', legalComments: 'inline' });
const font = await readFile(require.resolve('@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2'));
const face = `@font-face{font-family:Archivo;font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")}\n`;
const script = bundle.outputFiles[0].text.replaceAll('</script', '<\\/script');

const page = (await read('src/page.html'))
  .replace('/*STYLE*/', () => face)
  .replace('</style>', () => `</style>\n<style>STYLES</style>`)
  .replace('STYLES', await read('src/style.css').then((css) => () => css))
  .replace('/*SCRIPT*/', () => script);
await writeFile(new URL('index.html', here), page);
console.log(`index.html ${(page.length / 1024).toFixed(0)} KB`);
