export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function mediaTime(input, fallback = 0) {
  const parts = String(input).trim().split(':');
  if (parts.some((part) => part.trim() === '')) return fallback;
  if (parts.length > 3 || parts.some((part) => !/^\d+(\.\d+)?$/.test(part))) return fallback;
  const value = parts.reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isFinite(value) ? value : fallback;
}

export function positionLabel(seconds, decimal = 2) {
  if (!Number.isFinite(seconds)) return '–';
  const units = 10 ** decimal;
  const ticks = Math.round(Math.max(0, seconds) * units);
  const minute = Math.floor(ticks / (60 * units));
  const remainder = ticks - minute * 60 * units;
  const display = (remainder / units).toFixed(decimal).padStart(decimal ? decimal + 3 : 2, '0');
  return `${String(minute).padStart(2, '0')}:${display}`;
}

export function readTimeRanges(ranges) {
  const snapshot = [];
  for (let i = 0; i < ranges.length; i++) snapshot.push([ranges.start(i), ranges.end(i)]);
  return snapshot;
}

export function continuousEnd(ranges) {
  return ranges.at(-1)?.[1] ?? 0;
}

export function containsTime([start, end], time) {
  return time >= start && time < end;
}

export function selectedRange(inPoint, outPoint, duration) {
  const start = clamp(mediaTime(inPoint, Number.NaN), 0, duration);
  const end = clamp(mediaTime(outPoint, Number.NaN), 0, duration);
  return Number.isFinite(start) && Number.isFinite(end) && start < end ? { start, end } : null;
}

export function describeRange(range) {
  return range ? `${positionLabel(range.start)}–${positionLabel(range.end)}` : '选区无效';
}

export function durationOf(range) {
  return Math.max(0, range.end - range.start);
}

export class TimelineWindow {
  constructor(duration, span = duration) {
    this.duration = duration;
    this.span = Math.min(duration, span);
    this.start = 0;
  }

  resize(span, center) {
    this.span = clamp(span, Math.min(2, this.duration), this.duration);
    this.center(center);
  }

  center(time) {
    this.start = clamp(time - this.span / 2, 0, this.duration - this.span);
  }

  pan(fraction) {
    this.start = clamp(this.start + this.span * fraction, 0, this.duration - this.span);
  }

  fraction(time) {
    return (time - this.start) / this.span;
  }

  atFraction(fraction) {
    return this.start + clamp(fraction, 0, 1) * this.span;
  }

  ticks(goal = 8) {
    const step = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((option) => this.span / option <= goal) ?? 120;
    const first = Math.ceil(this.start / step) * step;
    const points = [];
    for (let time = first; time <= this.start + this.span; time += step) points.push(time);
    return points;
  }
}
