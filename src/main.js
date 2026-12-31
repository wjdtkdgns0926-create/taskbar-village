'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, Tray, nativeImage, screen, session, powerMonitor, ipcMain } = require('electron');
const { overlayBounds, infoBounds } = require('./geometry');
const { createTownSave } = require('./town-save');
const { normalizeTown } = require('./town-state');
const config = require('./config');
const i18n=require('./i18n');
const bgm=require('./renderer/bgm');
const {createLanguageSettings}=require('./language-settings');
const {createStartupSettings,createConsentSettings}=require('./startup-settings');
const {releaseChannel}=require('./release-channel');
const {createRawInputSignal}=require('./raw-input-signal');
const {modes:opacityModes,pointInBounds,createOverlayOpacity,createOpacitySettings}=require('./overlay-opacity');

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
let world={realtime:true,sound:false,localWeather:false,...bgm.normalize()};
let sky=null,weatherInfo='',weatherStatus='off';
const cities=['Seoul','Incheon','Suwon','Chuncheon','Gangneung','Daejeon','Sejong','Cheongju','Daegu','Gwangju','Jeonju','Busan','Ulsan','Changwon','Jeju'];
const cityNames='서울 인천 수원 춘천 강릉 대전 세종 청주 대구 광주 전주 부산 울산 창원 제주'.split(' ');
const channels=['master','nature','animals','combat','work'];
const levels=[0,25,50,75,100];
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

const opacityController=createOverlayOpacity(value=>send('overlay-opacity',value));
let opacitySettings, opacityTimer=null;
function refreshOpacity() {
  if (!overlay || overlay.isDestroyed() || hidden || locked || suspended || quitting) return;
  opacityController.setPointerInside(pointInBounds(screen.getCursorScreenPoint(),overlay.getBounds()));
}
function syncOpacityWatch() {
  if (!overlay || overlay.isDestroyed() || hidden || locked || suspended || quitting || opacityController.mode!=='auto') {
    clearInterval(opacityTimer); opacityTimer=null;
    opacityController.reset();
    return;
  }
  if (paused) opacityController.clearInput();
  refreshOpacity();
  if (opacityTimer===null) opacityTimer=setInterval(refreshOpacity,100);
}
function changeOpacityMode(mode) {
  opacityController.setMode(mode);
  syncOpacityWatch();
  updateTray();
  if (!opacitySettings.save(mode)) dialog.showErrorBox(t('title'),t('saveFailed'));
}
function onInputSignal() {
  opacityController.noteInput();
  send('spawn');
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
  syncWeather();
  syncOpacityWatch();
  flushSave();
  // Avoid logging native events or printing error details.
  dialog.showErrorBox(t('title'), t('hookError'));
  app.exit(1);
}

