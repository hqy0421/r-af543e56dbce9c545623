export const budgetPresets = [
  { id: 'desk', title: '核听台', bytes: 4 * 1024 ** 2, wait: 900 },
  { id: 'station', title: '交接室', bytes: 12 * 1024 ** 2, wait: 1600 },
  { id: 'full', title: '整卷归档', bytes: 24 * 1024 ** 2, wait: 2400 }
];

export function toKilobytes(bytes) {
  return (bytes / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 });
}

export function sumTransfers(rows) {
  const usable = rows.filter(({ status, start, end }) => status === 206 && start !== null && end >= start);
  const planned = usable.reduce((total, row) => total + row.end - row.start + 1, 0);
  const written = rows.reduce((total, row) => total + row.written, 0);
  return {
    count: rows.length,
    partial: usable.length,
    planned,
    written,
    closedEarly: usable.filter((row) => row.state === 'closed' && row.written < row.end - row.start + 1).length,
    active: rows.filter((row) => row.state === 'open').length
  };
}

export function releaseBudget(preset, rows, timing) {
  const native = rows.filter((row) => row.use === 'native');
  const transfer = sumTransfers(native);
  const byteCheck = transfer.planned <= preset.bytes;
  const waitCheck = timing.worstWait <= preset.wait;
  return {
    label: preset.title,
    byteCheck,
    waitCheck,
    admitted: byteCheck && waitCheck,
    reasons: [
      { key: 'transfer', title: '传输预算', available: byteCheck, limit: preset.bytes, actual: transfer.planned },
      { key: 'wait', title: '连续等待', available: waitCheck, limit: preset.wait, actual: timing.worstWait }
    ]
  };
}

export class TransferFeed extends EventTarget {
  constructor(sessionId) {
    super();
    this.sessionId = sessionId;
    this.rows = [];
    this.now = 0;
    this.error = '';
    this.issued = 0;
    this.applied = 0;
  }

  async refresh() {
    const sequence = ++this.issued;
    try {
      const response = await fetch(`/api/transfers?session=${encodeURIComponent(this.sessionId)}`);
      if (!response.ok) throw new Error('无法读取线路记录');
      const body = await response.json();
      if (sequence < this.applied) return;
      this.applied = sequence;
      this.rows = body.rows;
      this.now = body.now;
      this.error = '';
    } catch (error) {
      if (sequence < this.applied) return;
      this.error = error.message;
    }
    this.dispatchEvent(new Event('change'));
  }

  forSource(recording) {
    return this.rows.filter((row) => row.recording === recording);
  }
}
