import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const profiles = fileURLToPath(new URL('../.browser/', import.meta.url));

async function installedBrowser() {
  const folders = [
    ['LOCALAPPDATA', 'Google', 'Chrome', 'Application', 'chrome.exe'],
    ['ProgramFiles', 'Google', 'Chrome', 'Application', 'chrome.exe'],
    ['ProgramFiles(x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe']
  ];
  const candidates = process.env.CAPTION_CHROMIUM
    ? [process.env.CAPTION_CHROMIUM]
    : [
      ...folders.filter(([env]) => process.env[env]).map(([env, ...paths]) => join(process.env[env], ...paths)),
      '/usr/bin/chromium',
      '/usr/bin/google-chrome'
    ];
  for (const file of candidates) {
    try {
      await access(file);
      return file;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw new Error('Set CAPTION_CHROMIUM to the installed Chromium, Chrome or Edge executable');
}

async function retry(f, timeout = 12000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      return await f();
    } catch (error) {
      last = error;
      await delay(50);
    }
  }
  throw last;
}

export async function openChromium() {
  const executable = await installedBrowser();
  await mkdir(profiles, { recursive: true });
  const profile = await mkdtemp(join(profiles, 'run-'));
  const process = spawn(executable, [
    '--headless=new', '--disable-background-networking', '--no-first-run',
    '--autoplay-policy=no-user-gesture-required', '--mute-audio',
    '--window-size=1440,1040', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    'about:blank'
  ], { stdio: 'ignore', windowsHide: true });
  const finish = async () => {
    if (process.exitCode === null && process.signalCode === null) {
      const ended = once(process, 'exit');
      process.kill();
      await ended;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 80 });
  };
  try {
    const port = await retry(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const tab = targets.find((target) => target.type === 'page');
    const socket = new WebSocket(tab.webSocketDebuggerUrl);
    await once(socket, 'open');
    return { executable, cdp: new BrowserTab(socket), close: async () => { socket.close(); await finish(); } };
  } catch (error) {
    await finish();
    throw error;
  }
}

class BrowserTab {
  constructor(socket) {
    this.socket = socket;
    this.serial = 0;
    this.pending = new Map();
    this.requests = [];
    this.responses = [];
    this.errors = [];
    this.downloads = [];
    socket.addEventListener('message', ({ data }) => this.receive(JSON.parse(data)));
  }

  receive(message) {
    const { id, error, result, method, params } = message;
    if (id !== undefined) {
      const handler = this.pending.get(id);
      if (handler) {
        this.pending.delete(id);
        if (error) handler.reject(new Error(error.message));
        else handler.resolve(result);
      }
    } else if (method === 'Network.requestWillBeSent') {
      this.requests.push(params);
    } else if (method === 'Network.responseReceived') {
      this.responses.push(params);
    } else if (method === 'Runtime.exceptionThrown') {
      this.errors.push(params.exceptionDetails);
    } else if (method === 'Page.downloadWillBegin' || method === 'Page.downloadProgress') {
      this.downloads.push({ method, ...params });
    }
  }

  send(method, params = {}) {
    const id = ++this.serial;
    const message = { id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify(message));
    });
  }

  async enable() {
    await Promise.all(['Runtime.enable', 'Network.enable', 'Page.enable', 'DOM.enable'].map((method) => this.send(method)));
    await this.send('Network.setCacheDisabled', { cacheDisabled: true });
  }

  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, userGesture: true
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async until(expression, timeout = 12000) {
    try {
      return await retry(async () => {
        const value = await this.evaluate(expression);
        if (!value) throw new Error('condition not ready');
        return value;
      }, timeout);
    } catch (error) {
      throw new Error(`Browser condition timed out: ${expression}`, { cause: error });
    }
  }

  click(selector) {
    return this.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  }

  value(selector, value, type = 'change') {
    const [query, next, event] = [selector, value, type].map(JSON.stringify);
    return this.evaluate(`(() => {
      const element = document.querySelector(${query});
      element.value = ${next};
      element.dispatchEvent(new Event(${event}, { bubbles: true }));
    })()`);
  }

  async go(url) {
    await this.send('Page.navigate', { url });
    await this.until(`location.href === ${JSON.stringify(url)} && document.readyState !== 'loading'`);
  }

  async downloadTo(path) {
    await mkdir(path, { recursive: true });
    await this.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: path });
  }

  async files(selector, files) {
    const { root } = await this.send('DOM.getDocument');
    const { nodeId } = await this.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await this.send('DOM.setFileInputFiles', { nodeId, files });
  }
}
