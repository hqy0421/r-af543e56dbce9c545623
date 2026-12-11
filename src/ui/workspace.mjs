import { byId, button, change, selectOptions, setText } from './elements.mjs';
import { positionLabel } from '../media/time.mjs';

export class SourcePicker {
  constructor(catalog, session, onPick) {
    this.session = session;
    selectOptions('recording', catalog.recordings, catalog.recordings[0].id);
    selectOptions('profile', catalog.profiles, 'narrow');
    change('recording', (id) => {
      const pick = catalog.recordings.find((recording) => recording.id === id);
      onPick(pick, byId('profile').value, pick.volume === session.recording?.volume);
    });
    change('profile', (profile) => onPick(session.recording, profile, true));
  }

  present(recording, calibrate = (time) => time) {
    setText('recording-title', recording.title);
    const parts = [
      recording.description,
      `卷标 ${recording.origin}`,
      `全长 ${positionLabel(recording.duration, 0)}`,
      `说话人 ${recording.witnesses.join('、')}`
    ];
    setText('recording-summary', parts.join(' · '));
    const chapters = recording.chapters.map(({ time, title, cueId }) => button(
      `${title} · ${positionLabel(time)}`, () => this.session.seek(calibrate(time), 'chapter'),
      { data: { chapter: cueId, time } }
    ));
    byId('chapters').replaceChildren(...chapters);
  }

  renderTransport() {
    const state = this.session.snapshot();
    const status = this.session.playError
      ? `未能播放 · ${this.session.playError}`
      : state.ready === 0
        ? '装载媒体'
        : state.seeking
          ? '定位中'
          : state.paused
            ? '暂停'
            : state.ready < 3 ? '等待媒体' : '播放中';
    setText('transport-state', status);
    setText('transport-time', positionLabel(state.time));
  }
}

export class DesktopLayout {
  constructor(render) {
    this.boxes = [byId('timeline'), byId('wave')];
    this.onResize = new ResizeObserver(() => render('timeline', 'wave'));
    for (const canvas of this.boxes) this.onResize.observe(canvas);
  }
}
