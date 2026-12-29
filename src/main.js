'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, Tray, nativeImage, screen, session, powerMonitor, ipcMain } = require('electron');
const { overlayBounds, infoBounds } = require('./geometry');
const { createTownSave } = require('./town-save');
const { normalizeTown } = require('./town-state');
const config = require('./config');
const i18n=require('./i18n');
const {createLanguageSettings}=require('./language-settings');
const {createStartupSettings,createConsentSettings}=require('./startup-settings');
const {releaseChannel}=require('./release-channel');
const {createRawInputSignal}=require('./raw-input-signal');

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
let language='ko', languageSettings;
let startupSettings;
const t=key=>i18n.t(language,key);
function changeLanguage(code){
  language=i18n.normalize(code);
  const saved=languageSettings.save(language);
  for(const win of [overlay,practice,info]){
    if(win && !win.isDestroyed()) win.webContents.send('language-change',language);
  }
  updateTray();
  if(!saved) dialog.showErrorBox(t('title'),t('saveFailed'));
}
app.setName('taskbar-village');
app.setAppUserModelId('GlyphInvasion');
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
  if (!flushSave()) dialog.showErrorBox(t('title'), t('saveError'));
  quitConfirmed = true;
  app.quit();
}

ipcMain.on('village-state', (event, value) => { acceptTown(event, value); });
ipcMain.on('village-final-state', (event, value) => { if (quitting && acceptTown(event, value)) finishQuit(); });

function quitOnHookError() {
  quitting = true;
  flushSave();
  // Avoid logging native events or printing error details.
  dialog.showErrorBox(t('title'), t('hookError'));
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
  win.loadFile(path.join(__dirname,'renderer','practice.html'),{query:{lang:language}}).then(()=>{
    if (!win.isDestroyed()) {win.webContents.send('language-change',language);win.show();}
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
    width:324,height:84,show:false,frame:false,transparent:true,hasShadow:false,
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
  win.loadFile(path.join(__dirname,'renderer','info.html'),{query:{lang:language}}).then(()=>{
    if(info===win) {win.webContents.send('language-change',language);send('info-toggle',true);}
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
  let startupEnabled=false;
  try {startupEnabled=!!startupSettings?.load();} catch { /* Registry access can be unavailable. */ }
  const status = t(capture?.running ? 'running' : practice && !paused && !hidden ? 'practice' : 'stopped');
  tray.setToolTip(`${t('title')} · ${status}${saveFailed ? ' · '+t('saveFailed') : ''}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('title')+' · '+status, enabled: false },
    { type: 'separator' },
    { label:t('language'),submenu:Object.entries(i18n.languages).map(([code,label])=>({
      label,type:'radio',checked:language===code,click:()=>changeLanguage(code)
    })) },
    ...(startupSettings?.available?[{label:t('startup'),type:'checkbox',checked:startupEnabled,click:item=>{
      try {if(!startupSettings.set(item.checked)) throw new Error('startup setting');}
      catch {dialog.showErrorBox(t('title'),t('startupError'));}
      updateTray();
    }}]:[]),
    { label:t('info'),type:'checkbox',checked:!!info,enabled:!hidden,
      click:()=>{ if(info) info.destroy(); else openInfo(); } },
    { label: t(practice ? 'practiceShow' : 'practice'), click: openPractice, enabled: !hidden && !paused },
    { label: t(paused ? 'resume' : 'pause'), click: () => { paused = !paused; syncCapture(); } },
    { label: t(hidden ? 'show' : 'hide'), click: () => {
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
    { label: t('resetMenu'), click: async () => {
      const wasPaused = paused;
      paused = true; syncCapture();
      const { response } = await dialog.showMessageBox({ type: 'warning', title: t('resetTitle'),
        message: t('resetMessage'), buttons: [t('reset'), t('cancel')], defaultId: 1, cancelId: 1, noLink: true });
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
    { label: t('quit'), click: () => app.quit() }
  ]));
}

async function start() {
  const channel=releaseChannel(app.getAppPath());
  startupSettings=createStartupSettings(app,process.execPath,process.platform,channel);
  const consentSettings=createConsentSettings(app.getPath('userData'),channel);
  languageSettings=createLanguageSettings(app.getPath('userData'));
  language=languageSettings.load('ko');
  // Deny external web requests and navigation. Local HTML/JS/CSS only.
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['<all_urls>'] },
    (details, callback) => callback({ cancel: !details.url.startsWith('file:') })
  );
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  if(!app.isPackaged || !consentSettings.load()) {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: t('title')+' · '+t('consentTitle'),
    message: t('consentMessage'),
    detail: t('consentDetail')+(app.isPackaged?'\n\n'+t('rememberConsent'):''),
    buttons: [t('consent'), t('exit')],
    defaultId: 1, cancelId: 1, noLink: true
  });
  if (response !== 0) {
    if(startupSettings.available) {try {startupSettings.set(false);} catch { /* no input capture */ }}
    app.quit(); return;
  }
  if(app.isPackaged && !consentSettings.save()) dialog.showErrorBox(t('title'),t('saveFailed'));
  }

  saveStore = createTownSave(app.getPath('userData'));
  latestTown = saveStore.load();
  latestTown.layoutSeed ??= Math.floor(Math.random() * 2 ** 32);
  dirty = true;
  saveTimer = setInterval(flushSave, config.saveIntervalMs);

  // No input adapter is loaded or started before explicit consent.
  if(channel==='steam' || channel==='stove') {
    capture=createRawInputSignal(path.join(process.resourcesPath,'input','GlyphInputSignal.exe'),()=>send('spawn'),quitOnHookError);
  } else {
    const { createInputSignal } = require('./input-signal');
    const { uIOhook } = require('uiohook-napi');
    capture=createInputSignal(uIOhook,()=>send('spawn'));
  }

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

  await overlay.loadFile(path.join(__dirname, 'renderer', 'index.html'),{query:{lang:language}});
  send('village-restore', latestTown);
  tray = new Tray(makeTrayIcon());
  tray.on('right-click',updateTray);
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
    dialog.showErrorBox(t('title'),t('startError'));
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
