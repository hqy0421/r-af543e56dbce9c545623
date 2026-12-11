import { cutRecording } from './clip.mjs';
import { makeReceipt, noteFile, startDownload, subtitleFile, ticketName } from './receipt.mjs';

export function assessIntake({ range, snapshot, transcript, budget, logs }) {
  if (!range) return { ready: false, items: [{ key: 'range', label: '选区无效', ok: false }] };
  const items = [
    { key: 'media', label: '录音区间就绪', ok: snapshot.bufferEnd >= range.end },
    { key: 'track', label: '字幕已交付', ok: transcript.state === 'ready' },
    { key: 'listen', label: '试听已登记', ok: logs.some((row) => row.start >= range.start && row.start < range.end) },
    { key: 'timing', label: '线路预算正常', ok: budget.admitted }
  ];
  return { ready: items.every((item) => item.ok), items };
}

export class HandoffStation extends EventTarget {
  constructor(context) {
    super();
    this.context = context;
    this.state = 'idle';
    this.error = '';
    this.latest = null;
    this.job = null;
  }

  async prepare() {
    const before = this.context();
    if (!before.range) return;
    this.job?.abort();
    const job = new AbortController();
    this.job = job;
    this.state = 'working';
    this.error = '';
    this.changed();
    try {
      const clip = await cutRecording(before.session, before.range, job.signal);
      if (this.job !== job) return;
      this.latest = { clip, receipt: makeReceipt(this.context(), clip) };
      this.state = 'complete';
    } catch (error) {
      if (job.signal.aborted || this.job !== job) return;
      this.state = 'error';
      this.error = error.message;
    }
    this.changed();
  }

  download(type) {
    if (!this.latest) return;
    const { clip, receipt } = this.latest;
    const filename = ticketName(receipt);
    if (type === 'audio') startDownload(clip.file, `${filename}.wav`);
    if (type === 'text') startDownload(subtitleFile(receipt), `${filename}.vtt`);
    if (type === 'receipt') {
      const blob = new Blob([JSON.stringify(receipt, null, 2) + '\n'], { type: 'application/json' });
      startDownload(blob, `${filename}.json`);
    }
    if (type === 'note') {
      const blob = new Blob([noteFile(receipt) + '\n'], { type: 'text/plain; charset=utf-8' });
      startDownload(blob, `${filename}-notes.md`);
    }
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }
}
