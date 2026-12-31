'use strict';

// Captures the existing game preview using its production Canvas renderer and
// simulation. The isolated browser profile never loads the installed game save
// or starts a global keyboard hook. No game sprites are composited or retouched.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'store-preparation', 'screenshots');
const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'glyph-store-capture-'));
const captures = [];
const shots = [
  { name: '01-spring-village', houses: 2, seed: 3023712, season: 0, part: 5, sky: 'clear', advance: 6 },
  { name: '02-summer-market', houses: 6, seed: 719831, season: 1, part: 46, sky: 'clear', advance: 7 },
  { name: '03-autumn-royal-capital', houses: 12, seed: 741825, season: 2, part: 42, sky: 'clear', advance: 6 },
  { name: '04-winter-snow', houses: 9, seed: 212333, season: 3, part: 4, sky: 'snow', advance: 12 },
  { name: '05-night-patrol', houses: 12, seed: 423856, season: 2, part: 22, sky: 'clear', advance: 8, night: true },
  { name: '06-glyph-invasion', houses: 12, seed: 741825, season: 0, part: 6, sky: 'clear', advance: 6, invasion: 'fall' },
  { name: '07-royal-defense', houses: 12, seed: 423856, season: 1, part: 5, sky: 'clear', advance: 3, invasion: 'battle' },
  { name: '08-ruins', houses: 3, seed: 3023712, season: 2, part: 5, sky: 'clear', advance: 3, invasion: 'ruin' },
  { name: '09-rebuilding', houses: 3, seed: 3023712, season: 2, part: 5, sky: 'clear', advance: 3, invasion: 'rebuild' },
];

