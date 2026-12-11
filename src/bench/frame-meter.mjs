export function quantile(values, q) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.floor((ordered.length - 1) * q)];
}

export class FrameMeter extends EventTarget {
  constructor(session) {
    super();
    this.session = session;
    this.active = null;
    this.last = null;
  }

  start(length) {
    if (this.active) this.stop('restarted');
    const now = performance.now();
    const active = {
      recording: this.session.recording.id,
      revision: this.session.mediaRevision,
      start: now,
      deadline: now + length,
      lengths: [],
      playback: [],
      hidden: 0,
      prior: null,
      id: 0
    };
    this.active = active;
    const collect = (time) => {
      if (this.active !== active) return;
      if (active.revision !== this.session.mediaRevision) {
        this.stop('source-change');
        return;
      }
      if (active.prior !== null) {
        const delta = time - active.prior;
        if (document.visibilityState === 'hidden') active.hidden += delta;
        else {
          active.lengths.push(delta);
          const snapshot = this.session.snapshot();
          active.playback.push({ time: snapshot.time, ready: snapshot.ready, seeking: snapshot.seeking });
        }
      }
      active.prior = time;
      if (time >= active.deadline) this.stop('complete');
      else active.id = requestAnimationFrame(collect);
    };
    active.id = requestAnimationFrame(collect);
    this.dispatchEvent(new Event('change'));
  }

  stop(reason = 'stopped') {
    const run = this.active;
    if (!run) return;
    cancelAnimationFrame(run.id);
    this.active = null;
    this.last = {
      reason,
      recording: run.recording,
      elapsed: performance.now() - run.start,
      frames: run.lengths.length,
      median: quantile(run.lengths, 0.5),
      p95: quantile(run.lengths, 0.95),
      late: run.lengths.filter((length) => length > 34).length,
      starved: run.playback.filter(({ ready, seeking }) => ready < 3 || seeking).length,
      hidden: run.hidden,
      timeRange: run.playback.length ? [run.playback[0].time, run.playback.at(-1).time] : []
    };
    this.dispatchEvent(new Event('change'));
  }
}
