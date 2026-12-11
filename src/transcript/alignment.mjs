import { containsTime } from '../media/time.mjs';

export function shiftedCue(cue, shift, replacement) {
  const move = typeof shift === 'function' ? shift : (time) => time + shift;
  return {
    ...cue,
    start: move(cue.start),
    end: move(cue.end),
    words: (cue.words ?? []).map(move),
    text: replacement ?? cue.text
  };
}

export function activeCaption(cues, time) {
  return cues.find((cue) => containsTime([cue.start, cue.end], time));
}

export function wordPosition(cue, time) {
  const tokens = cue.text.split(/\s+/);
  const step = (cue.end - cue.start) / tokens.length;
  const active = Math.max(0, Math.min(tokens.length - 1, Math.floor((time - cue.start) / step)));
  return tokens.map((text, index) => ({ text, index, active: index === active }));
}

export function sampleOffsetAt(samples, time) {
  const anchors = [...samples].sort((a, b) => a.transcriptTime - b.transcriptTime);
  if (!anchors.length) return 0;
  if (time <= anchors[0].transcriptTime) return anchors[0].offset;
  const last = anchors.at(-1);
  if (time >= last.transcriptTime) return last.offset;
  for (let index = 1; index < anchors.length; index++) {
    const right = anchors[index];
    if (time <= right.transcriptTime) {
      const left = anchors[index - 1];
      const span = right.transcriptTime - left.transcriptTime;
      if (span <= 0) return right.offset;
      const ratio = (time - left.transcriptTime) / span;
      return left.offset + (right.offset - left.offset) * ratio;
    }
  }
  return last.offset;
}

export function summarizeAlignment(points, texts, samples = new Map(), calibrate = null) {
  const rows = points.map(({ cueId, transcriptTime, audioTime }) => {
    const cue = texts.find((item) => item.id === cueId);
    const sample = samples?.get?.(cueId);
    const landing = sample ? sample.audioTime : audioTime;
    const calibratedTime = calibrate ? calibrate(transcriptTime) : (cue?.start ?? transcriptTime);
    return {
      cueId,
      label: cue?.text ?? cueId,
      transcriptTime,
      calibratedTime,
      audioTime: landing,
      error: landing - calibratedTime,
      sampled: Boolean(sample)
    };
  });
  const peak = rows.reduce((biggest, row) => Math.max(biggest, Math.abs(row.error)), 0);
  const mean = rows.length ? rows.reduce((sum, row) => sum + row.error, 0) / rows.length : 0;
  const sampledCount = rows.filter((row) => row.sampled).length;
  const localErrors = rows.filter((row) => !row.sampled && Math.abs(row.error) > 0.16);
  return {
    rows,
    peak,
    mean,
    sampledCount,
    localErrors,
    grade: rows.length === 0 ? '无参考点' : (peak <= 0.16 ? '已对齐' : '需要校调')
  };
}

export class Calibration extends EventTarget {
  constructor() {
    super();
    this.offset = 0;
    this.samples = new Map();
    this.recording = null;
  }

  connect(recording) {
    this.recording = recording;
    this.offset = 0;
    this.samples.clear();
    this.changed();
  }

  setSample(cueId, audioTime) {
    const reference = this.recording?.referencePoints.find((point) => point.cueId === cueId);
    if (!reference || !Number.isFinite(audioTime)) return null;
    const sample = {
      cueId,
      audioTime,
      transcriptTime: reference.transcriptTime,
      offset: audioTime - reference.transcriptTime
    };
    this.samples.set(cueId, sample);
    this.changed();
    return sample;
  }

  offsetAt(time) {
    return sampleOffsetAt(this.samples.values(), time);
  }

  calibratedTime(time) {
    return time + this.offsetAt(time) + this.offset;
  }

  setOffset(amount) {
    if (!Number.isFinite(amount)) return;
    this.offset = Math.min(5, Math.max(-5, amount));
    this.changed();
  }

  reset() {
    this.samples.clear();
    this.offset = 0;
    this.changed();
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }

  snapshot() {
    return { offset: this.offset, samples: [...this.samples.values()] };
  }
}
