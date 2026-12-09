// Run after the root production build with Node 22 and an isolated Chrome profile.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const worker = await readFile('dist/sw.js', 'utf8');
const manifestEntries = worker.match(/precacheAndRoute\(\[(.*?)\]/)?.[1] ?? '';
const urls = [...manifestEntries.matchAll(/url:"([^"]+)"/g)].map(m => m[1]);
assert.ok(urls.includes('index.html'));
assert.equal(urls.length, new Set(urls).size);
const bytes = (await Promise.all(urls.map(path => stat(join('dist', path))))).reduce((n, f) => n + f.size, 0);
assert.ok(bytes < 1500000);
console.log('Unique precache entries', urls.length, 'bytes', bytes);
const url = 'http://127.0.0.1:4174/';
const server = await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
const profile = await mkdtemp(join(tmpdir(), 'kineticforge-test-'));
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let startupError;
chrome.on('error', error => { startupError = error; });
const errors = [];
let port;
async function until(fn, description) {
  for (let i = 0; i < 150; i++) {
    if (startupError) throw startupError;
    const result = await fn();
    if (result) return result;
    await sleep(100);
  }
  throw Error('Timed out waiting for ' + description);
}
async function tab() {
  const target = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.exceptionThrown' || (msg.method === 'Runtime.consoleAPICalled' &&
      msg.params.type === 'error') || (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error')) {
      errors.push(event.data.slice(0, 400));
    }
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  };
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('CDP timeout ' + method)), 15000);
      pending.set(++id, msg => {
        clearTimeout(timer);
        if (msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? expression);
    return result.result.value;
  }
  await Promise.all(['Page', 'Runtime', 'Network', 'Log'].map(domain => send(domain + '.enable')));
  await send('Page.navigate', { url });
  return { send, evaluate };
}

