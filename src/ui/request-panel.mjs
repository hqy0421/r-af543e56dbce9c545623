import { requestDetail, requestLanes, TransferFocus } from '../bench/interval-view.mjs';
import { toKilobytes } from '../bench/budget.mjs';
import { byId, button, change, click, fields, node, setText } from './elements.mjs';

const ms = (value) => value === null ? '–' : `${value} ms`;
const size = (value) => `${toKilobytes(value)} KiB`;

export class RequestPanel {
  constructor(panel) {
    this.panel = panel;
    this.focus = new TransferFocus();
    this.focus.addEventListener('change', () => this.render());
    change('request-filter', (kind) => this.focus.setFilter(kind));
    click('request-follow', () => this.focus.reset());
    byId('request-detail').addEventListener('toggle', () => this.render());
    byId('transfer-rows').addEventListener('click', (event) => {
      const row = event.target.closest('[data-transfer]');
      if (!row) return;
      byId('request-detail').open = true;
      this.focus.lock(Number(row.dataset.transfer));
    });
  }

  render() {
    if (!byId('request-detail').open) return;
    const { transfers } = this.panel.data();
    const { visible, chosen, follow } = this.focus.view(transfers);
    const watermark = this.panel.feed.now;
    const target = byId('request-lanes');
    target.replaceChildren();
    const lanes = requestLanes(visible, watermark);
    setText('request-window', `最近 ${ms(lanes.now - lanes.start)} · ${follow ? '跟随末次请求' : '观察所选请求'}`);
    for (const lane of lanes.positions) target.append(this.lane(lane, chosen?.id));
    if (lanes.positions.length === 0) target.append(node('p', { text: '采样窗口内无区间发送' }));
    const details = byId('request-fields');
    details.replaceChildren();
    if (!chosen) return;
    const info = requestDetail(chosen);
    details.append(...fields([
      ['响应编号', String(chosen.id)],
      ['文件字节', chosen.start === null ? '–' : `${chosen.start}–${chosen.end}`],
      ['首块等待', ms(info.head)],
      ['末块经过', ms(info.duration)],
      ['本次交付', `${size(chosen.written)} / ${size(info.size)}`],
      ['写入占区间', `${info.deliveredPercent.toFixed(1)}%`],
      ['平均写入率', info.meanRate === null ? '–' : `${size(info.meanRate)}/秒`]
    ]));
  }

  lane({ row, left, right, chunks }, selectedId) {
    const markers = chunks.map((chunk) => {
      const marker = node('b', {
        title: size(chunk.bytes),
        className: 'request-mark'
      });
      marker.style.left = `${chunk.at * 100}%`;
      return marker;
    });
    const bar = node('i', { className: `request-bar ${row.state}` });
    bar.style.left = `${left * 100}%`;
    bar.style.width = `${Math.max(0.004, right - left) * 100}%`;
    const control = button(`#${row.id}`, () => this.focus.lock(row.id), {
      'aria-pressed': String(row.id === selectedId),
      className: 'request-id'
    });
    return node('div', { className: 'request-lane' },
      control,
      node('div', { className: 'request-track' }, bar, ...markers)
    );
  }
}
