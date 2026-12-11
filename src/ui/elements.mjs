export const byId = (id) => document.getElementById(id);

export function node(tag, { text, className, title, data, ...other } = {}, ...children) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  if (title) element.title = title;
  for (const [name, value] of Object.entries(data ?? {})) element.dataset[name] = value;
  for (const [name, value] of Object.entries(other)) {
    if (value === undefined || value === null || value === false) continue;
    if (name in element && !name.includes('-')) element[name] = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children);
  return element;
}

export function button(text, press, properties = {}) {
  const control = node('button', { type: 'button', text, ...properties });
  control.addEventListener('click', press);
  return control;
}

export function setText(id, value) {
  const object = byId(id);
  if (object.textContent !== value) object.textContent = value;
}

export function selectOptions(id, choices, value) {
  const select = byId(id);
  select.replaceChildren(...choices.map((choice) => node('option', { value: choice.id, text: choice.title })));
  select.value = value;
}

export function fields(pairs) {
  return pairs.map(([label, value]) => node('div', { className: 'metric' },
    node('dt', { text: label }),
    node('dd', { text: value })
  ));
}

export function tableRow(cells, data) {
  return node('tr', { data }, ...cells.map((value) => node('td', {},
    typeof value === 'object' ? value : document.createTextNode(String(value ?? '–'))
  )));
}

export function checkLine(label, available, key) {
  return node('li', { className: available ? 'ok' : 'over', data: { key, ok: String(available) } },
    node('span', { text: label }),
    node('strong', { text: available ? '就绪' : '待核' })
  );
}

export function click(id, handler) {
  byId(id).addEventListener('click', handler);
}

export function change(id, handler) {
  byId(id).addEventListener('change', (event) => handler(event.target.value));
}

export function input(id, handler) {
  byId(id).addEventListener('input', (event) => handler(event.target.value));
}

export function submit(id, handler) {
  byId(id).addEventListener('submit', (event) => {
    event.preventDefault();
    handler();
  });
}

export function getValue(id) {
  return byId(id).value;
}

export function setValue(id, value) {
  byId(id).value = value;
}

export function canvasContext(canvas) {
  const box = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(box.width));
  const height = Math.max(1, Math.round(box.height));
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  const context = canvas.getContext('2d');
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height };
}

export class PaintQueue {
  constructor(paint) {
    this.paint = paint;
    this.handle = null;
    this.parts = new Set();
  }

  add(...parts) {
    for (const part of parts) this.parts.add(part);
    if (this.handle !== null) return;
    this.handle = requestAnimationFrame(() => {
      this.handle = null;
      const current = [...this.parts];
      this.parts.clear();
      for (const part of current) this.paint[part]();
    });
  }
}
