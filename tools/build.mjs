import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(source, 'dist');

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(target));
    else files.push(target);
  }
  return files;
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of ['index.html', 'app.css', 'src']) {
  await cp(join(source, name), join(output, name), {
    recursive: true,
    filter: (path) => relative(source, path).split(/[\\/]/)[1] !== 'server'
  });
}
const assets = [];
for (const path of (await collect(output)).sort()) {
  const body = await readFile(path);
  assets.push({
    path: relative(output, path).replaceAll('\\', '/'),
    bytes: body.byteLength,
    sha256: createHash('sha256').update(body).digest('hex')
  });
}
await writeFile(join(output, 'assets.json'), JSON.stringify({ entry: 'src/main.mjs', assets }, null, 2) + '\n');
console.log(`CaptionBuffer built ${assets.length} browser assets (${assets.reduce((sum, asset) => sum + asset.bytes, 0)} bytes)`);
