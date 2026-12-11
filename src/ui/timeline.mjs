import { clamp, mediaTime, positionLabel, TimelineWindow } from '../media/time.mjs';
import { loudestMoment } from '../media/waveform.mjs';
import { byId, canvasContext, change, click, getValue, setText, submit } from './elements.mjs';

function drawMarker(context, x, height, color, weight = 1) {
  context.fillStyle = color;
  context.fillRect(Math.round(x), 0, weight, height);
}

function drawBand(context, width, from, to, top, height, color) {
  const start = clamp(from, 0, width);
  const end = clamp(to, 0, width);
  if (end <= start) return;
  context.fillStyle = color;
  context.fillRect(start, top, end - start, height);
}

export class TimelineView {
  constructor(session, transcript, wave, selection) {
    this.session = session;
    this.transcript = transcript;
    this.wave = wave;
    this.selection = selection;
    this.window = new TimelineWindow(1);
    this.canvas = byId('timeline');
    this.waveCanvas = byId('wave');
    this.scrubber = byId('scrubber');
    this.canvas.addEventListener('click', (event) => {
      const box = this.canvas.getBoundingClientRect();
      const time = this.window.atFraction((event.clientX - box.left) / box.width);
      this.session.seek(time);
    });
    this.scrubber.addEventListener('change', () => this.session.seek(Number(this.scrubber.value)));
    change('zoom', (value) => this.setZoom(value));
    click('pan-back', () => this.pan(-0.5));
    click('pan-forward', () => this.pan(0.5));
    click('pan-center', () => this.panToPlayhead());
    click('wave-load', () => this.wave.load(this.session, this.session.element.currentTime));
    click('wave-seek', () => {
      const point = loudestMoment(this.wave.result);
      if (point !== null) this.session.seek(point, 'waveform');
    });
    submit('jump-form', () => this.session.seek(mediaTime(getValue('jump-time'), Number.NaN)));
    click('play', () => this.session.play());
    click('pause', () => this.session.pause());
    change('rate', (value) => this.session.setRate(value));
  }

  connect(duration) {
    this.window = new TimelineWindow(duration);
    this.scrubber.max = String(duration);
    this.scrubber.value = '0';
    this.setZoom(getValue('zoom'));
  }

  setZoom(value) {
    const span = value === 'all' ? this.window.duration : Number(value);
    this.window.resize(span, this.session.element.currentTime || 0);
    this.render();
  }

  pan(amount) {
    this.window.pan(amount);
    this.render();
  }

  panToPlayhead() {
    this.window.center(this.session.element.currentTime);
    this.render();
  }

  render() {
    const snapshot = this.session.snapshot();
    if (!this.session.recording) return;
    const { context, width, height } = canvasContext(this.canvas);
    const position = (time) => this.window.fraction(time) * width;
    const selected = this.selection();
    context.fillStyle = '#e7e7dc';
    context.fillRect(0, 0, width, height);
    if (selected) drawBand(context, width, position(selected.start), position(selected.end), 0, height, '#d8e2cb');
    drawBand(context, width, position(0), position(snapshot.bufferEnd), 20, 11, '#378878');
    for (const cue of this.transcript.all()) {
      drawBand(context, width, position(cue.start), position(cue.end), 39, 17,
        cue.speaker === this.session.recording.witnesses[0] ? '#bb8154' : '#9b9b55');
    }
    context.font = '11px system-ui';
    for (const time of this.window.ticks()) {
      const x = position(time);
      context.fillStyle = '#7b7e65';
      context.fillRect(x, 58, 1, 12);
      context.fillStyle = '#3f4a31';
      context.fillText(positionLabel(time, this.window.span < 10 ? 1 : 0), Math.min(x + 2, width - 38), 84);
    }
    if (snapshot.time >= this.window.start && snapshot.time <= this.window.start + this.window.span) {
      drawMarker(context, position(snapshot.time), height, '#253416', 2);
    }
    if (document.activeElement !== this.scrubber) this.scrubber.value = String(snapshot.time);
    this.canvas.dataset.viewStart = String(this.window.start);
    this.canvas.dataset.viewEnd = String(this.window.start + this.window.span);
    setText('buffer-label', `缓冲 00:00.00–${positionLabel(snapshot.bufferEnd)}`);
  }

  renderWave() {
    const { context, width, height } = canvasContext(this.waveCanvas);
    const result = this.wave.result;
    context.fillStyle = '#eee9dc';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#767150';
    context.beginPath();
    context.moveTo(0, height / 2);
    context.lineTo(width, height / 2);
    context.stroke();
    byId('wave-seek').disabled = !result;
    if (!result) {
      const states = { idle: '等待读取', loading: '请求媒体区间', error: this.wave.error?.message };
      setText('wave-info', states[this.wave.state] ?? '');
      return;
    }
    const step = width / result.bins.length;
    const amplifier = height * 1.4;
    for (let i = 0; i < result.bins.length; i++) {
      const { min, max, rms } = result.bins[i];
      const center = height / 2;
      const top = clamp(center - max * amplifier, 0, height);
      const bottom = clamp(center - min * amplifier, 0, height);
      context.fillStyle = rms > 0.08 ? '#a04c36' : '#56816f';
      context.fillRect(step * i, top, Math.max(1, step - 1), Math.max(1, bottom - top));
    }
    setText('wave-info', `${positionLabel(result.start)}–${positionLabel(result.end)} · ${result.bins.length} 个采样格`);
  }
}
