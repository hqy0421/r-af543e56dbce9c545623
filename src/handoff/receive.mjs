import { parseVTT } from '../transcript/vtt.mjs';

const isTime = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isRange = (range) => isTime(range?.start) && isTime(range?.end) && range.end > range.start;

export function readWaveHeader(buffer, fileLength) {
  const view = new DataView(buffer);
  const tag = (offset, length) => String.fromCharCode(...new Uint8Array(buffer, offset, length));
  if (buffer.byteLength < 44 || tag(0, 4) !== 'RIFF' || tag(8, 8) !== 'WAVEfmt ' || tag(36, 4) !== 'data') {
    throw new TypeError('收件录音缺少 PCM 文件标头');
  }
  const format = view.getUint16(20, true);
  const channels = view.getUint16(22, true);
  const rate = view.getUint32(24, true);
  const stride = view.getUint16(32, true);
  const bits = view.getUint16(34, true);
  const bytes = view.getUint32(40, true);
  if (format !== 1 || channels !== 1 || bits !== 16 || stride !== 2 || !rate || bytes % stride !== 0) {
    throw new TypeError('收件工作台只读取单声道的 16 位 PCM 录音');
  }
  if (bytes + 44 !== fileLength || view.getUint32(4, true) + 8 !== fileLength) {
    throw new TypeError('收件录音长度与标头不符');
  }
  return { channels, rate, frames: bytes / stride, duration: bytes / stride / rate };
}

export function decodeReceipt(text) {
  const receipt = JSON.parse(text);
  const { origin, recording, actualAudio, requestedRange, captions, intake } = receipt ?? {};
  if (typeof origin !== 'string' || typeof recording !== 'string' || !isRange(actualAudio) || !isRange(requestedRange)) {
    throw new TypeError('收件单缺少档案卷和范围');
  }
  if (!Array.isArray(captions) || captions.some((row) => typeof row?.id !== 'string' || !isRange(row))) {
    throw new TypeError('收件单字幕索引格式无效');
  }
  if (!Array.isArray(intake) || intake.some((point) => !isTime(point?.time) || typeof point.label !== 'string')) {
    throw new TypeError('收件单试听点格式无效');
  }
  if (!Number.isSafeInteger(actualAudio.frames) || !Number.isSafeInteger(actualAudio.rate) ||
      actualAudio.frames <= 0 || actualAudio.rate <= 0) {
    throw new TypeError('收件单未登记录音采样规格');
  }
  return receipt;
}

export function auditReceived(receipt, wave, captionFile) {
  const { actualAudio, intake, captions } = receipt;
  const issues = [];
  if (actualAudio.frames !== wave.frames || actualAudio.rate !== wave.rate) {
    issues.push('录音的帧数或采样率与收件单不符');
  }
  if (intake.some(({ time }) => time >= wave.duration)) issues.push('收件单含超出试听录音的定位点');
  if (captionFile?.diagnostics.length) issues.push('字幕文件有格式问题');
  if (captionFile) {
    const files = new Map(captionFile.cues.map((cue) => [cue.id, cue]));
    const mismatched = captions.some((cue) => {
      const other = files.get(cue.id);
      return !other || Math.abs(other.start - cue.start) > 0.00051 || Math.abs(other.end - cue.end) > 0.00051;
    });
    if (mismatched || captions.length !== captionFile.cues.length) issues.push('字幕与收件单的区间索引不一致');
  }
  return { issues, canListen: issues.length === 0, captionCount: captionFile?.cues.length ?? 0 };
}

function identifyFiles(files) {
  const result = {};
  const recognized = { wav: 'audio', json: 'receipt', vtt: 'captions' };
  for (const file of files) {
    const ext = file.name.split('.').at(-1).toLowerCase();
    const kind = recognized[ext];
    if (!kind) continue;
    if (result[kind]) throw new TypeError('每次请打开同份交接的一套文件');
    result[kind] = file;
  }
  if (!result.audio || !result.receipt) throw new TypeError('请选择收件单和同批录音，也可同时选择字幕');
  return result;
}

export class IncomingHandoff extends EventTarget {
  constructor() {
    super();
    this.work = 0;
    this.state = 'idle';
    this.error = '';
    this.value = null;
  }

  async open(files) {
    const job = ++this.work;
    this.state = 'reading';
    this.error = '';
    this.value = null;
    this.update();
    try {
      const { audio, receipt, captions } = identifyFiles(files);
      const [header, receiptText, vttText] = await Promise.all([
        audio.slice(0, 44).arrayBuffer(),
        receipt.text(),
        captions?.text()
      ]);
      if (job !== this.work) return;
      const wave = readWaveHeader(header, audio.size);
      const record = decodeReceipt(receiptText);
      const parsedVTT = vttText !== undefined ? parseVTT(vttText) : null;
      this.value = { wave, record, audio, report: auditReceived(record, wave, parsedVTT) };
      this.state = 'open';
    } catch (error) {
      if (job !== this.work) return;
      this.state = 'error';
      this.error = error.message;
    }
    this.update();
  }

  clear() {
    this.work++;
    this.state = 'idle';
    this.error = '';
    this.value = null;
    this.update();
  }

  update() {
    this.dispatchEvent(new Event('change'));
  }
}
