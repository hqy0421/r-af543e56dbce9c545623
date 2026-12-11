import { serializeVTT } from '../transcript/vtt.mjs';
import { positionLabel } from '../media/time.mjs';

export function captionsInRange(cues, range, origin = range.start) {
  return cues.filter((cue) => cue.start >= range.start && cue.start < range.end).map((cue) => ({
    ...cue,
    start: cue.start - origin,
    end: Math.min(cue.end, range.end) - origin
  }));
}

export function intakeCues(recording, range, clipStart, calibrate = (time) => time) {
  return recording.chapters
    .map((entry) => ({ cueId: entry.cueId, label: entry.title, time: calibrate(entry.time) }))
    .filter((entry) => entry.time >= range.start && entry.time < range.end)
    .map((entry) => ({ cueId: entry.cueId, label: entry.label, time: entry.time - clipStart }));
}

export function makeReceipt(context, clip) {
  const { recording, range, selectedTrack, cues, edits, checkpoints, alignment, calibration, budget } = context;
  const calibrate = (time) => calibration?.calibratedTime(time) ?? time;
  const captions = captionsInRange(cues, range, clip.start);
  return {
    title: recording.title,
    origin: recording.origin,
    recording: recording.id,
    requestedRange: { ...range },
    actualAudio: {
      start: clip.start, end: clip.end, origin: clip.origin, frames: clip.frames, rate: clip.rate
    },
    selectedTrack,
    captions: captions.map(({ id, text, speaker, start, end }) => ({ id, text, speaker, start, end })),
    intake: intakeCues(recording, range, clip.start, calibrate),
    edits,
    checkpoints,
    calibration: calibration?.snapshot() ?? { offset: 0, samples: [] },
    alignment,
    budget,
    expires: null
  };
}

export function subtitleFile(receipt) {
  return new Blob([serializeVTT(receipt.captions)], { type: 'text/vtt; charset=utf-8' });
}

export function noteFile(receipt) {
  const name = positionLabel(receipt.requestedRange.start);
  const samples = receipt.calibration?.samples ?? [];
  const timing = samples.length
    ? `${receipt.alignment.grade} · 已取样 ${samples.length} 点`
    : `${receipt.alignment.grade} · 未取样`;
  const local = (receipt.alignment.localErrors ?? []).map((row) =>
    `${row.cueId} 偏差 ${Math.round(row.error * 1000)} ms`);
  return [
    '# 口述录音片段交接',
    '',
    receipt.title,
    `批准轨道：${receipt.selectedTrack}`,
    `原卷：${receipt.origin}`,
    `取样：${name}–${positionLabel(receipt.requestedRange.end)}`,
    `核样：${timing}`,
    `最大偏差：${Math.round(receipt.alignment.peak * 1000)} ms`,
    ...(local.length ? [`未取样局部误差：${local.join('；')}`] : []),
    `性能预算：${receipt.budget.admitted ? '通过' : '超额'}`,
    '',
    ...receipt.captions.map((line) => `${positionLabel(line.start)} ${line.speaker} ${line.text}`)
  ].join('\n');
}

export function ticketName(receipt) {
  const point = Math.round(receipt.requestedRange.start * 1000);
  return `${receipt.recording}-${point}`;
}

export function startDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
