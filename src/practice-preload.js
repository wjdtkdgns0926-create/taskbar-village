'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('practice', {
  onLanguage: callback=>{ipcRenderer.on('language-change',(_event,code)=>callback(code));},
  letter: value => ipcRenderer.send('practice-input',value)
});
