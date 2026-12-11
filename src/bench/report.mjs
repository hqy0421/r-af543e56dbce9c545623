import { summarizeTrace } from './trace.mjs';
import { releaseBudget, sumTransfers } from './budget.mjs';

export function assembleDeliveryReport({ recording, profile, trace, rows, preset, snapshot, page }) {
  const timing = summarizeTrace(trace);
  const totals = sumTransfers(rows);
  const budget = releaseBudget(preset, rows, timing);
  return {
    schema: 'captionbuffer/delivery-1',
    created: new Date().toISOString(),
    archive: { id: recording.id, mark: recording.origin, line: profile },
    page,
    playback: {
      position: snapshot.time,
      revision: snapshot.revision,
      rate: snapshot.rate,
      buffered: snapshot.buffered.map((range) => [...range]),
      seekable: snapshot.seekable.map((range) => [...range])
    },
    timing,
    totals,
    budget,
    events: trace.map((row) => ({ ...row })),
    transfers: rows.map(({ id, recording, profile, use, status, state, start, end, started, finished, written, writes }) => ({
      id, recording, profile, use, status, state, start, end, started, finished, written,
      writes: writes.map((write) => ({ ...write }))
    }))
  };
}

export function compareDeliveryReports(previous, current) {
  if (!previous) return { state: 'empty' };
  if (previous.archive.id !== current.archive.id) return { state: 'other-recording' };
  const delta = (left, right) => right - left;
  return {
    state: 'comparable',
    otherLine: previous.archive.line,
    wait: delta(previous.timing.worstWait, current.timing.worstWait),
    written: delta(previous.totals.written, current.totals.written),
    opened: delta(previous.totals.count, current.totals.count),
    pending: delta(previous.timing.pendingSeeks, current.timing.pendingSeeks),
    previousStatus: previous.budget.admitted,
    currentStatus: current.budget.admitted
  };
}

export function readDeliveryReport(text) {
  const report = JSON.parse(text);
  if (report?.schema !== 'captionbuffer/delivery-1' ||
      typeof report.archive?.id !== 'string' || typeof report.archive.line !== 'string' ||
      !Array.isArray(report.events) || !Array.isArray(report.transfers)) throw new TypeError('不支持的线路诊断文件');
  const numeric = [report.timing?.worstWait, report.timing?.pendingSeeks, report.totals?.written, report.totals?.count];
  if (numeric.some((value) => !Number.isFinite(value) || value < 0) ||
      typeof report.budget?.admitted !== 'boolean') throw new TypeError('线路诊断缺少比较指标');
  return report;
}

export class DiagnosticNotebook extends EventTarget {
  constructor(getContext) {
    super();
    this.getContext = getContext;
    this.previous = null;
    this.error = '';
    this.job = 0;
  }

  readCurrent() {
    return assembleDeliveryReport(this.getContext());
  }

  async importFile(file) {
    const job = ++this.job;
    try {
      const report = readDeliveryReport(await file.text());
      if (this.job !== job) return;
      this.previous = report;
      this.error = '';
    } catch (error) {
      if (this.job !== job) return;
      this.error = error.message;
    }
    this.changed();
  }

  hold() {
    this.job++;
    this.previous = this.readCurrent();
    this.error = '';
    this.changed();
  }

  clear() {
    this.job++;
    this.previous = null;
    this.error = '';
    this.changed();
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }
}
