import { MediaSession } from './media/session.mjs';
import { WaveReader } from './media/waveform.mjs';
import { Calibration } from './transcript/alignment.mjs';
import { EditLedger } from './transcript/edits.mjs';
import { TranscriptDesk } from './transcript/desk.mjs';
import { TransferFeed } from './bench/budget.mjs';
import { FrameMeter } from './bench/frame-meter.mjs';
import { ListenLog } from './bench/listen-log.mjs';
import { MediaTrace } from './bench/trace.mjs';
import { HandoffStation } from './handoff/station.mjs';
import { BenchPanel } from './ui/delivery-panel.mjs';
import { HandoffPanel } from './ui/handoff-panel.mjs';
import { TextPanel } from './ui/text-panel.mjs';
import { TimelineView } from './ui/timeline.mjs';
import { ReceiverPanel } from './ui/receiver-panel.mjs';
import { ReportPanel } from './ui/report-panel.mjs';
import { RequestPanel } from './ui/request-panel.mjs';
import { DesktopLayout, SourcePicker } from './ui/workspace.mjs';
import { byId, PaintQueue, setText } from './ui/elements.mjs';

function follow(target, types, listener) {
  for (const type of types) target.addEventListener(type, listener);
}

export class ArchiveDesk {
  constructor(catalog) {
    const sessionId = crypto.randomUUID();
    this.session = new MediaSession(byId('audio'), sessionId);
    this.wave = new WaveReader();
    this.edits = new EditLedger(localStorage);
    this.calibration = new Calibration();
    this.transcript = new TranscriptDesk(this.calibration, this.edits);
    this.log = new ListenLog(this.session);
    this.trace = new MediaTrace(this.session);
    this.transfers = new TransferFeed(sessionId);
    this.frame = new FrameMeter(this.session);
    this.handoff = new HandoffStation(() => this.handoffContext());
    this.handoffPanel = new HandoffPanel(this.session, this.handoff, this.log);
    this.timeline = new TimelineView(this.session, this.transcript, this.wave, () => this.handoffPanel.selection());
    this.text = new TextPanel(this.transcript, this.session, this.log);
    this.bench = new BenchPanel(this.trace, this.transfers, this.frame, this.session);
    this.requests = new RequestPanel(this.bench);
    this.reports = new ReportPanel(this.session, this.bench);
    this.receiver = new ReceiverPanel();
    this.picker = new SourcePicker(catalog, this.session, (...args) => this.useSource(...args));
    this.queue = new PaintQueue({
      timeline: () => this.timeline.render(),
      wave: () => this.timeline.renderWave(),
      caption: () => this.text.renderCaption(),
      desk: () => this.text.renderDesk(),
      handoff: () => this.handoffPanel.render(),
      log: () => this.handoffPanel.renderLog(),
      bench: () => {
        this.bench.render();
        this.requests.render();
        this.reports.render();
      },
      transport: () => this.picker.renderTransport()
    });
    this.layout = new DesktopLayout((...parts) => this.queue.add(...parts));
    this.install();
    this.useSource(catalog.recordings[0], 'narrow', false);
    this.bench.start();
  }

  install() {
    const add = (...parts) => () => this.queue.add(...parts);
    follow(this.session, ['native', 'failure'], add('transport', 'caption', 'timeline', 'handoff'));
    follow(this.wave, ['change'], add('wave'));
    follow(this.transcript, ['change'], () => {
      const track = this.transcript.trackMeta();
      const key = [this.transcript.recording?.id, track?.id].join('/');
      if (key !== this.attachedTrack) {
        this.attachedTrack = key;
        this.session.attachTrack(track);
      }
      if (this.transcript.recording) {
        this.picker.present(this.transcript.recording, (time) => this.calibration.calibratedTime(time));
      }
      this.queue.add('desk', 'caption', 'timeline', 'handoff');
    });
    follow(this.log, ['change'], add('log', 'handoff'));
    follow(this.handoff, ['change'], add('handoff'));
    follow(this.handoffPanel.signals, ['change'], add('timeline', 'handoff'));
    for (const signal of [this.transfers, this.trace, this.frame]) {
      follow(signal, ['change'], add('bench', 'handoff'));
    }
    window.addEventListener('pagehide', () => this.bench.stop());
    window.addEventListener('pageshow', () => this.bench.start());
  }

  useSource(recording, profile, retain) {
    if (!recording) return;
    const different = this.session.recording !== recording;
    this.wave.clear();
    this.session.connect(recording, profile, retain);
    if (different) {
      this.picker.present(recording, (time) => this.transcript.calibration.calibratedTime(time));
      this.timeline.connect(recording.duration);
      this.text.connect(recording);
      this.transcript.connect(recording);
    }
    this.handoffPanel.reset(retain);
    this.queue.add('timeline', 'wave', 'caption', 'desk', 'handoff', 'log', 'bench', 'transport');
  }

  handoffContext() {
    const range = this.handoffPanel.selection();
    const logs = this.log.current();
    return {
      session: this.session,
      snapshot: this.session.snapshot(),
      recording: this.session.recording,
      transcript: this.transcript,
      range,
      selectedTrack: this.transcript.loaded,
      cues: this.transcript.all(),
      edits: this.edits.forCurrent(),
      checkpoints: range ? logs.filter((row) => row.start >= range.start && row.start < range.end) : [],
      calibration: this.calibration,
      alignment: this.transcript.alignment(),
      budget: this.bench.data().budget,
      logs
    };
  }
}

async function boot() {
  try {
    const response = await fetch('/api/catalog');
    if (!response.ok) throw new Error('未能读取馆藏');
    const catalog = await response.json();
    new ArchiveDesk(catalog);
  } catch (error) {
    setText('boot-error', error.message);
    console.error(error);
  }
}

boot();
