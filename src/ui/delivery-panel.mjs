import { releaseBudget, budgetPresets, sumTransfers, toKilobytes } from '../bench/budget.mjs';
import { labelForEvent, summarizeTrace } from '../bench/trace.mjs';
import { positionLabel } from '../media/time.mjs';
import { byId, change, checkLine, click, fields, selectOptions, setText, tableRow } from './elements.mjs';

const formatMs = (value) => value === null ? '–' : `${Math.round(value)} ms`;
const bytesLabel = (value) => `${toKilobytes(value)} KiB`;

const transferState = {
  open: '发送中',
  complete: '送完',
  closed: '提前终止',
  head: '仅报头',
  rejected: '区间无效'
};

const transferUse = {
  native: '录音',
  clip: '裁样',
  waveform: '波形'
};

const frameState = {
  restarted: '重新采样',
  'source-change': '换卷停止',
  complete: '采样完成',
  stopped: '手动结束'
};

export class BenchPanel {
  constructor(mediaTrace, transferFeed, frameMeter, session) {
    this.trace = mediaTrace;
    this.feed = transferFeed;
    this.frame = frameMeter;
    this.session = session;
    this.preset = budgetPresets[0];
    this.tick = null;
    selectOptions('budget', budgetPresets, this.preset.id);
    click('observe-transfer', () => this.feed.refresh());
    click('clear-trace', () => this.trace.clear());
    click('frame-start', () => this.frame.start(3000));
    click('frame-stop', () => this.frame.stop());
    change('budget', (id) => {
      this.preset = budgetPresets.find((option) => option.id === id);
      this.trace.changed();
    });
    byId('capture').addEventListener('change', (event) => this.trace.setEnabled(event.target.checked));
  }

  start() {
    if (this.tick) return;
    this.tick = setInterval(() => {
      if (!document.hidden) this.feed.refresh();
    }, 1000);
    this.feed.refresh();
  }

  stop() {
    clearInterval(this.tick);
    this.tick = null;
  }

  data() {
    const trace = this.trace.forRevision(this.session.mediaRevision);
    const transfers = this.feed.forSource(this.session.recording?.id ?? '');
    const timing = summarizeTrace(trace);
    return { trace, timing, transfers, budget: releaseBudget(this.preset, transfers, timing) };
  }

  render() {
    const { trace, timing, transfers, budget } = this.data();
    const totals = sumTransfers(transfers);
    byId('transfer-totals').replaceChildren(...fields([
      ['响应 / 区间', `${totals.count} / ${totals.partial}`],
      ['计划区间量', bytesLabel(totals.planned)],
      ['累计写入量', bytesLabel(totals.written)],
      ['在途 / 早断', `${totals.active} / ${totals.closedEarly}`],
      ['寻位 / 在途', `${timing.seeks.length} / ${timing.pendingSeeks}`],
      ['最长等待', formatMs(timing.worstWait)]
    ]));
    byId('budget-reasons').replaceChildren(...budget.reasons.map(({ title, key, actual, limit, available }) => {
      const formatter = key === 'transfer' ? bytesLabel : formatMs;
      const line = checkLine(`${title} · ${formatter(actual)} / ${formatter(limit)}`, available, key);
      line.dataset.actual = String(actual);
      line.dataset.limit = String(limit);
      return line;
    }));
    byId('transfer-rows').replaceChildren(...transfers.slice(-24).reverse().map((row) => tableRow([
      `${transferUse[row.use] ?? row.use} · ${row.profile}`,
      row.status,
      row.start !== null ? `${row.start}–${row.end}` : '–',
      bytesLabel(row.written),
      transferState[row.state] ?? row.state
    ], {
      status: row.status, start: row.start ?? '', end: row.end ?? '',
      state: row.state, written: row.written, use: row.use, transfer: row.id
    })));
    setText('transfer-error', this.feed.error);
    byId('trace-rows').replaceChildren(...trace.slice(-36).reverse().map((row) => tableRow([
      labelForEvent(row.name), formatMs(row.ms), row.label, row.description
    ], { event: row.name, position: row.position ?? '', id: row.seekId ?? '', ms: row.ms, serial: row.row })));
    this.renderFrames();
  }

  renderFrames() {
    const { active, last } = this.frame;
    byId('frame-stop').disabled = !active;
    if (!last || active) {
      byId('frame-stats').replaceChildren(...fields([['状态', active ? '正在采样' : '未采样']]));
      return;
    }
    byId('frame-stats').replaceChildren(...fields([
      ['状态', frameState[last.reason] ?? last.reason],
      ['可见帧', last.frames],
      ['间隔中位', formatMs(last.median)],
      ['间隔 p95', formatMs(last.p95)],
      ['偏慢帧', last.late],
      ['媒体未就绪帧', last.starved],
      ['隐藏时长', formatMs(last.hidden)],
      ['总采样', formatMs(last.elapsed)],
      ['媒体读数', last.timeRange.map((time) => positionLabel(time)).join(' → ') || '–']
    ]));
  }
}
