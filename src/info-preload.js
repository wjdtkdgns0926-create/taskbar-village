'use strict';
const { ipcRenderer }=require('electron');
ipcRenderer.on('info-content',(_event,text,resources)=>{
  document.getElementById('summary').textContent=text;
  document.getElementById('resources').textContent=resources;
});
window.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('dismiss').addEventListener('click',()=>window.close());
});