function connect(url) {
  const ws = new WebSocket(url);
  let next = 0;
  const pending = new Map();
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const call = pending.get(message.id);
    if (!call) return;
    pending.delete(message.id);
    if (message.error) call.reject(new Error(JSON.stringify(message.error)));
    else call.resolve(message.result);
  });
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve({
      close: () => ws.close(),
      call(method, params = {}) {
        return new Promise((resolve, reject) => {
          const id = ++next;
          const timer = setTimeout(() => {
            pending.delete(id);
            reject(new Error('CDP timed out: ' + method));
          }, 15000);
          pending.set(id, {
            resolve: value => { clearTimeout(timer); resolve(value); },
            reject: error => { clearTimeout(timer); reject(error); }
          });
          ws.send(JSON.stringify({ id, method, params }));
        });
      }
    }), { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  // A loopback-only origin lets the renderer clean the tree atlas via Canvas.
  // Chromium treats file:// images as opaque origins and would skip that step.
  const sourceRoot = path.join(root, 'src');
  const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
    '.css':'text/css; charset=utf-8', '.png':'image/png' };
  const server = http.createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(sourceRoot, '.' + pathname);
      const type = types[path.extname(file)];
      if (!file.startsWith(sourceRoot + path.sep) || !type || !fs.statSync(file).isFile()) {
        res.writeHead(404).end(); return;
      }
      res.writeHead(200, { 'Content-Type':type, 'Cache-Control':'no-store' });
      fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const preview = `http://127.0.0.1:${server.address().port}/renderer/preview.html`;
  const child = spawn(edge, [
    '--headless=new', '--disable-gpu', '--disable-background-networking',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-extensions',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank'
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let browserError = '';
  child.stderr.on('data', chunk => { browserError = (browserError + chunk).slice(-3000); });
  let client;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) {
      if (child.exitCode !== null) throw new Error(browserError || 'Browser exited.');
      await delay(100);
    }
    const port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
    console.log('Local browser ready.');
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const tab = tabs.find(t => t.type === 'page' && t.url === 'about:blank');
    if (!tab) throw new Error('No isolated browser page.');
    client = await connect(tab.webSocketDebuggerUrl);
    console.log('Connected to isolated browser.');
    const call = client.call;
    await call('Page.enable');
    await call('Runtime.enable');
    await call('Network.enable');
    await call('Network.setBlockedURLs', { urls: ['https://*'] });
    // Equivalent to a 1920 by 1080 screen at 200% desktop scaling.
    await call('Emulation.setDeviceMetricsOverride', {
      width: 960, height: 540, deviceScaleFactor: 2, mobile: false,
      screenWidth: 960, screenHeight: 540
    });
    console.log('Capture viewport ready.');
    const evaluate = async expression => {
      const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (response.exceptionDetails)
        throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
      return response.result.value;
    };
    async function loadPreview() {
      await call('Page.navigate', { url: preview });
      for (let i = 0; i < 100; i++) {
        try {
          if (await evaluate(`typeof draw === 'function' && typeof battle !== 'undefined' &&
              [atlas,natureAtlas,childAtlas,lifeAtlas,workAtlas].every(a=>a?.complete&&a.naturalWidth>0) &&
              natureTexture!==natureAtlas`)) return;
        } catch {}
        await delay(100);
      }
      throw new Error('Existing renderer or sprite atlases did not load.');
    }
    async function capture(shot) {
      await loadPreview();
      const state = await evaluate(`(() => {
        const s=${JSON.stringify(shot)};
        // Remove preview buttons from the capture; keep the unchanged game Canvas.
        document.querySelector('nav').hidden=true;
        document.documentElement.style.cssText='width:100%;height:100%;background:'+(
          s.night?'linear-gradient(150deg,#3a4b59,#263640)':'linear-gradient(155deg,#e9e8e0,#d5d9d3)'
        );
        document.body.style.cssText='margin:0;width:100%;height:100%;overflow:hidden;background:transparent;';
        canvas.style.cssText='position:absolute;bottom:0;left:0;width:100%;height:300px;background:transparent;border:none;display:block;';
        layoutSeed=s.seed;
        showTown(s.houses,0,s.invasion==='ruin'||s.invasion==='rebuild'?0.001:300+20*s.houses);
        demo.pause();
        previewLanguage('ko');
        life.preview(s.season,s.part,s.sky);
        draw();
        function tick(seconds){
          for(let i=0;i<Math.round(seconds*30);i++){
            const dt=1/30;
            battle.step(dt);
            scenery.sync(battle.town.layoutSeed,width);
            life.advance(dt,width,battle);
            scenery.advance(dt,battle,life.state().night);
          }
        }
        if(s.invasion==='ruin'||s.invasion==='rebuild'){
          for(let i=0;i<32;i++)battle.spawn();
          for(let i=0;i<600&&battle.phase==='alive';i++)tick(.1);
          if(battle.phase!=='ruin')throw new Error('Ruin state not reached');
          if(s.invasion==='rebuild'){
            for(let i=0;i<100&&battle.phase!=='rebuilding';i++)tick(.1);
            if(battle.phase!=='rebuilding')throw new Error('Rebuilding state not reached');
            tick(2.6);
          }
        }else{
          tick(s.advance);
          if(s.invasion==='fall'){
            for(const c of '가나다라마바사ABCDEF'){battle.spawn(c);tick(.10);}
            tick(.25);
          }else if(s.invasion==='battle'){
            for(let i=0;i<20;i++){battle.spawn();tick(.06);}
            tick(2.8);
          }
        }
        // Retain the simulated weather effects and the intended capture time.
        life.preview(s.season,s.part,s.sky);
        draw();
        return {houses:battle.town.houses,phase:battle.phase,monsters:battle.monsters.length,
          residents:battle.residents.length,season:life.state().season,weather:life.state().weather,
          night:life.state().night,canvas:[canvas.width,canvas.height],work:battle.sites.map(x=>x.work).filter(Boolean)};
      })()`);
      const screenshot = await call('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
      const filename = shot.name + '.png';
      fs.writeFileSync(path.join(output, filename), Buffer.from(screenshot.data, 'base64'));
      captures.push({ file: filename, ...state });
      console.log(filename, JSON.stringify(state));
    }
    for (const shot of shots) await capture(shot);
    // A separate, neutral demonstration of the actual Canvas opacity feature.
    // The text document is synthetic and contains no actual user information.
    await loadPreview();
    const state = await evaluate(`(() => {
      document.querySelector('nav').hidden=true;
      document.documentElement.style.cssText='width:100%;height:100%;background:#e3e7ea;';
      document.body.style.cssText='margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color:#334155;text-align:left;';
      const documentPage=document.createElement('article');
      documentPage.style.cssText='box-sizing:border-box;position:absolute;left:6%;top:6%;width:88%;height:90%;padding:38px 50px;background:#fcfcfa;border:1px solid #c9ced1;box-shadow:0 8px 20px #00000015;font:13px/1.8 system-ui;color:#3f4448;';
      documentPage.innerHTML='<h2 style="margin:0;color:#28313c;font-size:22px">Daily notes</h2><p style="color:#58636e">Project planning &middot; A quiet afternoon</p><hr style="border:0;border-top:1px solid #d9dfe1"><h3>To do</h3><p>Review the outline and organize reference material.</p><p>Write a few ideas, then take a short break.</p><p>Make progress one step at a time.</p><h3>Next steps</h3><p style="margin-top:25px">Continue writing while the village grows.</p><p style="margin-top:36px">Keep working and let the little world carry on.</p>';
      document.body.insertBefore(documentPage,canvas);
      canvas.style.cssText='position:absolute;bottom:0;left:0;width:100%;height:300px;background:transparent;border:none;display:block;opacity:0.48;';
      layoutSeed=741825;
      showTown(9);demo.pause();life.preview(1,4,'clear');
      for(let i=0;i<150;i++){battle.step(1/30);scenery.sync(battle.town.layoutSeed,width);life.advance(1/30,width,battle);scenery.advance(1/30,battle,life.state().night);}
      for(const c of 'WORK')battle.spawn(c);
      for(let i=0;i<28;i++){battle.step(1/30);life.advance(1/30,width,battle);scenery.advance(1/30,battle,life.state().night);}
      draw();
      return {houses:battle.town.houses,monsters:battle.monsters.length,opacity:canvas.style.opacity};
    })()`);
    await delay(250);
    const screenshot = await call('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    fs.writeFileSync(path.join(output, '10-workspace-opacity-example.png'), Buffer.from(screenshot.data, 'base64'));
    captures.push({file:'10-workspace-opacity-example.png', ...state, supplementary:true});
    console.log('10-workspace-opacity-example.png', JSON.stringify(state));
    fs.writeFileSync(path.join(output, 'capture-manifest.json'), JSON.stringify(captures, null, 2)+'\n');
  } finally {
    client?.close();
    child.kill();
    server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
