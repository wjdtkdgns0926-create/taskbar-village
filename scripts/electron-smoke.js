'use strict';

// This diagnostic never loads the global input hook. It drives only the same
// empty IPC signals that the normal app delivers to the isolated renderer.
const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');

const resultPath = process.argv[2];
const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'taskbar-village-smoke-'));
app.setPath('userData', tempProfile);
app.commandLine.appendSwitch('disable-background-networking');

async function run() {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] },
    (details, callback) => callback({ cancel: !details.url.startsWith('file:') }));
  const window = new BrowserWindow({ width: 640, height: 300, show: false, frame: false, transparent: true,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true,
      nodeIntegration: false, sandbox: true, autoplayPolicy:'no-user-gesture-required', preload: path.join(__dirname, '../src/preload.js') } });
  const wc = window.webContents;
  wc.setAudioMuted(true);
  await window.loadFile(path.join(__dirname, '../src/renderer/index.html'));
  const state = () => wc.executeJavaScript(`({ residents: battle.residents.length, monsters: battle.monsters.length,
    corpses: battle.corpses.length, materials: battle.town.materials, houses: battle.town.houses, fall: battle.monsters[0]?.fall ?? null, active,
    nodeExposed: typeof require !== 'undefined', floorAlpha: ctx.getImageData(0, canvas.height - 1, 1, 1).data[3] })`);
  let current = await state();
  assert.equal(current.residents, 3);
  assert.equal(current.nodeExposed, false);
  assert.ok(current.floorAlpha > 0);
  wc.send('battle-resume');
  wc.send('spawn');
  await delay(220);
  wc.send('battle-pause');
  await delay(100);
  current = await state();
  assert.equal(current.monsters, 1);
  assert.equal(current.active, false);
  const frozenFall = current.fall;
  wc.send('spawn');
  await delay(150);
  current = await state();
  assert.equal(current.monsters, 1);
  assert.equal(current.fall, frozenFall);
  wc.send('battle-resume');
  for (let i = 0; i < 50; i++) {
    await delay(180);
    current = await state();
    if (current.materials === 1) break;
  }
  assert.equal(current.monsters, 0);
  assert.equal(current.materials, 1);
  wc.send('village-restore', { houses: 3, materials: 23, health: 360, deaths: 2 });
  await delay(100);
  current = await state();
  assert.equal(current.houses, 3);
  assert.equal(current.residents, 6);
  const finalState = new Promise((resolve) => ipcMain.once('village-final-state', (_event, value) => resolve(value)));
  wc.send('village-save-request');
  const saved = await finalState;
  assert.equal(saved.sites.length,5);
  assert.equal(saved.materials,23);
  assert.equal(saved.deaths,2);
  wc.send('clear');
  await delay(100);
  current = await state();
  assert.equal(current.residents, 3);
  assert.equal(current.corpses, 0);
  const musicState=()=>wc.executeJavaScript('bgmPlayer.state()');
  const musicWorld=(track,enabled,volume,sound=false)=>wc.send('world-options',{realtime:false,bgmEnabled:enabled,bgmTrack:track,bgmVolume:volume,sound});
  wc.send('battle-resume');
  musicWorld('village',true,25);
  for(let i=0;i<25;i++){await delay(100);if((await musicState()).position>.1)break;}
  let music=await musicState();assert.equal(music.track,'village');assert.equal(music.loop,true);assert.ok(music.ready>=2);assert.ok(music.position>.1);assert.equal(music.paused,false);
  musicWorld('seasons',true,50,true);
  for(let i=0;i<25;i++){await delay(100);if((await musicState()).position>.1)break;}
  music=await musicState();assert.equal(music.track,'seasons');assert.equal(music.loop,true);assert.ok(music.position>.1);assert.equal(music.paused,false);assert.equal(music.volume,.325);
  wc.send('battle-pause');await delay(150);assert.equal((await musicState()).paused,true);
  wc.send('battle-resume');await delay(150);assert.equal((await musicState()).paused,false);
  musicWorld('seasons',false,50,true);await delay(150);assert.equal((await musicState()).paused,true);
  window.destroy();
  return 'PASS: real isolated Electron renderer, Canvas floor, spawn, pause/resume, combat, material collection, town restore/final save reset, both BGM tracks, loop, independent SFX/music, pause/resume, and track selection (no global input hook loaded).';
}

function finish(message, status) {
  if (resultPath) fs.writeFileSync(resultPath, message, 'utf8');
  app.exit(status);
}
app.whenReady().then(run).then((result) => finish(result, 0), (error) => finish(`FAIL: ${error.message}`, 1));
setTimeout(() => finish('FAIL: timeout', 1), 24000).unref();
