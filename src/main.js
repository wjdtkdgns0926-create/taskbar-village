'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, Tray, nativeImage, screen, session, powerMonitor, ipcMain } = require('electron');
const { overlayBounds } = require('./geometry');
const { createInputSignal } = require('./input-signal');
const { createTownSave } = require('./town-save');
const { normalizeTown } = require('./town-state');
const config = require('./config');

let overlay, tray, capture;
let paused = true;
let hidden = false;
let locked = false;
let suspended = false;
let quitting = false;
let quitConfirmed = false;
let saveStore, latestTown, saveTimer, quitTimer;
let dirty = false, saveFailed = false;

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
  if (!flushSave()) dialog.showErrorBox('taskbar-village', '마을 상태를 저장하지 못했습니다. 이전 저장 파일은 가능한 한 보존했습니다.');
  quitConfirmed = true;
  app.quit();
}

ipcMain.on('village-state', (event, value) => { acceptTown(event, value); });
ipcMain.on('village-final-state', (event, value) => { if (quitting && acceptTown(event, value)) finishQuit(); });

function quitOnHookError() {
  quitting = true;
  flushSave();
  // Avoid logging native events or printing error details.
  dialog.showErrorBox('taskbar-village', '키 신호 감지를 시작하거나 중지하지 못했습니다. 안전을 위해 프로그램을 종료합니다.');
  app.exit(1);
}

function syncCapture() {
  if (!capture || quitting) return;
  try {
    if (paused || hidden || locked || suspended) {
      capture.stop();
      send('battle-pause');
    } else {
      capture.start();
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
  // A temporary geometric test icon, not a final art asset (BGRA pixels).
  const width = 16;
  const pixels = Buffer.alloc(width * width * 4);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const roof = y >= 2 && y <= 7 && Math.abs(x - 7.5) <= y - 1;
      const wall = y >= 7 && y <= 13 && x >= 3 && x <= 12;
      if (!roof && !wall) continue;
      const offset = (y * width + x) * 4;
      const color = roof ? [53, 130, 220, 255] : [80, 170, 125, 255];
      pixels.set(color, offset);
    }
  }
  return nativeImage.createFromBitmap(pixels, { width, height: width });
}

function updateTray() {
  if (!tray || quitting) return;
  tray.setToolTip(`taskbar-village · ${capture?.running ? '키 신호 감지 중' : '감지 중지'}${saveFailed ? ' · 저장 실패' : ''}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: capture?.running ? '키 신호 감지 중' : '키 신호 감지 중지', enabled: false },
    { type: 'separator' },
    { label: paused ? '다시 시작' : '잠시 멈추기', click: () => { paused = !paused; syncCapture(); } },
    { label: hidden ? '마을 표시' : '마을 숨기기', click: () => {
      hidden = !hidden;
      if (hidden) {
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
      if (response === 0) send('clear');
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
    title: 'taskbar-village · 마을에서 왕도까지',
    message: '다른 프로그램에서 키를 뗄 때, 무작위 글자 괴물이 나타납니다.',
    detail: '키를 뗐다는 신호만 사용합니다. 키 코드, 글자, 조합키 정보 및 입력 시각을 읽거나 기록하지 않습니다. 입력 데이터를 외부로 전송하지 않습니다. 트레이 메뉴에서 감지를 중지하거나 게임을 끝낼 수 있습니다. 네이티브 입력 감지 라이브러리는 동의한 뒤에만 시작합니다. 로그인 화면이나 중요한 입력을 할 때는 감지를 멈춰 주세요.',
    buttons: ['동의하고 시험 시작', '종료'],
    defaultId: 1, cancelId: 1, noLink: true
  });
  if (response !== 0) { app.quit(); return; }

  saveStore = createTownSave(app.getPath('userData'));
  latestTown = saveStore.load();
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
    dialog.showErrorBox('taskbar-village', '시험판을 시작하지 못했습니다. 설치 및 실행 환경을 확인해 주세요.');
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
