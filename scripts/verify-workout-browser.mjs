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
  ['--headless=new', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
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
      // MediaPipe sends this startup notice through the WASM stderr stream.
      const entry=msg.params.entry;
      if (!(entry?.source==='worker' && entry.text==='INFO: Created TensorFlow Lite XNNPACK delegate for CPU.')) {
        errors.push(event.data.slice(0, 400));
      }
    }
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  };
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('CDP timeout ' + method)), 30000);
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
  const labels = pending ? ['Save Set'] : ['Select exercise', 'Enter Focus Mode', 'Start Camera', 'Guide speed', 'Pause guide',
    'Enable Voice Commands', 'Start Set', 'Train', 'Plan', 'Meals', 'Zepp', 'Progress'];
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
  await secondary.send('Page.close').catch(() => {});
  console.log('Manifest, installability and second tab protection passed');
  const widths = [320, 360, 375, 390, 393, 412, 430, 768, 1024];
  await send('Page.bringToFront');
  await click('3D Coach');
  await until(()=>evaluate('!!document.querySelector("[data-testid=anatomy-video]")'), '3D coach video');
  await click('Angles / stick guide');
  const guide = 'button[aria-label="Motion demonstration"] svg';
  await until(()=>evaluate(`!!document.querySelector('${guide}')`),'motion player');
  const frame = () => evaluate(`document.querySelector('${guide}').outerHTML`);
  await click('Pause guide');
  const still = await frame();
  await sleep(240);
  assert.equal(await frame(),still);
  await click('Play guide');
  await until(async()=>await frame()!==still,'guide playback');
  await click('Pause guide');
  await click('Start Camera');
  const inset = 'button[aria-label="Expand guide"]';
  await until(()=>evaluate(`!!document.querySelector('${inset}')`),'simulated camera');
  assert.ok(await evaluate('document.body.innerText.includes("Play guide")'));
  await click('Play guide');
  await until(()=>evaluate('document.body.innerText.includes("AI: ready")'),'Pose AI model');
  await sleep(1200);
  await send('Performance.enable');
  async function sample(){
    const cpu=async()=>(await send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value;
    const before=await cpu(), start=performance.now();
    const fps=await evaluate(`new Promise(resolve=>{
      const el=document.querySelector('${inset} svg');
      let frames=0;
      const observer=new MutationObserver(()=>frames++);
      observer.observe(el,{attributes:true,subtree:true});
      const begin=performance.now();
      setTimeout(()=>{observer.disconnect();resolve(frames*1000/(performance.now()-begin))},2000);
    })`);
    console.log('Guide updates/s',fps.toFixed(1),'Chrome main-thread busy %',((await cpu()-before)*100000/(performance.now()-start)).toFixed(1));
    return fps;
  }
  assert.ok(await sample()>0);
  await click('Pause guide');
  await sleep(100);
  assert.equal(await sample(),0);
  for(const width of widths){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
    await sleep(80);
    assert.ok(await evaluate(`(()=>{
      const el=document.querySelector('${inset}');
      const box=el.getBoundingClientRect(), parent=el.parentElement.getBoundingClientRect();
      return box.width>=44 && box.width<=parent.width*.26 && parent.right-box.right<14 &&
        box.top-parent.top<14 && document.documentElement.scrollWidth<=innerWidth;
    })()`),'camera inset at '+width);
  }
  await evaluate(`document.querySelector('${inset}').click()`);
  await until(()=>evaluate(`!!document.querySelector('button[aria-label="Minimize guide"]')`),'expand');
  const expanded='button[aria-label="Minimize guide"]';
  const center=()=>evaluate(`(()=>{
    const el=document.querySelector('${expanded}');
    el.scrollIntoView({block:'center',behavior:'instant'});
    const b=el.getBoundingClientRect();
    return {x:b.x+b.width/2,y:b.y+b.height/2};
  })()`);
  const mouse=(type,point)=>send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
  const start=await center();
  await mouse('mousePressed',start);
  await mouse('mouseMoved',{x:4,y:start.y});
  await mouse('mouseReleased',{x:4,y:start.y});
  await sleep(350);
  const moved=await center();
  assert.ok(moved.x<start.x,'drag guide to left corner');
  for(let i=0;i<2;i++){
    await mouse('mousePressed',moved);
    await mouse('mouseReleased',moved);
  }
  await until(()=>evaluate(`!!document.querySelector('button[aria-label="Show guide"]')`),'double tap to hide');
  await click('Show guide');
  await click('Hide guide');
  await click('Show guide');
  await click('Stop Cam');
  await until(()=>evaluate(`!!document.querySelector('${guide}')`),'return to guide');
  await click('Play guide');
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
    open.onerror = () => reject(open.error ?? new Error('IDB open failed'));
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction('${store}').objectStore('${store}').getAll();
      req.onsuccess = () => { db.close(); resolve(req.result); };
      req.onerror = () => reject(req.error);
    };
  })`);
  await until(async () => (await read('activeDrafts'))[0]?.pendingSetSnapshot, 'pending draft');
  await until(() => evaluate(`caches.open('kineticforge-voice-brian-v1').then(c => c.keys().then(ks => ks.some(k => k.url.includes('test_welcome.mp3')) && ks.some(k => k.url.includes('timer_rest_begins.mp3')) && ks.some(k => k.url.includes('manifest.json'))))`), 'voice SW cache warm-up');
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
  await until(()=>evaluate('document.querySelector("dialog[open]")?.innerText.includes("1362 results")'),'offline extended library');
  assert.ok(await evaluate('document.querySelectorAll("dialog[open] [data-muscle-map]").length>10'));
  await evaluate(`const input = document.querySelector('dialog[open] input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'3/4 sit-up');
    input.dispatchEvent(new Event('input',{bubbles:true}));`);
  await until(()=>evaluate('document.querySelector("dialog[open]")?.innerText.includes("1 result")'),'search');
  await evaluate('document.querySelector("dialog[open] summary").click()');
  await click('Train this exercise');
  await until(()=>evaluate('document.querySelector("select[aria-label=\\"Select exercise\\"]")?.value==="ext_0001"'),'train imported exercise');
  await click('Quick Warm-Up');
  await until(()=>evaluate('!!document.querySelector("[data-testid=warmup-runner-card] svg[role=img], [data-testid=warmup-runner-card] [role=img], [data-testid=warmup-runner-card] video")'),'illustrated warmup');
  await click('Track with camera');
  const routineCanvas = kind => evaluate(`!!document.querySelector('[data-testid="${kind}-runner-card"] canvas')`);
  await until(()=>routineCanvas('warmup'),'warm-up camera');
  await evaluate(`window.routineStream=document.querySelector('[data-testid=tracking-camera-video]').srcObject;
    document.querySelector('[data-testid=warmup-runner-card] button[aria-label^="Jump to step 2"]').click()`);
  assert.ok(await routineCanvas('warmup'));
  await click('Quick Cooldown Stretch');
  await until(()=>evaluate('!!document.querySelector("[data-testid=cooldown-runner-card] svg[role=img], [data-testid=cooldown-runner-card] [role=img], [data-testid=cooldown-runner-card] video")'),'illustrated cooldown');
  const firstStretch = await evaluate('document.querySelector("[data-testid=cooldown-runner-card] h3").textContent');
  await until(()=>routineCanvas('cooldown'),'cooldown camera');
  assert.ok(await evaluate("document.querySelector('[data-testid=tracking-camera-video]').srcObject === window.routineStream"));
  await click('Finish Cooldown');
  await until(()=>evaluate("window.routineStream.getVideoTracks().every(t=>t.readyState==='ended')"),'release routine camera');
  await click('Quick Cooldown Stretch');
  await until(()=>evaluate('document.querySelector("[data-testid=cooldown-runner-card] h3")?.textContent'),'next cooldown');
  assert.notEqual(await evaluate('document.querySelector("[data-testid=cooldown-runner-card] h3").textContent'),firstStretch);
  await click('Finish Cooldown');
  await click('Progress');
  await until(()=>evaluate('!!document.querySelector("[data-testid=sessions-panel]")'),'progress sessions');
  await until(()=>evaluate('!!document.querySelector("[data-testid=workout-summary-card]")'),'workout summary card');
  await until(()=>evaluate('!!document.querySelector("[data-testid=progress-charts]")'),'progress charts');
  await evaluate('document.querySelector("[data-testid=progress-tab-muscles]").click()');
  await until(()=>evaluate('!!document.querySelector("[data-testid=muscle-heatmap]")'),'muscle heatmap');
  await until(()=>evaluate('!!document.querySelector("[data-testid=selected-muscle-detail]")'),'selected muscle detail');
  await evaluate('document.querySelector("[data-testid=progress-tab-progression]").click()');
  await until(()=>evaluate('!!document.querySelector("[data-testid=progression-panel]")'),'progression panel');
  assert.ok(await evaluate('document.querySelector("[data-testid=progression-level-heading]")?.innerText.includes("Level")'));
  assert.ok(await evaluate('document.querySelector("[data-testid=progression-total-xp]")?.innerText.includes("XP")'));
  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
  await sleep(100);
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'tablet landscape fit');
  await evaluate('document.querySelector("button[aria-label=\\"Open Settings and Backup\\"]").click()');
  await until(()=>evaluate('!!document.querySelector("[data-testid=cloud-sync-settings-section]")'),'cloud sync settings');
  assert.ok(await evaluate('!!document.querySelector("[data-testid=device-compatibility-section]")'));
  assert.ok(await evaluate('document.querySelector("[data-testid=voice-coach-settings-section]")?.innerText.includes("Brian Neural")'), 'brian neural voice settings');
  const offlineAudioBytes = await evaluate(`fetch('/audio/voice/brian/manifest.json').then(r => r.json()).then(m => fetch('/audio/voice/brian/' + m.clips.test_welcome.file + '?v=' + m.clips.test_welcome.hash)).then(r => r.ok ? r.arrayBuffer().then(b => b.byteLength) : 0)`);
  assert.ok(offlineAudioBytes >= 512, 'offline SW-cached Brian MP3 bytes: ' + offlineAudioBytes);
  await click('Test Voice');
  await until(()=>evaluate('!!document.querySelector("[data-testid=voice-test-note]")'),'voice test note');
  await evaluate('document.querySelector("button[aria-label=\\"Close Settings\\"]").click()');
  await click('Train');
  await until(()=>evaluate('!!document.querySelector("select[aria-label=\\"Select exercise\\"]")'),'return to train');
  await click('Plan');
  await until(()=>evaluate('document.querySelector("main > div.hidden") !== null'),'plan');
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Exercise Library' && b.getBoundingClientRect().height>0).click()`);
  await until(()=>evaluate('!!document.querySelector("dialog[open] summary")'),'plan library');
  await evaluate(`const dlg=document.querySelector('dialog[open]');
    dlg.querySelector('input[type=checkbox]').click();`);
  await until(()=>evaluate('!dlg.innerText.includes("1362 results")'),'equipment filtering');
  await evaluate(`dlg.querySelector('input[type=checkbox]').click();`);
  await until(()=>evaluate('dlg.innerText.includes("1362 results")'),'clear equipment filter');
  await evaluate(`const s = dlg.querySelector('input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'3/4 sit-up');
    s.dispatchEvent(new Event('input',{bubbles:true}));`);
  await until(()=>evaluate('dlg.innerText.includes("1 result")'),'plan search');
  await evaluate(`dlg.querySelector('summary').click()`);
  await evaluate(`dlg.querySelector('details[open] button').click()`);
  await until(async()=> (await read('documents')).some(d=>d.key==='planConfig'&&JSON.stringify(d).includes('ext_0001')),'persist imported exercise in plan');
  console.log('Offline library search, equipment filtering, Plan, illustrated routines and rotation passed');
  assert.deepEqual(errors, []);
  console.log('Offline recovery, save and reload passed without browser errors');
} finally {
  if (primary) await primary.send('Browser.close').catch(() => {});
  else chrome.kill();
  await server.close();
  await sleep(1000);
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }).catch(() => {});
}
