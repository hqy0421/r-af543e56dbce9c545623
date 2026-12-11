import { serializeVTT } from '../transcript/vtt.mjs';
import { positionLabel } from '../media/time.mjs';

export function captionsInRange(cues, range) {
  return cues.filter((cue) => cue.start >= range.start && cue.start < range.end).map((cue) => ({
    ...cue,
    start: cue.start - range.start,
    end: Math.min(cue.end, range.end) - range.start
  }));
}

export function intakeCues(recording, range) {
  return recording.chapters.filter((chapter) => chapter.time >= range.start && chapter.time < range.end)
    .map((entry) => ({ cueId: entry.cueId, label: entry.title, time: entry.time - Math.floor(range.start) }));
}

export function makeReceipt(context, clip) {
  const { recording, range, selectedTrack, cues, edits, checkpoints, alignment, budget } = context;
  const captions = captionsInRange(cues, range);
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
    intake: intakeCues(recording, range),
    edits,
    checkpoints,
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
  return [
    '# 口述录音片段交接',
    '',
    receipt.title,
    `批准轨道：${receipt.selectedTrack}`,
    `原卷：${receipt.origin}`,
    `取样：${name}–${positionLabel(receipt.requestedRange.end)}`,
    `核样：${receipt.alignment.grade}`,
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
