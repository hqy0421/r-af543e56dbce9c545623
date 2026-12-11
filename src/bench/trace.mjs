import { positionLabel } from '../media/time.mjs';

export function labelForEvent(event) {
  const labels = {
    loadstart: '开始装载',
    loadedmetadata: '媒体元数据',
    loadeddata: '首段可用',
    canplay: '可以播放',
    play: '申请播放',
    playing: '恢复播放',
    pause: '暂停',
    waiting: '等待媒体',
    stalled: '传输停滞',
    seeking: '浏览器寻位',
    seeked: '浏览器抵达',
    ended: '录音放完',
    emptied: '卸载录音',
    error: '媒体错误',
    ratechange: '调整倍速',
    connection: '线路接通',
    settled: '寻位结案',
    intent: '提出寻位',
    audition: '选区试听'
  };
  return labels[event] ?? event;
}

export class MediaTrace extends EventTarget {
  constructor(session, limit = 280) {
    super();
    this.session = session;
    this.limit = limit;
    this.rows = [];
    this.quiet = new Set(['durationchange', 'progress', 'timeupdate']);
    this.zero = performance.now();
    this.serial = 0;
    this.capture = true;
    session.addEventListener('native', ({ detail }) => {
      if (!this.quiet.has(detail.name)) this.add(detail.name, detail);
    });
    for (const type of ['connection', 'intent', 'settled', 'audition', 'failure']) {
      session.addEventListener(type, ({ detail }) => this.add(type, detail));
    }
  }

  add(name, detail) {
    if (!this.capture) return;
    const { time, target, landed, start, restore, revision, recording, buffered, ready } = detail;
    const position = landed ?? time ?? target ?? start ?? restore ?? null;
    const row = {
      row: ++this.serial,
      name,
      ms: (detail.at ?? detail.finished ?? performance.now()) - this.zero,
      recording: recording ?? this.session.recording?.id,
      revision: revision ?? this.session.mediaRevision,
      position,
      label: positionLabel(position),
      ready: ready ?? null,
      buffered: buffered ?? null,
      description: detail.origin ?? detail.profile ?? detail.state ?? detail.message ?? '',
      seekId: name === 'intent' || name === 'settled' ? detail.id : undefined
    };
    this.rows.push(row);
    if (this.rows.length > this.limit) this.rows.shift();
    this.changed();
  }

  clear() {
    this.rows.length = 0;
    this.zero = performance.now();
    this.changed();
  }

  setEnabled(enabled) {
    this.capture = enabled;
    this.changed();
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }

  forRevision(revision) {
    return this.rows.filter((row) => row.revision === revision);
  }
}

export function summarizeTrace(rows) {
  const intents = new Map();
  const seekDurations = [];
  const waits = [];
  let waitStart = null;
  for (const row of rows) {
    if (row.name === 'intent') intents.set(row.seekId, row);
    if (row.name === 'settled' && intents.has(row.seekId)) {
      const begin = intents.get(row.seekId);
      seekDurations.push({ from: begin.ms, to: row.ms, ms: row.ms - begin.ms, target: begin.position });
      intents.delete(row.seekId);
    }
    if (row.name === 'waiting' && waitStart === null) waitStart = row;
    if (row.name === 'playing' && waitStart) {
      waits.push({
        from: waitStart.ms,
        to: row.ms,
        ms: row.ms - waitStart.ms,
        position: waitStart.position
      });
      waitStart = null;
    }
  }
  const sum = (data) => data.reduce((total, sample) => total + sample.ms, 0);
  return {
    seeks: seekDurations,
    waits,
    pendingSeeks: intents.size,
    waitTotal: sum(waits),
    seekTotal: sum(seekDurations),
    worstWait: waits.reduce((worst, sample) => Math.max(worst, sample.ms), 0)
  };
}
