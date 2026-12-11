import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openServer } from './local.mjs';

test('loopback source serves the app, archive metadata, native captions and PCM range', async (t) => {
  const archive = await openServer();
  t.after(archive.close);
  const get = (path, init) => fetch(archive.url + path, init);
  const root = await get('/');
  assert.equal(root.status, 200);
  assert.match(await root.text(), /口述档案核听台/);
  const catalog = await (await get('/api/catalog')).json();
  assert.equal(catalog.recordings.length, 3);
  const header = await get('/media/north-master.wav?session=smoke', { headers: { Range: 'bytes=0-43' } });
  assert.equal(header.status, 206);
  assert.match(header.headers.get('Content-Range'), /^bytes 0-43\//);
  const wave = new Uint8Array(await header.arrayBuffer());
  assert.equal(new TextDecoder().decode(wave.slice(0, 4)), 'RIFF');
  const ledger = await (await get('/api/transfers?session=smoke')).json();
  assert.equal(ledger.rows[0].written, 44);
  const captions = await get('/tracks/north-master/zh.vtt');
  assert.match(captions.headers.get('content-type'), /text\/vtt/);
  assert.match(await captions.text(), /WEBVTT[\s\S]*北门/);
});
