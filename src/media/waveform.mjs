import { clamp } from './time.mjs';

const headerBytes = 44;
const sampleSize = 2;

export function pcmReadPlan(from, to, duration, rate) {
  const first = Math.floor(clamp(from, 0, duration) * rate);
  const last = Math.floor(clamp(to, 0, duration) * rate);
  if (last <= first) throw new RangeError('选段没有音频帧');
  return {
    first, last, frames: last - first, rate,
    byteStart: headerBytes + first * sampleSize,
    byteEnd: headerBytes + last * sampleSize - 1,
    start: first / rate,
    end: last / rate
  };
}

export async function readPcm(url, plan, signal) {
  const reply = await fetch(url, {
    signal,
    headers: { Range: `bytes=${plan.byteStart}-${plan.byteEnd}` }
  });
  const prefix = `bytes ${plan.byteStart}-${plan.byteEnd}/`;
  if (reply.status !== 206 || !reply.headers.get('Content-Range')?.startsWith(prefix)) {
    throw new Error('区间录音未按文件边界交付');
  }
  const bytes = await reply.arrayBuffer();
  if (bytes.byteLength !== plan.frames * sampleSize) throw new Error('区间录音长度不一致');
  const view = new DataView(bytes);
  const samples = Array.from({ length: plan.frames }, (_, index) => view.getInt16(index * sampleSize, true));
  return { ...plan, samples, bytes };
}

export function waveformBins(samples, desired) {
  const bins = [];
  const count = Math.min(samples.length, Math.max(1, desired));
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * samples.length / count);
    const to = Math.floor((i + 1) * samples.length / count);
    let min = 0;
    let max = 0;
    let energy = 0;
    for (let k = from; k < to; k++) {
      const value = samples[k] / 32768;
      min = Math.min(min, value);
      max = Math.max(max, value);
      energy += value * value;
    }
    bins.push({ from, to, min, max, rms: Math.sqrt(energy / (to - from)) });
  }
  return bins;
}

export function loudestMoment(window) {
  if (!window?.bins.length) return null;
  const peak = window.bins.reduce((a, b) => a.rms > b.rms ? a : b);
  return window.start + (peak.from + peak.to) / (2 * window.rate);
}

export class WaveReader extends EventTarget {
  constructor() {
    super();
    this.state = 'idle';
    this.result = null;
    this.request = null;
    this.error = null;
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }

  clear() {
    this.request?.abort();
    this.request = null;
    this.result = null;
    this.error = null;
    this.state = 'idle';
    this.changed();
  }

  async load(session, center) {
    this.clear();
    const request = new AbortController();
    this.request = request;
    this.state = 'loading';
    this.changed();
    const { duration, audio } = session.recording;
    const from = Math.floor(center);
    try {
      const plan = pcmReadPlan(from, from + 2, duration, audio.rate);
      const data = await readPcm(session.url(undefined, 'direct', 'waveform'), plan, request.signal);
      if (this.request !== request) return;
      this.result = {
        ...plan,
        recording: session.recording.id,
        bins: waveformBins(data.samples, 64)
      };
      this.state = 'ready';
    } catch (error) {
      if (request.signal.aborted || this.request !== request) return;
      this.error = error;
      this.state = 'error';
    }
    this.changed();
  }
}
