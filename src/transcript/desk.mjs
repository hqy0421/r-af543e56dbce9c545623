import { activeCaption, shiftedCue, summarizeAlignment } from './alignment.mjs';
import { parseVTT } from './vtt.mjs';

export class TranscriptDesk extends EventTarget {
  constructor(calibration, edits) {
    super();
    this.calibration = calibration;
    this.edits = edits;
    this.available = [];
    this.requested = '';
    this.loaded = '';
    this.recording = null;
    this.cues = [];
    this.state = 'empty';
    this.error = '';
    this.selected = '';
    this.filter = '';
    this.checkVTT = null;
    calibration.addEventListener('change', () => this.changed());
    edits.addEventListener('change', () => this.changed());
  }

  connect(recording) {
    this.recording = recording;
    this.available = recording.tracks;
    this.cues = [];
    this.selected = '';
    this.filter = '';
    this.checkVTT = null;
    this.loaded = '';
    this.edits.connect(recording);
    this.calibration.connect(recording);
    return this.load(this.available[0].id);
  }

  async load(trackId) {
    const track = this.available.find((option) => option.id === trackId);
    if (!track) return;
    const recording = this.recording;
    this.requested = trackId;
    this.state = 'loading';
    this.error = '';
    this.changed();
    try {
      const response = await fetch(`/tracks/${recording.id}/${trackId}.json`);
      if (!response.ok) throw new Error(`字幕交付状态 ${response.status}`);
      const body = await response.json();
      if (recording !== this.recording) return;
      this.cues = body.cues;
      this.loaded = trackId;
      this.selected = this.cues.some((cue) => cue.id === this.selected) ? this.selected : this.cues[0]?.id;
      this.state = 'ready';
    } catch (error) {
      if (recording !== this.recording) return;
      this.error = error.message;
      this.state = 'error';
    }
    this.changed();
  }

  async inspectFile() {
    const recording = this.recording;
    const id = this.loaded;
    const response = await fetch(`/tracks/${recording.id}/${id}.vtt`);
    if (!response.ok) throw new Error('未取得字幕文件');
    const report = parseVTT(await response.text());
    if (recording === this.recording && this.loaded === id) {
      this.checkVTT = report;
      this.changed();
    }
    return report;
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }

  all() {
    const move = (time) => this.calibration.calibratedTime(time);
    return this.cues.map((cue) => shiftedCue(cue, move, this.edits.textFor(cue.id, this.loaded)));
  }

  at(time) {
    return activeCaption(this.all(), time);
  }

  filterRows() {
    const query = this.filter.trim().toLocaleLowerCase();
    return this.all().filter((cue) => !query || `${cue.speaker} ${cue.text}`.toLocaleLowerCase().includes(query));
  }

  select(id) {
    if (!this.cues.some((cue) => cue.id === id)) return null;
    this.selected = id;
    this.changed();
    return this.all().find((cue) => cue.id === id);
  }

  lookupSelected() {
    return this.all().find((cue) => cue.id === this.selected);
  }

  trackMeta() {
    return this.available.find((track) => track.id === this.loaded);
  }

  alignment() {
    const points = this.recording?.referencePoints ?? [];
    return summarizeAlignment(
      points,
      this.all(),
      this.calibration.samples,
      (time) => this.calibration.calibratedTime(time)
    );
  }

  setFilter(query) {
    this.filter = query;
    this.changed();
  }
}