function syncCapture() {
  syncWeather();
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
  syncOpacityWatch();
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
  if (typeof letter==='string' && /^[^\s\p{C}]$/u.test(letter)) {
    opacityController.noteInput();
    send('practice-letter',letter);
  }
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

function publishWorld(){send('world-options',{...world,sky});}
const enableWeather=require('./local-weather').createWeather((value,area,status)=>{
  weatherStatus=status.state;
  weatherInfo=value?[area,({rain:"🌧",shower:"⛈",clear:"☀",fog:"🌫",snow:"❄",blizzard:"🌨"})[value],new Date(status.at).toTimeString().slice(0,5)].join(" "):"";
  sky=value;
  publishWorld();
  updateTray();
});
function syncWeather(){
  enableWeather(world.realtime&&world.localWeather&&!paused&&!hidden&&!locked&&!suspended&&!quitting,world.city);
}
function setWorld(key,value){
  // Explicitly choosing real time or a weather location also opts in to
  // local weather. Keep the separate checkbox for offline/clock-only use.
  const weatherSelection=(key==='realtime'&&value===true)||(key==='city'&&world.realtime);
  const same=(key==='city'&&(world.city||'')===value)||world[key]===value;
  if(same&&(!weatherSelection||world.localWeather)){
    if(weatherSelection)enableWeather.refresh();
    return;
  }
  if(key==='city'||key==='localWeather'||key==='realtime'){sky=null;weatherInfo='';weatherStatus='off';}
  world[key]=value;
  if(weatherSelection)world.localWeather=true;
  syncWeather();
  publishWorld();
  const fs=require('node:fs');
  const file=path.join(app.getPath('userData'),'world.json');
  try{
    fs.writeFileSync(file+'.tmp',JSON.stringify(world));
    fs.renameSync(file+'.tmp',file);
  }catch{dialog.showErrorBox(t('title'),t('saveFailed'));}
  updateTray();
}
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
    { label:t('opacity'),submenu:opacityModes.map(mode=>({
      label:t('opacity_'+mode),type:'radio',checked:opacityController.mode===mode,click:()=>changeOpacityMode(mode)
    })) },
    {label:t('worldTime'),submenu:[true,false].map(real=>({
      label:t(real?'realTimeWeather':'fastTime'),type:'radio',checked:world.realtime===real,click:()=>setWorld('realtime',real)
    }))},
    {label:t('weatherProvider')+(world.localWeather&&world.realtime?({loading:' — '+t('weatherLoading'),cached:' — '+t('weatherCached'),failed:' — '+t('weatherUnavailable'),off:' — '+t('simulated')}[weatherStatus]||''):''),
      type:'checkbox',enabled:world.realtime,checked:world.localWeather&&world.realtime,
      click:item=>setWorld('localWeather',item.checked)},
    {label:t('area')+(weatherInfo?' · '+weatherInfo:''),enabled:world.realtime,submenu:['',...cities].map((city,i)=>({
      label:city?(language==='ko'?cityNames[i-1]:city):t('weatherAuto'),type:'radio',checked:(world.city||'')===city,
      click:()=>setWorld('city',city)
    }))},
    {label:t('weatherRefresh'),enabled:world.realtime&&world.localWeather&&weatherStatus!=='loading'&&!paused&&!hidden,click:()=>enableWeather.refresh()},
    {label:t('volume'),submenu:channels.map(key=>({label:t('vol_'+key),submenu:levels.map(n=>({
      label:n+'%',type:'radio',checked:(world.volumes?.[key]??100)===n,
      click:()=>setWorld('volumes',{...world.volumes,[key]:n})
    }))}))},
    {label:t('ambient'),type:'checkbox',checked:world.sound,click:item=>setWorld('sound',item.checked)},
    {label:t('bgm'),submenu:[
      {label:t('bgm_enabled'),type:'checkbox',checked:world.bgmEnabled,click:item=>setWorld('bgmEnabled',item.checked)},
      {label:t('bgm_track'),submenu:Object.entries(bgm.tracks).map(([id,track])=>({label:t(track.key),type:'radio',checked:world.bgmTrack===id,click:()=>setWorld('bgmTrack',id)}))},
      {label:t('bgm_volume'),submenu:bgm.levels.map(n=>({label:n+'%',type:'radio',checked:world.bgmVolume===n,click:()=>setWorld('bgmVolume',n)}))}
    ]},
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
  try{
    const saved=JSON.parse(require('node:fs').readFileSync(path.join(app.getPath('userData'),'world.json'),'utf8'));
    world={realtime:saved.realtime!==false,sound:saved.sound===true,localWeather:saved.localWeather===true,...bgm.normalize(saved),
      city:cities.includes(saved.city)?saved.city:'',
      volumes:Object.fromEntries(channels.map(k=>[k,levels.includes(saved.volumes?.[k])?saved.volumes[k]:100]))};
  }catch{ /* First launch or unreadable preferences. */ }
  opacitySettings=createOpacitySettings(app.getPath('userData'));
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
    capture=createRawInputSignal(path.join(process.resourcesPath,'input','GlyphInputSignal.exe'),onInputSignal,quitOnHookError);
  } else {
    const { createInputSignal } = require('./input-signal');
    const { uIOhook } = require('uiohook-napi');
    capture=createInputSignal(uIOhook,onInputSignal);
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
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: true
    }
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  overlay.webContents.on('will-navigate', (event) => event.preventDefault());
  overlay.webContents.on('render-process-gone', () => app.quit());
  overlay.on('closed', () => { overlay = null; app.quit(); });

  await overlay.loadFile(path.join(__dirname, 'renderer', 'index.html'),{query:{lang:language}});
  opacityController.setMode(opacitySettings.load());
  publishWorld();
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
  syncWeather();
  syncOpacityWatch();
  try { capture?.stop(); } catch { finishQuit(); return; }
  if (!overlay || overlay.isDestroyed() || overlay.webContents.isDestroyed() || overlay.webContents.isCrashed()) { finishQuit(); return; }
  send('battle-pause');
  send('village-save-request');
  quitTimer = setTimeout(finishQuit, 1500);
});
app.on('window-all-closed', () => app.quit());
