import { DiagnosticNotebook, compareDeliveryReports } from '../bench/report.mjs';
import { toKilobytes } from '../bench/budget.mjs';
import { byId, click, fields, setText } from './elements.mjs';

function saveReport(report) {
  const link = document.createElement('a');
  const file = new Blob([JSON.stringify(report, null, 2), '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  link.download = `${report.archive.id}-${report.archive.line}-delivery.json`;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export class ReportPanel {
  constructor(session, bench) {
    this.session = session;
    this.bench = bench;
    this.workspace = byId('diagnostic');
    this.notebook = new DiagnosticNotebook(() => this.context());
    this.notebook.addEventListener('change', () => this.render());
    this.workspace.addEventListener('toggle', () => this.render());
    click('diagnostic-download', () => saveReport(this.notebook.readCurrent()));
    click('diagnostic-hold', () => this.notebook.hold());
    click('diagnostic-clear', () => {
      byId('diagnostic-file').value = '';
      this.notebook.clear();
    });
    byId('diagnostic-file').addEventListener('change', (event) => {
      const file = event.target.files[0];
      if (file) this.notebook.importFile(file);
    });
  }

  context() {
    const { trace, transfers } = this.bench.data();
    return {
      recording: this.session.recording,
      profile: this.session.profile,
      trace,
      rows: transfers,
      preset: this.bench.preset,
      snapshot: this.session.snapshot(),
      page: { visible: !document.hidden, width: window.innerWidth, height: window.innerHeight }
    };
  }

  render() {
    if (!this.workspace.open || !this.session.recording) return;
    const { previous, error } = this.notebook;
    const comparison = previous
      ? compareDeliveryReports(previous, this.notebook.readCurrent())
      : { state: 'empty' };
    const summary = {
      empty: '可保留当前读数或打开既有诊断',
      'other-recording': '参照档案卷与当前卷不同',
      comparable: `与 ${comparison.otherLine} 档位记录比较`
    };
    setText('diagnostic-state', error || summary[comparison.state]);
    byId('diagnostic-clear').disabled = !previous && !error;
    const data = comparison.state === 'comparable' ? [
      ['最长等待差', `${Math.round(comparison.wait)} ms`],
      ['区间写入差', `${toKilobytes(comparison.written)} KiB`],
      ['响应数量差', comparison.opened],
      ['在途寻位差', comparison.pending],
      ['额度决定', `${comparison.previousStatus ? '通过' : '超额'} → ${comparison.currentStatus ? '通过' : '超额'}`]
    ] : [];
    byId('diagnostic-details').replaceChildren(...fields(data));
  }
}
