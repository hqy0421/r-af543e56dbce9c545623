import { describeRange, durationOf, positionLabel, selectedRange } from '../media/time.mjs';
import { assessIntake } from '../handoff/station.mjs';
import { byId, button, checkLine, click, fields, getValue, input, node, setText, setValue } from './elements.mjs';

export class HandoffPanel {
  constructor(session, station, log) {
    this.session = session;
    this.station = station;
    this.log = log;
    this.container = byId('handoff-body');
    this.isOpen = false;
    this.preview = null;
    this.signals = new EventTarget();
    click('handoff-open', () => this.setOpen(true));
    click('handoff-close', () => this.setOpen(false));
    click('mark-in', () => this.mark('in-point'));
    click('mark-out', () => this.mark('out-point'));
    click('selection-reset', () => this.reset());
    click('audition', () => this.audition());
    click('handoff-prepare', () => this.station.prepare());
    for (const control of byId('download-buttons').querySelectorAll('button')) {
      control.addEventListener('click', () => this.station.download(control.dataset.download));
    }
    input('in-point', () => this.changed());
    input('out-point', () => this.changed());
    session.addEventListener('audition', ({ detail }) => {
      this.preview = detail;
      this.changed();
    });
  }

  setOpen(value) {
    this.isOpen = value;
    this.container.hidden = !value;
    byId('handoff-open').setAttribute('aria-expanded', String(value));
    if (value) byId('handoff-prepare').focus();
    else byId('handoff-open').focus();
    this.changed();
  }

  selection() {
    return selectedRange(getValue('in-point'), getValue('out-point'), this.session.recording?.duration ?? 0);
  }

  mark(id) {
    setValue(id, this.session.element.currentTime.toFixed(5));
    this.changed();
  }

  reset(keep = false) {
    if (!keep) {
      setValue('in-point', '0');
      setValue('out-point', String(Math.min(8, this.session.recording.duration)));
    }
    this.preview = null;
    this.changed();
  }

  audition() {
    const range = this.selection();
    if (range) this.session.listen(range);
  }

  changed() {
    this.signals.dispatchEvent(new Event('change'));
  }

  render() {
    const range = this.selection();
    setText('selection-label', range ? `${describeRange(range)} · ${durationOf(range).toFixed(3)} 秒` : '输入有效的入点和出点');
    const preview = this.preview;
    setText('audition-status', preview
      ? preview.state === 'ended'
        ? `试听结束于 ${positionLabel(preview.landed, 3)}`
        : `正在试听 ${describeRange(preview)}`
      : '');
    byId('audition').disabled = !range;
    if (!this.isOpen) return;
    const { state, latest, error } = this.station;
    const check = assessIntake(this.station.context());
    const items = check.items.map(({ key, label, ok }) => checkLine(label, ok, key));
    byId('handoff-checks').replaceChildren(...items);
    byId('handoff-checks').dataset.ready = String(check.ready);
    const messages = { idle: '尚未生成', working: '正在读取录音并装配文件', error, complete: '交接文件可下载' };
    setText('handoff-state', messages[state]);
    byId('handoff-prepare').disabled = !range || state === 'working';
    byId('handoff-result').hidden = !latest;
    if (latest && this.rendered !== latest) {
      this.rendered = latest;
      this.renderReceipt(latest.receipt, latest.clip);
    }
  }

  renderReceipt(receipt, clip) {
    const samples = receipt.calibration?.samples ?? [];
    byId('receipt-fields').replaceChildren(...fields([
      ['原卷', receipt.origin],
      ['取样请求', describeRange(receipt.requestedRange)],
      ['实物录音', describeRange(receipt.actualAudio)],
      ['录音帧', String(receipt.actualAudio.frames)],
      ['批准轨道', receipt.selectedTrack],
      ['字幕句数', String(receipt.captions.length)],
      ['核字记录', String(receipt.edits.length)],
      ['时钟校调', samples.length
        ? `已取样 ${samples.length} 点 · 手工偏移 ${(receipt.calibration.offset ?? 0).toFixed(3)} 秒`
        : `未取样 · 手工偏移 ${(receipt.calibration?.offset ?? 0).toFixed(3)} 秒`],
      ['核样偏差', `${receipt.alignment.grade} · 最大 ${Math.round(receipt.alignment.peak * 1000)} ms`]
    ]));
    const list = byId('intake-rows');
    list.replaceChildren();
    const player = node('audio', { controls: true, preload: 'none', 'aria-label': '收件录音试听' });
    if (this.clipObject) URL.revokeObjectURL(this.clipObject);
    this.clipObject = URL.createObjectURL(clip.file);
    player.src = this.clipObject;
    list.append(player);
    for (const point of receipt.intake) {
      list.append(button(`${point.label} · ${positionLabel(point.time, 3)}`, () => {
        player.currentTime = point.time;
        player.play().catch(() => {});
      }, { data: { intake: point.cueId, time: point.time } }));
    }
  }

  renderLog() {
    const rows = this.log.current();
    const content = rows.slice(0, 12).map((row) => {
      const label = row.end === undefined
        ? positionLabel(row.start, 3)
        : describeRange(row);
      const controls = node('div', { className: 'log-actions' },
        button('复听', () => this.log.recall(row.key), { data: { recall: row.key } }),
        button('移除', () => this.log.remove(row.key), { 'aria-label': `移除 ${row.key}` })
      );
      return node('li', { data: { key: row.key, type: row.type, start: row.start, via: row.via ?? '' } },
        node('div', { className: 'log-description' },
          node('strong', { text: row.label }),
          node('span', { text: label })
        ),
        controls
      );
    });
    if (content.length === 0) content.push(node('li', { text: '本卷暂无核听记录' }));
    byId('listen-log').replaceChildren(...content);
    setText('logs-summary', rows.length > 12 ? `共 ${rows.length} 条 · 展示最新 12 条` : `${rows.length} 条`);
  }
}
