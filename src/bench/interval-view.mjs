export function requestDetail(row) {
  const first = row.writes[0]?.at;
  const last = row.writes.at(-1)?.at;
  const size = row.start !== null ? row.end - row.start + 1 : 0;
  return {
    size,
    head: first === undefined ? null : first - row.started,
    duration: last === undefined ? null : last - row.started,
    meanRate: row.written && last > first ? row.written / ((last - first) / 1000) : null,
    deliveredPercent: size > 0 ? Math.min(100, row.written / size * 100) : 0
  };
}

export function requestLanes(rows, now, delay = 6000) {
  const start = Math.max(0, now - delay);
  const available = Math.max(1, now - start);
  const positions = [];
  for (const row of rows) {
    const finish = row.finished ?? now;
    if (finish < start || row.started > now) continue;
    const left = Math.max(0, row.started - start) / available;
    const right = Math.max(0, finish - start) / available;
    const chunks = row.writes.filter((point) => point.at >= start).map((point) => ({
      at: (point.at - start) / available,
      bytes: point.bytes
    }));
    positions.push({ row, left, right, chunks });
  }
  return { start, now, positions: positions.slice(-9) };
}

export class TransferFocus extends EventTarget {
  constructor() {
    super();
    this.id = null;
    this.follow = true;
    this.filter = 'all';
  }

  setFilter(filter) {
    this.filter = filter;
    this.follow = true;
    this.id = null;
    this.changed();
  }

  lock(id) {
    this.follow = false;
    this.id = id;
    this.changed();
  }

  reset() {
    this.id = null;
    this.follow = true;
    this.changed();
  }

  view(rows) {
    const visible = rows.filter((row) => this.filter === 'all' || row.use === this.filter);
    const chosen = this.follow ? visible.at(-1) : visible.find((row) => row.id === this.id);
    return { visible, chosen, follow: this.follow };
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }
}
