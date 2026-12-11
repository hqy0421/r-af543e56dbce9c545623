import { sampleRecordings } from '../../samples/catalog.mjs';
import { AUDIO_LAYOUT, synthesizeRecording } from './pcm.mjs';
import { profiles } from './ranges.mjs';
import { formatVTTTime } from '../transcript/vtt.mjs';

const catalog = new Map(sampleRecordings.map((recording) => [recording.id, recording]));

export function recordingMetadata(recording) {
  const { id, title, witnesses, duration, volume, revision, origin, description, chapters, tracks, referencePoints } = recording;
  return {
    id, title, witnesses, duration, volume, revision, origin, description,
    chapters: chapters.map(([cueId, title]) => ({
      cueId, title, time: tracks[0].cues.find((cue) => cue.id === cueId).start
    })),
    tracks: tracks.map(({ id, title, language, cues }) => ({ id, title, language, count: cues.length })),
    referencePoints,
    audio: { ...AUDIO_LAYOUT }
  };
}

export function readCatalog() {
  return {
    recordings: [...catalog.values()].map(recordingMetadata),
    profiles: Object.entries(profiles).map(([id, { title, lead, cadence, chunk }]) => ({ id, title, lead, cadence, chunk }))
  };
}

export function audioResource(id) {
  const recording = catalog.get(id);
  return recording ? synthesizeRecording(recording) : null;
}

export function trackResource(recordingId, trackId, format) {
  const track = catalog.get(recordingId)?.tracks.find((track) => track.id === trackId);
  if (!track) return null;
  if (format === 'json') {
    return {
      delay: track.delay, type: 'application/json; charset=utf-8',
      body: JSON.stringify({ recording: recordingId, id: track.id, language: track.language, cues: track.cues })
    };
  }
  const entries = track.cues.map(({ id, start, end, speaker, text }) =>
    `${id}\n${formatVTTTime(start)} --> ${formatVTTTime(end)}\n<v ${speaker}>${text}`);
  return {
    delay: track.delay, type: 'text/vtt; charset=utf-8',
    body: `WEBVTT\n\n${entries.join('\n\n')}\n`
  };
}
