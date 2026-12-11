export class EditLedger extends EventTarget {
  constructor(storage, key = 'caption-buffer/edits') {
    super();
    this.storage = storage;
    this.key = key;
    this.rows = new Map();
    this.recording = null;
    try {
      const data = JSON.parse(storage.getItem(key) || '[]');
      for (const row of data) {
        if (typeof row.text === 'string') this.rows.set(row.key, row);
      }
    } catch {
      this.rows.clear();
    }
  }

  connect(recording) {
    this.recording = recording;
  }

  rowKey(id, track) {
    return [this.recording.volume, track, id].join('/');
  }

  textFor(id, track) {
    return this.recording ? this.rows.get(this.rowKey(id, track))?.text : undefined;
  }

  save(id, track, value) {
    const text = value.trim();
    if (!this.recording || !id || !track || !text) return false;
    const key = this.rowKey(id, track);
    this.rows.set(key, {
      key, cueId: id, track, text, volume: this.recording.volume, source: this.recording.id,
      updated: new Date().toISOString()
    });
    this.publish();
    return true;
  }

  drop(id, track) {
    if (this.recording && this.rows.delete(this.rowKey(id, track))) this.publish();
  }

  publish() {
    try {
      this.storage.setItem(this.key, JSON.stringify([...this.rows.values()]));
    } catch {
      // The active tab can continue using its current draft.
    }
    this.dispatchEvent(new Event('change'));
  }

  forCurrent() {
    return [...this.rows.values()].filter((row) => row.volume === this.recording?.volume);
  }
}
