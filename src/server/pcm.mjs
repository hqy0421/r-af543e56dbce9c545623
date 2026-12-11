export const AUDIO_LAYOUT = Object.freeze({
  channels: 1,
  bits: 16,
  rate: 48000,
  headerLength: 44,
  block: 2
});

const bodies = new Map();

export function wavHeader(frameCount, { rate = AUDIO_LAYOUT.rate, channels = 1 } = {}) {
  const block = channels * 2;
  const dataBytes = frameCount * block;
  const header = Buffer.alloc(AUDIO_LAYOUT.headerLength);
  header.write('RIFF');
  header.writeUInt32LE(dataBytes + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(block * rate, 28);
  header.writeUInt16LE(block, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

function designEnvelopes(cues) {
  return cues.map((cue) => ({
    start: cue.start,
    end: cue.end,
    words: cue.words,
    pitchOffset: cue.speaker.codePointAt(0) % 37
  }));
}

function wordEnergy(time, cue) {
  let elapsed = time - cue.start;
  for (const word of cue.words) {
    if (word > time) break;
    elapsed = time - word;
  }
  return Math.min(1, elapsed * 20) * Math.exp(-elapsed * 3.3);
}

export function synthesizeRecording(recording) {
  const cached = bodies.get(recording.id);
  if (cached) return cached;
  const { rate, headerLength } = AUDIO_LAYOUT;
  const frames = Math.round(recording.duration * rate);
  const body = Buffer.alloc(headerLength + frames * 2);
  wavHeader(frames).copy(body);
  const cues = designEnvelopes(recording.tracks[0].cues);
  let cueIndex = 0;
  let pulseIndex = 0;
  const rad = Math.PI * 2;
  for (let frame = 0; frame < frames; frame++) {
    const time = frame / rate;
    while (cueIndex < cues.length && cues[cueIndex].end <= time) cueIndex++;
    let pressure = Math.sin(frame * 0.6578) * 30 + Math.sin(time * rad * 38) * 90;
    for (let i = cueIndex; i < cues.length && cues[i].start <= time; i++) {
      const cue = cues[i];
      if (cue.end <= time) continue;
      const energy = wordEnergy(time, cue);
      const frequency = recording.pitch + cue.pitchOffset;
      const carrier = Math.sin(time * rad * frequency) + 0.32 * Math.sin(time * rad * frequency * 1.87);
      pressure += energy * carrier * 2600;
    }
    while (pulseIndex < recording.pulses.length && recording.pulses[pulseIndex] + 0.035 <= time) pulseIndex++;
    const pulse = recording.pulses[pulseIndex];
    if (pulse !== undefined && time >= pulse) {
      const elapsed = time - pulse;
      pressure += 18500 * Math.exp(-elapsed * 100) * Math.sin(elapsed * rad * 1200);
    }
    body.writeInt16LE(Math.round(pressure), headerLength + frame * 2);
  }
  bodies.set(recording.id, body);
  return body;
}
