import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

/** 将素材内嵌为数据地址，使发布后的演出也能离线打开。 */
async function dataUrl(path, mimeType) {
  const bytes = await readFile(path);
  return 'data:' + mimeType + ';base64,' + bytes.toString('base64');
}

const [template, filmSpec, audio, bundle] = await Promise.all([
  readFile('src/index.html', 'utf8'),
  readFile('assets/film.json', 'utf8'),
  dataUrl('assets/mix.mp3', 'audio/mpeg'),
  build({ entryPoints: ['src/viewer.ts'], bundle: true, minify: true, target: 'es2022', write: false })
]);
const film = JSON.parse(filmSpec);
for (const [name, sprite] of Object.entries(film.assets)) {
  sprite.url = await dataUrl('assets/art/' + name + '.webp', 'image/webp');
}
const payload = JSON.stringify({ beats: film.beats, assets: film.assets, audio, cost: film.cost }).replaceAll('<', '\\u003c');
const html = template.replace('__JS__', () => bundle.outputFiles[0].text).replace('__DATA__', () => payload);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
