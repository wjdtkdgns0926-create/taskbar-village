'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, Tray, nativeImage, screen, session, powerMonitor, ipcMain } = require('electron');
const { overlayBounds, infoBounds } = require('./geometry');
const { createInputSignal } = require('./input-signal');
const { createTownSave } = require('./town-save');
const { normalizeTown } = require('./town-state');
const config = require('./config');

let overlay, tray, capture, practice, info;
let paused = true;
let hidden = false;
let locked = false;
let suspended = false;
let quitting = false;
let quitConfirmed = false;
let saveStore, latestTown, saveTimer, quitTimer;
let dirty = false, saveFailed = false;

// Keep the storage identity stable so a display name change preserves saves.
const gameTitle = '타건의 난';
app.setName('taskbar-village');
app.commandLine.appendSwitch('disable-background-networking');

function send(channel, ...args) {
  if (overlay && !overlay.isDestroyed() && !overlay.webContents.isDestroyed()) {
    // In particular, 'spawn' carries no arguments.
    overlay.webContents.send(channel, ...args);
  }
}

function flushSave() {
  if (!saveStore || !latestTown || !dirty) return !saveFailed;
  const success = saveStore.write(latestTown);
  if (success) dirty = false;
  const changed = saveFailed !== !success;
  saveFailed = !success;
  if (changed) updateTray();
  return success;
}

function acceptTown(event, value) {
  if (!overlay || overlay.isDestroyed() || event.sender !== overlay.webContents || !event.senderFrame) return false;
  const mainFrame = overlay.webContents.mainFrame;
  if (event.senderFrame.routingId !== mainFrame.routingId || event.senderFrame.processId !== mainFrame.processId) return false;
  const next = normalizeTown(config, value);
  if (!next) return false;
  if (JSON.stringify(next) !== JSON.stringify(latestTown)) { latestTown = next; dirty = true; }
  return true;
}

function finishQuit() {
  if (quitConfirmed) return;
  clearTimeout(quitTimer); clearInterval(saveTimer);
  if (!flushSave()) dialog.showErrorBox(gameTitle, '마을 상태를 저장하지 못했습니다. 이전 저장 파일은 가능한 한 보존했습니다.');
  quitConfirmed = true;
  app.quit();
}

ipcMain.on('village-state', (event, value) => { acceptTown(event, value); });
ipcMain.on('village-final-state', (event, value) => { if (quitting && acceptTown(event, value)) finishQuit(); });

function quitOnHookError() {
  quitting = true;
  flushSave();
  // Avoid logging native events or printing error details.
  dialog.showErrorBox(gameTitle, '키 신호 감지를 시작하거나 중지하지 못했습니다. 안전을 위해 프로그램을 종료합니다.');
  app.exit(1);
}

function syncCapture() {
  if (!capture || quitting) return;
  try {
    if (paused || hidden || locked || suspended) {
      capture.stop();
      send('battle-pause');
    } else {
      if (practice) capture.stop();
      else capture.start();
      send('battle-resume');
    }
  } catch {
    quitOnHookError();
  }
  updateTray();
}

function refreshPosition() {
  if (overlay && !overlay.isDestroyed()) {
    overlay.setBounds(overlayBounds(screen.getPrimaryDisplay()));
  }
}

function makeTrayIcon() {
  // Curved tile eaves over a goblin keycap. Keep the eyes legible at 16 DIP.
  const rows = [
    '.......gg.......',
    '......grrg......',
    '....gggggggg....',
    '...gkttttttkg...',
    'g.gkththhthtkg.g',
    'ggttttttttttttgg',
    '.kggggggggggggk.',
    '..rkkkkkkkkkkr..',
    '..rkokkkkkkokr..',
    '..rkowgkkgwokr..',
    '..rkkooggookkr..',
    '..rkkkkkkkkkkr..',
    '..rkkggggggkkr..',
    '..gkkkkkkkkkkg..',
    '...grrrrrrrrg...',
    '....gggggggg....'
  ];
  const colors = {g:0xffd07b,r:0xc44b32,k:0x182331,t:0x286467,h:0x75bbad,o:0xff8425,w:0xfff5be};
  const pixels = Buffer.alloc(16*16*4);
  rows.forEach((row,y)=>[...row].forEach((key,x)=>{
    if(key!=='.') pixels.writeUInt32LE(0xff000000+colors[key],4*(y*16+x));
  }));
  return nativeImage.createFromBitmap(pixels, {width:16,height:16});
}

