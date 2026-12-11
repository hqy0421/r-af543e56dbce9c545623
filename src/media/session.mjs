import { clamp, continuousEnd, readTimeRanges } from './time.mjs';

const events = [
  'loadstart', 'loadedmetadata', 'loadeddata', 'durationchange', 'progress',
  'canplay', 'play', 'playing', 'pause', 'waiting', 'stalled',
  'seeking', 'seeked', 'timeupdate', 'ended', 'emptied', 'error', 'ratechange'
];

export class MediaSession extends EventTarget {
  constructor(element, sessionId) {
    super();
    this.element = element;
    this.sessionId = sessionId;
    this.recording = null;
    this.profile = 'narrow';
    this.mediaRevision = 0;
    this.intent = null;
    this.intentNumber = 0;
    this.resumeAt = null;
    this.audition = null;
    this.playError = '';
    for (const event of events) element.addEventListener(event, () => this.onNative(event));
  }

  url(recording = this.recording, profile = this.profile, use = 'native') {
    const query = new URLSearchParams({ session: this.sessionId, line: profile, use });
    return `/media/${recording.id}.wav?${query}`;
  }

  entry(input, detail) {
    this.dispatchEvent(new CustomEvent(input, { detail }));
  }

  connect(recording, profile, retain = false) {
    const previous = this.recording;
    this.resumeAt = retain ? this.element.currentTime : null;
    this.recording = recording;
    this.profile = profile;
    this.mediaRevision++;
    this.intent = null;
    this.audition = null;
    this.playError = '';
    this.element.pause();
    this.element.src = this.url();
    this.entry('connection', {
      revision: this.mediaRevision,
      recording: recording.id,
      previous: previous?.id ?? null,
      profile,
      restore: this.resumeAt
    });
    this.element.load();
  }

  attachTrack(track) {
    for (const child of this.element.querySelectorAll('track')) child.remove();
    if (!track || !this.recording) return;
    const node = document.createElement('track');
    node.kind = 'captions';
    node.srclang = track.language;
    node.label = track.title;
    node.src = `/tracks/${this.recording.id}/${track.id}.vtt`;
    this.element.append(node);
    node.track.mode = 'hidden';
  }

  play() {
    this.playError = '';
    return this.element.play().catch((error) => {
      if (error.name !== 'AbortError') {
        this.playError = error.name;
        this.entry('failure', { message: error.message });
      }
    });
  }

  pause() {
    this.element.pause();
  }

  seek(time, origin = 'timeline') {
    if (!this.recording || !Number.isFinite(time)) return;
    const target = clamp(time, 0, this.recording.duration);
    const intent = {
      id: ++this.intentNumber,
      target,
      origin,
      asked: performance.now(),
      recording: this.recording.id,
      revision: this.mediaRevision
    };
    this.intent = intent;
    this.element.currentTime = target;
    this.entry('intent', { ...intent });
    return intent;
  }

  setRate(value) {
    const rate = Number(value);
    if ([0.75, 1, 1.25, 1.5, 2].includes(rate)) this.element.playbackRate = rate;
  }

  listen(range) {
    this.audition = { ...range, started: performance.now(), revision: this.mediaRevision };
    this.entry('audition', { state: 'started', ...this.audition });
    this.seek(range.start, 'selection');
    return this.play();
  }

  onNative(name) {
    if (name === 'loadedmetadata' && this.resumeAt !== null) {
      this.seek(this.resumeAt, 'restore');
      this.resumeAt = null;
    }
    const snapshot = this.snapshot();
    this.entry('native', { name, ...snapshot, at: performance.now() });
    if (name === 'seeked' && this.intent) {
      this.entry('settled', { ...this.intent, landed: snapshot.time, finished: performance.now() });
      this.intent = null;
    }
    if (name === 'timeupdate' && this.audition && snapshot.time >= this.audition.end) {
      const run = this.audition;
      this.audition = null;
      this.pause();
      this.entry('audition', { state: 'ended', ...run, landed: snapshot.time });
    }
  }

  snapshot() {
    const audio = this.element;
    const duration = Number.isFinite(audio.duration) ? audio.duration : (this.recording?.duration ?? 0);
    const buffered = readTimeRanges(audio.buffered);
    return {
      recording: this.recording?.id ?? null,
      revision: this.mediaRevision,
      time: audio.currentTime,
      duration,
      paused: audio.paused,
      seeking: audio.seeking,
      ready: audio.readyState,
      network: audio.networkState,
      rate: audio.playbackRate,
      buffered,
      bufferEnd: continuousEnd(buffered),
      seekable: readTimeRanges(audio.seekable),
      track: audio.textTracks[0]?.activeCues?.length ?? 0
    };
  }
}
