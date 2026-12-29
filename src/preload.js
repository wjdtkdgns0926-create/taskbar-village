'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Renderer cannot access raw IPC events or the native input library.
contextBridge.exposeInMainWorld('village', {
  onSpawn: (callback) => { ipcRenderer.on('spawn', () => callback()); },
  onClear: (callback) => { ipcRenderer.on('clear', () => callback()); },
  onPause: (callback) => { ipcRenderer.on('battle-pause', () => callback()); },
  onResume: (callback) => { ipcRenderer.on('battle-resume', () => callback()); },
  onRestore: (callback) => { ipcRenderer.on('village-restore', (_event, value) => callback(value)); },
  onSaveRequest: (callback) => { ipcRenderer.on('village-save-request', () => callback()); },
  save: (town) => ipcRenderer.send('village-state', { houses: town.houses, materials: town.materials, health: town.health, deaths: town.deaths }),
  saveFinal: (town) => ipcRenderer.send('village-final-state', { houses: town.houses, materials: town.materials, health: town.health, deaths: town.deaths })
});