function inspectControls(pending) {
  const labels = pending ? ['Save Set'] : ['Select exercise', 'Enter Focus Mode', 'Start Camera',
    'Enable Voice Commands', 'Start Set', 'Train', 'Plan', 'Meals', 'Zepp', 'History'];
  const issues = [];
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function luminance(color) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r,g,b,a] = [...ctx.getImageData(0, 0, 1, 1).data].map(v => v / 255);
    if (a < 0.9) return null;
    const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  }
  if (document.documentElement.scrollWidth > innerWidth) issues.push('page overflow');
  for (const label of labels) {
    const el = [...document.querySelectorAll('select,button')].find(e =>
      (e.getAttribute('aria-label') || e.innerText).trim().toLowerCase() === label.toLowerCase());
    if (!el) { issues.push('missing ' + label); continue; }
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    let background = null;
    for (let node = el; node && background === null; node = node.parentElement) {
      background = luminance(getComputedStyle(node).backgroundColor);
    }
    const text = luminance(style.color);
    if (text == null || background == null ||
        (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05) < 4.5) {
      issues.push('Check text contrast for ' + label);
    }
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    if (!el.contains(hit) || rect.left < 0 || rect.right > innerWidth || rect.height < 36 ||
      style.visibility !== 'visible' || Number(style.opacity) === 0 || el.disabled) {
      issues.push([label, rect.left, rect.right, rect.height, hit?.tagName]);
    }
  }
  return issues;
}
let primary;
try {
  port = await until(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')
    .catch(() => '')).split('\n')[0], 'Chrome');
  primary = await tab();
  const { send, evaluate } = primary;
  const click = text => evaluate(`[...document.querySelectorAll('button')].find(b => b.innerText.trim().toLowerCase() === ${JSON.stringify(text.toLowerCase())}).click()`);
  const ready = () => evaluate('!!document.querySelector("nav")');
  await until(ready, 'app hydration');
  await until(() => evaluate('!!navigator.serviceWorker.controller'), 'service worker control');
  const manifest = await send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  const install = await send('Page.getInstallabilityErrors');
  assert.deepEqual(install.installabilityErrors, []);
  const secondary = await tab();
  await until(() => secondary.evaluate('document.body?.innerText.includes("another tab")'), 'second tab protection');
  console.log('Manifest, installability and second tab protection passed');
  const widths = [320, 360, 375, 390, 393, 412, 430, 768, 1024];
  for (const pending of [false, true]) {
    if (pending) {
      await click('Quick Manual Log');
      await until(() => evaluate('!!document.querySelector("[data-testid=confirm-set-bar]")'), 'confirmation');
    }
    for (const width of widths) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
      await sleep(100);
      const issues = await evaluate('(' + inspectControls + ')(' + pending + ')');
      assert.deepEqual(issues, [], 'Width ' + width + ' ' + JSON.stringify(issues));
    }
    console.log(pending ? 'Save Set' : 'Train and navigation', widths);
  }
  const read = store => evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open('kineticforge_data_v1');
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction('${store}').objectStore('${store}').getAll();
      req.onsuccess = () => { db.close(); resolve(req.result); };
      req.onerror = () => reject(req.error);
    };
  })`);
  await until(async () => (await read('activeDrafts'))[0]?.pendingSetSnapshot, 'pending draft');
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.reload');
  await sleep(500);
  await until(() => evaluate('!!document.querySelector("[data-testid=interrupted-draft-banner]")'), 'offline recovery');
  await click('Resume Workout');
  await until(() => evaluate('!!document.querySelector("[data-testid=confirm-set-bar]")'), 'restored confirmation');
  await click('Save Set');
  await until(async () => (await read('workoutLogs')).length === 1, 'workout commit');
  assert.equal((await read('activeDrafts')).length, 0);
  assert.equal((await read('workoutSessions')).length, 1);
  await send('Page.reload');
  await sleep(500);
  await until(ready, 'offline reload');
  assert.equal((await read('workoutLogs')).length, 1);
  await click('Exercise Library');
  await until(()=>evaluate('document.querySelector("dialog[open]")?.innerText.includes("1347 results")'),'offline extended library');
  await evaluate(`const input = document.querySelector('dialog[open] input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'3/4 sit-up');
    input.dispatchEvent(new Event('input',{bubbles:true}));`);
  await until(()=>evaluate('document.querySelector("dialog[open]")?.innerText.includes("1 result")'),'search');
  await evaluate('document.querySelector("dialog[open] summary").click()');
  await click('Train this exercise');
  await until(()=>evaluate('document.querySelector("select[aria-label=\\"Select exercise\\"]")?.value==="ext_0001"'),'train imported exercise');
  await click('Quick Warm-Up');
  await until(()=>evaluate('!!document.querySelector("[data-testid=warmup-runner-card] svg[role=img]")'),'illustrated warmup');
  await click('Quick Cooldown Stretch');
  await until(()=>evaluate('!!document.querySelector("[data-testid=cooldown-runner-card] svg[role=img]")'),'illustrated cooldown');
  const firstStretch = await evaluate('document.querySelector("[data-testid=cooldown-runner-card] h3").textContent');
  await click('Finish Cooldown');
  await click('Quick Cooldown Stretch');
  await until(()=>evaluate('document.querySelector("[data-testid=cooldown-runner-card] h3")?.textContent'),'next cooldown');
  assert.notEqual(await evaluate('document.querySelector("[data-testid=cooldown-runner-card] h3").textContent'),firstStretch);
  await click('Finish Cooldown');
  await click('Plan');
  await until(()=>evaluate('document.querySelector("main > div.hidden") !== null'),'plan');
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Exercise Library' && b.getBoundingClientRect().height>0).click()`);
  await until(()=>evaluate('!!document.querySelector("dialog[open] summary")'),'plan library');
  await evaluate(`const dlg=document.querySelector('dialog[open]');
    dlg.querySelector('input[type=checkbox]').click();`);
  await until(()=>evaluate('!dlg.innerText.includes("1347 results")'),'equipment filtering');
  await evaluate(`dlg.querySelector('input[type=checkbox]').click();`);
  await until(()=>evaluate('dlg.innerText.includes("1347 results")'),'clear equipment filter');
  await evaluate(`[...dlg.querySelectorAll('summary')].find(e=>e.textContent.includes('3/4 sit-up')).click()`);
  await evaluate(`dlg.querySelector('details[open] button').click()`);
  await until(async()=> (await read('documents')).some(d=>d.key==='planConfig'&&JSON.stringify(d).includes('ext_0001')),'persist imported exercise in plan');
  console.log('Offline library search, equipment filtering, Plan, illustrated routines and rotation passed');
  assert.deepEqual(errors, []);
  console.log('Offline recovery, save and reload passed without browser errors');
} finally {
  if (primary) await primary.send('Browser.close').catch(() => {});
  else chrome.kill();
  await server.close();
  await sleep(800);
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
