import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openChromium } from './chromium.mjs';
import { openServer } from './local.mjs';

test('built workbench plays a real recording, seeks and assembles a reviewable handoff', { timeout: 40000 }, async (t) => {
  const siteRoot = fileURLToPath(new URL('../dist/', import.meta.url));
  const archive = await openServer({ siteRoot });
  t.after(archive.close);
  const browser = await openChromium();
  t.after(browser.close);
  const { cdp } = browser;
  await cdp.enable();
  await cdp.go(archive.url + '/');
  await cdp.until(`document.querySelector('#track-state').dataset.loaded === 'zh' && document.querySelector('#audio').readyState >= 1`);
  await cdp.value('#profile', 'direct');
  await cdp.until(`document.querySelector('#audio').currentSrc.includes('line=direct') && document.querySelector('#audio').readyState >= 2`);
  for (const [cueId, audioTime] of [['gate', 1.48], ['labels', 31.69], ['shift', 116.72]]) {
    await cdp.click(`[data-reference="${cueId}"]`);
    await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - ${audioTime}) < 0.01 && !document.querySelector('#audio').seeking`);
    await cdp.click(`[data-sample="${cueId}"]`);
  }
  await cdp.until(`document.querySelector('#alignment-grade').textContent.includes('已对齐')`);
  const alignment = await cdp.evaluate(`document.querySelector('#alignment-grade').textContent`);
  assert.match(alignment, /已取样 3\/3/);
  assert.match(alignment, /最大偏差 0 ms/);
  assert.match(await cdp.evaluate(`document.querySelector('#offset-effective').textContent`), /分段校调/);
  await cdp.click('[data-chapter="labels"]');
  await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - 31.69) < 0.01 && !document.querySelector('#audio').seeking`);
  await cdp.until(`document.querySelector('#active-caption').textContent.includes('标签')`);
  await cdp.click('#play');
  await cdp.until(`document.querySelector('#audio').currentTime > 31.75`);
  await cdp.click('#pause');
  await cdp.click('#wave-load');
  await cdp.until(`document.querySelector('#wave-info').textContent.includes('64 个采样格')`);
  await cdp.value('#in-point', '31', 'input');
  await cdp.value('#out-point', '33', 'input');
  await cdp.click('#handoff-open');
  await cdp.click('#handoff-prepare');
  await cdp.until(`document.querySelector('#handoff-state').textContent === '交接文件可下载'`);
  const receipt = await cdp.evaluate(`document.querySelector('#receipt-fields').textContent`);
  assert.match(receipt, /CB-NORTH\/A/);
  assert.match(receipt, /96000/);
  assert.ok(cdp.responses.some(({ response }) => response.status === 206 && response.url.includes('use=waveform')));
  assert.ok(cdp.responses.some(({ response }) => response.status === 206 && response.url.includes('use=clip')));
  assert.equal(cdp.errors.length, 0, JSON.stringify(cdp.errors));
});
