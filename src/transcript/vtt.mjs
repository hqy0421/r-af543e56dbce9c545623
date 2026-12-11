export function formatVTTTime(seconds) {
  const parts = [3600000, 60000, 1000];
  let rest = Math.max(0, Math.round(seconds * 1000));
  const values = parts.map((scale) => {
    const amount = Math.floor(rest / scale);
    rest -= amount * scale;
    return String(amount).padStart(2, '0');
  });
  return `${values.join(':')}.${String(rest).padStart(3, '0')}`;
}

export function parseVTTTime(value) {
  const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  if (!match) return Number.NaN;
  const [, hour = '0', minute, second, millis] = match;
  return Number(hour) * 3600 + Number(minute) * 60 + Number(second) + Number(millis) / 1000;
}

export function parseVTT(source) {
  const content = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!/^WEBVTT(?:[ \t].*)?(?:\n|$)/.test(content)) throw new TypeError('字幕文件缺少 WEBVTT 标头');
  const blocks = content.split(/\n{2,}/).slice(1);
  const cues = [];
  const diagnostics = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter(Boolean);
    if (!lines.length || /^(NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) continue;
    const index = lines[0].includes('-->') ? 0 : 1;
    const header = /^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[index] ?? '');
    const start = header ? parseVTTTime(header[1]) : Number.NaN;
    const end = header ? parseVTTTime(header[2]) : Number.NaN;
    const text = lines.slice(index + 1).join('\n');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) {
      diagnostics.push({ block: block.slice(0, 90), reason: '无效的字幕区间或内容' });
      continue;
    }
    const voice = /^<v ([^>]+)>([\s\S]*)$/.exec(text);
    cues.push({
      id: index ? lines[0] : `cue-${cues.length + 1}`,
      start,
      end,
      speaker: voice?.[1] ?? '',
      text: (voice?.[2] ?? text).replace(/<\/v>$/, '')
    });
  }
  return { cues, diagnostics };
}

export function serializeVTT(cues) {
  const escapeText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const entries = cues.map((cue) => [
    cue.id,
    `${formatVTTTime(cue.start)} --> ${formatVTTTime(cue.end)}`,
    `<v ${escapeText(cue.speaker)}>${escapeText(cue.text)}`
  ].join('\n'));
  return ['WEBVTT', ...entries].join('\n\n') + '\n';
}
