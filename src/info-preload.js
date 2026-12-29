'use strict';
const { contextBridge,ipcRenderer }=require('electron');
contextBridge.exposeInMainWorld('info', {
  onLanguage: callback=>{ipcRenderer.on('language-change',(_event,code)=>callback(code));}
});
ipcRenderer.on('info-content',(_event,text,resources)=>{
  document.getElementById('summary').textContent=text;
  document.getElementById('resources').textContent=resources;
});
window.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('dismiss').addEventListener('click',()=>window.close());
});
