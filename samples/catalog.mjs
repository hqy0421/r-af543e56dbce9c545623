const cue = (id, start, end, speaker, text, words = []) => ({ id, start, end, speaker, text, words });

const library = [
  cue('gate', 1.2, 5.6, '周', '清早 我们 沿着 北门 进馆', [1.2, 1.45, 2.7, 3, 4.85]),
  cue('book', 6.1, 10.8, '周', '登记册 每一页 都有 蓝色 刻线', [6.1, 7.7, 8, 8.45, 10.1]),
  cue('bell', 11.5, 16.7, '林', '铃响 之后 我们 核对 交班时刻', [11.5, 11.78, 13.9, 14.2, 15.1]),
  cue('reply', 14.2, 18.8, '周', '等一下 那天 只有 一次 铃声', [14.2, 14.6, 16.9, 17.2, 18.3]),
  cue('drawer', 20.2, 24.1, '林', '木柜 下面 收好 布封面', [20.2, 21.05, 23.1, 23.4]),
  cue('labels', 31.45, 35.6, '周', '沿 桌沿 逐张 对照 标签', [31.45, 31.61, 33.18, 34.02, 34.8]),
  cue('window', 51.8, 59.4, '林', '靠窄窗 的时候 可以 听见 雨棚', [51.8, 52.1, 56, 57.6, 58.2]),
  cue('margin', 77.2, 81.5, '周', '补记 全部 写在 右侧', [77.2, 77.6, 79.38, 80.11]),
  cue('branch', 94, 99, '林', '分馆 清单 留给 下一班', [94, 94.2, 96.17, 97.55]),
  cue('shift', 116.3, 122.6, '周', '最后 确认 交班钟 已经 校过', [116.3, 116.7, 118.9, 119.6, 121.3]),
  cue('close', 142.5, 147.2, '林', '把 巡检记录 放回 最上面', [142.5, 142.71, 144.35, 145.08])
];

const translated = [
  'We entered the archive through the north gate.',
  'Every register page had blue rulings.',
  'After the bell we checked the handover time.',
  'Wait, the bell rang only once that day.',
  'Keep the cloth covers under the cabinet.',
  'Match the labels along the desk one by one.',
  'You could hear the canopy from the narrow window.',
  'Put the additions in the right margin.',
  '',
  'The shift clock had already been checked.',
  'Put the inspection notes back on the top.'
];

const ferry = [
  cue('pier', 2.1, 7, '宋', '码头 还没有 开门 我们 开始 点货', [2.1, 2.3, 3.7, 4, 5.6, 6.55]),
  cue('bags', 13.3, 19.2, '陆', '传票 装进 布袋 后才能 放行', [13.3, 13.7, 15.2, 16.8, 18.2]),
  cue('tide', 51.7, 60, '陆', '潮位 从 石阶 第三格 退下去', [51.7, 52.5, 52.7, 55.5, 58.9]),
  cue('close', 117.4, 125, '宋', '傍晚 我们 轮流 巡栏 收绳', [117.4, 118.2, 120, 122.66, 123.1])
];

const delay = (point) => point < 25 ? 2.4 : point < 105 ? 5.75 : 9.2;
const revised = library.map((item) => ({
  ...item, start: item.start + delay(item.start), end: item.end + delay(item.start),
  words: item.words.map((time) => time + delay(item.start)),
  text: item.id === 'book' ? '登记册 每一页 都有 青色 刻线' : item.text
}));

export const sampleRecordings = [
  {
    id: 'north-master', volume: 'north', revision: 'A', title: '北馆的交班钟 · 原始卷',
    description: '馆员按铃接班、贴标和保管记录的合成口述。',
    duration: 156, pitch: 193, witnesses: ['周', '林'], origin: 'CB-NORTH/A',
    chapters: [['gate', '入馆'], ['labels', '桌上贴标'], ['margin', '补记'], ['shift', '交班钟'], ['close', '回存']],
    pulses: [4.85, 14.2, 31.69, 51.87, 77.64, 95.1, 116.72, 145.09],
    referencePoints: [{ cueId: 'gate', transcriptTime: 1.2, audioTime: 1.48 }, { cueId: 'labels', transcriptTime: 31.45, audioTime: 31.69 }, { cueId: 'shift', transcriptTime: 116.3, audioTime: 116.72 }],
    tracks: [
      { id: 'zh', title: '中文核字稿', language: 'zh', delay: 25, cues: library },
      { id: 'en', title: '英文译稿', language: 'en', delay: 950, cues: library.map((item, i) => translated[i] && ({ ...item, text: translated[i], words: [] })).filter(Boolean) },
      { id: 'field', title: '采录速记稿', language: 'zh', delay: 45, cues: library.map((item) => ({ ...item, text: item.text.split(' ').slice(0, 3).join(' '), words: item.words.slice(0, 3) })) }
    ]
  },
  {
    id: 'north-cut', volume: 'north', revision: 'B', title: '北馆的交班钟 · 复听版',
    description: '增补场记空白，重新安排章节落点的合成修订版。',
    duration: 170, pitch: 216, witnesses: ['周', '林'], origin: 'CB-NORTH/B',
    chapters: [['gate', '入馆'], ['labels', '桌上贴标'], ['margin', '补记'], ['shift', '交班钟'], ['close', '回存']],
    pulses: [7.25, 16.6, 37.44, 57.62, 83.39, 100.85, 125.92, 154.29],
    referencePoints: [{ cueId: 'gate', transcriptTime: 3.6, audioTime: 3.88 }, { cueId: 'labels', transcriptTime: 37.2, audioTime: 37.44 }, { cueId: 'shift', transcriptTime: 125.5, audioTime: 125.92 }],
    tracks: [{ id: 'zh', title: '中文核字稿', language: 'zh', delay: 25, cues: revised }]
  },
  {
    id: 'ferry-master', volume: 'ferry', revision: 'A', title: '榆河渡口 · 原始卷',
    description: '值班人交接潮位和清点布袋的合成口述。',
    duration: 148, pitch: 164, witnesses: ['宋', '陆'], origin: 'CB-FERRY/A',
    chapters: [['pier', '开门'], ['bags', '清点'], ['tide', '潮位'], ['close', '收绳']],
    pulses: [2.35, 16.85, 55.62, 122.77],
    referencePoints: [{ cueId: 'pier', transcriptTime: 2.1, audioTime: 2.35 }, { cueId: 'tide', transcriptTime: 51.7, audioTime: 52.05 }],
    tracks: [{ id: 'zh', title: '中文核字稿', language: 'zh', delay: 25, cues: ferry }]
  }
];
