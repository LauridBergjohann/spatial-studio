import { writeFile, readFile, realpath } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const root = resolve('../bergjohann-com-studio-test');
if (
  (await realpath(root)).toLowerCase() !== root.toLowerCase() ||
  !(await readFile(join(root, 'package.json'), 'utf8')).includes('"preview:blog"')
)
  throw new Error('Zuerst die eigenständige Website-Kopie mit Integration einrichten.');
const key = process.env.DELIVERY_KEY;
if (!key || !/^[a-f0-9]{64}$/.test(key) || process.env.ORIGIN !== 'http://127.0.0.1:5181')
  throw new Error('Studio-Konfiguration prüfen.');
const path = join(root, '.env.studio.local');
const marker = '# Spatial Studio local delivery';
const previous = await readFile(path, 'utf8').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (previous !== null && !previous.startsWith(marker + '\n'))
  throw new Error('Die vorhandene Konfiguration gehört nicht zu Studio.');
await writeFile(
  path,
  [
    marker,
    'BLOG_SOURCE=studio',
    'SPATIAL_STUDIO_URL=' + process.env.ORIGIN,
    'SPATIAL_STUDIO_READ_TOKEN=' + key,
    ''
  ].join('\n'),
  { mode: 0o600, flag: previous === null ? 'wx' : 'w' }
);
console.log('Lokaler Lesezugang eingerichtet. In der Testkopie npm run preview:blog starten.');
