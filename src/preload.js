'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Renderer cannot access raw IPC events or the native input library.
contextBridge.exposeInMainWorld('village', {
  onSpawn: (callback) => { ipcRenderer.on('spawn', () => callback()); },
  onClear: (callback) => { ipcRenderer.on('clear', () => callback()); }
});