function openPractice() {
  if (practice) { practice.show(); practice.focus(); return; }
  practice = new BrowserWindow({
    width: 450, height: 240, autoHideMenuBar: true, show: false,
    webPreferences: { sandbox:true, contextIsolation:true, nodeIntegration:false, spellcheck:false,
      preload:path.join(__dirname,'practice-preload.js') }
  });
  const win=practice;
  syncCapture();
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('closed',()=>{ practice=null; syncCapture(); });
  win.loadFile(path.join(__dirname,'renderer','practice.html')).then(()=>{
    if (!win.isDestroyed()) win.show();
  }).catch(()=>{ if(!win.isDestroyed()) win.destroy(); });
}
ipcMain.on('practice-input',(event,letter)=>{
  if (!practice?.isFocused() || event.sender!==practice.webContents ||
      paused || locked || hidden || suspended || quitting) return;
  if (typeof letter==='string' && /^[^\s\p{C}]$/u.test(letter)) send('practice-letter',letter);
});

function openInfo() {
  if(info || hidden || quitting) return;
  const win=new BrowserWindow({
    width:324,height:64,show:false,frame:false,transparent:true,hasShadow:false,
    alwaysOnTop:true,skipTaskbar:true,resizable:false,movable:true,
    minimizable:false,maximizable:false,fullscreenable:false,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
      preload:path.join(__dirname,'info-preload.js')}
  });
  info=win;
  updateTray();
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('closed',()=>{
    if(info!==win) return;
    info=null;
    send('info-toggle',false);
    updateTray();
  });
  win.loadFile(path.join(__dirname,'renderer','info.html')).then(()=>{
    if(info===win) send('info-toggle',true);
  }).catch(()=>{ if(!win.isDestroyed()) win.destroy(); });
}

ipcMain.on('info-state',(event,data)=>{
  if(!info || hidden || quitting || event.sender!==overlay?.webContents ||
      !Number.isFinite(data?.x) || !Number.isFinite(data.y) ||
      typeof data.text!=='string' || typeof data.resources!=='string') return;
  info.webContents.send('info-content',data.text,data.resources);
  // Only the first update positions the window. Later updates respect native dragging.
  if(!info.isVisible()){
    info.setBounds(infoBounds(overlay.getBounds(),screen.getPrimaryDisplay().workArea,data));
    info.showInactive();
  }
});

