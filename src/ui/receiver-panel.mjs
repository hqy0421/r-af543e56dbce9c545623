import { positionLabel } from '../media/time.mjs';
import { IncomingHandoff } from '../handoff/receive.mjs';
import { byId, button, click, fields, node, setText } from './elements.mjs';

export class ReceiverPanel {
  constructor() {
    this.model = new IncomingHandoff();
    this.input = byId('receive-files');
    this.displayed = null;
    this.objectUrl = null;
    this.input.addEventListener('change', () => {
      if (this.input.files.length) this.model.open(this.input.files);
    });
    click('receive-clear', () => {
      this.input.value = '';
      this.model.clear();
    });
    this.model.addEventListener('change', () => this.render());
    this.render();
  }

  resetPlayer() {
    const section = byId('receive-audio');
    section.querySelector('audio')?.pause();
    section.replaceChildren();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  render() {
    const { state, value, error } = this.model;
    const text = {
      idle: '等待本机收件文件',
      reading: '读取文件标头与索引',
      open: value?.report.canListen ? '实物与索引已核对' : '实物与索引待复核',
      error
    };
    setText('receive-state', text[state]);
    byId('receive-clear').disabled = state === 'idle';
    if (this.displayed === value) return;
    this.displayed = value;
    this.resetPlayer();
    const fieldsNode = byId('receive-details');
    const issues = byId('receive-issues');
    fieldsNode.replaceChildren();
    issues.replaceChildren();
    if (!value) return;
    const { record, wave, report, audio } = value;
    fieldsNode.append(...fields([
      ['原卷', record.origin],
      ['录音长度', positionLabel(wave.duration, 3)],
      ['录音帧', String(wave.frames)],
      ['随附字幕', String(report.captionCount)],
      ['定位点', String(record.intake.length)]
    ]));
    issues.append(...report.issues.map((text) => node('li', { text })));
    if (!report.canListen) return;
    this.objectUrl = URL.createObjectURL(audio);
    const player = node('audio', { controls: true, preload: 'metadata', src: this.objectUrl, 'aria-label': '重开收件录音' });
    const seeks = node('div', { className: 'button-strip' });
    for (const point of record.intake) {
      seeks.append(button(`${point.label} · ${positionLabel(point.time, 3)}`, () => {
        player.currentTime = point.time;
        player.play().catch(() => {});
      }, { data: { received: point.cueId, time: point.time } }));
    }
    byId('receive-audio').append(player, seeks);
  }
}
