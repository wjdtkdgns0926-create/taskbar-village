'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('practice', {
  letter: value => ipcRenderer.send('practice-input',value)
});