function updateTray() {
  if (!tray || quitting) return;
  const status = capture?.running ? '키 신호 감지 중' : practice && !paused && !hidden ? '직접 입력 모드' : '감지 중지';
  tray.setToolTip(`${gameTitle} · ${status}${saveFailed ? ' · 저장 실패' : ''}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: gameTitle+' · '+status, enabled: false },
    { type: 'separator' },
    { label:'마을 정보창',type:'checkbox',checked:!!info,enabled:!hidden,
      click:()=>{ if(info) info.destroy(); else openInfo(); } },
    { label: practice ? '직접 입력창 보기' : '직접 입력 모드', click: openPractice, enabled: !hidden && !paused },
    { label: paused ? '다시 시작' : '잠시 멈추기', click: () => { paused = !paused; syncCapture(); } },
    { label: hidden ? '마을 표시' : '마을 숨기기', click: () => {
      hidden = !hidden;
      if (hidden) {
        info?.destroy();
        syncCapture();
        overlay.hide();
      } else {
        refreshPosition();
        overlay.showInactive();
        syncCapture();
      }
    } },
    { label: '마을 처음부터', click: async () => {
      const wasPaused = paused;
      paused = true; syncCapture();
      const { response } = await dialog.showMessageBox({ type: 'warning', title: '마을 초기화',
        message: '현재 마을, 재료, 멸망 횟수를 모두 초기화할까요?', buttons: ['초기화', '취소'], defaultId: 1, cancelId: 1, noLink: true });
      if (quitting) return;
      if (response === 0) {
        latestTown = { houses: 0, materials: 0, health: config.villageBaseHealth, deaths: 0, layoutSeed: Math.floor(Math.random() * 2 ** 32) };
        dirty = true;
        flushSave();
        info?.destroy();
        send('village-restore', latestTown);
      }
      paused = wasPaused; syncCapture();
    } },
    { type: 'separator' },
    { label: '끝내기', click: () => app.quit() }
  ]));
}

async function start() {
  // Deny external web requests and navigation. Local HTML/JS/CSS only.
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['<all_urls>'] },
    (details, callback) => callback({ cancel: !details.url.startsWith('file:') })
  );
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: gameTitle+' · 마을에서 왕도까지',
    message: '다른 앱에서는 무작위 글자를 표시합니다. 트레이의 직접 입력 모드에서는 전용 창에 적은 글자가 괴물에 표시됩니다.',
    detail: '키를 뗐다는 신호만 사용합니다. 키 코드, 글자, 조합키 정보 및 입력 시각을 읽거나 기록하지 않습니다. 입력 데이터를 외부로 전송하지 않습니다. 트레이 메뉴에서 감지를 중지하거나 게임을 끝낼 수 있습니다. 네이티브 입력 감지 라이브러리는 동의한 뒤에만 시작합니다. 로그인 화면이나 중요한 입력을 할 때는 감지를 멈춰 주세요.',
    buttons: ['동의하고 시험 시작', '종료'],
    defaultId: 1, cancelId: 1, noLink: true
  });
  if (response !== 0) { app.quit(); return; }

  saveStore = createTownSave(app.getPath('userData'));
  latestTown = saveStore.load();
  latestTown.layoutSeed ??= Math.floor(Math.random() * 2 ** 32);
  dirty = true;
  saveTimer = setInterval(flushSave, config.saveIntervalMs);

  // The native module is loaded only after explicit consent.
  const { uIOhook } = require('uiohook-napi');
  capture = createInputSignal(uIOhook, () => send('spawn'));

  overlay = new BrowserWindow({
    ...overlayBounds(screen.getPrimaryDisplay()),
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
      spellcheck: false,
      backgroundThrottling: true
    }
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  overlay.webContents.on('will-navigate', (event) => event.preventDefault());
  overlay.webContents.on('render-process-gone', () => app.quit());
  overlay.on('closed', () => { overlay = null; app.quit(); });

  await overlay.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  send('village-restore', latestTown);
  tray = new Tray(makeTrayIcon());
  screen.on('display-metrics-changed', refreshPosition);
  screen.on('display-added', refreshPosition);
  screen.on('display-removed', refreshPosition);
  powerMonitor.on('lock-screen', () => { locked = true; syncCapture(); });
  powerMonitor.on('unlock-screen', () => { locked = false; syncCapture(); });
  powerMonitor.on('suspend', () => { suspended = true; syncCapture(); });
  powerMonitor.on('resume', () => { suspended = false; syncCapture(); });

  overlay.showInactive();
  paused = false;
  syncCapture();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(start).catch(() => {
    dialog.showErrorBox(gameTitle, '시험판을 시작하지 못했습니다. 설치 및 실행 환경을 확인해 주세요.');
    app.quit();
  });
}
app.on('before-quit', (event) => {
  if (quitConfirmed) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  try { capture?.stop(); } catch { finishQuit(); return; }
  if (!overlay || overlay.isDestroyed() || overlay.webContents.isDestroyed() || overlay.webContents.isCrashed()) { finishQuit(); return; }
  send('battle-pause');
  send('village-save-request');
  quitTimer = setTimeout(finishQuit, 1500);
});
app.on('window-all-closed', () => app.quit());
