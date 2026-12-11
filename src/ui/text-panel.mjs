import { positionLabel } from '../media/time.mjs';
import { wordPosition } from '../transcript/alignment.mjs';
import { byId, button, change, click, getValue, input, node, selectOptions, setText, setValue, submit, tableRow } from './elements.mjs';

export class TextPanel {
  constructor(desk, session, log) {
    this.desk = desk;
    this.session = session;
    this.log = log;
    this.wordKey = '';
    this.displayKey = '';
    this.editorCue = null;
    change('track', (id) => this.desk.load(id));
    input('find-caption', (value) => this.desk.setFilter(value));
    submit('correction-form', () => this.saveCorrection());
    click('correction-reset', () => this.dropCorrection());
    click('inspect-vtt', () => this.inspectFile());
    submit('offset-form', () => this.desk.calibration.setOffset(Number(getValue('offset'))));
    click('timing-reset', () => this.desk.calibration.reset());
  }

  saveCorrection() {
    if (this.desk.edits.save(this.desk.selected, this.desk.loaded, getValue('correction-text'))) {
      setText('correction-info', '已保存到本机草稿');
    } else setText('correction-info', '需要有效的句段和正文');
  }

  dropCorrection() {
    this.desk.edits.drop(this.desk.selected, this.desk.loaded);
    setText('correction-info', '已恢复轨道原稿');
  }

  async inspectFile() {
    try {
      await this.desk.inspectFile();
    } catch (error) {
      setText('track-format', error.message);
    }
  }

  connect(recording) {
    this.editorCue = null;
    this.displayKey = '';
    this.wordKey = '';
    setValue('find-caption', '');
    selectOptions('track', recording.tracks, recording.tracks[0].id);
  }

  renderCaption() {
    const time = this.session.element.currentTime;
    const cue = this.desk.at(time);
    if (!cue) {
      this.displayKey = '';
      this.wordKey = '';
      setText('active-speaker', '');
      setText('active-caption', this.desk.state === 'ready' ? '此处无字幕' : '等候字幕');
      return;
    }
    const words = wordPosition(cue, time);
    const active = words.find((word) => word.active)?.index;
    const identity = [cue.id, cue.text, cue.start, this.desk.loaded].join('|');
    if (identity === this.displayKey && active === this.wordKey) return;
    this.displayKey = identity;
    this.wordKey = active;
    setText('active-speaker', cue.speaker);
    const children = words.map(({ text, index, active }) => button(text,
      () => this.log.word(cue, text, index),
      { className: active ? 'active word' : 'word', title: '登记词位', data: { index } }
    ));
    byId('active-caption').replaceChildren(...children);
  }

  renderDesk() {
    const { state, error, requested, loaded, checkVTT, selected, calibration } = this.desk;
    setText('track-state', state === 'ready' ? `已交付 ${this.desk.trackMeta()?.title}`
      : state === 'error' ? error : '字幕交付中');
    byId('track-state').dataset.loaded = loaded;
    byId('track-state').dataset.requested = requested;
    byId('inspect-vtt').disabled = state !== 'ready';
    setText('track-format', checkVTT ? `${checkVTT.cues.length} 句 · ${checkVTT.diagnostics.length} 条格式问题` : '');
    const rows = this.desk.filterRows();
    byId('transcript').replaceChildren(...rows.map((cue) => this.cueRow(cue, selected)));
    if (!rows.length) byId('transcript').append(node('p', { text: state === 'ready' ? '没有匹配字幕' : '等待句段' }));
    const selectedCue = this.desk.lookupSelected();
    const key = selectedCue ? `${loaded}/${selectedCue.id}/${selectedCue.text}` : '';
    if (key !== this.editorCue) {
      this.editorCue = key;
      setValue('correction-text', selectedCue?.text ?? '');
    }
    byId('correction-save').disabled = !selectedCue;
    byId('correction-reset').disabled = !selectedCue;
    setValue('offset', calibration.offset.toFixed(3));
    setText('offset-effective', calibration.samples.size
      ? `按 ${calibration.samples.size} 个取样点分段校调 · 附加手工偏移 ${calibration.offset.toFixed(3)} 秒`
      : `未取样 · 全卷使用手工偏移 ${calibration.offset.toFixed(3)} 秒`);
    this.renderAlignment();
  }

  cueRow(cue, selected) {
    const pick = button(`${cue.speaker} · ${cue.text}`, () => this.desk.select(cue.id), {
      className: 'cue-text',
      'aria-pressed': String(cue.id === selected),
      data: { 'cueId': cue.id }
    });
    const jump = button(positionLabel(cue.start), () => {
      this.desk.select(cue.id);
      this.session.seek(cue.start, 'cue');
    }, { title: '跳到字幕入点', className: 'cue-time', data: { jump: cue.id } });
    const raw = this.desk.cues.find((item) => item.id === cue.id);
    const shift = raw ? cue.start - raw.start : 0;
    if (Math.abs(shift) > 0.0005) jump.title = `跳到字幕入点 · 校调 ${shift.toFixed(3)} 秒`;
    return node('div', { className: 'cue-row' }, jump, pick);
  }

  renderAlignment() {
    const report = this.desk.alignment();
    const rows = report.rows.map((row) => tableRow([
      node('span', { className: 'reference-label' },
        row.label,
        ...(row.sampled ? [node('small', { className: 'reference-mark', text: '已取样' })] : [])
      ),
      positionLabel(row.transcriptTime, 3),
      positionLabel(row.calibratedTime, 3),
      positionLabel(row.audioTime, 3),
      `${Math.round(row.error * 1000)} ms`,
      node('div', { className: 'reference-actions' },
        button('跳至参考点', () => this.session.seek(row.audioTime, 'reference'), { data: { reference: row.cueId } }),
        button(row.sampled ? '重取当前位置' : '取当前位置',
          () => this.desk.calibration.setSample(row.cueId, this.session.element.currentTime),
          { data: { sample: row.cueId } })
      )
    ], { cue: row.cueId, sampled: String(row.sampled) }));
    byId('alignment-rows').replaceChildren(...rows);
    const parts = [`${report.grade} · 最大偏差 ${Math.round(report.peak * 1000)} ms`];
    if (report.sampledCount) parts.push(`已取样 ${report.sampledCount}/${report.rows.length} 点`);
    if (report.localErrors.length) {
      const detail = report.localErrors
        .map((row) => `${row.label.length > 8 ? `${row.label.slice(0, 8)}…` : row.label} ${Math.round(row.error * 1000)} ms`);
      parts.push(`局部误差：${detail.join('、')}`);
    }
    setText('alignment-grade', parts.join(' · '));
  }
}
