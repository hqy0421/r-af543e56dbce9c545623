import { performance } from 'node:perf_hooks';

export const profiles = {
  direct: { title: '直连', lead: 0, chunk: 256 * 1024, cadence: 0 },
  staged: { title: '分段线路', lead: 65, chunk: 96 * 1024, cadence: 35 },
  narrow: { title: '窄带线路', lead: 210, chunk: 28 * 1024, cadence: 100 }
};

export function parseByteRange(value, size) {
  if (!value) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const limit = Number(match[2]);
    if (!Number.isSafeInteger(limit) || limit <= 0) return null;
    return { start: Math.max(0, size - limit), end: size - 1, partial: true };
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || start >= size || end < start) return null;
  return { start, end, partial: true };
}

export class TransferJournal {
  constructor(size = 480) {
    this.limit = size;
    this.rows = [];
    this.number = 0;
    this.zero = performance.now();
  }

  begin({ recording, profile, session, use, range, status }) {
    const row = {
      id: ++this.number, recording, profile, session, use,
      start: range?.start ?? null, end: range?.end ?? null, status,
      started: this.now(), written: 0, writes: [], state: 'open'
    };
    this.rows.push(row);
    if (this.rows.length > this.limit) this.rows.shift();
    return row;
  }

  record(row, size) {
    row.writes.push({ at: this.now(), bytes: size, offset: row.start + row.written });
    row.written += size;
  }

  finish(row, state) {
    if (row.state !== 'open') return;
    row.state = state;
    row.finished = this.now();
  }

  now() {
    return Math.round(performance.now() - this.zero);
  }

  read(session) {
    return { now: this.now(), rows: this.rows.filter((row) => row.session === session) };
  }
}

export function serveAudio(req, res, asset, journal) {
  const { body, recording, profile, session, use } = asset;
  const range = parseByteRange(req.headers.range, body.length);
  const numericStatus = range ? (range.partial ? 206 : 200) : 416;
  const row = journal.begin({ recording, profile, session, use, range, status: numericStatus });
  const headers = {
    'Content-Type': 'audio/wav',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Range': range
      ? `bytes ${range.start}-${range.end}/${body.length}`
      : `bytes */${body.length}`
  };
  if (!range) {
    res.writeHead(416, headers).end();
    journal.finish(row, 'rejected');
    return;
  }
  if (!range.partial) delete headers['Content-Range'];
  headers['Content-Length'] = range.end - range.start + 1;
  res.writeHead(numericStatus, headers);
  if (req.method === 'HEAD') {
    res.end();
    journal.finish(row, 'head');
    return;
  }
  const policy = profiles[profile];
  let offset = range.start;
  let timer;
  const stop = (state) => {
    clearTimeout(timer);
    journal.finish(row, state);
  };
  const send = () => {
    if (res.destroyed) return;
    const after = Math.min(range.end + 1, offset + policy.chunk);
    const chunk = body.subarray(offset, after);
    journal.record(row, chunk.length);
    offset = after;
    if (offset > range.end) {
      res.end(chunk);
      return;
    }
    const writable = res.write(chunk);
    if (writable) timer = setTimeout(send, policy.cadence);
    else res.once('drain', () => { timer = setTimeout(send, policy.cadence); });
  };
  res.once('finish', () => stop('complete'));
  res.once('close', () => stop('closed'));
  timer = setTimeout(send, policy.lead);
}
