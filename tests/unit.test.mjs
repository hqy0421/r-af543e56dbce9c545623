import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TimelineWindow, mediaTime, positionLabel, selectedRange } from '../src/media/time.mjs';
import { pcmReadPlan, waveformBins } from '../src/media/waveform.mjs';
import { parseVTT, serializeVTT } from '../src/transcript/vtt.mjs';
import { EditLedger } from '../src/transcript/edits.mjs';
import { wavHeader } from '../src/server/pcm.mjs';
import { readWaveHeader } from '../src/handoff/receive.mjs';
import { summarizeTrace } from '../src/bench/trace.mjs';
import { summarizeAlignment, sampleOffsetAt, Calibration } from '../src/transcript/alignment.mjs';
import { TranscriptDesk } from '../src/transcript/desk.mjs';
import { makeReceipt } from '../src/handoff/receipt.mjs';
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

test('sampled reference points spread their offsets between anchors', () => {
  const samples = [
    { cueId: 'gate', transcriptTime: 1.2, offset: 0.28 },
    { cueId: 'labels', transcriptTime: 31.45, offset: 0.24 },
    { cueId: 'shift', transcriptTime: 116.3, offset: 0.42 }
  ];
  assert.equal(sampleOffsetAt([], 40), 0);
  assert.equal(sampleOffsetAt(samples, 0), 0.28);
  assert.ok(Math.abs(sampleOffsetAt(samples, 73.875) - 0.33) < 1e-9);
  assert.equal(sampleOffsetAt(samples, 140), 0.42);
});

test('alignment reports residual error against calibrated cues', () => {
  const points = [
    { cueId: 'gate', transcriptTime: 1.2, audioTime: 1.48 },
    { cueId: 'labels', transcriptTime: 31.45, audioTime: 31.69 },
    { cueId: 'shift', transcriptTime: 116.3, audioTime: 116.72 }
  ];
  const samples = new Map([
    ['gate', { cueId: 'gate', transcriptTime: 1.2, audioTime: 1.48, offset: 0.28 }],
    ['labels', { cueId: 'labels', transcriptTime: 31.45, audioTime: 31.69, offset: 0.24 }],
    ['shift', { cueId: 'shift', transcriptTime: 116.3, audioTime: 116.72, offset: 0.42 }]
  ]);
  const calibrate = (time) => time + sampleOffsetAt(samples.values(), time);
  const cues = points.map((point) => ({ id: point.cueId, text: point.cueId, start: calibrate(point.transcriptTime) }));
  const report = summarizeAlignment(points, cues, samples, calibrate);
  assert.equal(report.sampledCount, 3);
  assert.equal(report.grade, '已对齐');
  assert.ok(report.peak < 1e-9);
  assert.equal(report.localErrors.length, 0);
  for (const row of report.rows) assert.ok(Math.abs(row.audioTime - row.calibratedTime) < 1e-9);
});

test('unsampled reference points still expose local residual error', () => {
  const points = [
    { cueId: 'gate', transcriptTime: 1.2, audioTime: 1.48 },
    { cueId: 'labels', transcriptTime: 31.45, audioTime: 31.69 },
    { cueId: 'shift', transcriptTime: 116.3, audioTime: 116.72 }
  ];
  const samples = new Map([
    ['gate', { cueId: 'gate', transcriptTime: 1.2, audioTime: 1.48, offset: 0.28 }],
    ['labels', { cueId: 'labels', transcriptTime: 31.45, audioTime: 31.69, offset: 0.24 }]
  ]);
  const calibrate = (time) => time + sampleOffsetAt(samples.values(), time);
  const cues = points.map((point) => ({ id: point.cueId, text: point.cueId, start: calibrate(point.transcriptTime) }));
  const report = summarizeAlignment(points, cues, samples, calibrate);
  assert.equal(report.sampledCount, 2);
  assert.equal(report.grade, '需要校调');
  assert.equal(report.localErrors.length, 1);
  assert.equal(report.localErrors[0].cueId, 'shift');
  assert.ok(Math.abs(report.peak - 0.18) < 1e-9);
});

test('three sampled points calibrate the whole transcript and receipt', async () => {
  const recording = {
    id: 'north-master', title: 't', origin: 'CB-NORTH/A', duration: 156,
    referencePoints: [
      { cueId: 'gate', transcriptTime: 1.2, audioTime: 1.48 },
      { cueId: 'labels', transcriptTime: 31.45, audioTime: 31.69 },
      { cueId: 'shift', transcriptTime: 116.3, audioTime: 116.72 }
    ],
    chapters: [{ cueId: 'gate', title: '入馆', time: 1.2 }, { cueId: 'labels', title: '贴标', time: 31.45 }],
    tracks: [{ id: 'zh', title: '中文', language: 'zh' }]
  };
  const cues = [
    { id: 'gate', start: 1.2, end: 5.6, speaker: '周', text: 'a', words: [1.2] },
    { id: 'mid', start: 40, end: 42, speaker: '周', text: 'b', words: [40] },
    { id: 'labels', start: 31.45, end: 35.6, speaker: '周', text: 'c', words: [31.45] },
    { id: 'shift', start: 116.3, end: 122.6, speaker: '周', text: 'd', words: [116.3] }
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ cues }) });
  try {
    const calibration = new Calibration();
    const edits = { connect() {}, addEventListener() {}, textFor: () => undefined, forCurrent: () => [] };
    const desk = new TranscriptDesk(calibration, edits);
    await desk.connect(recording);
    calibration.setSample('gate', 1.48);
    calibration.setSample('labels', 31.69);
    calibration.setSample('shift', 116.72);

    const mid = desk.all().find((cue) => cue.id === 'mid');
    assert.ok(mid.start > 40 && mid.start < 40.4);

    const report = desk.alignment();
    assert.equal(report.grade, '已对齐');
    assert.equal(report.sampledCount, 3);
    assert.ok(report.peak < 1e-9);
    assert.equal(report.mean, 0);

    const receipt = makeReceipt({
      recording, range: { start: 0, end: 40 }, selectedTrack: 'zh', cues: desk.all(),
      edits: [], checkpoints: [], alignment: report, calibration, budget: { admitted: true }
    }, { start: 0, end: 40, origin: recording.origin, frames: 1, rate: 48000 });
    assert.equal(receipt.calibration.samples.length, 3);
    assert.equal(receipt.alignment.peak, report.peak);
    assert.ok(Math.abs(receipt.captions.find((cue) => cue.id === 'gate').start - 1.48) < 1e-9);
    assert.ok(receipt.intake.every((point) => point.time >= 0));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
