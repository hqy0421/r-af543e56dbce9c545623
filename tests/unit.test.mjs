import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TimelineWindow, mediaTime, positionLabel, selectedRange } from '../src/media/time.mjs';
import { pcmReadPlan, waveformBins } from '../src/media/waveform.mjs';
import { parseVTT, serializeVTT } from '../src/transcript/vtt.mjs';
import { EditLedger } from '../src/transcript/edits.mjs';
import { wavHeader } from '../src/server/pcm.mjs';
import { readWaveHeader } from '../src/handoff/receive.mjs';
import { summarizeTrace } from '../src/bench/trace.mjs';
import { parseByteRange } from '../src/server/ranges.mjs';

test('archive clocks and selection bounds', () => {
  assert.equal(mediaTime('01:02.50'), 62.5);
  assert.equal(positionLabel(59.999), '01:00.00');
  assert.deepEqual(selectedRange('01:02.5', '120', 84), { start: 62.5, end: 84 });
  assert.equal(selectedRange('9', '8', 14), null);
});

test('timeline zoom remains within the recording', () => {
  const window = new TimelineWindow(156);
  window.resize(8, 155);
  assert.equal(window.start, 148);
  assert.equal(window.atFraction(1.5), 156);
  window.pan(-0.5);
  assert.equal(window.start, 144);
  assert.deepEqual(window.ticks(), [144, 145, 146, 147, 148, 149, 150, 151, 152]);
});

test('PCM byte ranges and WAV frame counts agree', () => {
  const plan = pcmReadPlan(2, 2.75, 20, 48000);
  assert.equal(plan.byteEnd - plan.byteStart + 1, 72000);
  assert.equal(plan.frames, 36000);
  const header = new Uint8Array(wavHeader(plan.frames));
  assert.equal(readWaveHeader(header.buffer, 72044).duration, 0.75);
  const bins = waveformBins([-80, 32767, 0, -1000], 2);
  assert.equal(bins[0].to, 2);
  assert.ok(bins[0].rms > bins[1].rms);
});

test('subtitle serialization and basic voice metadata', () => {
  const cues = [{ id: 'a', start: 2, end: 3.225, speaker: '周', text: '馆藏交接' }];
  assert.deepEqual(parseVTT(serializeVTT(cues)), { cues, diagnostics: [] });
});

test('saved text survives a fresh ledger', () => {
  const items = new Map();
  const storage = {
    getItem: (key) => items.get(key),
    setItem: (key, value) => items.set(key, value)
  };
  const recording = { id: 'north-master', volume: 'north' };
  const editor = new EditLedger(storage);
  editor.connect(recording);
  assert.equal(editor.save('gate', 'zh', '  北门值守  '), true);
  const restored = new EditLedger(storage);
  restored.connect(recording);
  assert.equal(restored.textFor('gate', 'zh'), '北门值守');
  restored.drop('gate', 'zh');
  assert.equal(restored.forCurrent().length, 0);
});

test('complete seek and playing events yield timing durations', () => {
  const timing = summarizeTrace([
    { name: 'intent', ms: 3, seekId: 4, position: 61 },
    { name: 'settled', ms: 53, seekId: 4 },
    { name: 'waiting', ms: 71 },
    { name: 'playing', ms: 209 }
  ]);
  assert.equal(timing.seekTotal, 50);
  assert.equal(timing.worstWait, 138);
  assert.equal(timing.pendingSeeks, 0);
});

test('single, open ended and suffix HTTP ranges', () => {
  assert.deepEqual(parseByteRange('bytes=44-59', 100), { start: 44, end: 59, partial: true });
  assert.deepEqual(parseByteRange('bytes=88-', 100), { start: 88, end: 99, partial: true });
  assert.deepEqual(parseByteRange('bytes=-25', 100), { start: 75, end: 99, partial: true });
  assert.equal(parseByteRange('bytes=101-130', 100), null);
});
