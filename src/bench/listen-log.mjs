export class ListenLog extends EventTarget {
  constructor(session) {
    super();
    this.session = session;
    this.rows = [];
    this.serial = 0;
    session.addEventListener('intent', ({ detail }) => {
      if (['timeline', 'chapter', 'cue', 'waveform'].includes(detail.origin)) {
        this.append('position', { start: detail.target, via: detail.origin, seekId: detail.id, label: '远点已核听' });
      }
    });
    session.addEventListener('audition', ({ detail }) => {
      if (detail.state === 'started') {
        this.append('selection', { start: detail.start, end: detail.end, label: '区间已试听' });
      }
    });
  }

  append(type, fields) {
    const row = {
      key: `L${++this.serial}`,
      type,
      ...fields,
      recording: this.session.recording.id,
      revision: this.session.mediaRevision
    };
    this.rows.unshift(row);
    if (this.rows.length > 60) this.rows.pop();
    this.changed();
    return row;
  }

  word(cue, word, index) {
    return this.append('word', { cueId: cue.id, index, start: cue.start, label: `词位 · ${word}` });
  }

  current() {
    return this.rows.filter((row) => row.recording === this.session.recording?.id);
  }

  recall(key) {
    const item = this.current().find((row) => row.key === key);
    if (item) this.session.seek(item.start, 'checkpoint');
  }

  remove(key) {
    this.rows = this.rows.filter((row) => row.key !== key);
    this.changed();
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }
}
