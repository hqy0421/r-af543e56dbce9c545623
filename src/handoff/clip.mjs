import { pcmReadPlan, readPcm } from '../media/waveform.mjs';

function writeTag(view, offset, value) {
  for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
}

export function waveFile(frames, rate, raw) {
  const result = new ArrayBuffer(raw.byteLength + 44);
  const view = new DataView(result);
  writeTag(view, 0, 'RIFF');
  view.setUint32(4, result.byteLength - 8, true);
  writeTag(view, 8, 'WAVE');
  writeTag(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeTag(view, 36, 'data');
  view.setUint32(40, frames * 2, true);
  new Uint8Array(result).set(new Uint8Array(raw), 44);
  return new Blob([result], { type: 'audio/wav' });
}

export async function cutRecording(session, range, signal) {
  const { recording } = session;
  const { duration, audio } = recording;
  const start = Math.floor(range.start);
  const end = Math.ceil(range.end);
  const plan = pcmReadPlan(start, end, duration, audio.rate);
  const content = await readPcm(session.url(recording, session.profile, 'clip'), plan, signal);
  return {
    file: waveFile(plan.frames, audio.rate, content.bytes),
    origin: recording.origin,
    ...plan
  };
}
